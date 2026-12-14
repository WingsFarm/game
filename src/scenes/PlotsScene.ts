import { WorldSky } from '../render/views/WorldSky';
import Phaser from 'phaser';
import { FOREST, INSIDE_SCALE, PLOT_SLOTS } from '../config/layout';
import { DESIGN_VIEW_H, SCREEN } from '../config/screens';
import { TREES, treesFor } from '../config/trees';
import { UPGRADES } from '../config/upgrades';
import { growPerTap, tapPlot } from '../core/actions';
import { buyUpgrade, canBuy, costAt, isMaxed } from '../core/systems/upgradeSystem';
import { isTreeLocked } from '../core/unlocks';
import { Phase, WorkerState } from '../core/types';
import { Button, makeButton } from '../render/ui/Button';
import { isBlocked, onTap } from '../render/ui/input';
import { PROPS_ATLAS, useProps } from '../render/ui/skin';
import { propImage, propTile } from '../render/views/BuildingShell';
import { LogPileView } from '../render/views/LogPileView';
import { OwnerView } from '../render/views/OwnerView';
import { PLOT_LOGS_DX, PLOT_STAND_DX, PlotView } from '../render/views/PlotView';
import { WorkerSpot } from '../render/views/WorkerView';
import { COLORS, FOREST_ART } from '../render/visuals';
import { ScreenScene } from './ScreenScene';
import { BushView } from '../render/views/BonusBush';
import { HomeCartView } from '../render/views/CartView';
import { GROWN } from '../config/trees';
import { canFell } from '../core/systems/treeSystem';
import { tapLoad } from '../core/systems/cartLoading';
import { count } from '../core/counters';
import { elementBadge } from '../core/elementUpgrades';
import { productionBlocked } from '../core/storage';
import { PlotTap } from '../core/actions';
import { anchor } from '../render/anchors';
import { EarningsSampler } from '../core/birds';
import { formatBig } from '../core/giant';
import { createText, UIText } from '../render/text';

const S = INSIDE_SCALE;
/** Locked-bed price button. */
const BUY_W = 64;
const BUY_H = 20;

/** "~12m": about how long `short` more coins take at `rate` coins/s ('' when affordable or no income yet). */
function affordLabel(short: number, rate: number): string {
  if (short <= 0 || rate <= 0) return '';
  const s = short / rate;
  if (s < 60) return `~${Math.max(1, Math.ceil(s))}s`;
  if (s < 90 * 60) return `~${Math.ceil(s / 60)}m`;
  if (s < 48 * 3600) return `~${Math.round(s / 3600)}h`;
  return `~${Math.round(s / 86400)}d`;
}

/** Design px of sky cropped off the top of the Forest (see viewTop). */
const FOREST_SKY_CUT = 50;

/**
 * Forest (any plots building), side view: thin sky, hills with small scenery trees, the back terrace
 * (row 2), a stone wall, the front terrace (row 1), the path workers walk along and the log pile with
 * its cart on the right (toward the sawmill). Locked beds show their price on the bed; the next one can
 * be bought. Tap a tree to chop, a stump to replant. Fallen logs roll to the pile on their own
 * (tapping them is quicker).
 */
export class PlotsScene extends ScreenScene {
  private plotViews = new Map<number, PlotView>();
  /** The golden Bonus Bush when it stands in the Forest. */
  private bonusBush: BushView | null = null;
  private beds: Phaser.GameObjects.Image[] = [];
  /** Price per bed (shown on locked beds; only the next one is enabled). */
  private bedBuy: Button[] = [];
  /** Big tap target per bed; enabled only on the next buyable bed (it would swallow taps on trees). */
  private bedZones: Phaser.GameObjects.Zone[] = [];
  /** Under each locked bed's price: about how long until it's affordable at the current income. */
  private bedEta: UIText[] = [];
  private pile!: LogPileView;
  /** The cart on the path: fallen logs roll into it. */
  private cart!: HomeCartView;
  private props = false;
  /** The owner: pops up at the tree the player taps and swings; leaves a while after the last tap. */
  private owner: OwnerView | null = null;
  private ownerIdle = 0;
  /** Scene time a watering stream runs until (see pour). */
  private pourUntil = 0;

  constructor(private building: string) {
    super(building);
  }

  create() {
    this.plotViews = new Map();
    this.beds = [];
    this.bedBuy = [];
    this.bedZones = [];
    this.bedEta = [];
    this.owner = null;
    this.ownerIdle = 0;
    super.create();
  }

