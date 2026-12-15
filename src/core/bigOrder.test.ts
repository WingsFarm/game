import { afterEach, describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { bigPayout, bigWants, canDeliverBig, deliverBig, updateBigOrder } from './bigOrder';
import { layoutFor, refreshDaily } from './daily';
import { onGameEvent } from './events';
import { addPlot, addWorker, buildNextStation, createInitialState, stationsIn } from './GameState';
import { runWarp } from './meta';
import { applyOfflineProgress, offlineRates } from './offline';
import { setRecipe } from './systems/stationSystem';
import { autoSellable } from './systems/truckSystem';
import { BigOrderState, GameState } from './types';

const NOW = new Date(2026, 11, 14, 9, 0, 0).getTime();
const H = 3600;

function player(): GameState {
  const s = createInitialState(NOW);
  s.meta.tutorial.done = true;
  s.tutorial.step = 'done';
  s.city.played = 1e5;
  while (s.plots.length < 5) addPlot(s, 'pine', 2);
  s.house.beds = 3;
  for (let i = 0; i < 3; i++) addWorker(s);
  buildNextStation(s, 'sawmill');
  for (let i = 0; i < 3; i++) buildNextStation(s, 'workshop');
  for (const b of stationsIn(s, 'workshop')) setRecipe(s, b.id, 'stool');
  return s;
}

const order = (qty: number, over: Partial<BigOrderState> = {}): BigOrderState => ({
  template: 'barnDance', title: 'Barn Dance', items: [{ res: 'stool', qty, got: 0 }], reward: 1000, xp: 50, diamonds: 5, window: 6 * H, left: 6 * H, started: false, ...over,
});

const events: { name: string; data: Record<string, unknown> }[] = [];
onGameEvent((name, data) => events.push({ name, data: data as Record<string, unknown> }));
afterEach(() => void (events.length = 0));
const named = (n: string) => events.filter((e) => e.name === n);

describe('big order', () => {
  it('posts one a day, sized to what the stations can make, in a 6-12 h window', () => {
    const s = player();
    refreshDaily(s, NOW);
    const o = s.city.big!;
    const [lo, hi] = BALANCE.bigOrder.windowHours;
    expect(o.window).toBeGreaterThanOrEqual(lo * H);
    expect(o.window).toBeLessThanOrEqual(hi * H);
    for (const i of o.items) expect(layoutFor(s, i.res)).not.toBeNull();
    delete s.city.big;
    refreshDaily(s, NOW + H * 1000);
    expect(s.city.big).toBeUndefined();
    refreshDaily(s, NOW + 24 * H * 1000);
    expect(s.city.big).toBeDefined();
  });

  it('waits for enough play time', () => {
    const s = player();
    s.city.played = 10;
    refreshDaily(s, NOW);
    expect(s.city.big).toBeUndefined();
  });

  it('takes partial deliveries and pays once, when complete', () => {
    const s = player();
    s.city.big = order(10);
    s.stock.stool = 4;
    const { coins } = s;
    const gems = s.meta.diamonds;
    const pay = bigPayout(s, s.city.big);
    expect(deliverBig(s)).toBe(4);
    expect(s.coins).toBe(coins);
    expect(named('big_order_started')).toHaveLength(1);
    expect(bigWants(s, 'stool')).toBe(true);
    expect(autoSellable(s, 'stool')).toBe(false);
    s.stock.stool = 9;
    updateBigOrder(s, 1); // collects by itself from now on
    expect(s.stock.stool).toBe(3);
    expect(s.city.big).toBeUndefined();
    expect(s.coins).toBe(coins + pay);
    expect(s.meta.diamonds).toBe(gems + 5);
    expect(named('big_order_started')).toHaveLength(1);
    expect(named('big_order_completed')).toHaveLength(1);
  });

  it('leaves the goods Village orders ask for, unless the player delivers by hand', () => {
    const s = player();
    s.city.big = order(50, { started: true });
    s.city.orders = [{ ...s.city.orders[0], items: [{ res: 'stool', qty: 3 }] } as GameState['city']['orders'][number]];
    s.stock.stool = 5;
    updateBigOrder(s, 1);
    expect(s.stock.stool).toBe(3);
    expect(canDeliverBig(s)).toBe(true);
    deliverBig(s);
    expect(s.city.big!.items[0].got).toBe(5);
  });

  it('expires without pay', () => {
    const s = player();
    s.city.big = order(10, { left: 5 });
    const { coins } = s;
    updateBigOrder(s, 6);
    expect(s.city.big).toBeUndefined();
    expect(s.coins).toBe(coins);
    expect(named('big_order_expired')).toHaveLength(1);
  });

  it('collects while away, only inside its window, and the clock passes the offline cap', () => {
    const filled = player();
    filled.city.big = order(20, { started: true });
    expect(applyOfflineProgress(filled, 4 * H, NOW)?.bigOrder).toEqual({ title: 'Barn Dance', units: 20, result: 'done' });

    const late = player();
    late.city.big = order(100000, { started: true, left: H });
    const r = applyOfflineProgress(late, 4 * H, NOW)?.bigOrder;
    expect(r?.result).toBe('expired');

    const open = player();
    open.city.big = order(100000, { started: true, window: 12 * H, left: 12 * H });
    applyOfflineProgress(open, 11 * H, NOW);
    expect(open.city.big!.left).toBeCloseTo(H);
    expect(open.city.big!.items[0].got).toBeGreaterThan(0);

    const blink = player();
    blink.city.big = order(10);
    applyOfflineProgress(blink, 10, NOW);
    expect(blink.city.big!.left).toBe(6 * H - 10);
  });

  it('is untouched by a time warp', () => {
    const s = player();
    s.city.big = order(100000, { started: true });
    const before = structuredClone(s.city.big);
    runWarp(s, 0.25);
    expect(s.city.big).toEqual(before);
  });
});

describe('offline station recipes', () => {
  it('a batch of the old recipe still in progress does not set what is made while away', () => {
    const s = player();
    const [bench] = stationsIn(s, 'workshop');
    bench.job = { recipe: 'leg', progress: 1 };
    setRecipe(s, bench.id, 'stool');
    expect(offlineRates(s).stations.find((x) => x.id === bench.id)!.recipe.id).toBe('stool');
  });
});
