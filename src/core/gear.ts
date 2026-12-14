import { BALANCE } from '../config/balance';
import { GEAR, GEAR_BY_ID, GearDef, GearSlot, GearStat, Rarity, RARITIES, rarityRank, SLOT_BY_ID, SLOTS } from '../config/gear';
import { emitGameEvent } from './events';
import { spendDiamonds } from './modifiers';
import { GameState, WorkerState } from './types';

const P = BALANCE.gear;
const GP = BALANCE.gifts;

/**
 * Worker clothing, the Wardrobe and gifts. Pure: the random source comes in, so tests and the balance
 * simulator can drive it. Owned items (and their levels) and scraps are meta, worn items are per worker.
 */

// --- Item values -----------------------------------------------------------------------------------

export const itemLevel = (s: GameState, id: string) => s.meta.gear[id] ?? 0;

/** An item's bonus at a level (0 = not owned): a fraction for % stats, whole items for carry. */
export function itemValue(def: GearDef, level: number): number {
  if (level <= 0) return 0;
  const v = def.value * (1 + P.levelBonus * (level - 1));
  return def.slot === 'shirt' ? Math.floor(v) : v;
}

/** "+12% chop speed" / "+2 carry capacity" for a stat value. */
export function statText(stat: GearStat, v: number, short = false): string {
  const slot = SLOTS.find((x) => x.stat === stat)!;
  const name = short ? slot.short : slot.statName;
  return stat === 'carry' ? `+${v} ${name}` : `+${Math.round(v * 100)}% ${name}`;
}

/** An item's bonus at a level (at least 1), as text. */
export const itemBonusText = (def: GearDef, level: number) => statText(SLOT_BY_ID[def.slot].stat, itemValue(def, Math.max(1, level)));

/** Value of what a worker wears in a slot (0 if empty). */
export function wornValue(s: GameState, w: WorkerState, slot: GearSlot): number {
  const id = w.gear?.[slot];
  const def = id ? GEAR_BY_ID[id] : undefined;
  return def ? itemValue(def, itemLevel(s, def.id)) : 0;
}

/** Bonus from one worker's gear for a stat: a fraction for % stats, items for carry. */
export function gearBonus(s: GameState, w: WorkerState, stat: GearStat): number {
  if (!w.gear) return 0;
  let total = 0;
  for (const slot of SLOTS) if (slot.stat === stat) total += wornValue(s, w, slot.id);
  return total;
}

/** 1 + bonus, for % stats. */
export const gearMult = (s: GameState, w: WorkerState, stat: Exclude<GearStat, 'carry'>) => 1 + gearBonus(s, w, stat);

/** A worker's total bonuses, one line per stat that has one ("+16% chop"). */
export function bonusLines(s: GameState, w: WorkerState, short = true): string[] {
  return SLOTS.map((sl) => [sl.stat, gearBonus(s, w, sl.stat)] as const)
    .filter(([, v]) => v > 0)
    .map(([stat, v]) => statText(stat, v, short));
}

// --- Equip -------------------------------------------------------------------------------------------

/** Who wears an item (one copy each), or null. */
export const wearer = (s: GameState, id: string) => s.workers.find((w) => w.gear && Object.values(w.gear).includes(id)) ?? null;

/** Owned items for a slot, best first. */
export const ownedFor = (s: GameState, slot: GearSlot) =>
  GEAR.filter((g) => g.slot === slot && itemLevel(s, g.id) > 0).sort((a, b) => itemValue(b, itemLevel(s, b.id)) - itemValue(a, itemLevel(s, a.id)) || rarityRank(b.rarity) - rarityRank(a.rarity));

function put(s: GameState, w: WorkerState, slot: GearSlot, id: string | null) {
  if (id !== null) {
    const other = wearer(s, id);
    if (other && other.gear) delete other.gear[slot];
  }
  w.gear = { ...w.gear };
  if (id === null) delete w.gear[slot];
  else w.gear[slot] = id;
}

/** Put an owned item on a worker (taking it off whoever wore it); null takes the slot's item off. */
export function equip(s: GameState, workerId: number, slot: GearSlot, id: string | null): boolean {
  const w = s.workers.find((x) => x.id === workerId);
  if (!w) return false;
  if (id !== null) {
    const def = GEAR_BY_ID[id];
    if (!def || def.slot !== slot || itemLevel(s, id) <= 0) return false;
  }
  const from = id ? wearer(s, id) : null;
  put(s, w, slot, id);
  const def = id ? GEAR_BY_ID[id] : null;
  emitGameEvent('item_equipped', {
    slot, item: id ?? 'none', rarity: def?.rarity ?? 'none', level: id ? itemLevel(s, id) : 0, role: w.role ?? 'generalist', moved: !!from && from.id !== w.id,
  });
  return true;
}

