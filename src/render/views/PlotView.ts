import { anchor } from '../anchors';
import { BALANCE } from '../../config/balance';
import Phaser from 'phaser';
import { INSIDE_SCALE, PLOT_SLOTS, TREE_SCALE } from '../../config/layout';
import { GROWN, STUMP, TREE_LIST, TREE_STAGES, TREES } from '../../config/trees';
import { PlotTap } from '../../core/actions';
import { chopProgress, growthProgress, lyingLog, plannedTree } from '../../core/systems/treeSystem';
import { PlotState } from '../../core/types';
import { playSfx } from '../../platform/sound';
import { createGroup } from '../shapes';
import { createText, UIText } from '../text';
import { onTap } from '../ui/input';
import { UpgradeTag } from '../ui/UpgradeTag';
import { resourceIcon } from '../ui/rows';
import { icon, PROPS_ATLAS, useProps } from '../ui/skin';
import { COLORS, FALLEN_VISUAL, FOREST_ART, STUMP_VISUAL, TREE_ART, TREE_VISUALS } from '../visuals';
import { ProgressBar } from './ProgressBar';

const S = INSIDE_SCALE;
const FALL_MS = 450;
const LIE_MS = 600;
/** Lying logs: center x right of the stump, and how many are drawn (more = a count above them). */
export const PLOT_LOGS_DX = 24;
const LOGS_SHOWN = 5;
/** Workers chop standing this far left of the trunk. */
export const PLOT_STAND_DX = -24;
/** The stake with the tree icon, left of the bed (only when there is more than one tree to pick). */
const STAKE_DX = -38;
/** Progress bar: on the plot, just under the bed (same height whatever grows there). */
const BAR_DY = 11;
/** Wood chips flying off on each hit (palette: honey, oak, wood). */
const CHIP_COLORS = [0xd49a5c, 0xa8703c, 0x8d5738];
/** Leaves bursting out on a grow tap (light, mid, dark green). */
const LEAF_COLORS = [0x9be36b, 0x7ed957, 0x3e8a2c];

type TreeObj = Phaser.GameObjects.Container | Phaser.GameObjects.Image;

export interface PlotHooks {
  tap(plotId: number): PlotTap;
  /** Open the plot pop-up (pick the tree). */
  open(plotId: number): void;
  /** Tapped logs leave the plot: fly them to the log pile. */
  flyLogs(x: number, y: number, frame: string, n: number): void;
  /** Seconds of growth one tap skips (for the floating "-1s"). */
  growSeconds(): number;
  /** Tap on the logs lying here: into the cart sooner ('skip' = wait shortened, 'load' = one went in). */
  tapLogs(plotId: number): 'skip' | 'load' | null;
  /** The ⬆ beside the plot: tree upgrades sheet. */
  openUpgrades(): void;
}

/** Tree id whose logs are `res` (for the lying-log sprite). */
const treeOfLog = (res: string) => TREE_LIST.find((t) => t.log === res)?.id ?? 'pine';

/**
 * One tree plot: tree (or stump) on its bed, logs lying sideways next to it, a progress bar under the
 * bed and, once several trees are unlocked, a stake with the icon of the tree that grows here. Tap the
 * tree to chop / haul / replant; tap the stake to pick the tree.
 */
export class PlotView {
  private tree: TreeObj | null = null;
  private shown = '';
  private shownFalls: number | null = null;
  private logs: (Phaser.GameObjects.Image | Phaser.GameObjects.Rectangle)[] = [];
  private logCount: UIText;
  private shownLogs = 0;
  private bar: ProgressBar;
  private hit: Phaser.GameObjects.Zone;
  /** Tap target over the lying logs (above the tree's): they go into the cart sooner. */
  private logsHit: Phaser.GameObjects.Zone;
  private up: UpgradeTag;
  private stake: Phaser.GameObjects.Container;
  private stakeKey = '';
  private stakeHit: Phaser.GameObjects.Zone;
  /** Logs appear once the falling tree has landed. */
  private hideLogsUntil = 0;
  /** Set by a tap that hauled: the logs that leave fly to the pile (workers carry theirs). */
  private tapHauled = false;
  /** plot.collected last seen: logs that rolled to the pile on their own fly there too. */
  private seenCollected = -1;
  private hits = 0;
  private x: number;
  private y: number;
  private props: boolean;
  private depth: number;

