import Phaser from 'phaser';
import { INSIDE_SCALE, PLOT_SLOTS, TREE_SCALE } from '../../config/layout';
import { GROWN, STUMP, TREE_STAGES, TREES } from '../../config/trees';
import { PlotTap } from '../../core/actions';
import { chopProgress, growthProgress, lyingLog } from '../../core/systems/treeSystem';
import { PlotState } from '../../core/types';
import { createGroup } from '../shapes';
import { createText, UIText } from '../text';
import { onTap } from '../ui/input';
import { resourceIcon } from '../ui/rows';
import { icon, kitImage, nine, PAPER_TEXT, PROPS_ATLAS, useArt, useProps } from '../ui/skin';
import { COLORS, FALLEN_VISUAL, STUMP_VISUAL, TREE_ART, TREE_VISUALS } from '../visuals';
import { PileView } from './PileView';
import { ProgressBar } from './ProgressBar';

const FALL_MS = 450;
const LIE_MS = 700;
/** Logs lie this far right of the tree; workers stand this far left (forest coordinates). */
export const PLOT_LOGS_DX = 22;
export const PLOT_STAND_DX = -24;
/** Tag under the plot (tap = open the plot pop-up): width, height, top below the ground line. */
const TAG_W = 52;
const TAG_H = 16;
const TAG_DY = 9;

type TreeObj = Phaser.GameObjects.Container | Phaser.GameObjects.Image;
const treeIcon = (id: string) => TREE_ART[id]?.icon ?? resourceIcon(TREES[id].log);

/**
 * One tree plot in the forest: tree (or stump), logs on the ground, progress bar, and a name tag under
 * it. Tapping the tree chops / hauls / replants; tapping the tag opens the plot pop-up (pick the tree).
 */
export class PlotView {
  private tree: TreeObj | null = null;
  private shown = '';
  private shownFalls: number | null = null;
  private logs: PileView;
  private bar: ProgressBar;
  private hit: Phaser.GameObjects.Zone;
  private tag: Phaser.GameObjects.Container;
  private tagKey = '';
  private tagHit: Phaser.GameObjects.Zone;
  /** Logs appear once the falling tree has landed. */
  private hideLogsUntil = 0;
  private x: number;
  private y: number;
  private props: boolean;

  constructor(private scene: Phaser.Scene, plot: PlotState, onTapPlot: (plotId: number) => PlotTap, onOpen: (plotId: number) => void) {
    ({ x: this.x, y: this.y } = PLOT_SLOTS[plot.slot]);
    this.props = useProps(scene);
    this.logs = new PileView(scene, this.x + PLOT_LOGS_DX, this.y, INSIDE_SCALE);
    this.bar = new ProgressBar(scene, 30, 3);
    this.hit = scene.add.zone(this.x, this.y - 50, 52, 104);
    onTap(this.hit, () => {
      const result = onTapPlot(plot.id);
      if (result === 'chop' || result === 'replant') this.shake();
      if (result === 'full') this.note(plot.logs > 0 ? 'Haul the logs first' : 'Storage full');
    });
    this.tag = scene.add.container(this.x, this.y + TAG_DY).setDepth(6);
    this.tagHit = onTap(scene.add.zone(this.x, this.y + TAG_DY + TAG_H / 2, TAG_W + 6, TAG_H + 8).setDepth(7), () => onOpen(plot.id));
  }

  update(plot: PlotState) {
    if (this.shownFalls !== null && plot.falls > this.shownFalls) this.playFall(plot);
    this.shownFalls = plot.falls;

    const key = `${plot.tree}:${plot.stage}`;
    if (key !== this.shown) {
      this.tree?.destroy();
      this.tree = this.makeTree(plot.tree, plot.stage);
      this.shown = key;
    }
    this.updateTag(plot);

    const showLogs = this.scene.time.now >= this.hideLogsUntil;
    this.logs.update(showLogs && plot.logs > 0 ? { [lyingLog(plot)]: plot.logs } : {});

    // Just above the tree: saplings and young trees are shorter.
    const barY = this.y - (plot.stage === 0 ? 36 : plot.stage === 1 ? 68 : 104);
    if (plot.stage === GROWN && plot.chop > 0) this.bar.update(this.x, barY, chopProgress(plot), true, 10, 'chop');
    else if (plot.stage >= 0 && plot.stage < GROWN) this.bar.update(this.x, barY, growthProgress(plot), true, 10, 'grow');
    else if (plot.stage === STUMP && plot.replant > 0) this.bar.update(this.x, barY, plot.replant, true, 10, 'replant');
    else this.bar.update(this.x, barY, 0, false, 10);
  }

