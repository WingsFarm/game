/**
 * Render pixels per layout pixel. The canvas is SCREEN x RES (540x960) and every camera zooms by
 * RES, so all layout below stays in 360x640 units while the UI kit and font are drawn with 1.5x
 * the pixels (render/resolution.ts).
 */
export const RES = 1.5;

/**
 * Portrait screen layout, in layout pixels: 360 wide, 640 tall by design (9:16). On taller phones
 * the height grows at boot (fitScreenHeight) so there are no black bars: the view between the top
 * bar and the nav gets taller and the nav stays at the bottom. Read SCREEN.height / view.h /
 * nav.y at runtime (they change before any scene is created); DESIGN_VIEW_H is the fixed 560 the
 * fixed-layout screens are drawn for. Every screen shares the same top bar, bottom nav and sheets.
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

/** View height the fixed-layout screens (Base, Forest, House) are drawn for; extra height goes above. */
export const DESIGN_VIEW_H = 560;
/** Tallest layout we stretch to (about 9:20.5); taller windows letterbox. */
export const MAX_SCREEN_H = 820;

/** Set the layout height (640..MAX_SCREEN_H, even so the canvas stays whole pixels). Call once, at boot. */
export function fitScreenHeight(h: number) {
  const height = Math.max(640, Math.min(MAX_SCREEN_H, Math.floor(h / 2) * 2));
  SCREEN.height = height;
  SCREEN.nav.y = height - SCREEN.nav.h;
  SCREEN.view.h = SCREEN.nav.y - SCREEN.view.y;
}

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

/**
 * The "worlds" a horizontal swipe moves between, in street order (left to right): Village, Base,
 * Forest, Giant Tree. Page dots above the nav show where you are (HudScene).
 */
export const WORLDS = ['city', 'map', 'forest', 'giant'];
export const WORLD_LABELS: Record<string, string> = { city: 'Village', map: 'Base', forest: 'Forest', giant: 'Giant Tree' };

/** Building screens in street order: the ‹ › arrows in a building step through these. */
export const BUILDING_ORDER = ['forest', 'sawmill', 'workshop', 'warehouse', 'giant'];
