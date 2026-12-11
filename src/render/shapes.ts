import Phaser from 'phaser';
import { VisualDef } from './visuals';

/** The only display types game views deal with. */
export type VisualObject =
  | Phaser.GameObjects.Arc
  | Phaser.GameObjects.Ellipse
  | Phaser.GameObjects.Rectangle
  | Phaser.GameObjects.Sprite;

/** Create a game object from a visual def, bottom-centered at (x, y) plus the def's offset. */
export function createVisual(scene: Phaser.Scene, def: VisualDef, x: number, y: number): VisualObject {
  x += def.dx ?? 0;
  y += def.dy ?? 0;
  if (def.kind === 'sprite') return scene.add.sprite(x, y, def.key, def.frame).setOrigin(0.5, def.originY ?? 1);
  let obj: VisualObject;
  if (def.kind === 'circle') obj = scene.add.circle(x, y, def.radius, def.color);
  else if (def.kind === 'ellipse') obj = scene.add.ellipse(x, y, def.w, def.h, def.color);
  else obj = scene.add.rectangle(x, y, def.w, def.h, def.color);
  return obj.setOrigin(0.5, 1);
}

/** Multi-part visual as a Container anchored at (x, y): rotate/shake/scale it as one piece. */
export function createGroup(scene: Phaser.Scene, parts: VisualDef[], x: number, y: number, scale = 1): Phaser.GameObjects.Container {
  const container = scene.add.container(x, y);
  for (const part of parts) container.add(createVisual(scene, part, 0, 0));
  return container.setScale(scale);
}
