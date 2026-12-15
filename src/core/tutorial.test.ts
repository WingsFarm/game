import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { GROWN } from '../config/trees';
import { growPerTap } from './actions';
import { createInitialState } from './GameState';
import { updateTrees } from './systems/treeSystem';
import { ackTutorialStep, skipTutorial, startTutorial, TUTORIAL_STEPS, updateTutorial } from './tutorial';
import { GameState } from './types';

const NOW = new Date(2026, 11, 14, 9, 0, 0).getTime();
const MAP = { screen: 'map', sheet: null };

/** Everything but the tutorial's own bookkeeping (the cart's hold, the Stool's auto-sell switch it holds back). */
function economy(s: GameState) {
  const c = structuredClone(s);
  const { tutorial: _t, ...meta } = c.meta;
  const { hold: _h, ...cart } = c.cart;
  const { stool: _st, ...autoSell } = c.autoSell;
  return { ...c, meta, cart, autoSell };
}

describe('tutorial skip', () => {
  it.each(TUTORIAL_STEPS.map((d, i) => [d.id, i] as const))('skipping at %s leaves the economy as it is', (_id, i) => {
    const s = createInitialState(NOW);
    startTutorial(s, NOW);
    s.meta.tutorial.step = i;
    updateTutorial(s, MAP, NOW + 1000);
    expect(s.meta.tutorial.step).toBe(i);
    const before = economy(s);
    skipTutorial(s);
    expect(s.meta.tutorial.done).toBe(true);
    expect(s.cart.hold).toBeFalsy();
    expect(economy(s)).toEqual(before);
    // Furniture auto-sells by default: a skip gives the Stool its switch back (or keeps what the player set).
    if (i <= TUTORIAL_STEPS.findIndex((d) => d.id === 'autosell')) expect(s.autoSell.stool).toBe(true);
  });
});

describe('AUTO SELL step', () => {
  it('starts with the Stool held back; its OK turns it on and moves on', () => {
    const s = createInitialState(NOW);
    expect(s.autoSell.stool).toBe(true);
    startTutorial(s, NOW);
    expect(s.autoSell.stool).toBe(false);
    const i = TUTORIAL_STEPS.findIndex((d) => d.id === 'autosell');
    s.meta.tutorial.step = i;
    updateTutorial(s, MAP, NOW + 1000);
    ackTutorialStep(s, NOW + 2000);
    expect(s.autoSell.stool).toBe(true);
    expect(s.meta.tutorial.step).toBe(i + 1);
  });
});

describe('tutorial regrow speed', () => {
  const sapling = () => {
    const s = createInitialState(NOW);
    const plot = s.plots[0];
    plot.stage = 0;
    plot.growTime = 0;
    return { s, plot };
  };

  it('grows trees and watering taps faster only while the tutorial runs', () => {
    const k = BALANCE.tutorial.growth;
    expect(k).toBeGreaterThanOrEqual(3);
    expect(k).toBeLessThanOrEqual(5);
    const on = sapling();
    updateTrees(on.s, 1);
    const off = sapling();
    off.s.meta.tutorial.done = true;
    updateTrees(off.s, 1);
    expect(on.plot.growTime).toBeCloseTo(off.plot.growTime * k);
    expect(growPerTap(on.s)).toBeCloseTo(growPerTap(off.s) * k);
  });

  it('is back to normal right after a skip', () => {
    const { s, plot } = sapling();
    skipTutorial(s);
    updateTrees(s, 1);
    expect(plot.growTime).toBeCloseTo(1);
    expect(plot.stage).toBeLessThan(GROWN);
  });
});

describe('tutorial flow', () => {
  it('runs start to end in core, every step short, no step repeated', async () => {
    const { stepWorld } = await import('./Simulation');
    const { tapPlot, tapStation } = await import('./actions');
    const { sendCart } = await import('./systems/cartSystem');
    const { buyUpgrade } = await import('./systems/upgradeSystem');
    const { sellNow } = await import('./systems/truckSystem');
    const { cityOpened, deliverOrder } = await import('./city');
    const { ackTutorialStep } = await import('./tutorial');
    const s = createInitialState(NOW);
    startTutorial(s, NOW);
    let now = NOW;
    const view: { screen: string; sheet: string | null } = { screen: 'map', sheet: null };
    const times: Record<string, number> = {};
    const step = () => TUTORIAL_STEPS[s.meta.tutorial.step]?.id;
    /** Play the step: act once, then let the world run (60 fps) until it moves on. */
    const play = (id: string, act: () => void, max = 8) => {
      updateTutorial(s, view, now);
      expect(step()).toBe(id);
      const t0 = now;
      act();
      for (let i = 0; i < max * 60 && step() === id && !s.meta.tutorial.done; i++) {
        stepWorld(s, 1 / 60);
        now += 1000 / 60;
        updateTutorial(s, view, now);
      }
      times[id] = (now - t0) / 1000;
      expect(step(), `${id} took too long`).not.toBe(id);
    };
    play('chop', () => tapPlot(s, s.plots[0].id, () => 1));
    play('cart', () => {
      for (let i = 0; i < 3; i++) tapPlot(s, s.plots[0].id, () => 1);
      for (let i = 0; i < 4 * 60 && s.plots[0].logs > 0; i++) stepWorld(s, 1 / 60);
      expect(s.plots[0].logs).toBe(0);
      expect(sendCart(s)).toBe(true);
    });
    play('build', () => {
      expect(buyUpgrade(s, 'addSaw')).toBe(true);
      if (!s.stations.some((st) => st.building === 'workshop')) expect(buyUpgrade(s, 'addWorkshopStation')).toBe(true);
    });
    play('saw', () => {
      for (let i = 0; i < 6 * 60 && !s.stock.pineLog; i++) stepWorld(s, 1 / 60);
      tapStation(s, s.stations.find((st) => st.building === 'sawmill')!.id);
    });
    play('stool', () => {
      for (let i = 0; i < 4 * 60 && (s.stock.board ?? 0) < 2; i++) stepWorld(s, 1 / 60);
      tapStation(s, s.stations.find((st) => st.building === 'workshop')!.id);
    });
    play('sell', () => {
      for (let i = 0; i < 4 * 60 && (s.stock.stool ?? 0) < 2; i++) stepWorld(s, 1 / 60);
      expect(sellNow(s, ['stool'])).toBeGreaterThan(0);
    });
    expect(s.stock.stool).toBe(1);
    play('autosell', () => ackTutorialStep(s, now));
    play('village', () => {
      stepWorld(s, 1 / 60);
      cityOpened(s);
      expect(deliverOrder(s, s.city.orders[0].id)).toBe(true);
    });
    expect(s.tutorial.step).toBe('done');
    play('hire', () => expect(buyUpgrade(s, 'hireWorker')).toBe(true));
    view.screen = 'forest';
    play('watch', () => {}, 9);
    expect(step()).toBe('final');
    ackTutorialStep(s, now);
    expect(s.meta.tutorial.done).toBe(true);
    for (const [id, t] of Object.entries(times)) expect(t, id).toBeLessThan(id === 'watch' ? 8.1 : 6);
  });
});
