/** Plain, JSON-serializable game state types. No Phaser imports allowed in core/. */

/**
 * Worker phases. chop/replant/operate/assemble: MOVING -> WORKING. cart: MOVING -> CARRYING -> DELIVERING -> CARRYING.
 * At night: (finish the current task) -> HOMEWARD (walk to the house) -> SLEEPING until morning.
 */
export const Phase = {
  IDLE: 'IDLE',
  MOVING: 'MOVING',
  WORKING: 'WORKING',
  CARRYING: 'CARRYING',
  DELIVERING: 'DELIVERING',
  HOMEWARD: 'HOMEWARD',
  SLEEPING: 'SLEEPING',
} as const;
export type Phase = (typeof Phase)[keyof typeof Phase];

export type TaskKind = 'chop' | 'replant' | 'haul' | 'operate' | 'assemble' | 'giant' | 'cart';

/**
 * TaskKind 'haul' is a permission (who may push the Forest cart), not a task of its own: the cart is
 * the only hauling there is. Stations take from and give to the warehouse at once.
 */
export interface Task {
  kind: TaskKind;
  plotId?: number;
  stationId?: string;
  /** Why it was picked (Workers sheet: "Hauling - cart full"). */
  why?: string;
  /** Operate: a batch ran while this worker stood there (the task ends when it's done). */
  started?: boolean;
  /** Cart only: walking to the cart, pushing it out to the Sawmill, or bringing it back. */
  leg?: 'fetch' | 'out' | 'back';
}

/** Anything that walks the world: a worker, or the owner pushing the cart. */
export interface Walker {
  /** Position on the map strip (between building doors). */
  x: number;
  /** Building the walker is inside, or null while on the map strip. */
  at: string | null;
  /** Local x inside `at` (its screen's coordinates); absent in old saves = standing at its spot. */
  ix?: number;
  /** True while moving (map or inside): screens draw it at x / ix instead of at its work spot. */
  walking?: boolean;
}

/** The Forest's cart (core/systems/cartSystem.ts). */
export interface CartState {
  /** Logs loaded, by resource. */
  load: Record<string, number>;
  /** home: by the Forest path, loading. out: on its way to the Sawmill. back: returning empty. */
  where: 'home' | 'out' | 'back';
  /** Who has it: a worker id, 0 = the owner, null = nobody (at home). */
  pusher: number | null;
  /** The player tapped "Send now": leave without waiting to be full. */
  sendNow: boolean;
  /** Owner trips: where the owner is (workers carry their own position). */
  owner?: Walker;
  /** Seconds spent unloading at the Sawmill. */
  timer: number;
  /** Trips made (renderer animates departures). */
  trips: number;
  /** Tutorial: stays home when full, until "Send now". */
  hold?: boolean;
  /** No hauler around: seconds until the next lying log goes in (absent = a full wait). */
  loadLeft?: number;
}

export interface PlotState {
  id: number;
  /** Index into PLOT_SLOTS. */
  slot: number;
  /** Tree growing here (or the one that was felled, while a stump). */
  tree: string;
  /** Tree picked for this plot that replaces `tree` at the next replant (absent = keep the same). */
  plan?: string;
  /** Resource of the logs lying here (absent = the tree's log). */
  logRes?: string;
  /** 0..GROWN, or STUMP (-1) after felling until replanted. */
  stage: number;
  /** Seconds accumulated in the current growth stage. */
  growTime: number;
  /** Chop effort applied to the grown tree. */
  chop: number;
  /** Replant progress 0..1 while a stump. */
  replant: number;
  /** Logs lying on the ground here, waiting to be hauled. */
  logs: number;
  /** Times this tree was felled (lets the renderer play the fall animation once per felling). */
  falls: number;
  /** Seconds the logs here have waited to roll to the pile on their own (BALANCE.forest.autoCollect). */
  collectIn?: number;
  /** Times logs here rolled to the pile on their own (lets the renderer animate it). */
  collected?: number;
  /** Worker chopping / replanting it. */
  claimedBy: number | null;
}

