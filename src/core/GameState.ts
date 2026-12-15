import { BALANCE } from '../config/balance';
import { BUILDINGS, stationSlots, STORAGE_ID } from '../config/buildings';
import { PLOT_SLOTS } from '../config/layout';
import { mapDoorX } from './street';
import { ALWAYS_ROLES, ROLES } from '../config/roles';
import { RecipeDef, recipesFor } from '../config/recipes';
import { STATION_TYPES } from '../config/stations';
import { UPGRADES } from '../config/upgrades';
import { GameState, Phase, PlotState, StationState, WorkerState } from './types';
import { isRecipeLocked } from './unlocks';
import { freshWeather } from './systems/weatherSystem';
import { GIANTS } from '../config/giantTrees';
import { RESOURCE_BY_ID } from '../config/resources';
import { crewSlots } from './stats';
import { lookSeed, rollLook } from './appearance';
import { freshCart } from './systems/cartSystem';
import { defaultAutoSell } from './prices';

/** Bump when the save format changes incompatibly (and handle it in SaveManager). */
export const SAVE_VERSION = 5;
/** Early-economy revision (GameState.econ): 1 = one starting plot, steep plot prices, auto-sell off by default. */
export const ECON_VERSION = 1;

export function createInitialState(now = Date.now()): GameState {
  const state: GameState = {
    version: SAVE_VERSION,
    savedAt: now,
    startedAt: now,
    coins: BALANCE.start.coins,
    upgrades: Object.fromEntries(UPGRADES.map((u) => [u.id, 0])),
    roles: Object.fromEntries(ROLES.map((r) => [r.id, 0])),
    plots: [],
    buildings: Object.fromEntries(Object.keys(BUILDINGS).map((id) => [id, { id }])),
    stations: [],
    stock: {},
    truck: { timer: 0, trips: 0, lastSale: 0 },
    cart: freshCart(),
    workers: [],
    nextId: 1,
    stats: { sold: 0, earned: 0 },
    day: { phase: 'day', time: 0, count: 1 },
    weather: freshWeather(Date.now()),
    meta: { diamonds: 0, global: {}, lifetime: { diamondsEarned: 0, diamondsSpent: 0 }, achievements: [], counters: {},
      missions: { daily: { key: '', tasks: [], chest: false }, weekly: { key: '', tasks: [] }, milestonesDone: [] },
      tutorial: { step: 0, done: false, started: -1, stepAt: 0, startAt: 0, hints: [] }, daily: { lastDate: '', streak: 0 }, ads: { date: '', watched: 0 }, settings: {},
      gear: {}, scraps: 0, gifts: { opened: 0, sinceRare: 0, sinceEpic: 0, free: 0 }, giantsFelled: 0 },
    giant: { index: 0, hp: GIANTS[0].hp, felled: [], time: 0, totalTime: 0, dealt: { crew: 0, tap: 0 }, boost: 0, celebrate: null },
    house: { beds: BALANCE.house.startBeds },
    boost: { mult: 1, left: 0 },
    city: { xp: 0, level: 1, orders: [], nextOrderIn: BALANCE.city.firstArrival, nextId: 1, unseen: false, refreshIn: 0, delivered: 0 },
    reserve: {},
    autoSell: defaultAutoSell(),
    econ: ECON_VERSION,
    tutorial: { step: 'waitChair' },
  };
  for (const p of BALANCE.start.plots) addPlot(state, p.tree, p.stage);
  for (const b of Object.values(BUILDINGS)) for (let i = 0; i < (b.startStations ?? 0); i++) buildNextStation(state, b.id);
  return state;
}

export function addWorker(state: GameState): WorkerState {
  const worker: WorkerState = {
    id: state.nextId++,
    role: null,
    phase: Phase.IDLE,
    task: null,
    x: mapDoorX(state, STORAGE_ID),
    at: STORAGE_ID,
    timer: 0,
  };
  worker.look = newLook(state, worker.id);
  state.workers.push(worker);
  applyRoles(state);
  return worker;
}

/** A rolled look whose name nobody in the crew has yet (if the name list allows). */
export function newLook(state: GameState, id: number) {
  const taken = new Set(state.workers.map((w) => w.look?.name));
  let look = rollLook(lookSeed(id, state.weather.seed));
  for (let k = 1; k < 8 && taken.has(look.name); k++) look = { ...look, name: rollLook(lookSeed(id + k * 7919, state.weather.seed)).name };
  return look;
}

// --- Plots ----------------------------------------------------------------------------

/** First unused plot slot, or -1 when the forest is full. */
export function freePlotSlot(state: GameState): number {
  const used = new Set(state.plots.map((p) => p.slot));
  for (let i = 0; i < PLOT_SLOTS.length; i++) if (!used.has(i)) return i;
  return -1;
}

