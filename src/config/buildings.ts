import { BALANCE } from './balance';

/**
 * plots: tree plots (trees.ts names the building they grow in).
 * processor: floors of stations running recipes. storage: the warehouse (stock + truck).
 */
export type BuildingKind = 'plots' | 'processor' | 'storage';

export interface BuildingDef {
  id: string;
  name: string;
  kind: BuildingKind;
  /** processor: station type per slot, floor by floor (index 0 = ground floor). */
  floors?: string[][];
  /** processor: slots built at the start (in slot order); upgrades build the rest. */
  startStations?: number;
  /** processor: items its dock holds. */
  dockCapacity?: number;
}

/**
 * Map order is left -> right in config/layout.ts. A new chain building (e.g. an iron smelter)
 * is an entry here + its stations/recipes + an interior in layout.ts.
 */
export const BUILDINGS: Record<string, BuildingDef> = {
  forest: { id: 'forest', name: 'Forest', kind: 'plots' },
  // No saw at the start: building the first one is an early goal (logs go to the truck until then).
  sawmill: { id: 'sawmill', name: 'Sawmill', kind: 'processor', floors: [['saw', 'saw', 'saw']], startStations: 0, dockCapacity: BALANCE.dockCapacity.sawmill },
  workshop: {
    id: 'workshop',
    name: 'Workshop',
    kind: 'processor',
    // Every slot is a general Workbench: the player picks a part or a piece of furniture per bench.
    // The three starting benches fill the ground floor, so it starts as a 1-floor building (Base street).
    floors: [
      ['bench', 'bench', 'bench'],
      ['bench', 'bench', 'bench'],
      ['bench', 'bench', 'bench'],
      ['bench', 'bench', 'bench'],
    ],
    // Three benches: they default to Legs, Seat and Backrest, the parts of the first chair.
    startStations: 3,
    dockCapacity: BALANCE.dockCapacity.workshop,
  },
  warehouse: { id: 'warehouse', name: 'Warehouse', kind: 'storage' },
};

/** Where stored items go: the (single) storage building. */
export const STORAGE_ID = Object.values(BUILDINGS).find((b) => b.kind === 'storage')!.id;

/** Station slots of a processor in slot order, with their floor. */
export const stationSlots = (building: string): { type: string; floor: number }[] =>
  (BUILDINGS[building].floors ?? []).flatMap((types, floor) => types.map((type) => ({ type, floor })));
