import { BALANCE } from '../config/balance';
import { ORDER_TEMPLATES, OrderTemplate, TUTORIAL_TEMPLATE } from '../config/orders';
import { PRODUCT_BY_ID } from '../config/products';
import { RECIPE_BY_ID, RECIPES } from '../config/recipes';
import { TREES } from '../config/trees';
import { canDeliverBig } from './bigOrder';
import { emitGameEvent } from './events';
import { buildingSpeedMult, chopMult, growthMult, orderSlots, stationSpeed } from './stats';
import { kindCap, kindOf, pendingOf, stockOf, storedResources } from './storage';
import { CityState, GameState, OrderState } from './types';
import { isRecipeLocked, isResourceUnlocked } from './unlocks';
import { grantDiamonds, modMult } from './modifiers';
import { count } from './counters';

/**
 * City orders and reputation. Orders arrive on a timer while a slot is free, ask for products (or parts)
 * the player has unlocked in amounts they can make before the deadline, and pay a premium over the
 * truck plus reputation XP. Expired orders just disappear. Also runs the first-order tutorial.
 */

const C = BALANCE.city;
const rollRange = ([a, b]: [number, number], rand: () => number) => a + rand() * (b - a);

// --- Reputation ----------------------------------------------------------------------------

/** XP needed to go from `level` to the next: base x growth^(level - 1), each level longer than the last. */
export const xpToNext = (level: number) => Math.round(C.levelXp.base * Math.pow(C.levelXp.growth, level - 1));

/** 0..1 toward the next City level. */
export const cityProgress = (state: GameState) => Math.min(1, state.city.xp / xpToNext(state.city.level));

/**
 * The Map tab (Expeditions) is open: Village level BALANCE.city.mapUnlockLevel, or the Giant Tree
 * BALANCE.expeditions.unlockGiant felled (this run or, after a prestige, any earlier one).
 */
export const mapUnlocked = (state: GameState) =>
  state.city.level >= C.mapUnlockLevel || state.giant.felled.includes(BALANCE.expeditions.unlockGiant) || (state.meta.giantsFelled ?? 0) > 0;

