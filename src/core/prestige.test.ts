import { afterEach, describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { GIANTS } from '../config/giantTrees';
import { PRESTIGE_UPGRADES, townFor } from '../config/prestige';
import { onGameEvent } from './events';
import { addPlot, addWorker, createInitialState } from './GameState';
import { getModifier, offlineEfficiency } from './modifiers';
import { buyPrestigeUpgrade, comebackSeconds, currentTown, doPrestige, offerPrestige, prestigeBlocked, prestigeOf, prestigeStars } from './prestige';
import { stepWorld } from './Simulation';
import { giantDamageMult } from './stats';
import { GameState } from './types';

const NOW = new Date(2026, 11, 15, 12).getTime();
const DAY = 86400;

/** A run that felled Giants up to Cherry. */
function ripe(): GameState {
  const s = createInitialState(NOW - 5 * DAY * 1000);
  s.meta.tutorial.done = true;
  s.giant.felled = ['oak', 'birch', 'cherry'];
  s.giant.index = 3;
  s.meta.giantsFelled = 3;
  s.stats.earned = 2e6;
  s.coins = 5e5;
  s.city.level = 3;
  s.upgrades.hireWorker = 2;
  for (let i = 0; i < 3; i++) addWorker(s);
  addPlot(s, 'oak');
  Object.assign(s.meta, { diamonds: 77, scraps: 9 });
  s.meta.gear = { hat_common: 2 };
  s.meta.global = { g_income: 3 };
  s.meta.counters['sold:stool'] = 40;
  return s;
}

describe('prestige', () => {
  let off: (() => void) | null = null;
  afterEach(() => off?.());

  it('opens with the unlock Giant and is offered once per run', () => {
    const s = createInitialState(NOW);
    expect(prestigeBlocked(s)).toBe('giant');
    expect(offerPrestige(s)).toBe(false);
    expect(doPrestige(s, false, NOW)).toBe(0);
    const r = ripe();
    expect(prestigeBlocked(r)).toBeNull();
    expect(offerPrestige(r)).toBe(true);
    expect(offerPrestige(r)).toBe(false);
  });

  it('waits for crews that are away', () => {
    const s = ripe();
    s.expeditions = { runs: [{ id: 1, dest: 'x', crew: [], roles: [], duration: 1, left: 1, coinsPerWorkerHour: 0 }], nextId: 2 };
    expect(prestigeBlocked(s)).toBe('expedition');
    expect(doPrestige(s, true, NOW)).toBe(0);
    expect(s.giant.felled).toHaveLength(3);
  });

  it('pays stars with diminishing returns', () => {
    const s = ripe();
    const a = prestigeStars(s);
    expect(a.total).toBe(a.coins + a.giants + a.village);
    s.stats.earned *= 10;
    const b = prestigeStars(s);
    expect(b.coins).toBeGreaterThan(a.coins);
    expect(b.coins).toBeLessThan(a.coins * 4);
  });

  it('resets the run, keeps meta and the event, in the same object', () => {
    const s = ripe();
    const seen: Record<string, unknown>[] = [];
    off = onGameEvent((name, d) => name === 'prestige_done' && seen.push(d));
    s.events = { run: null, done: ['old'], lastSeen: 5 };
    s.city.bigDay = '2026-12-15';
    const stars = prestigeStars(s).total;
    expect(comebackSeconds(s, NOW, false)).toBeCloseTo(5 * DAY * BALANCE.prestige.comeback.plain, 0);
    expect(doPrestige(s, true, NOW)).toBe(stars * BALANCE.prestige.adMult);
    // Run: fresh.
    expect(s.coins).toBe(BALANCE.prestige.startCoins);
    expect(s.stats.earned).toBe(0);
    expect(s.giant).toMatchObject({ index: 0, felled: [], hp: GIANTS[0].hp });
    expect(s.workers).toHaveLength(0);
    expect(s.plots).toHaveLength(BALANCE.start.plots.length);
    expect(s.city.level).toBe(1);
    expect(s.upgrades.hireWorker).toBe(0);
    expect(s.startedAt).toBe(NOW);
    // Kept.
    expect(s.meta).toMatchObject({ diamonds: 77, scraps: 9, gear: { hat_common: 2 }, global: { g_income: 3 }, giantsFelled: 3 });
    expect(s.meta.counters['sold:stool']).toBe(40);
    expect(s.events?.done).toEqual(['old']);
    expect(s.city.bigDay).toBe('2026-12-15');
    expect(prestigeOf(s)).toMatchObject({ stars: stars * 2, total: stars * 2, moves: 1, welcome: true });
    expect(currentTown(s).id).toBe(townFor(1).id);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ stars: stars * 2, doubled: 1, runSeconds: 5 * DAY, giants: 3 });
    // The new town runs.
    for (let i = 0; i < 400; i++) stepWorld(s, 0.25);
    expect(Number.isFinite(s.coins)).toBe(true);
  });

  it('start bonuses work at once and in every later town', () => {
    const s = ripe();
    doPrestige(s, false, NOW);
    prestigeOf(s).stars = 1000;
    expect(buyPrestigeUpgrade(s, 'p_worker')).toBe(true);
    expect(buyPrestigeUpgrade(s, 'p_plot')).toBe(true);
    expect(s.workers).toHaveLength(1);
    expect(s.plots).toHaveLength(BALANCE.start.plots.length + 1);
    s.giant.felled = ['oak', 'birch', 'cherry'];
    doPrestige(s, false, NOW);
    expect(s.workers).toHaveLength(1);
    expect(s.house.beds).toBe(BALANCE.house.startBeds + 1);
    expect(s.plots).toHaveLength(BALANCE.start.plots.length + 1);
  });

  it('upgrades feed the modifiers; Old Hands only counts for the first Giants', () => {
    const s = ripe();
    s.giant.index = 0;
    prestigeOf(s).stars = 1e9;
    const eff = offlineEfficiency(s);
    for (const u of PRESTIGE_UPGRADES) expect(buyPrestigeUpgrade(s, u.id)).toBe(true);
    expect(getModifier(s, 'orderReward')).toBeCloseTo(BALANCE.prestige.upgrades.orders.perLevel);
    expect(offlineEfficiency(s)).toBeGreaterThan(eff);
    expect(giantDamageMult(s)).toBeCloseTo(1 + BALANCE.prestige.upgrades.giant.perLevel);
    s.giant.index = BALANCE.prestige.earlyGiants;
    expect(giantDamageMult(s)).toBe(1);
    for (const u of PRESTIGE_UPGRADES) while (buyPrestigeUpgrade(s, u.id));
    for (const u of PRESTIGE_UPGRADES) expect(prestigeOf(s).upgrades[u.id]).toBe(u.maxLevel);
  });

  it('an older save without prestige data behaves as the first town', () => {
    const s = createInitialState(NOW);
    expect(s.meta.prestige).toBeUndefined();
    expect(currentTown(s).id).toBe('home');
    expect(getModifier(s, 'workerSpeed')).toBe(0);
  });
});