  constructor(private scene: Phaser.Scene, plot: PlotState, private hooks: PlotHooks) {
    ({ x: this.x, y: this.y } = PLOT_SLOTS[plot.slot]);
    this.props = useProps(scene);
    // Lower rows draw over upper ones.
    this.depth = 1 + this.y / 1000;
    for (let i = 0; i < LOGS_SHOWN; i++) {
      const lx = this.x + PLOT_LOGS_DX - 12 + (i % 2);
      const ly = this.y + 2 - i * 7;
      this.logs.push(
        (this.props
          ? scene.add.image(lx, ly, PROPS_ATLAS.key, TREE_ART.pine.log).setOrigin(0, 1).setScale(S)
          : scene.add.rectangle(lx, ly, 22, 7, 0x8a5a2b).setOrigin(0, 1)
        )
          .setDepth(this.depth + 0.2)
          .setVisible(false),
      );
    }
    this.logCount = createText(scene, this.x + PLOT_LOGS_DX, 0, '', undefined, 8).setOrigin(0.5, 1).setDepth(this.depth + 0.3);
    this.bar = new ProgressBar(scene, 36, 3);
    this.hit = anchor(`plot:${plot.id}`, scene.add.zone(this.x, this.y - 46, 76, 104).setDepth(this.depth));
    onTap(this.hit, () => this.showTap(plot, hooks.tap(plot.id)));
    this.logsHit = scene.add.zone(this.x + PLOT_LOGS_DX - 1, this.y - 14, 34, 44).setDepth(this.depth + 0.45);
    onTap(this.logsHit, () => this.logsTapped(hooks.tapLogs(plot.id)));
    // Right of the progress bar, under the logs.
    this.up = new UpgradeTag(scene, this.x + 32, this.y + 11, this.depth + 0.5, hooks.openUpgrades);
    this.stake = scene.add.container(this.x + STAKE_DX, this.y + 2).setDepth(this.depth - 0.15).setVisible(false);
    this.stakeHit = scene.add.zone(this.x + STAKE_DX, this.y - 16, 44, 44).setDepth(this.depth + 0.5);
    onTap(this.stakeHit, () => this.stake.visible && hooks.open(plot.id));
  }

  /**
   * Sound and effects for a tap's result. Chops come later, when the owner's axe lands (PlotsScene
   * runs the swing and calls this with the hit's result); other taps show at once.
   */
  showTap(plot: PlotState, result: PlotTap) {
    if (result === 'chop') playSfx('chop');
    if (result === 'crit') playSfx('crit');
    if (result === 'fell') playSfx('fall');
    if (result === 'haul') playSfx('collect');
    if (result === 'replant') playSfx('click', { rate: 0.6 });
    if (result === 'replant') this.bounce();
    if (result === 'grow') this.growFx(this.hooks.growSeconds());
    if (result === 'crit') this.critFx();
    if (result === 'haul') this.tapHauled = true;
    if (result === 'full') this.note(plot.logs > 0 ? 'Wait for the cart' : 'Warehouse full');
  }

  update(plot: PlotState, showStake: boolean, upgradeBadge = false) {
    this.up.setBadge(upgradeBadge);
    if (this.shownFalls !== null && plot.falls > this.shownFalls) this.playFall(plot);
    this.shownFalls = plot.falls;

    const key = `${plot.tree}:${plot.stage}`;
    if (key !== this.shown) {
      const first = this.shown === '';
      this.tree?.destroy();
      this.tree = this.makeTree(plot.tree, plot.stage);
      // A sapling / young tree visibly grows into its next stage.
      if (!first && plot.stage >= 0) this.pop(this.tree);
      this.shown = key;
    }

    // One hit effect per unit of chop effort (taps and workers alike).
    const hits = plot.stage === GROWN ? Math.floor(plot.chop) : 0;
    if (hits > this.hits) this.hitFx();
    this.hits = hits;

    this.updateLogs(plot);
    this.updateStake(plot, showStake);

    const barY = this.y + BAR_DY;
    const d = this.depth + 0.4;
    if (plot.stage === GROWN && plot.chop > 0) this.bar.update(this.x, barY, chopProgress(plot), true, d, 'chop');
    else if (plot.stage >= 0 && plot.stage < GROWN) this.bar.update(this.x, barY, growthProgress(plot), true, d, 'grow');
    else if (plot.stage === STUMP && plot.replant > 0) this.bar.update(this.x, barY, plot.replant, true, d, 'replant');
    else this.bar.update(this.x, barY, 0, false, d);
  }

