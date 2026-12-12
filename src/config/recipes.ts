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
  { id: 'leg', name: 'Legs', station: 'part', ...R.leg },
  { id: 'seat', name: 'Seat', station: 'part', ...R.seat },
  { id: 'backrest', name: 'Backrest', station: 'part', ...R.backrest },
  { id: 'tableTop', name: 'Table Top', station: 'part', ...R.tableTop },
  { id: 'slatBackrest', name: 'Slat Backrest', station: 'part', ...R.slatBackrest },
  { id: 'spindle', name: 'Spindles', station: 'part', ...R.spindle },
  { id: 'shelf', name: 'Shelf', station: 'part', ...R.shelf },
  { id: 'drawer', name: 'Drawer', station: 'part', ...R.drawer },
  { id: 'frame', name: 'Frame', station: 'part', ...R.frame },
  { id: 'panel', name: 'Panel', station: 'part', ...R.panel },
  { id: 'chair', name: 'Chair', station: 'assembly', ...R.chair },
  { id: 'stool', name: 'Stool', station: 'assembly', ...R.stool },
  { id: 'table', name: 'Table', station: 'assembly', ...R.table },
  { id: 'bench', name: 'Bench', station: 'assembly', ...R.bench },
  { id: 'rockingChair', name: 'Rocking Chair', station: 'assembly', ...R.rockingChair },
  { id: 'bookshelf', name: 'Bookshelf', station: 'assembly', ...R.bookshelf },
  { id: 'fence', name: 'Fence', station: 'assembly', ...R.fence },
  { id: 'dresser', name: 'Dresser', station: 'assembly', ...R.dresser },
  { id: 'cabinet', name: 'Cabinet', station: 'assembly', ...R.cabinet },
  { id: 'roofKit', name: 'Roof Kit', station: 'assembly', ...R.roofKit },
];

export const RECIPE_BY_ID: Record<string, RecipeDef> = Object.fromEntries(RECIPES.map((r) => [r.id, r]));

export const recipesFor = (stationType: string) => RECIPES.filter((r) => r.station === stationType);
