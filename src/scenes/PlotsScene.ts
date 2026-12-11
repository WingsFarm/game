import { PLOT_SLOTS } from '../config/layout';
import { SCREEN } from '../config/screens';
import { TREES } from '../config/trees';
import { tapPlot } from '../core/actions';
import { Phase, WorkerState } from '../core/types';
import { createText } from '../render/text';
import { PLOT_LOGS_DX, PLOT_STAND_DX, PlotView } from '../render/views/PlotView';
import { WorkerSpot } from '../render/views/WorkerView';
import { COLORS } from '../render/visuals';
import { ScreenScene } from './ScreenScene';

const ROWS = [...new Set(PLOT_SLOTS.map((s) => s.y))];
const BOTTOM = Math.max(...ROWS);

/** Forest (any plots building): terraces of tree plots, side view. Tap trees to chop / logs to haul / stumps to replant. */
export class PlotsScene extends ScreenScene {
  private plotViews = new Map<number, PlotView>();

  constructor(private building: string) {
    super(building);
  }

  create() {
    this.plotViews = new Map();
    super.create();
  }

  protected build() {
    const W = SCREEN.width;
    this.add.ellipse(90, 150, 300, 160, COLORS.hill).setAlpha(0.6);
    this.add.ellipse(300, 130, 260, 150, COLORS.hill).setAlpha(0.6);
    // Terraces: back rows stand on meadow, the front row on dirt.
    ROWS.forEach((y, i) => {
      const last = i === ROWS.length - 1;
      this.add.rectangle(0, y, W, 5, COLORS.grass).setOrigin(0, 0);
      this.add.rectangle(0, y + 5, W, (last ? SCREEN.view.h : ROWS[i + 1]) - y - 5, last ? COLORS.dirt : COLORS.meadow).setOrigin(0, 0);
    });
    for (const s of PLOT_SLOTS) this.add.rectangle(s.x, s.y + 1, 30, 4, 0x4a3220).setOrigin(0.5, 0);
    createText(this, 8, 8, 'Tap a tree to chop\nTap logs to haul\nTap a stump to replant', '#20303a', 9);
  }

  protected refresh() {
    const { state } = this.ctx;
    const alive = new Set<number>();
    for (const plot of state.plots) {
      if (TREES[plot.tree].building !== this.building) continue;
      alive.add(plot.id);
      let view = this.plotViews.get(plot.id);
      if (!view) this.plotViews.set(plot.id, (view = new PlotView(this, plot, (id) => tapPlot(state, id))));
      view.update(plot);
    }
    for (const [id, view] of this.plotViews) {
      if (!alive.has(id)) {
        view.destroy();
        this.plotViews.delete(id);
      }
    }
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
