import { GLOBAL_UPGRADE_BY_ID, GLOBAL_UPGRADES, ModifierId } from '../config/globalUpgrades';
import { emitGameEvent } from './events';
import { GameState } from './types';

/**
 * The one place global (diamond) upgrades turn into numbers. Game logic asks getModifier /
 * modMult instead of reading upgrade levels, so effects never become scattered special cases.
 * Pure: a headless balance simulator can set state.meta.global levels and get the same effects.
 */
export function getModifier(state: GameState, id: ModifierId): number {
  let total = 0;
  for (const u of GLOBAL_UPGRADES) if (u.modifier === id) total += (state.meta.global[u.id] ?? 0) * u.perLevel;
  return total;
}

/** 1 + bonus, for percentage modifiers (income, storage, bird value / frequency). */
export const modMult = (state: GameState, id: ModifierId) => 1 + getModifier(state, id);

export function globalUpgradeCost(state: GameState, id: string): number | null {
  const u = GLOBAL_UPGRADE_BY_ID[id];
  const level = state.meta.global[id] ?? 0;
  if (!u || level >= u.maxLevel) return null;
  return Math.ceil(u.cost * Math.pow(u.costScale, level));
}

/** Add diamonds from a source (bird, order, achievement, daily, ad, purchase). */
export function grantDiamonds(state: GameState, amount: number, source: string) {
  if (!(amount > 0)) return;
  state.meta.diamonds += amount;
  state.meta.lifetime.diamondsEarned += amount;
  emitGameEvent('diamonds_earned', { source, amount });
}

/** Spend diamonds on a sink; false (nothing spent) if the player can't afford it. */
export function spendDiamonds(state: GameState, amount: number, sink: string, item: string): boolean {
  if (!(amount > 0) || state.meta.diamonds < amount) return false;
  state.meta.diamonds -= amount;
  state.meta.lifetime.diamondsSpent += amount;
  emitGameEvent('diamonds_spent', { sink, item, amount });
  return true;
}

export function buyGlobalUpgrade(state: GameState, id: string): boolean {
  const cost = globalUpgradeCost(state, id);
  if (cost === null || !spendDiamonds(state, cost, 'global_upgrade', id)) return false;
  state.meta.global[id] = (state.meta.global[id] ?? 0) + 1;
  emitGameEvent('global_upgrade_bought', { id, level: state.meta.global[id] });
  return true;
}
