import { BALANCE } from '../config/balance';
import { PRODUCT_BY_ID } from '../config/products';
import { RECIPES } from '../config/recipes';
import { RESOURCE_BY_ID, RESOURCES } from '../config/resources';
import { marketMult } from './market';
import { modMult } from './modifiers';
import { truckPriceMult } from './stats';
import { GameState } from './types';

/**
 * What the truck pays per unit, before upgrades: furniture its own price (products.ts); anything else
 * BALANCE.truck.bulkRate of its worth, so selling it is never as good as making furniture from it.
 */
export const basePrice = (res: string): number => {
  // Furniture is read live from products.ts, so balance overrides (admin panel) apply at once.
  if (isFurniture(res)) return PRODUCT_BY_ID[res]?.price ?? WORTH[res] ?? 0;
  const worth = WORTH[res] ?? 0;
  return Math.max(0.1, Math.round(worth * BALANCE.truck.bulkRate * 10) / 10);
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

/** Per unit on a normal market day, with the truck price upgrades and income modifiers (golden birds not included). */
export const normalPrice = (state: GameState, res: string) => basePrice(res) * truckPriceMult(state) * modMult(state, 'income');

/** Per unit right now: today's market (core/market.ts) on top. */
export const sellPrice = (state: GameState, res: string) => normalPrice(state, res) * marketMult(state, res);

/** Furniture rides in the truck's main load; everything else in its bulk load (BALANCE.truck.rawLoad). */
export const isFurniture = (res: string) => RESOURCE_BY_ID[res]?.kind === 'product';

/**
 * Auto-sell: the truck sells this whenever it comes (also offline). Furniture starts on
 * (defaultAutoSell); everything else is off until the player switches it on (Warehouse Sell page).
 * Non-furniture only goes when no station needs it (truckSystem rawSurplus).
 */
export const autoSellOn = (state: GameState, res: string): boolean => state.autoSell[res] ?? false;

/** New saves: every furniture item on (the tutorial turns the Stool off for its AUTO SELL step). */
export const defaultAutoSell = (): Record<string, boolean> =>
  Object.fromEntries(RESOURCES.filter((r) => r.kind === 'product').map((r) => [r.id, true]));

export function setAutoSell(state: GameState, res: string, on: boolean) {
  state.autoSell[res] = on;
}
