import Phaser from 'phaser';
import { nine, resizeNine, UI_DENSITY, useArt } from '../ui/skin';
import { BAR_FILLS, BarFill, COLORS } from '../visuals';

/**
 * Small horizontal bar, centered on x, top at y: UI kit frame + fill, or flat rectangles.
 * Art mode works in art px (the kit's 8px frame around a 6px trough) so every bar is the same
 * crisp height whatever its layout height; `height` only sizes the placeholder.
 */
export class ProgressBar {
  private bg: Phaser.GameObjects.Rectangle | Phaser.GameObjects.NineSlice;
  private fill: Phaser.GameObjects.Rectangle | Phaser.GameObjects.NineSlice;
  private kind: BarFill;
  private art: boolean;

  constructor(scene: Phaser.Scene, private width: number, private height: number, fill: BarFill = 'work') {
    this.kind = fill;
    this.art = useArt(scene);
    if (this.art) {
      const px = 1 / UI_DENSITY; // one art px in layout px
      this.bg = nine(scene, 0, 0, width + 2 * px, 8 * px, 'ui_progress_frame');
      this.fill = nine(scene, 0, 0, width, 6 * px, BAR_FILLS[fill].frame);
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
    const p = Phaser.Math.Clamp(progress, 0, 1);
    const left = Math.round(x - this.width / 2);
    const top = Math.round(y);
    if (this.art) {
      const px = 1 / UI_DENSITY;
      this.bg.setPosition(left - px, top - px).setVisible(visible).setDepth(depth);
      const w = Math.round(this.width * UI_DENSITY * p); // art px
      // The fill has 1-2px end caps: below 3px there is nothing to draw.
      this.fill.setPosition(left, top).setVisible(visible && w >= 3).setDepth(depth + 0.1);
      if (w >= 3) resizeNine(this.fill as Phaser.GameObjects.NineSlice, w * px, 6 * px);
      return;
    }
    this.bg.setPosition(left - 1, top - 1).setVisible(visible).setDepth(depth);
    const w = Math.round(this.width * p);
    this.fill.setPosition(left, top).setVisible(visible && w >= 2).setDepth(depth + 0.1);
    if (w >= 2 && w !== this.fill.width) this.fill.setSize(w, this.height);
  }

  destroy() {
    this.bg.destroy();
    this.fill.destroy();
  }
}