/** The best item nobody else wears for a worker's slot, if it beats what they wear (or fills an empty slot). */
export function betterFree(s: GameState, w: WorkerState, slot: GearSlot): GearDef | null {
  const cur = wornValue(s, w, slot);
  const empty = !w.gear?.[slot];
  for (const def of ownedFor(s, slot)) {
    const by = wearer(s, def.id);
    if (by) continue;
    const v = itemValue(def, itemLevel(s, def.id));
    return empty || v > cur ? def : null;
  }
  return null;
}

/** Red dot: an unused item fits an empty slot, or a strictly better unused one exists. */
export const slotAlert = (s: GameState, w: WorkerState, slot: GearSlot) => betterFree(s, w, slot) !== null;
export const workerAlert = (s: GameState, w: WorkerState) => SLOTS.some((sl) => slotAlert(s, w, sl.id));
/** Red dot on the House (street) and the Wardrobe: any worker could wear something better. */
export const wardrobeAlert = (s: GameState) => s.workers.some((w) => workerAlert(s, w));

/** Auto-equip best for one worker: each slot gets the best item nobody else wears, if it is better. */
export function autoEquipWorker(s: GameState, workerId: number): number {
  const w = s.workers.find((x) => x.id === workerId);
  if (!w) return 0;
  let changed = 0;
  for (const sl of SLOTS) {
    const def = betterFree(s, w, sl.id);
    if (def) {
      put(s, w, sl.id, def.id);
      changed++;
    }
  }
  emitGameEvent('auto_equip_used', { scope: 'worker', changed, role: w.role ?? 'generalist' });
  return changed;
}

/** How much a worker's role wants a stat (auto-equip all hands the best items out by this, then by hire order). */
function statWeight(role: string | null, stat: GearStat): number {
  if (role === 'lumberjack' || role === 'giant') return stat === 'chop' ? 3 : 1;
  if (role === 'hauler') return stat === 'carry' ? 3 : stat === 'speed' ? 2 : 1;
  if (role === 'planter') return stat === 'speed' ? 2 : 1;
  return 1;
}

/** Auto-equip all: per slot, the best items go to the workers whose role uses that stat most. */
export function autoEquipAll(s: GameState): number {
  const before = JSON.stringify(s.workers.map((w) => w.gear ?? {}));
  for (const sl of SLOTS) {
    const items = ownedFor(s, sl.id);
    const crew = [...s.workers].sort((a, b) => statWeight(b.role, sl.stat) - statWeight(a.role, sl.stat) || a.id - b.id);
    crew.forEach((w, i) => {
      w.gear = { ...w.gear };
      if (items[i]) w.gear[sl.id] = items[i].id;
      else delete w.gear[sl.id];
    });
  }
  const after = s.workers.map((w) => w.gear ?? {});
  const was = JSON.parse(before) as Record<string, string>[];
  let changed = 0;
  after.forEach((g, i) => SLOTS.forEach((sl) => (g[sl.id] ?? '') !== (was[i][sl.id] ?? '') && changed++));
  emitGameEvent('auto_equip_used', { scope: 'all', changed, workers: s.workers.length });
  return changed;
}

// --- Upgrades (scraps) ------------------------------------------------------------------------------

/** Scraps to take an owned item to its next level, or null (not owned / max level). */
export function upgradeCost(s: GameState, id: string): number | null {
  const def = GEAR_BY_ID[id];
  const lvl = itemLevel(s, id);
  if (!def || lvl <= 0 || lvl >= P.maxLevel) return null;
  return P.upgradeScraps[def.rarity] * lvl;
}

export function upgradeItem(s: GameState, id: string): boolean {
  const cost = upgradeCost(s, id);
  if (cost === null || s.meta.scraps < cost) return false;
  s.meta.scraps -= cost;
  s.meta.gear[id] = itemLevel(s, id) + 1;
  emitGameEvent('item_upgraded', { item: id, rarity: GEAR_BY_ID[id].rarity, level: s.meta.gear[id], scraps: cost });
  return true;
}

// --- Gifts -----------------------------------------------------------------------------------------

/** Gifts per Gift Level (BALANCE.gifts.levelEvery, kept within 5..10). */
export const giftsPerLevel = () => Math.max(5, Math.min(10, Math.round(GP.levelEvery)));
export const maxGiftLevel = () => GP.odds.length;
export const giftLevel = (s: GameState) => Math.min(maxGiftLevel(), 1 + Math.floor(s.meta.gifts.opened / giftsPerLevel()));
/** Progress to the next Gift Level: gifts opened into this level / needed; null at max. */
export function giftProgress(s: GameState): { done: number; need: number } | null {
  if (giftLevel(s) >= maxGiftLevel()) return null;
  return { done: s.meta.gifts.opened % giftsPerLevel(), need: giftsPerLevel() };
}

