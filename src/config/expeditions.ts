import type { Rarity } from './gear';
import { BALANCE } from './balance';

/**
 * Expeditions (Map tab): send workers to a destination on the regional map; they leave production for
 * the trip (real time, also while the game is closed) and bring back loot. Logic in core/expeditions.ts,
 * tuning numbers in BALANCE.expeditions, the map in scenes/RegionScene.ts.
 *
 * Distance tiers: near (~2h), mid (4-6h), far (8-12h). Farther pays MORE per hour, not just more in
 * total (coinRate / xp per hour climb with the tier), so "send before you sleep" is the best play.
 * New destinations unlock with Expedition Level (XP from finished trips) and Giant Trees felled.
 */
export type ExpeditionTier = 'tutorial' | 'near' | 'mid' | 'far';

/**
 * One loot roll. Every worker on the trip rolls each entry once (more workers = more loot):
 * - coins: amount = hours of the player's income per worker (scaled at send time, see core).
 * - diamonds / scraps / gift (free gift box): a flat amount.
 * - gear: a clothing item of `rarity` (a duplicate becomes scraps, like gifts).
 * - sapling: magic saplings: that many young trees in the Forest grow up at once.
 * - logs: stock of the best log species unlocked (in the warehouse, if there is room).
 * - collection: one collection item from `items` (config COLLECTION).
 */
export type LootKind = 'diamonds' | 'scraps' | 'gift' | 'gear' | 'sapling' | 'logs' | 'collection';

export interface LootEntry {
  kind: LootKind;
  /** Chance per worker, 0..1. */
  chance: number;
  /** [min, max] whole amount. */
  amount?: [number, number];
  rarity?: Rarity;
  /** collection: the item ids it can drop. */
  items?: string[];
}

export interface DestinationDef {
  id: string;
  name: string;
  tier: ExpeditionTier;
  /** Trip length in hours, before Expedition upgrades. */
  hours: number;
  /** Needed to unlock: Expedition Level and Giant Trees felled (meta.giantsFelled). */
  level: number;
  giants: number;
  /** Coins per worker-hour, as a multiple of one worker's share of the player's hourly income. */
  coinRate: number;
  /** Expedition XP for finishing it (before upgrades). */
  xp: number;
  loot: LootEntry[];
  /** Place on the regional map: layout px on a 360 x MAP_H map (RegionScene stretches it to the screen). */
  pos: { x: number; y: number };
  /** The road to it starts here: another destination's id, or 'town'. */
  from: string;
  /** Flavor line on the destination card. */
  blurb: string;
  /** The guided first expedition: shown only until it's been done. */
  tutorialOnly?: boolean;
}

/** Height the map positions below are laid out for, and where the player's town stands. */
export const MAP_H = 350;
export const TOWN_POS = { x: 182, y: 310 };

/** Collection items: found on trips, kept forever (meta). */
export const COLLECTION: { id: string; name: string }[] = [
  { id: 'pinecone', name: 'Golden Pinecone' },
  { id: 'feather', name: 'Jay Feather' },
  { id: 'arrowhead', name: 'Flint Arrowhead' },
  { id: 'shell', name: 'River Shell' },
  { id: 'coin', name: 'Old Copper Coin' },
  { id: 'fossil', name: 'Amber Fossil' },
  { id: 'crystal', name: 'Lake Crystal' },
  { id: 'compass', name: 'Brass Compass' },
  { id: 'map', name: 'Torn Treasure Map' },
  { id: 'acorn', name: 'Ancient Acorn' },
  { id: 'horn', name: 'Thunder Horn' },
  { id: 'idol', name: 'Moss Idol' },
];
export const COLLECTION_BY_ID = Object.fromEntries(COLLECTION.map((c) => [c.id, c]));