export interface StationState {
  /** `${building}:${slot}` */
  id: string;
  building: string;
  /** Station type (stations.ts). */
  type: string;
  /** Index into the building's station slots (buildings.ts floors, flattened). */
  slot: number;
  /** Chosen recipe (choosable stations), or null = first unlocked recipe it has inputs for. */
  recipe: string | null;
  /** Switched off by the player: makes nothing (a batch in progress still finishes). */
  off?: boolean;
  /** Batch in progress (inputs already taken from stock). */
  job: { recipe: string; progress: number } | null;
  /** Batches finished (renderer pops a crate into the warehouse per batch). */
  batches?: number;
  /** Workers assigned (at most the type's slots). */
  workers: number[];
  /** Per-station upgrade level (speed). */
  level: number;
}

export interface BuildingState {
  id: string;
}

export interface TruckState {
  /** Seconds since the last trip (sells when it reaches the interval and there are products). */
  timer: number;
  /** Trips made (renderer animates one departure per trip). */
  trips: number;
  /** Coins earned on the last trip. */
  lastSale: number;
}

export interface WorkerState extends Walker {
  id: number;
  /** Role id, or null for a generalist. Derived from GameState.roles (see applyRoles). */
  role: string | null;
  phase: Phase;
  task: Task | null;
  /** Progress timer for WORKING (chop swing, replant) / DELIVERING (cart unload), seconds. */
  timer: number;
  /** Gear worn per slot (item ids from config/gear.ts; owned items live in meta.gear). */
  gear?: Partial<Record<'hat' | 'shirt' | 'pants' | 'tool', string>>;
  /** Name and appearance, rolled once at hire (core/appearance.ts). Looks only. Absent in old saves until loaded. */
  look?: WorkerLook;
}

/** Indices into the config/appearance.ts option lists, plus the seed they came from. */
export interface WorkerLook {
  seed: number;
  name: string;
  skin: number;
  hair: number;
  hairColor: number;
  shirt: number;
  /** Index into HATS (0 = no hat). */
  hat: number;
  hatColor: number;
}

/**
 * Day clock. day: time = seconds since sunrise. night: workers head home (time = seconds since dusk).
 * sleep: everyone is in bed, the "new day" bar fills (time = seconds asleep). Then the next day starts.
 */
export interface DayState {
  phase: 'day' | 'night' | 'sleep';
  time: number;
  /** Day number, from 1. */
  count: number;
}

/**
 * Meta progress: never resets (a future prestige resets everything else, the "run").
 * Diamonds, global upgrade levels, lifetime stats, claimed achievements, daily streak, ad cap, settings.
 */
export interface MetaState {
  diamonds: number;
  /** Global upgrade id -> level (config/globalUpgrades.ts). */
  global: Record<string, number>;
  lifetime: { diamondsEarned: number; diamondsSpent: number };
  /** Milestone ids already claimed (config/missions.ts; the field keeps its old name for saves). */
  achievements: string[];
  /** Lifetime activity counters (core/counters.ts) that daily / weekly missions measure. */
  counters: Record<string, number>;
  missions: MissionsState;
  /** First-time tutorial (core/tutorial.ts): step index, done (finished or skipped), one-time hints seen. */
  tutorial: {
    step: number;
    done: boolean;
    skipped?: boolean;
    started: number;
    stepAt: number;
    startAt: number;
    hints: string[];
    /** Step-list version (TUTORIAL_VERSION); an older one starts over. */
    v?: number;
    /** Counts when the tutorial started: steps ask for one more (TutorialBase). */
    base?: Record<string, number>;
    /** The tutorial reached its Village step: the Mayor's first order may be offered (core/city.ts). */
    orderDue?: boolean;
  };
  /** Daily login reward: last claim (local YYYY-MM-DD) and streak day (1..7). */
  daily: { lastDate: string; streak: number };
  /** Prestige (core/prestige.ts). Absent until first used. */
  prestige?: PrestigeMeta;
  /** Street decorations won in timed events (config/timedEvents.ts DECOR). */
  decor?: string[];
  /** Giant Trees felled over every run. */
  giantsFelled: number;
  /** Clothing owned (item id -> level, config/gear.ts); scraps (from duplicates) upgrade it. */
  gear: Record<string, number>;
  scraps: number;
  /** Gift counters: opened in total (sets the Gift Level) and since the last rare+ / epic+ (pity); free unopened gifts. */
  gifts: { opened: number; sinceRare: number; sinceEpic: number; free: number };
  /** Overnight Bonus (core/offline.ts): local YYYY-MM-DD it was last paid (once per day). */
  overnight?: { lastDate: string };
  /** Rewarded ads watched today (daily cap). */
  ads: { date: string; watched: number };
  settings: Record<string, string | number | boolean>;
  /** Expedition progress kept across runs (core/expeditions.ts). Absent until the Map unlocks. */
  expedition?: ExpeditionMeta;
  /** Collection Book (core/collection.ts). Absent until the first-time tutorial is over. */
  collection?: CollectionState;
  /** Local notifications (core/notifications.ts). Absent until first used. */
  notifs?: {
    /** The in-game "want a heads-up?" offer was answered. */
    asked?: 'granted' | 'denied' | 'later';
    /** The player came back to an offline report at least once (a moment to offer notifications). */
    offlineSeen?: boolean;
    /** Planned at the last pause (cancelled on resume; the ones already due count as sent). */
    scheduled: NotifRecord[];
    /** Shown in the last two days (daily cap and gap). */
    sent: NotifRecord[];
  };
}

