/**
 * Positions only, no balance numbers. Side view / cutaway everywhere.
 * Each screen scene has its own world coordinates (360 wide, see screens.ts).
 * The MAP strip is also where the simulation moves workers between building doors.
 */

// --- Map strip (core movement uses mapDoorX) --------------------------------------
export const MAP_GROUND_Y = 430;
/**
 * Buildings on the map, left -> right (flow reads right -> left: Forest -> Sawmill -> Workshop -> Warehouse).
 * w/h = sprite size on screen (map art at MAP_SCALE). The house is map-only: workers sleep there.
 */
export const MAP_BUILDINGS: Record<string, { x: number; w: number; h: number }> = {
  house: { x: 4, w: 48, h: 51 },
  warehouse: { x: 56, w: 80, h: 61 },
  workshop: { x: 140, w: 61, h: 117 },
  sawmill: { x: 206, w: 80, h: 67 },
  forest: { x: 290, w: 66, h: 64 },
};
/** Where workers sleep (a MAP_BUILDINGS entry, not a screen). */
export const HOME_ID = 'house';
/** Map art px -> screen px (4/3: each art px is 2 render px at RES 1.5). */
export const MAP_SCALE = 4 / 3;
/** Workers walk between building doors along the map ground. */
export const mapDoorX = (id: string) => (id === GIANT_ID ? GIANT_MAP.door : MAP_BUILDINGS[id].x + MAP_BUILDINGS[id].w / 2);
/** The Giant Tree towers at the right edge, behind the forest (not a MAP_BUILDINGS entry: drawn by MapScene). */
export const GIANT_ID = 'giant';
export const GIANT_MAP = { x: 340, door: 350 };

// --- Forest (plots) -------------------------------------------------------------------
/**
 * Forest side view, top to bottom: thin sky, hills with scenery trees, back terrace (row 2), stone
 * wall, front terrace (row 1), the path workers walk along, foreground with the log pile and cart.
 */
export const FOREST = {
  /** Plot centers across the width (both rows). */
  plotX: [54, 142, 230, 318],
  /** Tree base line of the front row (row 1, filled first) and the back row (row 2). */
  frontY: 424,
  backY: 282,
  /** Top of the back terrace, and of the stone wall down to the front terrace. */
  backTop: 226,
  wallTop: 322,
  /** Dirt path: top edge and the line workers walk on. */
  pathTop: 462,
  walkY: 480,
  /** Log pile: left edge of its bottom row and its base line; cart and sign beside it. */
  pileX: 246,
  pileY: 542,
  /** The cart's home: on the path, right side (toward the Sawmill); fallen logs roll down into it. */
  cartX: 300,
  cartY: 484,
  signX: 220,
  /** Workers chop standing this far left of the trunk. */
  standDX: -24,
  /** A worker pushing the cart walks this far behind its center. */
  pushDX: 22,
};
/** Plot positions (tree base): front row first, then the back row. Slot count = max plots. */
export const PLOT_SLOTS: { x: number; y: number }[] = [FOREST.frontY, FOREST.backY].flatMap((y) => FOREST.plotX.map((x) => ({ x, y })));
/** Trees and logs are drawn at this scale in the forest. */
export const TREE_SCALE = 3;

// --- Processor interiors (cutaway, floors stacked upward) ---------------------------------
export const INTERIOR = {
  /** Width of the dock area by the ground-floor door (left). */
  dockW: 60,
  /** Wall thickness / outer margin. */
  margin: 8,
  roofH: 26,
  /** Ground strip under the building. */
  groundH: 36,
  /** Columns of station slots per floor. */
  cols: 3,
};
/** Floor height per processor building (taller floors when there's only one). */
export const FLOOR_HEIGHT: Record<string, number> = { sawmill: 180, workshop: 150 };

// --- Warehouse ----------------------------------------------------------------------------
export const WAREHOUSE = {
  /** Rack cells per row; each stored resource gets one cell. Resource kinds start a new row. */
  cols: 4,
  /** One rack row: count tag, two layers of stock, shelf beam. */
  rowH: 62,
  /** Space above a kind's first row for its name. */
  sectionH: 16,
  /** Stock units per cell (cols x layers): fill shown = stock / capacity of these. */
  stockCols: 3,
  stockRows: 2,
  /** Loading bay (ground floor) height, and where the truck parks (its left edge). */
  bayH: 104,
  truckX: 66,
  /** Workers drop deliveries here (x range in the bay). */
  dropX: 196,
};

// --- Walking inside screens ------------------------------------------------------------------
/**
 * Inside a building screen (local x, 0..360) workers walk on its ground line. They come in and leave
 * just off this edge (the side toward the rest of the map), so trips between screens are visible.
 * Buildings not listed (house, village) are entered at once.
 */
export const INSIDE_DOOR_X: Record<string, number> = { forest: 374, sawmill: -14, workshop: -14, warehouse: -14, giant: 374 };
/** Processor interiors: x of a station column / the dock (ProcessorScene draws them here). */
export const interiorColW = (width: number) => Math.floor((width - 2 * INTERIOR.margin - INTERIOR.dockW) / INTERIOR.cols);
export const interiorSlotX = (width: number, col: number) => INTERIOR.margin + INTERIOR.dockW + interiorColW(width) * (col + 0.5);
export const interiorDockX = INTERIOR.margin + INTERIOR.dockW / 2 + 2;
/** Giant screen: where the crew stands (around the trunk). */
export const GIANT_CREW_X = [124, 236, 100, 260, 76, 284, 148, 212];

/** Workers and dock crates are drawn at this scale inside buildings. */
export const INSIDE_SCALE = 2;