  /** Pixel-art tree / stump from TREE_ART, or the placeholder shapes. */
  private makeTree(treeId: string, stage: number): TreeObj {
    const art = this.props ? TREE_ART[treeId] : undefined;
    if (art) {
      const frame = stage === STUMP ? art.stump : art.stages[TREE_STAGES[stage]];
      return this.scene.add.image(this.x, this.y + 1, PROPS_ATLAS.key, frame).setOrigin(0.5, 1).setScale(INSIDE_SCALE).setDepth(1);
    }
    const parts = stage === STUMP ? STUMP_VISUAL : TREE_VISUALS[treeId][TREE_STAGES[stage]];
    return createGroup(this.scene, parts, this.x, this.y, TREE_SCALE).setDepth(1);
  }

  /** Name tag: [log icon] Pine, or [pine] > [oak] while another tree is planned for the next replant. */
  private updateTag(plot: PlotState) {
    const key = `${plot.tree}>${plot.plan ?? ''}`;
    if (key === this.tagKey) return;
    this.tagKey = key;
    this.tag.removeAll(true);
    const s = this.scene;
    const art = useArt(s);
    const top = 0;
    const cy = top + TAG_H / 2;
    const parts: Phaser.GameObjects.GameObject[] = [];
    parts.push(art ? nine(s, -TAG_W / 2, top, TAG_W, TAG_H, 'ui_slot') : s.add.rectangle(-TAG_W / 2, top, TAG_W, TAG_H, 0xf3e2bd).setOrigin(0, 0));
    const cur = TREES[plot.tree];
    if (plot.plan && TREES[plot.plan]) {
      const next = TREES[plot.plan];
      if (art) parts.push(icon(s, -14, cy, treeIcon(cur.id)), kitImage(s, 0, cy, 'icon_arrow'), icon(s, 14, cy, treeIcon(next.id)));
      else parts.push(createText(s, 0, cy, `${cur.name[0]}>${next.name}`, PAPER_TEXT.title, 8).setOrigin(0.5, 0.5));
    } else {
      const label: UIText = createText(s, art ? 6 : 0, cy, cur.name, PAPER_TEXT.title, 8).setOrigin(0.5, 0.5);
      if (art) parts.push(icon(s, -TAG_W / 2 + 10, cy, treeIcon(cur.id)));
      parts.push(label);
    }
    this.tag.add(parts);
  }

  /** Small horizontal shake on each hit. */
  private shake() {
    if (!this.tree) return;
    this.scene.tweens.killTweensOf(this.tree);
    this.tree.x = this.x;
    this.scene.tweens.add({ targets: this.tree, x: this.x + 2, duration: 40, yoyo: true, repeat: 1, onComplete: () => this.tree && (this.tree.x = this.x) });
  }

  private note(text: string) {
    const t = createText(this.scene, this.x, this.y - 112, text, COLORS.full).setOrigin(0.5, 1).setDepth(20);
    this.scene.tweens.add({ targets: t, y: t.y - 12, alpha: 0, duration: 900, onComplete: () => t.destroy() });
  }

  /** The grown tree tips over to the right, lies as a trunk for a moment, then becomes the log pile. */
  private playFall(plot: PlotState) {
    const art = this.props ? TREE_ART[plot.tree] : undefined;
    const falling: TreeObj = art
      ? this.scene.add.image(this.x, this.y + 1, PROPS_ATLAS.key, art.stages.grown).setOrigin(0.5, 1).setScale(INSIDE_SCALE).setDepth(1.5)
      : createGroup(this.scene, TREE_VISUALS[plot.tree].grown, this.x, this.y, TREE_SCALE).setDepth(1.5);
    this.hideLogsUntil = this.scene.time.now + FALL_MS + LIE_MS;
    this.scene.tweens.add({
      targets: falling,
      angle: 90,
      duration: FALL_MS,
      ease: 'Quad.easeIn',
      onComplete: () => {
        falling.destroy();
        const lying: TreeObj = art
          ? this.scene.add.image(this.x - 2, this.y + 1, PROPS_ATLAS.key, art.fallen).setOrigin(0, 1).setScale(INSIDE_SCALE).setDepth(1.5)
          : createGroup(this.scene, FALLEN_VISUAL, this.x, this.y, TREE_SCALE / 1.5).setDepth(1.5);
        this.scene.tweens.add({ targets: lying, alpha: 0, delay: LIE_MS - 200, duration: 200, onComplete: () => lying.destroy() });
      },
    });
  }

  destroy() {
    this.tree?.destroy();
    this.logs.destroy();
    this.bar.destroy();
    this.hit.destroy();
    this.tag.destroy();
    this.tagHit.destroy();
  }
}
