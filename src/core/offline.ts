import { BALANCE } from '../config/balance';
import { getModifier } from './modifiers';
import { stepWorld } from './Simulation';
import { GameState } from './types';

export interface OfflineReport {
  seconds: number;
  coins: number;
  sold: number;
}

/**
 * Progress while the game wasn't running: fast-forward the real simulation in coarse steps
 * (BALANCE.offline.step), capped at BALANCE.offline.maxSeconds (+ the offlineHours global upgrade). Same rules as live play,
 * so bottlenecks and upgrades are respected without a separate formula to maintain.
 * Returns null when the absence is too short to bother.
 */
export function applyOfflineProgress(state: GameState, awaySeconds: number): OfflineReport | null {
  if (!(awaySeconds >= BALANCE.offline.minSeconds)) return null;
  const seconds = Math.min(awaySeconds, BALANCE.offline.maxSeconds + getModifier(state, 'offlineHours') * 3600);
  const coins0 = state.coins;
  const sold0 = state.stats.sold;
  const step = BALANCE.offline.step;
  for (let t = 0; t < seconds; t += step) stepWorld(state, Math.min(step, seconds - t));
  return { seconds, coins: state.coins - coins0, sold: state.stats.sold - sold0 };
}
