import { BALANCE } from './balance';

export interface ProductDef {
  /** Also the resource id (resources.ts) and the recipe id that makes it (recipes.ts). */
  id: string;
  name: string;
  /** Coins per unit when the truck sells it. */
  price: number;
  /** Locked products are defined for later and can't be selected or stored yet. */
  locked?: boolean;
}

const P = BALANCE.products;

/** Add a product here + its resource in resources.ts + its recipe in recipes.ts + numbers in balance.ts. */
export const PRODUCTS: ProductDef[] = [
  { id: 'chair', name: 'Chair', ...P.chair },
  { id: 'stool', name: 'Stool', ...P.stool, locked: true },
  { id: 'table', name: 'Table', ...P.table, locked: true },
];

export const PRODUCT_BY_ID: Record<string, ProductDef> = Object.fromEntries(PRODUCTS.map((p) => [p.id, p]));

/** Hidden from shelves and recipe pickers until unlocked. */
export const isLockedResource = (id: string) => !!PRODUCT_BY_ID[id]?.locked;
