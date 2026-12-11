import Phaser from 'phaser';
import { RESOURCE_BY_ID, RESOURCES } from '../../config/resources';
import { createText } from '../text';
import { COLORS, PILE } from '../visuals';

/**
 * A stack of small rectangles (one per item, colored by resource) with a counter above it.
 * This is how bottlenecks show: piles grow where haulers can't keep up. Red counter = full.
 */
export class PileView {
  private items: Phaser.GameObjects.Rectangle[] = [];
  private label: Phaser.GameObjects.Text;

  constructor(scene: Phaser.Scene, private x: number, private baseY: number, private scale = 1) {
    for (let i = 0; i < PILE.maxShown; i++) {
      this.items.push(
        scene.add.rectangle(0, 0, PILE.itemW * scale, PILE.itemH * scale, 0xffffff).setOrigin(0, 1).setVisible(false).setDepth(3),
      );
    }
    this.label = createText(scene, x, 0, '').setOrigin(0.5, 1).setDepth(6);
  }

  update(contents: Record<string, number>, capacity = Infinity) {
    const s = this.scale;
    const width = (PILE.cols * PILE.itemW + (PILE.cols - 1) * PILE.gap) * s;
    const left = Math.round(this.x - width / 2);
    let i = 0;
    let total = 0;
    // Draw in resource config order so piles are stable.
    for (const res of RESOURCES) {
      const n = contents[res.id] ?? 0;
      total += n;
      for (let k = 0; k < n && i < PILE.maxShown; k++, i++) {
        const col = i % PILE.cols;
        const row = Math.floor(i / PILE.cols);
        this.items[i]
          .setPosition(left + col * (PILE.itemW + PILE.gap) * s, this.baseY - row * (PILE.itemH + PILE.gap) * s)
          .setFillStyle(RESOURCE_BY_ID[res.id].color)
          .setVisible(true);
      }
    }
    for (; i < PILE.maxShown; i++) this.items[i].setVisible(false);

    const rows = Math.ceil(Math.min(total, PILE.maxShown) / PILE.cols);
    this.label
      .setVisible(total > 0)
      .setText(String(total))
      .setColor(total >= capacity ? COLORS.full : '#ffffff')
      .setPosition(this.x, this.baseY - rows * (PILE.itemH + PILE.gap) * s - 1);
  }

  destroy() {
    this.items.forEach((r) => r.destroy());
    this.label.destroy();
  }
}
