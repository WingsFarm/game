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
}

const B = BALANCE.trees;

/** Add a tree type here + its numbers in balance.ts + visuals in render/visuals.ts + an upgrade that plants it. */
export const TREES: Record<string, TreeDef> = {
  pine: { id: 'pine', name: 'Pine', building: 'forest', log: 'pineLog', ...B.pine },
  // Locked at start: planted by the Unlock Oak / Add Oak Plot upgrades.
  oak: { id: 'oak', name: 'Oak', building: 'forest', log: 'oakLog', ...B.oak },
};
