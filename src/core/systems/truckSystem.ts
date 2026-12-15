import { noteLimit } from '../limits';
import { BALANCE } from '../../config/balance';
import { bigWants } from '../bigOrder';
import { boostMult } from '../birds';
import { marketMult, noteDemandSold } from '../market';
import { PRODUCTS } from '../../config/products';
import { RESOURCES, ResourceKind } from '../../config/resources';
import { autoSellOn, basePrice } from '../prices';
import { truckLoad, truckPriceMult } from '../stats';
import { addStock, stockOf, storageCap, kindOf, kindStock } from '../storage';
import { GameState } from '../types';
import { modMult } from '../modifiers';
import { count } from '../counters';
import { currentRecipe, stationStatus } from './stationSystem';
import { emitGameEvent } from '../events';

/**
 * Delivery truck at the warehouse entrance: every interval it sells what the player has on auto-sell
 * (truck list, core/prices.ts): up to truckLoad furniture, plus up to rawLoad other goods - only those
 * no running station needs (rawSurplus). Items held for a Village order stay. With nothing to sell it
 * waits and leaves as soon as something arrives. Offline, core/offline.ts sells the same items trip by trip.
 */
export function updateTruck(state: GameState, dt: number) {
  const t = state.truck;
  t.timer = Math.min(BALANCE.truck.interval, t.timer + dt);
  if (t.timer < BALANCE.truck.interval) return;
  let room = truckLoad(state);
  let coins = 0;
  for (const p of PRODUCTS) {
    if (!autoSellable(state, p.id)) continue;
    const n = Math.min(room, stockOf(state, p.id));
    if (n <= 0) continue;
    addStock(state, p.id, -n);
    coins += sell(state, basePrice(p.id), n, p.id);
    room -= n;
  }
  // Furniture left behind for lack of room: Truck Load matters now.
  if (room <= 0 && PRODUCTS.some((p) => autoSellable(state, p.id) && stockOf(state, p.id) >= 1)) noteLimit(state, 'truck');
  let raw = BALANCE.truck.rawLoad;
  for (const { id: res, kind } of RESOURCES) {
    if (raw <= 0) break;
    if (kind === 'product' || !autoSellable(state, res)) continue;
    const n = Math.min(raw, Math.floor(stockOf(state, res)));
    if (n <= 0 || !rawSurplus(state, res)) continue;
    addStock(state, res, -n);
    coins += sell(state, basePrice(res), n, res);
    raw -= n;
  }
  if (room === truckLoad(state) && raw === BALANCE.truck.rawLoad) return; // nothing loaded: keep waiting
  t.timer = 0;
  t.trips++;
  t.lastSale = coins;
}

/**
 * The truck takes this item on its own (online and offline): auto-sell on, not held for a Village
 * order or the started Big Order, and not the first chair while it waits for the first order (core/city.ts startTutorial).
 */
export const autoSellable = (state: GameState, res: string) =>
  !bigWants(state, res) && truckTakes(state, res);

/** The same without the Big Order's claim (offline, where the order can fill up along the way). */
export const truckTakes = (state: GameState, res: string) =>
  !state.reserve[res] && autoSellOn(state, res) && !(res === BALANCE.city.tutorialOrder.res && state.tutorial.step === 'waitChair');

/**
 * Units of an item the player can sell by hand right now: whole units in stock, minus anything held
 * for a Village order (and the first order's item while it waits for that order).
 */
export function sellableNow(state: GameState, res: string): number {
  if (state.reserve[res]) return 0;
  // The first order's item: what it asks for stays (the rest may be sold).
  const T = BALANCE.city.tutorialOrder;
  const held = res === T.res && state.tutorial.step === 'waitChair' ? T.qty : 0;
  return Math.max(0, Math.floor(stockOf(state, res)) - held);
}

/**
 * "Sell now" (Warehouse Sell page): the truck loads every sellable unit of these items and leaves at
 * once, whatever its auto-sell switches say. Returns the coins.
 */
export function sellNow(state: GameState, items: string[]): number {
  let coins = 0;
  let n = 0;
  for (const res of items) {
    const k = sellableNow(state, res);
    if (k <= 0) continue;
    addStock(state, res, -k);
    coins += sell(state, basePrice(res), k, res);
    n += k;
  }
  if (n <= 0) return 0;
  const t = state.truck;
  t.timer = 0;
  t.trips++;
  t.lastSale = coins;
  emitGameEvent('sell_manual', { items: items.length, units: n, coins });
  return coins;
}

/** Every sellable item of a category (Sell all). */
export const sellCategory = (state: GameState, kind: ResourceKind) =>
  sellNow(state, RESOURCES.filter((r) => r.kind === kind).map((r) => r.id));

/** Selling: coins and stats for n units at a base price (times today's market and any golden-bird boost). */
export function sell(state: GameState, price: number, n: number, res?: string): number {
  const coins = Math.round(price * truckPriceMult(state) * boostMult(state) * modMult(state, 'income') * (res ? marketMult(state, res) : 1) * n);
  state.coins += coins;
  state.stats.sold += n;
  state.stats.earned += coins;
  count(state, 'sold', n);
  count(state, 'earned', coins);
  if (res) {
    count(state, `sold:${res}`, n);
    noteDemandSold(state, res, n);
  }
  return coins;
}

/**
 * A raw good is surplus when no station that could use it is running or waiting for it: before the
 * first saw every log is; once a saw runs, logs go to it, and boards only sell while the Workbenches
 * have nothing to make from them (their parts are full). Past half the Warehouse cap it's surplus
 * anyway: slow stations can't use it all, and a full log shelf would stop the Forest.
 */
export function rawSurplus(state: GameState, res: string): boolean {
  if (kindStock(state, kindOf(res)) > storageCap(state, res) / 2) return true; // the category is past half full
  return !state.stations.some((st) => {
    const r = currentRecipe(state, st);
    if (!r || !(res in r.input)) return false;
    const k = stationStatus(state, st).kind;
    return k === 'working' || k === 'waiting' || k === 'noWorker';
  });
}

/** 0..1 until the truck can leave again. */
export const truckProgress = (state: GameState) => state.truck.timer / BALANCE.truck.interval;
