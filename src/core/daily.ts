import { BALANCE } from '../config/balance';
import { BIG_ORDERS, BigOrderTemplate } from '../config/bigOrders';
import { GEAR } from '../config/gear';
import { PRODUCT_BY_ID, PRODUCTS } from '../config/products';
import { RECIPE_BY_ID } from '../config/recipes';
import { builtMakers, canProduce } from './city';
import { emitGameEvent } from './events';
import { inDemand, refreshMarket } from './market';
import { dateKey } from './meta';
import { emptyLedger, offlineRates, runChunk } from './offline';
import { seeded } from './rng';
import { truckPriceMult } from './stats';
import { setRecipe } from './systems/stationSystem';
import { BigOrderState, GameState } from './types';
import { isResourceUnlocked } from './unlocks';

/**
 * What a new local day brings: market prices (core/market.ts) and the Big Order (core/bigOrder.ts).
 * The HUD calls refreshDaily once a second; the simulator does the same.
 */

const B = () => BALANCE.bigOrder;

export function refreshDaily(state: GameState, now: number) {
  const today = dateKey(new Date(now));
  refreshMarket(state, today, now);
  // Posted while the player is here (never during an absence), so its window isn't lost overnight. One
  // still running from yesterday finishes first.
  const c = state.city;
  if (c.big || c.bigDay === today || !state.meta.tutorial.done || state.tutorial.step !== 'done' || (c.played ?? 0) < B().after) return;
  const o = rollBigOrder(state, seeded(`b${today}`));
  if (!o) return; // nothing to make yet: try again
  c.big = o;
  c.bigDay = today;
  c.bigLast = o.template;
  c.unseen = true;
  emitGameEvent('big_order_posted', { template: o.template, title: o.title });
}

/**
 * Stations set up for one product, as a player would before leaving: one per recipe of its chain, the
 * spare ones on the steps with the most work. Null when the chain needs more stations than there are.
 */
export function layoutFor(state: GameState, res: string): Map<string, string> | null {
  const need = new Map<string, number>(); // recipe -> seconds of work per unit
  const walk = (item: string, n: number, depth: number) => {
    const r = builtMakers(state, item)[0];
    if (!r || depth > 6) return;
    const batches = n / r.output[item];
    need.set(r.id, (need.get(r.id) ?? 0) + batches * r.time);
    for (const [input, k] of Object.entries(r.input)) walk(input, batches * k, depth + 1);
  };
  walk(res, 1, 0);
  const out = new Map<string, string>();
  for (const type of new Set([...need.keys()].map((id) => RECIPE_BY_ID[id].station))) {
    const stations = state.stations.filter((s) => s.type === type);
    const count = new Map([...need.keys()].filter((id) => RECIPE_BY_ID[id].station === type).map((id) => [id, 1]));
    if (count.size > stations.length) return null;
    for (let i = count.size; i < stations.length; i++) {
      const [top] = [...count].reduce((a, b) => (need.get(b[0])! / b[1] > need.get(a[0])! / a[1] ? b : a));
      count.set(top, count.get(top)! + 1);
    }
    const recipes = [...count].flatMap(([id, n]) => Array<string>(n).fill(id));
    stations.forEach((s, i) => out.set(s.id, recipes[i]));
  }
  return out;
}

/**
 * Units per second when the crew works toward this product only: the offline model run on a copy with
 * the stations laid out for it. 0 when it can't be made (or its chain doesn't fit the stations).
 */
export function focusRate(state: GameState, res: string): number {
  if (!canProduce(state, res)) return 0;
  const layout = layoutFor(state, res);
  if (!layout) return 0;
  const copy = structuredClone(state);
  for (const [id, recipe] of layout) setRecipe(copy, id, recipe);
  copy.stock = {};
  const seconds = B().outputHours * 3600;
  const rates = offlineRates(copy);
  const ledger = emptyLedger();
  const pool: Record<string, number> = {};
  for (let t = 0; t < seconds; t += BALANCE.offline.chunk) runChunk(copy, rates, pool, BALANCE.offline.chunk, ledger, { estimate: true });
  return (ledger.produced[res] ?? 0) / seconds;
}

