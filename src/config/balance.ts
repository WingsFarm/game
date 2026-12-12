/**
 * Every tuning number lives here. Times in seconds, speeds in map pixels per second,
 * money in coins. Upgrade cost formula: ceil(cost * costScale ^ currentLevel).
 */
type Items = Record<string, number>;
/** unlockCost: coins to unlock it in the station popup; omitted = available from the start. */
const recipe = (input: Items, output: Items, time: number, unlockCost?: number) => ({ input, output, time, unlockCost });

export const BALANCE = {
  /** Simulation ticks per second (fixed timestep). */
  tickRate: 60,
  /** Max simulation steps per rendered frame (a long hitch can't freeze the game catching up). */
  maxStepsPerFrame: 10,
  /** Seconds between autosaves. */
  autosaveInterval: 5,

  offline: {
    /** Longest absence that still earns progress (8 hours). */
    maxSeconds: 8 * 60 * 60,
    /** Absences shorter than this are skipped (no popup). */
    minSeconds: 30,
    /** Coarse step used to fast-forward the simulation while away. */
    step: 1,
  },

  start: {
    coins: 0,
    /** Initial plots in slot order. stage: 0 sapling, 1 young, 2 grown. */
    plots: [
      { tree: 'pine', stage: 2 },
      { tree: 'pine', stage: 2 },
      { tree: 'pine', stage: 0 },
    ],
  },

  /** What one player tap does. */
  click: {
    /** Chop effort per tap on a grown tree (before Better Axe). */
    chop: 1,
    /** Seconds of station work per tap. */
    process: 1,
    /** Max items moved per tap on logs / a dock. */
    haul: 10,
    /** Fraction of a replant per tap on a stump. */
    replant: 0.5,
  },

  worker: {
    speed: 48,
    /** Items per trip before Carry Capacity upgrades. */
    capacity: 2,
    /** Chop effort per second. */
    chopRate: 1,
    /** Seconds to replant a stump. */
    replantTime: 3,
    /** Seconds to pick up a load / drop it at the warehouse. */
    pickupTime: 0.4,
    depositTime: 0.4,
  },

  /** Specialists work this much faster at their role (haulers carry this much more). */
  specialistBonus: 2,

  /**
   * Generalists pick the task with the highest score = backlog * weight.
   * Backlog units: grown trees, stumps, batches a station can run (max 5), items waiting to be hauled.
   */
  taskWeights: { chop: 3, replant: 2, operate: 2.5, assemble: 3, haul: 1 },

  /** growTimes: seconds sapling->young, young->grown. chopEffort: taps (or effort) to fell. */
  trees: {
    pine: { growTimes: [8, 8] as [number, number], chopEffort: 5, logs: 2 },
    oak: { growTimes: [20, 20] as [number, number], chopEffort: 12, logs: 3 },
  },

  /** Warehouse capacity per resource kind at level 0; each Warehouse level adds perLevel x base. */
  storage: { base: { log: 12, material: 20, part: 16, product: 6 } as Record<string, number>, perLevel: 0.5 },

  /** Items a building's dock holds before its stations pause (haulers empty it into the warehouse). */
  dockCapacity: { sawmill: 12, workshop: 16 } as Record<string, number>,

  /** Worker slots per station type (auto stations like the saw need none); per-station upgrade adds speed. */
  stations: {
    slots: { part: 2, assembly: 2 } as Record<string, number>,
    upgrade: { cost: 30, costScale: 1.7, maxLevel: 10, perLevel: 0.25 },
  },

  recipes: {
    // Saw (sawmill), in picker order.
    board: recipe({ pineLog: 1 }, { board: 1 }, 2),
    oakBoard: recipe({ oakLog: 1 }, { board: 3 }, 3, 250),
    beam: recipe({ pineLog: 3 }, { beam: 1 }, 4, 400),
    slat: recipe({ pineLog: 1 }, { slat: 4 }, 3, 700),
    post: recipe({ pineLog: 2 }, { post: 1 }, 3, 1100),
    dowel: recipe({ board: 1 }, { dowel: 6 }, 2.5, 1600),
    shingle: recipe({ oakLog: 1 }, { shingle: 5 }, 4, 2400),
    oakBeam: recipe({ oakLog: 2 }, { beam: 2 }, 4, 3500),
    veneer: recipe({ oakLog: 1 }, { veneer: 6 }, 6, 5000),
    sleeper: recipe({ oakLog: 4 }, { sleeper: 1 }, 8, 8000),
    // Workshop.
    leg: recipe({ board: 1 }, { leg: 2 }, 1.5),
    seat: recipe({ board: 1 }, { seat: 1 }, 2),
    backrest: recipe({ board: 1 }, { backrest: 1 }, 2),
    chair: recipe({ leg: 4, seat: 1, backrest: 1 }, { chair: 1 }, 3),
    stool: recipe({ leg: 3, seat: 1 }, { stool: 1 }, 2.5),
    table: recipe({ leg: 4, beam: 1 }, { table: 1 }, 5),
  },

  /** Coins per unit when the truck sells it. */
  products: { chair: { price: 16 }, stool: { price: 10 }, table: { price: 28 } },

  /** The delivery truck sells up to `load` products from the warehouse every `interval` seconds. */
  truck: { interval: 8, load: 2 },

  /** cost in coins at level 0. */
  upgrades: {
    hireWorker: { cost: 15, costScale: 1.6, maxLevel: 40 },
    specialization: { cost: 150, costScale: 1, maxLevel: 1 },
    workerSpeed: { cost: 30, costScale: 1.55, maxLevel: 20, perLevel: 0.15 },
    carryCapacity: { cost: 50, costScale: 1.75, maxLevel: 10, perLevel: 1 },
    chopSpeed: { cost: 20, costScale: 1.65, maxLevel: 20, perLevel: 0.3 },
    treeGrowth: { cost: 25, costScale: 1.55, maxLevel: 20, perLevel: 0.25 },
    addPlot: { cost: 40, costScale: 1.5, maxLevel: 9 },
    unlockOak: { cost: 400, costScale: 1, maxLevel: 1 },
    addOakPlot: { cost: 200, costScale: 1.6, maxLevel: 4 },
    sawmillSpeed: { cost: 40, costScale: 1.6, maxLevel: 20, perLevel: 0.25 },
    addSaw: { cost: 120, costScale: 2.5, maxLevel: 2 },
    workshopSpeed: { cost: 45, costScale: 1.6, maxLevel: 20, perLevel: 0.25 },
    workshopFloor: { cost: 40, costScale: 4, maxLevel: 3 },
    warehouseCapacity: { cost: 50, costScale: 1.7, maxLevel: 20, perLevel: 1 },
    truckLoad: { cost: 45, costScale: 1.7, maxLevel: 15, perLevel: 1 },
    truckPrice: { cost: 80, costScale: 1.8, maxLevel: 15, perLevel: 0.1 },
  },
};
