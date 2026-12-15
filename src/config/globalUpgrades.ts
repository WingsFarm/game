import { BALANCE } from './balance';

/**
 * Permanent upgrades bought with diamonds in the Shop (live in GameState.meta, never reset).
 * Each one feeds a modifier (core/modifiers.ts): its bonus = level * perLevel.
 * Cost of the next level = ceil(cost * costScale^level). Costs and steps live in balance.ts (shop).
 * group: where the Shop lists it. placeholder: shown as "coming soon", can't be bought yet.
 */
export type ModifierId =
  | 'income' | 'birdFrequency' | 'birdValue' | 'offlineHours' | 'storage' | 'orderSlots' | 'startWorkers'
  | 'critChance' | 'critDamage' | 'rareBird' | 'workerSpeed' | 'tapPower'
  | 'bushYield' | 'bushGrowth' | 'bushTime' | 'bushLuck'
  | 'offlineEfficiency' | 'overnightBonus'
  // Prestige only (config/prestige.ts).
  | 'startPlots' | 'giantEarly' | 'orderReward';

/** How a modifier's value reads: pct = +15%, flat = +1, hours = +2h, seconds = +2s, chance = +3% (absolute points), mult = +0.5x. */
export type ModifierUnit = 'pct' | 'flat' | 'hours' | 'seconds' | 'chance' | 'mult';

export type UpgradeGroup = 'power' | 'birds' | 'economy' | 'bushes';

export interface GlobalUpgradeDef {
  id: string;
  name: string;
  /** Short stat label for the card ("Crit chance +3% -> +6%"). */
  desc: string;
  /** What it does, in the buy dialog. */
  info: string;
  group: UpgradeGroup;
  modifier: ModifierId;
  unit: ModifierUnit;
  perLevel: number;
  cost: number;
  costScale: number;
  maxLevel: number;
  placeholder?: boolean;
  /** Further modifiers the same levels raise (level x perLevel each), e.g. Night Shift's night price. */
  also?: { modifier: ModifierId; perLevel: number }[];
}

const S = BALANCE.shop;

export const GLOBAL_UPGRADES: GlobalUpgradeDef[] = [
  // Power: active play.
  { id: 'g_tapPower', name: 'Strong Arms', desc: 'Tap power', info: 'Taps do +15% more', group: 'power', modifier: 'tapPower', unit: 'pct', ...S.tapPower },
  { id: 'g_critChance', name: 'Keen Eye', desc: 'Crit chance', info: '+3% crit chance (chop & Giant)', group: 'power', modifier: 'critChance', unit: 'chance', ...S.critChance },
  { id: 'g_critDamage', name: 'Heavy Swing', desc: 'Crit damage', info: 'Crits hit +0.25x harder', group: 'power', modifier: 'critDamage', unit: 'mult', ...S.critDamage },
  { id: 'g_workerSpeed', name: 'Movement Speed', desc: 'Movement speed', info: 'Workers walk +6% faster', group: 'power', modifier: 'workerSpeed', unit: 'pct', ...S.workerSpeed },
  // Birds.
  { id: 'g_birdFreq', name: 'Bird Feeder', desc: 'Bird frequency', info: 'Birds come 10% more often', group: 'birds', modifier: 'birdFrequency', unit: 'pct', ...S.birdFrequency },
  { id: 'g_birdValue', name: 'Shiny Seeds', desc: 'Bird rewards', info: '+20% bird rewards', group: 'birds', modifier: 'birdValue', unit: 'pct', ...S.birdValue },
  { id: 'g_rareBird', name: 'Lucky Feather', desc: 'Rare birds', info: 'Golden birds & diamond drops +15% likelier', group: 'birds', modifier: 'rareBird', unit: 'pct', ...S.rareBird },
  // Economy.
  { id: 'g_income', name: 'Golden Ledger', desc: 'Coin income', info: '+5% all coin income', group: 'economy', modifier: 'income', unit: 'pct', ...S.income },
  { id: 'g_offline', name: 'Night Shift', desc: 'Offline time', info: '+1h max offline time, +3% price for overflow sold while away', group: 'economy', modifier: 'offlineHours', unit: 'hours', ...S.offlineHours,
    also: [{ modifier: 'offlineEfficiency', perLevel: S.offlineEfficiency.perLevel }] },
  { id: 'g_overnight', name: 'Overnight Bonus', desc: 'Overnight bonus', info: 'Back after 6h+ away (once a day): +3% of a day\'s income', group: 'economy', modifier: 'overnightBonus', unit: 'pct', ...S.overnightBonus },
  { id: 'g_storage', name: 'Bigger Barns', desc: 'Storage', info: '+10% warehouse capacity', group: 'economy', modifier: 'storage', unit: 'pct', ...S.storage },
  { id: 'g_orders', name: 'Village Contacts', desc: 'Order slots', info: '+1 village order slot', group: 'economy', modifier: 'orderSlots', unit: 'flat', ...S.orderSlots },
  { id: 'g_startWorker', name: 'Loyal Crew', desc: 'Start workers', info: 'Start each run with +1 worker', group: 'economy', modifier: 'startWorkers', unit: 'flat', ...S.startWorkers },
  // Bonus Bush premium levels (core/bush.ts); the basic levels are coin upgrades in the Forest.
  { id: 'g_bushYield', name: 'Berry Baskets', desc: 'Frenzy coins', info: '+10% coins per frenzy tap', group: 'bushes', modifier: 'bushYield', unit: 'pct', ...S.bushYield },
  { id: 'g_bushGrowth', name: 'Rich Soil', desc: 'Bush frequency', info: 'Golden bushes come 10% more often', group: 'bushes', modifier: 'bushGrowth', unit: 'pct', ...S.bushGrowth },
  { id: 'g_bushTime', name: 'Second Wind', desc: 'Frenzy time', info: 'Frenzies last 1s longer (20s at most)', group: 'bushes', modifier: 'bushTime', unit: 'seconds', ...S.bushTime },
  { id: 'g_bushLuck', name: 'Four-Leaf Clover', desc: 'Frenzy diamonds', info: '+0.1% diamond chance per frenzy tap (max 1%, 2 a frenzy)', group: 'bushes', modifier: 'bushLuck', unit: 'chance', ...S.bushLuck },
];

export const GLOBAL_UPGRADE_BY_ID: Record<string, GlobalUpgradeDef> = Object.fromEntries(GLOBAL_UPGRADES.map((u) => [u.id, u]));

export const UPGRADE_GROUPS: { id: UpgradeGroup; label: string }[] = [
  { id: 'power', label: 'Power upgrades' },
  { id: 'birds', label: 'Birds' },
  { id: 'economy', label: 'Economy' },
  { id: 'bushes', label: 'Bonus Bush' },
];
