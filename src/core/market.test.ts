import { afterEach, describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { onGameEvent } from './events';
import { buildNextStation, createInitialState } from './GameState';
import { inDemand, marketMult, refreshMarket } from './market';
import { dateKey } from './meta';
import { simulateOffline } from './offline';
import { normalPrice, sellPrice } from './prices';
import { sellNow } from './systems/truckSystem';
import { GameState } from './types';
import { isResourceUnlocked } from './unlocks';

const NOW = new Date(2026, 11, 14, 9, 0, 0).getTime();
const DAY = 86400 * 1000;

function player(products: string[] = []): GameState {
  const s = createInitialState(NOW);
  s.meta.tutorial.done = true;
  s.tutorial.step = 'done';
  for (const p of products) s.upgrades[`recipe_${p}`] = 1;
  while (s.stations.filter((x) => x.building === 'workshop').length < 6) buildNextStation(s, 'workshop');
  return s;
}

const events: { name: string; data: Record<string, unknown> }[] = [];
onGameEvent((name, data) => events.push({ name, data: data as Record<string, unknown> }));
afterEach(() => void (events.length = 0));

describe('market prices', () => {
  it('rolls unlocked products only, within the multipliers, never in demand twice running', () => {
    const s = player(['stool', 'chair', 'table', 'bench']);
    let before: string[] = [];
    for (let d = 0; d < 60; d++) {
      const now = NOW + d * DAY;
      refreshMarket(s, dateKey(new Date(now)), now);
      const m = s.city.market!;
      const now2 = m.demand.map((x) => x.res);
      expect(now2.length).toBeGreaterThanOrEqual(1);
      expect(now2.length).toBeLessThanOrEqual(2);
      for (const x of m.demand) {
        expect(isResourceUnlocked(s, x.res)).toBe(true);
        expect(x.mult).toBeGreaterThanOrEqual(BALANCE.market.demandMult[0]);
        expect(x.mult).toBeLessThanOrEqual(BALANCE.market.demandMult[1]);
        expect(before).not.toContain(x.res);
      }
      expect(isResourceUnlocked(s, m.over!.res)).toBe(true);
      expect(now2).not.toContain(m.over!.res);
      before = now2;
    }
  });

  it('holds for the day and waits for the tutorial', () => {
    const s = player();
    s.meta.tutorial.done = false;
    refreshMarket(s, '2026-12-14', NOW);
    expect(s.city.market).toBeUndefined();
    s.meta.tutorial.done = true;
    refreshMarket(s, '2026-12-14', NOW);
    const first = s.city.market;
    refreshMarket(s, '2026-12-14', NOW + 3600_000);
    expect(s.city.market).toBe(first);
  });

  it('changes what a sale pays, and reports demand sales once per interval', () => {
    const s = player();
    s.city.market = { day: '2026-12-14', demand: [{ res: 'stool', mult: 2 }], over: { res: 'chair', mult: 0.7 }, sold: {}, sentAt: NOW };
    expect(marketMult(s, 'chair')).toBe(0.7);
    expect(sellPrice(s, 'stool')).toBeCloseTo(normalPrice(s, 'stool') * 2);
    s.stock.stool = 5;
    const coins = s.coins;
    sellNow(s, ['stool']);
    const left = s.stock.stool ?? 0;
    const sold = 5 - left;
    expect(sold).toBeGreaterThan(0);
    expect(s.coins - coins).toBeCloseTo(sold * normalPrice(s, 'stool') * 2, -1);
    refreshMarket(s, '2026-12-14', NOW + 1000);
    expect(events.filter((e) => e.name === 'market_demand_sold')).toHaveLength(0);
    refreshMarket(s, '2026-12-14', NOW + 61_000);
    expect(events.filter((e) => e.name === 'market_demand_sold').map((e) => e.data)).toEqual([{ product: 'stool', qty: sold }]);
  });

  it('changes at midnight during an absence', () => {
    const s = player(['stool', 'chair', 'table']);
    const night = new Date(2026, 11, 14, 23, 0, 0).getTime();
    refreshMarket(s, '2026-12-14', night);
    const old = s.city.market!.demand.map((d) => d.res);
    simulateOffline(s, 2 * 3600, night);
    expect(s.city.market!.day).toBe('2026-12-15');
    for (const r of old) expect(inDemand(s, r)).toBe(false);
  });
});
