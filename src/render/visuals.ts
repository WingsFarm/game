/**
 * Look of every entity: placeholder shapes or sprites from sheets loaded in BootScene.
 * One perspective everywhere: side view / cutaway. Swap shapes for sprites here —
 * views and game logic stay untouched. Visuals are bottom-centered on their ground line;
 * dx/dy offset a part from that anchor (multi-part visuals become a Container, see shapes.ts).
 */
import { TaskKind } from '../core/types';

type Offset = { dx?: number; dy?: number };
export type VisualDef =
  | ({ kind: 'circle'; radius: number; color: number } & Offset)
  | ({ kind: 'ellipse'; w: number; h: number; color: number } & Offset)
  | ({ kind: 'rect'; w: number; h: number; color: number } & Offset)
  /** originY: fraction of the frame height where the feet are (1 = bottom row). */
  | ({ kind: 'sprite'; key: string; frame: string | number; originY?: number } & Offset);

/** Plain grid spritesheets loaded in BootScene. Files live in public/assets/. */
export const SPRITESHEETS: { key: string; url: string; frameWidth: number; frameHeight: number }[] = [];

/**
 * Aseprite exports (PNG + JSON with tags) loaded in BootScene. Every tag becomes an animation
 * with the same name. Regenerate with `npm run art` (see art/scripts/).
 */
export const ASEPRITE_SHEETS = [
  // 64 worker looks x (idle, walk, carry, chop, mine), tags named w<look>_<action>. Feet on row 29 of 32.
  { key: 'worker', png: 'assets/worker_anim.png', json: 'assets/worker_anim.json' },
];

// --- Trees (drawn at TREE_SCALE in the forest, smaller on the map) ---------------------------

const trunk = (w: number, h: number, color = 0x7a4a22): VisualDef => ({ kind: 'rect', w, h, color });
const crown = (radius: number, trunkH: number, color: number): VisualDef => ({ kind: 'circle', radius, color, dy: -trunkH + 2 });

/** Tree look per tree type, per stage name (config/trees.ts TREE_STAGES): trunk + crown sized by growth. */
export const TREE_VISUALS: Record<string, Record<string, VisualDef[]>> = {
  pine: {
    sapling: [trunk(2, 3), crown(3, 3, 0x7fcf6a)],
    young: [trunk(3, 6), crown(6, 6, 0x3f9e45)],
    grown: [trunk(4, 10), crown(10, 10, 0x22703a)],
  },
  oak: {
    sapling: [trunk(2, 3), crown(4, 3, 0x9ad66a)],
    young: [trunk(4, 7), crown(8, 7, 0x5aa83c)],
    grown: [trunk(5, 12), crown(13, 12, 0x3e8a2c)],
  },
  birch: {
    sapling: [trunk(1, 3, 0xe8e0d0), crown(3, 3, 0xb8e07a)],
    young: [trunk(2, 7, 0xe8e0d0), crown(6, 7, 0x8ccf5a)],
    grown: [trunk(3, 13, 0xe8e0d0), crown(9, 13, 0x6aa84f)],
  },
  maple: {
    sapling: [trunk(2, 3), crown(4, 3, 0xefc65a)],
    young: [trunk(3, 7), crown(8, 7, 0xe08a3a)],
    grown: [trunk(4, 12), crown(12, 12, 0xcd6726)],
  },
};

/**
 * Pixel-art trees (props atlas, shown at INSIDE_SCALE): frame per species and growth stage
 * (prop_tree_<id>_<stage>), plus the stump and the trunk lying after a fall. A tree id missing here
 * falls back to the TREE_VISUALS shapes.
 */
