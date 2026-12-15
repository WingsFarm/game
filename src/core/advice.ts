import { BALANCE } from '../config/balance';
import { crewTotal } from './crew';
import { BUILDINGS } from '../config/buildings';
import { RESOURCE_BY_ID } from '../config/resources';
import { ROLE_BY_ID } from '../config/roles';
import { GROWN, STUMP, TREES } from '../config/trees';
import { UPGRADE_BY_ID, UPGRADES, UpgradeDef, UpgradeEffect } from '../config/upgrades';
import { RECIPE_BY_ID } from '../config/recipes';
import { rolesUnlocked, stationsIn } from './GameState';
import { STATION_TYPES } from '../config/stations';
import { chainIncomePerSecond } from './offline';
import { crewSlots, chopMult, growthMult, truckLoad, truckPriceMult, workerSpeed, buildingSpeedMult, orderSlots, giantDamageMult, giantSpeedMult, giantCritChance } from './stats';
import { kindCap, productionBlocked } from './storage';
import { stationStatus } from './systems/stationSystem';
import { addStation, getCost, getLevel, hasRoom, isMaxed, isVisible } from './systems/upgradeSystem';
import { critMult } from './modifiers';
import { waitingAt } from './systems/logistics';
import { isNight } from './systems/daySystem';
import { GameState, Phase } from './types';
import { logSupply } from './city';
import { bushCoinMult, bushFrequency, frenzySeconds } from './bush';

/**
 * Plain-number advice for the Workers sheet and the upgrade cards: what one more worker in a role
 * adds, what an upgrade changes (current -> next), where production is stuck, and the one upgrade
 * that would help most. Read-only; no Phaser (the balance simulator can call it too).
 */

const fmt = (n: number, digits = 1) => (Math.abs(n - Math.round(n)) < 0.05 ? String(Math.round(n)) : n.toFixed(digits));
const pct = (m: number) => `${Math.round(m * 100)}%`;

/** The tree most plots grow (what role numbers are quoted for). */
function mainTree(state: GameState) {
  const counts: Record<string, number> = {};
  for (const p of state.plots) counts[p.tree] = (counts[p.tree] ?? 0) + 1;
  const id = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'pine';
  return TREES[id] ?? TREES.pine;
}

/** Seconds one worker of this role (or a generalist, null) needs to fell the main tree. */
const fellSeconds = (state: GameState, specialist: boolean) => {
  const power = BALANCE.worker.chopRate * chopMult(state) * (specialist ? BALANCE.specialistBonus : 1);
  return mainTree(state).chopEffort / power;
};

/**
 * What one worker in a role adds, in plain numbers. Chopping counts the felling only (walking and
 * growing come on top), so it's the most a lumberjack can do while trees are ready.
 */
export function roleEffect(state: GameState, roleId: string | null): string {
  const bonus = BALANCE.specialistBonus;
  const tree = mainTree(state);
  switch (roleId) {
    case 'lumberjack': {
      // One more lumberjack: felling plus the walk to the tree, but never more than the plots regrow
      // (the forest's log supply shared with the lumberjacks already there).
      const work = (60 / (fellSeconds(state, true) + BALANCE.city.logSeconds)) * tree.logs;
      const forest = logSupply(state, tree.log) * 60;
      const perMin = Math.min(work, forest / ((state.roles.lumberjack ?? 0) + 1));
      return `+${fmt(perMin)} logs/min each (fells a ${tree.name} in ${fmt(fellSeconds(state, true))}s)`;
    }
    case 'hauler':
      return 'pushes the Forest cart, nothing else (stations need no hauling)';
    case 'planter':
      return `replants a stump in ${fmt(BALANCE.worker.replantTime / bonus)}s each`;
    case 'giant': {
      const dps = BALANCE.giant.workerDps * giantDamageMult(state) * giantSpeedMult(state) * (1 + giantCritChance(state) * (critMult(state) - 1));
      return `+${fmt(dps)} damage/s each on the Giant Tree`;
    }
    default:
      return 'do whatever is needed most, at 1x speed';
  }
}