  /** Logs lying sideways in a stack right of the stump; tapped-away or auto-collected logs fly to the pile. */
  private updateLogs(plot: PlotState) {
    const collected = plot.collected ?? 0;
    if (this.seenCollected >= 0 && collected !== this.seenCollected) this.tapHauled = true;
    this.seenCollected = collected;
    const visible = this.scene.time.now >= this.hideLogsUntil;
    const n = visible ? plot.logs : 0;
    const frame = TREE_ART[treeOfLog(lyingLog(plot))]?.log;
    if (n < this.shownLogs && this.tapHauled && frame) {
      const top = Math.min(this.shownLogs, LOGS_SHOWN) - 1;
      this.hooks.flyLogs(this.x + PLOT_LOGS_DX, this.y - top * 7, frame, this.shownLogs - n);
    }
    if (n !== this.shownLogs) this.tapHauled = false;
    this.shownLogs = n;
    this.logs.forEach((img, i) => {
      img.setVisible(i < n);
      if (i < n && frame && img instanceof Phaser.GameObjects.Image && img.frame.name !== frame) img.setFrame(frame);
    });
    if (this.logsHit.input) this.logsHit.input.enabled = n > 0;
    this.logCount
      .setVisible(n > LOGS_SHOWN)
      .setText(String(n))
      .setY(this.y + 2 - LOGS_SHOWN * 7 - 1);
  }

  /** Stake icon: the tree that grows here next. Hidden while there is only one tree to pick. */
  private updateStake(plot: PlotState, show: boolean) {
    this.stake.setVisible(show);
    if (this.stakeHit.input) this.stakeHit.input.enabled = show;
    if (!show) return;
    const next = plannedTree(plot);
    if (next === this.stakeKey) return;
    this.stakeKey = next;
    this.stake.removeAll(true);
    const s = this.scene;
    if (this.props) this.stake.add(s.add.image(0, 0, PROPS_ATLAS.key, FOREST_ART.stake).setOrigin(0.5, 1).setScale(S));
    else this.stake.add(s.add.rectangle(0, 0, 22, 30, 0xf3e2bd).setOrigin(0.5, 1));
    this.stake.add(icon(s, -1, -22, TREE_ART[next]?.icon ?? resourceIcon(TREES[next].log)));
  }

  /** Feedback for a tap on the lying logs: "-2s" (wait shortened) or a hop (one went in). */
  private logsTapped(r: 'skip' | 'load' | null) {
    const s = this.scene;
    if (!r) {
      this.note(this.shownLogs > 0 ? 'Cart is full' : '');
      return;
    }
    playSfx(r === 'load' ? 'collect' : 'click', r === 'load' ? undefined : { rate: 1.4 });
    if (r === 'skip') skipPop(s, this.x + PLOT_LOGS_DX, this.y - 8 - Math.min(this.shownLogs, LOGS_SHOWN) * 7);
    // The stack jumps a little under the tap.
    const shown = this.logs.filter((l) => l.visible);
    s.tweens.killTweensOf(shown);
    shown.forEach((l, i) => {
      l.y = this.y + 2 - i * 7;
      s.tweens.add({ targets: l, y: l.y - 3, duration: 70, yoyo: true, ease: 'Quad.easeOut' });
    });
  }