export interface CollectionState {
  /** '<page>:<entry>' -> 0 = found, not stamped in yet (the player hasn't looked); 1 = stamped. */
  found: Record<string, 0 | 1>;
  /** Pages whose reward was claimed (their permanent bonuses count). */
  claimed: string[];
}

export interface PrestigeMeta {
  /** Craftsman Stars to spend, and earned in total. */
  stars: number;
  total: number;
  /** Towns left behind (0 = still in the first one). */
  moves: number;
  /** Prestige upgrade id -> level (config/prestige.ts). */
  upgrades: Record<string, number>;
  /** `moves` of the run whose offer was already reported. */
  offeredIn?: number;
  /** Just arrived: greet the player once. */
  welcome?: boolean;
}

/** The save's part in one timed event (core/timedEvents.ts). Times are ms. */
export interface EventRun {
  id: string;
  start: number;
  /** The player opened it: production runs from then on. */
  joined: boolean;
  /** Produced up to here. */
  last: number;
  /** Event currency to spend, and earned in total (milestones). */
  tokens: number;
  earned: number;
  /** The event Giant: health left, how many fell, damage toward the next drop. */
  hp: number;
  felled: number;
  dropWork: number;
  /** Goods waiting for a bench, products made, progress of the current batch (0..1). */
  drops: number;
  made: number;
  work: number;
  upgrades: Record<string, number>;
  bought: Record<string, number>;
  /** Milestones claimed so far (in order). */
  claimed: number;
  ended: boolean;
}

/** Timed events: not part of the run (a move keeps it) nor of meta (rewards go there). */
export interface EventsState {
  run: EventRun | null;
  /** Ids of events that are over. */
  done: string[];
  /** Latest time seen: an unverified device clock can't go back past it. */
  lastSeen: number;
  /** ADMIN: run this event from `start`, whatever its schedule. */
  test?: { id: string; start: number };
}

/** A notification by category and time (ms since epoch). */
export interface NotifRecord {
  type: import('../config/notifications').NotifType;
  at: number;
}

/** One rolled daily / weekly task: its target and reward are fixed when it's rolled. */
export interface MissionSlot {
  id: string;
  /** Counter value when rolled (progress = counter - base). */
  base: number;
  target: number;
  reward: number;
  /** Completion was reported (analytics, once). */
  done: boolean;
  claimed: boolean;
}

/**
 * Missions (core/missions.ts). Daily tasks are rolled for a local date, weekly ones for the week's
 * Monday; a new date / week rolls new ones. Milestones are claimed once (meta.achievements).
 */
export interface MissionsState {
  daily: { key: string; tasks: MissionSlot[]; chest: boolean };
  weekly: { key: string; tasks: MissionSlot[] };
  /** Milestones whose completion was already reported. */
  milestonesDone: string[];
}

/** The standing Giant Tree (config/giantTrees.ts) and what earlier ones unlocked. */
export interface GiantState {
  /** Index into GIANTS of the standing giant. */
  index: number;
  hp: number;
  /** Giant ids felled this run (their species and recipes are unlocked). */
  felled: string[];
  /** Seconds of play on the standing giant (analytics: time to fell). */
  time: number;
  /** Damage dealt to the standing giant by source (analytics). */
  dealt: { crew: number; tap: number };
  /** Seconds of play summed over the giants felled this run (analytics). */
  totalTime: number;
  /** Crew damage boost: seconds left at BALANCE.giant.boost.mult. */
  boost: number;
  /** The first Giant crew member was assigned for the player (giant.ts autoCrew), once per save. */
  autoCrew?: boolean;
  /** A giant fell and its celebration hasn't been shown yet (its id). */
  celebrate: string | null;
}

