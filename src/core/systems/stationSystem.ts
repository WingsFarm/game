import { BALANCE } from '../../config/balance';
import { RECIPE_BY_ID, RecipeDef, recipesFor } from '../../config/recipes';
import { STATION_TYPES } from '../../config/stations';
import { findStation } from '../GameState';
import { roleMult, stationSpeed } from '../stats';
import { addStock, kindOf, kindPending, kindStock, pendingOf, productionBlocked, stockOf, storageCap, storedResources } from '../storage';
import { GameState, Phase, StationState } from '../types';
import { isRecipeLocked } from '../unlocks';
import { gearMult } from '../gear';
import { count } from '../counters';

/**
 * Stations work straight off the warehouse shelves: a batch takes its inputs from stock the moment it
 * starts and puts its output back on the shelves the moment it ends. Nothing waits between buildings.
 * A worker has to stand at the station for it to run (a tap adds a moment of work too).
 */

/** Why a station is or isn't working. Shown on the station and drives worker choices. */
export type StationStatus =
  | { kind: 'working' }
  | { kind: 'waiting'; resource: string } // an input isn't on the shelves
  | { kind: 'full'; resource: string } // the output's shelf is full
  | { kind: 'noWorker'; coming: boolean } // could run, nobody at it (coming: a worker is on the way)
  | { kind: 'noRecipe' }
  | { kind: 'off' }; // switched off by the player

/**
 * Recipe the station would run now: the batch in progress, the chosen recipe, or (no choice made)
 * the first unlocked one with its inputs in stock. None while switched off.
 */
export function currentRecipe(state: GameState, st: StationState): RecipeDef | null {
  if (st.job) return RECIPE_BY_ID[st.job.recipe];
  if (st.off) return null;
  if (st.recipe) return RECIPE_BY_ID[st.recipe] ?? null;
  const options = recipesFor(st.type).filter((r) => !isRecipeLocked(state, r));
  return options.find((r) => hasInputs(state, r)) ?? options[0] ?? null;
}

/** Every input of a batch is on the warehouse shelves. */
export const hasInputs = (state: GameState, r: RecipeDef) => Object.entries(r.input).every(([res, n]) => stockOf(state, res) >= n);

/** Workers standing at the station and working it right now. */
export const workersAt = (state: GameState, st: StationState) =>
  st.workers.filter((id) => {
    const w = state.workers.find((x) => x.id === id);
    return !!w && w.phase === Phase.WORKING && w.task?.stationId === st.id;
  }).length;

/** What stops a new batch (inputs or shelf room), or null when one can start. */
function blocker(state: GameState, r: RecipeDef): StationStatus | null {
  const fullOut = Object.keys(r.output).find((res) => productionBlocked(state, res) || overShare(state, res));
  if (fullOut) return { kind: 'full', resource: fullOut };
  const missing = Object.entries(r.input).find(([res, n]) => stockOf(state, res) < n);
  if (missing) return { kind: 'waiting', resource: missing[0] };
  return null;
}

export function stationStatus(state: GameState, st: StationState): StationStatus {
  const auto = !!STATION_TYPES[st.type].auto;
  const manned = auto || workersAt(state, st) > 0;
  if (st.job) return manned ? { kind: 'working' } : { kind: 'noWorker', coming: st.workers.length > 0 };
  if (st.off) return { kind: 'off' };
  const r = currentRecipe(state, st);
  if (!r) return { kind: 'noRecipe' };
  const b = blocker(state, r);
  if (b) return b;
  return manned ? { kind: 'working' } : { kind: 'noWorker', coming: st.workers.length > 0 };
}

/**
 * Shelves are shared per category: once one is half full, an item already holding its equal share
 * (cap / items in play) stops being made, so the rest stays free for the others (legs can't fill the
 * Parts shelf while a chair waits for a backrest).
 */
function overShare(state: GameState, res: string): boolean {
  const kind = kindOf(res);
  const cap = storageCap(state, res);
  if (kindStock(state, kind) + kindPending(state, kind) < cap / 2) return false;
  const items = storedResources(state).filter((r) => r.kind === kind).length;
  return stockOf(state, res) + pendingOf(state, res) >= Math.ceil(cap / Math.max(1, items));
}

/** Has work right now: a batch in progress, or one can start (inputs on the shelves, room for the output). */
export function canRun(state: GameState, st: StationState): boolean {
  if (st.job) return true;
  if (st.off) return false;
  const r = currentRecipe(state, st);
  return !!r && !blocker(state, r);
}

/** Batches the warehouse could feed right now (max 5), for task priority. */
export function batchesAvailable(state: GameState, st: StationState): number {
  if (!canRun(state, st)) return 0;
  const r = currentRecipe(state, st)!;
  const n = Math.min(...Object.entries(r.input).map(([res, need]) => Math.floor(stockOf(state, res) / need)));
  return Math.min(5, (st.job ? 1 : 0) + n);
}

