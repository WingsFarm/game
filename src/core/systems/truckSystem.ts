import { BALANCE } from '../../config/balance';
import { boostMult } from '../birds';
import { PRODUCTS } from '../../config/products';
import { truckLoad, truckPriceMult } from '../stats';
import { addStock, stockOf } from '../storage';
import { GameState } from '../types';
import { modMult } from '../modifiers';
import { currentRecipe, stationStatus } from './stationSystem';

/**
 * Delivery truck at the warehouse entrance: every interval it loads up to truckLoad products
 * from stock and sells them, plus up to rawLoad raw goods (logs, boards) at a low price: only those
 * no running station needs (rawSurplus) and not reserved. With nothing to sell it waits and leaves as
 * soon as something arrives.
 */
export function updateTruck(state: GameState, dt: number) {
  const t = state.truck;
  t.timer = Math.min(BALANCE.truck.interval, t.timer + dt);
  if (t.timer < BALANCE.truck.interval) return;
  let room = truckLoad(state);
  let coins = 0;
  for (const p of PRODUCTS) {
    if (state.reserve[p.id]) continue; // kept for City orders
    // The first chair waits for the first Village order (core/city.ts startTutorial).
    if (p.id === BALANCE.city.tutorialOrder.res && state.tutorial.step === 'waitChair') continue;
    const n = Math.min(room, stockOf(state, p.id));
    if (n <= 0) continue;
    addStock(state, p.id, -n);
    coins += sell(state, p.price, n);
    room -= n;
  }
  let raw = BALANCE.truck.rawLoad;
  for (const [res, price] of Object.entries(BALANCE.truck.raw)) {
    if (state.reserve[res] || !rawSurplus(state, res)) continue;
    const n = Math.min(raw, stockOf(state, res));
    if (n <= 0) continue;
    addStock(state, res, -n);
    coins += sell(state, price, n);
    raw -= n;
  }
  if (room === truckLoad(state) && raw === BALANCE.truck.rawLoad) return; // nothing loaded: keep waiting
  t.timer = 0;
  t.trips++;
  t.lastSale = coins;
}

/** Selling: coins and stats for n units at a base price (times any golden-bird boost). */
export function sell(state: GameState, price: number, n: number): number {
  const coins = Math.round(price * truckPriceMult(state) * boostMult(state) * modMult(state, 'income') * n);
  state.coins += coins;
  state.stats.sold += n;
  state.stats.earned += coins;
  return coins;
}

/**
 * A raw good is surplus when no station that could use it is running or waiting for it: before the
 * first saw every log is; once a saw runs, logs go to it, and boards only sell while the Workbenches
 * have nothing to make from them (their parts are full).
 */
export function rawSurplus(state: GameState, res: string): boolean {
  return !state.stations.some((st) => {
    const r = currentRecipe(state, st);
    if (!r || !(res in r.input)) return false;
    const k = stationStatus(state, st).kind;
    return k === 'ready' || k === 'working' || k === 'waiting';
  });
}

/** 0..1 until the truck can leave again. */
export const truckProgress = (state: GameState) => state.truck.timer / BALANCE.truck.interval;
