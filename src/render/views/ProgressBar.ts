import Phaser from 'phaser';
import { COLORS } from '../visuals';

/** Small horizontal bar, centered on x, top at y. */
export class ProgressBar {
  private bg: Phaser.GameObjects.Rectangle;
  private fill: Phaser.GameObjects.Rectangle;

  constructor(scene: Phaser.Scene, private width: number, height: number, fillColor: number = COLORS.workFill) {
    this.bg = scene.add.rectangle(0, 0, width + 2, height + 2, COLORS.barBg).setOrigin(0, 0);
    this.fill = scene.add.rectangle(0, 0, width, height, fillColor).setOrigin(0, 0);
  }

  update(x: number, y: number, progress: number, visible: boolean, depth: number, fillColor?: number) {
    if (fillColor !== undefined) this.fill.setFillStyle(fillColor);
    const left = Math.round(x - this.width / 2);
    this.bg.setPosition(left - 1, Math.round(y) - 1).setVisible(visible).setDepth(depth);
    this.fill.setPosition(left, Math.round(y)).setVisible(visible).setDepth(depth + 0.1);
    const w = Math.round(this.width * Phaser.Math.Clamp(progress, 0, 1));
    if (w !== this.fill.width) this.fill.setSize(w, this.fill.height);
  }

  destroy() {
    this.bg.destroy();
    this.fill.destroy();
  }
}
