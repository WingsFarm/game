import Phaser from 'phaser';
import { VisualDef } from './visuals';

/** The only display types game views deal with. Add Phaser.GameObjects.Sprite when using art. */
export type VisualObject = Phaser.GameObjects.Arc | Phaser.GameObjects.Rectangle;

/** Create a game object from a visual def, bottom-centered at (x, y). */
export function createVisual(scene: Phaser.Scene, def: VisualDef, x: number, y: number): VisualObject {
  const obj =
    def.kind === 'circle'
      ? scene.add.circle(x, y, def.radius, def.color)
      : scene.add.rectangle(x, y, def.w, def.h, def.color);
  return obj.setOrigin(0.5, 1);
}
