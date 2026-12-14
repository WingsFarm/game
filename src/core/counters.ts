import { GameState } from './types';

/**
 * Lifetime activity counters (meta: they never reset). Daily / weekly missions measure progress as
 * "counter now - counter when the task was rolled", so a task only counts what happens after it
 * appears. Keys: fell, tap, birds, sold, sold:<res>, made:<res>, orders, earned, upgrades, giantDamage.
 */
export function count(s: GameState, key: string, n = 1) {
  if (!(n > 0)) return;
  s.meta.counters[key] = (s.meta.counters[key] ?? 0) + n;
}

export const counter = (s: GameState, key: string) => s.meta.counters[key] ?? 0;
