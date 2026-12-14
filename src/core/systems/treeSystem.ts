import { GROWN, STUMP, TREES } from '../../config/trees';
import { growthMult, tutorialGrowth } from '../stats';
import { GameState, PlotState } from '../types';
import { isTreeLocked } from '../unlocks';

export function updateTrees(state: GameState, dt: number) {
  const mult = growthMult(state) * tutorialGrowth(state);
  for (const plot of state.plots) growPlot(plot, dt * mult);
}

/** Advance a sapling or young tree by this many seconds of growth. Returns true if it is growing. */
export function growPlot(plot: PlotState, seconds: number): boolean {
  if (plot.stage < 0 || plot.stage >= GROWN) return false;
  const times = TREES[plot.tree].growTimes;
  plot.growTime += seconds;
  while (plot.stage < GROWN && plot.growTime >= times[plot.stage]) {
    plot.growTime -= times[plot.stage];
    plot.stage++;
  }
  if (plot.stage === GROWN) plot.growTime = 0;
  return true;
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

/** Resource of the logs lying at a plot. */
export const lyingLog = (plot: PlotState) => plot.logRes ?? TREES[plot.tree].log;

/** A grown tree can be felled unless logs of another kind still lie here (they'd mix in one pile). */
export const canFell = (plot: PlotState) => plot.stage === GROWN && (plot.logs <= 0 || lyingLog(plot) === TREES[plot.tree].log);

/** The tree a plot will grow after its next replant. */
export const plannedTree = (plot: PlotState) => plot.plan ?? plot.tree;

/**
 * Pick the tree for a plot. A stump or a fresh sapling switches right away (the sapling starts over);
 * a growing or grown tree keeps going and the new one is planted at the next replant.
 */
export function plantTree(state: GameState, plotId: number, treeId: string): boolean {
  const plot = state.plots.find((p) => p.id === plotId);
  const tree = TREES[treeId];
  if (!plot || !tree || tree.building !== TREES[plot.tree].building || isTreeLocked(state, treeId)) return false;
  if (plot.stage === STUMP || plot.stage === 0) {
    if (plot.stage === 0 && plot.tree !== treeId) plot.growTime = 0;
    plot.tree = treeId;
    delete plot.plan;
  } else if (treeId === plot.tree) delete plot.plan;
  else plot.plan = treeId;
  return true;
}

/** Apply chop effort; fells the tree (stump + logs on the ground) when done. Returns true if it fell. */
export function chopPlot(plot: PlotState, effort: number): boolean {
  if (!canFell(plot)) return false;
  const tree = TREES[plot.tree];
  plot.chop += effort;
  if (plot.chop < tree.chopEffort) return false;
  plot.stage = STUMP;
  plot.chop = 0;
  plot.logs += tree.logs;
  plot.logRes = tree.log;
  plot.falls++;
  plot.claimedBy = null;
  return true;
}

/** Apply replant progress (fraction of a full replant). Returns true when a new sapling is planted. */
export function replantPlot(plot: PlotState, amount: number): boolean {
  if (plot.stage !== STUMP) return false;
  plot.replant += amount;
  if (plot.replant < 1) return false;
  if (plot.plan) plot.tree = plot.plan;
  delete plot.plan;
  plot.stage = 0;
  plot.growTime = 0;
  plot.replant = 0;
  plot.claimedBy = null;
  return true;
}
