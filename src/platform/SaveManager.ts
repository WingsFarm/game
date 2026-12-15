import { stationSlots } from '../config/buildings';
import { RECIPE_BY_ID } from '../config/recipes';
import { STATION_TYPES } from '../config/stations';
import { BALANCE } from '../config/balance';
import { PLOT_SLOTS } from '../config/layout';
import { TREES } from '../config/trees';
import { defaultAutoSell } from '../core/prices';
import { costAt } from '../core/systems/upgradeSystem';
import { applyRoles, createInitialState, ECON_VERSION, newLook, SAVE_VERSION } from '../core/GameState';
import { GameState, Phase } from '../core/types';
import { addStock } from '../core/storage';
import { crewTotal } from '../core/crew';
import { StorageAdapter } from './StorageAdapter';

const SAVE_KEY = 'idle-gatherer-save';

export class SaveManager {
  /** Set while resetting so a late autosave can't resurrect the old state. */
  private disabled = false;

  constructor(private storage: StorageAdapter) {}

  /** Returns the saved state, or a fresh one if there is no (usable) save. */
  async load(): Promise<GameState> {
    try {
      const raw = await this.storage.load(SAVE_KEY);
      if (raw) return migrate(JSON.parse(raw));
    } catch (err) {
      console.warn('Save could not be loaded, starting fresh.', err);
    }
    return createInitialState();
  }

  async save(state: GameState): Promise<void> {
    if (this.disabled) return;
    state.savedAt = Date.now();
    await this.storage.save(SAVE_KEY, JSON.stringify(state));
  }

  async clear(): Promise<void> {
    this.disabled = true;
    await this.storage.remove(SAVE_KEY);
  }
}

/**
 * Bring a save up to the current shape. Merging onto a fresh state means newly added
 * upgrades/roles/buildings in config just appear with default values.
 */
