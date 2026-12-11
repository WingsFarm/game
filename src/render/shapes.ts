import Phaser from 'phaser';
import { VisualDef } from './visuals';

/** The only display types game views deal with. */
export type VisualObject =
  | Phaser.GameObjects.Arc
  | Phaser.GameObjects.Ellipse
  | Phaser.GameObjects.Rectangle
  | Phaser.GameObjects.Sprite;

/** Create a game object from a visual def, bottom-centered at (x, y). */
export function createVisual(scene: Phaser.Scene, def: VisualDef, x: number, y: number): VisualObject {
  if (def.kind === 'sprite') return scene.add.sprite(x, y, def.key, def.frame).setOrigin(0.5, def.originY ?? 1);
  let obj: VisualObject;
  if (def.kind === 'circle') obj = scene.add.circle(x, y, def.radius, def.color);
  else if (def.kind === 'ellipse') obj = scene.add.ellipse(x, y, def.w, def.h, def.color);
  else obj = scene.add.rectangle(x, y, def.w, def.h, def.color);
  return obj.setOrigin(0.5, 1);
}