export type WeatherKind = 'sunny' | 'cloudy' | 'rain' | 'hail' | 'snow';

/**
 * Global weather (core/systems/weatherSystem.ts): spells of a few in-game hours. kind = the current
 * spell, fading in from prev over BALANCE.weather.fade seconds; t = seconds into it, len = its length;
 * next = the spell after it (the sleep card's forecast). snow / wet = 0..1 cover that builds while it
 * snows / rains and fades afterwards (looks only).
 */
export interface WeatherState {
  kind: WeatherKind;
  prev: WeatherKind;
  t: number;
  len: number;
  next: WeatherKind;
  snow: number;
  wet: number;
  /** RNG state, so the forecast is reproducible from the save. */
  seed: number;
}

/** A City order: deliver every item before `left` runs out (deadline 0 = no deadline). */
export interface OrderState {
  id: number;
  /** Template id (config/orders.ts), or TUTORIAL_TEMPLATE. */
  template: string;
  customer: string;
  items: { res: string; qty: number }[];
  reward: number;
  xp: number;
  /** Optional diamond reward (special orders; paid once the diamond system exists). */
  diamonds?: number;
  /** Stretch order: asks a bit more than the player makes in time, pays more (core/city.ts). */
  stretch?: boolean;
  /** Total seconds to deliver; 0 = none. */
  deadline: number;
  left: number;
  /** Seconds since it was offered (analytics: time taken). */
  age: number;
}

export interface CityState {
  /** Reputation XP toward the next level, and the City level (from 1). */
  xp: number;
  level: number;
  orders: OrderState[];
  /** Seconds until a new order arrives (counts only while a slot is free). */
  nextOrderIn: number;
  nextId: number;
  /** A new order arrived since the City screen was last opened (nav badge). */
  unseen: boolean;
  /** Seconds until an ad refresh is available again. */
  refreshIn: number;
  delivered: number;
  /** Seconds played this run (stretch orders wait for the first hour). Absent in older saves. */
  played?: number;
  /** Today's market prices (core/market.ts). Absent until the tutorial is done. */
  market?: MarketState;
  /** The running Big Order (core/bigOrder.ts), the local day the last one was posted, and its template. */
  big?: BigOrderState;
  bigDay?: string;
  bigLast?: string;
}

/** One local day's market: sell price multipliers by product. */
export interface MarketState {
  day: string;
  demand: { res: string; mult: number }[];
  over: { res: string; mult: number } | null;
  /** In-demand units sold and not reported yet (analytics), and when the last report went out (ms). */
  sold: Record<string, number>;
  sentAt: number;
}

export interface BigOrderState {
  /** Template id (config/bigOrders.ts). */
  template: string;
  title: string;
  items: { res: string; qty: number; got: number }[];
  reward: number;
  xp: number;
  /** Diamonds, or a rare clothing item (gear id). */
  diamonds?: number;
  gear?: string;
  /** Seconds to fill it, and left (real time, also while the game is closed). */
  window: number;
  left: number;
  /** First delivery made: it collects finished goods by itself. */
  started: boolean;
}

/** Tutorial: waitChair -> openCity -> deliver -> explain -> done (core/city.ts). */
export type TutorialStep = 'waitChair' | 'openCity' | 'deliver' | 'explain' | 'done';
/** Early "Next goal" chain (core/goals.ts): chop -> sell -> hire -> saw -> planks -> chair -> done. */
export type EarlyGoal = 'chop' | 'sell' | 'hire' | 'saw' | 'planks' | 'stool' | 'done';

/** A frenzy in progress (core/bush.ts). Times in seconds since it started. */
export interface FrenzyState {
  time: number;
  duration: number;
  /** Coins per counted tap, fixed when it starts. */
  tapValue: number;
  taps: number;
  coins: number;
  diamonds: number;
  /** Times of the counted taps in the last second (taps-per-second cap). */
  recent: number[];
  combo: number;
  lastTap: number;
}

