import { BALANCE } from './balance';

/** Growth stages shared by all trees. A plot whose tree was felled is a STUMP until replanted. */
export const TREE_STAGES = ['sapling', 'young', 'grown'] as const;
export const GROWN = TREE_STAGES.length - 1;
export const STUMP = -1;

export interface TreeDef {
  id: string;
  name: string;
  /** Plots building it grows in (buildings.ts). */
  building: string;
  /** Resource dropped when felled. */
  log: string;
  /** Seconds sapling->young, young->grown. */
  growTimes: [number, number];
  /** Effort to fell (one tap = BALANCE.click.chop effort). */
  chopEffort: number;
  /** Logs dropped on the ground when felled. */
  logs: number;
  /** Coins to unlock planting it (bought in a plot's pop-up). Omitted = available from the start. */
  unlockCost?: number;
  /** One line for the plot pop-up: what the wood is good for. */
  desc: string;
}

const B = BALANCE.trees;

/**
 * Order here = order in a plot's tree picker. Add a tree type here + its numbers in balance.ts + its log
 * in resources.ts + its look in render/visuals.ts (TREE_ART, TREE_VISUALS). Trees with an unlockCost
 * become 'unlockTree' upgrades (upgrades.ts), bought in the plot pop-up.
 */
export const TREES: Record<string, TreeDef> = {
  pine: { id: 'pine', name: 'Pine', building: 'forest', log: 'pineLog', desc: 'Grows fast. Boards, beams, slats', ...B.pine },
  oak: { id: 'oak', name: 'Oak', building: 'forest', log: 'oakLog', desc: 'Hard wood. Shingles, veneer, sleepers', ...B.oak },
  birch: { id: 'birch', name: 'Birch', building: 'forest', log: 'birchLog', desc: 'Quick, light wood. Dowels, veneer', ...B.birch },
  cherry: { id: 'cherry', name: 'Cherry', building: 'forest', log: 'cherryLog', desc: 'Fine red wood. Cherry planks', ...B.cherry },
  maple: { id: 'maple', name: 'Maple', building: 'forest', log: 'mapleLog', desc: 'Slow, lots of logs. Many boards', ...B.maple },
};
export const TREE_LIST = Object.values(TREES);

/** Trees a plot in this building can grow. */
export const treesFor = (building: string) => TREE_LIST.filter((t) => t.building === building);
