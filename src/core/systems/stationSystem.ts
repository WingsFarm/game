import { BUILDINGS } from '../../config/buildings';
import { RECIPE_BY_ID, RecipeDef, recipesFor } from '../../config/recipes';
import { STATION_TYPES } from '../../config/stations';
import { addItems, findStation, sumItems } from '../GameState';
import { roleMult, stationSpeed } from '../stats';
import { addStock, productionBlocked, stockOf } from '../storage';
import { GameState, Phase, StationState } from '../types';
import { isRecipeLocked } from '../unlocks';
import { gearMult } from '../gear';

/** Why a station is or isn't working. Shown on the station and drives worker choices. */
export type StationStatus =
  | { kind: 'working' }
  | { kind: 'ready' } // can start a batch
  | { kind: 'waiting'; resource: string } // input missing in the warehouse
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
  return options.find((r) => hasInputs(state, r)) ?? options[0] ?? null;
}

const hasInputs = (state: GameState, r: RecipeDef) => Object.entries(r.input).every(([res, n]) => stockOf(state, res) >= n);

export function stationStatus(state: GameState, st: StationState): StationStatus {
  if (st.job) return { kind: 'working' };
  if (st.off) return { kind: 'off' };
  const r = currentRecipe(state, st);
  if (!r) return { kind: 'noRecipe' };
  const fullOut = Object.keys(r.output).find((res) => productionBlocked(state, res));
  if (fullOut) return { kind: 'full', resource: fullOut };
  const dock = state.buildings[st.building].dock;
  if (sumItems(dock) + sumItems(r.output) > (BUILDINGS[st.building].dockCapacity ?? Infinity)) return { kind: 'dockFull' };
  const missing = Object.entries(r.input).find(([res, n]) => stockOf(state, res) < n);
  if (missing) return { kind: 'waiting', resource: missing[0] };
  return { kind: 'ready' };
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
  const n = Math.min(...Object.entries(r.input).map(([res, need]) => Math.floor(stockOf(state, res) / need)));
  return Math.min(5, (st.job ? 1 : 0) + n);
}

/** Advance a station by `seconds` of work (at speed 1). Starts a batch if needed. Returns true if it worked. */
export function workStation(state: GameState, st: StationState, seconds: number): boolean {
  if (!st.job) {
    if (stationStatus(state, st).kind !== 'ready') return false;
    const r = currentRecipe(state, st)!;
    for (const [res, n] of Object.entries(r.input)) addStock(state, res, -n);
    st.job = { recipe: r.id, progress: 0 };
  }
  const recipe = RECIPE_BY_ID[st.job.recipe];
  st.job.progress += seconds * stationSpeed(state, st);
  if (st.job.progress >= recipe.time) {
    const dock = state.buildings[st.building].dock;
    for (const [res, n] of Object.entries(recipe.output)) addItems(dock, res, n);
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
  return true;
}

/** Player switches a station off (makes nothing, keeps its inputs in stock) or back on. */
export function setStationOff(state: GameState, stationId: string, off: boolean): boolean {
  const st = findStation(state, stationId);
  if (!st || !STATION_TYPES[st.type].choosable) return false;
  st.off = off;
  return true;
}
