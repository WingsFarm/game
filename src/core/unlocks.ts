import { isLockedResource } from '../config/products';
import { RecipeDef, RECIPES } from '../config/recipes';
import { UPGRADES } from '../config/upgrades';
import { GameState } from './types';

/** The upgrade that unlocks a recipe, if it has to be unlocked. */
export const recipeUnlock = (recipeId: string) =>
  UPGRADES.find((u) => u.effect.type === 'unlockRecipe' && u.effect.recipe === recipeId);

/** Locked while it makes a locked product, or while its unlock isn't bought. */
export function isRecipeLocked(state: GameState, r: RecipeDef): boolean {
  if (Object.keys(r.output).some(isLockedResource)) return true;
  const u = recipeUnlock(r.id);
  return !!u && (state.upgrades[u.id] ?? 0) < 1;
}

/** A resource exists in play when nothing makes it (logs) or an unlocked recipe makes it. */
export function isResourceUnlocked(state: GameState, resource: string): boolean {
  if (isLockedResource(resource)) return false;
  const makers = RECIPES.filter((r) => resource in r.output);
  return makers.length === 0 || makers.some((r) => !isRecipeLocked(state, r));
}
