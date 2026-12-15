import { GLOBAL_UPGRADE_BY_ID, GLOBAL_UPGRADES, ModifierId } from '../config/globalUpgrades';
import { BALANCE } from '../config/balance';
import { PRESTIGE_UPGRADES, townFor } from '../config/prestige';
import { PAGE_BY_ID, PageId } from '../config/collection';
import { emitGameEvent } from './events';
import { GameState } from './types';

/**
 * The one place global (diamond) upgrades and Collection Book bonuses turn into numbers. Game logic asks getModifier /
 * modMult instead of reading upgrade levels, so effects never become scattered special cases.
 * Pure: a headless balance simulator can set state.meta.global levels and get the same effects.
 */
export function getModifier(state: GameState, id: ModifierId): number {
  let total = 0;
  for (const u of GLOBAL_UPGRADES) {
    const level = state.meta.global[u.id] ?? 0;
    if (level <= 0) continue;
    if (u.modifier === id) total += level * u.perLevel;
    for (const a of u.also ?? []) if (a.modifier === id) total += level * a.perLevel;
  }
  const p = state.meta.prestige;
  if (p) {
    for (const u of PRESTIGE_UPGRADES) {
      const level = p.upgrades[u.id] ?? 0;
      if (level <= 0) continue;
      if (u.modifier === id) total += level * u.perLevel;
      for (const a of u.also ?? []) if (a.modifier === id) total += level * a.perLevel;
    }
    // The town's own perk.
    const perk = townFor(p.moves).perk;
    if (perk?.modifier === id) total += perk.value;
  }
  // Complete pages of the Collection Book.
  for (const page of state.meta.collection?.claimed ?? []) {
    const p = PAGE_BY_ID[page as PageId];
    if (p?.modifier === id) total += BALANCE.collection.pages[p.id].bonus;
  }
  return total;
}

/** 1 + bonus, for percentage modifiers (income, storage, bird value / frequency, tap power...). */
export const modMult = (state: GameState, id: ModifierId) => 1 + getModifier(state, id);

/** A modifier's total one level further up an upgrade (Shop card: "now -> next"). */
export function modifierAtNextLevel(state: GameState, upgradeId: string): number {
  const u = GLOBAL_UPGRADE_BY_ID[upgradeId];
  return u ? getModifier(state, u.modifier) + u.perLevel : 0;
}

// --- Power upgrades: the numbers the game reads -------------------------------------------------

/** Crit chance on chops (tap and worker) from the Shop; the Giant adds its own Sharpening (stats.ts). */
export const critChance = (state: GameState) => Math.min(0.75, getModifier(state, 'critChance'));
/** Damage x on a crit: base (BALANCE.giant.crit.mult) + Heavy Swing. Shared by chops and the Giant. */
export const critMult = (state: GameState) => BALANCE.giant.crit.mult + getModifier(state, 'critDamage');
/** Average multiplier from crits at a chance (for continuous work: workers, the Giant crew). */
export const critAverage = (state: GameState, chance: number) => 1 + chance * (critMult(state) - 1);
/** Offline night price share: the base (BALANCE.offline.efficiency) + Night Shift, at most 100%. */
export const offlineEfficiency = (state: GameState) => Math.min(1, BALANCE.offline.efficiency + getModifier(state, 'offlineEfficiency'));
/** Longest absence that earns progress, in seconds (base + Night Shift hours). */
export const offlineMaxSeconds = (state: GameState) => BALANCE.offline.maxSeconds + getModifier(state, 'offlineHours') * 3600;
/** Overnight Bonus: share of a day's estimated income (0 until bought). */
export const overnightBonusShare = (state: GameState) => getModifier(state, 'overnightBonus');
/** Every player tap (chop, replant, grow, station work, Giant) x this. */
export const tapPower = (state: GameState) => modMult(state, 'tapPower');

export function globalUpgradeCost(state: GameState, id: string): number | null {
  const u = GLOBAL_UPGRADE_BY_ID[id];
  const level = state.meta.global[id] ?? 0;
  if (!u || u.placeholder || level >= u.maxLevel) return null;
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
  emitGameEvent('shop_upgrade_bought', { id, level: state.meta.global[id], cost });
  return true;
}
