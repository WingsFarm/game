import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { RESOURCES } from '../config/resources';
import { addPlot, addWorker, applyRoles, buildNextStation, createInitialState, stationsIn } from './GameState';
import { dateKey } from './meta';
import { applyOfflineProgress, doubleOfflineCoins, estimatedDailyIncome, offlineRates, simulateOffline } from './offline';
import { sellPrice } from './prices';
import { kindCap } from './storage';
import { setRecipe } from './systems/stationSystem';
import { GameState } from './types';

const H = 3600;
const NOW = new Date(2026, 11, 14, 9, 0, 0).getTime();

/** A forest with `plots` grown pines and `workers` generalists; no saw, nothing on auto-sell. */
function forest(workers: number, plots = 4): GameState {
  const s = createInitialState(NOW);
  s.meta.tutorial.done = true;
  s.tutorial.step = 'done';
  while (s.plots.length < plots) addPlot(s, 'pine', 2);
  for (let i = 0; i < workers; i++) addWorker(s);
  s.house.beds = Math.max(s.house.beds, workers);
  return s;
}

/** The chair chain: a saw on boards, benches on legs / seat / backrest / chair. */
function chairChain(workers: number, plots = 6): GameState {
  const s = forest(workers, plots);
  buildNextStation(s, 'sawmill');
  for (let i = 0; i < 3; i++) buildNextStation(s, 'workshop');
  const benches = stationsIn(s, 'workshop');
  ['leg', 'seat', 'backrest', 'chair'].forEach((r, i) => setRecipe(s, benches[i].id, r));
  return s;
}

const total = (bag: Record<string, number>) => Object.values(bag).reduce((a, b) => a + b, 0);

/** stock0 + produced - consumed - truck - overflow = stock, per item: every unit counted once. */
function expectBalanced(stock0: Record<string, number>, s: GameState, l: ReturnType<typeof simulateOffline>) {
  for (const { id } of RESOURCES) {
    const expected = (stock0[id] ?? 0) + (l.produced[id] ?? 0) - (l.consumed[id] ?? 0) - (l.truck[id] ?? 0) - (l.overflow[id] ?? 0);
    expect(s.stock[id] ?? 0, id).toBeCloseTo(expected, 6);
  }
}

