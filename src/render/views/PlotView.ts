import Phaser from 'phaser';
import { PLOT_SLOTS, TREE_SCALE, INSIDE_SCALE } from '../../config/layout';
import { GROWN, STUMP, TREE_STAGES, TREES } from '../../config/trees';
import { PlotTap } from '../../core/actions';
import { chopProgress, growthProgress } from '../../core/systems/treeSystem';
import { PlotState } from '../../core/types';
import { createGroup } from '../shapes';
import { createText } from '../text';
import { onTap } from '../ui/input';
import { COLORS, FALLEN_VISUAL, STUMP_VISUAL, TREE_VISUALS } from '../visuals';
import { PileView } from './PileView';
import { ProgressBar } from './ProgressBar';

const FALL_MS = 450;
const LIE_MS = 700;
/** Logs lie this far right of the tree; workers stand this far left (forest coordinates). */
export const PLOT_LOGS_DX = 22;
export const PLOT_STAND_DX = -24;

/** One tree plot in the forest: tree (or stump), logs on the ground, progress bar, tap target. */
export class PlotView {
  private tree: Phaser.GameObjects.Container | null = null;
  private shownStage: number | null = null;
  private shownFalls: number | null = null;
  private logs: PileView;
  private bar: ProgressBar;
  private hit: Phaser.GameObjects.Zone;
  /** Logs appear once the falling tree has landed. */
  private hideLogsUntil = 0;
  private x: number;
  private y: number;

  constructor(private scene: Phaser.Scene, plot: PlotState, onTapPlot: (plotId: number) => PlotTap) {
    ({ x: this.x, y: this.y } = PLOT_SLOTS[plot.slot]);
    this.logs = new PileView(scene, this.x + PLOT_LOGS_DX, this.y, INSIDE_SCALE);
    this.bar = new ProgressBar(scene, 30, 3);
    this.hit = scene.add.zone(this.x, this.y - 50, 52, 104);
    onTap(this.hit, () => {
      const result = onTapPlot(plot.id);
      if (result === 'chop' || result === 'replant') this.shake();
      if (result === 'full') this.note('Storage full');
    });
  }

  update(plot: PlotState) {
    if (this.shownFalls !== null && plot.falls > this.shownFalls) this.playFall(plot);
    this.shownFalls = plot.falls;

    if (plot.stage !== this.shownStage) {
      this.tree?.destroy();
      const parts = plot.stage === STUMP ? STUMP_VISUAL : TREE_VISUALS[plot.tree][TREE_STAGES[plot.stage]];
      this.tree = createGroup(this.scene, parts, this.x, this.y, TREE_SCALE).setDepth(1);
      this.shownStage = plot.stage;
    }

    const showLogs = this.scene.time.now >= this.hideLogsUntil;
    this.logs.update(showLogs ? { [TREES[plot.tree].log]: plot.logs } : {});

    const barY = this.y - 104;
    if (plot.stage === GROWN && plot.chop > 0) this.bar.update(this.x, barY, chopProgress(plot), true, 10, COLORS.chopFill);
    else if (plot.stage >= 0 && plot.stage < GROWN) this.bar.update(this.x, barY, growthProgress(plot), true, 10, COLORS.growFill);
    else if (plot.stage === STUMP && plot.replant > 0) this.bar.update(this.x, barY, plot.replant, true, 10, COLORS.replantFill);
    else this.bar.update(this.x, barY, 0, false, 10);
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
    const falling = createGroup(this.scene, TREE_VISUALS[plot.tree].grown, this.x, this.y, TREE_SCALE).setDepth(1.5);
    this.hideLogsUntil = this.scene.time.now + FALL_MS + LIE_MS;
    this.scene.tweens.add({
      targets: falling,
      angle: 90,
      duration: FALL_MS,
      ease: 'Quad.easeIn',
      onComplete: () => {
        falling.destroy();
        const lying = createGroup(this.scene, FALLEN_VISUAL, this.x, this.y, TREE_SCALE / 1.5).setDepth(1.5);
        this.scene.tweens.add({ targets: lying, alpha: 0, delay: LIE_MS - 200, duration: 200, onComplete: () => lying.destroy() });
      },
    });
  }

  destroy() {
    this.tree?.destroy();
    this.logs.destroy();
    this.bar.destroy();
    this.hit.destroy();
  }
}
