import { BALANCE } from '../../config/balance';
import { BUILDINGS } from '../../config/buildings';
import { RECIPE_BY_ID, RecipeDef, recipesFor } from '../../config/recipes';
import { STATION_TYPES } from '../../config/stations';
import { addItems, findStation, sumItems } from '../GameState';
import { roleMult, stationSpeed } from '../stats';
import { addStock, kindOf, kindPending, kindStock, pendingOf, productionBlocked, stockOf, storageCap, storedResources } from '../storage';
import { GameState, Phase, StationState } from '../types';
import { isRecipeLocked } from '../unlocks';
import { gearMult } from '../gear';
import { count } from '../counters';

/** Why a station is or isn't working. Shown on the station and drives worker choices. */
export type StationStatus =
  | { kind: 'working' }
  | { kind: 'ready' } // can start a batch
  | { kind: 'waiting'; resource: string } // input missing in the warehouse
  | { kind: 'fetch'; resource: string } // input in the warehouse, waiting for a hauler to bring it
  | { kind: 'full'; resource: string } // warehouse full of the output
  | { kind: 'dockFull' } // dock waiting for a hauler
  | { kind: 'noRecipe' }
  | { kind: 'off' }; // switched off by the player

/**
 * Recipe the station would run now: the batch in progress, the chosen recipe, or (auto) the first it
 * has inputs for. None while switched off.
 */
export function currentRecipe(state: GameState, st: StationState): RecipeDef | null {
  if (st.job) return RECIPE_BY_ID[st.job.recipe];
  if (st.off) return null;
  if (st.recipe) return RECIPE_BY_ID[st.recipe] ?? null;
  const options = recipesFor(st.type).filter((r) => !isRecipeLocked(state, r));
  return options.find((r) => hasInputs(state, r, st)) ?? options[0] ?? null;
}

/** Items of an input on hand for a station: in its tray, plus on the way to it. */
export const trayOf = (st: StationState, res: string) => st.tray?.[res] ?? 0;
/** Tray room for an input: trayBatches batches of the current recipe. */
export const trayCap = (r: RecipeDef, res: string) => (r.input[res] ?? 0) * BALANCE.trayBatches;
/** The station could get its inputs: tray + warehouse. */
const hasInputs = (state: GameState, r: RecipeDef, st?: StationState) =>
  Object.entries(r.input).every(([res, n]) => (st ? trayOf(st, res) : 0) + stockOf(state, res) >= n);

export function stationStatus(state: GameState, st: StationState): StationStatus {
  if (st.job) return { kind: 'working' };
  if (st.off) return { kind: 'off' };
  const r = currentRecipe(state, st);
  if (!r) return { kind: 'noRecipe' };
  const fullOut = Object.keys(r.output).find((res) => productionBlocked(state, res) || overShare(state, res));
  if (fullOut) return { kind: 'full', resource: fullOut };
  const dock = state.buildings[st.building].dock;
  if (sumItems(dock) + sumItems(r.output) > (BUILDINGS[st.building].dockCapacity ?? Infinity)) return { kind: 'dockFull' };
  // Batches start from the tray only: short there, either a hauler is due (it's in the warehouse) or nothing to bring.
  const missing = Object.entries(r.input).find(([res, n]) => trayOf(st, res) < n);
  if (missing) {
    const [res, n] = missing;
    return trayOf(st, res) + stockOf(state, res) + incomingTo(state, st.id, res) >= n ? { kind: 'fetch', resource: res } : { kind: 'waiting', resource: res };
  }
  return { kind: 'ready' };
}

/**
 * Shelves are shared per category: once one is half full, an item already holding its equal share
 * (cap / items in play) stops being made, so the rest stays free for the others. Without it the Legs
 * bench fills the Parts shelf and no Backrest can ever be made for the first chair.
 */
function overShare(state: GameState, res: string): boolean {
  const kind = kindOf(res);
  const cap = storageCap(state, res);
  if (kindStock(state, kind) + kindPending(state, kind) < cap / 2) return false;
  const items = storedResources(state).filter((r) => r.kind === kind).length;
  return stockOf(state, res) + pendingOf(state, res) >= Math.ceil(cap / Math.max(1, items));
}

/** Has work right now (a batch in progress, or one can start). */
export const canRun = (state: GameState, st: StationState) => {
  const k = stationStatus(state, st).kind;
  return k === 'working' || k === 'ready';
};

/** Batches the warehouse could feed right now (max 5), for task priority. */
export function batchesAvailable(state: GameState, st: StationState): number {
  if (!canRun(state, st)) return 0;
  const r = currentRecipe(state, st)!;
  const n = Math.min(...Object.entries(r.input).map(([res, need]) => Math.floor((trayOf(st, res) + stockOf(state, res)) / need)));
  return Math.min(5, (st.job ? 1 : 0) + n);
}

