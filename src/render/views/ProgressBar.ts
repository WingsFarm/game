import Phaser from 'phaser';
import { nine, useArt } from '../ui/skin';
import { BAR_FILLS, BarFill, COLORS } from '../visuals';

/** Small horizontal bar, centered on x, top at y: UI kit frame + fill, or flat rectangles. */
export class ProgressBar {
  private bg: Phaser.GameObjects.Rectangle | Phaser.GameObjects.NineSlice;
  private fill: Phaser.GameObjects.Rectangle | Phaser.GameObjects.NineSlice;
  private kind: BarFill;

  constructor(scene: Phaser.Scene, private width: number, private height: number, fill: BarFill = 'work') {
    this.kind = fill;
    if (useArt(scene)) {
      this.bg = nine(scene, 0, 0, width + 2, height + 2, 'ui_progress_frame');
      this.fill = nine(scene, 0, 0, width, height, BAR_FILLS[fill].frame);
    } else {
      this.bg = scene.add.rectangle(0, 0, width + 2, height + 2, COLORS.barBg).setOrigin(0, 0);
      this.fill = scene.add.rectangle(0, 0, width, height, BAR_FILLS[fill].color).setOrigin(0, 0);
    }
  }

  update(x: number, y: number, progress: number, visible: boolean, depth: number, fill?: BarFill) {
    if (fill !== undefined && fill !== this.kind) {
      this.kind = fill;
      if (this.fill instanceof Phaser.GameObjects.NineSlice) this.fill.setFrame(BAR_FILLS[fill].frame, false);
      else this.fill.setFillStyle(BAR_FILLS[fill].color);
    }
    const left = Math.round(x - this.width / 2);
    this.bg.setPosition(left - 1, Math.round(y) - 1).setVisible(visible).setDepth(depth);
    const w = Math.round(this.width * Phaser.Math.Clamp(progress, 0, 1));
    // The kit's fill has 1px end caps: below 2px there is nothing to draw.
    this.fill.setPosition(left, Math.round(y)).setVisible(visible && w >= 2).setDepth(depth + 0.1);
    if (w >= 2 && w !== this.fill.width) this.fill.setSize(w, this.height);
  }

  destroy() {
    this.bg.destroy();
    this.fill.destroy();
  }
}