  /**
   * The forest shows less sky than its 560 design: the top FOREST_SKY_CUT px are cropped, and a taller
   * phone's extra height goes mostly below (meadow under the log pile), a quarter above (sky).
   */
  protected viewTop() {
    return Math.floor((FOREST_SKY_CUT - (SCREEN.view.h - DESIGN_VIEW_H) / 4) / 2) * 2;
  }

  protected build() {
    this.worldH = this.viewTop() + SCREEN.view.h;
    this.props = useProps(this);
    this.scenery();
    if (this.building === 'forest') this.bonusBush = new BushView(this, this.ctx, 'forest', 186, FOREST.frontY + 40);
    const trees = treesFor(this.building);
    this.pile = new LogPileView(this, trees);
    if (this.building === 'forest') this.cart = new HomeCartView(this, S, { openUpgrades: () => this.game.events.emit('ui:elementUpgrades', 'forest', 'cart') });

    this.owner = new OwnerView(this, 0, 0, S, 5.1).setVisible(false);

    const buy = this.plotUpgrade();
    PLOT_SLOTS.forEach((s, i) => {
      const d = 0.8 + s.y / 1000;
      if (this.props) this.beds.push(this.add.image(s.x, s.y + 2, PROPS_ATLAS.key, FOREST_ART.bedBare).setOrigin(0.5, 0.5).setScale(S).setDepth(d));
      if (!buy) return;
      const b = makeButton(this, s.x - BUY_W / 2, s.y - BUY_H / 2 + 2, BUY_W, BUY_H, ' ', () => this.buyPlot(buy.id), {
        icon: 'icon_coins',
        iconPos: 'left',
        tapOnRelease: true,
        textSize: 9,
      });
      b.objects.forEach((o) => (o as unknown as Phaser.GameObjects.Components.Depth).setDepth(d + 0.5));
      this.bedBuy[i] = b;
      this.bedEta[i] = createText(this, s.x, s.y + BUY_H / 2 + 8, '', '#ffffff', 8).setOrigin(0.5, 0.5).setDepth(d + 0.5);
      // Big tap target over the whole bed (min 44 px): buys when this bed is the next one.
      this.bedZones[i] = onTap(this.add.zone(s.x, s.y - 10, 80, 48).setDepth(d + 0.4), () => this.nextBed() === i && this.buyPlot(buy.id));
    });
  }

