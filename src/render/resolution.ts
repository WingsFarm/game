import Phaser from 'phaser';
import { RES, SCREEN } from '../config/screens';

/**
 * Layout vs render pixels. Scenes are laid out in 360x640 layout px; the canvas has RES (1.5) render
 * px per layout px. UI kit + font art is drawn at render density (shown at 1/RES), sprites and props
 * at a whole number of render px per art px (see crispScale), so every art pixel is a whole number
 * of canvas pixels.
 */

/** Zoom a scene's main camera so layout px map to render px. Screen scenes add their viewport. */
export function layoutCamera(cam: Phaser.Cameras.Scene2D.Camera, view = { y: 0, h: SCREEN.height }) {
  cam.setViewport(0, view.y * RES, SCREEN.width * RES, view.h * RES);
  cam.setZoom(RES);
  // Zoom is around the viewport center: put the layout's top-left at the viewport's top-left.
  cam.centerOn(SCREEN.width / 2, view.h / 2);
  return cam;
}

/** Pointer position in layout px (screen space, not scrolled). */
export const layoutPoint = (p: Phaser.Input.Pointer) => ({ x: p.x / RES, y: p.y / RES });

/** Nearest scale to `s` that shows each art pixel as a whole number of render px (1 -> 4/3, 2 -> 2). */
export const crispScale = (s: number) => Math.max(1, Math.round(s * RES)) / RES;
