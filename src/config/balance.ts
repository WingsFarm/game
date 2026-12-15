/**
 * Every tuning number lives here. Times in seconds, speeds in map pixels per second,
 * money in coins. Upgrade cost formula: ceil(cost * costScale ^ currentLevel).
 */
type Items = Record<string, number>;
/** unlockCost: coins to unlock it in the station popup; omitted = available from the start. */
/**
 * Saw and Workbench batches are slow at first: the times below are x STATION_TIME, and speed upgrades
 * (building speed, station levels) bring them back down.
 */
const STATION_TIME = 4;
const recipe = (input: Items, output: Items, time: number, unlockCost?: number) => ({ input, output, time: time * STATION_TIME, unlockCost });

export const BALANCE = {
  /** Simulation ticks per second (fixed timestep). */
  tickRate: 60,
  /** Max simulation steps per rendered frame (a long hitch can't freeze the game catching up). */
  maxStepsPerFrame: 10,
  /** Seconds between autosaves. */
  autosaveInterval: 5,
  /** Seconds of sales the "~time to afford" estimates average (locked plots). */
  incomeWindow: 300,

  /**
   * Offline progress (core/offline.ts): a throughput model, not a replay. Steady rates per stage come
   * from the state at save time and run in `chunk`-second steps so warehouse caps are respected.
   * Nothing is wasted: what fits goes on the shelves, auto-sell items go with the truck as usual, and
   * the rest is sold at the night price = normal price x efficiency (+ Night Shift levels).
   */
  offline: {
    /** Longest absence that still earns progress (8 hours; Night Shift adds hours). */
    maxSeconds: 8 * 60 * 60,
    /** Absences shorter than this are skipped (no popup). */
    minSeconds: 30,
    /** Seconds per catch-up step (caps and the truck are checked every step). */
    chunk: 60,
    /** Night price = sell price x this (Night Shift adds offlineEfficiency per level). */
    efficiency: 0.6,
    /**
     * Workers waste some time between tasks (choosing, short walks, waiting on each other); the
     * model's worker hours are worth this much of an ideal hour. Tuned against the live simulation
     * (scripts/sim/offlineSim.ts calibration).
     */
    workEfficiency: 0.85,
    /** Seconds a grown tree stands, on average, before a worker comes to chop it (plot cycle). */
    treeWait: 12,
    /** Batches a haul trip carries on average (dock pickups and tray runs go as items come). */
    tripBatches: 1.5,
    /** Share of the warehouse -> Forest walk a generalist makes for each chop or replant. */
    forestWalk: 0.5,
    /**
     * Keeping the chain balanced (core/offline.ts planTargets): a contested input goes first to stations
     * whose output later steps use, up to headroom x what those steps made in the last pass (at least
     * minShare of their full speed), refined over `passes` passes; the rest is shared after that.
     */
    balance: { headroom: 1.25, minShare: 0.1, passes: 8 },
    /**
     * Overnight Bonus (Shop): back after at least minHours away, once per local day, the player gets
     * (level x shop.overnightBonus.perLevel) of the chain's estimated 24 h income at normal prices.
     */
    overnight: { minHours: 6 },
  },

  start: {
    coins: 0,
    /** Initial plots in slot order (the front row). stage: 0 sapling, 1 young, 2 grown. */
    plots: [{ tree: 'pine', stage: 2 }],
  },

  /** First-time tutorial (core/tutorial.ts). */
  tutorial: {
    /**
     * Trees regrow this many times faster (growth and watering taps) while the tutorial runs, so the
     * player chops instead of waiting. Normal speed from the moment it ends or is skipped.
     */
    growth: 4,
    /** Walking and cart pushing (workers and the owner) this many times faster: no trip takes long. */
    walk: 3,
    /** Saws and benches work this many times faster (and run unmanned: core/tutorial.ts updateTutorialWork). */
    work: 8,
    /** Logs roll into the cart this many times faster. */
    cartLoad: 12,
    /** Extra cart room, and the logs the first tree drops: enough planks for two Stools (one sold, one delivered). */
    cartRoom: 2,
    firstLogs: 4,
    /** The first Saw and (if none) the first Workbench cost this: the first cart's delivery bonus pays for them. */
    buildPrice: 5,
    /** Seconds the player watches the first worker in the Forest. */
    watch: 2,
  },

  /** What one player tap does. */
  click: {
    /**
     * Chop effort per tap on a grown tree (before Better Axe). One tap = one swing of the owner's axe =
     * one hit, as fast as the player taps (render: OwnerView), so each hit is worth a few worker seconds.
     */
    chop: 2.5,
    /** Seconds of station work per tap. */
    process: 1,
    /** Max items moved per tap on logs / a dock. */
    haul: 10,
    /** Fraction of a replant per tap on a stump. */
    replant: 0.5,
    /** Seconds of growth skipped per tap on a growing tree. */
    grow: 1,
  },

  /** Day / night cycle. Machines keep running at night; workers go home and sleep. */
  day: {
    /** Seconds of daylight (sunrise to dusk). */
    length: 360,
    /** Night ends once every worker is home, or after this many seconds (stragglers keep walking). */
    nightMax: 40,
    /** Seconds the "new day" bar takes while everyone sleeps. */
    sleepTime: 5,
  },

  /**
   * Weather (looks only for now; core/systems/weatherSystem.ts). One global state for every world screen.
   * It runs in spells of spellHours in-game hours; chain[now][next] = relative odds of the next spell
   * (clear spells tend to last, rain follows clouds). Hail and snow are off (0) until seasons arrive:
   * snow will come back in winter.
   */
  weather: {
    chain: {
      sunny: { sunny: 55, cloudy: 35, rain: 10, hail: 0, snow: 0 },
      cloudy: { sunny: 45, cloudy: 30, rain: 25, hail: 0, snow: 0 },
      rain: { sunny: 30, cloudy: 55, rain: 15, hail: 0, snow: 0 },
      hail: { sunny: 30, cloudy: 45, rain: 25, hail: 0, snow: 0 },
      snow: { sunny: 30, cloudy: 50, rain: 20, hail: 0, snow: 0 },
    },
    /** In-game clock: daylight (BALANCE.day.length) runs from dawn to dusk. */
    hours: { dawn: 6, dusk: 20 },
    /** A spell lasts this many in-game hours (random in the range). */
    spellHours: [3, 6] as [number, number],
    /** Seconds a new spell takes to fade in (sky, clouds, rain, light). */
    fade: 20,
    /** Seconds of full snowfall to cover everything / to melt it (half that in sunshine). */
    snowBuild: 90,
    snowMelt: 240,
    /** Seconds of rain to fill the puddles / to dry them. */
    wetBuild: 40,
    wetDry: 120,
  },

  worker: {
    /** Walk speed on the map strip (px/s). Deliberately slow: trips are part of the show. */
    speed: 30,
    /** Inside building screens the same walk covers this many more px (they're drawn bigger). */
    insideSpeed: 1.5,
    /** Seconds per axe swing; each swing lands chopRate x swing of effort at once. */
    swing: 1,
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
   * A free generalist picks the task with the highest score = backlog x weight x (starved when the task
   * unblocks a station that waits for its output). Backlog: grown trees, stumps, batches a station can
   * run (max 5), logs waiting for the cart. core/systems/taskSystem.ts chooseTask.
   */
  taskWeights: { chop: 3, replant: 2, operate: 2.5, assemble: 3, haul: 1, giant: 1, cart: 2 },
  tasks: {
    /** Score x this when the task feeds a station that is waiting for it (logs for a saw, boards for a bench). */
    starved: 2,
    /** The cart goes (not full) once this many logs lie on the forest floor waiting for room in it. */
    groundLogs: 4,
    /**
     * Chain balance: a station whose output already covers this many batches of every station that
     * uses it scores x surplus (taskSystem): workers go to the next step instead of piling up boards
     * while the benches stand empty (more stations never lower the chain's throughput).
     */
    bufferBatches: 3,
    surplus: 0.1,
  },

  /**
   * growTimes: seconds sapling->young, young->grown. chopEffort: taps (or effort) to fell.
   * unlockCost: coins to unlock planting it (plot pop-up); none = available from the start.
   */
  trees: {
    pine: { growTimes: [15, 15] as [number, number], chopEffort: 10, logs: 2 },
    // Oak, birch, cherry and maple are unlocked by felling their Giant Tree (giantTrees.ts).
    birch: { growTimes: [7, 7] as [number, number], chopEffort: 4, logs: 2 },
    oak: { growTimes: [20, 20] as [number, number], chopEffort: 12, logs: 3 },
    cherry: { growTimes: [24, 24] as [number, number], chopEffort: 14, logs: 3 },
    maple: { growTimes: [28, 28] as [number, number], chopEffort: 16, logs: 4 },
  },

  /** Warehouse capacity per resource kind at level 0; each Warehouse level adds perLevel x base. */
  /** Shared space per category (all logs together, all boards, all parts, all furniture). */
  storage: { base: { log: 40, material: 60, part: 48, product: 16 } as Record<string, number>, perLevel: 0.5 },

  /** Logs on the forest floor roll to the log pile on their own this many seconds after a tree falls (tapping them is quicker). */
  /**
   * Logs on the forest floor go into the cart on their own. autoCollect: seconds after a tree falls,
   * while a worker who hauls is around. With nobody who hauls they go in one at a time, one every
   * loadTime seconds (Quick Loading shortens it); each tap on the logs or the cart takes tapSkip
   * seconds off the wait.
   */
  forest: { autoCollect: 1.5, loadTime: 10, tapSkip: 2 },

  /**
   * The Forest's cart (wheelbarrow): fallen logs roll into it; when it's full (or the player taps
   * "Send now", or logs pile up on the ground: tasks.groundLogs) a worker pushes it to the Sawmill,
   * where the logs go on the warehouse shelves, and back. The cart is the only hauling in the game:
   * every station takes its inputs from the warehouse and puts its output there at once. With nobody who hauls, the owner pushes it (after ownerDelay s). capacity: logs at level 0 (1-3), +perLevel per
   * Bigger Cart level. pushSpeed: walk speed while pushing (x worker speed).
   */
  cart: { capacity: 2, perLevel: 1, pushSpeed: 0.85, unloadTime: 1, ownerDelay: 1.5 },


  /** Worker slots per worker-run station type (auto stations need none); per-station upgrade adds speed. */
  stations: {
    slots: {} as Record<string, number>,
    upgrade: { cost: 30, costScale: 1.7, maxLevel: 10, perLevel: 0.25 },
    /**
     * A worker-run station with nobody at it still works at this share of one worker's speed, in
     * daytime (stationSystem / offline): a new station never sits dead, so buying one never lowers
     * income while the crew is busy elsewhere.
     */
    unmannedRate: 0.15,
  },

  /**
   * Recipes that also need this many stations built in their building before they can be picked:
   * the Chair line (legs, seat, backrest, chair) comes once the Workshop has room for it.
   */
  recipeStations: { leg: 3, seat: 3, backrest: 3, chair: 3 } as Record<string, number>,

  recipes: {
    // Saw (sawmill), in picker order.
    board: recipe({ pineLog: 1 }, { board: 1 }, 2),
    // Oak / birch / cherry / maple recipes unlock when their Giant Tree falls (giantTrees.ts).
    oakBoard: recipe({ oakLog: 1 }, { board: 3 }, 3),
    beam: recipe({ pineLog: 3 }, { beam: 1 }, 4, 400),
    slat: recipe({ pineLog: 1 }, { slat: 4 }, 3, 700),
    post: recipe({ pineLog: 2 }, { post: 1 }, 3, 1100),
    dowel: recipe({ board: 1 }, { dowel: 6 }, 2.5, 1600),
    shingle: recipe({ oakLog: 1 }, { shingle: 5 }, 4),
    oakBeam: recipe({ oakLog: 2 }, { beam: 2 }, 4),
    veneer: recipe({ oakLog: 1 }, { veneer: 6 }, 6),
    sleeper: recipe({ oakLog: 4 }, { sleeper: 1 }, 8),
    birchDowel: recipe({ birchLog: 1 }, { dowel: 8 }, 2.5),
    birchVeneer: recipe({ birchLog: 2 }, { veneer: 6 }, 5),
    cherryPlank: recipe({ cherryLog: 1 }, { cherryPlank: 2 }, 4),
    mapleBoard: recipe({ mapleLog: 1 }, { board: 6 }, 4),
    mapleBeam: recipe({ mapleLog: 2 }, { beam: 3 }, 5),
    // Workbench parts: made from sawmill materials. Each unlock costs a bit more than the saw recipe
    // it needs, and can't be bought before it (core/unlocks.ts recipeInputsMissing).
    leg: recipe({ board: 1 }, { leg: 2 }, 1.5),
    seat: recipe({ board: 1 }, { seat: 1 }, 2),
    backrest: recipe({ board: 1 }, { backrest: 1 }, 2),
    tableTop: recipe({ board: 2, beam: 1 }, { tableTop: 1 }, 4, 600), // after Beam (400)
    slatBackrest: recipe({ slat: 3 }, { backrest: 1 }, 1.5, 900), // after Slats (700)
    shelf: recipe({ board: 2 }, { shelf: 1 }, 3, 1300),
    spindle: recipe({ dowel: 2 }, { spindle: 1 }, 2, 1900), // after Dowels (1600)
    frame: recipe({ beam: 2 }, { frame: 1 }, 4, 2800),
    drawer: recipe({ board: 2, veneer: 1 }, { drawer: 1 }, 4, 5500), // after Veneer (5000)
    panel: recipe({ veneer: 2, board: 1 }, { panel: 1 }, 5, 6500),
    // Workbench furniture: parts + materials, sold by the truck. Each comes after its parts.
    chair: recipe({ leg: 4, seat: 1, backrest: 1 }, { chair: 1 }, 3),
    // The first furniture: straight from planks on one Workbench, no parts.
    stool: recipe({ board: 2 }, { stool: 1 }, 2.5),
    table: recipe({ leg: 4, tableTop: 1 }, { table: 1 }, 5, 900),
    bench: recipe({ leg: 4, slat: 4 }, { bench: 1 }, 4, 1000),
    fence: recipe({ post: 4, slat: 6 }, { fence: 1 }, 5, 1500), // after Fence Post (1100)
    rockingChair: recipe({ leg: 4, seat: 1, backrest: 1, spindle: 4 }, { rockingChair: 1 }, 6, 2600),
    roofKit: recipe({ beam: 2, shingle: 20 }, { roofKit: 1 }, 8, 3000), // after Shingles (2400)
    bookshelf: recipe({ frame: 1, shelf: 3 }, { bookshelf: 1 }, 6), // Giant Birch
    oakChair: recipe({ leg: 4, seat: 1, backrest: 1, veneer: 1 }, { oakChair: 1 }, 5), // Giant Oak
    oakTable: recipe({ leg: 4, tableTop: 1, veneer: 2 }, { oakTable: 1 }, 7), // Giant Oak
    cherryDresser: recipe({ frame: 1, drawer: 3, cherryPlank: 4 }, { cherryDresser: 1 }, 10), // Giant Cherry
    dresser: recipe({ frame: 1, drawer: 3 }, { dresser: 1 }, 8, 7500),
    cabinet: recipe({ frame: 1, panel: 2, shelf: 1 }, { cabinet: 1 }, 8, 9000),
    picnicTable: recipe({ sleeper: 2, tableTop: 1 }, { picnicTable: 1 }, 6, 10000), // after Sleeper (8000)
  },

  /**
   * Coins per unit when the truck sells it. Value tiers: each step up the ladder pays much more per
   * minute of work than the one before (stool ~15c, chair ~30c, table/bench ~50c, oak ~100c, Village
   * level 3-4 goods ~150-250c, level 5 ~400c, cherry ~900c per worker-minute of the whole chain), so
   * new furniture, not only more workers, is what grows income.
   */
  products: {
    chair: { price: 60 },
    stool: { price: 10 },
    table: { price: 130 },
    bench: { price: 70 },
    fence: { price: 260 },
    rockingChair: { price: 300 },
    roofKit: { price: 450 },
    bookshelf: { price: 220 },
    dresser: { price: 800 },
    cabinet: { price: 750 },
    picnicTable: { price: 1000 },
    oakChair: { price: 100 },
    oakTable: { price: 150 },
    cherryDresser: { price: 500 },
  },

  /** The delivery truck sells up to `load` products from the warehouse every `interval` seconds. */
  truck: {
    interval: 8,
    load: 2,
    /**
     * Besides furniture the truck buys any other good the player has on auto-sell, up to rawLoad per
     * trip, and only what no running station needs (truckSystem rawSurplus). Prices per unit: logs (and
     * Cut Boards, early income) here; other materials and parts from their recipe (core/prices.ts).
     */
    // Worth; the truck pays bulkRate of it (pine log 1c, board 3c: the early income).
    raw: { pineLog: 1.4, birchLog: 2.7, oakLog: 4, cherryLog: 6.7, mapleLog: 8, board: 4 } as Record<string, number>,
    rawLoad: 6,
    /** A made material/part is worth its inputs' worth x this, per unit made. */
    craftMarkup: 1.1,
    /**
     * The truck pays this share of a non-furniture good's worth: selling logs, boards or parts is
     * always a bit worse than making furniture from them (a chair's parts ~10c vs 16c for the chair).
     */
    bulkRate: 0.75,
  },

  /**
   * Diamonds (premium currency, kept scarce). Sources: missions (below), daily login, ads 3 x 2/day,
   * a bird now and then, special orders.
   */
  diamonds: {
    /** Daily login ladder (day 1..7 of the streak; a missed day restarts at day 1). */
    daily: [1, 1, 2, 2, 3, 3, 5],
    ad: { amount: 2, perDay: 3 },
    /** City "special" orders: chance an offered order also pays diamonds, and how many. */
    order: { chance: 0.12, amount: [1, 3] as [number, number] },
    /** Time warp: hours of current (daytime) production per size, and its diamond price. */
    /** Seconds per simulation step while a warp runs (it replays the live simulation). */
    warpStep: 1,
    warps: [
      { hours: 1, cost: 10 },
      { hours: 4, cost: 30 },
      { hours: 8, cost: 50 },
    ],
    /** Mock store packs (no real payments yet). */
    packs: [
      { id: 'pack_small', diamonds: 60, price: '$0.99' },
      { id: 'pack_medium', diamonds: 330, price: '$4.99' },
      { id: 'pack_large', diamonds: 720, price: '$9.99' },
    ],
  },

  /**
   * Missions (config/missions.ts) pay diamonds. Pacing target: a non-paying active player earns ~30-35
   * diamonds a day, about one meaningful Shop upgrade (25-60) every 1-2 days:
   *   daily tasks 3 x 3 + chest 6 = 15, weekly 5 x 10 / 7 = ~7, login ~2.4, ads 3 x 2 = 6,
   *   birds (~20 an hour, 4% x 1.5) ~2 over a few hours, special orders ~2. Milestones add a
   *   one-time head start early on (~60 over the first days), then thin out.
   * Daily / weekly targets scale with the player's stage (core/missions.ts playerStage):
   * target = round(base x (1 + stageScale x stage)).
   */
  missions: {
    daily: { count: 3, reward: 3, chest: { diamonds: 6, gifts: 1 } },
    weekly: { count: 5, reward: 10 },
    /** Milestone reward per size. */
    milestone: { small: 2, medium: 4, large: 8, huge: 15 },
    stageScale: 0.5,
  },

  /**
   * Diamond Shop upgrades (config/globalUpgrades.ts): perLevel effect, first cost, cost x costScale per
   * level, maxLevel. First levels of the power upgrades cost 25-35 (a day or two of missions).
   */
  shop: {
    tapPower: { perLevel: 0.15, cost: 25, costScale: 1.45, maxLevel: 15 },
    critChance: { perLevel: 0.03, cost: 30, costScale: 1.5, maxLevel: 10 },
    critDamage: { perLevel: 0.25, cost: 30, costScale: 1.5, maxLevel: 10 },
    workerSpeed: { perLevel: 0.06, cost: 25, costScale: 1.5, maxLevel: 10 },
    birdFrequency: { perLevel: 0.1, cost: 20, costScale: 1.6, maxLevel: 5 },
    birdValue: { perLevel: 0.2, cost: 20, costScale: 1.5, maxLevel: 10 },
    rareBird: { perLevel: 0.15, cost: 35, costScale: 1.6, maxLevel: 5 },
    income: { perLevel: 0.05, cost: 15, costScale: 1.45, maxLevel: 20 },
    offlineHours: { perLevel: 1, cost: 25, costScale: 1.5, maxLevel: 8 },
    /** Night Shift also raises the offline night price by this much per level (0.6 -> 0.84 at level 8). */
    offlineEfficiency: { perLevel: 0.03 },
    /** Overnight Bonus: share of the estimated 24 h income per level (5 levels: 15% max). */
    overnightBonus: { perLevel: 0.03, cost: 40, costScale: 1.6, maxLevel: 5 },
    storage: { perLevel: 0.1, cost: 20, costScale: 1.5, maxLevel: 10 },
    orderSlots: { perLevel: 1, cost: 40, costScale: 2, maxLevel: 3 },
    startWorkers: { perLevel: 1, cost: 50, costScale: 2, maxLevel: 3 },
    // Bonus Bush premium levels (the coin levels are Forest upgrades): coins per tap, frequency, frenzy
    // seconds, diamond chance per tap (+0.1 points a level, the total capped at BALANCE.bush.diamonds.maxChance).
    bushYield: { perLevel: 0.1, cost: 30, costScale: 1.5, maxLevel: 10 },
    bushGrowth: { perLevel: 0.1, cost: 30, costScale: 1.5, maxLevel: 10 },
    bushTime: { perLevel: 1, cost: 30, costScale: 1.6, maxLevel: 2 },
    bushLuck: { perLevel: 0.001, cost: 40, costScale: 1.8, maxLevel: 5 },
  },

  /**
   * House. Beds cap the crew: hiring needs a free bed (addBed upgrade, up to maxBeds).
   */
  house: { startBeds: 2, maxBeds: 12 },

  /**
   * Giant Trees (giantTrees.ts). Crew DPS per worker = workerDps x (1 + axe) x (1 + saw) x crit average
   * x the worker's axe gear; taps deal tapDamage x (1 + axe) and can crit. Crew slots = baseCrew + Crew
   * Size levels. Boost: x mult crew damage (bird drop: birdSeconds, rewarded ad: adSeconds).
   * expectedDps: crew DPS a typical player has while felling each giant (HP = DPS x target time).
   */
  giant: {
    workerDps: 1,
    tapDamage: 1,
    baseCrew: 1,
    /** Workers needed before the first one joins the Giant crew on their own (giant.ts autoCrew). */
    autoCrewWorkers: 3,
    crit: { mult: 2 },
    boost: { mult: 2, birdSeconds: 600, adSeconds: 3600, birdChance: 0.12 },
    expectedDps: { oak: 2.2, birch: 6, cherry: 15, maple: 30, bolt: 115, slime: 155 } as Record<string, number>,
    /**
     * Hit points per giant (config/giantTrees.ts). Each one gates the next tier of furniture, so these
     * pace the income ladder: crew damage keeps running offline, so think in days, not play time.
     */
    hp: { oak: 25000, birch: 640000, cherry: 4000000, maple: 10000000, bolt: 60000000, slime: 250000000, cotton: 1000000000, crystal: 4000000000 } as Record<string, number>,
  },
  /**
   * Worker clothing (config/gear.ts). One copy per item: a duplicate from a gift turns into
   * dupScraps[rarity] scraps. Upgrading an item from level L to L + 1 costs upgradeScraps[rarity] x L
   * scraps, up to maxLevel; each level adds levelBonus of the item's base value.
   */
  gear: {
    maxLevel: 5,
    levelBonus: 0.25,
    dupScraps: { common: 5, rare: 12, epic: 30, legendary: 75 },
    upgradeScraps: { common: 4, rare: 10, epic: 25, legendary: 60 },
  },

  /**
   * Gifts: one kind of box. price diamonds each, or pack.count for pack.price. Every levelEvery gifts
   * opened (5..10, clamped) the Gift Level rises (up to odds.length) and its odds row applies
   * (relative weights, common / rare / epic / legendary). Pity: every pity.rare-th gift is at least
   * rare, every pity.epic-th at least epic (the counters reset when that rarity drops anyway).
   */
  gifts: {
    price: 15,
    pack: { count: 5, price: 60 },
    levelEvery: 7,
    odds: [
      [78, 18, 3.5, 0.5],
      [74, 21, 4.3, 0.7],
      [70, 24, 5, 1],
      [66, 26.5, 6, 1.5],
      [62, 29, 7, 2],
      [58, 31, 8.5, 2.5],
      [54, 33, 10, 3],
      [50, 35, 11.5, 3.5],
      [46, 37, 13, 4],
      [42, 38, 15, 5],
    ] as [number, number, number, number][],
    pity: { rare: 10, epic: 40 },
  },

  /**
   * A bird crosses the screen every minInterval..maxInterval seconds (flyTime to cross). Tap it: it drops
   * coins worth rewardSeconds of the average sales income over averageWindow seconds, at least minCoins.
   * diamondChance: odds a pouch holds diamonds (diamonds: min..max) instead of its usual reward.
   */
  /**
   * Bonus Bush (core/bush.ts): a golden bush on Base or Forest every `interval` seconds (the first one
   * sooner), staying `stay` seconds. Tapping it opens the full-screen frenzy (BushFrenzyScene) for frenzySeconds: each counted tap pays
   * tapShare of the coins earned per minute (at least minTapCoins). At most maxTapsPerSecond taps count
   * (anti-autoclicker). Diamonds: `chance` per counted tap (Shop raises it up to maxChance), at most
   * maxPerFrenzy a frenzy. Taps closer than comboGap seconds build the combo.
   */
  bush: {
    interval: [600, 1200] as [number, number],
    firstInterval: [180, 300] as [number, number],
    stay: 60,
    spots: ['map', 'forest'],
    /** Frenzy length: frenzySeconds, plus upgrades, kept within frenzyRange. */
    frenzySeconds: 10,
    frenzyRange: [10, 15] as [number, number],
    tapShare: 0.02,
    minTapCoins: 2,
    maxTapsPerSecond: 10,
    comboGap: 0.6,
    diamonds: { chance: 0.005, maxChance: 0.01, maxPerFrenzy: 2 },
  },

  birds: {
    minInterval: 120,
    maxInterval: 240,
    flyTime: 9,
    rewardSeconds: 60,
    minCoins: 15,
    averageWindow: 300,
    diamondChance: 0.04,
    diamonds: [1, 2] as [number, number],
    /**
     * Golden bird: `chance` of any bird; flies `speed`x faster. Drops either a big pouch (coinSeconds of
     * income, at least minCoins) or, with boostChance, a sales boost: income x mult for boost.seconds.
     */
    golden: { chance: 0.13, speed: 1.4, coinSeconds: 300, minCoins: 75, boostChance: 0.5, boost: { mult: 5, seconds: 30 } },
  },

  /**
   * City orders. An order pays the truck value of its items x a multiplier, plus reputation XP;
   * XP raises the City level, which unlocks bigger orders, some recipes and the Map tab.
   */
  city: {
    /** Active order slots at the start (more with the orderSlots upgrade). */
    startSlots: 2,
    /** Seconds until the next order while a slot is free; the first regular order comes after firstArrival. */
    arrival: [45, 120] as [number, number],
    firstArrival: 15,
    /** Reward = truck value x a multiplier in this range (templates may narrow it). */
    rewardMult: [1.5, 3] as [number, number],
    /** Seconds to deliver (templates may override). */
    deadline: [300, 900] as [number, number],
    /**
     * Orders are sized so making them takes this share of the deadline at the player's estimated
     * production rate (core/city.ts productionRate): doable with time to spare.
     */
    load: [0.5, 0.8] as [number, number],
    /**
     * Stretch orders: now and then (chance per new order, after `after` seconds of play) one asks for a
     * bit more than the player makes in time (load), for a bigger reward and reputation (x reward).
     */
    stretch: { chance: 0.1, after: 3600, load: [1.15, 1.35] as [number, number], reward: 1.6 },
    /** Share of a station type's time one order may count on (stations make other things too). */
    stationShare: 0.5,
    /** Share of a part's or material's rate an order may count on while another station uses it up. */
    contestedShare: 0.5,
    /** Seconds per log in the production estimate (growing, chopping, hauling). */
    logSeconds: 4,
    /**
     * Reputation XP per minute of production an order asks for (deadline x load), at least minXp: an
     * order is worth the same reputation whatever it is made of (coins climb with better furniture).
     */
    xpPerMinute: 5,
    minXp: 5,
    /**
     * XP from level L to L+1: base x growth^(L-1). Reputation only comes from orders delivered while
     * playing (~150 XP an hour of play), so level 2 comes around the end of the first day and each
     * level after takes `growth` times longer than the one before.
     */
    levelXp: { base: 350, growth: 1.75 },
    /** Village level that unlocks the Map tab (Expeditions), unless the first Giant Tree falls first (expeditions.unlockGiant). */
    mapUnlockLevel: 2,
    /** Recipe unlocks that also need a City level (recipe id -> level). */
    recipeLevels: { table: 2, bench: 2, fence: 3, rockingChair: 3, roofKit: 4, bookshelf: 4, dresser: 5, cabinet: 5, picnicTable: 6 } as Record<string, number>,
    /** Guaranteed first order once the first chair is made (tutorial). No deadline. */
    tutorialOrder: { res: 'stool', qty: 1, reward: 30, xp: 25 },
    /** Starter order offered instead when the Village is opened before the first chair. No deadline. */
    starterOrder: { res: 'pineLog', qty: 3, reward: 12, xp: 25 },
    /** Seconds between ad-paid order refreshes. */
    refreshCooldown: 300,
  },

  /** cost in coins at level 0. */
  upgrades: {
    /** +1 City order slot per level. */
    orderSlots: { cost: 300, costScale: 2.5, maxLevel: 3, perLevel: 1 },
    /**
     * Workers are the big milestones, priced by hand (time to afford in scripts/sim/progressSim.ts):
     * #1 in the tutorial, #2 early on day 1, #3 on day 1, #4 around day 2-3, #5 around day 5-7; past
     * the list each one costs costScale x the last.
     */
    // Playtest 2026-12-15: workers #4-5 within the first week; from #6 on, millions (x8 per hire).
    hireWorker: { cost: 15, costScale: 8, maxLevel: 40, costs: [15, 150, 2500, 25000, 150000, 1200000] },
    /** Beds (2 at the start): one more before each hire from #3 on, about a third of that worker's price. */
    addBed: { cost: 800, costScale: 8, maxLevel: 10, costs: [800, 8000, 60000] },
    /** House: rested crew walk a little faster (+5% per level). */
    cozyBeds: { cost: 60, costScale: 1.8, maxLevel: 8, perLevel: 0.05 },
    // Giant Tree branch.
    giantAxe: { cost: 25, costScale: 1.55, maxLevel: 40, perLevel: 0.25 },
    giantSaw: { cost: 60, costScale: 1.65, maxLevel: 25, perLevel: 0.15 },
    giantSharpen: { cost: 120, costScale: 1.8, maxLevel: 12, perLevel: 0.04 },
    giantCrew: { cost: 80, costScale: 2.3, maxLevel: 7 },
    specialization: { cost: 150, costScale: 1, maxLevel: 1 },
    /** Coin levels cover the early game; the Shop's Movement Speed (diamonds) goes further. */
    workerSpeed: { cost: 30, costScale: 1.55, maxLevel: 6, perLevel: 0.15 },
    cartSize: { cost: 60, costScale: 3, maxLevel: 4 },
    /** Cart push speed (+perLevel x) and its loading wait without a hauler (-perLevel x per level). */
    cartSpeed: { cost: 80, costScale: 2.2, maxLevel: 5, perLevel: 0.15 },
    cartLoad: { cost: 40, costScale: 2, maxLevel: 5, perLevel: 0.12 },
    chopSpeed: { cost: 20, costScale: 1.65, maxLevel: 20, perLevel: 0.3 },
    treeGrowth: { cost: 25, costScale: 1.55, maxLevel: 20, perLevel: 0.25 },
    /**
     * One plot per level, bought from the next empty bed (8 beds, 1 planted at the start). Hand-tuned
     * steep curve, by time to afford at the income expected then: plot 2 in ~1-2 min (tutorial), plot 3
     * ~5-10 min, plot 4 ~30-60 min, the back row several hours and then a day or more each.
     */
    addPlot: { cost: 8, costScale: 1, maxLevel: 7, costs: [8, 25, 200, 3000, 40000, 400000, 1200000] },
    sawmillSpeed: { cost: 40, costScale: 1.6, maxLevel: 20, perLevel: 0.25 },
    /** The Sawmill starts empty: the first saw is cheap (an early goal); more saws are milestones. */
    addSaw: { cost: 10, costScale: 30, maxLevel: 3, costs: [10, 4000, 120000] },
    workshopSpeed: { cost: 45, costScale: 1.6, maxLevel: 20, perLevel: 0.25 },
    /**
     * One Workbench per level, bought from the next empty slot. The Workshop starts with one (Stools);
     * the 3rd opens the Chair line (recipeStations). Each later bench is a milestone; past the list
     * each costs costScale x the last.
     */
    addWorkshopStation: { cost: 500, costScale: 6, maxLevel: 8, costs: [500, 2000, 40000, 300000, 2000000] },
    warehouseCapacity: { cost: 50, costScale: 1.7, maxLevel: 20, perLevel: 1 },
    truckLoad: { cost: 45, costScale: 1.7, maxLevel: 15, perLevel: 1 },
    truckPrice: { cost: 80, costScale: 1.8, maxLevel: 15, perLevel: 0.1 },
    // Bonus Bush, basic levels (Forest sheet): +1s frenzy (with the Shop's +2s the frenzy reaches the 15s cap), +20% coins per tap, bushes 10% more often.
    bushTime: { cost: 150, costScale: 1.8, maxLevel: 3, perLevel: 1 },
    bushCoins: { cost: 120, costScale: 1.7, maxLevel: 10, perLevel: 0.2 },
    bushBloom: { cost: 200, costScale: 1.9, maxLevel: 5, perLevel: 0.1 },
  },
  /**
   * Expeditions (config/expeditions.ts, core/expeditions.ts). The Map tab unlocks at Village level
   * city.mapUnlockLevel OR when the Giant Tree `unlockGiant` falls, whichever comes first.
   */
  expeditions: {
    unlockGiant: 'oak',
    /** Expeditions out at once before the Second Camp upgrade. */
    baseSlots: 1,
    /** Most workers on one trip. */
    maxWorkers: 5,
    /**
     * Coins per worker-hour = the worker's value to the town at send time (an equal share of the hourly
     * income, or what the town loses without them if more) x the destination's coinRate, but never less than this many coins an hour (a crew that makes little still earns).
     */
    minCoinsPerWorkerHour: 40,
    /** The worker share counts at least this many workers (one worker alone doesn't carry the whole chain). */
    shareFloor: 3,
    /** A worker the town loses a lot without is paid up to this many equal shares. */
    maxShare: 1.5,
    /** Every destination's coinRate x this (tuned with playtest vs playtest --no-trips). */
    coinMult: 1,
    /**
     * Small-town bonus on trip coins: [up to this many workers (away ones included), multiplier]. The
     * first row that fits applies; bigger towns get none. One of three workers carries much of the chain.
     */
    smallTown: [[3, 2], [4, 1.5]] as [number, number][],
    /** Log loot x this per Expedition Level above 1 (keeps log drops useful later). */
    logsPerLevel: 0.15,
    /** XP to go from level L to L+1 = base x growth^(L-1). */
    levelXp: { base: 20, growth: 1.6 },
    /** Scraps for a rare sapling no plot can use (every tree already grown). */
    spareSaplingScraps: 3,
    /** Layout px a second a crew walks off (and back onto) the Base street, at the start and end of its trip. */
    streetSpeed: 22,
    upgrades: {
      slots: { cost: 60, costScale: 3, maxLevel: 2, perLevel: 1 },
      speed: { cost: 3000, costScale: 6, maxLevel: 5, perLevel: 0.06, costs: [3000, 25000, 200000, 1500000, 10000000] },
      loot: { cost: 5000, costScale: 6, maxLevel: 5, perLevel: 0.15, costs: [5000, 40000, 300000, 2500000, 15000000] },
      xp: { cost: 25, costScale: 2.5, maxLevel: 4, perLevel: 0.2 },
    } as Record<'slots' | 'speed' | 'loot' | 'xp', { cost: number; costScale: number; maxLevel: number; perLevel: number; costs?: number[] }>,
  },
  /** Collection Book (config/collection.ts, core/collection.ts). */
  collection: {
    /** Per page: diamonds per new entry; diamonds and permanent bonus (a fraction) for the complete page. */
    pages: {
      furniture: { discovery: 1, diamonds: 25, bonus: 0.03 },
      trees: { discovery: 2, diamonds: 15, bonus: 0.03 },
      outfits: { discovery: 0, diamonds: 30, bonus: 0 },
      finds: { discovery: 1, diamonds: 30, bonus: 0.05 },
      giants: { discovery: 3, diamonds: 20, bonus: 0.05 },
    },
    /** Scraps per new outfit, by rarity. */
    outfitScraps: { common: 2, rare: 5, epic: 10, legendary: 20 },
  },
  /** Today's market (core/market.ts, config/market.ts): new prices each local day. */
  market: {
    /** Products in demand per day (min, max) and their sell price multiplier (rolled, one decimal). */
    demandCount: [1, 2] as [number, number],
    demandMult: [1.5, 2] as [number, number],
    /** The oversupplied product's multiplier. */
    overMult: 0.7,
    /** Seconds between market_demand_sold reports (sales in between are summed). */
    reportEvery: 60,
  },
  /** The daily Big Order (core/daily.ts rolls it, core/bigOrder.ts runs it; templates in config/bigOrders.ts). */
  bigOrder: {
    /** Seconds of play in this run before the first one. */
    after: 1800,
    /**
     * It asks for `load` of the player's daily output. A day's output = this many hours of the whole
     * crew working toward it: the offline cap (8 h), less the time part of the crew is on expeditions.
     */
    outputHours: 6,
    load: [0.5, 0.8] as [number, number],
    /** Window (hours, live + offline): the hours of work it takes x slack, within these limits. */
    windowHours: [6, 12] as [number, number],
    slack: 2.5,
    /** Smaller than this isn't a Big Order (another template is tried). */
    minUnits: 5,
    /** Coins: what the truck would pay for the goods, or for the best product made in the same hours if that's more, x this.
     *  Both at the offline pace; a crew on an order earns less from live play, so below ~4 chasing orders loses money
     *  (npm run sim:progress against --no-big). */
    rewardMult: [4.5, 5.5] as [number, number],
    /** Goods worth less than this share of the best product (per hour of work) are ordered only if there's nothing better. */
    worthShare: 0.4,
    /** Reputation per hour of work asked for (short orders pay ~150 an hour of play). */
    xpPerHour: 20,
    /** Plus diamonds, or with this chance a rare clothing item the player doesn't own yet. */
    diamonds: [4, 8] as [number, number],
    gearChance: 0.3,
  },
  /**
   * Local notifications (core/notifications.ts plans them when the app goes to the background; the
   * platform layer schedules them). Hours are local clock hours.
   */
  notifications: {
    /** At most this many per local calendar day (already-sent ones count). */
    maxPerDay: 2,
    /** None between quietStart:00 and quietEnd:00; one that would land there moves to quietEnd:00. */
    quietStart: 22,
    quietEnd: 8,
    /** Never two within this many hours of each other. */
    minGapHours: 3,
    /** The player just played: nothing fires sooner than this after they leave. */
    recentMinutes: 45,
    /** Only plan this far ahead (each pause plans again). */
    horizonHours: 30,
    /** Seconds per step when looking ahead for full shelves / ready orders (coarser than BALANCE.offline.chunk: it runs on pause). */
    planStep: 300,
    /** A shelf counts as full once it's within this many units of its cap. */
    fullSlack: 0.5,
    /** "About to fall": this many minutes before the crew fells the Giant Tree. */
    giantLeadMinutes: 10,
    /** "Last call": this many hours before an unfilled Big Order runs out. */
    bigOrderLeadHours: 1.5,
    /** Daily reward / Overnight Bonus reminder at this local hour. */
    dailyHour: 9,
    /** When two compete for the same slot, the earlier in this list wins. */
    priority: ['event', 'giant', 'expedition', 'orders', 'warehouse', 'daily'] as string[],
    /** "Last call" this many hours before a timed event ends. */
    eventLeadHours: 2,
  },

  /**
   * Prestige, "Move to a new town" (core/prestige.ts). Tuned with the playtest bots (--prestige),
   * assuming most players double the stars with the ad.
   */
  prestige: {
    /** Felling this Giant Tree puts the move on offer. */
    unlockGiant: 'cherry',
    /** Stars: mult x (coins earned this run / per) ^ power, + giant per Giant felled, + village per level above 1. */
    stars: { coins: { mult: 2, per: 100000, power: 0.4 }, giant: 2, village: 1 },
    /** Rewarded ad: stars x this. */
    adMult: 2,
    /** Travel money: coins a new town starts with, so a short first visit can already hire and build. */
    startCoins: 1000,
    /** Old Hands works on this many first Giants of a town. */
    earlyGiants: 3,
    upgrades: {
      income: { perLevel: 0.2, cost: 3, costScale: 1.45, maxLevel: 15 },
      giant: { perLevel: 0.6, cost: 3, costScale: 1.6, maxLevel: 8 },
      worker: { perLevel: 1, cost: 6, costScale: 2.5, maxLevel: 3 },
      plot: { perLevel: 1, cost: 4, costScale: 2, maxLevel: 4 },
      orders: { perLevel: 0.15, cost: 3, costScale: 1.6, maxLevel: 8 },
      offline: { perLevel: 1, cost: 4, costScale: 1.8, maxLevel: 4 },
      offlineEfficiency: { perLevel: 0.05 },
    },
    /** Time to fell unlockGiant again in the second town, as a share of the first time (simulator). */
    comeback: { plain: 0.7, doubled: 0.6 },
  },

  /** Timed events (core/timedEvents.ts); each event's own numbers are in config/timedEvents.ts. */
  events: {
    /** Damage a second per helper, and per tap, on the event's Giant. */
    crewDps: 1,
    tapDamage: 2,
    /** Longest absence that still produces. */
    maxAwayHours: 8,
    /** After the end the shop stays open this long. */
    shopGraceHours: 24,
    /** Seconds per production step. */
    step: 5,
  },
};
