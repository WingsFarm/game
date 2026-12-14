import { anchor } from '../anchors';
import Phaser from 'phaser';
import { FOREST, INSIDE_SCALE } from '../../config/layout';
import { TreeDef } from '../../config/trees';
import { storageCap } from '../../core/storage';
import { GameState } from '../../core/types';
import { createText, UIText } from '../text';
import { PAPER_TEXT, PROPS_ATLAS, useProps } from '../ui/skin';
import { COLORS, FOREST_ART, TREE_ART } from '../visuals';

const S = INSIDE_SCALE;
/** Pyramid rows, bottom up: 5 + 4 + 3 + 2 + 1 logs. */
const ROWS = [5, 4, 3, 2, 1];
const MAX = ROWS.reduce((a, b) => a + b, 0);
/** Log spacing in a row (logs overlap a little) and row height. */
const STEP_X = 18;
const STEP_Y = 7;

/**
 * The forest's log pile (right side, toward the sawmill): logs stacked sideways in rows, sized by the
 * logs in the warehouse against its capacity, mixed by species. A sign shows the count, FULL at the cap.
 */
export class LogPileView {
  private logs: Phaser.GameObjects.Image[] = [];
  private signText: UIText;
  private key = '';

  constructor(private scene: Phaser.Scene, private trees: TreeDef[]) {
    const { pileX, pileY, cartX, signX } = FOREST;
    const props = useProps(scene);
    if (props) {
      anchor('forest:cart', scene.add.image(cartX, pileY + 1, PROPS_ATLAS.key, FOREST_ART.cart).setOrigin(0.5, 1).setScale(S).setDepth(2.4));
      scene.add.image(signX, pileY + 1, PROPS_ATLAS.key, FOREST_ART.sign).setOrigin(0.5, 1).setScale(S).setDepth(2.4);
    } else scene.add.rectangle(signX, pileY - 10, 36, 18, 0xa8703c).setOrigin(0.5, 1).setDepth(2.4);
    this.signText = createText(scene, signX, pileY - 18, '', undefined, 8).setOrigin(0.5, 0.5).setDepth(2.5);
    // Placeholder mode: the sign count only.
    if (props) ROWS.forEach((n, r) => {
      for (let j = 0; j < n; j++) {
        const x = pileX + r * (STEP_X / 2) + j * STEP_X;
        const y = pileY + 1 - r * STEP_Y;
        this.logs.push(scene.add.image(x, y, PROPS_ATLAS.key, TREE_ART.pine.log).setOrigin(0, 1).setScale(S).setDepth(2.5 + r * 0.01).setVisible(false).setData('y', y));
      }
    });
  }

  /** Top of the pile (where flying logs land). */
  landing(): { x: number; y: number } {
    const shown = this.logs.filter((l) => l.visible);
    const top = shown[shown.length - 1] ?? this.logs[0];
    return top ? { x: top.x + 12, y: (top.getData('y') as number) - STEP_Y } : { x: FOREST.pileX + 40, y: FOREST.pileY - 10 };
  }

  update(state: GameState) {
    // Log kinds in play: in stock or growing somewhere.
    const kinds = this.trees.filter((t) => (state.stock[t.log] ?? 0) > 0 || state.plots.some((p) => p.tree === t.id));
    let total = 0;
    let cap = 0;
    let full = false;
    for (const t of kinds) {
      const n = state.stock[t.log] ?? 0;
      const c = storageCap(state, t.log);
      total += n;
      cap += c;
      if (n >= c) full = true;
    }
    const shown = total <= 0 ? 0 : Math.min(MAX, Math.max(1, Math.round((MAX * total) / Math.max(1, cap))));
    // Each species gets its share of the shown logs (rounded, the rest to the last one).
    const frames: string[] = [];
    let left = shown;
    kinds.forEach((t, i) => {
      const n = state.stock[t.log] ?? 0;
      const k = i === kinds.length - 1 ? left : Math.min(left, Math.round((shown * n) / Math.max(1, total)));
      for (let j = 0; j < k; j++) frames.push(TREE_ART[t.id]?.log ?? TREE_ART.pine.log);
      left -= k;
    });
    const key = `${frames.join()}|${total}|${full}`;
    if (key === this.key) return;
    const grew = frames.length > this.logs.filter((l) => l.visible).length && this.key !== '';
    this.key = key;
    this.logs.forEach((img, i) => {
      img.setVisible(i < frames.length);
      if (i < frames.length) img.setFrame(frames[i]);
    });
    const top = this.logs[frames.length - 1];
    if (grew && top) {
      const y = top.getData('y') as number;
      this.scene.tweens.killTweensOf(top);
      this.scene.tweens.add({ targets: top, y: { from: y - 6, to: y }, duration: 220, ease: 'Bounce.easeOut' });
    }
    this.signText.setText(full ? 'FULL' : String(total)).setColor(full ? COLORS.full : PAPER_TEXT.title);
  }
}
