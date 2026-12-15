import { BALANCE } from './balance';
import type { ModifierId, ModifierUnit } from './globalUpgrades';

/**
 * Prestige: "Move to a new town". The player sells the lumber yard for Craftsman Stars and starts a
 * new run; stars buy the permanent upgrades below. Rules are in core/prestige.ts, numbers in
 * BALANCE.prestige. Levels live in GameState.meta.prestige and feed getModifier (core/modifiers.ts),
 * like the Shop's diamond upgrades.
 */
export interface PrestigeUpgradeDef {
  id: string;
  name: string;
  desc: string;
  info: string;
  icon: string;
  modifier: ModifierId;
  unit: ModifierUnit;
  perLevel: number;
  cost: number;
  costScale: number;
  maxLevel: number;
  /** Further modifiers the same levels raise (level x perLevel each). */
  also?: { modifier: ModifierId; perLevel: number }[];
}

const U = BALANCE.prestige.upgrades;

export const PRESTIGE_UPGRADES: PrestigeUpgradeDef[] = [
  { id: 'p_income', name: 'Good Name', desc: 'Coin income', info: 'All coin income, forever', icon: 'icon_coins', modifier: 'income', unit: 'pct', ...U.income },
  { id: 'p_giant', name: 'Old Hands', desc: 'Early Giants', info: `Damage to the first ${BALANCE.prestige.earlyGiants} Giants of every town`, icon: 'icon_giant', modifier: 'giantEarly', unit: 'pct', ...U.giant },
  { id: 'p_worker', name: 'Friends Come Along', desc: 'Start workers', info: '+1 worker and bed: now, and in every new town', icon: 'icon_worker', modifier: 'startWorkers', unit: 'flat', ...U.worker },
  { id: 'p_plot', name: 'Cleared Land', desc: 'Start plots', info: '+1 tree plot: now, and in every new town', icon: 'icon_nav_forest', modifier: 'startPlots', unit: 'flat', ...U.plot },
  { id: 'p_orders', name: 'Letters of Praise', desc: 'Village orders', info: 'Coins and reputation from orders', icon: 'icon_nav_city', modifier: 'orderReward', unit: 'pct', ...U.orders },
  { id: 'p_offline', name: 'Trusted Foreman', desc: 'Offline time', info: '+1h offline time, +5% night prices', icon: 'icon_moon_clock', modifier: 'offlineHours', unit: 'hours', ...U.offline,
    also: [{ modifier: 'offlineEfficiency', perLevel: U.offlineEfficiency.perLevel }] },
];
export const PRESTIGE_UPGRADE_BY_ID: Record<string, PrestigeUpgradeDef> = Object.fromEntries(PRESTIGE_UPGRADES.map((u) => [u.id, u]));

/** A town: its name, the color washed over the grass and hills on Base, and one small local bonus. */
export interface TownDef {
  id: string;
  name: string;
  /** Grass and hill tint on Base (null = the normal art). */
  tint: number | null;
  perk?: { modifier: ModifierId; value: number; text: string };
}

/** Town 1 is the first run; after the last one the list starts over (from the second). */
export const TOWNS: TownDef[] = [
  { id: 'home', name: 'Timber Hollow', tint: null },
  { id: 'riverside', name: 'Riverside', tint: 0x80e0ff, perk: { modifier: 'workerSpeed', value: 0.05, text: 'Flat roads: workers walk 5% faster' } },
  { id: 'redhill', name: 'Redhill', tint: 0xffa860, perk: { modifier: 'storage', value: 0.1, text: 'Dry barns: +10% storage' } },
  { id: 'highpine', name: 'High Pine', tint: 0xc0a8ff, perk: { modifier: 'birdFrequency', value: 0.1, text: 'Mountain air: birds come 10% more often' } },
];

/** The town of a run, by the number of moves before it. */
export const townFor = (moves: number): TownDef => (moves < TOWNS.length ? TOWNS[moves] : TOWNS[1 + ((moves - 1) % (TOWNS.length - 1))]);
