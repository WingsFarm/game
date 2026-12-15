import Phaser from 'phaser';
import { RES } from '../config/screens';

/**
 * Named tap targets the tutorial overlay points at ("nav:workers", "plot:12", "city:deliver"...).
 * Scenes tag an object (or give a function) under an id; the overlay asks for its rectangle in
 * screen layout px. Objects that are gone or whose scene isn't running resolve to null, so scenes
 * don't need to unregister. One registry for the whole game.
 */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

type Bounded = Phaser.GameObjects.GameObject & { getBounds(): Phaser.Geom.Rectangle };
type Entry = { obj: Bounded } | { fn: () => Rect | null };

const anchors = new Map<string, Entry>();

/** Tag a game object as the target `id` (the latest tag wins). */
export function anchor<T extends Phaser.GameObjects.GameObject>(id: string, obj: T): T {
  anchors.set(id, { obj: obj as unknown as Bounded });
  return obj;
}

/** A target computed on demand (already in screen layout px). */
export function anchorFn(id: string, fn: () => Rect | null) {
  anchors.set(id, { fn });
}

/**
 * The camera that draws an object: the first one it (or a parent container) doesn't ignore. Scrolling
 * sheet lists live off to the side under their own camera (HudScene), not the main one.
 */
function cameraFor(obj: Bounded): Phaser.Cameras.Scene2D.Camera {
  const cams = obj.scene.cameras;
  let filter = 0;
  for (let o: Phaser.GameObjects.GameObject | null = obj; o; o = (o as unknown as { parentContainer: Phaser.GameObjects.GameObject | null }).parentContainer)
    filter |= (o as unknown as { cameraFilter: number }).cameraFilter ?? 0;
  return cams.cameras.find((c) => c.visible && (filter & c.id) === 0) ?? cams.main;
}

/** Visible itself and in every container it sits in (a hidden sheet / bubble hides its buttons). */
function shown(obj: Phaser.GameObjects.GameObject): boolean {
  type Node = { visible?: boolean; parentContainer: Phaser.GameObjects.GameObject | null };
  for (let o: Phaser.GameObjects.GameObject | null = obj; o; o = (o as unknown as Node).parentContainer) {
    if ((o as unknown as Node).visible === false) return false;
  }
  return true;
}

/** World bounds of an object -> screen layout px through the camera that draws it (clipped to its viewport). */
function screenRect(obj: Bounded): Rect | null {
  const scene = obj.scene;
  if (typeof obj.getBounds !== 'function' || !obj.active || !scene || !scene.sys.isActive() || !shown(obj)) return null;
  const cam = cameraFor(obj);
  const b = obj.getBounds();
  const z = cam.zoom;
  const wv = cam.worldView;
  const x0 = Math.max(cam.x, cam.x + (b.x - wv.x) * z);
  const y0 = Math.max(cam.y, cam.y + (b.y - wv.y) * z);
  const x1 = Math.min(cam.x + cam.width, cam.x + (b.right - wv.x) * z);
  const y1 = Math.min(cam.y + cam.height, cam.y + (b.bottom - wv.y) * z);
  if (x1 <= x0 || y1 <= y0) return null; // scrolled out of view
  return { x: x0 / RES, y: y0 / RES, w: (x1 - x0) / RES, h: (y1 - y0) / RES };
}

export function anchorRect(id: string): Rect | null {
  const e = anchors.get(id);
  if (!e) return null;
  if ('fn' in e) return e.fn();
  return screenRect(e.obj);
}