/** Advance a station by `seconds` of work (at speed 1). Starts a batch if needed. Returns true if it worked. */
export function workStation(state: GameState, st: StationState, seconds: number): boolean {
  if (!st.job) {
    if (stationStatus(state, st).kind !== 'ready') return false;
    const r = currentRecipe(state, st)!;
    for (const [res, n] of Object.entries(r.input)) addItems(st.tray!, res, -n);
    st.job = { recipe: r.id, progress: 0 };
  }
  const recipe = RECIPE_BY_ID[st.job.recipe];
  st.job.progress += seconds * stationSpeed(state, st);
  if (st.job.progress >= recipe.time) {
    const dock = state.buildings[st.building].dock;
    for (const [res, n] of Object.entries(recipe.output)) {
      addItems(dock, res, n);
      count(state, `made:${res}`, n);
    }
    st.job = null;
  }
  return true;
}

export const jobProgress = (st: StationState) => (st.job ? Math.min(1, st.job.progress / RECIPE_BY_ID[st.job.recipe].time) : 0);

/** Auto stations run on their own. Others work while their workers stand at them in the WORKING phase; their work adds up. */
export function updateStations(state: GameState, dt: number) {
  for (const st of state.stations) {
    if (STATION_TYPES[st.type].auto) {
      workStation(state, st, dt);
      continue;
    }
    if (st.workers.length === 0) continue;
    let power = 0;
    const kind = STATION_TYPES[st.type].task;
    for (const id of st.workers) {
      const w = state.workers.find((x) => x.id === id);
      if (w && w.phase === Phase.WORKING && w.task?.stationId === st.id) power += roleMult(w, kind) * gearMult(state, w, 'craft');
    }
    if (power > 0) workStation(state, st, dt * power);
  }
}

/** Player picks a recipe for a choosable station. The batch in progress finishes first. */
export function setRecipe(state: GameState, stationId: string, recipeId: string): boolean {
  const st = findStation(state, stationId);
  const r = RECIPE_BY_ID[recipeId];
  if (!st || !r || r.station !== st.type || !STATION_TYPES[st.type].choosable || isRecipeLocked(state, r)) return false;
  st.recipe = recipeId;
  st.off = false;
  returnUnneeded(state, st);
  return true;
}

/** Tray items the current recipe doesn't use go back to the warehouse (recipe changed). */
export function returnUnneeded(state: GameState, st: StationState) {
  const r = currentRecipe(state, st);
  for (const [res, n] of Object.entries(st.tray ?? {})) {
    if (n > 0 && !(r && res in r.input)) {
      addStock(state, res, n);
      delete st.tray![res];
    }
  }
}

/**
 * 0..1: how short the rest of the chain is on this station's output. For every other station whose
 * recipe uses it, count the batches already covered (warehouse + on the way + in that station's tray);
 * the worst-covered consumer decides. Nothing covered -> 1, plenty -> near 0. No consumer (furniture
 * the truck sells) -> 0.5. Haulers feed the station making the shortest part first, so e.g. the legs
 * bench gets boards before the seats bench while a chair waits on legs.
 */
export function outputNeed(state: GameState, st: StationState): number {
  const r = currentRecipe(state, st);
  const out = r ? Object.keys(r.output)[0] : undefined;
  if (!out) return 0.5;
  let worst = Infinity;
  for (const other of state.stations) {
    if (other.id === st.id || other.off) continue;
    const need = currentRecipe(state, other)?.input[out];
    if (!need) continue;
    const have = stockOf(state, out) + pendingOf(state, out) + trayOf(other, out) + incomingTo(state, other.id, out);
    worst = Math.min(worst, have / need);
  }
  return worst === Infinity ? 0.5 : 1 / (1 + worst);
}

/** Load being carried to a station's tray by haulers. */
export function incomingTo(state: GameState, stationId: string, res: string): number {
  let n = 0;
  for (const w of state.workers) {
    const t = w.task;
    if (t?.kind === 'haul' && t.toStation === stationId && t.resource === res) n += w.carrying?.amount ?? t.amount ?? 0;
  }
  return n;
}

/** Player tap on a station whose tray is short: bring one batch straight from the warehouse. */
export function fetchOneBatch(state: GameState, st: StationState): boolean {
  const r = currentRecipe(state, st);
  if (!r || st.job) return false;
  let moved = false;
  for (const [res, need] of Object.entries(r.input)) {
    const n = Math.min(need - trayOf(st, res), stockOf(state, res));
    if (n > 0) {
      addStock(state, res, -n);
      addItems((st.tray ??= {}), res, n);
      moved = true;
    }
  }
  return moved;
}

/** Player switches a station off (makes nothing, keeps its inputs in stock) or back on. */
export function setStationOff(state: GameState, stationId: string, off: boolean): boolean {
  const st = findStation(state, stationId);
  if (!st || !STATION_TYPES[st.type].choosable) return false;
  st.off = off;
  return true;
}