export function addXp(state: GameState, xp: number) {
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

/** Unlocked recipes for `res` whose station type is built. */
export const builtMakers = (state: GameState, res: string) => {
  const built = new Set(state.stations.map((s) => s.type));
  return RECIPES.filter((r) => res in r.output && !isRecipeLocked(state, r) && built.has(r.station));
};

/**
 * The player can make `res` right now: a plot grows it (logs), or a built station has an unlocked
 * recipe for it whose inputs can all be made too. Unlocked-but-unbuilt chains don't count.
 */
export function canProduce(state: GameState, res: string, depth = 0): boolean {
  if (isLog(res)) return state.plots.some((p) => TREES[p.tree].log === res || (p.plan && TREES[p.plan]?.log === res));
  if (depth > 6) return false;
  return builtMakers(state, res).some((r) => Object.keys(r.input).every((i) => canProduce(state, i, depth + 1)));
}

/** Seconds of one station's work to make one unit, counting every input made from scratch. */
export function unitSeconds(state: GameState, res: string, depth = 0): number {
  if (isLog(res)) return C.logSeconds;
  const makers = RECIPES.filter((r) => res in r.output);
  const r = builtMakers(state, res)[0] ?? makers.find((m) => !isRecipeLocked(state, m)) ?? makers[0];
  if (!r || depth > 6) return C.logSeconds;
  const out = r.output[res];
  const speed = Math.max(0.1, buildingSpeedMult(state, r.station === 'saw' ? 'sawmill' : 'workshop'));
  let t = r.time / speed / out;
  for (const [input, n] of Object.entries(r.input)) t += (n / out) * unitSeconds(state, input, depth + 1);
  return t;
}

/**
 * What one unit of `res` takes through its whole recipe chain: logs of each kind, and seconds of work
 * (at speed 1) on each station type. Uses the first built, unlocked recipe at every step.
 */
export function chainNeeds(state: GameState, res: string, mult = 1, into = { logs: {} as Record<string, number>, work: {} as Record<string, number> }, depth = 0) {
  if (isLog(res)) {
    into.logs[res] = (into.logs[res] ?? 0) + mult;
    return into;
  }
  const r = builtMakers(state, res)[0];
  if (!r || depth > 6) return into;
  const out = r.output[res];
  into.work[r.station] = (into.work[r.station] ?? 0) + (mult * r.time) / out;
  for (const [input, n] of Object.entries(r.input)) chainNeeds(state, input, (mult * n) / out, into, depth + 1);
  return into;
}

/** Logs per second the plots growing this log give: growing, felling and replanting, one after another. */
export function logSupply(state: GameState, log: string): number {
  let rate = 0;
  for (const p of state.plots) {
    const tree = TREES[p.plan ?? p.tree];
    if (!tree || tree.log !== log) continue;
    const grow = tree.growTimes.reduce((a, b) => a + b, 0) / growthMult(state);
    const fell = tree.chopEffort / (BALANCE.worker.chopRate * chopMult(state));
    rate += tree.logs / (grow + fell + BALANCE.worker.replantTime);
  }
  return rate;
}

/**
 * Units per second the player can count on for an order: every station type in the chain gives a share
 * of its time (all its stations, at their speed), and the forest a share of its logs; the slowest
 * wins. Also capped so the order fits the warehouse. 0 when it can't be made now.
 */
export function productionRate(state: GameState, res: string): number {
  if (!canProduce(state, res)) return 0;
  const need = chainNeeds(state, res);
  let rate = Infinity;
  for (const [type, sec] of Object.entries(need.work)) {
    const speed = state.stations.filter((st) => st.type === type).reduce((sum, st) => sum + stationSpeed(state, st), 0);
    rate = Math.min(rate, (speed * C.stationShare) / sec);
  }
  for (const [log, n] of Object.entries(need.logs)) rate = Math.min(rate, (logSupply(state, log) * C.stationShare) / n);
  // Parts and materials another station is using up right now only pile up for an order part of the time.
  if (state.stations.some((st) => !st.off && st.recipe && (RECIPE_BY_ID[st.recipe]?.input[res] ?? 0) > 0)) rate *= C.contestedShare;
  return Number.isFinite(rate) ? rate : 0;
}

/**
 * Most of one item the warehouse lets the player stock: a shelf category is shared, and once it is half
 * full an item stops being made at its equal share (stationSystem overShare).
 */
export const stockLimit = (state: GameState, res: string) => {
  const kind = kindOf(res);
  const items = storedResources(state).filter((r) => r.kind === kind).length;
  return Math.ceil(kindCap(state, kind) / Math.max(1, items));
};

/** Seconds the player needs for these items at the estimated rates (items share production time). */
export const orderSeconds = (state: GameState, items: { res: string; qty: number }[]) =>
  items.reduce((t, i) => t + i.qty / Math.max(1e-9, productionRate(state, i.res)), 0);

/**
 * Share of production already promised to orders on the board: for each, the time its missing items
 * take at the estimated rates over the time it has left. New orders are sized from what's left.
 */
export function committedShare(state: GameState): number {
  let share = 0;
  for (const o of state.city.orders) {
    if (!o.deadline || o.left <= 0) continue;
    const missing = o.items.map((i) => ({ res: i.res, qty: Math.max(0, i.qty - stockOf(state, i.res)) }));
    share += orderSeconds(state, missing) / o.left;
  }
  return Math.min(1, share);
}

// --- Orders ---------------------------------------------------------------------------------

/** Value of one unit for rewards: the truck price for products; parts by the work in them (1 coin per 2 s). */
const itemValue = (state: GameState, res: string): number => PRODUCT_BY_ID[res]?.price ?? Math.max(1, Math.round(unitSeconds(state, res) / 2));

/** Templates the player can be offered now: level reached and every item unlocked and makeable right now. */
export const availableTemplates = (state: GameState): OrderTemplate[] =>
  ORDER_TEMPLATES.filter((t) => t.minLevel <= state.city.level && t.items.every((i) => isResourceUnlocked(state, i.res) && canProduce(state, i.res)));

/** Stretch orders (above capacity, bigger reward) may come: after the first hour of play. */
export const stretchAllowed = (state: GameState) => (state.city.played ?? 0) >= C.stretch.after;

/**
 * Roll an order from a template, sized to the player's production rate: making it takes `load` of
 * the deadline (50-80%), or a bit more than the deadline for a stretch order. Null if it can't be made.
 */
export function rollOrder(state: GameState, t: OrderTemplate, rand = Math.random, stretch = false): OrderState | null {
  const deadline = Math.round(rollRange(t.deadline ?? C.deadline, rand) / 10) * 10;
  const load = rollRange(stretch ? C.stretch.load : C.load, rand);
  // Several items share the production time, and orders already on the board keep theirs.
  const share = ((deadline * load) / t.items.length) * (1 - committedShare(state));
  const items: { res: string; qty: number }[] = [];
  for (const i of t.items) {
    const want = Math.floor(productionRate(state, i.res) * share);
    const qty = Math.min(stockLimit(state, i.res), want);
    // Too little to make, or a stretch order the warehouse can't hold (it would be an ordinary one).
    if (qty < 1 || (stretch && qty < want)) return null;
    items.push({ res: i.res, qty });
  }
  const value = items.reduce((sum, i) => sum + i.qty * itemValue(state, i.res), 0);
  const [lo, hi] = C.rewardMult;
  const [a, b] = t.rewardMult ?? C.rewardMult;
  const mult = Math.min(hi, Math.max(lo, rollRange([a, b], rand))) * (stretch ? C.stretch.reward : 1);
  return {
    id: state.city.nextId++,
    template: t.id,
    customer: t.customer,
    items,
    reward: Math.round(value * mult),
    // Reputation counts the work an order asks for (minutes of production), not its coins: prices climb
    // steeply with better furniture, and the Village levels must not climb with them.
    xp: Math.max(C.minXp, Math.round(((deadline * load) / 60) * C.xpPerMinute * (stretch ? C.stretch.reward : 1))),
    ...(stretch ? { stretch: true } : {}),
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
  // Rarely, once past the first hour: a stretch order (no more than one on the board).
  const stretch = stretchAllowed(state) && !state.city.orders.some((o) => o.stretch) && rand() < C.stretch.chance;
  const pick = (s: boolean) => pickOrder(state, fresh, rand, s) ?? pickOrder(state, all.filter((t) => active.has(t.id)), rand, s);
  return (stretch && pick(true)) || pick(false);
}

function pickOrder(state: GameState, pool: OrderTemplate[], rand: () => number, stretch = false): OrderState | null {
  pool = [...pool];
  // Shuffle-pick: try templates until one fits what the player can make.
  while (pool.length) {
    const t = pool.splice(Math.floor(rand() * pool.length), 1)[0];
    const order = rollOrder(state, t, rand, stretch);
    if (!order) continue;
    state.city.orders.push(order);
    state.city.unseen = true;
    emitGameEvent('order_offered', { template: t.id, reward: order.reward, deadline: order.deadline, stretch: stretch ? 1 : 0 });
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
  o.template === TUTORIAL_TEMPLATE ? o.reward : Math.round(o.reward * modMult(state, 'income') * modMult(state, 'orderReward'));

export function deliverOrder(state: GameState, id: number): boolean {
  const o = findOrder(state, id);
  if (!o || !canDeliver(state, o)) return false;
  for (const i of o.items) {
    state.stock[i.res] = stockOf(state, i.res) - i.qty;
    count(state, `sold:${i.res}`, i.qty);
  }
  count(state, 'orders');
  const coins = orderPayout(state, o);
  state.coins += coins;
  if (o.diamonds) grantDiamonds(state, o.diamonds, 'order');
  removeOrder(state.city, id);
  state.city.delivered++;
  emitGameEvent('order_delivered', { template: o.template, reward: coins, xp: o.xp, timeTaken: Math.round(o.age), diamonds: o.diamonds ?? 0 });
  addXp(state, Math.round(o.xp * modMult(state, 'orderReward')));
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

/** Nav badge: an order can be delivered (or the Big Order started), or a new one arrived since the City screen was opened. */
export const cityBadge = (state: GameState) => state.city.unseen || (!state.city.big?.started && canDeliverBig(state)) || state.city.orders.some((o) => canDeliver(state, o));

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
  // The first-time tutorial sells a Stool by hand first: the order comes at its Village step.
  if (!state.meta.tutorial.done && !state.meta.tutorial.orderDue) return;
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

/**
 * `live` = the game is open. While it's closed (offline progress) order deadlines don't run: a
 * deadline counts only play time, so an order offered just before leaving can still be delivered.
 * New orders still arrive (they wait, with their full deadline, for the player's return).
 */
export function updateCity(state: GameState, dt: number, live = true) {
  const city = state.city;
  city.played = (city.played ?? 0) + dt;
  if (state.tutorial.step === 'waitChair') startTutorial(state);
  city.refreshIn = Math.max(0, city.refreshIn - dt);

  if (live) for (const o of [...city.orders]) {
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
