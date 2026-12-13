import { BALANCE } from '../config/balance';
import { ORDER_TEMPLATES, OrderTemplate, TUTORIAL_TEMPLATE } from '../config/orders';
import { PRODUCT_BY_ID } from '../config/products';
import { RECIPES } from '../config/recipes';
import { TREES } from '../config/trees';
import { emitGameEvent } from './events';
import { buildingSpeedMult, orderSlots } from './stats';
import { pendingOf, stockOf } from './storage';
import { CityState, GameState, OrderState } from './types';
import { isRecipeLocked, isResourceUnlocked } from './unlocks';
import { grantDiamonds, modMult } from './modifiers';

/**
 * City orders and reputation. Orders arrive on a timer while a slot is free, ask for products (or parts)
 * the player has unlocked in amounts they can make before the deadline, and pay a premium over the
 * truck plus reputation XP. Expired orders just disappear. Also runs the first-order tutorial.
 */

const C = BALANCE.city;
const rollRange = ([a, b]: [number, number], rand: () => number) => a + rand() * (b - a);

// --- Reputation ----------------------------------------------------------------------------

/** XP needed to go from `level` to the next. */
export const xpToNext = (level: number) => Math.round(C.levelXp.base * Math.pow(level, C.levelXp.exp));

/** 0..1 toward the next City level. */
export const cityProgress = (state: GameState) => Math.min(1, state.city.xp / xpToNext(state.city.level));

export const mapUnlocked = (state: GameState) => state.city.level >= C.mapUnlockLevel;

function addXp(state: GameState, xp: number) {
  const city = state.city;
  city.xp += xp;
  while (city.xp >= xpToNext(city.level)) {
    city.xp -= xpToNext(city.level);
    city.level++;
    emitGameEvent('city_level_up', { level: city.level });
  }
}

// --- Production estimate (keeps orders doable) --------------------------------------------

const isLog = (res: string) => Object.values(TREES).some((t) => t.log === res);

/** Seconds of one station's work to make one unit, counting every input made from scratch. */
export function unitSeconds(state: GameState, res: string, depth = 0): number {
  if (isLog(res)) return C.logSeconds;
  const makers = RECIPES.filter((r) => res in r.output);
  const r = makers.find((m) => !isRecipeLocked(state, m)) ?? makers[0];
  if (!r || depth > 6) return C.logSeconds;
  const out = r.output[res];
  const speed = Math.max(0.1, buildingSpeedMult(state, r.station === 'saw' ? 'sawmill' : 'workshop'));
  let t = r.time / speed / out;
  for (const [input, n] of Object.entries(r.input)) t += (n / out) * unitSeconds(state, input, depth + 1);
  return t;
}

/** Units per second the player can count on for an order (a share of the stations that make it). */
export function productionRate(state: GameState, res: string): number {
  const r = RECIPES.find((m) => res in m.output && !isRecipeLocked(state, m));
  if (!r) return 0;
  const stations = state.stations.filter((s) => s.type === r.station).length;
  return (Math.max(1, stations) * C.stationShare) / unitSeconds(state, res);
}

/** Most of `res` an order with this deadline may ask for: stock on hand and on the way, plus production. */
export const maxDoable = (state: GameState, res: string, deadline: number) =>
  Math.floor(stockOf(state, res) + pendingOf(state, res) + productionRate(state, res) * deadline * C.feasibility);

// --- Orders ---------------------------------------------------------------------------------

/** Value of one unit for rewards: the truck price for products; parts by the work in them (1 coin per 2 s). */
const itemValue = (state: GameState, res: string): number => PRODUCT_BY_ID[res]?.price ?? Math.max(1, Math.round(unitSeconds(state, res) / 2));

/** Templates the player can be offered now: level reached and every item unlocked. */
export const availableTemplates = (state: GameState): OrderTemplate[] =>
  ORDER_TEMPLATES.filter((t) => t.minLevel <= state.city.level && t.items.every((i) => isResourceUnlocked(state, i.res)));

