import { formatNum } from './format';
import { GROWN } from '../config/trees';
import { UPGRADE_BY_ID } from '../config/upgrades';
import { getCost } from './systems/upgradeSystem';
import { stationsIn } from './GameState';
import { pendingOf, stockOf } from './storage';
import { EarlyGoal, GameState } from './types';

/**
 * Early "Next goal" chain shown on the Base card until the first stool: chop a tree, sell the logs,
 * hire a worker, build a saw, make planks, make a stool (one Workbench, from planks). Goals only move forward; each checks the
 * state, so an older save catches up at once.
 */
export const EARLY_GOALS: EarlyGoal[] = ['chop', 'sell', 'hire', 'saw', 'planks', 'stool', 'done'];

const has = (state: GameState, res: string) => stockOf(state, res) + pendingOf(state, res) > 0;
/** A stool was ever made (it may be sold already). */
const madeStool = (state: GameState) => has(state, 'stool') || (state.meta.counters['made:stool'] ?? 0) > 0;
const madePlanks = (state: GameState) => madeStool(state) || ['board', 'leg', 'seat', 'backrest', 'chair', 'stool'].some((r) => has(state, r));

/** Is this goal reached? */
const reached: Record<EarlyGoal, (s: GameState) => boolean> = {
  chop: (s) => s.plots.some((p) => p.falls > 0) || s.stats.earned > 0,
  sell: (s) => s.stats.earned > 0,
  hire: (s) => s.workers.length > 0,
  saw: (s) => madePlanks(s) || stationsIn(s, 'sawmill').length > 0,
  planks: madePlanks,
  stool: madeStool,
  done: () => false,
};

export const currentGoal = (state: GameState): EarlyGoal => state.tutorial.goal ?? 'chop';

export function updateGoals(state: GameState) {
  let goal = currentGoal(state);
  while (goal !== 'done' && reached[goal](state)) {
    goal = EARLY_GOALS[EARLY_GOALS.indexOf(goal) + 1];
  }
  state.tutorial.goal = goal;
}

/** The first stool: a Workbench set to Stool, boards on the shelves, someone at the bench. */
function stoolHint(state: GameState): string {
  const benches = stationsIn(state, 'workshop');
  if (!benches.some((b) => !b.off && (b.recipe === 'stool' || b.job?.recipe === 'stool'))) return 'First stool: set a Workbench to Stool';
  if (stockOf(state, 'board') < 2) return 'First stool: the saw is cutting Boards (2 per stool)';
  return 'First stool: a worker makes it at the Workbench (tap it to help)';
}

/** Card text for the current early goal, or null once they're done. */
export function goalText(state: GameState): string | null {
  switch (currentGoal(state)) {
    case 'chop':
      return state.plots.some((p) => p.stage === GROWN) ? 'Chop a tree: tap a grown pine in the Forest' : 'Chop a tree in the Forest';
    case 'sell':
      return 'Sell logs: Warehouse > Sell, tap SELL';
    case 'hire':
      return `Hire a worker: Workers tab (${formatNum(getCost(state, UPGRADE_BY_ID.hireWorker))}c)`;
    case 'saw':
      return `Build a saw in the Sawmill (${formatNum(getCost(state, UPGRADE_BY_ID.addSaw))}c)`;
    case 'planks':
      return 'Make planks: the saw cuts logs into Cut Boards';
    case 'stool':
      return stoolHint(state);
    default:
      return null;
  }
}
