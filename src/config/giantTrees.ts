/**
 * The Giant Tree ladder: the game's main progression. One giant stands at a time; the crew (a worker
 * role) and taps chop it down. When it falls its species becomes plantable in the Forest, its recipes
 * unlock, and some starting stock + diamonds are granted; then the next giant grows in.
 * HP is tuned from targetSeconds (time to fell for a typical non-paying player) and the DPS expected
 * at that point of the game (BALANCE.giant.expectedDps) - both kept here for the balance simulator.
 * Giants with playable: false are shown as locked previews (art or a mystery silhouette, name, hint).
 */
export interface GiantDef {
  id: string;
  name: string;
  /** Tree species it unlocks (trees.ts). */
  tree: string;
  hp: number;
  /** Target time to fell, seconds of normal play (balance target). */
  targetSeconds: number;
  unlocks: {
    /** Recipes that stay locked until this giant falls (recipes.ts). */
    recipes: string[];
    /** Granted on the fall, so the new recipes can be tried at once. */
    stock: Record<string, number>;
    diamonds: number;
  };
  /** Giant kit frame (giant_<id>); locked future trees without art use giant_mystery. */
  art: string;
  /** Shown on the locked preview. */
  hint: string;
  playable: boolean;
}

export const GIANTS: GiantDef[] = [
  {
    id: 'oak', name: 'Giant Oak', tree: 'oak', hp: 2200, targetSeconds: 17 * 60, art: 'giant_oak', playable: true,
    hint: 'Hard wood for sturdy furniture',
    unlocks: { recipes: ['oakBoard', 'shingle', 'oakBeam', 'veneer', 'sleeper', 'oakChair', 'oakTable'], stock: { oakLog: 10, veneer: 6 }, diamonds: 5 },
  },
  {
    id: 'birch', name: 'Giant Birch', tree: 'birch', hp: 60000, targetSeconds: 3 * 3600, art: 'giant_birch', playable: true,
    hint: 'Light wood: dowels, veneer, bookshelves',
    unlocks: { recipes: ['birchDowel', 'birchVeneer', 'bookshelf'], stock: { birchLog: 10, dowel: 12 }, diamonds: 10 },
  },
  {
    id: 'cherry', name: 'Giant Cherry', tree: 'cherry', hp: 550000, targetSeconds: 10 * 3600, art: 'giant_cherry', playable: true,
    hint: 'Fine red wood for luxury furniture',
    unlocks: { recipes: ['cherryPlank', 'cherryDresser'], stock: { cherryLog: 10, cherryPlank: 8 }, diamonds: 15 },
  },
  {
    id: 'maple', name: 'Giant Maple', tree: 'maple', hp: 2600000, targetSeconds: 24 * 3600, art: 'giant_maple', playable: true,
    hint: 'Slow growing, lots of logs',
    unlocks: { recipes: ['mapleBoard', 'mapleBeam'], stock: { mapleLog: 12 }, diamonds: 20 },
  },
  {
    id: 'bolt', name: 'Giant Bolt Tree', tree: 'bolt', hp: 1.5e7, targetSeconds: 36 * 3600, art: 'giant_bolt', playable: false,
    hint: 'Screws and hinges grow on it. Coming soon',
    unlocks: { recipes: [], stock: {}, diamonds: 30 },
  },
  {
    id: 'slime', name: 'Giant Slime Tree', tree: 'slime', hp: 6e7, targetSeconds: 108 * 3600, art: 'giant_slime', playable: false,
    hint: 'Oozes glue and varnish. Coming soon',
    unlocks: { recipes: [], stock: {}, diamonds: 50 },
  },
  {
    id: 'cotton', name: 'Giant Cotton Tree', tree: 'cotton', hp: 2e8, targetSeconds: 200 * 3600, art: 'giant_mystery', playable: false,
    hint: 'Soft and fluffy. Someday',
    unlocks: { recipes: [], stock: {}, diamonds: 75 },
  },
  {
    id: 'crystal', name: 'Giant Crystal Tree', tree: 'crystal', hp: 6e8, targetSeconds: 300 * 3600, art: 'giant_mystery', playable: false,
    hint: 'It rings in the wind. Someday',
    unlocks: { recipes: [], stock: {}, diamonds: 100 },
  },
];

export const GIANT_BY_ID: Record<string, GiantDef> = Object.fromEntries(GIANTS.map((g) => [g.id, g]));

/** The giant whose fall unlocks this tree species / recipe (undefined = not gated by a giant). */
export const giantForTree = (treeId: string) => GIANTS.find((g) => g.tree === treeId);
export const giantForRecipe = (recipeId: string) => GIANTS.find((g) => g.unlocks.recipes.includes(recipeId));