/** Odds (percent, summing to 100) at a Gift Level. */
export function giftOdds(level: number): Record<Rarity, number> {
  const row = GP.odds[Math.max(0, Math.min(GP.odds.length - 1, level - 1))];
  const total = row.reduce((a, b) => a + b, 0);
  return Object.fromEntries(RARITIES.map((r, i) => [r.id, (row[i] / total) * 100])) as Record<Rarity, number>;
}

/** Gifts left until the next guaranteed rare+ / epic+. */
export function pityLeft(s: GameState) {
  const g = s.meta.gifts;
  return { rare: Math.max(1, GP.pity.rare - g.sinceRare), epic: Math.max(1, GP.pity.epic - g.sinceEpic) };
}

export type GiftOutcome = { item: GearDef; kind: 'new' | 'dup'; scraps: number; pity: boolean; level: number };

/** Roll a rarity at the current Gift Level, then lift it to the pity floor if a guarantee is due. */
export function rollRarity(s: GameState, rand: () => number): { rarity: Rarity; pity: boolean } {
  const odds = giftOdds(giftLevel(s));
  let x = rand() * 100;
  let rarity: Rarity = 'common';
  for (const r of RARITIES) {
    if ((x -= odds[r.id]) < 0) {
      rarity = r.id;
      break;
    }
  }
  const g = s.meta.gifts;
  let floor: Rarity | null = null;
  if (g.sinceEpic + 1 >= GP.pity.epic) floor = 'epic';
  else if (g.sinceRare + 1 >= GP.pity.rare) floor = 'rare';
  if (floor && rarityRank(rarity) < rarityRank(floor)) return { rarity: floor, pity: true };
  return { rarity, pity: false };
}

/** Open one (paid-for) gift: an item of the rolled rarity, any slot. A duplicate becomes scraps. */
function openOne(s: GameState, rand: () => number): GiftOutcome {
  const { rarity, pity } = rollRarity(s, rand);
  const pool = GEAR.filter((g) => g.rarity === rarity);
  const item = pool[Math.floor(rand() * pool.length) % pool.length];
  const g = s.meta.gifts;
  g.opened++;
  g.sinceRare = rarityRank(rarity) >= rarityRank('rare') ? 0 : g.sinceRare + 1;
  g.sinceEpic = rarityRank(rarity) >= rarityRank('epic') ? 0 : g.sinceEpic + 1;
  if (itemLevel(s, item.id) === 0) {
    s.meta.gear[item.id] = 1;
    return { item, kind: 'new', scraps: 0, pity, level: 1 };
  }
  const scraps = P.dupScraps[rarity];
  s.meta.scraps += scraps;
  return { item, kind: 'dup', scraps, pity, level: itemLevel(s, item.id) };
}

/** Price of n gifts (1, or the pack). */
export const giftPrice = (n: number) => (n === GP.pack.count ? GP.pack.price : GP.price * n);

/**
 * Open n gifts (1 or BALANCE.gifts.pack.count): one free gift if asked and available, else paid in
 * diamonds. Null (nothing spent) if unaffordable.
 */
export function buyGifts(s: GameState, n: number, useFree = false, rand: () => number = Math.random): GiftOutcome[] | null {
  const free = useFree && n === 1 && s.meta.gifts.free > 0;
  if (free) s.meta.gifts.free--;
  else if (!spendDiamonds(s, giftPrice(n), 'gift', n === 1 ? 'gift_1' : `gift_${n}`)) return null;
  const level = giftLevel(s);
  const out = Array.from({ length: n }, () => openOne(s, rand));
  emitGameEvent('gift_opened', {
    count: n,
    gift_level: level,
    rarities: out.map((o) => o.item.rarity).join(','),
    best: out.reduce((b, o) => (rarityRank(o.item.rarity) > rarityRank(b) ? o.item.rarity : b), 'common' as Rarity),
    new_items: out.filter((o) => o.kind === 'new').length,
    scraps: out.reduce((t, o) => t + o.scraps, 0),
    paid: free ? 'free' : 'diamonds',
    pity: out.some((o) => o.pity),
  });
  return out;
}

export function grantFreeGift(s: GameState, n = 1) {
  s.meta.gifts.free += n;
}

// --- Beds ------------------------------------------------------------------------------------------

/** A free bed for a new hire. */
export const hasFreeBed = (s: GameState) => s.workers.length < s.house.beds;
export const bedsMaxed = (s: GameState) => s.house.beds >= BALANCE.house.maxBeds;