/** Roll an order from a template, sized to what the player can make in time. Null if it can't be made doable. */
export function rollOrder(state: GameState, t: OrderTemplate, rand = Math.random): OrderState | null {
  const deadline = Math.round(rollRange(t.deadline ?? C.deadline, rand) / 10) * 10;
  const levelScale = 1 + C.qtyPerLevel * (state.city.level - 1);
  const items: { res: string; qty: number }[] = [];
  for (const i of t.items) {
    const want = Math.round(rollRange(i.qty, rand) * levelScale);
    // Several items share the production time.
    const cap = Math.floor(maxDoable(state, i.res, deadline / t.items.length));
    const qty = Math.min(want, cap);
    if (qty < 1) return null;
    items.push({ res: i.res, qty });
  }
  const value = items.reduce((sum, i) => sum + i.qty * itemValue(state, i.res), 0);
  const [lo, hi] = C.rewardMult;
  const [a, b] = t.rewardMult ?? C.rewardMult;
  const mult = Math.min(hi, Math.max(lo, rollRange([a, b], rand)));
  return {
    id: state.city.nextId++,
    template: t.id,
    customer: t.customer,
    items,
    reward: Math.round(value * mult),
    xp: Math.max(C.minXp, Math.round(value * C.xpPerCoin)),
    // Now and then a special order that also pays diamonds.
    ...(rand() < BALANCE.diamonds.order.chance
      ? { diamonds: Math.floor(rollRange([BALANCE.diamonds.order.amount[0], BALANCE.diamonds.order.amount[1] + 1], rand)) }
      : {}),
    deadline,
    left: deadline,
    age: 0,
  };
}

/** Try to put one new order on the board. */
export function offerOrder(state: GameState, rand = Math.random): OrderState | null {
  // Customers not already on the board first; repeat one only when nothing else fits.
  const active = new Set(state.city.orders.map((o) => o.template));
  const all = availableTemplates(state);
  const fresh = all.filter((t) => !active.has(t.id));
  return pickOrder(state, fresh, rand) ?? pickOrder(state, all.filter((t) => active.has(t.id)), rand);
}

function pickOrder(state: GameState, pool: OrderTemplate[], rand: () => number): OrderState | null {
  pool = [...pool];
  // Shuffle-pick: try templates until one fits what the player can make.
  while (pool.length) {
    const t = pool.splice(Math.floor(rand() * pool.length), 1)[0];
    const order = rollOrder(state, t, rand);
    if (!order) continue;
    state.city.orders.push(order);
    state.city.unseen = true;
    emitGameEvent('order_offered', { template: t.id, reward: order.reward, deadline: order.deadline });
    return order;
  }
  return null;
}

/** Every item is in the warehouse. */
export const canDeliver = (state: GameState, o: OrderState) => o.items.every((i) => stockOf(state, i.res) >= i.qty);

export const findOrder = (state: GameState, id: number) => state.city.orders.find((o) => o.id === id);

function removeOrder(city: CityState, id: number) {
  city.orders = city.orders.filter((o) => o.id !== id);
}

/** Hand the items over: takes them from the warehouse, pays coins and reputation. */
/** Coins an order pays on delivery: its reward x the income modifier (the fixed tutorial order excepted). */
export const orderPayout = (state: GameState, o: OrderState) =>
  o.template === TUTORIAL_TEMPLATE ? o.reward : Math.round(o.reward * modMult(state, 'income'));

export function deliverOrder(state: GameState, id: number): boolean {
  const o = findOrder(state, id);
  if (!o || !canDeliver(state, o)) return false;
  for (const i of o.items) state.stock[i.res] = stockOf(state, i.res) - i.qty;
  const coins = orderPayout(state, o);
  state.coins += coins;
  if (o.diamonds) grantDiamonds(state, o.diamonds, 'order');
  removeOrder(state.city, id);
  state.city.delivered++;
  emitGameEvent('order_delivered', { template: o.template, reward: coins, xp: o.xp, timeTaken: Math.round(o.age), diamonds: o.diamonds ?? 0 });
  addXp(state, o.xp);
  if (o.template === TUTORIAL_TEMPLATE && state.tutorial.step !== 'done') {
    state.tutorial.step = 'explain';
    delete state.reserve[o.items[0].res];
  }
  return true;
}

/** Turn an order down (not the tutorial order). Frees the slot. */
export function declineOrder(state: GameState, id: number): boolean {
  const o = findOrder(state, id);
  if (!o || o.template === TUTORIAL_TEMPLATE) return false;
  removeOrder(state.city, id);
  emitGameEvent('order_declined', { template: o.template, reward: o.reward });
  return true;
}

