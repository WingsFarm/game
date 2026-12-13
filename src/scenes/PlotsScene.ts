import Phaser from 'phaser';
import { INSIDE_SCALE, PLOT_SLOTS } from '../config/layout';
import { SCREEN } from '../config/screens';
import { TREES } from '../config/trees';
import { UPGRADES } from '../config/upgrades';
import { tapPlot } from '../core/actions';
import { buyUpgrade, canBuy, getCost, isMaxed } from '../core/systems/upgradeSystem';
import { Phase, WorkerState } from '../core/types';
import { createText, UIText } from '../render/text';
import { Button, makeButton } from '../render/ui/Button';
import { isBlocked } from '../render/ui/input';
import { nine, PAPER_TEXT, PROPS_ATLAS, useArt, useProps } from '../render/ui/skin';
import { buildingSky, propImage, propTile } from '../render/views/BuildingShell';
import { PLOT_LOGS_DX, PLOT_STAND_DX, PlotView } from '../render/views/PlotView';
import { WorkerSpot } from '../render/views/WorkerView';
import { COLORS, FOREST_ART } from '../render/visuals';
import { ScreenScene } from './ScreenScene';

const ROWS = [...new Set(PLOT_SLOTS.map((s) => s.y))];
const BOTTOM = Math.max(...ROWS);
const S = INSIDE_SCALE;

/**
 * Forest (any plots building): two terraces of plot beds, side view. Tap a tree to chop, its logs to
 * haul, a stump to replant; tap the name tag under a plot to pick which tree grows there. The next
 * empty bed has the "New plot" button (like a processor's next station slot).
 */
export class PlotsScene extends ScreenScene {
  private plotViews = new Map<number, PlotView>();
  /** Bed image per slot: tilled soil once planted, a dashed outline while empty. */
  private beds: (Phaser.GameObjects.Image | Phaser.GameObjects.Rectangle)[] = [];
  /** "New plot" + price, per bed; only the next empty bed shows it. */
  private slotBuy: { title: UIText; button: Button }[] = [];
  private props = false;

  constructor(private building: string) {
    super(building);
  }

  create() {
    this.plotViews = new Map();
    this.beds = [];
    this.slotBuy = [];
    super.create();
  }

  protected build() {
    const W = SCREEN.width;
    this.props = useProps(this);
    if (this.props) buildingSky(this, FOREST_ART, ROWS[0] - 60);
    else {
      this.add.ellipse(90, 150, 300, 160, COLORS.hill).setAlpha(0.6);
      this.add.ellipse(300, 130, 260, 150, COLORS.hill).setAlpha(0.6);
    }
    // Terraces: back rows stand on meadow, the front row on soil, a grass edge on top of each.
    ROWS.forEach((y, i) => {
      const last = i === ROWS.length - 1;
      const bottom = last ? SCREEN.view.h : ROWS[i + 1];
      if (this.props) {
        propTile(this, 0, y + 6, W, bottom - y - 6, last ? FOREST_ART.dirt : FOREST_ART.meadow);
        propTile(this, 0, y - 6, W, 12, FOREST_ART.grass, 0.5);
        // Stone face where this terrace drops to the next one.
        if (!last) propTile(this, 0, bottom - 22, W, 16, FOREST_ART.wall, 0.4);
      } else {
        this.add.rectangle(0, y, W, 5, COLORS.grass).setOrigin(0, 0);
        this.add.rectangle(0, y + 5, W, bottom - y - 5, last ? COLORS.dirt : COLORS.meadow).setOrigin(0, 0);
      }
    });
    if (this.props) this.decor();

    // Beds + the buy button for the next empty one.
    PLOT_SLOTS.forEach((s) => {
      this.beds.push(
        this.props
          ? this.add.image(s.x, s.y + 2, PROPS_ATLAS.key, FOREST_ART.bed).setOrigin(0.5, 0.5).setScale(S).setDepth(0.8)
          : this.add.rectangle(s.x, s.y + 1, 30, 4, 0x4a3220).setOrigin(0.5, 0).setDepth(0.8),
      );
    });
    const buy = this.plotUpgrade();
    if (buy) {
      PLOT_SLOTS.forEach((s, i) => {
        const title = createText(this, s.x, s.y - 44, 'New plot').setOrigin(0.5, 0.5).setDepth(3);
        const button = makeButton(this, s.x - 30, s.y - 34, 60, 22, ' ', () => this.buyPlot(buy.id), { icon: 'icon_coins', iconPos: 'left', tapOnRelease: true });
        button.objects.forEach((o) => (o as unknown as Phaser.GameObjects.Components.Depth).setDepth(3));
        this.slotBuy[i] = { title, button };
      });
    }

    // How to play, on a paper note in the corner (the Upgrades button sits top right).
    const hint = createText(this, 12, 10, 'Tap a tree to chop it\nTap its tag to pick the tree', PAPER_TEXT.title, 8).setDepth(20);
    if (useArt(this)) nine(this, 6, 5, Math.ceil(hint.width) + 12, Math.ceil(hint.height) + 10, 'ui_slot').setDepth(19);
    else hint.setColor('#20303a');
  }