function migrate(saved: Partial<GameState>): GameState {
  const fresh = createInitialState();
  if (typeof saved !== 'object' || saved === null) return fresh;
  // v1-v2: gatherer prototype; v3: single-screen lumber game with a market; v4: planks + worker-run saws.
  // Different resources / world model: start fresh.
  if ((saved.version ?? 0) < SAVE_VERSION) {
    console.info(`Save v${saved.version ?? 0} is from an older version of the game; starting fresh.`);
    return fresh;
  }
  const buildings = { ...fresh.buildings };
  for (const id of Object.keys(buildings)) if (saved.buildings?.[id]) buildings[id] = { ...buildings[id], ...saved.buildings[id], id };
  const state: GameState = {
    version: SAVE_VERSION,
    savedAt: saved.savedAt ?? fresh.savedAt,
    // Saves from before prestige don't know when they began: counted from now on.
    startedAt: saved.startedAt ?? saved.savedAt ?? fresh.savedAt,
    coins: saved.coins ?? fresh.coins,
    upgrades: { ...fresh.upgrades, ...saved.upgrades },
    // Only roles that still exist (removed roles would keep counting toward assigned workers).
    roles: Object.fromEntries(Object.keys(fresh.roles).map((id) => [id, saved.roles?.[id] ?? 0])),
    // Drop entries whose tree type / slot / station slot no longer exists in config.
    plots: Array.isArray(saved.plots) ? saved.plots.filter((p) => TREES[p.tree] && p.slot < PLOT_SLOTS.length) : fresh.plots,
    buildings,
    // A slot whose station type changed (part bench / assembly -> workbench) keeps its station as the new type.
    stations: Array.isArray(saved.stations)
      ? saved.stations
          .filter((s) => buildings[s.building] && stationSlots(s.building)[s.slot])
          .map((s) => {
            const type = stationSlots(s.building)[s.slot].type;
            if (type === s.type) return s;
            const recipe = s.recipe && RECIPE_BY_ID[s.recipe]?.station === type ? s.recipe : (STATION_TYPES[type].defaultRecipe ?? null);
            return { ...s, type, recipe, job: null, workers: [] };
          })
      : fresh.stations,
    stock: { ...saved.stock },
    truck: { ...fresh.truck, ...saved.truck },
    cart: { ...fresh.cart, ...saved.cart, load: { ...saved.cart?.load } },
    workers: Array.isArray(saved.workers) ? saved.workers : fresh.workers,
    nextId: saved.nextId ?? fresh.nextId,
    stats: { ...fresh.stats, ...saved.stats },
    day: { ...fresh.day, ...saved.day },
    weather: { ...fresh.weather, ...saved.weather },
    meta: {
      ...fresh.meta,
      ...saved.meta,
      lifetime: { ...fresh.meta.lifetime, ...saved.meta?.lifetime },
      gifts: { ...fresh.meta.gifts, ...saved.meta?.gifts },
      counters: { ...saved.meta?.counters },
      missions: { ...fresh.meta.missions, ...saved.meta?.missions },
      // Saves from before the tutorial belong to players who know the game: no tutorial for them.
      tutorial: saved.meta?.tutorial ? { ...fresh.meta.tutorial, ...saved.meta.tutorial } : { ...fresh.meta.tutorial, done: true },
    },
    house: { ...fresh.house, ...saved.house },
    giant: { ...fresh.giant, ...saved.giant, dealt: { ...fresh.giant.dealt, ...saved.giant?.dealt } },
    boost: { ...fresh.boost, ...saved.boost },
    city: { ...fresh.city, ...saved.city, orders: Array.isArray(saved.city?.orders) ? saved.city.orders : [] },
    reserve: { ...saved.reserve },
    autoSell: { ...saved.autoSell },
    tutorial: { ...fresh.tutorial, ...saved.tutorial },
    // Expeditions out or back (their crews are off state.workers while away).
    ...(saved.expeditions ? { expeditions: { runs: Array.isArray(saved.expeditions.runs) ? saved.expeditions.runs : [], nextId: saved.expeditions.nextId ?? 1 } } : {}),
    // Bonus Bush timers / frenzy (a reload must not roll a fresh, short first interval).
    ...(saved.bush ? { bush: { ...saved.bush } } : {}),
    // Timed events: progress, and the latest time seen.
    ...(saved.events ? { events: { ...saved.events, run: saved.events.run ?? null, done: saved.events.done ?? [], lastSeen: saved.events.lastSeen ?? 0 } } : {}),
  };
  // Saves from before auto-sell: items the player reserved in the Warehouse become auto-sell off (the
  // reserve now only holds the first Village order's item).
  if (!saved.autoSell) {
    const held = state.tutorial.step === 'openCity' || state.tutorial.step === 'deliver' ? state.city.orders[0]?.items[0]?.res : undefined;
    for (const [res, on] of Object.entries(state.reserve)) {
      if (!on || res === held) continue;
      state.autoSell[res] = false;
      delete state.reserve[res];
    }
  }
  // Tree species update: "Unlock Oak" (which planted an oak plot) became the oak tree unlock; old saves
  // with oak plots keep oak unlocked.
  if ((saved.upgrades?.unlockOak ?? 0) > 0 || state.plots.some((p) => p.tree === 'oak')) state.upgrades.tree_oak = 1;
  delete state.upgrades.unlockOak;
  delete state.upgrades.addOakPlot;
  // Forest redesign (12 plot slots -> 8): plots fill slots in order; plots past the last slot are
  // dropped and the Add Tree Plot levels they cost are refunded.
  state.plots = (Array.isArray(saved.plots) ? saved.plots.filter((p) => TREES[p.tree]) : state.plots)
    .sort((a, b) => a.slot - b.slot)
    .map((p, i) => ({ ...p, slot: i }))
    .filter((p) => p.slot < PLOT_SLOTS.length);
  const plotDef = BALANCE.upgrades.addPlot;
  // Early-economy revision 1: the game now starts with one plot (the Add Tree Plot level = plots
  // bought), and auto-sell starts off. Older saves keep their plots at the right next price, and keep
  // the old defaults (furniture, Pine Logs, Cut Boards on) for items they never switched.
  if ((saved.econ ?? 0) < 1) {
    state.upgrades.addPlot = Math.min(plotDef.maxLevel, Math.max(state.upgrades.addPlot ?? 0, state.plots.length - 1));
    for (const [res, on] of Object.entries({ ...defaultAutoSell(), pineLog: true, board: true })) if (state.autoSell[res] === undefined) state.autoSell[res] = on;
  }
  state.econ = ECON_VERSION;
  for (let lvl = state.upgrades.addPlot ?? 0; lvl > plotDef.maxLevel; lvl--) state.coins += costAt(plotDef, lvl - 1);
  if ((state.upgrades.addPlot ?? 0) > plotDef.maxLevel) state.upgrades.addPlot = plotDef.maxLevel;
  absorbHauls(state);
  // The first furniture goal became the Stool (was the Chair).
  if ((state.tutorial.goal as string) === 'chair') state.tutorial.goal = 'stool';
  const plotIds = new Set(state.plots.map((p) => p.id));
  // Workers from before looks existed get one now (saved from then on).
  for (const w of state.workers) w.look ??= newLook(state, w.id);
  for (const w of state.workers) {
    const t = w.task;
    const plotId = t?.plotId;
    if (plotId !== undefined && !plotIds.has(plotId)) Object.assign(w, { task: null, phase: Phase.IDLE, timer: 0 });
  }
  applyRoles(state);
  // Wardrobe rework: boots became pants, the three gift boxes one gift (free gifts were counted per box),
  // and duplicates now give scraps.
  const gear = state.meta.gear as Record<string, number>;
  for (const id of Object.keys(gear)) {
    if (!id.startsWith('boots_')) continue;
    gear[id.replace('boots_', 'pants_')] = Math.max(gear[id.replace('boots_', 'pants_')] ?? 0, gear[id]);
    delete gear[id];
  }
  for (const w of state.workers) {
    const g = w.gear as Record<string, string> | undefined;
    if (g?.boots) {
      g.pants = g.boots.replace('boots_', 'pants_');
      delete g.boots;
    }
  }
  const free = state.meta.gifts.free as unknown;
  if (typeof free !== 'number') state.meta.gifts.free = free && typeof free === 'object' ? Object.values(free as Record<string, number>).reduce((a, b) => a + (b || 0), 0) : 0;
  state.meta.scraps = Number(state.meta.scraps) || 0;
  // Beds (house update): every existing worker keeps a bed.
  state.house.beds = Math.max(state.house.beds, crewTotal(state));
  return state;
}

