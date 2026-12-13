/**
 * Permanent global upgrades bought with diamonds (live in GameState.meta, never reset).
 * Each one feeds a modifier (core/modifiers.ts): its bonus = level * perLevel.
 * Cost of the next level = ceil(cost * costScale^level).
 */
export type ModifierId = 'income' | 'birdFrequency' | 'birdValue' | 'offlineHours' | 'storage' | 'orderSlots' | 'startWorkers';

export interface GlobalUpgradeDef {
  id: string;
  name: string;
  desc: string;
  modifier: ModifierId;
  perLevel: number;
  cost: number;
  costScale: number;
  maxLevel: number;
}

export const GLOBAL_UPGRADES: GlobalUpgradeDef[] = [
  { id: 'g_income', name: 'Golden Ledger', desc: '+5% all coin income', modifier: 'income', perLevel: 0.05, cost: 15, costScale: 1.45, maxLevel: 20 },
  { id: 'g_birdFreq', name: 'Bird Feeder', desc: 'Birds come 10% more often', modifier: 'birdFrequency', perLevel: 0.1, cost: 20, costScale: 1.6, maxLevel: 5 },
  { id: 'g_birdValue', name: 'Shiny Seeds', desc: '+20% bird rewards', modifier: 'birdValue', perLevel: 0.2, cost: 20, costScale: 1.5, maxLevel: 10 },
  { id: 'g_offline', name: 'Night Shift', desc: '+1h max offline time', modifier: 'offlineHours', perLevel: 1, cost: 25, costScale: 1.5, maxLevel: 8 },
  { id: 'g_storage', name: 'Bigger Barns', desc: '+10% warehouse capacity', modifier: 'storage', perLevel: 0.1, cost: 20, costScale: 1.5, maxLevel: 10 },
  { id: 'g_orders', name: 'Village Contacts', desc: '+1 village order slot', modifier: 'orderSlots', perLevel: 1, cost: 40, costScale: 2, maxLevel: 3 },
  { id: 'g_startWorker', name: 'Loyal Crew', desc: 'Start each run with +1 worker', modifier: 'startWorkers', perLevel: 1, cost: 50, costScale: 2, maxLevel: 3 },
];

export const GLOBAL_UPGRADE_BY_ID: Record<string, GlobalUpgradeDef> = Object.fromEntries(GLOBAL_UPGRADES.map((u) => [u.id, u]));
