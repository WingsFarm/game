import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { GROWN } from '../config/trees';
import { growPerTap } from './actions';
import { createInitialState } from './GameState';
import { updateTrees } from './systems/treeSystem';
import { skipTutorial, startTutorial, TUTORIAL_STEPS, updateTutorial } from './tutorial';
import { GameState } from './types';

const NOW = new Date(2026, 11, 14, 9, 0, 0).getTime();
const MAP = { screen: 'map', sheet: null };

/** Everything but the tutorial's own bookkeeping (and the cart's tutorial hold). */
function economy(s: GameState) {
  const c = structuredClone(s);
  const { tutorial: _t, ...meta } = c.meta;
  const { hold: _h, ...cart } = c.cart;
  return { ...c, meta, cart };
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
