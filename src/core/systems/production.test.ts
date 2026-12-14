import { describe, expect, it } from 'vitest';
import { addWorker, createInitialState, stationsIn } from '../GameState';
import { stepWorld } from '../Simulation';
import { GameState, Phase } from '../types';
import { buyUpgrade } from './upgradeSystem';
import { recipeStationsMissing, isRecipeLocked } from '../unlocks';
import { RECIPE_BY_ID } from '../../config/recipes';
import { stationStatus } from './stationSystem';
import { chooseTask, taskInfo } from './taskSystem';
import { pendingOf } from '../storage';

/** Fresh save past the tutorial: 1 worker, a saw, the Workshop's one starting bench. Nothing sells. */
function freshChain(): GameState {
  const s = createInitialState(0);
  s.meta.tutorial.done = true;
  s.meta.tutorial.skipped = true;
  s.tutorial.step = 'done';
  s.tutorial.goal = 'done';
  s.coins = 1000;
  for (const r of Object.keys(s.autoSell)) s.autoSell[r] = false;
  addWorker(s);
  expect(buyUpgrade(s, 'addSaw')).toBe(true);
  return s;
}

const made = (s: GameState, res: string) => s.meta.counters[`made:${res}`] ?? 0;

describe('production flow: the warehouse is the hub', () => {
  it('the Workshop starts with one bench on Stools; the Chair line needs three benches', () => {
    const s = freshChain();
    const benches = stationsIn(s, 'workshop');
    expect(benches).toHaveLength(1);
    expect(benches[0].recipe).toBe('stool');
    expect(RECIPE_BY_ID.stool.input).toEqual({ board: 2 });
    expect(isRecipeLocked(s, RECIPE_BY_ID.stool)).toBe(false);
    expect(isRecipeLocked(s, RECIPE_BY_ID.chair)).toBe(true);
    expect(recipeStationsMissing(s, RECIPE_BY_ID.leg)).toBe(2);
  });

  it('1 worker + saw + 1 bench: boards reach the Workshop and stools are made, never stuck, for 10 minutes', () => {
    const s = freshChain();
    const dt = 1 / 20;
    let stuck = 0; // seconds in a row the worker idles while a station could run with nobody coming
    let worst = 0;
    let stoolAt = Infinity;
    for (let t = 0; t < 600; t += dt) {
      stepWorld(s, dt);
      const idle = s.workers[0].task === null && s.workers[0].phase === Phase.IDLE; // awake with nothing to do
      const unmanned = s.stations.some((st) => {
        const k = stationStatus(s, st);
        return k.kind === 'noWorker' && !k.coming;
      });
      stuck = idle && unmanned ? stuck + dt : 0;
      worst = Math.max(worst, stuck);
      if (made(s, 'stool') > 0) stoolAt = Math.min(stoolAt, t);
      // Nothing waits between buildings: only logs on the forest floor / in the cart are in transit.
      expect(pendingOf(s, 'board')).toBe(0);
    }
    expect(worst).toBeLessThan(1);
    expect(made(s, 'board')).toBeGreaterThanOrEqual(8);
    expect(made(s, 'stool')).toBeGreaterThanOrEqual(3);
    expect(stoolAt).toBeLessThan(240);
    expect(s.stock.stool ?? 0).toBe(made(s, 'stool'));
  });

  it('a batch takes its inputs from the warehouse and puts its output there at once', () => {
    const s = freshChain();
    s.stock.board = 2;
    const w = s.workers[0];
    const bench = stationsIn(s, 'workshop')[0];
    expect(stationStatus(s, bench).kind).toBe('noWorker');
    for (let i = 0; i < 20 * 60 && (s.stock.stool ?? 0) === 0; i++) stepWorld(s, 1 / 20);
    expect(s.stock.stool).toBe(1);
    expect(s.stock.board ?? 0).toBe(0);
    expect(w).toBeDefined();
  });

  it('statuses: Waiting for an input, Output full, No worker', () => {
    const s = freshChain();
    const bench = stationsIn(s, 'workshop')[0];
    expect(stationStatus(s, bench)).toEqual({ kind: 'waiting', resource: 'board' });
    s.stock.board = 10;
    expect(stationStatus(s, bench)).toEqual({ kind: 'noWorker', coming: false });
    s.stock.stool = 999;
    expect(stationStatus(s, bench)).toMatchObject({ kind: 'full', resource: 'stool' });
  });

  it('a free worker picks the task that unblocks the chain, and says why', () => {
    const s = freshChain();
    const w = s.workers[0];
    // Boards on the shelves, the bench waits for nobody: making stools. The saw waits for logs: the
    // grown tree is worth more (Sawmill needs Pine Log).
    s.stock.board = 4;
    const t = chooseTask(s, w)!;
    expect(t.kind).toBe('chop');
    expect(t.why).toMatch(/Sawmill needs/);
    expect(taskInfo(s, w).doing).toBe('Idle'); // not assigned to w yet
    // A full cart goes first when the saw is starving.
    s.plots[0].claimedBy = null;
    s.cart.load = { pineLog: 2 };
    const t2 = chooseTask(s, { ...w, task: null })!;
    expect(t2.kind).toBe('cart');
    expect(t2.why).toMatch(/Sawmill needs Pine Log|cart full/);
  });
});