/** Advance a station by `seconds` of work (at speed 1). Starts a batch if it can. Returns true if it worked. */
export function workStation(state: GameState, st: StationState, seconds: number): boolean {
  if (!st.job) {
    if (!canRun(state, st)) return false;
    const r = currentRecipe(state, st)!;
    for (const [res, n] of Object.entries(r.input)) addStock(state, res, -n);
    st.job = { recipe: r.id, progress: 0 };
  }
  const recipe = RECIPE_BY_ID[st.job.recipe];
  st.job.progress += seconds * stationSpeed(state, st);
  if (st.job.progress >= recipe.time) {
    for (const [res, n] of Object.entries(recipe.output)) {
      addStock(state, res, n);
      count(state, `made:${res}`, n);
    }
    st.job = null;
    st.batches = (st.batches ?? 0) + 1;
  }
  return true;
}

export const jobProgress = (st: StationState) => (st.job ? Math.min(1, st.job.progress / RECIPE_BY_ID[st.job.recipe].time) : 0);

/** Auto stations run on their own. The rest work while their workers stand at them (WORKING); their work adds up. */
export function updateStations(state: GameState, dt: number) {
  for (const st of state.stations) {
    if (STATION_TYPES[st.type].auto) {
      workStation(state, st, dt);
      continue;
    }
    if (st.workers.length === 0) {
      unmanned(state, st, dt);
      continue;
    }
    let power = 0;
    const kind = STATION_TYPES[st.type].task;
    for (const id of st.workers) {
      const w = state.workers.find((x) => x.id === id);
      if (w && w.phase === Phase.WORKING && w.task?.stationId === st.id) power += roleMult(w, kind) * gearMult(state, w, 'craft');
    }
    if (power > 0) workStation(state, st, dt * power);
    else unmanned(state, st, dt);
  }
}

/**
 * Nobody working it: a slow trickle (BALANCE.stations.unmannedRate), daytime only (as the crew's
 * hours: offline.ts uses the same rule). Not during the tutorial (updateTutorialWork runs them).
 */
function unmanned(state: GameState, st: StationState, dt: number) {
  const u = BALANCE.stations.unmannedRate;
  if (u <= 0 || st.off || yieldsInputs(state, st) || !state.meta.tutorial.done || state.day.phase !== 'day') return;
  workStation(state, st, dt * u);
}

/**
 * The next steps already have enough of this item: its stock covers BALANCE.tasks.bufferBatches
 * batches of every running station that uses it (and at least one does). End products: never.
 */
export function outputCovered(state: GameState, res: string): boolean {
  let need = 0;
  for (const st of state.stations) {
    if (st.off) continue;
    const q = currentRecipe(state, st)?.input[res];
    if (q) need += q * BALANCE.tasks.bufferBatches;
  }
  return need > 0 && stockOf(state, res) >= need;
}

/**
 * This station should leave its inputs alone for now: the next steps have plenty of what it makes,
 * and another running station needs the same input for something that is still short (a second board
 * saw must not eat the logs the beam saw waits for).
 */
export function yieldsInputs(state: GameState, st: StationState): boolean {
  const r = currentRecipe(state, st);
  if (!r || st.job || !Object.keys(r.output).every((res) => outputCovered(state, res))) return false;
  return state.stations.some((o) => {
    const or = o === st || o.off ? null : currentRecipe(state, o);
    return !!or && or.id !== r.id && Object.keys(or.input).some((res) => res in r.input) && !Object.keys(or.output).every((res) => outputCovered(state, res));
  });
}

/** Player picks a recipe for a choosable station. The batch in progress finishes first. */
export function setRecipe(state: GameState, stationId: string, recipeId: string): boolean {
  const st = findStation(state, stationId);
  const r = RECIPE_BY_ID[recipeId];
  if (!st || !r || r.station !== st.type || !STATION_TYPES[st.type].choosable || isRecipeLocked(state, r)) return false;
  st.recipe = recipeId;
  st.off = false;
  return true;
}

/**
 * A station that would run but waits for this item: making it (or the logs for it) unblocks the
 * chain. Used to rank worker tasks (taskSystem) and to explain them.
 */
export function starvedFor(state: GameState, res: string): StationState | null {
  for (const st of state.stations) {
    if (st.off) continue;
    const s = stationStatus(state, st);
    if (s.kind === 'waiting' && s.resource === res) return st;
  }
  return null;
}

/** Player switches a station off (makes nothing) or back on. */
export function setStationOff(state: GameState, stationId: string, off: boolean): boolean {
  const st = findStation(state, stationId);
  if (!st || !STATION_TYPES[st.type].choosable) return false;
  st.off = off;
  return true;
}
