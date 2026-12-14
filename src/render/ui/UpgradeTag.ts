import Phaser from 'phaser';
import { createText } from '../text';
import { onTap } from './input';
import { icon, useArt } from './skin';

const R = 8;

/**
 * Small round ⬆ button next to something on screen (the cart, a plot, a station): opens that thing's
 * upgrades. A red dot shows while one of them is affordable. Position is its center (layout px).
 */
export class UpgradeTag {
  readonly root: Phaser.GameObjects.Container;
  private dot: Phaser.GameObjects.Arc;
  private badge = false;

  constructor(private scene: Phaser.Scene, x: number, y: number, depth: number, onOpen: () => void) {
    const g = scene.add.graphics();
    g.fillStyle(0x21101b, 1).fillCircle(0, 0.5, R + 1);
    g.fillStyle(0x5e9e3a, 1).fillCircle(0, 0, R);
    g.fillStyle(0x7ed957, 1).fillCircle(-1, -1, R - 3);
    g.fillStyle(0x5e9e3a, 1).fillCircle(0, 0.5, R - 4);
    const arrow = useArt(scene) ? icon(scene, 0, 0, 'icon_upgrade').setScale(0.75) : createText(scene, 0, 0, '^', '#ffffff', 8).setOrigin(0.5, 0.5);
    this.dot = scene.add.circle(R - 1, -R + 1, 3, 0xd9452b).setStrokeStyle(1, 0x21101b).setVisible(false);
    this.root = scene.add.container(x, y, [g, arrow, this.dot]).setDepth(depth);
    // Tap target bigger than the drawing (thumb-sized).
    const hit = scene.add.zone(0, 0, 28, 28);
    this.root.add(hit);
    onTap(hit, () => this.root.visible && onOpen());
  }

  setPosition(x: number, y: number) {
    this.root.setPosition(Math.round(x), Math.round(y));
    return this;
  }

  setVisible(v: boolean) {
    this.root.setVisible(v);
    return this;
  }

  /** Red dot: an upgrade here is affordable. Pops when it appears. */
  setBadge(on: boolean) {
    if (on === this.badge) return;
    this.badge = on;
    this.dot.setVisible(on);
    if (on) this.scene.tweens.add({ targets: this.dot, scale: { from: 1.8, to: 1 }, duration: 260, ease: 'Back.easeOut' });
  }

  destroy() {
    this.root.destroy();
  }
}
