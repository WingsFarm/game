import { BALANCE } from '../config/balance';
import { BUILDINGS } from '../config/buildings';
import { isLockedResource } from '../config/products';
import { RECIPE_BY_ID, RecipeDef, RECIPES } from '../config/recipes';
import { TREES } from '../config/trees';
import { UPGRADES } from '../config/upgrades';
import { GameState } from './types';
import { giantForRecipe, giantForTree } from '../config/giantTrees';

/** The upgrade that unlocks a tree type, if it has to be unlocked. */
export const treeUnlock = (treeId: string) => UPGRADES.find((u) => u.effect.type === 'unlockTree' && u.effect.tree === treeId);

/** A tree type can't be planted until its unlock is bought. */
export function isTreeLocked(state: GameState, treeId: string): boolean {
  // Giant species: unlocked by felling their Giant Tree (saves that bought the old coin unlock keep it).
  const g = giantForTree(treeId);
  if (g) return !state.giant.felled.includes(g.id) && (state.upgrades[`tree_${treeId}`] ?? 0) < 1;
  const u = treeUnlock(treeId);
  return !!u && (state.upgrades[u.id] ?? 0) < 1;
}

/** The upgrade that unlocks a recipe, if it has to be unlocked. */
export const recipeUnlock = (recipeId: string) =>
  UPGRADES.find((u) => u.effect.type === 'unlockRecipe' && u.effect.recipe === recipeId);

/** Building a station type stands in (the first one with that type on a floor). */
const stationBuilding = (type: string) => Object.values(BUILDINGS).find((b) => b.floors?.some((f) => f.includes(type)))?.id;

/** Stations the recipe's building still needs before it can be picked (0 = enough). */
export function recipeStationsMissing(state: GameState, r: RecipeDef): number {
  const need = BALANCE.recipeStations[r.id] ?? 0;
  const building = stationBuilding(r.station);
  if (!need || !building) return 0;
  return Math.max(0, need - state.stations.filter((s) => s.building === building).length);
}

/** Locked while it makes a locked product, while its building has too few stations, or while its unlock isn't bought. */
export function isRecipeLocked(state: GameState, r: RecipeDef): boolean {
  if (Object.keys(r.output).some(isLockedResource)) return true;
  if (recipeStationsMissing(state, r) > 0) return true;
  const g = giantForRecipe(r.id);
  if (g) return !state.giant.felled.includes(g.id) && (state.upgrades[`recipe_${r.id}`] ?? 0) < 1;
  const u = recipeUnlock(r.id);
  return !!u && (state.upgrades[u.id] ?? 0) < 1;
}

/**
 * A resource exists in play when an unlocked recipe makes it, or (logs) when a plot grows it.
 * Anything else nothing makes is always available.
 */
export function isResourceUnlocked(state: GameState, resource: string): boolean {
  if (isLockedResource(resource)) return false;
  const makers = RECIPES.filter((r) => resource in r.output);
  if (makers.length) return makers.some((r) => !isRecipeLocked(state, r));
  const isLog = Object.values(TREES).some((t) => t.log === resource);
  return !isLog || state.plots.some((p) => TREES[p.tree].log === resource) || (state.stock[resource] ?? 0) > 0;
}

/** Inputs of a recipe nothing unlocked can make yet: unlock those first (e.g. Beam before Table Top). */
export const recipeInputsMissing = (state: GameState, r: RecipeDef) => Object.keys(r.input).filter((res) => !isResourceUnlocked(state, res));

/** City level a recipe unlock also needs (0 = none). */
export const recipeCityLevel = (recipeId: string) => BALANCE.city.recipeLevels[recipeId] ?? 0;

/** The City level is still below what this recipe's unlock needs. */
export const recipeNeedsCity = (state: GameState, recipeId: string) => state.city.level < recipeCityLevel(recipeId);

/** For an unlockRecipe upgrade: may it be bought (every input is already in play, City level reached)? */
export const recipeUnlockReady = (state: GameState, recipeId: string) => {
  const r = RECIPE_BY_ID[recipeId];
  return !r || (recipeInputsMissing(state, r).length === 0 && !recipeNeedsCity(state, recipeId));
};
