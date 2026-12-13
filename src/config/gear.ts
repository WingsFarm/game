/**
 * Worker gear: 4 slots x 4 rarities. Each item boosts the worker who wears it; duplicates from gifts
 * level the item up (value x (1 + levelBonus x (level - 1))), past max level they pay diamonds back.
 * Owned items and levels live in GameState.meta (kept across runs); who wears what is per worker.
 */
export type GearSlot = 'hat' | 'shirt' | 'boots' | 'tool';
export type Rarity = 'common' | 'rare' | 'epic' | 'legendary';
/** What an item improves: walk speed %, carry (+items per trip), chop speed %, craft (station work) %. */
export type GearStat = 'speed' | 'carry' | 'chop' | 'craft';

export const SLOTS: { id: GearSlot; name: string; stat: GearStat; statName: string }[] = [
  { id: 'hat', name: 'Hat', stat: 'craft', statName: 'craft speed' },
  { id: 'shirt', name: 'Shirt', stat: 'carry', statName: 'carry' },
  { id: 'boots', name: 'Boots', stat: 'speed', statName: 'walk speed' },
  { id: 'tool', name: 'Axe', stat: 'chop', statName: 'chop speed' },
];

export const RARITIES: { id: Rarity; name: string; color: string; tint: number; dupRefund: number }[] = [
  { id: 'common', name: 'Common', color: '#7d7a80', tint: 0xa59e98, dupRefund: 2 },
  { id: 'rare', name: 'Rare', color: '#3b6a90', tint: 0x5886a3, dupRefund: 5 },
  { id: 'epic', name: 'Epic', color: '#c4413a', tint: 0xc4413a, dupRefund: 12 },
  { id: 'legendary', name: 'Legendary', color: '#cd6726', tint: 0xefc65a, dupRefund: 30 },
];
export const RARITY_BY_ID = Object.fromEntries(RARITIES.map((r) => [r.id, r])) as Record<Rarity, (typeof RARITIES)[number]>;
export const rarityRank = (r: Rarity) => RARITIES.findIndex((x) => x.id === r);

export interface GearDef {
  id: string;
  name: string;
  slot: GearSlot;
  rarity: Rarity;
  /** Bonus at level 1: a fraction for % stats (0.05 = +5%), items for carry. */
  value: number;
  /** House kit icon frame. */
  icon: string;
  /** House kit frame drawn on the worker's head (hats only). */
  worn?: string;
}

const G = (slot: GearSlot, rarity: Rarity, name: string, value: number): GearDef => ({
  id: `${slot}_${rarity}`, name, slot, rarity, value, icon: `gear_${slot}_${rarity}`, worn: slot === 'hat' ? `hat_${rarity}` : undefined,
});

export const GEAR: GearDef[] = [
  G('hat', 'common', 'Straw Hat', 0.05), G('hat', 'rare', 'Knit Beanie', 0.1), G('hat', 'epic', 'Ranger Hat', 0.16), G('hat', 'legendary', 'Golden Helmet', 0.28),
  G('shirt', 'common', 'Work Tee', 1), G('shirt', 'rare', 'Flannel Shirt', 1), G('shirt', 'epic', 'Padded Jacket', 2), G('shirt', 'legendary', 'Golden Vest', 3),
  G('boots', 'common', 'Work Boots', 0.05), G('boots', 'rare', 'Rain Boots', 0.1), G('boots', 'epic', 'Steel-toe Boots', 0.16), G('boots', 'legendary', 'Golden Boots', 0.28),
  G('tool', 'common', 'Stone Axe', 0.06), G('tool', 'rare', 'Iron Axe', 0.12), G('tool', 'epic', 'Double-bit Axe', 0.2), G('tool', 'legendary', 'Golden Axe', 0.35),
];
export const GEAR_BY_ID: Record<string, GearDef> = Object.fromEntries(GEAR.map((g) => [g.id, g]));

/** Gift boxes: rarity odds (relative weights), diamond price. Pity rules are in BALANCE.gear. */
export interface GiftDef {
  id: 'common' | 'rare' | 'epic';
  name: string;
  icon: string;
  cost: number;
  odds: Record<Rarity, number>;
}

export const GIFTS: GiftDef[] = [
  { id: 'common', name: 'Common Gift', icon: 'gift_common', cost: 15, odds: { common: 78, rare: 18, epic: 3.5, legendary: 0.5 } },
  { id: 'rare', name: 'Rare Gift', icon: 'gift_rare', cost: 40, odds: { common: 0, rare: 75, epic: 21, legendary: 4 } },
  { id: 'epic', name: 'Epic Gift', icon: 'gift_epic', cost: 100, odds: { common: 0, rare: 0, epic: 85, legendary: 15 } },
];
export const GIFT_BY_ID = Object.fromEntries(GIFTS.map((g) => [g.id, g])) as Record<GiftDef['id'], GiftDef>;
