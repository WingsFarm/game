import { BALANCE } from '../config/balance';
import { GROWN, STUMP, TREES } from '../config/trees';
import { findStation } from './GameState';
import { chopMult } from './stats';
import { productionBlocked } from './storage';
import { instantHaul } from './systems/logistics';
import { fetchOneBatch, stationStatus, workStation } from './systems/stationSystem';
import { canFell, chopPlot, growPlot, replantPlot } from './systems/treeSystem';
import { GameState } from './types';

/** What a tap on a plot did, so the view can react (shake, "storage full" note). */
export type PlotTap = 'chop' | 'fell' | 'haul' | 'replant' | 'grow' | 'full' | null;

/**
 * Player taps — the early-game way to run every stage before workers take over.
 * Plot: logs on the ground are hauled first, then a grown tree is chopped, a stump is replanted,
 * and a growing tree grows a moment faster.
 */
export function tapPlot(state: GameState, plotId: number): PlotTap {
  const plot = state.plots.find((p) => p.id === plotId);
  if (!plot) return null;
  if (plot.logs > 0 && instantHaul(state, { kind: 'plot', id: plot.id }) > 0) return 'haul';
  if (plot.stage === GROWN) {
    if (productionBlocked(state, TREES[plot.tree].log) || !canFell(plot)) return 'full';
    return chopPlot(plot, BALANCE.click.chop * chopMult(state)) ? 'fell' : 'chop';
  }
  if (plot.stage === STUMP) {
    replantPlot(plot, BALANCE.click.replant);
    return 'replant';
  }
  if (growPlot(plot, BALANCE.click.grow)) return 'grow';
  return plot.logs > 0 ? 'full' : null;
}

/** Tap on a station: a moment of work. */
export function tapStation(state: GameState, stationId: string): boolean {
  const st = findStation(state, stationId);
  if (!st) return false;
  // Short on inputs at the station: the tap carries one batch over from the warehouse first.
  if (stationStatus(state, st).kind === 'fetch') fetchOneBatch(state, st);
  return workStation(state, st, BALANCE.click.process);
}

/** Tap on a building's dock: carry it to the warehouse. */
export const tapDock = (state: GameState, building: string) => instantHaul(state, { kind: 'dock', id: building }) > 0;
