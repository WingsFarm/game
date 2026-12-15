import { BALANCE } from '../config/balance';
import { CollectionEntry, CollectionPage, COSMETICS, CosmeticId, PAGE_BY_ID, PageId, PAGES } from '../config/collection';
import { counter } from './counters';
import { emitGameEvent } from './events';
import { grantDiamonds } from './modifiers';
import { CollectionState, GameState } from './types';

/**
 * Collection Book: what the player has ever made or obtained (state.meta.collection, kept across runs).
 * Entries are found by reading the rest of the state once a second (updateCollection), so nothing has to
 * report to the book, and a save from before it is filled in from what it already did. Each entry pays a
 * small reward at once; a complete page has a bigger one to claim, and its permanent bonus counts through
 * getModifier (core/modifiers.ts) from then on.
 */

const B = () => BALANCE.collection;
const key = (page: PageId, id: string) => `${page}:${id}`;

/** Made / obtained, as far as the state shows. */
const OBTAINED: Record<PageId, (s: GameState, id: string) => boolean> = {
  furniture: (s, id) => counter(s, `made:${id}`) > 0 || counter(s, `sold:${id}`) > 0 || (s.stock[id] ?? 0) > 0,
  trees: (s, id) => s.plots.some((p) => p.tree === id),
  outfits: (s, id) => (s.meta.gear[id] ?? 0) > 0,
  finds: (s, id) => (s.meta.expedition?.collection[id] ?? 0) > 0,
  giants: (s, id) => s.giant.felled.includes(id),
};

export const isFound = (s: GameState, page: PageId, id: string) => s.meta.collection?.found[key(page, id)] !== undefined;
/** Found, but not stamped into the book yet (the player hasn't seen the page since). */
export const isNew = (s: GameState, page: PageId, id: string) => s.meta.collection?.found[key(page, id)] === 0;

/** Entries that count toward the page (not the "coming soon" ones). */
export const needed = (page: CollectionPage) => page.entries.filter((e) => !e.soon);
export const foundCount = (s: GameState, page: CollectionPage) => needed(page).filter((e) => isFound(s, page.id, e.id)).length;
export const pageComplete = (s: GameState, page: CollectionPage) => foundCount(s, page) >= needed(page).length;
export const pageClaimed = (s: GameState, page: PageId) => !!s.meta.collection?.claimed.includes(page);
export const pageClaimable = (s: GameState, page: CollectionPage) => !pageClaimed(s, page.id) && pageComplete(s, page);

/** Things waiting on a page: new entries to stamp, and its reward. */
export const pageBadge = (s: GameState, page: CollectionPage) => page.entries.filter((e) => isNew(s, page.id, e.id)).length + (pageClaimable(s, page) ? 1 : 0);
/** Badge of the book icon. */
export const collectionBadge = (s: GameState) => (s.meta.collection ? PAGES.reduce((n, p) => n + pageBadge(s, p), 0) : 0);

/** The book opens once the first-time tutorial is over. */
export const collectionOpen = (s: GameState) => s.meta.tutorial.done;

/** What finding this entry pays. */
export const discoveryReward = (page: PageId, e: CollectionEntry): { diamonds: number; scraps: number } =>
  e.rarity ? { diamonds: 0, scraps: B().outfitScraps[e.rarity] } : { diamonds: B().pages[page].discovery, scraps: 0 };

/** "+1 diamond", "+5 scraps" or '' . */
export function rewardText(r: { diamonds: number; scraps: number }): string {
  const parts = [r.diamonds ? `+${r.diamonds} diamond${r.diamonds > 1 ? 's' : ''}` : '', r.scraps ? `+${r.scraps} scraps` : ''];
  return parts.filter(Boolean).join(', ');
}

/**
 * Put everything obtained since the last call into the book and pay for it. The first call fills in what
 * was done before (reported to the UI as one collection_started).
 */
export function updateCollection(s: GameState) {
  if (!collectionOpen(s)) return;
  const first = !s.meta.collection;
  const c: CollectionState = (s.meta.collection ??= { found: {}, claimed: [] });
  const total = { diamonds: 0, scraps: 0 };
  let n = 0;
  for (const page of PAGES) {
    let added = false;
    for (const e of page.entries) {
      if (e.soon || c.found[key(page.id, e.id)] !== undefined || !OBTAINED[page.id](s, e.id)) continue;
      c.found[key(page.id, e.id)] = 0;
      added = true;
      n++;
      const r = discoveryReward(page.id, e);
      total.diamonds += r.diamonds;
      total.scraps += r.scraps;
      emitGameEvent('collection_discovered', { category: page.id, id: e.id, name: e.name, reward: rewardText(r), backfill: first });
    }
    if (added && pageComplete(s, page) && !c.claimed.includes(page.id)) emitGameEvent('collection_page_completed', { category: page.id, title: page.title, backfill: first });
  }
  if (!n) return;
  grantDiamonds(s, total.diamonds, 'collection');
  s.meta.scraps += total.scraps;
  if (first) emitGameEvent('collection_started', { entries: n, reward: rewardText(total) });
}

/** The player saw the entry stamped in. */
export function markStamped(s: GameState, page: PageId, id: string) {
  const c = s.meta.collection;
  if (c && isFound(s, page, id)) c.found[key(page, id)] = 1;
}

/** Claim a complete page: diamonds, and its bonus or cosmetic (put on at once). */
export function claimPage(s: GameState, id: PageId): boolean {
  const page = PAGE_BY_ID[id];
  const c = s.meta.collection;
  if (!c || !pageClaimable(s, page)) return false;
  c.claimed.push(id);
  grantDiamonds(s, B().pages[id].diamonds, 'collection_page');
  if (page.cosmetic) wearCosmetic(s, page.cosmetic, true);
  emitGameEvent('collection_page_claimed', { category: id, diamonds: B().pages[id].diamonds });
  return true;
}

// --- Cosmetics -------------------------------------------------------------------------------------

export const ownsCosmetic = (s: GameState, id: CosmeticId) => PAGES.some((p) => p.cosmetic === id && pageClaimed(s, p.id));
export const wearsCosmetic = (s: GameState, id: CosmeticId) => ownsCosmetic(s, id) && s.meta.settings[COSMETICS[id].setting] === true;
export function wearCosmetic(s: GameState, id: CosmeticId, on: boolean) {
  if (ownsCosmetic(s, id)) s.meta.settings[COSMETICS[id].setting] = on;
}
