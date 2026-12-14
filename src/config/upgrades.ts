import { BALANCE } from './balance';
import { RECIPES } from './recipes';
import { TREE_LIST } from './trees';

/** What buying one level does. Stat effects are read by core/stats.ts, builders by upgradeSystem. */
export type UpgradeEffect =
  | { type: 'addWorker' }
  | { type: 'addBed' } // +1 bed in the house (a hire needs a free bed)
  | { type: 'giantDamage'; perLevel: number } // +x damage per hit on the Giant Tree (crew and taps)
  | { type: 'giantSpeed'; perLevel: number } // +x crew attack speed
  | { type: 'giantCrit'; perLevel: number } // +x crit chance (crits deal BALANCE.giant.crit.mult)
  | { type: 'giantCrew' } // +1 crew slot
  | { type: 'unlockRoles' }
  | { type: 'addPlot'; tree: string } // plant the next empty plot bed
  | { type: 'unlockTree'; tree: string } // the tree can be picked in plot pop-ups
  | { type: 'addStation'; building: string } // build the next station slot
  | { type: 'addFloor'; building: string } // build every slot of the next floor
  | { type: 'unlockRecipe'; recipe: string } // the recipe can be picked at its stations
  | { type: 'chopSpeed'; perLevel: number } // +x chop power (taps and workers)
  | { type: 'workerSpeed'; perLevel: number } // +x% move speed
  | { type: 'carryCapacity'; perLevel: number } // +x items per trip
  | { type: 'cartSize'; perLevel: number } // +x logs in the Forest cart
  | { type: 'cartSpeed'; perLevel: number } // +x push speed of the Forest cart
  | { type: 'cartLoadTime'; perLevel: number } // -x of the cart's loading wait (no hauler)
  | { type: 'growthSpeed'; perLevel: number } // +x% tree growth speed
  | { type: 'buildingSpeed'; building: string; perLevel: number } // +x% station speed in a building
  | { type: 'storage'; perLevel: number } // warehouse level (capacity, see BALANCE.storage)
  | { type: 'truckLoad'; perLevel: number } // +x products per truck trip
  | { type: 'truckPrice'; perLevel: number } // +x% sell price
  | { type: 'orderSlots'; perLevel: number } // +x active City order slots
  | { type: 'bushDuration'; perLevel: number } // +x seconds of Bonus Bush frenzy
  | { type: 'bushCoins'; perLevel: number } // +x% coins per frenzy tap
  | { type: 'bushFrequency'; perLevel: number }; // bushes come +x% more often

export interface UpgradeDef {
  id: string;
  name: string;
  desc: string;
  /** Bottom sheet that lists it: a building id, 'city', 'workers', 'recipes' (station pop-up) or 'trees' (plot pop-up). */
  sheet: string;
  /** Bought from the button in the building's next empty station slot / plot bed, not listed in the sheet. */
  slotButton?: boolean;
  /** Coins at level 0. */
  cost: number;
  costScale: number;
  /** Explicit price per level (overrides cost x costScale^level), for hand-tuned curves. */
  costs?: readonly number[];
  maxLevel: number;
  /**
   * Also listed in the small upgrade button next to one element of the screen: 'cart' (Forest cart),
   * 'plot' (tree plots). Stations use their own pop-up.
   */
  element?: 'cart' | 'plot';
  /** Hidden until another upgrade reaches a level. */
  requires?: { upgrade: string; level: number };
  effect: UpgradeEffect;
}

const B = BALANCE.upgrades;

