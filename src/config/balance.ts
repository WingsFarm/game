/**
 * Every tuning number in the game lives here. Tweak freely.
 * Times are in seconds, speeds in base-resolution pixels per second.
 *
 * Upgrade cost formula (per resource): ceil(cost[r] * costScale ^ currentLevel)
 */
export const BALANCE = {
  /** Simulation ticks per second (fixed timestep). */
  tickRate: 60,
  /** Max simulation steps per rendered frame, so a long hitch can't freeze the game catching up. */
  maxStepsPerFrame: 10,
  /** Seconds between autosaves. */
  autosaveInterval: 5,

  start: {
    workers: 1,
    resources: { wood: 0, stone: 0 } as Record<string, number>,
  },

  worker: {
    baseSpeed: 60,
    baseCapacity: 1,
    /** Seconds spent dropping resources at the building. */
    depositTime: 0.5,
  },

  /**
   * Per node type. `stageDurations[i]` = seconds to go from stage i to stage i+1
   * (so it has one entry fewer than the node's stage list in nodes.ts).
   */
  nodes: {
    tree: { stageDurations: [6, 4, 4], gatherTime: 2, startCount: 2 },
    quarry: { stageDurations: [10], gatherTime: 3, startCount: 0 },
  } as Record<string, { stageDurations: number[]; gatherTime: number; startCount: number }>,

  upgrades: {
    hireWorker: { cost: { wood: 10 }, costScale: 1.6, maxLevel: 20 },
    workerSpeed: { cost: { wood: 8 }, costScale: 1.5, maxLevel: 20, perLevel: 0.15 },
    carryCapacity: { cost: { wood: 15 }, costScale: 1.7, maxLevel: 10, perLevel: 1 },
    treeGrowth: { cost: { wood: 12 }, costScale: 1.5, maxLevel: 20, perLevel: 0.2 },
    plantTree: { cost: { wood: 20 }, costScale: 1.8, maxLevel: 13 },
    unlockQuarry: { cost: { wood: 50 }, costScale: 1, maxLevel: 1 },
    extraQuarry: { cost: { wood: 40, stone: 20 }, costScale: 1.8, maxLevel: 2 },
    sharperTools: { cost: { stone: 15 }, costScale: 1.6, maxLevel: 10, perLevel: 0.2 },
  },
};