export function addPlot(state: GameState, tree: string, stage = 0): PlotState | null {
  const slot = freePlotSlot(state);
  if (slot < 0) return null;
  const plot: PlotState = { id: state.nextId++, slot, tree, stage, growTime: 0, chop: 0, replant: 0, logs: 0, falls: 0, claimedBy: null };
  state.plots.push(plot);
  return plot;
}

// --- Stations ---------------------------------------------------------------------------

export const stationsIn = (state: GameState, building: string) => state.stations.filter((s) => s.building === building);
export const findStation = (state: GameState, id: string) => state.stations.find((s) => s.id === id);

/** Station slots of a building not built yet. */
export const unbuiltSlots = (state: GameState, building: string) => stationSlots(building).length - stationsIn(state, building).length;

/** Build the next station slot of a building (slot order). */
export function buildNextStation(state: GameState, building: string): StationState | null {
  const slots = stationSlots(building);
  const slot = stationsIn(state, building).length;
  if (slot >= slots.length) return null;
  const type = slots[slot].type;
  const station: StationState = {
    id: `${building}:${slot}`,
    building,
    type,
    slot,
    recipe: firstFreeRecipe(state, building, type),
    job: null,
    workers: [],
    level: 0,
  };
  state.stations.push(station);
  return station;
}

/**
 * Recipe for a new choosable station: the first unlocked one nobody else in the building makes
 * that is furniture (else the type's default: Stool).
 */
function firstFreeRecipe(state: GameState, building: string, type: string): string | null {
  const def = STATION_TYPES[type];
  if (!def.choosable) return def.defaultRecipe ?? null;
  const used = new Set(stationsIn(state, building).map((s) => s.recipe));
  // Standalone furniture only: a part (Legs, Seat...) alone would pile up, and a Chair would wait for
  // parts nobody makes, until the whole line is set up (the player does that on the stations).
  const free = recipesFor(type).find((r) => !isRecipeLocked(state, r) && !used.has(r.id) && standalone(r));
  return free?.id ?? def.defaultRecipe ?? null;
}

/** Makes furniture from materials alone (no parts in, no part out). */
const standalone = (r: RecipeDef) =>
  Object.keys(r.output).every((res) => RESOURCE_BY_ID[res]?.kind === 'product') && Object.keys(r.input).every((res) => RESOURCE_BY_ID[res]?.kind !== 'part');

/** Build every remaining slot up to the end of the next floor. */
export function buildNextFloor(state: GameState, building: string) {
  const slots = stationSlots(building);
  const next = stationsIn(state, building).length;
  if (next >= slots.length) return;
  const floor = slots[next].floor;
  while (stationsIn(state, building).length < slots.length && slots[stationsIn(state, building).length].floor === floor) {
    buildNextStation(state, building);
  }
}

/** Floors with at least one station built (the rest show "under construction"). */
export const builtFloors = (state: GameState, building: string) => {
  const slots = stationSlots(building);
  const n = stationsIn(state, building).length;
  return n === 0 ? 0 : slots[n - 1].floor + 1;
};

// --- Roles ------------------------------------------------------------------------------

export const rolesUnlocked = (state: GameState) => (state.upgrades.specialization ?? 0) > 0;

/**
 * Give each worker its role from the role counts: the first N workers (by id) become the first role,
 * and so on; the rest are generalists. Workers keep their current task until it ends.
 */
export function applyRoles(state: GameState) {
  const queue: (string | null)[] = [];
  for (const r of ROLES) {
    if (!rolesUnlocked(state) && !ALWAYS_ROLES.includes(r.id)) continue;
    for (let i = 0; i < (state.roles[r.id] ?? 0); i++) queue.push(r.id);
  }
  state.workers.forEach((w, i) => (w.role = queue[i] ?? null));
}

/** Change a role count by delta, keeping the total within the number of workers. */
export function changeRole(state: GameState, role: string, delta: number): boolean {
  const assigned = Object.values(state.roles).reduce((a, b) => a + b, 0);
  const next = (state.roles[role] ?? 0) + delta;
  if (next < 0 || (delta > 0 && assigned >= state.workers.length)) return false;
  if (role === 'giant' && delta > 0 && next > crewSlots(state)) return false;
  state.roles[role] = next;
  applyRoles(state);
  return true;
}

// --- Item bags ----------------------------------------------------------------------------

export const sumItems = (items: Record<string, number>) => Object.values(items).reduce((a, b) => a + b, 0);

export function addItems(items: Record<string, number>, resource: string, amount: number) {
  items[resource] = (items[resource] ?? 0) + amount;
  if (items[resource] <= 0) delete items[resource];
}
