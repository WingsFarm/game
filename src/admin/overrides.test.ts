import { beforeEach, describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { TREES } from '../config/trees';
import { UPGRADE_BY_ID } from '../config/upgrades';
import {
  applyStoredOverrides, defaultOf, exportNested, importOverrides, loadOverrides, numericPaths, OVERRIDES_KEY, resetAllOverrides, setOverride, whenApplies,
} from './overrides';

// A tiny localStorage for node.
const mem = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(),
  key: () => null,
  length: 0,
};

describe('admin balance overrides', () => {
  beforeEach(() => resetAllOverrides());

  it('lists every numeric value, arrays by index', () => {
    const paths = numericPaths();
    expect(paths).toContain('cart.capacity');
    expect(paths).toContain('trees.pine.growTimes.0');
  });

  it('applies live, including tables copied from BALANCE at load', () => {
    const def = defaultOf('trees.pine.growTimes.0')!;
    setOverride('trees.pine.growTimes.0', def + 7);
    setOverride('trees.pine.chopEffort', 99);
    setOverride('upgrades.chopSpeed.perLevel', 0.5);
    expect(BALANCE.trees.pine.growTimes[0]).toBe(def + 7);
    expect(TREES.pine.growTimes[0]).toBe(def + 7);
    expect(TREES.pine.chopEffort).toBe(99);
    expect((UPGRADE_BY_ID.chopSpeed.effect as { perLevel: number }).perLevel).toBe(0.5);
    expect(JSON.parse(mem.get(OVERRIDES_KEY)!)).toEqual({ 'trees.pine.growTimes.0': def + 7, 'trees.pine.chopEffort': 99, 'upgrades.chopSpeed.perLevel': 0.5 });
    resetAllOverrides();
    expect(TREES.pine.chopEffort).toBe(defaultOf('trees.pine.chopEffort'));
    expect(mem.has(OVERRIDES_KEY)).toBe(false);
  });

  it('drops an override set back to its default, ignores unknown paths', () => {
    setOverride('cart.capacity', 9);
    setOverride('cart.capacity', defaultOf('cart.capacity')!);
    expect(loadOverrides()).toEqual({});
    expect(setOverride('cart.nope', 3)).toBe(false);
  });

  it('applies stored overrides at startup', () => {
    mem.set(OVERRIDES_KEY, JSON.stringify({ 'cart.capacity': 7, 'not.a.value': 1 }));
    expect(applyStoredOverrides()).toBe(1);
    expect(BALANCE.cart.capacity).toBe(7);
  });

  it('exports shaped like balance.ts (whole arrays) and imports it back', () => {
    setOverride('cart.capacity', 5);
    setOverride('trees.pine.growTimes.1', 3);
    const nested = exportNested();
    expect(nested).toEqual({ cart: { capacity: 5 }, trees: { pine: { growTimes: [defaultOf('trees.pine.growTimes.0'), 3] } } });
    const json = JSON.stringify(nested);
    resetAllOverrides();
    expect(importOverrides(json).applied).toBe(2); // the unchanged array element is not an override
    expect(loadOverrides()).toEqual({ 'cart.capacity': 5, 'trees.pine.growTimes.1': 3 });
    const flat = importOverrides('{"cart.capacity": 6, "x.y": 1}');
    expect(flat).toEqual({ applied: 1, unknown: ['x.y'] });
    expect(loadOverrides()).toEqual({ 'cart.capacity': 6 });
  });

  it('says when a change takes effect', () => {
    expect(whenApplies('cart.capacity')).toBe('live');
    expect(whenApplies('tickRate')).toBe('reload');
    expect(whenApplies('start.coins')).toBe('newGame');
    expect(whenApplies('truck.raw.pineLog')).toBe('reload');
  });
});