export const TREE_ART: Record<string, { stages: Record<string, string>; stump: string; fallen: string; icon: string; log: string }> = Object.fromEntries(
  ['pine', 'birch', 'oak', 'maple', 'cherry'].map((id) => [
    id,
    {
      icon: `icon_tree_${id}`,
      stages: { sapling: `prop_tree_${id}_sapling`, young: `prop_tree_${id}_young`, grown: `prop_tree_${id}_grown` },
      stump: `prop_stump_${id}`,
      fallen: `prop_fallen_${id}`,
      log: `prop_log_${id}`,
    },
  ]),
);
/** Forest scenery (props atlas): terrace tiles, plot beds, decor. */
export const FOREST_ART = {
  grass: 'prop_fr_grass',
  meadow: 'prop_fr_meadow',
  dirt: 'prop_fr_dirt',
  wall: 'prop_fr_wall',
  bed: 'prop_fr_bed',
  bedEmpty: 'prop_fr_bed_empty',
  bedBare: 'prop_fr_bed_bare',
  path: 'prop_fr_path',
  cart: 'prop_fr_cart',
  sign: 'prop_fr_sign',
  stake: 'prop_fr_stake',
  /** Small dark scenery trees on the hills (not plots). */
  scenery: ['prop_fr_far', 'prop_fr_far_round'],
  decor: { bush: 'prop_fr_bush', rock: 'prop_fr_rock', flowers: 'prop_fr_flowers', mushroom: 'prop_fr_mushroom', tuft: 'prop_fr_tuft' } as Record<string, string>,
  clouds: ['prop_cloud_a', 'prop_cloud_b'],
  farTree: 'prop_pine_far',
};
/** Village (City screen) buildings and street pieces (props atlas, shown at INSIDE_SCALE). */
export const VILLAGE_ART: Record<string, string> = {
  cottage: 'prop_vl_cottage',
  cottageRed: 'prop_vl_cottage_red',
  houseStone: 'prop_vl_house_stone',
  bakery: 'prop_vl_bakery',
  church: 'prop_vl_church',
  inn: 'prop_vl_inn',
  townhall: 'prop_vl_townhall',
  well: 'prop_vl_well',
  stallA: 'prop_vl_stall_a',
  stallB: 'prop_vl_stall_b',
  tree: 'prop_vl_tree',
  fence: 'prop_vl_fence',
  lamp: 'prop_vl_lamp',
  road: 'prop_vl_road',
};
export const STUMP_VISUAL: VisualDef[] = [{ kind: 'rect', w: 6, h: 4, color: 0x7a4a22 }];
/** Felled trunk lying on the ground (shown briefly after the fall animation). */
export const FALLEN_VISUAL: VisualDef[] = [{ kind: 'rect', w: 22, h: 4, color: 0x8a5a2b, dx: 11 }];

// --- Buildings ----------------------------------------------------------------------------

/** Map facades and interior colors per building id. */
export const BUILDING_LOOK: Record<string, { wall: number; roof: number; inside: number }> = {
  warehouse: { wall: 0x8a7a5a, roof: 0x5a4a3a, inside: 0x4a4038 },
  workshop: { wall: 0x9a6b4a, roof: 0x6b3b2a, inside: 0x5b4636 },
  sawmill: { wall: 0x7d8189, roof: 0x5a5d63, inside: 0x4a4e56 },
};
export const INTERIOR_COLORS = {
  frame: 0x2e2622,
  slab: 0x3a2a1e,
  locked: 0x15171c,
  stairs: 0x6b4a2e,
  door: 0x2a1d14,
};

/** Station looks per station type: bench + a part that says what it does. */
export const STATION_LOOK: Record<string, { bench: number; tool: number }> = {
  saw: { bench: 0x8a8f99, tool: 0xd8dce4 },
  bench: { bench: 0x9a6b3a, tool: 0x6d727c },
};

/**
 * Pixel-art props per building (frames in the props atlas, ART_UI.md). A processor building with an
 * entry here gets the timber cutaway: plank wall, posts, beams, windows, gable roof with a name sign
 * and sky decor; without one it keeps the flat shapes. Adding the workshop = one entry.
 */
export interface BuildingArt {
  wall: string;
  post: string;
  beam: string;
  floor: string;
  /** One window per station column (tall floors only: it sits where a chip would on short ones). */
  window?: string;
  roof: string;
  sign: string;
  /** Static props on the wall above the dock. */
  dockDecor?: string;
  /** Dark lower-wall band along each floor. */
  wainscot?: string;
  /** Wall shelf under the ceiling beam, across the station columns. */
  shelf?: string;
  ladder: string;
  door: string;
  /** Unbuilt floors: scaffolding over the dimmed wall, caution tape across. */
  scaffold: string;
  tape: string;
  clouds: string[];
  farTree: string;
}
const SHELL = { post: 'prop_post', beam: 'prop_beam', floor: 'prop_floor', sign: 'prop_sign', ladder: 'prop_ladder', door: 'prop_door', scaffold: 'prop_scaffold', tape: 'prop_tape' };
const SKY = { clouds: ['prop_cloud_a', 'prop_cloud_b'], farTree: 'prop_pine_far' };
export const BUILDING_ART: Record<string, BuildingArt> = {
  sawmill: { ...SHELL, ...SKY, wall: 'prop_wall_planks', window: 'prop_window', roof: 'prop_roof_gable', dockDecor: 'prop_saw_blade_0' },
  workshop: { ...SHELL, ...SKY, wall: 'prop_ws_wall', roof: 'prop_roof_ws', wainscot: 'prop_ws_wainscot', shelf: 'prop_ws_shelf' },
};

/**
 * Warehouse pixel-art shell (props atlas): same sky and gable roof as the processors, pallet racks
 * on a dark wall, a loading gate and the delivery truck. Rack stock looks are per resource kind.
 */
