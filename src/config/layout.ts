/** World layout in base-resolution pixels (640x360). Positions only — no balance numbers. */

export const GAME_WIDTH = 640;
export const GAME_HEIGHT = 360;
export const TOP_BAR_HEIGHT = 20;

export interface Point { x: number; y: number }

/** Main building (left side). Rect is top-left + size. */
export const BUILDING = { x: 24, y: 110, w: 120, h: 170 };

/** Where workers stand to deposit / spawn: just right of the building's bottom edge. */
export const BUILDING_DOOR: Point = { x: BUILDING.x + BUILDING.w + 10, y: BUILDING.y + BUILDING.h - 10 };

/** Workers stand this far left of a node while gathering. */
export const NODE_STAND_OFFSET_X = -16;

function grid(x0: number, y0: number, cols: number, rows: number, dx: number, dy: number): Point[] {
  const out: Point[] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) out.push({ x: x0 + c * dx, y: y0 + r * dy });
  return out;
}

/**
 * Slot positions per node type (right side). A node's position is its "ground" point:
 * visuals are drawn bottom-centered on it. Slot count = max nodes of that type.
 */
export const NODE_SLOTS: Record<string, Point[]> = {
  tree: grid(340, 150, 5, 3, 56, 56),
  quarry: grid(380, 338, 3, 1, 80, 0),
};
