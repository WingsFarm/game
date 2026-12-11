import { BALANCE } from '../config/balance';
import { UPGRADES, UpgradeEffect } from '../config/upgrades';
import { GameState } from './types';

/** Sum of level * perLevel over every upgrade whose effect matches. */
function sumEffect(state: GameState, match: (e: UpgradeEffect) => boolean): number {
  let total = 0;
  for (const u of UPGRADES) {
    const level = state.upgrades[u.id] ?? 0;
    if (level > 0 && match(u.effect) && 'perLevel' in u.effect) total += level * u.effect.perLevel;
  }
  return total;
}

export const workerSpeed = (s: GameState) => BALANCE.worker.baseSpeed * (1 + sumEffect(s, (e) => e.type === 'workerSpeed'));

export const carryCapacity = (s: GameState) => BALANCE.worker.baseCapacity + sumEffect(s, (e) => e.type === 'carryCapacity');

export const gatherSpeedMult = (s: GameState) => 1 + sumEffect(s, (e) => e.type === 'gatherSpeed');

export const nodeSpeedMult = (s: GameState, nodeType: string) =>
  1 + sumEffect(s, (e) => e.type === 'nodeSpeed' && e.nodeType === nodeType);
