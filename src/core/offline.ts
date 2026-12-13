import { BALANCE } from '../config/balance';
import { getModifier } from './modifiers';
import { stepWorld } from './Simulation';
import { GameState } from './types';
import { GIANTS } from '../config/giantTrees';
import { emitGameEvent } from './events';

export interface OfflineReport {
  seconds: number;
  coins: number;
  sold: number;
  /** Damage the crew dealt to Giant Trees while away (0 if none). */
  giantDamage: number;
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
  const giant0 = state.giant.dealt.crew + state.giant.dealt.tap;
  const index0 = state.giant.index;
  const step = BALANCE.offline.step;
  for (let t = 0; t < seconds; t += step) stepWorld(state, Math.min(step, seconds - t));
  // Damage across a fall: the felled giant's remaining HP at the start plus what the new one took.
  let giantDamage = state.giant.dealt.crew + state.giant.dealt.tap - giant0;
  if (state.giant.index !== index0) giantDamage = Math.max(0, giantDamage + GIANTS[index0].hp);
  if (giantDamage > 0) emitGameEvent('giant_damage_session', { damage: Math.round(giantDamage), source: 'offline' });
  return { seconds, coins: state.coins - coins0, sold: state.stats.sold - sold0, giantDamage };
}
