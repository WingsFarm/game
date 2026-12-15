import { BALANCE } from '../config/balance';
import { MARKET_EXCLUDED } from '../config/market';
import { PRODUCTS } from '../config/products';
import { emitGameEvent } from './events';
import { seeded } from './rng';
import { GameState, MarketState } from './types';
import { isResourceUnlocked } from './unlocks';

/**
 * Today's market: each local day one or two unlocked products are in demand (sell for more) and one is
 * oversupplied (sells for less). core/prices.ts sellPrice and truckSystem sell() apply it, so it counts
 * for the truck, sales by hand and offline sales. Saved in state.city.market and rolled from the date,
 * so a reload changes nothing. Starts after the tutorial.
 */

const M = () => BALANCE.market;

/** Price multiplier of an item today (1 = normal). */
export function marketMult(state: GameState, res: string): number {
  const m = state.city.market;
  if (!m) return 1;
  if (m.over?.res === res) return m.over.mult;
  return m.demand.find((d) => d.res === res)?.mult ?? 1;
}

export const inDemand = (state: GameState, res: string) => !!state.city.market?.demand.some((d) => d.res === res);

/** 1.8 -> "+80%", 0.7 -> "-30%". */
export const multText = (mult: number) => `${mult >= 1 ? '+' : ''}${Math.round((mult - 1) * 100)}%`;

/** A new day's prices. Yesterday's in-demand products sit today out. */
export function rollMarket(state: GameState, today: string, rand: () => number = seeded(`m${today}`)): MarketState {
  const before = new Set(state.city.market?.demand.map((d) => d.res));
  const open = PRODUCTS.map((p) => p.id).filter((id) => !MARKET_EXCLUDED.includes(id) && isResourceUnlocked(state, id));
  const take = (from: string[]) => from.splice(Math.floor(rand() * from.length), 1)[0];
  const [lo, hi] = M().demandCount;
  // Always leave one for the oversupply (with a single product there is none).
  const n = Math.min(lo + Math.floor(rand() * (hi - lo + 1)), Math.max(1, open.length - 1));
  const pool = open.filter((id) => !before.has(id));
  const demand: MarketState['demand'] = [];
  while (demand.length < n && pool.length) {
    const [a, b] = M().demandMult;
    demand.push({ res: take(pool), mult: Math.round((a + rand() * (b - a)) * 10) / 10 });
  }
  const rest = open.filter((id) => !demand.some((d) => d.res === id));
  const over = open.length > 1 && rest.length ? { res: take(rest), mult: M().overMult } : null;
  return { day: today, demand, over, sold: {}, sentAt: 0 };
}

/** Roll the market when the local date changes; report sales of in-demand goods now and then. */
export function refreshMarket(state: GameState, today: string, now: number) {
  const m = state.city.market;
  if (m && (m.day !== today || Math.abs(now - m.sentAt) >= M().reportEvery * 1000)) reportSold(m, now);
  if (m?.day === today || !state.meta.tutorial.done) return;
  state.city.market = { ...rollMarket(state, today), sentAt: now };
}

/** Units of in-demand goods sold: summed up, reported at most every BALANCE.market.reportEvery seconds. */
export function noteDemandSold(state: GameState, res: string, n: number) {
  const m = state.city.market;
  if (m && inDemand(state, res)) m.sold[res] = (m.sold[res] ?? 0) + n;
}

function reportSold(m: MarketState, now: number) {
  m.sentAt = now;
  for (const [product, n] of Object.entries(m.sold)) {
    const qty = Math.round(n);
    delete m.sold[product];
    if (qty >= 1) emitGameEvent('market_demand_sold', { product, qty });
  }
}
