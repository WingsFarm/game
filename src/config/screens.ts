/**
 * Screen layouts per orientation. The game picks one from the window shape and
 * switches live (phone rotation, desktop window resize). Only rendering/UI reads this;
 * the simulation always runs in world coordinates (config/layout.ts).
 */

export type Orientation = 'landscape' | 'portrait';

export interface ScreenLayout {
  orientation: Orientation;
  /** Game (canvas) size in base pixels. */
  width: number;
  height: number;
  topBarHeight: number;
  /**
   * Camera viewport the world is drawn into, and its zoom. The view is anchored to the
   * bottom of the world (ground always visible); drag/scroll pans if the world is wider.
   */
  world: { x: number; y: number; w: number; h: number; zoom: number };
  /** Upgrade panel. docked = always visible (no toggle button). */
  panel: { x: number; y: number; w: number; rowH: number; docked: boolean };
  button: { w: number; h: number };
}

export const SCREENS: Record<Orientation, ScreenLayout> = {
  // PC / tablet / phone held sideways: whole world visible, upgrades as a toggle overlay.
  landscape: {
    orientation: 'landscape',
    width: 640,
    height: 360,
    topBarHeight: 20,
    world: { x: 0, y: 0, w: 640, h: 360, zoom: 1 },
    panel: { x: 4, y: 24, w: 244, rowH: 30, docked: false },
    button: { w: 44, h: 22 },
  },
  // Phone upright: world strip on top (pan sideways), upgrades docked below.
  portrait: {
    orientation: 'portrait',
    width: 360,
    height: 640,
    topBarHeight: 20,
    world: { x: 0, y: 20, w: 360, h: 240, zoom: 1 },
    panel: { x: 4, y: 266, w: 352, rowH: 40, docked: true },
    button: { w: 64, h: 30 },
  },
};

export const pickOrientation = (width: number, height: number): Orientation =>
  height > width ? 'portrait' : 'landscape';