const roll = ([a, b]: [number, number], rand: () => number) => a + rand() * (b - a);
/** 7 -> 7, 43 -> 45, 168 -> 170. */
const nice = (n: number) => (n < 20 ? Math.round(n) : n < 100 ? Math.round(n / 5) * 5 : Math.round(n / 10) * 10);

export function rollBigOrder(state: GameState, rand: () => number): BigOrderState | null {
  const open = BIG_ORDERS.filter((t) => t.minLevel <= state.city.level && t.items.every((i) => isResourceUnlocked(state, i.res) && canProduce(state, i.res)));
  if (!open.length) return null;
  // Coins an hour of the crew's work makes from each product; the best one sets the reward.
  const rates = new Map(PRODUCTS.filter((p) => isResourceUnlocked(state, p.id)).map((p) => [p.id, focusRate(state, p.id)]));
  const hourly = (res: string) => (rates.get(res) ?? 0) * 3600 * PRODUCT_BY_ID[res].price;
  const best = Math.max(0, ...[...rates.keys()].map(hourly));
  const poor = (res: string) => hourly(res) < best * B().worthShare;
  // If there's a choice: not the last one again, nor goods the market pays extra for today (selling them
  // would beat the order), nor cheap goods.
  const avoid = (t: BigOrderTemplate) =>
    (t.id === state.city.bigLast ? 2 : 0) + (t.items.some((i) => inDemand(state, i.res)) ? 1 : 0) + (t.items.some((i) => poor(i.res)) ? 1 : 0);
  const list = open.map((t) => ({ t, k: avoid(t) + rand() })).sort((a, b) => a.k - b.k);
  for (const { t } of list) {
    const o = fromTemplate(state, t, rates, best, rand);
    if (o) return o;
  }
  return null;
}

function fromTemplate(state: GameState, t: BigOrderTemplate, rates: Map<string, number>, best: number, rand: () => number): BigOrderState | null {
  const weights = t.items.reduce((a, i) => a + i.weight, 0);
  const seconds = roll(B().load, rand) * B().outputHours * 3600;
  const items = t.items.map((i) => {
    const rate = rates.get(i.res) ?? 0;
    return { res: i.res, qty: nice((rate * seconds * i.weight) / weights), rate };
  });
  if (items.some((i) => i.qty < 1) || items.reduce((a, i) => a + i.qty, 0) < B().minUnits) return null;
  const hours = items.reduce((a, i) => a + i.qty / i.rate, 0) / 3600;
  const [lo, hi] = B().windowHours;
  const window = Math.round(Math.min(hi, Math.max(lo, hours * B().slack)) * 2) * 1800; // half hours
  // Above what selling would make, whatever the truck's price upgrades.
  const goods = items.reduce((a, i) => a + i.qty * PRODUCT_BY_ID[i.res].price, 0);
  const value = Math.max(goods, best * hours) * truckPriceMult(state);
  const reward = Math.round(value * roll(B().rewardMult, rand));
  const rare = GEAR.filter((g) => g.rarity === 'rare' && !state.meta.gear[g.id]);
  const gear = rand() < B().gearChance && rare.length ? rare[Math.floor(rand() * rare.length)].id : undefined;
  const [dLo, dHi] = B().diamonds;
  return {
    template: t.id,
    title: t.title,
    items: items.map(({ res, qty }) => ({ res, qty, got: 0 })),
    reward,
    xp: Math.round(hours * B().xpPerHour),
    ...(gear ? { gear } : { diamonds: Math.floor(roll([dLo, dHi + 1], rand)) }),
    window,
    left: window,
    started: false,
  };
}
