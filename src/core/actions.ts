import { BALANCE } from '../config/balance';
import { loadCart } from './systems/cartSystem';
import { GROWN, STUMP, TREES } from '../config/trees';
import { count } from './counters';
import { findStation } from './GameState';
import { critChance, critMult, tapPower } from './modifiers';
import { chopMult, tutorialGrowth } from './stats';
import { productionBlocked } from './storage';
import { instantHaul } from './systems/logistics';
import { fetchOneBatch, stationStatus, workStation } from './systems/stationSystem';
import { canFell, chopPlot, growPlot, replantPlot } from './systems/treeSystem';
import { GameState } from './types';

/**
 * What a tap on a plot did, so the view can react (shake, "storage full" note). 'crit' = a chop that
 * crit (Shop: Keen Eye / Heavy Swing), felled or not.
 */
export type PlotTap = 'chop' | 'crit' | 'fell' | 'haul' | 'replant' | 'grow' | 'full' | null;

/** Seconds of growth one tap skips (Strong Arms raises it). */
export const growPerTap = (state: GameState) => BALANCE.click.grow * tapPower(state) * tutorialGrowth(state);

/**
 * Player taps — the early-game way to run every stage before workers take over.
 * Plot: logs on the ground are hauled first, then a grown tree is chopped, a stump is replanted,
 * and a growing tree grows a moment faster. Chop, replant and grow taps scale with tap power.
 */
export function tapPlot(state: GameState, plotId: number, rand: () => number = Math.random): PlotTap {
  const plot = state.plots.find((p) => p.id === plotId);
  if (!plot) return null;
  // Logs lying here: throw them into the cart (if it's home and has room).
  if (plot.logs > 0 && loadCart(state, plot, BALANCE.click.haul) > 0) return 'haul';
  if (plot.stage === GROWN) {
    if (productionBlocked(state, TREES[plot.tree].log) || !canFell(plot)) return 'full';
    count(state, 'tap');
    const crit = rand() < critChance(state);
    const fell = chopPlot(plot, BALANCE.click.chop * chopMult(state) * tapPower(state) * (crit ? critMult(state) : 1));
    if (fell) count(state, 'fell');
    return crit ? 'crit' : fell ? 'fell' : 'chop';
  }
  if (plot.stage === STUMP) {
    count(state, 'tap');
    replantPlot(plot, BALANCE.click.replant * tapPower(state));
    return 'replant';
  }
  if (growPlot(plot, growPerTap(state))) {
    count(state, 'tap');
    return 'grow';
  }
  return plot.logs > 0 ? 'full' : null;
}

/** Tap on a station: a moment of work. */
export function tapStation(state: GameState, stationId: string): boolean {
  const st = findStation(state, stationId);
  if (!st) return false;
  // Short on inputs at the station: the tap carries one batch over from the warehouse first.
  if (stationStatus(state, st).kind === 'fetch') fetchOneBatch(state, st);
  const worked = workStation(state, st, BALANCE.click.process * tapPower(state));
  if (worked) count(state, 'tap');
  return worked;
}

/** Tap on a building's dock: carry it to the warehouse. */
export const tapDock = (state: GameState, building: string) => instantHaul(state, { kind: 'dock', id: building }) > 0;
