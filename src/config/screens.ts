/**
 * Render pixels per layout pixel. The canvas is SCREEN x RES (540x960) and every camera zooms by
 * RES, so all layout below stays in 360x640 units while the UI kit and font are drawn with 1.5x
 * the pixels (render/resolution.ts).
 */
export const RES = 1.5;

/**
 * Portrait screen layout (9:16), in layout pixels. Scale.FIT letterboxes it on other shapes.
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
  /** listMaxH: station pop-up with a recipe list; the list scrolls inside it. */
  sheet: { maxH: 430, rowH: 32, pad: 6, listMaxH: 300 },
  button: { w: 60, h: 24 },
};

/**
 * Bottom nav: screen id -> label. 'map' is the Base street (scene key kept), 'city' the orders screen,
 * 'region' the Map (locked until a City level). HudScene adds Workers (a sheet) and Shop after these.
 * Buildings have no tab: tap them on the Base street.
 */
export const NAV: { id: string; label: string }[] = [
  { id: 'map', label: 'Base' },
  { id: 'city', label: 'Village' },
  { id: 'region', label: 'Map' },
];

/** Building screens in street order: the ‹ › arrows in a building step through these. */
export const BUILDING_ORDER = ['forest', 'sawmill', 'workshop', 'warehouse'];
