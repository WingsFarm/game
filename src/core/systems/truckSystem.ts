import { BALANCE } from '../../config/balance';
import { boostMult } from '../birds';
import { PRODUCTS } from '../../config/products';
import { truckLoad, truckPriceMult } from '../stats';
import { addStock, stockOf } from '../storage';
import { GameState } from '../types';
import { modMult } from '../modifiers';

/**
 * Delivery truck at the warehouse entrance: every interval it loads up to truckLoad products
 * from stock and sells them. With nothing to sell it waits and leaves as soon as a product arrives.
 */
export function updateTruck(state: GameState, dt: number) {
  const t = state.truck;
  t.timer = Math.min(BALANCE.truck.interval, t.timer + dt);
  if (t.timer < BALANCE.truck.interval) return;
  let room = truckLoad(state);
  let coins = 0;
  for (const p of PRODUCTS) {
    if (state.reserve[p.id]) continue; // kept for City orders
    const n = Math.min(room, stockOf(state, p.id));
    if (n <= 0) continue;
    addStock(state, p.id, -n);
    coins += sell(state, p.price, n);
    room -= n;
  }
  if (room === truckLoad(state)) return; // nothing loaded: keep waiting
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

/** 0..1 until the truck can leave again. */
export const truckProgress = (state: GameState) => state.truck.timer / BALANCE.truck.interval;
