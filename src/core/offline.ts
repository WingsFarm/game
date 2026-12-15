import { BALANCE } from '../config/balance';
import { STATION_TYPES } from '../config/stations';
import { STORAGE_ID } from '../config/buildings';
import { INSIDE_DOOR_X, interiorDockX, WAREHOUSE } from '../config/layout';
import { PRODUCTS } from '../config/products';
import { RecipeDef } from '../config/recipes';
import { RESOURCE_BY_ID, RESOURCES, ResourceKind } from '../config/resources';
import { TREES } from '../config/trees';
import { addToBig, bigNeeds, heldForOrders, tickBig } from './bigOrder';
import { updateBoost } from './birds';
import { updateCity } from './city';
import { count } from './counters';
import { emitGameEvent } from './events';
import { gearMult } from './gear';
import { crewDps, damageGiant, giantPlayable } from './giant';
import { updateGoals } from './goals';
import { inDemand, noteDemandSold, refreshMarket } from './market';
import { dateKey } from './meta';
import { critAverage, critChance, offlineEfficiency, offlineMaxSeconds, overnightBonusShare } from './modifiers';
import { normalPrice, sellPrice } from './prices';
import { cartCapacity, cartLoadTime, chopMult, growthMult, roleMult, stationSpeed, truckLoad, workerSpeed } from './stats';
import { kindCap, kindOf } from './storage';
import { mapDoorX } from './street';
import { CART_BUILDING, CART_DEST, cartDropSpot, cartHomeSpot, pushSpeed } from './systems/cartSystem';
import { updateWeather } from './systems/weatherSystem';
import { currentRecipe } from './systems/stationSystem';
import { allowedTasks } from './systems/taskSystem';
import { plannedTree } from './systems/treeSystem';
import { autoSellable, truckTakes } from './systems/truckSystem';
import { GameState } from './types';
import { updateExpeditions } from './expeditions';

/**
 * Offline progress: a throughput model, not a replay of every worker.
 *
 * 1. Steady rates per stage come from the state at save time (offlineRates): logs per second from the
 *    plots (growth, chopping, replanting, the cart), and per station its batches per second and the
 *    worker time a batch costs (a worker runs each station; inputs and output go to and from the
 *    warehouse at once). The chain's throughput is whatever its bottleneck allows.
 * 2. Those rates run in BALANCE.offline.chunk-second steps (runChunk) so the warehouse caps and the
 *    truck are checked as time passes.
 * 3. Nothing is wasted: each unit made is counted once, as either stored (shelf room), sold by the
 *    truck (auto-sell on, truck-limited, normal price) or, past the shelf cap, sold at the night price
 *    (normal price x offlineEfficiency), whatever its auto-sell switch says.
 *
 * Pure and Phaser-free: the headless balance simulator (scripts/sim) calls the same functions.
 */

// --- Rates ---------------------------------------------------------------------------------------

/** One station's part in the chain. */
export interface StationRate {
  id: string;
  recipe: RecipeDef;
  /** Batches per second at full speed (machines run day and night). */
  batches: number;
  /** Chain step: 1 for stations fed by logs, 1 + the deepest input's step otherwise. */
  depth: number;
  /** Worker-seconds one batch costs: running it, plus part of the walk over to the station. */
  work: number;
  /** Share of full speed it keeps with nobody at it (BALANCE.stations.unmannedRate; 1 = auto station, needs nobody). */
  unmanned: number;
}

export interface OfflineRates {
  /** Logs per second by log resource (after the chop / replant / cart bottlenecks). */
  logs: Record<string, number>;
  /** Logs per second the plots could grow, before workers and the cart limit them. */
  logsMax: Record<string, number>;
  stations: StationRate[];
  /** Generalist worker-seconds per second left for the stations after the forest and the cart. */
  workBudget: number;
  /** Crew damage per second on the Giant Tree (0 without a playable giant or crew). */
  giantDps: number;
}

const inside = () => BALANCE.worker.insideSpeed;

/** Map px a walk inside `building` from its door to `spot` is worth (screens are drawn bigger). */
function insideLeg(building: string, spot: number): number {
  const door = INSIDE_DOOR_X[building];
  return door === undefined ? 0 : Math.abs(spot - door) / inside();
}

/** Walk length (map px) between two spots, the way walking.ts walks it: out the door, along the street, in. */
export function pathDistance(state: GameState, a: string, aSpot: number, b: string, bSpot: number): number {
  if (a === b) return Math.abs(aSpot - bSpot) / inside();
  return insideLeg(a, aSpot) + Math.abs(mapDoorX(state, a) - mapDoorX(state, b)) + insideLeg(b, bSpot);
}

