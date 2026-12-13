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
export const mapDoorX = (id: string) => MAP_BUILDINGS[id].x + MAP_BUILDINGS[id].w / 2;

// --- Forest (plots) -------------------------------------------------------------------
/** Plot positions (tree base): two terraces of 6. Slot count = max plots. */
export const PLOT_SLOTS: { x: number; y: number }[] = [300, 500].flatMap((y) =>
  Array.from({ length: 6 }, (_, i) => ({ x: 40 + i * 56, y })),
);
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

/** Workers and dock crates are drawn at this scale inside buildings. */
export const INSIDE_SCALE = 2;