export interface WarehouseArt {
  wall: string;
  roof: string;
  sign: string;
  post: string;
  beam: string;
  floor: string;
  rackUpright: string;
  rackBeam: string;
  gate: string;
  truck: string;
  /** Stock unit on a rack, per resource kind (config/resources.ts kinds). */
  stock: Record<string, string>;
  clouds: string[];
  farTree: string;
}
export const WAREHOUSE_ART: WarehouseArt = {
  ...SKY,
  wall: 'prop_wh_wall',
  roof: 'prop_wh_roof',
  sign: SHELL.sign,
  post: SHELL.post,
  beam: SHELL.beam,
  floor: SHELL.floor,
  rackUpright: 'prop_wh_upright',
  rackBeam: 'prop_wh_beam',
  gate: 'prop_wh_gate',
  truck: 'prop_wh_truck',
  stock: { log: 'prop_wh_logs', material: 'prop_wh_lumber', part: 'prop_wh_crate', product: 'prop_wh_parcel' },
};

/**
 * Pixel-art station looks (props atlas). `spin`: an animation played while a job runs, drawn behind
 * the bench with its center `spinDy` art px below the bench top. `feed`: the input sliding in.
 */
export interface StationArt {
  bench: string;
  spin?: { anim: string; frames: string[]; fps: number; spinDy: number };
  feed?: string;
  /** Where workers stand, px from the station center (screen px). */
  stand: number;
  /** Art px from the bench image's top down to its work surface (where pieces sit). */
  topDy?: number;
  /**
   * While a job runs: the piece on the bench, by the recipe's output. Missing ids use
   * 'defaultProduct' for products and 'default' for everything else.
   */
  pieces?: Record<string, string>;
  /** Products fade in with job progress (being put together); parts show whole. */
  buildUp?: boolean;
  /** Throw wood shavings off the piece while making a part (not while assembling furniture). */
  shavings?: boolean;
}
export const STATION_ART: Record<string, StationArt> = {
  saw: {
    bench: 'prop_saw_bench',
    spin: { anim: 'saw_spin', frames: ['prop_saw_blade_0', 'prop_saw_blade_1', 'prop_saw_blade_2', 'prop_saw_blade_3'], fps: 16, spinDy: 1 },
    feed: 'prop_log_side',
    stand: 48,
  },
  bench: {
    bench: 'prop_ws_bench',
    stand: 48,
    topDy: 10,
    shavings: true,
    buildUp: true,
    pieces: {
      leg: 'prop_piece_leg',
      seat: 'prop_piece_seat',
      backrest: 'prop_piece_backrest',
      chair: 'prop_build_chair',
      stool: 'prop_build_stool',
      table: 'prop_build_table',
      tableTop: 'prop_piece_table_top',
      spindle: 'prop_piece_spindle',
      shelf: 'prop_piece_shelf',
      drawer: 'prop_piece_drawer',
      frame: 'prop_piece_frame',
      panel: 'prop_piece_panel',
      bench: 'prop_build_bench',
      fence: 'prop_build_fence',
      rockingChair: 'prop_build_rocking_chair',
      roofKit: 'prop_build_roof_kit',
      bookshelf: 'prop_build_bookshelf',
      dresser: 'prop_build_dresser',
      cherryDresser: 'prop_build_dresser',
      oakTable: 'prop_build_table',
      oakChair: 'prop_build_chair',
      cabinet: 'prop_build_cabinet',
      picnicTable: 'prop_build_picnic_table',
      default: 'prop_piece_seat',
      defaultProduct: 'prop_build_chair',
    },
  },
};

/** Stacked-rectangle piles (docks, logs on the ground). */
export const PILE = { cols: 3, itemW: 4, itemH: 2, gap: 1, maxShown: 24 };

export const TRUCK_LOOK = { body: 0xc94f3d, cab: 0xe0e4ea, window: 0x6fa8d6, wheel: 0x222222 };

/** Map status icons: placeholder colors, and the UI kit icon shown in a speech bubble. */
export const ICON_COLORS = { idle: 0xf2c94c, full: 0xe0533d, upgrade: 0x5fcf5f };
export const STATUS_ICONS = { idle: 'icon_idle', full: 'icon_full', upgrade: 'icon_upgrade' };

// --- UI kit icons (atlas frames, see ART_UI.md) -------------------------------------------------

