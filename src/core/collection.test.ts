import { afterEach, describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { PAGE_BY_ID, PAGES } from '../config/collection';
import { GEAR } from '../config/gear';
import { PRODUCTS } from '../config/products';
import {
  claimPage, collectionBadge, foundCount, isFound, isNew, markStamped, needed, pageClaimable, updateCollection, wearCosmetic, wearsCosmetic,
} from './collection';
import { count } from './counters';
import { onGameEvent } from './events';
import { createInitialState } from './GameState';
import { newRun } from './meta';
import { getModifier } from './modifiers';

function player() {
  const s = createInitialState(0);
  s.meta.tutorial.done = true;
  return s;
}
const events: { name: string; data: Record<string, unknown> }[] = [];
onGameEvent((name, data) => events.push({ name, data }));
afterEach(() => void (events.length = 0));
const named = (n: string) => events.filter((e) => e.name === n);

describe('collection book', () => {
  it('has an entry with a hint for every product, species, outfit, find and giant', () => {
    expect(PAGE_BY_ID.furniture.entries.map((e) => e.id)).toEqual(PRODUCTS.map((p) => p.id));
    expect(PAGE_BY_ID.outfits.entries).toHaveLength(GEAR.length);
    expect(PAGE_BY_ID.trees.entries.map((e) => e.id)).toContain('slime');
    expect(PAGE_BY_ID.furniture.entries.find((e) => e.id === 'oakTable')!.hint).toContain('Oak');
    for (const p of PAGES) {
      expect(new Set(p.entries.map((e) => e.id)).size).toBe(p.entries.length);
      for (const e of p.entries) expect(e.hint.length).toBeGreaterThan(0);
      expect(needed(p).length).toBeGreaterThan(0);
    }
  });

  it('waits for the tutorial, then fills in what was done before', () => {
    const s = player();
    s.meta.tutorial.done = false;
    count(s, 'made:stool', 3);
    updateCollection(s);
    expect(s.meta.collection).toBeUndefined();
    s.meta.tutorial.done = true;
    updateCollection(s);
    expect(isFound(s, 'furniture', 'stool')).toBe(true);
    expect(isFound(s, 'trees', 'pine')).toBe(true);
    expect(named('collection_started')).toHaveLength(1);
    expect(named('collection_discovered').every((e) => e.data.backfill)).toBe(true);
  });

  it('discovers once, pays once, and stays new until stamped', () => {
    const s = player();
    updateCollection(s);
    const { diamonds, scraps } = s.meta;
    events.length = 0;
    count(s, 'made:chair');
    s.meta.gear.hat_rare = 1;
    updateCollection(s);
    updateCollection(s);
    expect(named('collection_discovered').map((e) => [e.data.category, e.data.id])).toEqual([['furniture', 'chair'], ['outfits', 'hat_rare']]);
    expect(s.meta.diamonds).toBe(diamonds + BALANCE.collection.pages.furniture.discovery);
    expect(s.meta.scraps).toBe(scraps + BALANCE.collection.outfitScraps.rare);
    const badge = collectionBadge(s);
    expect(isNew(s, 'furniture', 'chair')).toBe(true);
    markStamped(s, 'furniture', 'chair');
    expect(isNew(s, 'furniture', 'chair')).toBe(false);
    expect(collectionBadge(s)).toBe(badge - 1);
  });

  it('a complete page pays once and its bonus counts as a modifier', () => {
    const s = player();
    expect(claimPage(s, 'furniture')).toBe(false);
    for (const e of needed(PAGE_BY_ID.furniture)) count(s, `made:${e.id}`);
    updateCollection(s);
    expect(named('collection_page_completed').map((e) => e.data.category)).toEqual(['furniture']);
    expect(getModifier(s, 'income')).toBe(0);
    expect(pageClaimable(s, PAGE_BY_ID.furniture)).toBe(true);
    const before = s.meta.diamonds;
    expect(claimPage(s, 'furniture')).toBe(true);
    expect(claimPage(s, 'furniture')).toBe(false);
    expect(s.meta.diamonds).toBe(before + BALANCE.collection.pages.furniture.diamonds);
    expect(getModifier(s, 'income')).toBeCloseTo(BALANCE.collection.pages.furniture.bonus);
  });

  it('"coming soon" entries are not needed to complete a page', () => {
    const s = player();
    s.giant.felled = ['oak', 'birch', 'cherry', 'maple'];
    updateCollection(s);
    expect(pageClaimable(s, PAGE_BY_ID.giants)).toBe(true);
  });

  it('the outfits page gives a hat that can be taken off', () => {
    const s = player();
    wearCosmetic(s, 'collectorHat', true);
    expect(wearsCosmetic(s, 'collectorHat')).toBe(false);
    for (const g of GEAR) s.meta.gear[g.id] = 1;
    updateCollection(s);
    claimPage(s, 'outfits');
    expect(wearsCosmetic(s, 'collectorHat')).toBe(true);
    wearCosmetic(s, 'collectorHat', false);
    expect(wearsCosmetic(s, 'collectorHat')).toBe(false);
  });

  it('survives a new run', () => {
    const s = player();
    s.giant.felled = ['oak'];
    updateCollection(s);
    const run = newRun(s.meta, 0);
    updateCollection(run);
    expect(run.giant.felled).toEqual([]);
    expect(foundCount(run, PAGE_BY_ID.giants)).toBe(1);
  });
});