  /** Pixel-art tree / stump from TREE_ART, or the placeholder shapes. */
  private makeTree(treeId: string, stage: number): TreeObj {
    const art = this.props ? TREE_ART[treeId] : undefined;
    if (art) {
      const frame = stage === STUMP ? art.stump : art.stages[TREE_STAGES[stage]];
      return this.scene.add.image(this.x, this.y + 1, PROPS_ATLAS.key, frame).setOrigin(0.5, 1).setScale(S).setDepth(this.depth);
    }
    const parts = stage === STUMP ? STUMP_VISUAL : TREE_VISUALS[treeId][TREE_STAGES[stage]];
    return createGroup(this.scene, parts, this.x, this.y, TREE_SCALE).setDepth(this.depth);
  }

  /** Grow in from a bit smaller with a little overshoot. */
  private pop(obj: TreeObj) {
    const sx = obj.scaleX;
    obj.setScale(sx * 0.7);
    this.scene.tweens.add({ targets: obj, scaleX: sx, scaleY: sx, duration: 380, ease: 'Back.easeOut' });
  }

  /** Watered: the stump / sapling springs up a little. */
  private bounce() {
    const tree = this.tree;
    if (!tree) return;
    const base = tree instanceof Phaser.GameObjects.Image ? S : TREE_SCALE;
    this.scene.tweens.killTweensOf(tree);
    tree.x = this.x;
    tree.setScale(base);
    this.scene.tweens.add({ targets: tree, scaleY: base * 1.12, scaleX: base * 0.94, duration: 110, yoyo: true, ease: 'Quad.easeOut' });
  }

  /** Small horizontal shake. */
  private shake() {
    const tree = this.tree;
    if (!tree) return;
    this.scene.tweens.killTweensOf(tree);
    tree.x = this.x;
    tree.setScale(tree instanceof Phaser.GameObjects.Image ? S : TREE_SCALE);
    this.scene.tweens.add({ targets: tree, x: this.x + 2, duration: 40, yoyo: true, repeat: 1, onComplete: () => (tree.x = this.x) });
  }

  /** A hit with the axe: shake, wood chips off the trunk, a floating "+1". */
  private hitFx() {
    this.shake();
    const s = this.scene;
    const y0 = this.y - 14;
    for (let i = 0; i < 6; i++) {
      const dir = i % 2 ? 1 : -1;
      const chip = s.add.rectangle(this.x + dir * 4, y0, 3, 3, CHIP_COLORS[i % 3]).setDepth(this.depth + 0.6);
      s.tweens.add({ targets: chip, x: chip.x + dir * (8 + ((i * 7) % 16)), duration: 420, ease: 'Quad.easeOut' });
      s.tweens.add({
        targets: chip,
        y: y0 - 10 - ((i * 5) % 12),
        duration: 200,
        ease: 'Quad.easeOut',
        yoyo: true,
        onComplete: () => chip.destroy(),
      });
    }
    const plus = createText(s, this.x + 14, this.y - 44, '+1').setOrigin(0.5, 1).setDepth(20);
    s.tweens.add({ targets: plus, y: plus.y - 16, alpha: 0, duration: 700, ease: 'Quad.easeOut', onComplete: () => plus.destroy() });
  }

  /** A tap on a growing tree: it springs up, green leaves burst out, a floating "-1s" and a pop. */
  private growFx(seconds: number) {
    const tree = this.tree;
    const s = this.scene;
    if (tree) {
      const base = tree instanceof Phaser.GameObjects.Image ? S : TREE_SCALE;
      s.tweens.killTweensOf(tree);
      tree.x = this.x;
      tree.setScale(base * 1.15, base * 0.85);
      s.tweens.add({ targets: tree, scaleX: base, scaleY: base, duration: 260, ease: 'Back.easeOut' });
    }
    const y0 = this.y - 20;
    for (let i = 0; i < 8; i++) {
      const a = -Math.PI / 2 + ((i - 3.5) / 3.5) * 1.2;
      const leaf = s.add.rectangle(this.x, y0, 3, 3, LEAF_COLORS[i % 3]).setDepth(this.depth + 0.6).setAngle(45);
      const dist = 14 + ((i * 5) % 10);
      s.tweens.add({
        targets: leaf,
        x: this.x + Math.cos(a) * dist,
        y: y0 + Math.sin(a) * dist,
        angle: 225,
        alpha: 0,
        duration: 520,
        ease: 'Quad.easeOut',
        onComplete: () => leaf.destroy(),
      });
    }
    const label = `-${Number.isInteger(seconds) ? seconds : seconds.toFixed(1)}s`;
    const t = createText(s, this.x + 14, this.y - 44, label, '#7ed957').setOrigin(0.5, 1).setDepth(20);
    s.tweens.add({ targets: t, y: t.y - 18, alpha: 0, duration: 750, ease: 'Quad.easeOut', onComplete: () => t.destroy() });
    playSfx('grow');
  }

