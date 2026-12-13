import { BALANCE } from './balance';

export interface RecipeDef {
  id: string;
  name: string;
  /** Station type that runs it (stations.ts). */
  station: string;
  /** Taken from warehouse stock when a batch starts. */
  input: Record<string, number>;
  /** Put on the building's dock when the batch ends. */
  output: Record<string, number>;
  /** Seconds per batch at speed 1. */
  time: number;
  /** Coins to unlock it (bought in the station popup). Omitted = available from the start. */
  unlockCost?: number;
}

const R = BALANCE.recipes;

/**
 * Order here = order in the station's recipe picker. Some start locked: a locked product output
 * (products.ts), or an unlockCost not paid yet (each becomes an 'unlockRecipe' upgrade in upgrades.ts).
 * See core/unlocks.ts.
 */
export const RECIPES: RecipeDef[] = [
  { id: 'board', name: 'Cut Board', station: 'saw', ...R.board },
  { id: 'oakBoard', name: 'Oak Boards', station: 'saw', ...R.oakBoard },
  { id: 'beam', name: 'Beam', station: 'saw', ...R.beam },
  { id: 'slat', name: 'Slats', station: 'saw', ...R.slat },
  { id: 'post', name: 'Fence Post', station: 'saw', ...R.post },
  { id: 'dowel', name: 'Dowels', station: 'saw', ...R.dowel },
  { id: 'shingle', name: 'Shingles', station: 'saw', ...R.shingle },
  { id: 'oakBeam', name: 'Oak Beams', station: 'saw', ...R.oakBeam },
  { id: 'veneer', name: 'Veneer', station: 'saw', ...R.veneer },
  { id: 'sleeper', name: 'Sleeper', station: 'saw', ...R.sleeper },
  { id: 'birchDowel', name: 'Birch Dowels', station: 'saw', ...R.birchDowel },
  { id: 'birchVeneer', name: 'Birch Veneer', station: 'saw', ...R.birchVeneer },
  { id: 'cherryPlank', name: 'Cherry Planks', station: 'saw', ...R.cherryPlank },
  { id: 'mapleBoard', name: 'Maple Boards', station: 'saw', ...R.mapleBoard },
  { id: 'mapleBeam', name: 'Maple Beams', station: 'saw', ...R.mapleBeam },
  // Workbench: parts first, then furniture (the pop-up groups them by output kind).
  { id: 'leg', name: 'Legs', station: 'bench', ...R.leg },
  { id: 'seat', name: 'Seat', station: 'bench', ...R.seat },
  { id: 'backrest', name: 'Backrest', station: 'bench', ...R.backrest },
  { id: 'tableTop', name: 'Table Top', station: 'bench', ...R.tableTop },
  { id: 'slatBackrest', name: 'Slat Backrest', station: 'bench', ...R.slatBackrest },
  { id: 'shelf', name: 'Shelf', station: 'bench', ...R.shelf },
  { id: 'spindle', name: 'Spindles', station: 'bench', ...R.spindle },
  { id: 'frame', name: 'Frame', station: 'bench', ...R.frame },
  { id: 'drawer', name: 'Drawer', station: 'bench', ...R.drawer },
  { id: 'panel', name: 'Panel', station: 'bench', ...R.panel },
  { id: 'chair', name: 'Chair', station: 'bench', ...R.chair },
  { id: 'stool', name: 'Stool', station: 'bench', ...R.stool },
  { id: 'table', name: 'Table', station: 'bench', ...R.table },
  { id: 'bench', name: 'Bench', station: 'bench', ...R.bench },
  { id: 'fence', name: 'Fence', station: 'bench', ...R.fence },
  { id: 'rockingChair', name: 'Rocking Chair', station: 'bench', ...R.rockingChair },
  { id: 'roofKit', name: 'Roof Kit', station: 'bench', ...R.roofKit },
  { id: 'bookshelf', name: 'Bookshelf', station: 'bench', ...R.bookshelf },
  { id: 'dresser', name: 'Dresser', station: 'bench', ...R.dresser },
  { id: 'cabinet', name: 'Cabinet', station: 'bench', ...R.cabinet },
  { id: 'picnicTable', name: 'Picnic Table', station: 'bench', ...R.picnicTable },
  { id: 'oakChair', name: 'Oak Chair', station: 'bench', ...R.oakChair },
  { id: 'oakTable', name: 'Oak Table', station: 'bench', ...R.oakTable },
  { id: 'cherryDresser', name: 'Cherry Dresser', station: 'bench', ...R.cherryDresser },
];

export const RECIPE_BY_ID: Record<string, RecipeDef> = Object.fromEntries(RECIPES.map((r) => [r.id, r]));

export const recipesFor = (stationType: string) => RECIPES.filter((r) => r.station === stationType);
