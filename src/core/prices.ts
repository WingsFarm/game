import { BALANCE } from '../config/balance';
import { PRODUCT_BY_ID } from '../config/products';
import { RECIPES } from '../config/recipes';
import { RESOURCE_BY_ID } from '../config/resources';
import { modMult } from './modifiers';
import { truckPriceMult } from './stats';
import { GameState } from './types';

/**
 * What the truck pays per unit, before upgrades: furniture its own price (products.ts); anything else
 * BALANCE.truck.bulkRate of its worth, so selling it is never as good as making furniture from it.
 */
export const basePrice = (res: string): number => {
  const worth = WORTH[res] ?? 0;
  return isFurniture(res) ? worth : Math.max(0.1, Math.round(worth * BALANCE.truck.bulkRate * 10) / 10);
};

/**
 * Worth per unit: furniture its price; logs (and Cut Boards) from BALANCE.truck.raw; any other material
 * or part its first recipe's inputs (the basic one: Backrest from a board, not slats) x craftMarkup per
 * unit made.
 */
const WORTH: Record<string, number> = (() => {
  const out: Record<string, number> = { ...BALANCE.truck.raw };
  for (const p of Object.values(PRODUCT_BY_ID)) out[p.id] = p.price;
  // Materials before parts: a part's inputs are materials (and other parts), so a few passes settle it.
  for (let pass = 0; pass < 4; pass++) {
    for (const r of RECIPES) {
      const [res, n] = Object.entries(r.output)[0];
      if (res in out) continue;
      const ins = Object.entries(r.input);
      if (ins.some(([i]) => out[i] === undefined)) continue;
      const value = (ins.reduce((sum, [i, k]) => sum + out[i] * k, 0) * BALANCE.truck.craftMarkup) / n;
      out[res] = Math.max(0.1, Math.round(value * 10) / 10);
    }
  }
  return out;
})();

/** Per unit right now, with the truck price upgrades and income modifiers (golden birds not included). */
export const sellPrice = (state: GameState, res: string) => basePrice(res) * truckPriceMult(state) * modMult(state, 'income');

/** Furniture rides in the truck's main load; everything else in its bulk load (BALANCE.truck.rawLoad). */
export const isFurniture = (res: string) => RESOURCE_BY_ID[res]?.kind === 'product';

/**
 * Auto-sell: the truck sells this whenever it comes (also offline). Default on for furniture, and for
 * Pine Logs and Cut Boards (early income); other goods are kept unless the player switches them on.
 * Non-furniture only goes when no station needs it (truckSystem rawSurplus).
 */
export function autoSellOn(state: GameState, res: string): boolean {
  const set = state.autoSell[res];
  if (set !== undefined) return set;
  return isFurniture(res) || BALANCE.truck.autoByDefault.includes(res);
}

export function setAutoSell(state: GameState, res: string, on: boolean) {
  state.autoSell[res] = on;
}
