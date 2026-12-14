import { BALANCE } from '../../config/balance';
import { FOREST, interiorDockX } from '../../config/layout';
import { addItems } from '../GameState';
import { cartCapacity, cartSpeedMult, workerSpeed } from '../stats';
import { addStock } from '../storage';
import { CartState, GameState, Phase, PlotState } from '../types';
import { freeSpace, waitingAt } from './logistics';
import { allowedTasks } from './taskSystem';
import { lyingLog } from './treeSystem';
import { walkTo } from './walking';

/**
 * The Forest's cart (wheelbarrow), the only hauling in the game. Fallen logs roll into it (or a tap
 * throws them in). When it is full, logs pile up on the ground (BALANCE.tasks.groundLogs) or the player
 * taps "Send now", a worker who may haul pushes it to the Sawmill, the logs go on the warehouse
 * shelves, and the cart is pushed back. With no worker who hauls (early game, or everyone asleep) the
 * owner pushes it.
 */
export const CART_BUILDING = 'forest';
export const CART_DEST = 'sawmill';
/** Where the pusher stands at home (behind the cart) and where the cart is unloaded at the Sawmill. */
export const cartHomeSpot = () => FOREST.cartX - FOREST.pushDX;
export const cartDropSpot = () => interiorDockX + 40;

export const freshCart = (): CartState => ({ load: {}, where: 'home', pusher: null, sendNow: false, timer: 0, trips: 0 });

export const cartLoad = (s: GameState) => Object.values(s.cart.load).reduce((a, b) => a + b, 0);

/** Logs that still fit in the cart (0 while it's away). */
export const cartRoom = (s: GameState) => (s.cart.where === 'home' && s.cart.pusher === null ? Math.max(0, cartCapacity(s) - cartLoad(s)) : 0);

export const cartFull = (s: GameState) => cartLoad(s) >= cartCapacity(s);

/** Logs on the forest floor have piled up past the threshold: the cart should go even if not full. */
export const logsPiling = (s: GameState) => waitingAt(s, CART_BUILDING) >= BALANCE.tasks.groundLogs;

/** Waiting at home for someone to push it out. */
export const cartReady = (s: GameState) =>
  s.cart.where === 'home' && s.cart.pusher === null && cartLoad(s) > 0 && (((cartFull(s) || logsPiling(s)) && !s.cart.hold) || s.cart.sendNow);

/** Why the cart is ready to go (Workers sheet). */
export const cartWhy = (s: GameState) => (s.cart.sendNow ? 'you sent it' : cartFull(s) ? 'cart full' : 'logs piling up');

/** Move up to `max` logs lying at a plot into the cart (only what the saws / warehouse can take). Returns logs moved. */
export function loadCart(s: GameState, plot: PlotState, max = Infinity): number {
  const room = cartRoom(s);
  if (room <= 0 || plot.logs <= 0) return 0;
  const res = lyingLog(plot);
  const space = Math.max(0, freeSpace(s, res));
  const n = Math.floor(Math.min(room, plot.logs, max, space));
  if (n <= 0) return 0;
  plot.logs -= n;
  addItems(s.cart.load, res, n);
  return n;
}

/** Player: send the cart now, not full. */
export function sendCart(s: GameState): boolean {
  if (s.cart.where !== 'home' || cartLoad(s) <= 0) return false;
  s.cart.sendNow = true;
  return true;
}

/** The pusher takes the cart out. */
export function departCart(s: GameState, pusher: number) {
  s.cart.where = 'out';
  s.cart.pusher = pusher;
  s.cart.sendNow = false;
  s.cart.timer = 0;
  s.cart.trips++;
}

/** At the Sawmill: the logs go on the warehouse shelves (the saws take them from there). The cart heads back. */
export function unloadCart(s: GameState) {
  for (const [res, n] of Object.entries(s.cart.load)) addStock(s, res, n);
  s.cart.load = {};
  s.cart.where = 'back';
  s.cart.timer = 0;
}

/** Back at the Forest: free for the next load. */
export function parkCart(s: GameState) {
  s.cart.where = 'home';
  s.cart.pusher = null;
  s.cart.owner = undefined;
  s.cart.timer = 0;
}

export const pushSpeed = (s: GameState) => workerSpeed(s) * BALANCE.cart.pushSpeed * cartSpeedMult(s);

/** A worker who could come for the cart: awake and allowed to haul. */
export const haulerAvailable = (s: GameState) =>
  s.workers.some((w) => w.phase !== Phase.SLEEPING && w.phase !== Phase.HOMEWARD && allowedTasks(s, w).includes('haul'));

/** Owner trips (workers push it from workerSystem). */
export function updateCart(s: GameState, dt: number) {
  const c = s.cart;
  // Nobody to push it: it waits for the player's "Go", then the owner comes for it after a moment.
  if (cartReady(s) && s.cart.sendNow && !haulerAvailable(s)) {
    c.timer += dt;
    if (c.timer >= BALANCE.cart.ownerDelay) {
      c.owner = { x: 0, at: CART_BUILDING, ix: cartHomeSpot() };
      departCart(s, 0);
    }
  } else if (c.where === 'home' && c.pusher === null) c.timer = 0;
  if (c.pusher !== 0) return;
  // Old save / interrupted: the owner pops back with the cart.
  const o = c.owner;
  if (!o) {
    if (c.where === 'out') unloadCart(s);
    parkCart(s);
    return;
  }
  if (c.where === 'out') {
    if (!walkTo(s, o, CART_DEST, cartDropSpot(), pushSpeed(s), dt)) return;
    c.timer += dt;
    if (c.timer >= BALANCE.cart.unloadTime) unloadCart(s);
  } else if (c.where === 'back') {
    if (walkTo(s, o, CART_BUILDING, cartHomeSpot(), pushSpeed(s), dt)) parkCart(s);
  }
}
