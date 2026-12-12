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
}

const R = BALANCE.recipes;

/**
 * Order here = order in the station's recipe picker. Some start locked: a locked product output
 * (products.ts) or an 'unlockRecipe' upgrade not bought yet (upgrades.ts). See isRecipeLocked in core.
 */
export const RECIPES: RecipeDef[] = [
  { id: 'board', name: 'Cut Board', station: 'saw', ...R.board },
  { id: 'oakBoard', name: 'Oak Boards', station: 'saw', ...R.oakBoard },
  { id: 'beam', name: 'Beam', station: 'saw', ...R.beam },
  { id: 'leg', name: 'Legs', station: 'part', ...R.leg },
  { id: 'seat', name: 'Seat', station: 'part', ...R.seat },
  { id: 'backrest', name: 'Backrest', station: 'part', ...R.backrest },
  { id: 'chair', name: 'Chair', station: 'assembly', ...R.chair },
  { id: 'stool', name: 'Stool', station: 'assembly', ...R.stool },
  { id: 'table', name: 'Table', station: 'assembly', ...R.table },
];

export const RECIPE_BY_ID: Record<string, RecipeDef> = Object.fromEntries(RECIPES.map((r) => [r.id, r]));

export const recipesFor = (stationType: string) => RECIPES.filter((r) => r.station === stationType);