describe('offline progress', () => {
  it('0 workers and no unmanned trickle -> 0 production', () => {
    const rate = BALANCE.stations.unmannedRate;
    BALANCE.stations.unmannedRate = 0;
    try {
      const s = chairChain(0);
      s.stock = { pineLog: 10, board: 10 };
      const ledger = simulateOffline(s, 8 * H);
      expect(total(ledger.produced)).toBe(0);
      expect(total(ledger.consumed)).toBe(0);
      expect(s.stock).toEqual({ pineLog: 10, board: 10 });
    } finally {
      BALANCE.stations.unmannedRate = rate;
    }
  });

  it('0 workers: stations only trickle through the stock on hand (no logs come in)', () => {
    const s = chairChain(0);
    s.stock = { pineLog: 10, board: 10 };
    const stock0 = { ...s.stock };
    const ledger = simulateOffline(s, 8 * H);
    expect(ledger.produced.pineLog ?? 0).toBe(0);
    expect(total(ledger.produced)).toBeGreaterThan(0);
    expectBalanced(stock0, s, ledger);
  });

  // Within 1%: the estimate shares the crew's hours over every station's full demand.
  it.each([1, 2, 3, 4, 6])('a new station never lowers the chain income (%i workers)', (workers) => {
    for (const saws of [1, 2]) for (const benches of [1, 2, 3, 4]) {
      const s = forest(workers, 6);
      for (let i = 0; i < saws; i++) buildNextStation(s, 'sawmill');
      for (let i = 0; i < benches; i++) buildNextStation(s, 'workshop');
      const before = estimatedDailyIncome(s);
      for (const building of ['sawmill', 'workshop']) {
        const next = structuredClone(s);
        buildNextStation(next, building);
        expect(estimatedDailyIncome(next), `${saws} saws, ${benches} benches, +${building}`).toBeGreaterThanOrEqual(before * 0.99);
      }
    }
  });

  it('short absences do nothing', () => {
    expect(applyOfflineProgress(forest(2), BALANCE.offline.minSeconds - 1, NOW)).toBeNull();
  });

  it('shelves fill, then the overflow is sold at the night price', () => {
    const s = forest(3);
    const coins0 = s.coins;
    const r = applyOfflineProgress(s, 8 * H, NOW)!;
    const cap = kindCap(s, 'log');
    expect(s.stock.pineLog).toBe(cap);
    expect(r.storedItems.pineLog).toBe(cap);
    const over = r.overflow.items.pineLog;
    expect(over.units).toBeGreaterThan(0);
    expect(r.overflow.efficiency).toBeCloseTo(BALANCE.offline.efficiency);
    expect(over.coins).toBeCloseTo(over.units * sellPrice(s, 'pineLog') * BALANCE.offline.efficiency, 6);
    expect(r.truck.units).toBe(0); // auto-sell is off
    expect(s.coins - coins0).toBe(r.coins);
  });

  it('auto-sell items go with the truck at the normal price', () => {
    const s = forest(3);
    s.autoSell.pineLog = true;
    const r = applyOfflineProgress(s, 2 * H, NOW)!;
    expect(r.truck.items.pineLog).toBeGreaterThan(0);
    expect(r.truck.coins).toBe(Math.round(r.truck.items.pineLog * sellPrice(s, 'pineLog')));
    // Truck-limited: never more than its bulk load per trip.
    expect(r.truck.units).toBeLessThanOrEqual((2 * H / BALANCE.truck.interval) * BALANCE.truck.rawLoad + 1e-6);
  });

  it('the truck is the limit: what it cannot take fills the shelves, then overflows', () => {
    // Eight maple plots (4 logs a tree) with fast growth: more logs than the truck's bulk load.
    const s = forest(10, 0);
    s.plots[0].tree = 'maple';
    while (s.plots.length < 8) addPlot(s, 'maple', 2);
    Object.assign(s.upgrades, { treeGrowth: 20, chopSpeed: 10, cartSize: 4 });
    s.autoSell.mapleLog = true;
    const rates = offlineRates(s);
    expect(rates.logs.mapleLog).toBeGreaterThan(BALANCE.truck.rawLoad / BALANCE.truck.interval);
    const r = applyOfflineProgress(s, 8 * H, NOW)!;
    expect(r.truck.units).toBeCloseTo((8 * H / BALANCE.truck.interval) * BALANCE.truck.rawLoad, 0);
    expect(s.stock.mapleLog).toBe(kindCap(s, 'log'));
    expect(r.overflow.units).toBeGreaterThan(0);
  });

  it('counts every unit once (stored, sold by the truck or sold overflow)', () => {
    const s = chairChain(6);
    s.autoSell.chair = true;
    s.stock = { pineLog: 5, board: 3, leg: 2 };
    const stock0 = { ...s.stock };
    const ledger = simulateOffline(s, 8 * H);
    expect(ledger.produced.chair).toBeGreaterThan(0);
    expectBalanced(stock0, s, ledger);
  });

  it('report totals add up and match the coins credited', () => {
    const s = chairChain(6);
    s.autoSell.chair = true;
    const coins0 = s.coins;
    const sold0 = s.stats.sold;
    const r = applyOfflineProgress(s, 6 * H, NOW)!;
    expect(r.coins).toBe(r.truck.coins + r.overflow.coins);
    expect(s.coins - coins0).toBe(r.coins);
    expect(s.stats.sold - sold0).toBe(Math.round(r.truck.units + r.overflow.units));
  });

  it('respects the offline cap (and Night Shift hours)', () => {
    const a = forest(2);
    const b = forest(2);
    const ra = applyOfflineProgress(a, 30 * H, NOW)!;
    const rb = applyOfflineProgress(b, BALANCE.offline.maxSeconds, NOW)!;
    expect(ra.seconds).toBe(BALANCE.offline.maxSeconds);
    expect(ra.capped).toBe(true);
    expect(rb.capped).toBe(false);
    expect(ra.coins).toBe(rb.coins);
    expect(a.stock).toEqual(b.stock);

    const c = forest(2);
    c.meta.global.g_offline = 2;
    const rc = applyOfflineProgress(c, 30 * H, NOW)!;
    expect(rc.seconds).toBe(BALANCE.offline.maxSeconds + 2 * H);
    expect(rc.overflow.efficiency).toBeCloseTo(BALANCE.offline.efficiency + 2 * BALANCE.shop.offlineEfficiency.perLevel);
  });

  it('a clock set back counts as no time', async () => {
    const { awaySeconds } = await import('./offline');
    expect(awaySeconds(NOW, NOW - 5000)).toBe(0);
    expect(awaySeconds(NOW, NOW + 90_000)).toBe(90);
  });

  it('Giant crew damage = crew DPS x time', () => {
    const s = forest(2);
    s.roles.giant = 1;
    applyRoles(s);
    const dps = offlineRates(s).giantDps;
    expect(dps).toBeGreaterThan(0);
    const hp0 = s.giant.hp;
    const r = applyOfflineProgress(s, 60, NOW)!;
    expect(r.giantDamage).toBeCloseTo(dps * 60, 6);
    expect(hp0 - s.giant.hp).toBeCloseTo(dps * 60, 6);
  });

  it('Overnight Bonus: 6h+ away, once per local day, share of the estimated day income', () => {
    const s = chairChain(6);
    s.autoSell.chair = true;
    // Not bought: nothing.
    expect(applyOfflineProgress(s, 7 * H, NOW)!.bonus).toBeNull();

    s.meta.global.g_overnight = 5;
    const share = 5 * BALANCE.shop.overnightBonus.perLevel;
    // Too short.
    expect(applyOfflineProgress(s, 5 * H, NOW)!.bonus).toBeNull();
    const daily = estimatedDailyIncome(s);
    expect(daily).toBeGreaterThan(0);
    const r1 = applyOfflineProgress(s, 7 * H, NOW)!;
    expect(r1.bonus).not.toBeNull();
    expect(r1.bonus!.coins).toBe(Math.round(daily * share));
    expect(r1.coins).toBe(r1.sales + r1.bonus!.coins);
    expect(s.meta.overnight?.lastDate).toBe(dateKey(new Date(NOW)));
    // Same day again: no bonus.
    expect(applyOfflineProgress(s, 7 * H, NOW + 8 * H * 1000)!.bonus).toBeNull();
    // Next day: again.
    expect(applyOfflineProgress(s, 7 * H, NOW + 24 * H * 1000)!.bonus).not.toBeNull();
  });

  it('the x2 ad pays the coins once more, once', () => {
    const s = forest(3);
    const r = applyOfflineProgress(s, 4 * H, NOW)!;
    const coins = s.coins;
    expect(doubleOfflineCoins(s, r)).toBe(r.coins);
    expect(doubleOfflineCoins(s, r)).toBe(0);
    expect(s.coins).toBe(coins + r.coins);
  });

  it('keeps the chain balanced: boards go to the legs a chair waits for before extra seats', () => {
    // Two plots: boards are scarce, and the legs bench needs four times what the seat bench does.
    const s = chairChain(6, 2);
    s.autoSell.chair = true;
    const l = simulateOffline(s, 4 * H);
    const chairs = l.produced.chair ?? 0;
    expect(chairs).toBeGreaterThan(0);
    // Legs: 4 a chair; seats and backrests: one a chair, not extras sold at the night price.
    expect(l.produced.leg).toBeGreaterThanOrEqual(chairs * 4 - 1e-6);
    expect(l.produced.seat).toBeLessThanOrEqual(chairs * 1.1 + 2);
    expect(l.produced.backrest).toBeLessThanOrEqual(chairs * 1.1 + 2);
    expect(l.overflow.seat ?? 0).toBeLessThan(2);
  });

  it('the chain makes chairs from logs within the hauling budget', () => {
    const s = chairChain(6);
    const rates = offlineRates(s);
    expect(rates.stations.map((x) => x.depth)).toEqual([...rates.stations.map((x) => x.depth)].sort());
    const ledger = simulateOffline(s, 4 * H);
    expect(ledger.produced.board).toBeGreaterThan(0);
    expect(ledger.produced.chair).toBeGreaterThan(0);
  });
});