  /** Static backdrop: sky band, hills with scenery trees, terraces, wall, path, foreground decor. */
  private scenery() {
    const W = SCREEN.width;
    const H = this.worldH;
    const { backTop, wallTop, pathTop } = FOREST;
    // Sky, light and weather from the global day / weather state (same look as Base). Light over the
    // whole forest under the plot texts (depth 20); rain over everything.
    const clouds: Phaser.GameObjects.Image[] = [];
    this.worldSky = new WorldSky(this, this.ctx, { top: this.viewTop(), horizon: 200, landBottom: H, lightDepth: 8, rainDepth: 8.5, clouds });
    // Hills: a pale far ridge and a nearer one, filled down to the back terrace.
    this.add.ellipse(70, 180, 300, 120, COLORS.hill).setAlpha(0.55);
    this.add.ellipse(300, 170, 280, 130, COLORS.hill).setAlpha(0.55);
    this.add.ellipse(170, 212, 420, 90, COLORS.hill);
    this.add.rectangle(0, 210, W, backTop - 210, COLORS.hill).setOrigin(0, 0);
    if (!this.props) {
      this.add.rectangle(0, backTop, W, H - backTop, COLORS.meadow).setOrigin(0, 0);
      this.add.rectangle(0, pathTop, W, 24, COLORS.dirt).setOrigin(0, 0);
      return;
    }
    const cloudSpots: [number, number, number][] = [
      [96, 104, 0],
      [262, 92, 1],
      [330, 140, 1],
    ];
    cloudSpots.forEach(([x, y, k], i) => {
      const c = propImage(this, x, y, FOREST_ART.clouds[k]);
      clouds.push(c);
      this.tweens.add({ targets: c, x: x + 14, duration: 8000 + i * 1500, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    });
    // Scenery trees: small and dark along the ridges (never tappable).
    const far: [number, number][] = [
      [12, 190], [34, 182], [58, 188], [96, 198], [128, 206], [150, 202], [186, 210], [214, 204],
      [240, 190], [262, 182], [288, 178], [314, 186], [340, 180], [356, 192], [78, 218], [300, 216], [170, 222],
    ];
    far.forEach(([x, y], i) => propImage(this, x, y, FOREST_ART.scenery[i % 3 === 1 ? 1 : 0]).setOrigin(0.5, 1).setDepth(0.2));
    // Back terrace, wall, front terrace, path, foreground.
    propTile(this, 0, backTop + 6, W, wallTop - backTop - 6, FOREST_ART.meadow);
    propTile(this, 0, backTop - 6, W, 12, FOREST_ART.grass, 0.5);
    propTile(this, 0, wallTop, W, 16, FOREST_ART.wall, 0.4);
    propTile(this, 0, wallTop + 22, W, H - wallTop - 22, FOREST_ART.meadow);
    propTile(this, 0, wallTop + 12, W, 12, FOREST_ART.grass, 0.5);
    propTile(this, 0, pathTop, W, 24, FOREST_ART.path, 0.6);
    const decor: [string, number, number][] = [
      ['bush', 8, backTop + 4],
      ['flowers', 186, backTop + 2],
      ['bush', 352, backTop + 4],
      ['tuft', 98, wallTop - 22],
      ['tuft', 276, wallTop - 18],
      ['rock', 10, wallTop + 26],
      ['flowers', 98, FOREST.frontY + 30],
      ['tuft', 186, FOREST.frontY + 30],
      ['mushroom', 280, FOREST.frontY + 28],
      ['bush', 14, FOREST.pileY - 4],
      ['flowers', 56, FOREST.pileY - 20],
      ['rock', 110, FOREST.pileY + 6],
      ['tuft', 150, FOREST.pileY - 12],
      ['tuft', 70, FOREST.pileY + 14],
      ['flowers', 168, FOREST.pileY + 16],
      // Below the pile: only seen on taller views.
      ['bush', 330, FOREST.pileY + 40],
      ['tuft', 240, FOREST.pileY + 48],
      ['flowers', 40, FOREST.pileY + 62],
      ['rock', 300, FOREST.pileY + 92],
      ['tuft', 120, FOREST.pileY + 100],
      ['flowers', 220, FOREST.pileY + 120],
      ['bush', 60, FOREST.pileY + 140],
      ['tuft', 340, FOREST.pileY + 150],
    ];
    for (const [k, x, y] of decor) propImage(this, x, y, FOREST_ART.decor[k]).setOrigin(0.5, 1).setDepth(0.5);
  }

  /** The addPlot upgrade bought from the next empty bed. */
  private plotUpgrade() {
    return UPGRADES.find((d) => d.slotButton && d.effect.type === 'addPlot' && TREES[d.effect.tree]?.building === this.building);
  }

  private usedSlots() {
    return new Set(this.ctx.state.plots.filter((p) => TREES[p.tree].building === this.building).map((p) => p.slot));
  }

  /** The bed the next plot goes to, or -1 (all planted / maxed). */
  private nextBed() {
    const buy = this.plotUpgrade();
    if (!buy || isMaxed(this.ctx.state, buy)) return -1;
    const used = this.usedSlots();
    return PLOT_SLOTS.findIndex((_, i) => !used.has(i));
  }

  private buyPlot(id: string) {
    if (isBlocked(this, this.input.activePointer)) return;
    if (buyUpgrade(this.ctx.state, id)) this.ctx.save();
  }

  protected refresh() {
    const { state } = this.ctx;
    this.bonusBush?.update();
    const showStake = treesFor(this.building).filter((t) => !isTreeLocked(state, t.id)).length > 1;
    const alive = new Set<number>();
    const badge = elementBadge(state, 'plot');
    for (const plot of state.plots) {
      if (TREES[plot.tree].building !== this.building) continue;
      alive.add(plot.id);
      let view = this.plotViews.get(plot.id);
      if (!view) {
        view = new PlotView(this, plot, {
          tap: (id) => this.playerTap(id),
          open: (id) => this.game.events.emit('ui:plot', id),
          flyLogs: (x, y, frame, n) => this.flyLogs(x, y, frame, n),
          tapLogs: (id) => this.tapLogs(id),
          openUpgrades: () => this.game.events.emit('ui:elementUpgrades', this.building, 'plot'),
          growSeconds: () => growPerTap(state),
        });
        this.plotViews.set(plot.id, view);
      }
      view.update(plot, showStake, badge);
    }
    for (const [id, view] of this.plotViews) {
      if (!alive.has(id)) {
        view.destroy();
        this.plotViews.delete(id);
      }
    }
    this.refreshBeds();
    this.pile.update(state);
    this.cart?.update(state);
    this.updateOwner();
  }

  /**
   * The player taps a plot's tree (its lying logs have their own tap: PlotView, tapLogs). A grown tree
   * gets one axe swing from the owner per tap, as fast as the taps come: the chop lands when the axe
   * does. A stump or a growing tree is watered (the owner tips a watering can over it): it never chops.
   */
  private playerTap(plotId: number): PlotTap {
    const { state } = this.ctx;
    const plot = state.plots.find((p) => p.id === plotId);
    if (!plot) return null;
    const s = PLOT_SLOTS[plot.slot];
    // Right of the tree, facing it (workers stand on the left).
    const ox = s.x - FOREST.standDX + 10;
    const chop = plot.stage === GROWN && canFell(plot) && !productionBlocked(state, TREES[plot.tree].log);
    const o = this.owner;
    if (chop && o?.sprite) {
      this.showOwner();
      o.swing(ox, s.y, -1, () => {
        const result = tapPlot(state, plotId);
        this.plotViews.get(plotId)?.showTap(plot, result);
        if (result === 'chop' || result === 'crit' || result === 'fell') this.cameras.main.shake(90, result === 'chop' ? 0.003 : 0.006);
      });
      return null;
    }
    const result = tapPlot(state, plotId);
    if (o?.sprite && (result === 'grow' || result === 'replant') && !o.swinging) {
      this.showOwner();
      this.pour(o.water(ox, s.y, -1), s.y);
    }
    return result;
  }

  /** The player taps the logs lying at a plot, or the cart (no plot): they go in the cart sooner. */
  private tapLogs(plotId?: number): 'skip' | 'load' | null {
    const r = tapLoad(this.ctx.state, plotId);
    if (r) count(this.ctx.state, 'tap');
    return r;
  }

  /** The owner pops in (fades in if hidden) and stays a while after the last tap. */
  private showOwner() {
    const o = this.owner;
    if (!o) return;
    if (!o.visible) {
      o.setVisible(true);
      o.sprite?.setAlpha(0);
      this.tweens.add({ targets: o.sprite, alpha: 1, duration: 120 });
    }
    this.ownerIdle = 0;
  }

  /**
   * Water from the can's rose down to the bed: a thin falling stream and a small splash. One pour at a
   * time: taps while it runs only keep it going (stacked pours used to pile up as blue blocks).
   */
  private pour(from: { x: number; y: number }, groundY: number) {
    const until = this.time.now + 700;
    if (this.pourUntil > this.time.now) {
      this.pourUntil = until;
      return;
    }
    this.pourUntil = until;
    const drop = () => {
      if (this.time.now >= this.pourUntil) return;
      // A drop: thin light streak, 1 x 3 art px on the 2/3 layout px grid.
      const x = from.x - 1 + Math.round(Math.random() * 2);
      const d = this.add.rectangle(x, from.y + 1, 2 / 3, 2, 0x9fd3f5).setOrigin(0.5, 0).setDepth(9).setAlpha(0.9);
      this.tweens.add({
        targets: d,
        y: groundY - 3,
        duration: Math.max(90, (groundY - from.y) * 9),
        ease: 'Quad.easeIn',
        onComplete: () => {
          d.destroy();
          // Splash: two droplets hop out sideways and fade.
          for (const dir of [-1, 1]) {
            const sp = this.add.rectangle(x, groundY - 3, 2 / 3, 2 / 3, 0xcfeaff).setDepth(9);
            this.tweens.add({ targets: sp, x: x + dir * 3, y: groundY - 5, alpha: 0, duration: 180, ease: 'Quad.easeOut', onComplete: () => sp.destroy() });
          }
        },
      });
      this.time.delayedCall(55, drop);
    };
    drop();
  }

  private updateOwner() {
    const o = this.owner;
    if (!o?.visible) return;
    // The owner is off pushing the cart through here (ScreenScene draws that one): no second owner.
    const cart = this.ctx.state.cart;
    if (cart.pusher === 0 && cart.owner?.at === this.building) {
      o.setVisible(false);
      return;
    }
    const dt = Math.min(0.1, this.game.loop.delta / 1000);
    o.update(dt);
    if (o.acting) return;
    this.ownerIdle += dt;
    if (this.ownerIdle > 6 && o.sprite && !this.tweens.isTweening(o.sprite)) {
      this.tweens.add({ targets: o.sprite, alpha: 0, duration: 300, onComplete: () => o.setVisible(false) });
    }
  }

  /** Planted beds are tilled soil; locked ones bare dirt with their price (only the next one buyable). */
  private refreshBeds() {
    const { state } = this.ctx;
    const used = this.usedSlots();
    const buy = this.plotUpgrade();
    const next = this.nextBed();
    const level = buy ? (state.upgrades[buy.id] ?? 0) : 0;
    let ahead = 0;
    PLOT_SLOTS.forEach((_, i) => {
      const planted = used.has(i);
      const zone = this.bedZones[i];
      if (zone?.input) zone.input.enabled = i === next;
      this.beds[i]?.setFrame(planted ? FOREST_ART.bed : FOREST_ART.bedBare);
      const b = this.bedBuy[i];
      if (!b || !buy) return;
      // Beds past the last level stay bare without a price.
      const show = !planted && level + ahead < buy.maxLevel;
      b.setVisible(show);
      this.bedEta[i]?.setVisible(show);
      if (!show) return;
      const cost = costAt(buy, level + ahead);
      this.bedEta[i]?.setText(affordLabel(cost - state.coins, (this.registry.get('income') as EarningsSampler | undefined)?.rate() ?? 0));
      ahead++;
      const isNext = i === next;
      if (isNext) anchor('forest:bed', b.bg);
      b.label.setText(`${formatBig(cost)}c`);
      b.icon?.setFrame(isNext ? 'icon_coins' : 'icon_lock');
      b.setEnabled(isNext && canBuy(state, buy));
      // Back-row beds are a teaser until the front row is full.
      const alpha = isNext ? 1 : 0.75;
      b.objects.forEach((o) => (o as unknown as Phaser.GameObjects.Components.Alpha).setAlpha(alpha));
    });
  }

  /** Logs leaving a plot (tapped or on their own) roll down to the path, along it to the cart, and hop in. */
  private flyLogs(x: number, y: number, frame: string, n: number) {
    if (!this.props) return;
    const land = this.cart ? this.cart.landing() : this.pile.landing();
    const walkY = FOREST.cartY - 4;
    for (let i = 0; i < Math.min(n, 4); i++) {
      const log = this.add.image(x, y + i * 7, PROPS_ATLAS.key, frame).setScale(S).setDepth(9);
      const delay = i * 90;
      this.tweens.add({
        targets: log,
        y: walkY,
        delay,
        duration: 220,
        ease: 'Quad.easeIn',
        onComplete: () =>
          this.tweens.add({
            targets: log,
            x: land.x,
            duration: Math.max(150, Math.abs(land.x - x) * 1.6),
            ease: 'Sine.easeInOut',
            onComplete: () =>
              this.tweens.add({ targets: log, y: land.y, duration: 160, ease: 'Quad.easeOut', onComplete: () => log.destroy() }),
          }),
      });
    }
  }

  protected workerSpot(w: WorkerState, i: number): WorkerSpot | null {
    if (w.at !== this.building) return null;
    const t = w.task;
    // Carrying logs out: along the path to the pile, then off toward the sawmill.
    if (w.carrying && t?.kind === 'haul') return { x: FOREST.pileX - 16, y: FOREST.walkY, face: 1 };
    const plotId = t?.plotId ?? (t?.from?.kind === 'plot' ? t.from.id : undefined);
    const plot = plotId !== undefined ? this.ctx.state.plots.find((p) => p.id === plotId) : undefined;
    if (plot && w.phase !== Phase.IDLE) {
      const s = PLOT_SLOTS[plot.slot];
      return t?.kind === 'haul' ? { x: s.x + PLOT_LOGS_DX - 14, y: s.y, face: 1 } : { x: s.x + PLOT_STAND_DX, y: s.y, face: 1 };
    }
    // Waiting on the path, left of the pile.
    return { x: 20 + (i % 10) * 14, y: FOREST.walkY };
  }

  protected entrySpot() {
    return { x: SCREEN.width + 12, y: FOREST.walkY };
  }
}