/** Top bar icon per resource kind (config/resources.ts kinds). */
export const KIND_ICONS: Record<string, string> = { log: 'icon_log', material: 'icon_plank', part: 'icon_leg', product: 'icon_chair' };
/** Item icon per resource id (recipe lists); anything missing falls back to its kind's icon. */
export const RESOURCE_ICONS: Record<string, string> = {
  pineLog: 'icon_log',
  oakLog: 'icon_oak_log',
  birchLog: 'icon_birch_log',
  mapleLog: 'icon_maple_log',
  cherryLog: 'icon_cherry_log',
  cherryPlank: 'icon_cherry_plank',
  oakChair: 'icon_oak_chair',
  oakTable: 'icon_oak_table',
  cherryDresser: 'icon_cherry_dresser',
  board: 'icon_plank',
  beam: 'icon_beam',
  slat: 'icon_slat',
  post: 'icon_post',
  dowel: 'icon_dowel',
  shingle: 'icon_shingle',
  veneer: 'icon_veneer',
  sleeper: 'icon_sleeper',
  leg: 'icon_leg',
  seat: 'icon_seat',
  backrest: 'icon_backrest',
  chair: 'icon_chair',
  stool: 'icon_stool',
  table: 'icon_table',
  tableTop: 'icon_table_top',
  spindle: 'icon_spindle',
  shelf: 'icon_shelf',
  drawer: 'icon_drawer',
  frame: 'icon_frame',
  panel: 'icon_panel',
  bench: 'icon_bench',
  rockingChair: 'icon_rocking_chair',
  bookshelf: 'icon_bookshelf',
  fence: 'icon_fence',
  dresser: 'icon_dresser',
  cabinet: 'icon_cabinet',
  roofKit: 'icon_roof_kit',
  picnicTable: 'icon_picnic_table',
};
/** Bottom nav icon per nav id (config/screens.ts NAV + 'workers'). A new building adds one line. */
export const NAV_ICONS: Record<string, string> = {
  map: 'icon_nav_map',
  city: 'icon_nav_city',
  region: 'icon_nav_region',
  shop: 'icon_nav_shop',
  tasks: 'icon_trophy',
  forest: 'icon_nav_forest',
  sawmill: 'icon_nav_sawmill',
  workshop: 'icon_nav_workshop',
  warehouse: 'icon_nav_warehouse',
  workers: 'icon_nav_workers',
};
/** Progress bar fills: placeholder color + UI kit frame. */
export const BAR_FILLS = {
  grow: { color: 0x7ed957, frame: 'ui_progress_fill_green' },
  work: { color: 0xe8d44d, frame: 'ui_progress_fill_yellow' },
  chop: { color: 0xf2994a, frame: 'ui_progress_fill_orange' },
  replant: { color: 0xc9e66b, frame: 'ui_progress_fill_lime' },
  warn: { color: 0xe0533d, frame: 'ui_progress_fill_red' },
};
export type BarFill = keyof typeof BAR_FILLS;

// --- Workers ---------------------------------------------------------------------------------

/** Each worker gets one of these looks, picked by worker id. */
export const WORKER_VARIANTS = 64;
export const workerLook = (workerId: number) => (workerId - 1) % WORKER_VARIANTS;
/** Starting frame only; WorkerView immediately plays the right animation for the look. */
export const workerVisual = (): VisualDef => ({ kind: 'sprite', key: 'worker', frame: '0', originY: 30 / 32 });
export type WorkerAction = 'idle' | 'walk' | 'carry' | 'chop' | 'mine';
/** Animation key for a look + action (matches the Aseprite tag names). */
export const workerAnim = (look: number, action: WorkerAction) => `w${look}_${action}`;
/** Animation while WORKING on each task. */
export const TASK_ANIM: Record<TaskKind, WorkerAction> = { chop: 'chop', replant: 'mine', operate: 'chop', assemble: 'mine', haul: 'carry', cart: 'carry', giant: 'chop' };
/** Height of the worker art above the ground at scale 1 (for placing the carried item). */
export const WORKER_HEIGHT = 27;

// --- Colors & text -----------------------------------------------------------------------------

export const COLORS = {
  sky: 0x8ec5e8,
  skyLow: 0xb9dcf0,
  hill: 0x7fae6a,
  meadow: 0x6f9e58,
  grass: 0x5a9a3c,
  dirt: 0x6b4a2e,
  road: 0x8a7458,
  outline: 0x2a1a10,
  barBg: 0x1a1a1a,
  coin: 0xf2c94c,
  full: '#ff7b6b',
  muted: '#b8a99a',
  good: '#d8e6a0',
  bad: '#e07a6a',
  uiPanel: 0x1c1f26,
  uiPanelBorder: 0x3a3f4b,
  uiButton: 0x3c7a3c,
  uiButtonHover: 0x4c9a4c,
  uiButtonDisabled: 0x444850,
  uiTab: 0x2a2e38,
  uiTabActive: 0x3a4152,
  uiChip: 0x2a2e38,
};

/**
 * Text placeholder. `resolution` keeps it readable when the canvas is scaled up;
 * replace with a BitmapText pixel font when art lands (see render/text.ts).
 */
export const TEXT_STYLE = {
  fontFamily: 'monospace',
  fontSize: '10px',
  color: '#f0f0f0',
  resolution: 3,
};
