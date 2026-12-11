/**
 * Portrait screen layout (9:16), in base pixels. Scale.FIT letterboxes it on other shapes.
 * Every screen shares the same top bar, bottom nav and bottom-sheet style.
 */
export const SCREEN = {
  width: 360,
  height: 640,
  topBarH: 24,
  /** Where screen scenes (map / buildings) are drawn. */
  view: { y: 24, h: 560 },
  nav: { y: 584, h: 56 },
  /** Bottom sheets open above the nav; rows of this height. Height fits the content up to maxH. */
  sheet: { maxH: 430, rowH: 32, pad: 6 },
  button: { w: 60, h: 24 },
};

/** Bottom nav: screen id -> label. Screen ids are 'map' or building ids (buildings.ts). */
export const NAV: { id: string; label: string }[] = [
  { id: 'map', label: 'Map' },
  { id: 'forest', label: 'Forest' },
  { id: 'sawmill', label: 'Sawmill' },
  { id: 'workshop', label: 'Workshop' },
  { id: 'warehouse', label: 'Storage' },
];