/**
 * Warehouse-hub update: nothing waits between buildings any more. Items on building docks, in station
 * trays and in workers' hands from an older save go on the warehouse shelves; haul trips are dropped
 * (the cart is the only hauling now) and workers on auto-run stations from before leave them.
 */
function absorbHauls(state: GameState) {
  type Old = Record<string, unknown> & { dock?: Record<string, number>; tray?: Record<string, number>; carrying?: { resource: string; amount: number } | null };
  for (const b of Object.values(state.buildings) as unknown as Old[]) {
    for (const [res, n] of Object.entries(b.dock ?? {})) addStock(state, res, n);
    delete b.dock;
  }
  for (const st of state.stations as unknown as Old[]) {
    for (const [res, n] of Object.entries(st.tray ?? {})) addStock(state, res, n);
    delete st.tray;
  }
  const ids = new Set(state.workers.map((w) => w.id));
  for (const st of state.stations) st.workers = st.workers.filter((id) => ids.has(id) && state.workers.find((w) => w.id === id)?.task?.stationId === st.id);
  for (const w of state.workers as unknown as (Old & GameState['workers'][number])[]) {
    if (w.carrying) addStock(state, w.carrying.resource, w.carrying.amount);
    delete w.carrying;
    if (w.task?.kind === 'haul') Object.assign(w, { task: null, phase: Phase.IDLE, timer: 0 });
  }
}