export const DESTINATIONS: DestinationDef[] = [
  {
    id: 'meadow', name: 'Sunny Meadow', tier: 'tutorial', hours: 2 / 60, level: 1, giants: 0, coinRate: 0, xp: 10,
    pos: { x: 112, y: 292 }, from: 'town', blurb: 'A short stroll past the fields.', tutorialOnly: true,
    loot: [
      { kind: 'diamonds', chance: 1, amount: [5, 5] },
      { kind: 'gear', chance: 1, rarity: 'rare' },
      { kind: 'collection', chance: 1, items: ['pinecone'] },
    ],
  },
  // Near: ~2h, basic rewards.
  {
    id: 'misty', name: 'Misty Pines', tier: 'near', hours: 2, level: 1, giants: 0, coinRate: 0.4, xp: 10,
    pos: { x: 58, y: 250 }, from: 'meadow', blurb: 'Fog, pines and lost lumber.',
    loot: [
      { kind: 'logs', chance: 0.6, amount: [6, 14] },
      { kind: 'scraps', chance: 0.35, amount: [1, 3] },
      { kind: 'diamonds', chance: 0.08, amount: [1, 2] },
      { kind: 'gear', chance: 0.05, rarity: 'common' },
      { kind: 'collection', chance: 0.04, items: ['pinecone', 'feather'] },
    ],
  },
  {
    id: 'berry', name: 'Berry Hollow', tier: 'near', hours: 2.5, level: 2, giants: 0, coinRate: 0.44, xp: 13,
    pos: { x: 300, y: 266 }, from: 'town', blurb: 'Brambles hide old camps.',
    loot: [
      { kind: 'logs', chance: 0.5, amount: [8, 16] },
      { kind: 'sapling', chance: 0.15, amount: [1, 1] },
      { kind: 'scraps', chance: 0.35, amount: [2, 3] },
      { kind: 'diamonds', chance: 0.1, amount: [1, 2] },
      { kind: 'gift', chance: 0.04, amount: [1, 1] },
      { kind: 'collection', chance: 0.05, items: ['feather', 'arrowhead'] },
    ],
  },
  // Mid: ~4-6h, better rewards.
  {
    id: 'fox', name: 'Fox River', tier: 'mid', hours: 4, level: 3, giants: 0, coinRate: 0.55, xp: 25,
    pos: { x: 60, y: 180 }, from: 'misty', blurb: 'Driftwood piles up at the bend.',
    loot: [
      { kind: 'logs', chance: 0.6, amount: [14, 28] },
      { kind: 'sapling', chance: 0.25, amount: [1, 2] },
      { kind: 'scraps', chance: 0.45, amount: [2, 5] },
      { kind: 'diamonds', chance: 0.18, amount: [2, 4] },
      { kind: 'gear', chance: 0.06, rarity: 'rare' },
      { kind: 'gift', chance: 0.06, amount: [1, 1] },
      { kind: 'collection', chance: 0.08, items: ['shell', 'arrowhead', 'coin'] },
    ],
  },
  {
    id: 'quarry', name: 'Old Quarry', tier: 'mid', hours: 5, level: 4, giants: 1, coinRate: 0.6, xp: 33,
    pos: { x: 302, y: 190 }, from: 'berry', blurb: 'Abandoned carts full of who-knows-what.',
    loot: [
      { kind: 'logs', chance: 0.5, amount: [18, 34] },
      { kind: 'scraps', chance: 0.5, amount: [3, 6] },
      { kind: 'diamonds', chance: 0.2, amount: [2, 5] },
      { kind: 'gear', chance: 0.08, rarity: 'rare' },
      { kind: 'gift', chance: 0.07, amount: [1, 1] },
      { kind: 'collection', chance: 0.09, items: ['coin', 'fossil'] },
    ],
  },
  {
    id: 'lake', name: 'Whispering Lake', tier: 'mid', hours: 6, level: 5, giants: 1, coinRate: 0.65, xp: 42,
    pos: { x: 180, y: 212 }, from: 'town', blurb: 'Still water, strange glints.',
    loot: [
      { kind: 'logs', chance: 0.5, amount: [20, 40] },
      { kind: 'sapling', chance: 0.3, amount: [1, 2] },
      { kind: 'scraps', chance: 0.5, amount: [3, 7] },
      { kind: 'diamonds', chance: 0.25, amount: [3, 6] },
      { kind: 'gear', chance: 0.1, rarity: 'rare' },
      { kind: 'gear', chance: 0.02, rarity: 'epic' },
      { kind: 'collection', chance: 0.1, items: ['shell', 'crystal'] },
    ],
  },
  // Far: ~8-12h, rare rewards.
  {
    id: 'peak', name: 'Thunder Peak', tier: 'far', hours: 8, level: 6, giants: 2, coinRate: 0.78, xp: 65,
    pos: { x: 62, y: 110 }, from: 'fox', blurb: 'Lightning-struck trees, hard as iron.',
    loot: [
      { kind: 'logs', chance: 0.6, amount: [30, 60] },
      { kind: 'sapling', chance: 0.4, amount: [2, 3] },
      { kind: 'scraps', chance: 0.6, amount: [4, 9] },
      { kind: 'diamonds', chance: 0.35, amount: [4, 8] },
      { kind: 'gear', chance: 0.1, rarity: 'epic' },
      { kind: 'gift', chance: 0.1, amount: [1, 2] },
      { kind: 'collection', chance: 0.14, items: ['horn', 'compass', 'crystal'] },
    ],
  },
  {
    id: 'grove', name: 'Ancient Grove', tier: 'far', hours: 10, level: 8, giants: 2, coinRate: 0.84, xp: 85,
    pos: { x: 300, y: 114 }, from: 'quarry', blurb: 'Trees older than the village.',
    loot: [
      { kind: 'logs', chance: 0.6, amount: [40, 80] },
      { kind: 'sapling', chance: 0.55, amount: [2, 4] },
      { kind: 'scraps', chance: 0.6, amount: [5, 10] },
      { kind: 'diamonds', chance: 0.4, amount: [5, 10] },
      { kind: 'gear', chance: 0.12, rarity: 'epic' },
      { kind: 'gear', chance: 0.025, rarity: 'legendary' },
      { kind: 'collection', chance: 0.16, items: ['acorn', 'idol', 'fossil'] },
    ],
  },
  {
    id: 'valley', name: 'Lost Valley', tier: 'far', hours: 12, level: 10, giants: 3, coinRate: 0.9, xp: 110,
    pos: { x: 182, y: 124 }, from: 'lake', blurb: 'Nobody who went came back empty-handed.',
    loot: [
      { kind: 'logs', chance: 0.6, amount: [50, 100] },
      { kind: 'sapling', chance: 0.6, amount: [3, 5] },
      { kind: 'scraps', chance: 0.7, amount: [6, 12] },
      { kind: 'diamonds', chance: 0.5, amount: [6, 14] },
      { kind: 'gear', chance: 0.15, rarity: 'epic' },
      { kind: 'gear', chance: 0.04, rarity: 'legendary' },
      { kind: 'gift', chance: 0.15, amount: [1, 2] },
      { kind: 'collection', chance: 0.2, items: ['map', 'idol', 'compass', 'acorn'] },
    ],
  },
];
export const DESTINATION_BY_ID = Object.fromEntries(DESTINATIONS.map((d) => [d.id, d]));