/** Workers standing around with nothing to do (daytime only: at night everyone goes home). */
export const idleWorkers = (state: GameState, role?: string | null) =>
  isNight(state) ? 0 : state.workers.filter((w) => w.phase === Phase.IDLE && !w.task && (role === undefined || w.role === role)).length;

/** Workers without a role. */
export const unassignedWorkers = (state: GameState) => state.workers.length - Object.values(state.roles).reduce((a, b) => a + b, 0);

// --- Bottlenecks -----------------------------------------------------------------------------

export type BottleneckId =
  | 'logsForSaw' // a saw waits for logs and grown trees are standing
  | 'treesGrowing' // a saw waits for logs, every tree is still growing
  | 'boardsForBench' // a workbench waits for boards / materials
  | 'partsForBench' // a workbench waits for parts another bench makes
  | 'needHauler' // logs pile up in the forest waiting for the cart
  | 'noWorker' // a station could run but nobody works it
  | 'stumps' // stumps nobody replants
  | 'storageFull' // production stopped: the warehouse is full
  | 'noBed' // can't hire: every bed is taken
  | 'idle'; // workers with nothing to do

export interface Bottleneck {
  id: BottleneckId;
  text: string;
  /** Role that helps, when adding a worker is the fix. */
  role?: string;
}

/** Where production is stuck right now, most important first. Instantaneous: smooth it with BottleneckMeter. */
export function bottlenecks(state: GameState): Bottleneck[] {
  const out: Bottleneck[] = [];
  const roles = rolesUnlocked(state);
  const plots = state.plots.filter((p) => TREES[p.tree].building === 'forest');
  const grownFree = plots.some((p) => p.stage === GROWN && p.claimedBy === null);
  const saws = stationsIn(state, 'sawmill').map((st) => stationStatus(state, st));
  const benches = stationsIn(state, 'workshop').map((st) => stationStatus(state, st));
  const isLog = (res: string) => Object.values(TREES).some((t) => t.log === res);
  const sawStarved = saws.some((s) => s.kind === 'waiting' && isLog(s.resource));

  if (state.workers.length && productionBlocked(state, 'pineLog')) out.push({ id: 'storageFull', text: 'Warehouse full: production stopped. Sell or build storage' });
  if (sawStarved && grownFree)
    out.push({ id: 'logsForSaw', text: roles ? 'Sawmill waiting for logs: add a Lumberjack?' : 'Sawmill waiting for logs: hire a worker?', role: 'lumberjack' });
  else if (sawStarved) out.push({ id: 'treesGrowing', text: 'Sawmill waiting for logs: trees still growing. Faster growth or more plots' });
  const benchWait = benches.find((s) => s.kind === 'waiting');
  if (benchWait && benchWait.kind === 'waiting') {
    const kind = RESOURCE_BY_ID[benchWait.resource]?.kind;
    const name = RESOURCE_BY_ID[benchWait.resource]?.name ?? benchWait.resource;
    if (kind === 'part') out.push({ id: 'partsForBench', text: `Workshop waiting for ${name}: set a bench to make it` });
    else out.push({ id: 'boardsForBench', text: `Workshop waiting for ${name}: speed up the Sawmill?` });
  }
  const unmanned = [...saws, ...benches].filter((s) => s.kind === 'noWorker' && !s.coming).length;
  if (unmanned > 0) out.push({ id: 'noWorker', text: `${unmanned} station${unmanned > 1 ? 's' : ''} with nobody at ${unmanned > 1 ? 'them' : 'it'}: hire a worker?` });
  if (waitingAt(state, 'forest') >= 6)
    out.push({ id: 'needHauler', text: roles ? 'Logs waiting for the cart: add a Hauler?' : 'Logs waiting for the cart: hire a worker?', role: 'hauler' });
  if (plots.filter((p) => p.stage === STUMP && p.claimedBy === null).length >= 2)
    out.push({ id: 'stumps', text: roles ? 'Stumps waiting to be replanted: add a Planter?' : 'Stumps waiting to be replanted: hire a worker?', role: 'planter' });
  const idle = idleWorkers(state);
  if (idle > 0) out.push({ id: 'idle', text: `${idle} idle worker${idle > 1 ? 's' : ''} with nothing to do: give ${idle > 1 ? 'them' : 'it'} a busy role below` });
  if (crewTotal(state) >= state.house.beds && state.house.beds < BALANCE.house.maxBeds) out.push({ id: 'noBed', text: 'Every bed is taken: add a Bed to hire more' });
  return out;
}

