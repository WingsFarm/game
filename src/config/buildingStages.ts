/**
 * Visual growth of the buildings on the Base street. Each building reads one progress metric; a
 * stage shows from its `at` threshold on (the highest stage reached wins). Positions only, no
 * balance: sizes are in map art px (shown at MAP_SCALE), and the street reflows from them
 * (core/street.ts), so a bigger stage never overlaps its neighbours.
 *
 * Art: `frame` is a map-atlas sprite (tools/aseprite/map_assets.lua draws every stage) with a
 * `${frame}_lit` overlay (window glass, shown at night) and a `${frame}_snow` cap. A stage without
 * a frame is composed at runtime (the forest: one pine per plot).
 */

/** What a building's stage follows. */
export type StageMetric =
  | { kind: 'floors'; building: string } // floors with a station built
  | { kind: 'stations'; building: string } // stations built
  | { kind: 'upgrade'; upgrade: string } // an upgrade's level
  | { kind: 'beds' } // beds in the house
  | { kind: 'plots' }; // tree plots planted

export interface ArtPoint {
  x: number;
  y: number;
}

export interface BuildingStage {
  /** Shown once the metric reaches this value. */
  at: number;
  /** Map-atlas frame (+ `_lit`, `_snow`); omitted = composed at runtime. */
  frame?: string;
  /** Footprint in map art px. */
  w: number;
  h: number;
  /** Chimney top that smokes (art px from the sprite's top-left). */
  chimney?: ArtPoint;
  /** Spinning saw blades (art px): spin while any saw cuts. */
  blades?: ArtPoint[];
  /** Runtime forest: pines drawn. */
  trees?: number;
}

export interface BuildingGrowth {
  metric: StageMetric;
  /** Ascending `at`; the first one has at <= the metric's start value. */
  stages: BuildingStage[];
}

/** Forest: one more pine per planted plot (8 plot slots); after four it fills in a back row (same width). */
const forestStages: BuildingStage[] = Array.from({ length: 8 }, (_, i) => ({ at: i + 1, w: 16 + Math.min(i, 3) * 5, h: 34, trees: i + 1 }));

export const BUILDING_GROWTH: Record<string, BuildingGrowth> = {
  // Cabin -> cottage -> cottage with a sleeping wing -> the wing gets an upper floor.
  house: {
    metric: { kind: 'beds' },
    stages: [
      { at: 0, frame: 'map_house_0', w: 26, h: 30, chimney: { x: 19, y: 3 } },
      { at: 4, frame: 'map_house_1', w: 36, h: 38, chimney: { x: 27, y: 1 } },
      { at: 7, frame: 'map_house_2', w: 44, h: 38, chimney: { x: 35, y: 1 } },
      { at: 10, frame: 'map_house_3', w: 44, h: 38, chimney: { x: 35, y: 1 } },
    ],
  },
  // Small barn -> big barn -> shelf lean-to on the left -> and on the right.
  warehouse: {
    metric: { kind: 'upgrade', upgrade: 'warehouseCapacity' },
    stages: [
      { at: 0, frame: 'map_warehouse_0', w: 40, h: 34 },
      { at: 3, frame: 'map_warehouse_1', w: 60, h: 46 },
      { at: 8, frame: 'map_warehouse_2', w: 68, h: 46 },
      { at: 14, frame: 'map_warehouse_3', w: 76, h: 46 },
    ],
  },
  // One floor per built floor: the workshop grows upward.
  workshop: {
    metric: { kind: 'floors', building: 'workshop' },
    stages: [1, 2, 3, 4].map((n) => ({ at: n === 1 ? 0 : n, frame: `map_workshop_${n}`, w: 46, h: 20 + 17 * n, chimney: { x: 8, y: 3 } })),
  },
  // Empty shed -> hall with its first saw -> log shed with a second saw -> a third saw's annex.
  sawmill: {
    metric: { kind: 'stations', building: 'sawmill' },
    stages: [
      { at: 0, frame: 'map_sawmill_0', w: 36, h: 40 },
      { at: 1, frame: 'map_sawmill_1', w: 44, h: 50, blades: [{ x: 22, y: 9 }] },
      { at: 2, frame: 'map_sawmill_2', w: 60, h: 50, blades: [{ x: 22, y: 9 }, { x: 49, y: 31 }] },
      { at: 3, frame: 'map_sawmill_3', w: 70, h: 50, blades: [{ x: 32, y: 9 }, { x: 59, y: 31 }, { x: 6, y: 33 }] },
    ],
  },
  forest: { metric: { kind: 'plots' }, stages: forestStages },
};

/** Index of the stage shown at metric value v. */
export function stageAt(growth: BuildingGrowth, v: number): number {
  let i = 0;
  growth.stages.forEach((s, k) => {
    if (v >= s.at) i = k;
  });
  return i;
}