/**
 * Reserved map spots for later content (drawn as fenced-off silhouettes): prestige towns and
 * seasonal event regions. Nothing to send there yet.
 */
export const FUTURE_SPOTS: { id: string; name: string; kind: 'town' | 'event'; pos: { x: number; y: number }; from: string; hint: string }[] = [
  { id: 'town2', name: 'Riverside', kind: 'town', pos: { x: 120, y: 48 }, from: 'peak', hint: 'A new town to build: coming soon' },
  { id: 'event', name: 'Festival Fields', kind: 'event', pos: { x: 246, y: 48 }, from: 'grove', hint: 'Seasonal events: coming soon' },
];

/**
 * Expedition upgrades (Map screen). currency coins or diamonds; cost of the next level =
 * costs[level] if listed, else ceil(cost x costScale^level). Effect per level in perLevel.
 */
export type ExpeditionUpgradeEffect = 'slots' | 'speed' | 'loot' | 'xp';
export interface ExpeditionUpgradeDef {
  id: string;
  name: string;
  desc: string;
  effect: ExpeditionUpgradeEffect;
  currency: 'coins' | 'diamonds';
  cost: number;
  costScale: number;
  costs?: number[];
  maxLevel: number;
  perLevel: number;
}

const U = BALANCE.expeditions.upgrades;
export const EXPEDITION_UPGRADES: ExpeditionUpgradeDef[] = [
  { id: 'exp_slot', name: 'Second Camp', desc: '+1 expedition at a time', effect: 'slots', currency: 'diamonds', ...U.slots },
  { id: 'exp_speed', name: 'Trail Maps', desc: 'Trips take 6% less time', effect: 'speed', currency: 'coins', ...U.speed },
  { id: 'exp_loot', name: 'Big Backpacks', desc: '+15% loot (coins, amounts, chances)', effect: 'loot', currency: 'coins', ...U.loot },
  { id: 'exp_xp', name: 'Field Journal', desc: '+20% Expedition XP', effect: 'xp', currency: 'diamonds', ...U.xp },
];
export const EXPEDITION_UPGRADE_BY_ID = Object.fromEntries(EXPEDITION_UPGRADES.map((u) => [u.id, u]));
