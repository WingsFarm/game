import Phaser from 'phaser';
import { TEXT_STYLE } from './visuals';

/** All UI text goes through here so it can be swapped for BitmapText in one place. */
export function createText(scene: Phaser.Scene, x: number, y: number, text: string, color?: string, size?: number) {
  return scene.add.text(x, y, text, { ...TEXT_STYLE, ...(color ? { color } : {}), ...(size ? { fontSize: `${size}px` } : {}) });
}