/**
 * Smooths bottlenecks over time so hints don't flicker: each one's score rises while it holds and
 * decays otherwise; shown while the score is above half. One per screen (HudScene).
 */
export class BottleneckMeter {
  private score = new Map<BottleneckId, { b: Bottleneck; s: number }>();
  update(state: GameState, dt: number, tau = 4) {
    const now = new Map(bottlenecks(state).map((b) => [b.id, b]));
    const k = Math.min(1, dt / tau);
    for (const [id, b] of now) {
      const e = this.score.get(id) ?? { b, s: 0 };
      e.b = b;
      e.s += (1 - e.s) * k;
      this.score.set(id, e);
    }
    for (const [id, e] of this.score) if (!now.has(id)) e.s -= e.s * k;
  }
  /** Bottlenecks that held most of the last few seconds, in priority order. */
  active(): Bottleneck[] {
    const order: BottleneckId[] = ['storageFull', 'logsForSaw', 'treesGrowing', 'boardsForBench', 'partsForBench', 'needHauler', 'stumps', 'noBed', 'idle'];
    return order.map((id) => this.score.get(id)).filter((e): e is { b: Bottleneck; s: number } => !!e && e.s > 0.5).map((e) => e.b);
  }
}

// --- Upgrades: current -> next ---------------------------------------------------------------

export interface UpgradeChange {
  /** What changes ("Pine fell time"). */
  what: string;
  cur: string;
  next: string;
}

/** Value of a stat with `level` levels of this upgrade (others as they are). */
function withLevel<T>(state: GameState, def: UpgradeDef, level: number, read: (s: GameState) => T): T {
  const saved = state.upgrades[def.id];
  state.upgrades[def.id] = level;
  try {
    return read(state);
  } finally {
    if (saved === undefined) delete state.upgrades[def.id];
    else state.upgrades[def.id] = saved;
  }
}

