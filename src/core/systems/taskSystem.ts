import { BALANCE } from '../../config/balance';
import { BUILDINGS } from '../../config/buildings';
import { GIANT_ID } from '../../config/layout';
import { RESOURCE_BY_ID } from '../../config/resources';
import { mapDoorX } from '../street';
import { ALL_TASKS, ROLE_BY_ID } from '../../config/roles';
import { STATION_TYPES } from '../../config/stations';
import { STUMP, TREES } from '../../config/trees';
import { findStation } from '../GameState';
import { kindOf, kindPending, kindStock, productionBlocked, storageCap } from '../storage';
import { canFell } from './treeSystem';
import { GameState, Phase, PlotState, Task, TaskKind, WorkerState } from '../types';
import { batchesAvailable, currentRecipe, outputCovered, starvedFor, yieldsInputs } from './stationSystem';
import { waitingAt } from './logistics';
import { giantPlayable } from '../giant';
import { CART_BUILDING, CART_DEST, cartLoad, cartReady, cartWhy, parkCart, unloadCart } from './cartSystem';

const W = BALANCE.taskWeights;
const resName = (id: string) => RESOURCE_BY_ID[id]?.name ?? id;

/** Building a plot is in. */
export const plotBuilding = (plot: PlotState) => TREES[plot.tree].building;

/** "Sawmill needs Pine Logs" when a station waits for this item, else null. */
function starvedWhy(state: GameState, res: string): string | null {
  const st = starvedFor(state, res);
  return st ? `${BUILDINGS[st.building]?.name ?? st.building} needs ${resName(res)}` : null;
}

/**
 * Pick the most valuable task this worker may do. Score = backlog x weight (taskWeights), x
 * BALANCE.tasks.starved when it unblocks a station waiting for its output; nearest wins a tie.
 *   cart:    the cart is full / logs pile up on the ground (backlog: logs waiting)
 *   chop:    grown trees whose logs have shelf room (backlog: grown trees)
 *   replant: stumps (backlog: stumps)
 *   operate: a station with its inputs on the shelves and room for its output (backlog: batches, max 5)
 * Specialists only consider their role's tasks. Claims the target so others pick something else, and
 * notes why it was picked (task.why) for the Workers sheet.
 */
export function chooseTask(state: GameState, w: WorkerState): Task | null {
  const allowed = allowedTasks(state, w);
  const boost = BALANCE.tasks.starved;
  let best: { score: number; dist: number; task: Task } | null = null;
  const consider = (score: number, building: string, task: Task) => {
    if (score <= 0) return;
    const dist = Math.abs(mapDoorX(state, building) - w.x);
    if (!best || score > best.score || (score === best.score && dist < best.dist)) best = { score, dist, task };
  };
  const freePlots = (pred: (p: PlotState) => boolean) =>
    state.plots.filter((p) => p.claimedBy === null && pred(p)).sort((a, b) => a.slot - b.slot);

  // Giant crew: chop the Giant Tree (only them; it's their whole job).
  if (allowed.includes('giant') && giantPlayable(state)) return { kind: 'giant', why: 'Giant crew' };

  if (allowed.includes('haul') && cartReady(state)) {
    const logs = Object.keys(state.cart.load);
    const starved = logs.map((r) => starvedWhy(state, r)).find(Boolean);
    const backlog = cartLoad(state) + waitingAt(state, CART_BUILDING);
    consider(backlog * W.cart * (starved ? boost : 1), CART_BUILDING, { kind: 'cart', leg: 'fetch', why: starved ?? cartWhy(state) });
  }
  if (allowed.includes('chop')) {
    // Shelf full of a log type: leave those trees standing.
    const grown = freePlots((p) => canFell(p) && !productionBlocked(state, TREES[p.tree].log));
    if (grown[0]) {
      const starved = starvedWhy(state, TREES[grown[0].tree].log);
      consider(grown.length * W.chop * (starved ? boost : 1), plotBuilding(grown[0]), { kind: 'chop', plotId: grown[0].id, why: starved ?? `${TREES[grown[0].tree].name} ready to chop` });
    }
  }
  if (allowed.includes('replant')) {
    const stumps = freePlots((p) => p.stage === STUMP);
    if (stumps[0]) consider(stumps.length * W.replant, plotBuilding(stumps[0]), { kind: 'replant', plotId: stumps[0].id, why: stumps.length > 1 ? `${stumps.length} stumps` : 'a stump' });
  }
  for (const st of state.stations) {
    const def = STATION_TYPES[st.type];
    const kind = def.task;
    if (def.auto || !allowed.includes(kind) || st.workers.length >= def.slots) continue;
    const batches = batchesAvailable(state, st);
    if (batches <= 0 || yieldsInputs(state, st)) continue;
    const r = currentRecipe(state, st)!;
    const out = Object.keys(r.output)[0];
    const starved = out ? starvedWhy(state, out) : null;
    const why = starved ?? `${Object.keys(r.input).map(resName).join(' + ')} on the shelves`;
    // The next step has plenty of this already: work there first (chain balance).
    const covered = !starved && Object.keys(r.output).every((res) => outputCovered(state, res));
    consider(batches * W[kind] * outputRoom(state, st.id) * (starved ? boost : 1) * (covered ? BALANCE.tasks.surplus : 1), st.building, { kind, stationId: st.id, why });
  }

  const task = (best as { task: Task } | null)?.task ?? null;
  if (task) claim(state, w, task);
  return task;
}

/**
 * 0..1: share of warehouse room left for a station's output. Scarce outputs score higher, so workers
 * spread over stations by what the shelves need.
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
  if (t.kind === 'cart') return t.leg === 'out' ? CART_DEST : CART_BUILDING;
  if (t.kind === 'giant') return GIANT_ID;
  if (t.stationId) return findStation(state, t.stationId)?.building ?? null;
  const plot = state.plots.find((p) => p.id === t.plotId);
  return plot ? plotBuilding(plot) : null;
}

/** What a worker is doing, in words: "Hauling" + "cart full", "Making Stool" + "Workshop needs ...". */
export function taskInfo(state: GameState, w: WorkerState): { kind: TaskKind | 'idle' | 'home' | 'sleep'; doing: string; why: string } {
  if (w.phase === Phase.SLEEPING) return { kind: 'sleep', doing: 'Sleeping', why: 'night' };
  if (w.phase === Phase.HOMEWARD) return { kind: 'home', doing: 'Going home', why: 'night' };
  const t = w.task;
  if (!t) return { kind: 'idle', doing: 'Idle', why: 'nothing to do' };
  const why = t.why ?? '';
  switch (t.kind) {
    case 'cart':
      return { kind: 'cart', doing: 'Hauling', why };
    case 'chop':
      return { kind: 'chop', doing: 'Chopping', why };
    case 'replant':
      return { kind: 'replant', doing: 'Replanting', why };
    case 'giant':
      return { kind: 'giant', doing: 'Chopping the Giant Tree', why: 'Giant crew' };
    default: {
      const st = t.stationId ? findStation(state, t.stationId) : undefined;
      const r = st ? currentRecipe(state, st) : null;
      return { kind: t.kind, doing: r ? `Making ${r.name}` : 'At a station', why };
    }
  }
}
