/**
 * WORLD layout in world pixels, side view: everything stands on one ground line
 * and workers only move along x. The world is the same in every screen orientation
 * (the simulation depends on it); config/screens.ts decides how it's shown.
 * Positions only — no balance numbers.
 */

export const WORLD_WIDTH = 640;
export const WORLD_HEIGHT = 360;

/** y of the ground surface. Everything's feet / base sits here. */
export const GROUND_Y = 300;

/** Main building (left side), standing on the ground. x = left edge. */
export const BUILDING = { x: 24, w: 120, h: 150 };

/** x where workers spawn and drop off resources: just right of the building. */
export const BUILDING_DOOR_X = BUILDING.x + BUILDING.w + 8;

/** Workers stand this far left of a node while gathering (facing right). */
export const NODE_STAND_OFFSET_X = -10;

function row(x0: number, count: number, dx: number): number[] {
  return Array.from({ length: count }, (_, i) => x0 + i * dx);
}

/**
 * Slot x-positions per node type, nearest to the building first.
 * Slot count = max nodes of that type.
 */
export const NODE_SLOTS: Record<string, number[]> = {
  tree: row(200, 10, 26),
  quarry: row(480, 3, 50),
};