/** Rewarded-ad refresh: swap every regular order for fresh ones. */
export function refreshOrders(state: GameState, rand = Math.random): boolean {
  const city = state.city;
  if (city.refreshIn > 0) return false;
  city.orders = city.orders.filter((o) => o.template === TUTORIAL_TEMPLATE);
  while (city.orders.length < orderSlots(state) && offerOrder(state, rand));
  city.refreshIn = C.refreshCooldown;
  emitGameEvent('orders_refreshed_ad', { orders: city.orders.length });
  return true;
}

/** The order to show on the Base card: deliverable first, then the closest deadline. */
export function urgentOrder(state: GameState): OrderState | null {
  const orders = state.city.orders;
  if (!orders.length) return null;
  const ready = orders.find((o) => canDeliver(state, o));
  if (ready) return ready;
  return [...orders].sort((a, b) => (a.deadline ? a.left : Infinity) - (b.deadline ? b.left : Infinity))[0];
}

/** Nav badge: an order can be delivered, or a new one arrived since the City screen was opened. */
export const cityBadge = (state: GameState) => state.city.unseen || state.city.orders.some((o) => canDeliver(state, o));

/**
 * The City screen was opened: clears the badge's "new" part and advances the tutorial. Opened before
 * the first chair, it offers the small starter order (a few logs), so the board is never empty.
 */
export function cityOpened(state: GameState) {
  if (state.tutorial.step === 'waitChair') offerTutorialOrder(state, C.starterOrder);
  state.city.unseen = false;
  if (state.tutorial.step === 'openCity') state.tutorial.step = 'deliver';
}

/** The tutorial's "reward and reputation" explanation was read. */
export function finishTutorial(state: GameState) {
  if (state.tutorial.step === 'explain') state.tutorial.step = 'done';
}

// --- Tutorial -------------------------------------------------------------------------------

/** The first chair exists (stock, on its way, or already sold): offer the guaranteed first order. */
function startTutorial(state: GameState) {
  const T = C.tutorialOrder;
  // The truck leaves chairs alone until then (truckSystem), so the first one always waits in stock.
  const made = stockOf(state, T.res) + pendingOf(state, T.res) > 0;
  if (!made) return;
  offerTutorialOrder(state, T);
}

/**
 * The guaranteed first order (no deadline): a chair, or the starter logs if the Village came first.
 * Its item stays off the truck until it's delivered (also shows what Reserve does).
 */
function offerTutorialOrder(state: GameState, T: { res: string; qty: number; reward: number; xp: number }) {
  state.city.orders.push({ id: state.city.nextId++, template: TUTORIAL_TEMPLATE, customer: 'Mayor', items: [{ res: T.res, qty: T.qty }], reward: T.reward, xp: T.xp, deadline: 0, left: 0, age: 0 });
  state.reserve[T.res] = true;
  state.city.unseen = true;
  state.tutorial.step = 'openCity';
  emitGameEvent('order_offered', { template: TUTORIAL_TEMPLATE, reward: T.reward, deadline: 0 });
}

/** Regular orders start once the tutorial order is delivered. */
const ordersRunning = (state: GameState) => state.tutorial.step === 'explain' || state.tutorial.step === 'done';

// --- Simulation step ------------------------------------------------------------------------

export function updateCity(state: GameState, dt: number) {
  const city = state.city;
  if (state.tutorial.step === 'waitChair') startTutorial(state);
  city.refreshIn = Math.max(0, city.refreshIn - dt);

  for (const o of [...city.orders]) {
    o.age += dt;
    if (!o.deadline) continue;
    o.left -= dt;
    if (o.left <= 0) {
      removeOrder(city, o.id);
      emitGameEvent('order_expired', { template: o.template, reward: o.reward });
    }
  }

  if (!ordersRunning(state) || city.orders.length >= orderSlots(state)) return;
  city.nextOrderIn -= dt;
  if (city.nextOrderIn > 0) return;
  // Nothing doable right now (e.g. no production yet): try again a bit later.
  city.nextOrderIn = offerOrder(state) ? rollRange(C.arrival, Math.random) : 10;
}
