import { BALANCE } from '../config/balance';
import { GEAR, GEAR_BY_ID, GearDef, GearSlot, GearStat, GIFT_BY_ID, GiftDef, Rarity, RARITIES, RARITY_BY_ID, rarityRank, SLOTS } from '../config/gear';
import { emitGameEvent } from './events';
import { grantDiamonds, spendDiamonds } from './modifiers';
import { GameState, WorkerState } from './types';

const P = BALANCE.gear;

/**
 * Worker gear and gift boxes. Pure: the random source comes in, so tests and the balance simulator
 * can drive it. Owned items (and their levels) are meta, worn items are per worker.
 */

// --- Item values -----------------------------------------------------------------------------------

export const itemLevel = (s: GameState, id: string) => s.meta.gear[id] ?? 0;

/** An item's bonus at a level (0 = not owned). */
export function itemValue(def: GearDef, level: number): number {
  if (level <= 0) return 0;
  const v = def.value * (1 + P.levelBonus * (level - 1));
  return def.slot === 'shirt' ? Math.floor(v) : v;
}

/** "+12% chop speed" / "+2 carry". */
export function itemBonusText(def: GearDef, level: number): string {
  const slot = SLOTS.find((x) => x.id === def.slot)!;
  const v = itemValue(def, Math.max(1, level));
  return slot.stat === 'carry' ? `+${v} ${slot.statName}` : `+${Math.round(v * 100)}% ${slot.statName}`;
}

/** Bonus from one worker's gear for a stat: a fraction for % stats, items for carry. */
export function gearBonus(s: GameState, w: WorkerState, stat: GearStat): number {
  if (!w.gear) return 0;
  let total = 0;
  for (const slot of SLOTS) {
    if (slot.stat !== stat) continue;
    const id = w.gear[slot.id];
    const def = id ? GEAR_BY_ID[id] : undefined;
    if (def) total += itemValue(def, itemLevel(s, id!));
  }
  return total;
}

/** 1 + bonus, for % stats. */
export const gearMult = (s: GameState, w: WorkerState, stat: Exclude<GearStat, 'carry'>) => 1 + gearBonus(s, w, stat);

// --- Equip -------------------------------------------------------------------------------------------

/** Who wears an item (one copy each), or null. */
export const wearer = (s: GameState, id: string) => s.workers.find((w) => w.gear && Object.values(w.gear).includes(id)) ?? null;

/** Put an owned item on a worker (taking it off whoever wore it); null takes the slot's item off. */
export function equip(s: GameState, workerId: number, slot: GearSlot, id: string | null): boolean {
  const w = s.workers.find((x) => x.id === workerId);
  if (!w) return false;
  if (id !== null) {
    const def = GEAR_BY_ID[id];
    if (!def || def.slot !== slot || itemLevel(s, id) <= 0) return false;
    const other = wearer(s, id);
    if (other && other.gear) delete other.gear[slot];
  }
  w.gear = { ...w.gear };
  if (id === null) delete w.gear[slot];
  else w.gear[slot] = id;
  emitGameEvent('gear_equipped', { slot, item: id ?? 'none' });
  return true;
}

// --- Gifts -----------------------------------------------------------------------------------------

/** Gifts left until the next guaranteed rare+ / epic+. */
export function pityLeft(s: GameState) {
  const g = s.meta.gifts;
  return { rare: Math.max(1, P.pity.rare - g.sinceRare), epic: Math.max(1, P.pity.epic - g.sinceEpic) };
}

export type GiftOutcome = { item: GearDef; level: number; kind: 'new' | 'levelUp' | 'refund'; refund: number; pity: boolean };

/** Roll a box's rarity, then lift it to the pity floor if a guarantee is due. */
export function rollRarity(s: GameState, box: GiftDef, rand: () => number): { rarity: Rarity; pity: boolean } {
  const total = RARITIES.reduce((sum, r) => sum + box.odds[r.id], 0);
  let x = rand() * total;
  let rarity: Rarity = 'common';
  for (const r of RARITIES) {
    if ((x -= box.odds[r.id]) < 0) {
      rarity = r.id;
      break;
    }
  }
  const g = s.meta.gifts;
  let floor: Rarity | null = null;
  if (g.sinceEpic + 1 >= P.pity.epic) floor = 'epic';
  else if (g.sinceRare + 1 >= P.pity.rare) floor = 'rare';
  if (floor && rarityRank(rarity) < rarityRank(floor)) return { rarity: floor, pity: true };
  return { rarity, pity: false };
}

/** Open one gift (already paid for): an item of the rolled rarity, any slot. */
export function openGift(s: GameState, boxId: GiftDef['id'], rand: () => number = Math.random): GiftOutcome {
  const box = GIFT_BY_ID[boxId];
  const { rarity, pity } = rollRarity(s, box, rand);
  const pool = GEAR.filter((g) => g.rarity === rarity);
  const item = pool[Math.floor(rand() * pool.length) % pool.length];
  const g = s.meta.gifts;
  g.opened++;
  g.sinceRare = rarityRank(rarity) >= rarityRank('rare') ? 0 : g.sinceRare + 1;
  g.sinceEpic = rarityRank(rarity) >= rarityRank('epic') ? 0 : g.sinceEpic + 1;
  const level = itemLevel(s, item.id);
  let out: GiftOutcome;
  if (level === 0) {
    s.meta.gear[item.id] = 1;
    out = { item, level: 1, kind: 'new', refund: 0, pity };
  } else if (level < P.maxLevel) {
    s.meta.gear[item.id] = level + 1;
    out = { item, level: level + 1, kind: 'levelUp', refund: 0, pity };
  } else {
    const refund = RARITY_BY_ID[rarity].dupRefund;
    grantDiamonds(s, refund, 'gift_duplicate');
    out = { item, level, kind: 'refund', refund, pity };
  }
  emitGameEvent('gift_opened', { box: boxId, rarity, item: item.id, result: out.kind, pity });
  return out;
}

/** Pay for a box (or use a free one) and open it. Null if unaffordable. */
export function buyGift(s: GameState, boxId: GiftDef['id'], rand: () => number = Math.random): GiftOutcome | null {
  const free = s.meta.gifts.free[boxId] ?? 0;
  if (free > 0) s.meta.gifts.free[boxId] = free - 1;
  else if (!spendDiamonds(s, GIFT_BY_ID[boxId].cost, 'gift', boxId)) return null;
  return openGift(s, boxId, rand);
}

export function grantFreeGift(s: GameState, boxId: GiftDef['id'], n = 1) {
  s.meta.gifts.free[boxId] = (s.meta.gifts.free[boxId] ?? 0) + n;
}

// --- Beds ------------------------------------------------------------------------------------------

/** A free bed for a new hire. */
export const hasFreeBed = (s: GameState) => s.workers.length < s.house.beds;
export const bedsMaxed = (s: GameState) => s.house.beds >= BALANCE.house.maxBeds;
