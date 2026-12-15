import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { SaveManager } from '../platform/SaveManager';
import { StorageAdapter } from '../platform/StorageAdapter';
import { bushOf } from './bush';
import { offerOrder, updateCity } from './city';
import { addPlot, addWorker, buildNextStation, createInitialState } from './GameState';
import { updateGiant } from './giant';
import { limitHit, updateLimits } from './limits';
import { applyOfflineProgress } from './offline';
import { UPGRADE_BY_ID } from '../config/upgrades';
import { isVisible } from './systems/upgradeSystem';
import { updateStations, yieldsInputs } from './systems/stationSystem';
import { kindCap } from './storage';
import { GameState } from './types';

const NOW = new Date(2026, 11, 14, 9, 0, 0).getTime();

class MemStorage implements StorageAdapter {
  data = new Map<string, string>();
  async load(k: string) {
    return this.data.get(k) ?? null;
  }
  async save(k: string, v: string) {
    this.data.set(k, v);
  }
  async remove(k: string) {
    this.data.delete(k);
  }
}

/** After the tutorial, with `workers` workers and a few grown pines. */
function played(workers: number): GameState {
  const s = createInitialState(NOW);
  s.meta.tutorial.done = true;
  s.tutorial.step = 'done';
  while (s.plots.length < 3) addPlot(s, 'pine', 2);
  s.house.beds = Math.max(s.house.beds, workers);
  for (let i = 0; i < workers; i++) addWorker(s);
  return s;
}

describe('playtest 2026-12-15 fixes', () => {
  it('M5: the Bonus Bush timers survive a save and load', async () => {
    const s = played(1);
    bushOf(s).next = 777;
    const saves = new SaveManager(new MemStorage());
    await saves.save(s);
    const back = await saves.load();
    expect(back.bush?.next).toBe(777);
  });

  it('M2: order deadlines only run while the game is open', () => {
    const s = played(2);
    buildNextStation(s, 'sawmill');
    buildNextStation(s, 'workshop');
    s.city.level = 2;
    const o = offerOrder(s, () => 0.5);
    expect(o).not.toBeNull();
    const left = o!.left;
    applyOfflineProgress(s, 6 * 3600, NOW + 6 * 3600 * 1000);
    expect(s.city.orders.find((x) => x.id === o!.id)?.left).toBe(left);
    updateCity(s, 10);
    expect(s.city.orders.find((x) => x.id === o!.id)?.left).toBeCloseTo(left - 10);
  });

  it('M3: one worker joins the Giant crew once, from autoCrewWorkers on', () => {
    const few = played(BALANCE.giant.autoCrewWorkers - 1);
    updateGiant(few, 1);
    expect(few.roles.giant ?? 0).toBe(0);
    const s = played(BALANCE.giant.autoCrewWorkers);
    updateGiant(s, 1);
    expect(s.roles.giant).toBe(1);
    expect(s.workers.filter((w) => w.role === 'giant')).toHaveLength(1);
    // The player takes them off again: it doesn't come back.
    s.roles.giant = 0;
    updateGiant(s, 1);
    expect(s.roles.giant).toBe(0);
  });

  it('M1: an unstaffed station trickles in daytime only', () => {
    const s = played(0);
    buildNextStation(s, 'sawmill');
    s.stock.pineLog = 20;
    s.day.phase = 'day';
    for (let i = 0; i < 2000; i++) updateStations(s, 0.25);
    const made = s.stock.board ?? 0;
    expect(made).toBeGreaterThan(0);
    s.day.phase = 'night';
    for (let i = 0; i < 2000; i++) updateStations(s, 0.25);
    expect(s.stock.board ?? 0).toBeLessThanOrEqual(made + 1);
  });

  it('M1: a spare board saw leaves the logs to a beam saw that is short', () => {
    const s = played(0);
    const board = buildNextStation(s, 'sawmill')!;
    const beam = buildNextStation(s, 'sawmill')!;
    beam.recipe = 'beam';
    buildNextStation(s, 'workshop'); // a Stool bench uses the boards
    s.stock.pineLog = 2;
    expect(yieldsInputs(s, board)).toBe(false); // boards are short too
    s.stock.board = 20; // plenty for the benches
    expect(yieldsInputs(s, board)).toBe(true);
  });

  it('m3: Bigger Warehouse shows once storage first fills', () => {
    const s = played(1);
    const def = UPGRADE_BY_ID.warehouseCapacity;
    expect(isVisible(s, def)).toBe(false);
    s.stock.pineLog = kindCap(s, 'log');
    updateLimits(s);
    expect(limitHit(s, 'storage')).toBe(true);
    expect(isVisible(s, def)).toBe(true);
  });
});
