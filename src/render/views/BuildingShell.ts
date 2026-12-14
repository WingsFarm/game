import Phaser from 'phaser';
import { INSIDE_SCALE } from '../../config/layout';
import { SCREEN } from '../../config/screens';
import { createText } from '../text';
import { PROPS_ATLAS } from '../ui/skin';
import { COLORS } from '../visuals';

/**
 * Pieces of the pixel-art building cutaway shared by every building screen (processors, warehouse):
 * tiled props, the sky behind the building and the gable roof with its name board.
 */

/** A props-atlas tile repeated over a screen rect (tiles are in art px, drawn at INSIDE_SCALE). */
export function propTile(scene: Phaser.Scene, x: number, y: number, w: number, h: number, frame: string, depth = 0) {
  const S = INSIDE_SCALE;
  return scene.add.tileSprite(x, y, Math.ceil(w / S), Math.ceil(h / S), PROPS_ATLAS.key, frame).setOrigin(0, 0).setScale(S).setDepth(depth);
}

/** A props-atlas image at INSIDE_SCALE. */
export function propImage(scene: Phaser.Scene, x: number, y: number, frame: string) {
  return scene.add.image(x, y, PROPS_ATLAS.key, frame).setScale(INSIDE_SCALE);
}

/** Sky behind the building whose roof starts at `top`: hills, a row of far pines, drifting clouds (returned, for WorldSky). */
export function buildingSky(scene: Phaser.Scene, art: { clouds: string[]; farTree: string }, top: number): Phaser.GameObjects.Image[] {
  const hillY = top - 10;
  scene.add.ellipse(40, hillY + 40, 240, 110, COLORS.hill);
  scene.add.ellipse(320, hillY + 46, 260, 120, COLORS.hill);
  for (let i = 0; i < 9; i++) {
    const x = 10 + i * 42 + (i % 2) * 9;
    propImage(scene, x, hillY + (i % 3) * 4 + 6, art.farTree).setOrigin(0.5, 1);
  }
  const clouds: [number, number, number][] = [
    [70, 64, 0],
    [250, 40, 1],
    [300, 118, 0],
    [130, 150, 1],
  ];
  return clouds.map(([x, y, k], i) => {
    const c = propImage(scene, x, y, art.clouds[k % art.clouds.length]);
    scene.tweens.add({ targets: c, x: x + 14, duration: 7000 + i * 1300, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    return c;
  });
}

/** Gable roof sitting on `top` with the building's name on a hanging board. */
export function gableRoof(scene: Phaser.Scene, roof: string, sign: string, name: string, top: number) {
  const W = SCREEN.width;
  const S = INSIDE_SCALE;
  propImage(scene, W / 2, top + 2, roof).setOrigin(0.5, 1).setDepth(1);
  const label = createText(scene, W / 2, top - 22, name.toUpperCase()).setOrigin(0.5, 0.5).setScale(S).setDepth(3);
  const textW = label.width / label.scaleX; // art px
  const signW = Math.ceil(textW / 2) * 2 + 10;
  scene.add.nineslice(W / 2, top - 22, PROPS_ATLAS.key, sign, signW, 12, 4, 4, 4, 4).setScale(S).setDepth(2);
}
