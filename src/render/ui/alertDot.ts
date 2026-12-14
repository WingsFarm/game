import Phaser from 'phaser';
import { createText } from '../text';

/** Red attention dot with a "!" that pulses (the Wardrobe, the House on the street). Hidden at first. */
export function makeAlertDot(scene: Phaser.Scene, x: number, y: number, depth: number): Phaser.GameObjects.Container {
  const c = scene.add.container(x, y, [
    scene.add.circle(0, 0, 6, 0xd9452b).setStrokeStyle(1, 0x21101b),
    createText(scene, 0, 0, '!', '#ffffff').setOrigin(0.5, 0.5),
  ]).setDepth(depth).setVisible(false);
  scene.tweens.add({ targets: c, scale: { from: 1, to: 1.25 }, duration: 450, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  return c;
}