/** The upgrade's effect as "what: current -> next" in plain numbers; null for one-time unlocks. */
export function upgradeChange(state: GameState, def: UpgradeDef): UpgradeChange | null {
  const lv = getLevel(state, def.id);
  const at = <T>(read: (s: GameState) => T) => [withLevel(state, def, lv, read), withLevel(state, def, lv + 1, read)] as const;
  const e: UpgradeEffect = def.effect;
  const pair = (what: string, [a, b]: readonly [string, string]) => ({ what, cur: a, next: b });
  const tree = mainTree(state);
  switch (e.type) {
    case 'addWorker':
      return { what: 'Workers', cur: `${crewTotal(state)}`, next: `${crewTotal(state) + 1}` };
    case 'addBed':
      return { what: 'Beds', cur: `${state.house.beds}`, next: `${state.house.beds + 1}` };
    case 'chopSpeed': {
      const [a, b] = at((s) => tree.chopEffort / (BALANCE.worker.chopRate * chopMult(s)));
      return pair(`${tree.name} fell time`, [`${fmt(a)}s`, `${fmt(b)}s`]);
    }
    case 'growthSpeed': {
      const grow = tree.growTimes.reduce((x, y) => x + y, 0);
      const [a, b] = at((s) => grow / growthMult(s));
      return pair(`${tree.name} grow time`, [`${fmt(a)}s`, `${fmt(b)}s`]);
    }
    case 'workerSpeed': {
      const [a, b] = at((s) => workerSpeed(s) / BALANCE.worker.speed);
      return pair('Walk speed', [pct(a), pct(b)]);
    }
    case 'buildingSpeed': {
      const r = e.building === 'sawmill' ? RECIPE_BY_ID.board : RECIPE_BY_ID.leg;
      const [a, b] = at((s) => r.time / buildingSpeedMult(s, e.building));
      return pair(`${r.name} time`, [`${fmt(a, 2)}s`, `${fmt(b, 2)}s`]);
    }
    case 'storage': {
      const [a, b] = at((s) => kindCap(s, 'log'));
      return pair('Log space', [fmt(a), fmt(b)]);
    }
    case 'truckLoad': {
      const [a, b] = at((s) => truckLoad(s));
      return pair('Truck takes', [`${fmt(a)}/trip`, `${fmt(b)}/trip`]);
    }
    case 'truckPrice': {
      const [a, b] = at((s) => truckPriceMult(s));
      return pair('Sell prices', [`+${pct(a - 1)}`, `+${pct(b - 1)}`]);
    }
    case 'orderSlots': {
      const [a, b] = at((s) => orderSlots(s));
      return pair('Order slots', [fmt(a), fmt(b)]);
    }
    case 'giantDamage': {
      const [a, b] = at((s) => giantDamageMult(s));
      return pair('Damage per hit', [`x${fmt(a, 2)}`, `x${fmt(b, 2)}`]);
    }
    case 'giantSpeed': {
      const [a, b] = at((s) => giantSpeedMult(s));
      return pair('Crew speed', [`x${fmt(a, 2)}`, `x${fmt(b, 2)}`]);
    }
    case 'giantCrit': {
      const [a, b] = at((s) => giantCritChance(s));
      return pair('Crit chance', [pct(a), pct(b)]);
    }
    case 'giantCrew': {
      const [a, b] = at((s) => crewSlots(s));
      return pair('Crew slots', [fmt(a), fmt(b)]);
    }
    case 'unlockRoles':
      return { what: 'Worker roles', cur: 'off', next: 'on (2x at their job)' };
    case 'bushDuration': {
      const [a, b] = at((s) => frenzySeconds(s));
      return pair('Frenzy', [`${fmt(a)}s`, `${fmt(b)}s`]);
    }
    case 'bushCoins': {
      const [a, b] = at((s) => bushCoinMult(s));
      return pair('Coins per tap', [`x${fmt(a, 2)}`, `x${fmt(b, 2)}`]);
    }
    case 'bushFrequency': {
      const [a, b] = at((s) => BALANCE.bush.interval.map((t) => t / 60 / bushFrequency(s)));
      return pair('Bush every', [`${fmt(a[0])}-${fmt(a[1])}m`, `${fmt(b[0])}-${fmt(b[1])}m`]);
    }
    case 'addPlot':
      return { what: 'Tree plots', cur: `${state.plots.length}`, next: `${state.plots.length + 1}` };
    case 'addStation':
    case 'addFloor': {
      const n = stationsIn(state, e.building).length;
      return { what: 'Stations', cur: `${n}`, next: `${n + 1}` };
    }
    default:
      return null;
  }
}

/** Worker-run stations (auto stations need nobody). */
const staffedStations = (state: GameState) => state.stations.filter((st) => !STATION_TYPES[st.type].auto).length;

let staffCache: { key: string; note: string } | null = null;

/**
 * A new station with no one to run it: "No one to run it - hire first (+3% income)" when there are
 * already at least as many worker-run stations as workers + 1. The change is measured: the chain's
 * income (offline model, with the unmanned trickle) with and without the station. Null otherwise.
 */
export function staffingNote(state: GameState, def: UpgradeDef): string | null {
  const e = def.effect;
  if ((e.type !== 'addStation' && e.type !== 'addFloor') || !hasRoom(state, def)) return null;
  if (staffedStations(state) < state.workers.length + 1) return null;
  const key = [def.id, state.stations.length, state.workers.length, state.plots.length, Object.values(state.upgrades).reduce((a, b) => a + b, 0)].join('|');
  if (staffCache?.key === key) return staffCache.note;
  const now = chainIncomePerSecond(state);
  const next = structuredClone(state);
  addStation(next, e.building);
  const gain = now > 0 ? (chainIncomePerSecond(next) - now) / now : 0;
  const pctText = `${gain >= 0 ? '+' : ''}${Math.round(gain * 100)}%`;
  const note = `No one to run it - hire first (${pctText} income)`;
  staffCache = { key, note };
  return note;
}

