import { BALANCE } from '../../config/balance';
import { GIANT_ID } from '../../config/layout';
import { mapDoorX } from '../street';
import { ALL_TASKS, ROLE_BY_ID } from '../../config/roles';
import { STATION_TYPES } from '../../config/stations';
import { STUMP, TREES } from '../../config/trees';
import { findStation } from '../GameState';
import { tripCapacity } from '../stats';
import { kindOf, kindPending, kindStock, productionBlocked, storageCap } from '../storage';
import { canFell } from './treeSystem';
import { GameState, PlotState, Task, TaskKind, WorkerState } from '../types';
import { batchesAvailable, currentRecipe } from './stationSystem';
import { haulOptions, sourceBuilding } from './logistics';
import { giantPlayable } from '../giant';
import { CART_BUILDING, CART_DEST, cartReady, parkCart, unloadCart } from './cartSystem';

const W = BALANCE.taskWeights;

/** Building a plot is in. */
export const plotBuilding = (plot: PlotState) => TREES[plot.tree].building;

/**
 * Pick the most needed task this worker may do: highest backlog * weight, nearest on ties.
 * Specialists only consider their role's tasks. Claims the target so others pick something else.
 */
export function chooseTask(state: GameState, w: WorkerState): Task | null {
  const allowed = allowedTasks(state, w);
  let best: { score: number; dist: number; task: Task } | null = null;
  const consider = (score: number, building: string, task: Task) => {
    if (score <= 0) return;
    const dist = Math.abs(mapDoorX(state, building) - w.x);
    if (!best || score > best.score || (score === best.score && dist < best.dist)) best = { score, dist, task };
  };
  const freePlots = (pred: (p: PlotState) => boolean) =>
    state.plots.filter((p) => p.claimedBy === null && pred(p)).sort((a, b) => a.slot - b.slot);

  // Giant crew: chop the Giant Tree (only them; it's their whole job).
  if (allowed.includes('giant') && giantPlayable(state)) return { kind: 'giant' };
  // A full cart (or one the player sent) goes first: logs pile up in the Forest while it waits.
  if (allowed.includes('haul') && cartReady(state)) {
    const task: Task = { kind: 'cart', leg: 'fetch' };
    claim(state, w, task);
    return task;
  }
  if (allowed.includes('chop')) {
    // Storage full of a log type: leave those trees standing.
    const grown = freePlots((p) => canFell(p) && !productionBlocked(state, TREES[p.tree].log));
    if (grown[0]) consider(grown.length * W.chop, plotBuilding(grown[0]), { kind: 'chop', plotId: grown[0].id });
  }
  if (allowed.includes('replant')) {
    const stumps = freePlots((p) => p.stage === STUMP);
    if (stumps[0]) consider(stumps.length * W.replant, plotBuilding(stumps[0]), { kind: 'replant', plotId: stumps[0].id });
  }
  for (const st of state.stations) {
    const kind = STATION_TYPES[st.type].task;
    if (STATION_TYPES[st.type].auto || !allowed.includes(kind) || st.workers.length >= STATION_TYPES[st.type].slots) continue;
    consider(batchesAvailable(state, st) * W[kind] * outputRoom(state, st.id), st.building, { kind, stationId: st.id });
  }
  if (allowed.includes('haul')) {
    const cap = tripCapacity(state, w);
    for (const o of haulOptions(state)) {
      // Tray runs carry a crate: a whole tray load (up to trayBatches batches) per trip, not just what fits in their arms.
      const amount = Math.min(o.toStation ? Infinity : cap, o.available, o.space);
      // A station that can't start its next batch gets its inputs first, and among those the one making
      // what the chain is shortest on (legs before more seats for a chair).
      const trayWeight = o.toStation ? (o.urgent ? BALANCE.trayUrgency : 1) * (0.2 + 2 * (o.need ?? 0.5)) : 1;
      consider(Math.min(o.available, o.space) * W.haul * trayWeight, sourceBuilding(state, o.from), {
        kind: 'haul',
        from: o.from,
        to: o.to,
        resource: o.resource,
        amount,
        ...(o.toStation ? { toStation: o.toStation } : {}),
      });
    }
  }

  const task = (best as { task: Task } | null)?.task ?? null;
  if (task) claim(state, w, task);
  return task;
}

/**
 * 0..1: share of warehouse room left for a station's output. Scarce outputs (e.g. seats while legs pile up)
 * score higher, so workers spread over stations by what the chain needs.
 */
function outputRoom(state: GameState, stationId: string): number {
  const st = findStation(state, stationId)!;
  const out = Object.keys(currentRecipe(state, st)?.output ?? {})[0];
  if (!out) return 1;
  const cap = storageCap(state, out);
  const kind = kindOf(out);
  return cap > 0 ? Math.max(0.05, 1 - (kindStock(state, kind) + kindPending(state, kind)) / cap) : 1;
}

/** Tasks this worker may pick: a specialist's role tasks, everything for generalists. */
export function allowedTasks(state: GameState, w: WorkerState): TaskKind[] {
  // Giant crew with no giant to chop ("coming soon") work as generalists meanwhile.
  const idleCrew = w.role === 'giant' && !giantPlayable(state);
  return w.role && !idleCrew ? ROLE_BY_ID[w.role].tasks : ALL_TASKS;
}

function claim(state: GameState, w: WorkerState, task: Task) {
  if (task.kind === 'cart') state.cart.pusher = w.id;
  if (task.plotId !== undefined) {
    const plot = state.plots.find((p) => p.id === task.plotId);
    if (plot) plot.claimedBy = w.id;
  }
  if (task.stationId) findStation(state, task.stationId)?.workers.push(w.id);
}

/** Undo claims when a worker drops or finishes a task. */
export function releaseTask(state: GameState, w: WorkerState) {
  const t = w.task;
  if (!t) return;
  if (t.kind === 'cart' && state.cart.pusher === w.id) {
    // Dropped mid-trip (shouldn't happen): the cart finishes its run at once rather than getting lost.
    if (state.cart.where === 'out') unloadCart(state);
    parkCart(state);
  }
  if (t.plotId !== undefined) {
    const plot = state.plots.find((p) => p.id === t.plotId);
    if (plot && plot.claimedBy === w.id) plot.claimedBy = null;
  }
  if (t.stationId) {
    const st = findStation(state, t.stationId);
    if (st) st.workers = st.workers.filter((id) => id !== w.id);
  }
}

/** Building the worker has to be in for its current task and phase. */
export function taskBuilding(state: GameState, w: WorkerState): string | null {
  const t = w.task;
  if (!t) return null;
  if (t.kind === 'haul') return w.carrying ? t.to! : sourceBuilding(state, t.from!);
  if (t.kind === 'cart') return t.leg === 'out' ? CART_DEST : CART_BUILDING;
  if (t.kind === 'giant') return GIANT_ID;
  if (t.stationId) return findStation(state, t.stationId)?.building ?? null;
  const plot = state.plots.find((p) => p.id === t.plotId);
  return plot ? plotBuilding(plot) : null;
}