/** Bonus Bush: seconds to the next one, where one stands now and for how long, and a running frenzy. */
export interface BushState {
  next: number;
  at: 'map' | 'forest' | null;
  left: number;
  frenzy: FrenzyState | null;
}

export interface GameState {
  version: number;
  /** Wall-clock ms of the last save (offline progress is measured from here). */
  savedAt: number;
  /** Wall-clock ms this run started (a move to a new town starts a new one). */
  startedAt?: number;
  coins: number;
  /** Upgrade id -> purchased level. */
  upgrades: Record<string, number>;
  /** Role id -> number of workers assigned (the rest are generalists). */
  roles: Record<string, number>;
  plots: PlotState[];
  buildings: Record<string, BuildingState>;
  stations: StationState[];
  /** Warehouse stock per resource (capped, see storage.ts). */
  stock: Record<string, number>;
  truck: TruckState;
  workers: WorkerState[];
  nextId: number;
  stats: { sold: number; earned: number };
  day: DayState;
  weather: WeatherState;
  meta: MetaState;
  /** Giant Tree progress (run state: a future prestige starts the ladder again). */
  giant: GiantState;
  /** The crew's house: beds cap how many workers can be hired. */
  house: { beds: number };
  /** Sales income boost (golden birds): sale coins x mult while left > 0 (seconds). */
  boost: { mult: number; left: number };
  city: CityState;
  /** Items the truck won't sell while an order needs them (the first Village order). */
  reserve: Record<string, boolean>;
  /** The Forest's log cart. Absent in older saves (SaveManager adds it). */
  cart: CartState;
  /** Bonus Bush (core/bush.ts). Absent in older saves (created on first use). */
  bush?: BushState;
  /** Auto-sell switches set by the player (Warehouse Sell page); unset = off (core/prices.ts autoSellOn). */
  autoSell: Record<string, boolean>;
  /**
   * Early-economy revision the save is on (absent = before 1: four starting plots, auto-sell on by
   * default for furniture, logs and boards). SaveManager migrates older saves up.
   */
  econ?: number;
  tutorial: { step: TutorialStep; goal?: EarlyGoal };
  /** Expeditions out / back (core/expeditions.ts). Absent until the first one. */
  expeditions?: ExpeditionState;
  /** Timed events (core/timedEvents.ts). Absent until the first check. */
  events?: EventsState;
}

/** Expedition Level, upgrades, collection and the guided first trip (meta: never resets). */
export interface ExpeditionMeta {
  level: number;
  xp: number;
  /** Expedition upgrade id -> level (config/expeditions.ts EXPEDITION_UPGRADES). */
  upgrades: Record<string, number>;
  /** Collection item id -> copies found. */
  collection: Record<string, number>;
  /** Trips finished (opened). */
  done: number;
  /** Guided first expedition (core/expeditions.ts EXP_TUTORIAL): step index, -1 = done or skipped. */
  tutorial: number;
  /** map_unlocked was reported. */
  unlockedSent?: boolean;
  /** Destinations the player has seen unlocked (the map marks new ones). */
  seen: string[];
}

/** What one trip brought back (rolled when it returns, granted when opened). */
export interface ExpeditionLoot {
  coins: number;
  diamonds: number;
  scraps: number;
  gifts: number;
  saplings: number;
  logs: Record<string, number>;
  /** Gear items found (ids); a duplicate turns into scraps when opened. */
  gear: string[];
  collection: string[];
  xp: number;
}

/** One expedition out (or back and waiting to be opened). */
export interface ExpeditionRun {
  id: number;
  dest: string;
  /** The workers on the trip: taken out of state.workers while away, put back on return. */
  crew: WorkerState[];
  /** Role each crew member had (restored on return). */
  roles: (string | null)[];
  /** Trip length and seconds left (counts down live and while the game is closed). */
  duration: number;
  left: number;
  /** Coins one worker earns per hour on this trip, fixed at send time. */
  coinsPerWorkerHour: number;
  /** Rolled on return; present = back, waiting for the player to open it. */
  loot?: ExpeditionLoot;
}

/** Expeditions of this run. */
export interface ExpeditionState {
  runs: ExpeditionRun[];
  nextId: number;
}