/** Order here = order in each sheet. */
export const UPGRADES: UpgradeDef[] = [
  { id: 'hireWorker', name: 'Hire Worker', desc: '+1 worker (needs a free bed)', sheet: 'workers', ...B.hireWorker, effect: { type: 'addWorker' } },
  { id: 'giantAxe', name: 'Heavy Axe', desc: '+25% damage per hit', sheet: 'giant', ...B.giantAxe, effect: { type: 'giantDamage', perLevel: B.giantAxe.perLevel } },
  { id: 'giantSaw', name: 'Crosscut Saw', desc: '+15% crew chopping speed', sheet: 'giant', ...B.giantSaw, effect: { type: 'giantSpeed', perLevel: B.giantSaw.perLevel } },
  { id: 'giantSharpen', name: 'Sharpening', desc: '+4% crit chance (x2 damage)', sheet: 'giant', ...B.giantSharpen, effect: { type: 'giantCrit', perLevel: B.giantSharpen.perLevel } },
  { id: 'giantCrew', name: 'Crew Size', desc: '+1 Giant crew slot', sheet: 'giant', ...B.giantCrew, effect: { type: 'giantCrew' } },
  // House sheet (opened from the House screen).
  { id: 'addBed', name: 'Add a Bed', desc: '+1 bed in the house', sheet: 'house', ...B.addBed, effect: { type: 'addBed' } },
  { id: 'cozyBeds', name: 'Cozy Beds', desc: 'Well rested: walk 5% faster', sheet: 'house', ...B.cozyBeds, effect: { type: 'workerSpeed', perLevel: B.cozyBeds.perLevel } },
  { id: 'workerSpeed', name: 'Movement Speed', desc: 'Workers walk 15% faster', sheet: 'workers', ...B.workerSpeed, effect: { type: 'workerSpeed', perLevel: B.workerSpeed.perLevel } },
  { id: 'carryCapacity', name: 'Carry Capacity', desc: '+1 per trip', sheet: 'workers', ...B.carryCapacity, effect: { type: 'carryCapacity', perLevel: B.carryCapacity.perLevel } },
  { id: 'specialization', name: 'Specialization', desc: 'Assign worker roles', sheet: 'workers', ...B.specialization, effect: { type: 'unlockRoles' } },

  { id: 'orderSlots', name: 'Order Board', desc: '+1 village order slot', sheet: 'city', ...B.orderSlots, effect: { type: 'orderSlots', perLevel: B.orderSlots.perLevel } },

  { id: 'chopSpeed', name: 'Better Axe', desc: 'Chop faster', sheet: 'forest', element: 'plot', ...B.chopSpeed, effect: { type: 'chopSpeed', perLevel: B.chopSpeed.perLevel } },
  { id: 'cartSize', name: 'Bigger Cart', desc: '+1 log per cart trip', sheet: 'forest', element: 'cart', ...B.cartSize, effect: { type: 'cartSize', perLevel: BALANCE.cart.perLevel } },
  { id: 'cartSpeed', name: 'Greased Wheels', desc: 'Cart moves 15% faster', sheet: 'forest', element: 'cart', ...B.cartSpeed, effect: { type: 'cartSpeed', perLevel: B.cartSpeed.perLevel } },
  { id: 'cartLoad', name: 'Quick Loading', desc: 'Logs go in the cart 12% sooner', sheet: 'forest', element: 'cart', ...B.cartLoad, effect: { type: 'cartLoadTime', perLevel: B.cartLoad.perLevel } },
  { id: 'treeGrowth', name: 'Tree Growth', desc: 'Trees grow faster', sheet: 'forest', element: 'plot', ...B.treeGrowth, effect: { type: 'growthSpeed', perLevel: B.treeGrowth.perLevel } },
  // Bonus Bush, basic levels (core/bush.ts); the Shop sells premium levels for diamonds.
  { id: 'bushTime', name: 'Frenzy Time', desc: 'Longer bush frenzy', sheet: 'forest', ...B.bushTime, effect: { type: 'bushDuration', perLevel: B.bushTime.perLevel } },
  { id: 'bushCoins', name: 'Golden Berries', desc: 'More coins per frenzy tap', sheet: 'forest', ...B.bushCoins, effect: { type: 'bushCoins', perLevel: B.bushCoins.perLevel } },
  { id: 'bushBloom', name: 'Bush Bloom', desc: 'Golden bushes come more often', sheet: 'forest', ...B.bushBloom, effect: { type: 'bushFrequency', perLevel: B.bushBloom.perLevel } },
  { id: 'addPlot', name: 'Add Tree Plot', desc: '+1 tree plot', sheet: 'forest', ...B.addPlot, slotButton: true, effect: { type: 'addPlot', tree: 'pine' } },

  { id: 'sawmillSpeed', name: 'Sharper Blades', desc: 'Saws work faster', sheet: 'sawmill', ...B.sawmillSpeed, effect: { type: 'buildingSpeed', building: 'sawmill', perLevel: B.sawmillSpeed.perLevel } },
  { id: 'addSaw', name: 'Add Saw', desc: '+1 saw station', sheet: 'sawmill', ...B.addSaw, slotButton: true, effect: { type: 'addStation', building: 'sawmill' } },

  { id: 'workshopSpeed', name: 'Better Tools', desc: 'Stations work faster', sheet: 'workshop', ...B.workshopSpeed, effect: { type: 'buildingSpeed', building: 'workshop', perLevel: B.workshopSpeed.perLevel } },
  { id: 'addWorkshopStation', name: 'Add Station', desc: '+1 workshop station', sheet: 'workshop', ...B.addWorkshopStation, slotButton: true, effect: { type: 'addStation', building: 'workshop' } },

  { id: 'warehouseCapacity', name: 'Bigger Warehouse', desc: '+50% storage', sheet: 'warehouse', ...B.warehouseCapacity, effect: { type: 'storage', perLevel: B.warehouseCapacity.perLevel } },
  { id: 'truckLoad', name: 'Truck Load', desc: '+1 per trip', sheet: 'warehouse', ...B.truckLoad, effect: { type: 'truckLoad', perLevel: B.truckLoad.perLevel } },
  { id: 'truckPrice', name: 'Better Deals', desc: '+10% sell price', sheet: 'warehouse', ...B.truckPrice, effect: { type: 'truckPrice', perLevel: B.truckPrice.perLevel } },


  // One-time tree unlocks, generated from trees with an unlockCost.
  ...TREE_LIST.filter((t) => t.unlockCost).map(
    (t): UpgradeDef => ({
      id: `tree_${t.id}`,
      name: t.name,
      desc: `Unlock tree: ${t.name}`,
      sheet: t.building,
      cost: t.unlockCost!,
      costScale: 1,
      maxLevel: 1,
      effect: { type: 'unlockTree', tree: t.id },
    }),
  ),

  // One-time recipe unlocks, generated from recipes with an unlockCost.
  ...RECIPES.filter((r) => r.unlockCost).map(
    (r): UpgradeDef => ({
      id: `recipe_${r.id}`,
      name: r.name,
      desc: `Unlock recipe: ${r.name}`,
      sheet: 'recipes',
      cost: r.unlockCost!,
      costScale: 1,
      maxLevel: 1,
      effect: { type: 'unlockRecipe', recipe: r.id },
    }),
  ),
];

export const UPGRADE_BY_ID: Record<string, UpgradeDef> = Object.fromEntries(UPGRADES.map((u) => [u.id, u]));
