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

/** World bounds of an object -> screen layout px through its scene's main camera. */
function screenRect(obj: Bounded): Rect | null {
  const scene = obj.scene;
  if (typeof obj.getBounds !== 'function' || !obj.active || !scene || !scene.sys.isActive() || (obj as unknown as { visible?: boolean }).visible === false) return null;
  const cam = scene.cameras.main;
  const b = obj.getBounds();
  const z = cam.zoom;
  const wv = cam.worldView;
  const x = (cam.x + (b.x - wv.x) * z) / RES;
  const y = (cam.y + (b.y - wv.y) * z) / RES;
  return { x, y, w: (b.width * z) / RES, h: (b.height * z) / RES };
}

export function anchorRect(id: string): Rect | null {
  const e = anchors.get(id);
  if (!e) return null;
  if ('fn' in e) return e.fn();
  return screenRect(e.obj);
}