/** Seconds a worker walks to a station between batches: part of the way from the warehouse. */
function stationWalk(state: GameState, building: string, speed: number): number {
  return (BALANCE.offline.forestWalk * pathDistance(state, STORAGE_ID, WAREHOUSE.dropX, building, interiorDockX)) / speed;
}

/** Round trip (s) of the Forest cart: pushed to the Sawmill, unloaded, pushed back. */
export function cartTrip(state: GameState): number {
  const d = pathDistance(state, CART_BUILDING, cartHomeSpot(), CART_DEST, cartDropSpot());
  return (2 * d) / pushSpeed(state) + BALANCE.cart.unloadTime;
}

const isLog = (res: string) => RESOURCE_BY_ID[res]?.kind === 'log';

/** Units per resource. */
type Bag = Record<string, number>;
const add = (bag: Bag, res: string, n: number) => {
  if (n !== 0) bag[res] = (bag[res] ?? 0) + n;
};

/** Share of the day cycle the crew is awake and working (machines don't sleep). */
export function dayShare(): number {
  const D = BALANCE.day;
  return D.length / (D.length + D.nightMax + D.sleepTime);
}

/** Largest f in [0, 1] with ok(f) (ok is monotone: true at small f). */
function solve(ok: (f: number) => boolean): number {
  if (ok(1)) return 1;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (ok(mid)) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** Steady-state rates of every stage, from the state as it is now. */
export function offlineRates(state: GameState): OfflineRates {
  const awake = dayShare() * BALANCE.offline.workEfficiency;
  const crit = critAverage(state, critChance(state));
  const effort = (w: GameState['workers'][number]) => BALANCE.worker.chopRate * chopMult(state) * roleMult(w, 'chop') * gearMult(state, w, 'chop') * crit;

  // Worker pools (worker-seconds per second). Specialists only do their role; generalists anything.
  let ljEffort = 0; // lumberjacks: chop effort per second
  let planters = 0; // planters: replants per second
  let haulTime = 0; // haulers (the cart only)
  let genTime = 0; // generalists (the only ones who run stations)
  let genEffortSum = 0;
  let anyHauler = false;
  for (const w of state.workers) {
    const tasks = allowedTasks(state, w);
    if (tasks.includes('giant')) continue;
    const general = tasks.includes('chop') && tasks.includes('haul');
    if (general) {
      genTime += awake;
      genEffortSum += effort(w);
    } else if (tasks.includes('chop')) ljEffort += effort(w) * awake;
    else if (tasks.includes('replant')) planters += (roleMult(w, 'replant') / BALANCE.worker.replantTime) * awake;
    else if (tasks.includes('haul')) haulTime += awake;
    if (tasks.includes('haul')) anyHauler = true;
  }
  const genEffort = genTime > 0 ? genEffortSum / (genTime / awake) : 0; // effort per generalist-second

  // Stations: batch rate (one worker at it), chain depth, worker time per batch.
  const speed = workerSpeed(state);
  const stations: StationRate[] = [];
  for (const st of state.stations) {
    if (st.off) continue;
    // What it's set to: a batch still in progress (perhaps of the recipe before) doesn't last the absence.
    const recipe = currentRecipe(state, st.job ? { ...st, job: null } : st);
    if (!recipe) continue;
    const time = recipe.time / stationSpeed(state, st);
    // A worker re-picks a task after each batch: often the same station, sometimes after a walk.
    const work = time + stationWalk(state, st.building, speed) / BALANCE.offline.tripBatches;
    // Stations only run while someone works them: not at night (auto stations would run on).
    const share = STATION_TYPES[st.type].auto ? 1 : awake;
    const unmanned = STATION_TYPES[st.type].auto ? 1 : state.meta.tutorial.done ? BALANCE.stations.unmannedRate : 0;
    stations.push({ id: st.id, recipe, batches: share / time, depth: 0, work, unmanned });
  }
  setDepths(stations);

  // Forest: logs the plots could grow per second (growth + one chop + one replant per cycle, plus the
  // wait for a free worker).
  const logsMax: Bag = {};
  const chopNeed: Bag = {}; // effort per log
  const perTree: Bag = {}; // logs per felled tree
  const avgEffort = genEffort || (ljEffort > 0 ? ljEffort / Math.max(awake, 1e-9) : BALANCE.worker.chopRate);
  for (const p of state.plots) {
    const tree = TREES[plannedTree(p)];
    const grow = tree.growTimes.reduce((a, b) => a + b, 0) / growthMult(state);
    const cycle = grow + tree.chopEffort / Math.max(avgEffort, 1e-9) + BALANCE.worker.replantTime + BALANCE.offline.treeWait;
    add(logsMax, tree.log, tree.logs / cycle);
    chopNeed[tree.log] = tree.chopEffort / tree.logs;
    perTree[tree.log] = tree.logs;
  }
  // Worker time the stations need at full speed, as far as inputs allow: an hour of the plots' logs
  // plus the stock on hand (a bench with no boards coming needs nobody).
  const flow: Bag = { ...state.stock };
  for (const [log, n] of Object.entries(logsMax)) add(flow, log, n * 3600);
  const targets = planTargets(stations, flow, 3600);
  const fullWork = stationPass(stations, { ...flow }, 3600, 1, {}, {}, targets).work / 3600;
  // What the chain itself needs; the rest (fullWork - stationWork) only makes spare goods.
  const stationWork = targets ? stationPass(stations, { ...flow }, 3600, 1, {}, {}, targets, 0).work / 3600 : fullWork;
  // Seconds a generalist walks to the Forest for a task: part of the way from the warehouse.
  const forestWalk = (BALANCE.offline.forestWalk * pathDistance(state, STORAGE_ID, WAREHOUSE.dropX, CART_BUILDING, cartHomeSpot())) / speed;
  const cartCost = cartTrip(state) / Math.max(1, cartCapacity(state)); // worker-seconds per log
  // Logs/s the owner pushes; with nobody who hauls, logs only go in one per cartLoadTime.
  const ownerCart = Math.min(cartCapacity(state) / (cartTrip(state) + BALANCE.cart.ownerDelay), 1 / cartLoadTime(state));
  /** Generalist time the forest takes for these logs per second (Infinity: can't be done). */
  const forestTime = (logs: Bag) => {
    let effort = 0;
    let replants = 0;
    for (const [log, n] of Object.entries(logs)) {
      effort += n * chopNeed[log];
      replants += n / perTree[log];
    }
    const effortLeft = Math.max(0, effort - ljEffort);
    const replantLeft = Math.max(0, replants - planters);
    if (effortLeft > 1e-12 && genEffort <= 0) return Infinity;
    if (replantLeft > 1e-12 && genTime <= 0) return Infinity;
    // Generalists also walk out to the Forest for each chop and each replant (from wherever they were).
    const trees = (effortLeft > 0 ? effortLeft / Math.max(1e-9, effort) : 0) * (replants);
    return (effortLeft > 0 ? effortLeft / genEffort : 0) + replantLeft * (BALANCE.worker.replantTime + forestWalk) + trees * forestWalk;
  };
  /**
   * The crew can grow and cart this many logs per second while the stations run at share g. Haulers
   * only push the cart; generalists cover the forest, the stations and the rest of the cart.
   */
  const fits = (logs: Bag, g: number, spare = 0) => {
    const gen = forestTime(logs) + g * stationWork + spare * (fullWork - stationWork);
    if (gen > genTime + 1e-12) return false;
    const total = Object.values(logs).reduce((a, n) => a + n, 0);
    // Nobody who hauls: the owner pushes the cart.
    if (!anyHauler) return total <= ownerCart + 1e-12;
    return gen + Math.max(0, total * cartCost - haulTime) <= genTime + 1e-12;
  };
  const scaled = (bag: Bag, k: number, plus: Bag = {}) => {
    const out: Bag = { ...plus };
    for (const [log, n] of Object.entries(bag)) add(out, log, n * k);
    return out;
  };
  // First what the chain can use (the saws' intake, the truck's share of logs on auto-sell) together
  // with the stations at the same share g...
  const useful: Bag = {};
  const truckRaw = BALANCE.truck.rawLoad / BALANCE.truck.interval;
  for (const [log, max] of Object.entries(logsMax)) {
    let use = stations.reduce((sum, st) => sum + st.batches * (st.recipe.input[log] ?? 0), 0);
    if (autoSellable(state, log)) use += truckRaw;
    useful[log] = Math.min(max, use);
  }
  const g = solve((x) => fits(scaled(useful, x), x));
  const base = scaled(useful, g);
  // ...then spare goods from stations the chain doesn't need at full speed...
  const r = g >= 1 ? solve((x) => fits(base, 1, x)) : 0;
  // ...then the crew's spare time chops the rest (it fills the shelves, the overflow is sold).
  const extra: Bag = {};
  for (const [log, max] of Object.entries(logsMax)) extra[log] = Math.max(0, max - (base[log] ?? 0));
  const h = solve((x) => fits(scaled(extra, x, base), g, r));
  const logs = scaled(extra, h, base);
  const workBudget = g * stationWork + r * (fullWork - stationWork);

  const giantDps = giantPlayable(state) ? crewDps(state) : 0;
  return { logs, logsMax, stations, workBudget, giantDps };
}

/** Chain step of each station: logs are step 0, a station is one past its deepest input's makers. */
function setDepths(stations: StationRate[]) {
  const resDepth = (res: string, seen: Set<string>): number => {
    if (isLog(res)) return 0;
    let d = 0;
    for (const s of stations) {
      if (!(res in s.recipe.output) || seen.has(s.id)) continue;
      seen.add(s.id);
      d = Math.max(d, stationDepth(s, seen));
      seen.delete(s.id);
    }
    return d;
  };
  const stationDepth = (s: StationRate, seen: Set<string>): number =>
    1 + Math.max(0, ...Object.keys(s.recipe.input).map((r) => resDepth(r, seen)));
  for (const s of stations) s.depth = stationDepth(s, new Set([s.id]));
  stations.sort((a, b) => a.depth - b.depth);
}

// --- Running the rates ----------------------------------------------------------------------------

/** Where every unit went (totals over the absence). stock0 + produced - consumed - truck - overflow = stock. */
export interface OfflineLedger {
  produced: Bag;
  consumed: Bag;
  /** Sold by the truck (auto-sell on), normal price. */
  truck: Bag;
  /** Past the shelf cap: sold at the night price. */
  overflow: Bag;
  truckCoins: number;
  overflowCoins: number;
  /** Night sales in coins per item (prices can change at midnight). */
  overflowBy: Bag;
  /** Taken by the started Big Order (core/bigOrder.ts). */
  order: Bag;
  /** Sold while in demand (analytics). */
  demandSold: Bag;
  /** Seconds run so far. */
  time: number;
  giantDamage: number;
}

export const emptyLedger = (): OfflineLedger => ({
  produced: {}, consumed: {}, truck: {}, overflow: {}, truckCoins: 0, overflowCoins: 0, overflowBy: {}, order: {}, demandSold: {}, time: 0, giantDamage: 0,
});

/** Batches per station id (for one chunk). */
type Plan = Map<string, number>;

/**
 * Stations for one chunk: in chain order, each step shares its inputs among its stations. `s` scales
 * every station (the worker-time bottleneck). With `targets`, a contested input goes first to what the
 * next steps will use (each station up to its target), and only then, in proportion, to the rest:
 * boards make the legs a chair waits for before more seats, as online (stationSystem overShare).
 * `spare` = the crew's share for what goes past the targets: the chain is staffed first, as online
 * (BALANCE.tasks.surplus), so an extra station never takes hours from the ones the chain needs.
 * Mutates pool / produced / consumed; returns the worker-seconds used and the batches run.
 */
function stationPass(stations: StationRate[], pool: Bag, dt: number, s: number, produced: Bag, consumed: Bag, targets?: Plan, spare = s) {
  let work = 0;
  const done: Plan = new Map();
  /** Run each station of a step for up to want(st) batches, inputs shared in proportion. */
  const run = (step: StationRate[], want: (st: StationRate) => number, share0 = s) => {
    const demand: Bag = {};
    for (const st of step) for (const [res, q] of Object.entries(st.recipe.input)) add(demand, res, want(st) * q);
    const share: Bag = {};
    for (const [res, n] of Object.entries(demand)) share[res] = n > 0 ? Math.min(1, Math.max(0, pool[res] ?? 0) / n) : 1;
    for (const st of step) {
      const k = Math.min(1, ...Object.keys(st.recipe.input).map((r) => share[r] ?? 1));
      const batches = want(st) * k;
      if (!(batches > 0)) continue;
      for (const [res, q] of Object.entries(st.recipe.input)) {
        pool[res] = (pool[res] ?? 0) - batches * q;
        add(consumed, res, batches * q);
      }
      for (const [res, q] of Object.entries(st.recipe.output)) {
        add(pool, res, batches * q);
        add(produced, res, batches * q);
      }
      // Only the staffed part of the batches costs worker time (the rest is the unmanned trickle).
      const eff = runShare(st, share0);
      work += eff > 0 ? (batches * st.work * staffedShare(st, share0)) / eff : 0;
      done.set(st.id, (done.get(st.id) ?? 0) + batches);
    }
  };
  for (let i = 0; i < stations.length; ) {
    let j = i;
    while (j < stations.length && stations[j].depth === stations[i].depth) j++;
    const step = stations.slice(i, j);
    i = j;
    const full = (st: StationRate) => st.batches * dt * runShare(st, s);
    if (!targets) {
      run(step, full);
      continue;
    }
    const first = (st: StationRate) => Math.min(full(st), (targets.get(st.id) ?? Infinity) * runShare(st, s));
    run(step, first);
    run(step, (st) => Math.max(0, st.batches * dt * runShare(st, spare) - (done.get(st.id) ?? 0)), spare);
  }
  return { work, done };
}

/** Share of full speed a station runs at when the crew covers share s of it: the crew's part plus the trickle on the rest. */
const runShare = (st: StationRate, s: number) => s + (1 - s) * st.unmanned;
/** The part of runShare a worker stands for (auto stations: none). */
const staffedShare = (st: StationRate, s: number) => (st.unmanned >= 1 ? 0 : s);

/**
 * How many batches each station should get first, so the chain stays balanced: a station whose output
 * later steps use is sized to what those steps manage (with headroom to grow), found by a few passes;
 * stations at the end of the chain (and outputs nobody uses) have no limit.
 */
function planTargets(stations: StationRate[], pool: Bag, dt: number): Plan | undefined {
  const consumers = new Map<string, StationRate[]>();
  for (const st of stations) {
    consumers.set(st.id, stations.filter((c) => c.depth > st.depth && Object.keys(st.recipe.output).some((r) => r in c.recipe.input)));
  }
  if (![...consumers.values()].some((c) => c.length)) return undefined;
  const { headroom, minShare, passes } = BALANCE.offline.balance;
  let targets: Plan | undefined;
  let done = stationPass(stations, { ...pool }, dt, 1, {}, {}).done;
  for (let k = 0; k < passes; k++) {
    targets = new Map();
    for (const st of stations) {
      const cs = consumers.get(st.id)!;
      if (!cs.length) continue;
      let need = 0;
      for (const [res, out] of Object.entries(st.recipe.output)) {
        let n = 0;
        for (const c of cs) {
          const rate = Math.max((done.get(c.id) ?? 0) * headroom, c.batches * dt * minShare);
          n += rate * (c.recipe.input[res] ?? 0);
        }
        need = Math.max(need, n / out);
      }
      targets.set(st.id, need);
    }
    done = stationPass(stations, { ...pool }, dt, 1, {}, {}, targets).done;
  }
  return targets;
}

interface ChunkOptions {
  /** Estimate only: no shelf caps, no truck (everything made counts as made). */
  estimate?: boolean;
}

/**
 * dt seconds of offline production on `pool` (the warehouse stock). Logs come in, stations run as far
 * as their inputs and the workers allow, the truck sells auto-sell items, and whatever is past a
 * category's shelf cap is sold at the night price.
 */
export function runChunk(state: GameState, rates: OfflineRates, pool: Bag, dt: number, ledger: OfflineLedger, opts: ChunkOptions = {}) {
  const produced: Bag = {};
  const consumed: Bag = {};
  for (const [log, n] of Object.entries(rates.logs)) {
    add(pool, log, n * dt);
    add(produced, log, n * dt);
  }
  // Worker bottleneck: the largest share of full speed whose station work fits the crew's hours.
  const budget = rates.workBudget * dt;
  const targets = planTargets(rates.stations, pool, dt);
  const trial = (s: number, spare: number) => stationPass(rates.stations, { ...pool }, dt, s, {}, {}, targets, spare).work <= budget + 1e-9;
  // The chain first; spare goods only with hours left over.
  const s = solve((x) => trial(x, targets ? 0 : x));
  const spare = !targets ? s : s >= 1 ? solve((x) => trial(1, x)) : 0;
  stationPass(rates.stations, pool, dt, s, produced, consumed, targets, spare);
  for (const [res, n] of Object.entries(produced)) add(ledger.produced, res, n);
  for (const [res, n] of Object.entries(consumed)) add(ledger.consumed, res, n);
  if (opts.estimate) return;

  // The started Big Order takes what it needs first, while its window lasts.
  const big = state.city.big?.started && ledger.time < state.city.big.left ? state.city.big : null;
  ledger.time += dt;
  const bigLeft = (res: string) => (big ? bigNeeds(big, res) - (ledger.order[res] ?? 0) : 0);
  for (const { res } of big?.items ?? []) {
    const n = Math.min(bigLeft(res), Math.floor((pool[res] ?? 0) + 1e-9) - heldForOrders(state, res));
    if (n <= 0) continue;
    pool[res] -= n;
    add(ledger.order, res, n);
  }

  // Truck: auto-sell items go as they would online, trip by trip (furniture load + bulk load).
  const trips = dt / BALANCE.truck.interval;
  let room = truckLoad(state) * trips;
  for (const p of PRODUCTS) {
    if (room <= 0) break;
    const n = Math.min(room, Math.max(0, pool[p.id] ?? 0));
    if (n <= 0 || bigLeft(p.id) > 0 || !truckTakes(state, p.id)) continue;
    sellUnits(state, pool, ledger, p.id, n, 'truck');
    room -= n;
  }
  let raw = BALANCE.truck.rawLoad * trips;
  const usedNow = new Set(Object.keys(consumed));
  for (const { id: res, kind } of RESOURCES) {
    if (raw <= 0) break;
    if (kind === 'product' || !autoSellable(state, res)) continue;
    // Only spare goods (truckSystem rawSurplus): what no running station takes, or past half the shelf.
    const have = Math.max(0, pool[res] ?? 0);
    const spare = usedNow.has(res) ? Math.max(0, kindTotal(pool, kind) - kindCap(state, kind) / 2) : have;
    const n = Math.min(raw, have, spare);
    if (n <= 0) continue;
    sellUnits(state, pool, ledger, res, n, 'truck');
    raw -= n;
  }

  // Shelves: past a category's cap, this chunk's new units are sold at the night price.
  const kinds = new Set(Object.keys(produced).map(kindOf));
  for (const kind of kinds) {
    const excess = kindTotal(pool, kind) - kindCap(state, kind);
    if (excess <= 1e-9) continue;
    const fresh = Object.keys(produced)
      .filter((r) => kindOf(r) === kind)
      .map((r) => ({ r, n: Math.min(Math.max(0, pool[r] ?? 0), (produced[r] ?? 0) - (consumed[r] ?? 0)) }))
      .filter((x) => x.n > 0);
    const total = fresh.reduce((a, x) => a + x.n, 0);
    if (total <= 0) continue;
    const take = Math.min(excess, total);
    for (const x of fresh) sellUnits(state, pool, ledger, x.r, (take * x.n) / total, 'overflow');
  }
}

const kindTotal = (pool: Bag, kind: ResourceKind) => RESOURCES.reduce((n, r) => (r.kind === kind ? n + Math.max(0, pool[r.id] ?? 0) : n), 0);

function sellUnits(state: GameState, pool: Bag, ledger: OfflineLedger, res: string, n: number, how: 'truck' | 'overflow') {
  if (n <= 0) return;
  pool[res] = (pool[res] ?? 0) - n;
  if (inDemand(state, res)) add(ledger.demandSold, res, n);
  if (how === 'truck') {
    add(ledger.truck, res, n);
    ledger.truckCoins += n * sellPrice(state, res);
  } else {
    add(ledger.overflow, res, n);
    const coins = n * sellPrice(state, res) * offlineEfficiency(state);
    ledger.overflowCoins += coins;
    add(ledger.overflowBy, res, coins);
  }
}

/** Coins per second the chain makes at normal prices (its net output valued at sell prices). */
export function chainIncomePerSecond(state: GameState, rates = offlineRates(state)): number {
  const ledger = emptyLedger();
  const seconds = 3600;
  runChunk(state, rates, {}, seconds, ledger, { estimate: true });
  let coins = 0;
  for (const [res, n] of Object.entries(ledger.produced)) {
    const net = n - (ledger.consumed[res] ?? 0);
    if (net > 0) coins += net * normalPrice(state, res);
  }
  return coins / seconds;
}

/** Estimated income of a full day (24 h) at the current chain throughput and normal prices. */
export const estimatedDailyIncome = (state: GameState) => chainIncomePerSecond(state) * 86400;

// --- Applying an absence --------------------------------------------------------------------------

export interface OfflineReport {
  /** Seconds that earned progress (the absence, capped). */
  seconds: number;
  /** Seconds actually away. */
  away: number;
  /** The cap that applied (base + Night Shift). */
  maxSeconds: number;
  capped: boolean;
  /** Net shelf change per category (whole units). */
  stored: Partial<Record<ResourceKind, number>>;
  /** Net shelf change per item (whole units, non-zero only). */
  storedItems: Record<string, number>;
  /** Sold by the truck (auto-sell): units per item, coins. */
  truck: { items: Record<string, number>; units: number; coins: number };
  /** Shelves full: sold at the night price. Units and coins per item. */
  overflow: { items: Record<string, { units: number; coins: number }>; units: number; coins: number; efficiency: number };
  /** Coins from sales (truck + overflow). */
  sales: number;
  /** Overnight Bonus paid (null when it didn't apply). */
  bonus: { coins: number; share: number } | null;
  /** Everything credited: sales + bonus. */
  coins: number;
  /** Units sold in all. */
  sold: number;
  /** Damage the crew dealt to Giant Trees while away (0 if none). */
  giantDamage: number;
  /** The Big Order that was running: units it took, and whether it was filled (paid on top of `coins`) or ran out. */
  bigOrder: { title: string; units: number; result: 'open' | 'done' | 'expired' } | null;
  /** The rewarded ad doubled the coins. */
  doubled?: boolean;
}

/** Seconds away by the wall clock; a clock set back (now before the save) counts as no time. */
export const awaySeconds = (savedAt: number, now: number) => (Number.isFinite(savedAt) && now > savedAt ? (now - savedAt) / 1000 : 0);

/**
 * Fast-forward `seconds` of production (already capped) on the state: chunks of BALANCE.offline.chunk.
 * Updates stock, coins, stats, counters and the Giant; returns the ledger.
 * `from` (ms) = when the absence began: market prices change at each midnight passed (omitted: they hold).
 */
export function simulateOffline(state: GameState, seconds: number, from?: number): OfflineLedger {
  const ledger = emptyLedger();
  let rates = offlineRates(state);
  const pool: Bag = { ...state.stock };
  const stock0: Bag = { ...state.stock };
  const chunk = BALANCE.offline.chunk;
  for (let t = 0; t < seconds; t += chunk) {
    const dt = Math.min(chunk, seconds - t);
    const day = from === undefined ? undefined : dateKey(new Date(from + t * 1000));
    if (day && day !== state.city.market?.day) refreshMarket(state, day, from! + t * 1000);
    runChunk(state, rates, pool, dt, ledger);
    // Booked under the day it was sold on.
    for (const [res, n] of Object.entries(ledger.demandSold)) noteDemandSold(state, res, n);
    ledger.demandSold = {};
    // Giant Tree: the crew's damage; a giant that falls is replaced by the next (rates follow it).
    if (state.giant.boost > 0) state.giant.boost = Math.max(0, state.giant.boost - dt);
    if (giantPlayable(state)) {
      state.giant.time += dt;
      const dps = crewDps(state);
      if (dps > 0) {
        damageGiant(state, dps * dt, 'crew');
        ledger.giantDamage += dps * dt;
      }
    }
    // A crew back from an expedition works from then on (until then it was missing here).
    const home = state.workers.length;
    updateExpeditions(state, dt);
    if (state.workers.length !== home) rates = offlineRates(state);
  }
  // Whole units stay on the shelves; a fraction of a new unit goes with the night sale.
  for (const res of new Set([...Object.keys(pool), ...Object.keys(stock0)])) {
    const v = pool[res] ?? 0;
    const whole = Math.floor(v + 1e-9);
    const frac = v - whole;
    if (frac > 1e-9 && (ledger.produced[res] ?? 0) > 0) sellUnits(state, pool, ledger, res, frac, 'overflow');
    const end = Math.max(0, Math.floor((pool[res] ?? 0) + 1e-9));
    if (end > 0) state.stock[res] = end;
    else delete state.stock[res];
  }
  return ledger;
}

/** Credit sales coins with the usual stats and mission counters. */
function credit(state: GameState, coins: number, units: number) {
  state.coins += coins;
  state.stats.earned += coins;
  state.stats.sold += units;
  count(state, 'earned', coins);
  if (units > 0) count(state, 'sold', units);
}

/** The Overnight Bonus is due: away long enough, bought, and not paid yet today. */
export function overnightDue(state: GameState, away: number, today: string): boolean {
  return overnightBonusShare(state) > 0 && away >= BALANCE.offline.overnight.minHours * 3600 && state.meta.overnight?.lastDate !== today;
}

/**
 * Progress while the game wasn't running. awaySeconds is wall-clock time since the save; it is capped
 * at offlineMaxSeconds (Night Shift). `now` picks the local day for the Overnight Bonus.
 * Returns null when the absence is too short to bother.
 */
export function applyOfflineProgress(state: GameState, away: number, now = Date.now()): OfflineReport | null {
  if (!(away >= BALANCE.offline.minSeconds)) {
    updateExpeditions(state, away);
    tickBig(state, away);
    return null;
  }
  const maxSeconds = offlineMaxSeconds(state);
  const seconds = Math.min(away, maxSeconds);
  const today = dateKey(new Date(now));
  // The bonus is sized from the chain as it was when the player left.
  const bonusShare = overnightDue(state, away, today) ? overnightBonusShare(state) : 0;
  const bonusCoins = bonusShare > 0 ? Math.round(estimatedDailyIncome(state) * bonusShare) : 0;
  const stock0 = { ...state.stock };

  const ledger = simulateOffline(state, seconds, now - away * 1000);
  refreshMarket(state, today, now);
  // The Big Order: what it collected, then its clock (real time, past the offline cap too).
  const big = state.city.big;
  const bigUnits = addToBig(state, ledger.order);
  const bigDone = !!big && !state.city.big;
  tickBig(state, away);
  // Expeditions run on real time: what's past the offline cap counts for them too.
  updateExpeditions(state, away - seconds);

  // World clocks: days pass, weather moves on, a sales boost runs out. Order deadlines only run live.
  const D = BALANCE.day;
  state.day.count += Math.floor(seconds / (D.length + D.nightMax + D.sleepTime));
  updateWeather(state, seconds);
  updateBoost(state, seconds);
  updateCity(state, seconds, false);

  const truckCoins = Math.round(ledger.truckCoins);
  const overflowCoins = Math.round(ledger.overflowCoins);
  const sum = (b: Bag) => Object.values(b).reduce((a, n) => a + n, 0);
  const sold = Math.round(sum(ledger.truck) + sum(ledger.overflow));
  credit(state, truckCoins + overflowCoins, sold);
  for (const [res, n] of Object.entries(ledger.truck)) count(state, `sold:${res}`, Math.round(n));
  for (const [res, n] of Object.entries(ledger.overflow)) count(state, `sold:${res}`, Math.round(n));
  for (const [res, n] of Object.entries(ledger.produced)) if (!isLog(res)) count(state, `made:${res}`, Math.round(n));
  const fells = Object.entries(ledger.produced).reduce((a, [res, n]) => {
    const tree = Object.values(TREES).find((t) => t.log === res);
    return tree ? a + n / tree.logs : a;
  }, 0);
  if (fells >= 1) count(state, 'fell', Math.floor(fells));

  let bonus: OfflineReport['bonus'] = null;
  if (bonusShare > 0) {
    state.meta.overnight = { lastDate: today };
    if (bonusCoins > 0) credit(state, bonusCoins, 0);
    bonus = { coins: bonusCoins, share: bonusShare };
    emitGameEvent('overnight_bonus', { coins: bonusCoins, share: bonusShare });
  }
  updateGoals(state);

  const storedItems: Record<string, number> = {};
  const stored: Partial<Record<ResourceKind, number>> = {};
  for (const res of new Set([...Object.keys(stock0), ...Object.keys(state.stock)])) {
    const d = (state.stock[res] ?? 0) - (stock0[res] ?? 0);
    if (d === 0) continue;
    storedItems[res] = d;
    stored[kindOf(res)] = (stored[kindOf(res)] ?? 0) + d;
  }
  const overflowItems: OfflineReport['overflow']['items'] = {};
  const eff = offlineEfficiency(state);
  for (const [res, n] of Object.entries(ledger.overflow)) overflowItems[res] = { units: n, coins: ledger.overflowBy[res] ?? 0 };
  if (ledger.giantDamage > 0) emitGameEvent('giant_damage_session', { damage: Math.round(ledger.giantDamage), source: 'offline' });
  emitGameEvent('offline_progress', { seconds: Math.round(seconds), coins: truckCoins + overflowCoins + bonusCoins, capped: away > maxSeconds ? 1 : 0 });
  return {
    seconds,
    away,
    maxSeconds,
    capped: away > maxSeconds,
    stored,
    storedItems,
    truck: { items: ledger.truck, units: sum(ledger.truck), coins: truckCoins },
    overflow: { items: overflowItems, units: sum(ledger.overflow), coins: overflowCoins, efficiency: eff },
    sales: truckCoins + overflowCoins,
    bonus,
    coins: truckCoins + overflowCoins + bonusCoins,
    sold,
    giantDamage: ledger.giantDamage,
    bigOrder: big ? { title: big.title, units: bigUnits, result: bigDone ? 'done' : state.city.big ? 'open' : 'expired' } : null,
  };
}

/** Rewarded ad on the popup: the coins of this absence once more. Returns the coins added (0 if already doubled). */
export function doubleOfflineCoins(state: GameState, report: OfflineReport): number {
  if (report.doubled || report.coins <= 0) return 0;
  report.doubled = true;
  state.coins += report.coins;
  state.stats.earned += report.coins;
  count(state, 'earned', report.coins);
  emitGameEvent('offline_doubled', { coins: report.coins });
  return report.coins;
}

