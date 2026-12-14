import { formatNum } from './format';
import { GROWN } from '../config/trees';
import { UPGRADE_BY_ID } from '../config/upgrades';
import { getCost } from './systems/upgradeSystem';
import { stationsIn } from './GameState';
import { pendingOf, stockOf } from './storage';
import { EarlyGoal, GameState } from './types';

/**
 * Early "Next goal" chain shown on the Base card until the first chair: chop a tree, sell the logs,
 * hire a worker, build a saw, make planks, make a chair. Goals only move forward; each checks the
 * state, so an older save catches up at once.
 */
export const EARLY_GOALS: EarlyGoal[] = ['chop', 'sell', 'hire', 'saw', 'planks', 'chair', 'done'];

const has = (state: GameState, res: string) => stockOf(state, res) + pendingOf(state, res) > 0;
/** A chair exists (stock, dock or carried). New products sit on a dock first, so this is always seen. */
const madeChair = (state: GameState) => has(state, 'chair');
const madePlanks = (state: GameState) => madeChair(state) || ['board', 'leg', 'seat', 'backrest', 'chair'].some((r) => has(state, r));

/** Is this goal reached? */
const reached: Record<EarlyGoal, (s: GameState) => boolean> = {
  chop: (s) => s.plots.some((p) => p.falls > 0) || s.stats.earned > 0,
  sell: (s) => s.stats.earned > 0,
  hire: (s) => s.workers.length > 0,
  saw: (s) => madePlanks(s) || stationsIn(s, 'sawmill').length > 0,
  planks: madePlanks,
  chair: madeChair,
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

/** The first chair, step by step: a chair is 4 legs, a seat and a backrest, made on Workbenches. */
const CHAIR_PARTS: [string, number, string][] = [
  ['leg', 4, 'Legs'],
  ['seat', 1, 'Seat'],
  ['backrest', 1, 'Backrest'],
];
function chairHint(state: GameState): string {
  const benches = stationsIn(state, 'workshop');
  const set = (r: string) => benches.some((b) => (!b.off && b.recipe === r) || b.job?.recipe === r);
  const short = (r: string, n: number) => stockOf(state, r) + pendingOf(state, r) < n;
  const missing = CHAIR_PARTS.find(([r, n]) => short(r, n) && !set(r));
  if (missing) return `First chair: set a Workbench to ${missing[2]}`;
  if (CHAIR_PARTS.every(([r, n]) => !short(r, n)) && !set('chair')) return 'First chair: set a Workbench to Chair';
  // One worker can't carry everything yet: boards and parts wait on the docks, a tap carries them.
  return 'First chair: tap the Sawmill and Workshop docks to hurry the parts';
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
    case 'chair':
      return chairHint(state);
    default:
      return null;
  }
}