  /** A chop tap that crit (Shop: Keen Eye): a gold "CRIT!" pops up and the tree jolts. */
  private critFx() {
    const s = this.scene;
    const t = createText(s, this.x - 12, this.y - 60, 'CRIT!', '#ffd54a').setOrigin(0.5, 1).setDepth(20).setScale(1.4);
    s.tweens.add({ targets: t, y: t.y - 20, scale: 1, alpha: 0, duration: 800, ease: 'Quad.easeOut', onComplete: () => t.destroy() });
    const tree = this.tree;
    if (tree) {
      s.tweens.killTweensOf(tree);
      tree.x = this.x;
      s.tweens.add({ targets: tree, x: this.x + 3, duration: 40, yoyo: true, repeat: 2, onComplete: () => (tree.x = this.x) });
    }
  }

  private note(text: string) {
    if (!text) return;
    const t = createText(this.scene, this.x, this.y - 104, text, COLORS.full).setOrigin(0.5, 1).setDepth(20);
    this.scene.tweens.add({ targets: t, y: t.y - 12, alpha: 0, duration: 900, onComplete: () => t.destroy() });
  }

  /** The grown tree tips over to the right, lies as a trunk for a moment, then becomes the logs. */
  private playFall(plot: PlotState) {
    const art = this.props ? TREE_ART[plot.tree] : undefined;
    const d = this.depth + 0.1;
    const falling: TreeObj = art
      ? this.scene.add.image(this.x, this.y + 1, PROPS_ATLAS.key, art.stages.grown).setOrigin(0.5, 1).setScale(S).setDepth(d)
      : createGroup(this.scene, TREE_VISUALS[plot.tree].grown, this.x, this.y, TREE_SCALE).setDepth(d);
    this.hideLogsUntil = this.scene.time.now + FALL_MS + LIE_MS;
    this.scene.tweens.add({
      targets: falling,
      angle: 90,
      duration: FALL_MS,
      ease: 'Quad.easeIn',
      onComplete: () => {
        falling.destroy();
        const lying: TreeObj = art
          ? this.scene.add.image(this.x - 2, this.y + 1, PROPS_ATLAS.key, art.fallen).setOrigin(0, 1).setScale(S).setDepth(d)
          : createGroup(this.scene, FALLEN_VISUAL, this.x, this.y, TREE_SCALE / 1.5).setDepth(d);
        this.scene.tweens.add({ targets: lying, alpha: 0, delay: LIE_MS - 200, duration: 200, onComplete: () => lying.destroy() });
      },
    });
  }

  destroy() {
    this.tree?.destroy();
    this.logs.forEach((l) => l.destroy());
    this.logCount.destroy();
    this.bar.destroy();
    this.hit.destroy();
    this.logsHit.destroy();
    this.up.destroy();
    this.stake.destroy();
    this.stakeHit.destroy();
  }
}

/** Floating "-2s" (BALANCE.forest.tapSkip) where logs or the cart were tapped. */
export function skipPop(scene: Phaser.Scene, x: number, y: number) {
  const t = createText(scene, x, y, `-${BALANCE.forest.tapSkip}s`, '#9fd3f5').setOrigin(0.5, 1).setDepth(20);
  scene.tweens.add({ targets: t, y: y - 16, alpha: 0, duration: 650, ease: 'Quad.easeOut', onComplete: () => t.destroy() });
}
