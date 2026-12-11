import { BALANCE } from './balance';
import { isLockedResource } from './products';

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

/** Order matters for auto stations (saw): the first recipe whose inputs are in stock runs. */
export const RECIPES: RecipeDef[] = [
  { id: 'pinePlank', name: 'Pine Planks', station: 'saw', ...R.pinePlank },
  { id: 'oakPlank', name: 'Oak Planks', station: 'saw', ...R.oakPlank },
  { id: 'leg', name: 'Legs', station: 'part', ...R.leg },
  { id: 'seat', name: 'Seat', station: 'part', ...R.seat },
  { id: 'backrest', name: 'Backrest', station: 'part', ...R.backrest },
  { id: 'chair', name: 'Chair', station: 'assembly', ...R.chair },
  { id: 'stool', name: 'Stool', station: 'assembly', ...R.stool },
  { id: 'table', name: 'Table', station: 'assembly', ...R.table },
];

export const RECIPE_BY_ID: Record<string, RecipeDef> = Object.fromEntries(RECIPES.map((r) => [r.id, r]));

/** A recipe is locked while any of its outputs is a locked product. */
export const isRecipeLocked = (r: RecipeDef) => Object.keys(r.output).some(isLockedResource);

export const recipesFor = (stationType: string) => RECIPES.filter((r) => r.station === stationType);
