import type { Ramp } from './appearance';

/**
 * Worker clothing: 4 slots x 4 rarities. Each item boosts the worker who wears it. There is one copy of
 * each item: a duplicate from a gift turns into scraps (RARITIES[].scraps), and scraps upgrade items
 * (value x (1 + levelBonus x (level - 1)), BALANCE.gear). Owned items and their levels live in
 * GameState.meta (kept across runs); who wears what is per worker. Gifts: BALANCE.gifts.
 */
export type GearSlot = 'hat' | 'shirt' | 'pants' | 'tool';
export type Rarity = 'common' | 'rare' | 'epic' | 'legendary';
/** What an item improves: craft (station work) %, push (cart push speed) %, walk speed %, chop speed %. */
export type GearStat = 'craft' | 'push' | 'speed' | 'chop';

export const SLOTS: { id: GearSlot; name: string; stat: GearStat; statName: string; short: string }[] = [
  { id: 'hat', name: 'Hat', stat: 'craft', statName: 'craft speed', short: 'craft' },
  { id: 'shirt', name: 'Shirt', stat: 'push', statName: 'cart push speed', short: 'cart' },
  { id: 'pants', name: 'Pants', stat: 'speed', statName: 'walk speed', short: 'walk' },
  { id: 'tool', name: 'Tool', stat: 'chop', statName: 'chop speed', short: 'chop' },
];
export const SLOT_BY_ID = Object.fromEntries(SLOTS.map((s) => [s.id, s])) as Record<GearSlot, (typeof SLOTS)[number]>;

/** color: text / frame color; tint: glow and light beams in the gift reveal. */
export const RARITIES: { id: Rarity; name: string; color: string; frame: number; tint: number }[] = [
  { id: 'common', name: 'Common', color: '#7d7a80', frame: 0xa59e98, tint: 0xd8d2cc },
  { id: 'rare', name: 'Rare', color: '#3b6a90', frame: 0x5886a3, tint: 0x5886a3 },
  { id: 'epic', name: 'Epic', color: '#c4413a', frame: 0xc4413a, tint: 0xe0503f },
  { id: 'legendary', name: 'Legendary', color: '#cd6726', frame: 0xefc65a, tint: 0xefc65a },
];
export const RARITY_BY_ID = Object.fromEntries(RARITIES.map((r) => [r.id, r])) as Record<Rarity, (typeof RARITIES)[number]>;
export const rarityRank = (r: Rarity) => RARITIES.findIndex((x) => x.id === r);

/**
 * How a worn item shows on the worker sprite (render/characters.ts). hat: a hat strip and the ramp for
 * its template; shirt: shirt ramp (+ plaid); pants: trouser ramp; tool: the held tool's metal
 * recolored [steel, gray_lt, gray, gray_dk] (null keeps it).
 */
export type GearLook =
  | { slot: 'hat'; strip: 'felt' | 'beanie' | 'helmet'; ramp: Ramp }
  | { slot: 'shirt'; ramp: Ramp; plaid?: boolean }
  | { slot: 'pants'; ramp: Ramp }
  | { slot: 'tool'; metal: [number, number, number, number] | null };

export interface GearDef {
  id: string;
  name: string;
  slot: GearSlot;
  rarity: Rarity;
  /** Bonus at level 1: a fraction (0.05 = +5%). */
  value: number;
  /** House kit icon frame. */
  icon: string;
  look: GearLook;
}

const G = (slot: GearSlot, rarity: Rarity, name: string, value: number, look: GearLook): GearDef => ({
  id: `${slot}_${rarity}`, name, slot, rarity, value, icon: `gear_${slot}_${rarity}`, look,
});

// Ramps from assets/palette.gpl: [light, mid, dark].
const STRAW: Ramp = [0xefc65a, 0xd49a5c, 0xa8703c];
const BLUE: Ramp = [0x5886a3, 0x3b6a90, 0x233454];
const RED: Ramp = [0xcd6726, 0xc4413a, 0x8a3510];
const GOLD: Ramp = [0xfcf4dc, 0xefc65a, 0xcd6726];

export const GEAR: GearDef[] = [
  G('hat', 'common', 'Straw Hat', 0.05, { slot: 'hat', strip: 'felt', ramp: STRAW }),
  G('hat', 'rare', 'Knit Beanie', 0.1, { slot: 'hat', strip: 'beanie', ramp: BLUE }),
  G('hat', 'epic', 'Ranger Hat', 0.16, { slot: 'hat', strip: 'felt', ramp: [0xc4413a, 0x8a3510, 0x4b261d] }),
  G('hat', 'legendary', 'Golden Helmet', 0.28, { slot: 'hat', strip: 'helmet', ramp: GOLD }),
  G('shirt', 'common', 'Work Tee', 0.08, { slot: 'shirt', ramp: [0xbec0c6, 0xa59e98, 0x605d62] }),
  G('shirt', 'rare', 'Flannel Shirt', 0.15, { slot: 'shirt', ramp: BLUE, plaid: true }),
  G('shirt', 'epic', 'Padded Jacket', 0.24, { slot: 'shirt', ramp: RED }),
  G('shirt', 'legendary', 'Golden Vest', 0.4, { slot: 'shirt', ramp: [0xefc65a, 0xd49a5c, 0xcd6726] }),
  G('pants', 'common', 'Work Pants', 0.05, { slot: 'pants', ramp: [0xe2c58f, 0xd49a5c, 0xa8703c] }),
  G('pants', 'rare', 'Denim Jeans', 0.1, { slot: 'pants', ramp: BLUE }),
  G('pants', 'epic', 'Padded Trousers', 0.16, { slot: 'pants', ramp: RED }),
  G('pants', 'legendary', 'Golden Trousers', 0.28, { slot: 'pants', ramp: [0xefc65a, 0xd49a5c, 0xcd6726] }),
  G('tool', 'common', 'Stone Axe', 0.06, { slot: 'tool', metal: null }),
  G('tool', 'rare', 'Iron Axe', 0.12, { slot: 'tool', metal: [0xbec0c6, 0x5886a3, 0x3b6a90, 0x233454] }),
  G('tool', 'epic', 'Double-bit Axe', 0.2, { slot: 'tool', metal: [0xbec0c6, 0xcd6726, 0xc4413a, 0x8a3510] }),
  G('tool', 'legendary', 'Golden Axe', 0.35, { slot: 'tool', metal: [0xfcf4dc, 0xefc65a, 0xd49a5c, 0xcd6726] }),
];
/**
 * Outfits only timed events give (config/timedEvents.ts shops). Kept apart from GEAR, so gifts, trips
 * and Big Orders never roll them.
 */
export const EVENT_GEAR: GearDef[] = [
  { id: 'hat_winter', name: 'Frost Beanie', slot: 'hat', rarity: 'epic', value: 0.2, icon: 'gear_hat_rare', look: { slot: 'hat', strip: 'beanie', ramp: [0xfcf4dc, 0xbec0c6, 0x5886a3] } },
  { id: 'shirt_winter', name: 'Snowflake Sweater', slot: 'shirt', rarity: 'epic', value: 0.3, icon: 'gear_shirt_rare', look: { slot: 'shirt', ramp: [0xfcf4dc, 0x5886a3, 0x3b6a90], plaid: true } },
];
export const ALL_GEAR: GearDef[] = [...GEAR, ...EVENT_GEAR];
export const GEAR_BY_ID: Record<string, GearDef> = Object.fromEntries(ALL_GEAR.map((g) => [g.id, g]));

/** The gift box and scraps icons (house kit). */
export const GIFT_ICON = 'gift_box';
export const SCRAPS_ICON = 'gear_scraps';
