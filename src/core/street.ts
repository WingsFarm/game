import { BUILDING_GROWTH, BuildingStage, stageAt, StageMetric } from '../config/buildingStages';
import { stationSlots } from '../config/buildings';
import { GIANT_ID, GIANT_MAP, MAP_SCALE, STREET } from '../config/layout';
import { GameState } from './types';

/**
 * The Base street: which visual stage each building is at, and where it stands. Buildings grow
 * with progression (config/buildingStages.ts) and the street reflows from their widths, so the
 * doors workers walk between move with them. Pure: no Phaser.
 */

export interface StreetSpot {
  x: number;
  w: number;
  h: number;
}

const built = (s: GameState, building: string) => s.stations.reduce((n, st) => n + (st.building === building ? 1 : 0), 0);

/** Current value of a stage metric. */
export function metricValue(s: GameState, m: StageMetric): number {
  switch (m.kind) {
    case 'floors': {
      const n = built(s, m.building);
      return n === 0 ? 0 : stationSlots(m.building)[n - 1].floor + 1;
    }
    case 'stations':
      return built(s, m.building);
    case 'upgrade':
      return s.upgrades[m.upgrade] ?? 0;
    case 'beds':
      return s.house.beds;
    case 'plots':
      return s.plots.length;
  }
}

/** Stage index a street building shows (0 for a building without growth stages). */
export function stageIndex(s: GameState, id: string): number {
  const g = BUILDING_GROWTH[id];
  return g ? stageAt(g, metricValue(s, g.metric)) : 0;
}

export const stageOf = (s: GameState, id: string): BuildingStage => BUILDING_GROWTH[id].stages[stageIndex(s, id)];

/** "2.1.0.3.5": changes exactly when some building changes stage. */
export const stageKey = (s: GameState) => STREET.order.map((id) => stageIndex(s, id)).join('.');

/** Render px grid (1/1.5 layout px), so sprites placed at these x stay crisp. */
const snap = (v: number) => Math.round(v * 1.5) / 1.5;

/**
 * Street positions (layout px) for a set of footprints: left to right with even gaps (capped),
 * the last building (the forest) held at the right edge in front of the Giant Tree. When the
 * street is full the gaps shrink to STREET.minGap and the forest is pushed past the edge.
 */
export function layoutStreet(sizes: Record<string, { w: number; h: number }>): Record<string, StreetSpot> {
  const ids = STREET.order;
  const last = ids[ids.length - 1];
  const total = ids.reduce((a, id) => a + sizes[id].w, 0);
  const free = STREET.right - STREET.left - total;
  const gap = Math.max(STREET.minGap, Math.min(STREET.maxGap, free / (ids.length - 1)));
  const out: Record<string, StreetSpot> = {};
  let x = STREET.left;
  for (const id of ids) {
    const { w, h } = sizes[id];
    if (id === last) x = Math.max(x, STREET.right - w);
    out[id] = { x: snap(x), w, h };
    x += w + gap;
  }
  return out;
}

const cache = new Map<string, Record<string, StreetSpot>>();

/** Footprint of every street building at its current stage, in layout px. */
export function streetLayout(s: GameState): Record<string, StreetSpot> {
  const key = stageKey(s);
  let l = cache.get(key);
  if (!l) {
    const sizes = Object.fromEntries(
      STREET.order.map((id) => {
        const st = stageOf(s, id);
        return [id, { w: st.w * MAP_SCALE, h: st.h * MAP_SCALE }];
      }),
    );
    l = layoutStreet(sizes);
    cache.set(key, l);
  }
  return l;
}

/** Workers walk between building doors along the street (door = the building's middle). */
export function mapDoorX(s: GameState, id: string): number {
  if (id === GIANT_ID) return GIANT_MAP.door;
  const b = streetLayout(s)[id];
  return b.x + b.w / 2;
}