/** Who/what an upgrade affects, for the card's last line. */
export function upgradeAffects(def: UpgradeDef): string {
  const e = def.effect;
  switch (e.type) {
    case 'chopSpeed':
      return 'all chopping (taps + workers)';
    case 'growthSpeed':
      return 'every tree plot';
    case 'workerSpeed':
      return 'every worker';
    case 'addWorker':
    case 'addBed':
      return 'the crew';
    case 'unlockRoles':
      return 'Lumberjack, Hauler, Planter';
    case 'buildingSpeed':
      return `every ${BUILDINGS[e.building]?.name ?? e.building} station`;
    case 'storage':
      return 'every warehouse shelf';
    case 'truckLoad':
    case 'truckPrice':
      return 'the delivery truck';
    case 'orderSlots':
      return 'Village orders';
    case 'bushDuration':
    case 'bushCoins':
    case 'bushFrequency':
      return 'the golden Bonus Bush';
    case 'giantDamage':
    case 'giantCrit':
      return 'crew and taps on the Giant Tree';
    case 'giantSpeed':
    case 'giantCrew':
      return 'the Giant crew';
    default:
      return def.desc;
  }
}

// --- Suggested upgrade -----------------------------------------------------------------------

/** Upgrades that ease each bottleneck, best first. */
const FIXES: Record<BottleneckId, string[]> = {
  storageFull: ['warehouseCapacity', 'truckLoad'],
  logsForSaw: ['chopSpeed', 'hireWorker', 'addBed'],
  treesGrowing: ['treeGrowth', 'addPlot'],
  boardsForBench: ['addSaw', 'sawmillSpeed'],
  partsForBench: ['addWorkshopStation', 'workshopSpeed'],
  needHauler: ['cartSize', 'workerSpeed', 'hireWorker'],
  noWorker: ['hireWorker', 'addBed'],
  stumps: ['hireWorker', 'specialization'],
  noBed: ['addBed'],
  idle: [],
};

const usable = (state: GameState, def: UpgradeDef | undefined): def is UpgradeDef =>
  !!def && isVisible(state, def) && !isMaxed(state, def) && hasRoom(state, def);

/**
 * The single most useful upgrade now: the first fix for the biggest bottleneck that can be bought
 * (cost aside); with no bottleneck, the cheapest stat upgrade of the busiest chain. Null if none.
 */
export function suggestedUpgrade(state: GameState, active: Bottleneck[] = bottlenecks(state)): UpgradeDef | null {
  for (const b of active) {
    for (const id of FIXES[b.id]) {
      const def = UPGRADE_BY_ID[id];
      if (usable(state, def)) return def;
    }
  }
  // No bottleneck: the cheapest stat upgrade that speeds up production.
  const prod = ['workshopSpeed', 'sawmillSpeed', 'chopSpeed', 'treeGrowth', 'truckPrice', 'truckLoad'];
  const options = UPGRADES.filter((u) => prod.includes(u.id) && usable(state, u));
  options.sort((a, b) => getCost(state, a) - getCost(state, b));
  return options[0] ?? null;
}

/** The sheet an upgrade is bought from, as the player sees it ("Forest upgrades", "Workers"). */
export function upgradePlace(def: UpgradeDef): string {
  if (def.sheet === 'workers') return 'Workers';
  if (def.sheet === 'city') return 'Village upgrades';
  if (def.sheet === 'giant') return 'Giant Tree upgrades';
  if (def.sheet === 'house') return 'House upgrades';
  const b = BUILDINGS[def.sheet];
  return b ? (def.slotButton ? `${b.name}: empty slot` : `${b.name} upgrades`) : def.sheet;
}

export const roleName = (id: string | null) => (id ? ROLE_BY_ID[id]?.name ?? id : 'Unassigned');
