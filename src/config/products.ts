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

/**
 * Add a product here + its resource in resources.ts + its recipe in recipes.ts + numbers in balance.ts.
 * Products made by a recipe with an unlockCost stay hidden until it is unlocked (core/unlocks.ts).
 */
export const PRODUCTS: ProductDef[] = [
  { id: 'chair', name: 'Chair', ...P.chair },
  { id: 'stool', name: 'Stool', ...P.stool },
  { id: 'table', name: 'Table', ...P.table },
  { id: 'bench', name: 'Bench', ...P.bench },
  { id: 'fence', name: 'Fence', ...P.fence },
  { id: 'rockingChair', name: 'Rocking Chair', ...P.rockingChair },
  { id: 'roofKit', name: 'Roof Kit', ...P.roofKit },
  { id: 'bookshelf', name: 'Bookshelf', ...P.bookshelf },
  { id: 'dresser', name: 'Dresser', ...P.dresser },
  { id: 'cabinet', name: 'Cabinet', ...P.cabinet },
  { id: 'picnicTable', name: 'Picnic Table', ...P.picnicTable },
  { id: 'oakChair', name: 'Oak Chair', ...P.oakChair },
  { id: 'oakTable', name: 'Oak Table', ...P.oakTable },
  { id: 'cherryDresser', name: 'Cherry Dresser', ...P.cherryDresser },
];

export const PRODUCT_BY_ID: Record<string, ProductDef> = Object.fromEntries(PRODUCTS.map((p) => [p.id, p]));

/** Hidden from shelves and recipe pickers until unlocked. */
export const isLockedResource = (id: string) => !!PRODUCT_BY_ID[id]?.locked;
