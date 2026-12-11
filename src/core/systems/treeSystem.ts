import { GROWN, STUMP, TREES } from '../../config/trees';
import { growthMult } from '../stats';
import { GameState, PlotState } from '../types';

export function updateTrees(state: GameState, dt: number) {
  const mult = growthMult(state);
  for (const plot of state.plots) {
    if (plot.stage < 0 || plot.stage >= GROWN) continue;
    const times = TREES[plot.tree].growTimes;
    plot.growTime += dt * mult;
    while (plot.stage < GROWN && plot.growTime >= times[plot.stage]) {
      plot.growTime -= times[plot.stage];
      plot.stage++;
    }
    if (plot.stage === GROWN) plot.growTime = 0;
  }
}

/** 0..1 progress from sapling to grown. */
export function growthProgress(plot: PlotState): number {
  if (plot.stage >= GROWN) return 1;
  if (plot.stage < 0) return 0;
  const times = TREES[plot.tree].growTimes;
  const total = times.reduce((a, b) => a + b, 0);
  let done = plot.growTime;
  for (let i = 0; i < plot.stage; i++) done += times[i];
  return Math.min(1, done / total);
}

export const chopProgress = (plot: PlotState) => Math.min(1, plot.chop / TREES[plot.tree].chopEffort);

/** Apply chop effort; fells the tree (stump + logs on the ground) when done. Returns true if it fell. */
export function chopPlot(plot: PlotState, effort: number): boolean {
  if (plot.stage !== GROWN) return false;
  const tree = TREES[plot.tree];
  plot.chop += effort;
  if (plot.chop < tree.chopEffort) return false;
  plot.stage = STUMP;
  plot.chop = 0;
  plot.logs += tree.logs;
  plot.falls++;
  plot.claimedBy = null;
  return true;
}

/** Apply replant progress (fraction of a full replant). Returns true when a new sapling is planted. */
export function replantPlot(plot: PlotState, amount: number): boolean {
  if (plot.stage !== STUMP) return false;
  plot.replant += amount;
  if (plot.replant < 1) return false;
  plot.stage = 0;
  plot.growTime = 0;
  plot.replant = 0;
  plot.claimedBy = null;
  return true;
}
