import { BALANCE } from '../config/balance';
import { GEAR_BY_ID } from '../config/gear';
import { addXp } from './city';
import { count } from './counters';
import { emitGameEvent } from './events';
import { grantDiamonds, modMult } from './modifiers';
import { addStock, stockOf } from './storage';
import { BigOrderState, GameState } from './types';

/**
 * The daily Big Order (state.city.big; core/daily.ts posts it). It takes goods bit by bit and pays only
 * when everything is in. The first delivery starts it: from then on finished goods it still needs go
 * straight to it, live and offline, before the truck gets any (a shelf is far smaller than the order).
 * Its clock runs on real time, also while the game is closed (unlike the short Village orders).
 */

type Bag = Record<string, number>;

export const bigNeeds = (o: BigOrderState, res: string) => {
  const it = o.items.find((i) => i.res === res);
  return it ? it.qty - it.got : 0;
};

/** The started order still wants this: the truck leaves it. */
export const bigWants = (state: GameState, res: string) => !!state.city.big?.started && bigNeeds(state.city.big, res) > 0;

/** Units the Village orders on the board ask for: collecting leaves that many on the shelf. */
export const heldForOrders = (state: GameState, res: string) =>
  state.city.orders.reduce((n, o) => n + (o.items.find((i) => i.res === res)?.qty ?? 0), 0);

/** 0..1 delivered (every item counts the same). */
export const bigProgress = (o: BigOrderState) => o.items.reduce((a, i) => a + i.got / i.qty, 0) / o.items.length;

/** Coins it pays when filled (with the income modifier, like Village orders). */
export const bigPayout = (state: GameState, o: BigOrderState) => Math.round(o.reward * modMult(state, 'income'));

/** Something on the shelves can go to the order now. */
export const canDeliverBig = (state: GameState) => !!state.city.big?.items.some((i) => i.got < i.qty && stockOf(state, i.res) >= 1);

/** Hand over what's on the shelves, less `keep` units per item. Returns the units taken. */
function handOver(state: GameState, keep: (res: string) => number): number {
  const bag: Bag = {};
  for (const i of state.city.big?.items ?? []) {
    const n = Math.min(i.qty - i.got, Math.floor(stockOf(state, i.res)) - keep(i.res));
    if (n <= 0) continue;
    addStock(state, i.res, -n);
    bag[i.res] = n;
  }
  return addToBig(state, bag);
}

/** The Deliver button: everything in stock it can use. */
export const deliverBig = (state: GameState) => handOver(state, () => 0);

/** Goods already off the shelves go into the order; pays it when that was the last of it. */
export function addToBig(state: GameState, bag: Bag): number {
  const o = state.city.big;
  if (!o) return 0;
  let units = 0;
  for (const i of o.items) {
    const n = Math.min(i.qty - i.got, bag[i.res] ?? 0);
    if (n <= 0) continue;
    i.got += n;
    units += n;
    count(state, `sold:${i.res}`, n);
  }
  if (units > 0 && !o.started) {
    o.started = true;
    emitGameEvent('big_order_started', { template: o.template, units: o.items.reduce((a, i) => a + i.qty, 0), hoursLeft: hours(o.left) });
  }
  if (o.items.every((i) => i.got >= i.qty)) complete(state, o);
  return units;
}

const hours = (s: number) => Math.round(s / 360) / 10;

function complete(state: GameState, o: BigOrderState) {
  delete state.city.big;
  const coins = bigPayout(state, o);
  state.coins += coins;
  state.city.delivered++;
  count(state, 'orders');
  if (o.diamonds) grantDiamonds(state, o.diamonds, 'big_order');
  const def = o.gear ? GEAR_BY_ID[o.gear] : undefined;
  if (def) {
    // Found elsewhere in the meantime: scraps, like any duplicate.
    if ((state.meta.gear[def.id] ?? 0) === 0) state.meta.gear[def.id] = 1;
    else state.meta.scraps += BALANCE.gear.dupScraps[def.rarity];
  }
  emitGameEvent('big_order_completed', {
    template: o.template, title: o.title, reward: coins, xp: o.xp, diamonds: o.diamonds ?? 0, gear: o.gear ?? '', hoursTaken: hours(o.window - o.left),
  });
  addXp(state, o.xp);
}

/** The clock (real seconds, live or away). Run out: the order is gone, with what was delivered. */
export function tickBig(state: GameState, dt: number) {
  const o = state.city.big;
  if (!o) return;
  o.left -= dt;
  if (o.left > 0) return;
  delete state.city.big;
  emitGameEvent('big_order_expired', { template: o.template, title: o.title, progress: Math.round(bigProgress(o) * 100), started: o.started ? 1 : 0 });
}

/** Live step: a started order collects finished goods (core/offline.ts does the same while away). */
export function updateBigOrder(state: GameState, dt: number) {
  if (state.city.big?.started) handOver(state, (res) => heldForOrders(state, res));
  tickBig(state, dt);
}