  /** Bushes, rocks and flowers between the beds (positions fixed so the forest looks the same each visit). */
  private decor() {
    const items: [string, number, number][] = [
      ['bush', 10, ROWS[0]],
      ['flowers', 70, ROWS[0]],
      ['rock', 180, ROWS[0]],
      ['mushroom', 236, ROWS[0]],
      ['bush', 350, ROWS[0]],
      ['rock', 12, ROWS[1]],
      ['flowers', 124, ROWS[1]],
      ['mushroom', 182, ROWS[1]],
      ['flowers', 292, ROWS[1]],
      ['bush', 352, ROWS[1]],
    ];
    for (const [k, x, y] of items) propImage(this, x, y + 2, FOREST_ART.decor[k]).setOrigin(0.5, 1).setDepth(0.6);
    // Tufts and flowers scattered over the back meadow (fixed spots).
    const meadow: [string, number, number][] = [
      ['tuft', 30, 360], ['flowers', 96, 392], ['tuft', 150, 350], ['tuft', 210, 410], ['flowers', 262, 366], ['tuft', 318, 398],
      ['tuft', 60, 440], ['tuft', 180, 452], ['flowers', 300, 440], ['tuft', 120, 420], ['tuft', 250, 432],
    ];
    for (const [k, x, y] of meadow) propImage(this, x, y, FOREST_ART.decor[k]).setOrigin(0.5, 1).setDepth(0.4);
  }

  /** The addPlot upgrade bought from the next empty bed. */
  private plotUpgrade() {
    return UPGRADES.find((d) => d.slotButton && d.effect.type === 'addPlot' && TREES[d.effect.tree]?.building === this.building);
  }

  private buyPlot(id: string) {
    if (isBlocked(this, this.input.activePointer)) return;
    if (buyUpgrade(this.ctx.state, id)) this.ctx.save();
  }

  protected refresh() {
    const { state } = this.ctx;
    const alive = new Set<number>();
    const used = new Set<number>();
    for (const plot of state.plots) {
      if (TREES[plot.tree].building !== this.building) continue;
      alive.add(plot.id);
      used.add(plot.slot);
      let view = this.plotViews.get(plot.id);
      if (!view)
        this.plotViews.set(
          plot.id,
          (view = new PlotView(this, plot, (id) => tapPlot(state, id), (id) => this.openPlot(id))),
        );
      view.update(plot);
    }
    for (const [id, view] of this.plotViews) {
      if (!alive.has(id)) {
        view.destroy();
        this.plotViews.delete(id);
      }
    }
    // Beds: planted ones are soil, empty ones a faint outline; the next empty one gets the buy button.
    const next = PLOT_SLOTS.findIndex((_, i) => !used.has(i));
    this.beds.forEach((b, i) => {
      if (b instanceof Phaser.GameObjects.Image) {
        b.setFrame(used.has(i) ? FOREST_ART.bed : FOREST_ART.bedEmpty);
        b.setAlpha(used.has(i) || i === next ? 1 : 0.45);
      } else b.setAlpha(used.has(i) ? 1 : 0.3);
    });
    const buy = this.plotUpgrade();
    const canAdd = !!buy && next >= 0 && !isMaxed(state, buy);
    this.slotBuy.forEach((b, i) => {
      const show = canAdd && i === next;
      b.title.setVisible(show);
      b.button.setVisible(show);
      if (!show) return;
      b.button.label.setText(`${getCost(state, buy!)}c`);
      b.button.setEnabled(canBuy(state, buy!));
    });
  }

  private openPlot(plotId: number) {
    this.game.events.emit('ui:plot', plotId);
  }

  protected workerSpot(w: WorkerState, i: number): WorkerSpot | null {
    if (w.at !== this.building) return null;
    const t = w.task;
    const plotId = t?.plotId ?? (t?.from?.kind === 'plot' ? t.from.id : undefined);
    const plot = plotId !== undefined ? this.ctx.state.plots.find((p) => p.id === plotId) : undefined;
    if (plot && w.phase !== Phase.IDLE) {
      const s = PLOT_SLOTS[plot.slot];
      return t?.kind === 'haul' ? { x: s.x + PLOT_LOGS_DX - 14, y: s.y, face: 1 } : { x: s.x + PLOT_STAND_DX, y: s.y, face: 1 };
    }
    return { x: 14 + (i % 8) * 10, y: BOTTOM };
  }

  protected entrySpot() {
    return { x: -12, y: BOTTOM };
  }
}
