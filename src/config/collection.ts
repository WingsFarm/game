import { COLLECTION, DESTINATIONS } from './expeditions';
import { GEAR, Rarity, RARITIES, RARITY_BY_ID } from './gear';
import { GIANTS, giantForTree } from './giantTrees';
import type { ModifierId } from './globalUpgrades';
import { PRODUCTS } from './products';
import { RECIPES } from './recipes';
import { TREE_LIST, TREES } from './trees';

/**
 * The Collection Book (core/collection.ts, scenes/CollectionScene.ts). Pages list their entries straight
 * from the game's own tables, so a new product, tree, item or giant gets its entry by itself.
 * Reward amounts are in BALANCE.collection; what discovers an entry is in core/collection.ts.
 */
export type PageId = 'furniture' | 'trees' | 'outfits' | 'finds' | 'giants';

export interface CollectionEntry {
  id: string;
  name: string;
  /** Where it comes from: shown under the silhouette. */
  hint: string;
  rarity?: Rarity;
  /** Not in the game yet: shown as a silhouette, not needed to complete the page. */
  soon?: boolean;
}

export interface CollectionPage {
  id: PageId;
  title: string;
  /** Bookmark color. */
  color: number;
  entries: CollectionEntry[];
  /** Permanent bonus for the complete page (size: BALANCE.collection.pages[id].bonus). */
  modifier?: ModifierId;
  /** "+3% coin income": the bonus' name after its size. */
  bonusName?: string;
  /** Cosmetic for the complete page (COSMETICS). */
  cosmetic?: CosmeticId;
}

/** Looks only the book gives. settings key = worn or not (meta.settings). */
export const COSMETICS = {
  collectorHat: {
    name: "Collector's Hat",
    setting: 'collectorHat',
    /** The owner's felt hat in royal purple: wood ramp and band ramp ([light, mid, dark]). */
    hat: [0x9a6fc0, 0x6d4596, 0x432763] as [number, number, number],
    band: [0xfcf4dc, 0xefc65a, 0xcd6726] as [number, number, number],
  },
};
export type CosmeticId = keyof typeof COSMETICS;

/** Trees whose logs go into an item, through its whole recipe chain (first recipe of each part). */
function woodsOf(res: string, depth = 0): string[] {
  const tree = TREE_LIST.find((t) => t.log === res);
  if (tree) return [tree.name];
  const r = RECIPES.find((x) => res in x.output);
  if (!r || depth > 6) return [];
  return [...new Set(Object.keys(r.input).flatMap((i) => woodsOf(i, depth + 1)))];
}

/** "Oak", "Pine and Oak", "Pine, Oak and Birch". */
const listText = (a: string[]) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);

/** Every species: the plantable ones, then those only known from their giant so far. */
const species = [
  ...TREE_LIST.map((t) => ({ id: t.id, name: t.name, soon: false })),
  ...GIANTS.filter((g) => !TREES[g.tree]).map((g) => ({ id: g.tree, name: g.name.replace(/^Giant /, ''), soon: true })),
];

export const PAGES: CollectionPage[] = [
  {
    id: 'furniture', title: 'Furniture', color: 0xcd6726, modifier: 'income', bonusName: 'coin income',
    entries: PRODUCTS.map((p) => ({ id: p.id, name: p.name, hint: p.locked ? 'Coming soon' : `Made from ${listText(woodsOf(p.id)) || 'wood'}`, soon: p.locked })),
  },
  {
    id: 'trees', title: 'Trees', color: 0x6aa84f, modifier: 'workerSpeed', bonusName: 'worker walk speed',
    entries: species.map((t) => ({ ...t, hint: t.soon ? 'Coming soon' : giantForTree(t.id) ? `Fell the ${giantForTree(t.id)!.name}` : 'Plant it in the Forest' })),
  },
  {
    id: 'outfits', title: 'Outfits', color: 0xc4413a, cosmetic: 'collectorHat',
    entries: RARITIES.flatMap((r) => GEAR.filter((g) => g.rarity === r.id)).map((g) => ({ id: g.id, name: g.name, rarity: g.rarity, hint: `${RARITY_BY_ID[g.rarity].name}: from Gifts and trips` })),
  },
  {
    id: 'finds', title: 'Expedition Finds', color: 0x3b6a90, modifier: 'storage', bonusName: 'warehouse space',
    entries: COLLECTION.map((c) => {
      const from = DESTINATIONS.find((d) => !d.tutorialOnly && d.loot.some((l) => l.kind === 'collection' && l.items?.includes(c.id)));
      return { id: c.id, name: c.name, hint: from ? `Found at ${from.name}` : 'Found on a trip' };
    }),
  },
  {
    id: 'giants', title: 'Giant Trees', color: 0xefc65a, modifier: 'tapPower', bonusName: 'tap power',
    entries: GIANTS.map((g, i) => ({ id: g.id, name: g.name, soon: !g.playable, hint: !g.playable ? 'Coming soon' : i ? `Stands after the ${GIANTS[i - 1].name}` : 'Stands past the Forest' })),
  },
];
export const PAGE_BY_ID = Object.fromEntries(PAGES.map((p) => [p.id, p])) as Record<PageId, CollectionPage>;
