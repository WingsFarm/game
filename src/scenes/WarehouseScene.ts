import { formatNum } from '../core/format';
import { WorldSky } from '../render/views/WorldSky';
import Phaser from 'phaser';
import { BALANCE } from '../config/balance';
import { BUILDINGS } from '../config/buildings';
import { INSIDE_SCALE, INTERIOR, WAREHOUSE } from '../config/layout';
import { RESOURCE_GROUPS, ResourceDef, ResourceKind } from '../config/resources';
import { SCREEN } from '../config/screens';
import { formatClock, kindCap, kindStock, stockOf, StockSampler, storedResources, timeToFull } from '../core/storage';
import { autoSellOn, sellPrice, setAutoSell } from '../core/prices';
import { truckProgress } from '../core/systems/truckSystem';
import { MARKET_KINDS } from '../config/market';
import { bigWants } from '../core/bigOrder';
import { marketMult, multText } from '../core/market';
import { Phase, WorkerState } from '../core/types';
import { createText, UIText } from '../render/text';
import { onTap } from '../render/ui/input';
import { icon, nine, PAPER_TEXT, resizeNine, useArt, useProps } from '../render/ui/skin';
import { buildingSky, gableRoof, propImage, propTile } from '../render/views/BuildingShell';
import { MarketPrices } from '../render/views/DailyCards';
import { ProgressBar } from '../render/views/ProgressBar';
import { WorkerSpot } from '../render/views/WorkerView';
import { BUILDING_LOOK, COLORS, INTERIOR_COLORS, KIND_ICONS, RESOURCE_ICONS, TRUCK_LOOK, WAREHOUSE_ART } from '../render/visuals';
import { ScreenScene } from './ScreenScene';

/** One rack row per category (Logs, Boards, Parts, Furniture): shared space, its items as chips. */
interface Cell {
  kind: ResourceKind;
  items: ResourceDef[];
  units: Phaser.GameObjects.GameObject[];
  count: UIText;
  bar: ProgressBar;
  /** One chip per item in the category: icon + count; a padlock on ones the truck leaves (auto-sell off). */
  chips: { res: ResourceDef; text: UIText; lock: Phaser.GameObjects.GameObject | null }[];
  x: number;
  y: number;
  w: number;
}

const SLAB = 6;
const S = INSIDE_SCALE;
const TAG_H = 20;
/** Stock unit size on screen (props are 10x8 art px). */
const UNIT_W = 10 * S;
const UNIT_H = 8 * S;
const UPRIGHT_W = 4 * S;
const BEAM_H = 4 * S;
const TEXT_FULL = '#c4413a';
/** A category row: count tag, item chips, two layers of stock units, shelf beam. */
const CAT_H = 92;
const CHIP_Y = TAG_H + 4;
const CHIP_H = 18;

/**
 * Warehouse cutaway: pallet racks along the back wall, one wide rack per category in play (Logs at
 * the top, Furniture at the bottom next to the truck). Each category has one shared space; its items
 * show as chips with their counts. The loading bay on the ground floor is where the delivery truck
 * picks up what it sells.
 */

export class WarehouseScene extends ScreenScene {
  private cells: Cell[] = [];
  private shelfKey = '';
  private truck!: Phaser.GameObjects.Container;
  private truckStatus!: UIText;
  private truckBar!: ProgressBar;
  private truckBarY = 0;
  private marketPrices!: MarketPrices;
  private eta!: UIText;
  /** Paper chip behind the status line so it reads over sky and wall alike. */
  private etaBg?: Phaser.GameObjects.NineSlice;
  private shownTrips = 0;
  private tooltip?: Phaser.GameObjects.Container;
  private groundY = 0;
  private props = false;

  constructor(private building: string) {
    super(building);
  }

  create() {
    this.cells = [];
    this.tooltip = undefined;
    super.create();
  }

  protected build() {
    const W = SCREEN.width;
    const { margin, groundH } = INTERIOR;
    const { sectionH, bayH } = WAREHOUSE;
    const art = WAREHOUSE_ART;
    this.props = useProps(this);
    const resources = storedResources(this.ctx.state);
    this.shelfKey = resources.map((r) => r.id).join(',');

    // Rack sections, top to bottom: one wide rack per category in play.
    const sections = RESOURCE_GROUPS.map((g) => ({ ...g, items: resources.filter((r) => r.kind === g.kind) })).filter((g) => g.items.length);
    const hallH = 6 * S + 8 + sections.reduce((h) => h + sectionH + CAT_H, 0);
    const contentH = hallH + SLAB + bayH + groundH;
    this.worldH = Math.max(SCREEN.view.h, contentH + 84);
    this.groundY = this.worldH - groundH;
    const bayTop = this.groundY - bayH;
    const top = bayTop - SLAB - hallH;

    // Outside: sky, ground, frame, roof.
    if (this.props) {
      // Weather and light outside (global day / weather, same as Base): over the sky and hills only.
      this.worldSky = new WorldSky(this, this.ctx, { top: this.viewTop(), horizon: top - 10, landBottom: top + 60, rainBottom: top, lightDepth: 0, rainDepth: 0, clouds: buildingSky(this, art, top) });
    }
    this.add.rectangle(0, this.groundY, W, 5, COLORS.grass).setOrigin(0, 0);
    this.add.rectangle(0, this.groundY + 5, W, groundH, COLORS.dirt).setOrigin(0, 0);
    this.add.rectangle(margin - 4, top - 4, W - 2 * margin + 8, this.groundY - top + 4, INTERIOR_COLORS.frame).setOrigin(0, 0);
    const name = BUILDINGS[this.building].name;
    if (this.props) gableRoof(this, art.roof, art.sign, name, top);
    else {
      this.add.rectangle(0, top - INTERIOR.roofH, W, INTERIOR.roofH - 2, BUILDING_LOOK[this.building].roof).setOrigin(0, 0);
      createText(this, W / 2, top - INTERIOR.roofH / 2 - 1, name.toUpperCase()).setOrigin(0.5, 0.5);
    }

    // Storey shells: the rack hall and the loading bay below it.
    this.shell(top, bayTop - SLAB, false);
    this.shell(bayTop, this.groundY - SLAB, true);

    // Racks.
    let y = top + 6 * S + 4;
    for (const g of sections) {
      createText(this, margin + 8, y + 3, g.label.toUpperCase(), COLORS.muted, 8).setDepth(2);
      y += sectionH;
      this.rackRow(y, 1, CAT_H);
      this.cells.push(this.cell(g.kind, g.items, this.cellX(0), y, this.wideW));
      y += CAT_H;
    }

    this.bay(bayTop);
    if (useArt(this)) this.etaBg = nine(this, 4, 4, 60, 16, 'ui_slot').setDepth(29);
    this.eta = createText(this, 10, 6, '', '#20303a', 9).setOrigin(0, 0.5).setDepth(30);
    this.shownTrips = this.ctx.state.truck.trips;
    this.input.on('pointerdown', () => this.hideTooltip());
  }

  // --- Shell -------------------------------------------------------------------------------------

  /** Back wall from `ceil` down to the floor at `floor`, ceiling beam, side posts, floor boards. */
  private shell(ceil: number, floor: number, ground: boolean) {
    const W = SCREEN.width;
    const { margin } = INTERIOR;
    const art = WAREHOUSE_ART;
    if (!this.props) {
      this.add.rectangle(margin, ceil, W - 2 * margin, floor - ceil, BUILDING_LOOK[this.building].inside).setOrigin(0, 0);
      this.add.rectangle(margin - 4, floor, W - 2 * margin + 8, SLAB, INTERIOR_COLORS.slab).setOrigin(0, 0);
      return;
    }
    propTile(this, margin, ceil, W - 2 * margin, floor - ceil, art.wall);
    const postW = 6 * S;
    for (const px of [margin, W - margin]) propTile(this, Math.round(px - postW / 2), ceil, postW, floor - ceil, art.post, 1);
    if (!ground) propTile(this, margin - 6, ceil, W - 2 * margin + 12, 6 * S, art.beam, 1);
    propTile(this, margin - 6, floor, W - 2 * margin + 12, SLAB, art.floor, 1);
  }

  private get rackX0() {
    return INTERIOR.margin + 6;
  }
  private get cellW() {
    const { cols } = WAREHOUSE;
    return (SCREEN.width - 2 * this.rackX0 - (cols + 1) * UPRIGHT_W) / cols;
  }
  /** Inner width of a full-width rack (one category). */
  private get wideW() {
    return SCREEN.width - 2 * this.rackX0 - 2 * UPRIGHT_W;
  }
  /** Left edge of a cell's inner space. */
  private cellX(col: number) {
    return this.rackX0 + UPRIGHT_W + col * (this.cellW + UPRIGHT_W);
  }

  /** One rack row: uprights at both ends and the shelf beam (one cell spanning the width). */
  private rackRow(y: number, cols: number, rowH: number) {
    const x0 = this.rackX0;
    const w = cols === 1 ? this.wideW + 2 * UPRIGHT_W : this.cellX(cols) - x0;
    const beamY = y + rowH - BEAM_H;
    if (this.props) {
      for (const ux of [x0, x0 + w - UPRIGHT_W]) propTile(this, Math.round(ux), y, UPRIGHT_W, rowH, WAREHOUSE_ART.rackUpright, 1);
      propTile(this, x0, beamY, w, BEAM_H, WAREHOUSE_ART.rackBeam, 2);
    } else {
      for (const ux of [x0, x0 + w - UPRIGHT_W]) this.add.rectangle(ux, y, UPRIGHT_W, rowH, 0x3b6a90).setOrigin(0, 0).setDepth(1);
      this.add.rectangle(x0, beamY, w, BEAM_H, 0xcd6726).setOrigin(0, 0).setDepth(2);
    }
  }

  /**
   * A category's rack: tag on top (category icon, total/space, bar), a chip per item (icon, count; tap:
   * info, and reserve for things the truck sells), stock units stacked on the beam.
   */
  private cell(kind: ResourceKind, items: ResourceDef[], x: number, y: number, w: number): Cell {
    const art = useArt(this);
    // Tag
    const tagW = w - 4;
    if (art) nine(this, x + 2, y + 1, tagW, TAG_H, 'ui_slot').setDepth(3);
    else this.add.rectangle(x + 2, y + 1, tagW, TAG_H, 0xf3e2bd).setOrigin(0, 0).setDepth(3);
    if (art) icon(this, x + 13, y + 1 + TAG_H / 2, KIND_ICONS[kind]).setDepth(4);
    const count = createText(this, x + 24, y + 1 + TAG_H / 2, '', PAPER_TEXT.title, 8).setOrigin(0, 0.5).setDepth(4);
    const bar = new ProgressBar(this, tagW - 90, 3, 'grow');
    // Item chips.
    const chipW = Math.min(44, Math.floor((w - 4) / Math.max(1, items.length)));
    const chips = items.map((res, k) => {
      const cx = x + 2 + k * chipW;
      const cy = y + CHIP_Y;
      if (art) nine(this, cx, cy, chipW - 2, CHIP_H, 'ui_slot').setDepth(3);
      else this.add.rectangle(cx, cy, chipW - 2, CHIP_H, 0xf3e2bd).setOrigin(0, 0).setDepth(3);
      if (art) icon(this, cx + 9, cy + CHIP_H / 2, RESOURCE_ICONS[res.id] ?? KIND_ICONS[res.kind]).setDepth(4);
      else this.add.rectangle(cx + 9, cy + CHIP_H / 2, 8, 8, res.color).setDepth(4);
      const text = createText(this, cx + 18, cy + CHIP_H / 2, '', PAPER_TEXT.title, 8).setOrigin(0, 0.5).setDepth(4);
      const lock = art ? icon(this, cx + chipW - 8, cy + 3, 'icon_lock').setScale(0.5).setDepth(5) : this.add.rectangle(cx + chipW - 8, cy + 4, 5, 5, 0xc4413a).setDepth(5);
      onTap(this.add.zone(cx + chipW / 2, cy + CHIP_H / 2, chipW, CHIP_H + 4).setDepth(5), () => {
        this.toggleAutoSell(res.id);
        this.showResource(res, cx + chipW / 2, cy);
      });
      return { res, text, lock };
    });
    // Stock units across the shelf, bottom row first.
    const unitCols = Math.floor((w - 8) / UNIT_W);
    const floor = y + CAT_H - BEAM_H;
    const x0 = x + Math.round((w - unitCols * UNIT_W) / 2);
    const units: Phaser.GameObjects.GameObject[] = [];
    for (let k = 0; k < unitCols * 2; k++) {
      const ux = x0 + (k % unitCols) * UNIT_W;
      const uy = floor - Math.floor(k / unitCols) * UNIT_H;
      units.push(
        this.props
          ? propImage(this, ux, uy, WAREHOUSE_ART.stock[kind]).setOrigin(0, 1).setDepth(2)
          : this.add.rectangle(ux + 1, uy, UNIT_W - 2, UNIT_H - 1, 0xa8703c).setOrigin(0, 1).setStrokeStyle(1, 0x000000, 0.4).setDepth(2),
      );
    }
    return { kind, items, units, count, bar, chips, x, y, w };
  }

  // --- Loading bay -------------------------------------------------------------------------------

  private bay(bayTop: number) {
    const { truckX } = WAREHOUSE;
    const floor = this.groundY - SLAB;
    if (this.props) propImage(this, INTERIOR.margin - 6, floor, WAREHOUSE_ART.gate).setOrigin(0, 1).setDepth(1);
    else this.add.rectangle(INTERIOR.margin - 4, floor - 70, 22, 70, INTERIOR_COLORS.door).setOrigin(0, 0).setDepth(1);

    // Truck faces left: it drives out through the gate.
    if (this.props) {
      this.truck = this.add.container(truckX, floor, [propImage(this, 0, 0, WAREHOUSE_ART.truck).setOrigin(0, 1)]);
    } else {
      const t = TRUCK_LOOK;
      this.truck = this.add.container(truckX, floor, [
        this.add.rectangle(0, -8, 24, 22, t.cab).setOrigin(0, 1),
        this.add.rectangle(3, -18, 12, 8, t.window).setOrigin(0, 1),
        this.add.rectangle(24, -8, 60, 30, t.body).setOrigin(0, 1),
        this.add.circle(12, -6, 6, t.wheel),
        this.add.circle(66, -6, 6, t.wheel),
      ]);
    }
    this.truck.setDepth(4);
    const truckW = this.props ? 52 * S : 84;
    onTap(this.add.zone(truckX + truckW / 2, floor - 26, truckW, 52).setDepth(5), () => this.game.events.emit('ui:truck'));

    // Status board hanging from the ceiling above the truck.
    const cx = truckX + truckW / 2;
    const boardY = bayTop + 20;
    const boardW = 132;
    if (this.props) this.add.nineslice(cx, boardY, 'props', WAREHOUSE_ART.sign, boardW / S, 15, 4, 4, 4, 4).setScale(S).setDepth(3);
    else this.add.rectangle(cx, boardY, boardW, 30, 0xa8703c).setDepth(3);
    if (this.props) for (const dx of [-boardW / 2 + 10, boardW / 2 - 10]) this.add.rectangle(cx + dx, bayTop, 2, boardY - 15 - bayTop, 0x21101b).setOrigin(0.5, 0).setDepth(3);
    this.truckStatus = createText(this, cx, boardY - 4, '', PAPER_TEXT.title, 8).setOrigin(0.5, 0.5).setDepth(4);
    this.truckBar = new ProgressBar(this, boardW - 28, 3, 'work');
    this.truckBarY = boardY + 6;
    this.truckBar.update(cx, this.truckBarY, 0, true, 4);
    // Today's market on a board over the drop-off.
    const mw = 156;
    const mx = SCREEN.width - INTERIOR.margin - 12 - mw;
    if (useArt(this)) nine(this, mx, bayTop + 10, mw, 34, 'ui_slot').setDepth(3);
    else this.add.rectangle(mx, bayTop + 10, mw, 34, 0xf3e2bd).setOrigin(0, 0).setDepth(3);
    createText(this, mx + mw / 2, bayTop + 18, "Today's market", PAPER_TEXT.title, 8).setOrigin(0.5, 0.5).setDepth(4);
    this.marketPrices = new MarketPrices(this, mx + 8, bayTop + 33, 4);
    createText(this, WAREHOUSE.dropX + 60, bayTop + 50, 'Drop-off', COLORS.muted, 8).setOrigin(0.5, 0).setDepth(2);
  }

  // --- Tooltips ----------------------------------------------------------------------------------

  /** Small paper note above (x, y) that closes on the next tap or after a few seconds. */
  private showTooltip(lines: string[], x: number, y: number) {
    this.hideTooltip();
    const texts = lines.map((l, i) => createText(this, 0, i * 11, l, i === 0 ? PAPER_TEXT.title : PAPER_TEXT.body, 8).setOrigin(0.5, 0));
    const w = Math.ceil(Math.max(...texts.map((t) => t.width))) + 14;
    const h = lines.length * 11 + 8;
    const left = Phaser.Math.Clamp(x - w / 2, 4, SCREEN.width - 4 - w);
    const top = Math.max(4, y - h - 2);
    const bg = useArt(this) ? nine(this, 0, 0, w, h, 'ui_slot') : this.add.rectangle(0, 0, w, h, 0xf3e2bd).setOrigin(0, 0);
    texts.forEach((t) => t.setPosition(w / 2, t.y + 5));
    this.tooltip = this.add.container(Math.round(left), Math.round(top), [bg, ...texts]).setDepth(40);
    this.tweens.add({ targets: this.tooltip, alpha: 0, delay: 2600, duration: 300, onComplete: () => this.hideTooltip() });
  }

  private hideTooltip() {
    if (!this.tooltip) return;
    this.tweens.killTweensOf(this.tooltip);
    this.tooltip.destroy();
    this.tooltip = undefined;
  }

  private showResource(res: ResourceDef, x: number, y: number) {
    const { state } = this.ctx;
    const n = stockOf(state, res.id);
    const cap = kindCap(state, res.kind);
    const total = kindStock(state, res.kind);
    const rate = (this.registry.get('sampler') as StockSampler | undefined)?.rates()[res.id] ?? 0;
    const perMin = Math.round(rate * 60);
    const trend = perMin > 0 ? `+${perMin}/min` : perMin < 0 ? `${perMin}/min` : 'steady';
    const label = RESOURCE_GROUPS.find((g) => g.kind === res.kind)?.label ?? '';
    const lines = [res.name, `${n} here  ${trend}`, `${label}: ${total} / ${cap} shared`];
    const price = sellPrice(state, res.id);
    lines.push(`Truck pays ${formatNum(price, 1)}c each`);
    const mult = marketMult(state, res.id);
    if (mult !== 1) lines.push(`${MARKET_KINDS[mult > 1 ? 'demand' : 'over'].label} today: ${multText(mult)}`);
    if (bigWants(state, res.id)) lines.push('Goes to the Big Order first');
    if (state.reserve[res.id]) lines.push('Kept for a Village order');
    else lines.push(autoSellOn(state, res.id) ? 'Auto-sell ON (tap: keep)' : 'Kept (tap: auto-sell)');
    this.time.delayedCall(0, () => this.showTooltip(lines, x, y));
  }

  /** Auto-sell switch (same as the truck list): the truck takes this item whenever it comes, or keeps it. */
  private toggleAutoSell(id: string) {
    const { state } = this.ctx;
    setAutoSell(state, id, !autoSellOn(state, id));
    this.ctx.save();
  }

  // --- Per frame -----------------------------------------------------------------------------------

  protected refresh() {
    const { state } = this.ctx;
    // A new resource came into play: rebuild with a cell for it.
    if (storedResources(state).map((r) => r.id).join(',') !== this.shelfKey) {
      this.scene.restart();
      return;
    }
    for (const c of this.cells) {
      const cap = kindCap(state, c.kind);
      const n = kindStock(state, c.kind);
      const full = n >= cap;
      const shown = n <= 0 ? 0 : Math.max(1, Math.round((c.units.length * Math.min(n, cap)) / cap));
      c.units.forEach((u, i) => (u as unknown as Phaser.GameObjects.Components.Visible).setVisible(i < shown));
      c.count.setText(`${n} / ${cap}`).setColor(full ? TEXT_FULL : PAPER_TEXT.title);
      c.bar.update(c.x + 84 + (c.w - 94) / 2, c.y + 1 + TAG_H / 2, n / cap, true, 4, n >= cap * 0.9 ? 'warn' : 'grow');
      for (const chip of c.chips) {
        const mult = marketMult(state, chip.res.id);
        chip.text.setText(String(stockOf(state, chip.res.id))).setColor(mult > 1 ? MARKET_KINDS.demand.paper : mult < 1 ? MARKET_KINDS.over.paper : PAPER_TEXT.title);
        // Padlock: the truck leaves it (auto-sell off, or held for a Village order).
        (chip.lock as unknown as Phaser.GameObjects.Components.Visible | null)?.setVisible(!!state.reserve[chip.res.id] || !autoSellOn(state, chip.res.id));
      }
    }

    this.marketPrices.update(state);

    // Pinned to the top-left of the view while the hall scrolls.
    const viewTop = Math.round(this.cameras.main.worldView.y);
    const sampler = this.registry.get('sampler') as StockSampler | undefined;
    const t = sampler ? timeToFull(state, sampler.rates()) : null;
    if (!t) this.eta.setText('Nothing filling up').setColor(PAPER_TEXT.body);
    else if (t.seconds <= 0) this.eta.setText(`Full: ${t.label}`).setColor(TEXT_FULL);
    else this.eta.setText(`Full in ${formatClock(t.seconds)}: ${t.label}`).setColor(PAPER_TEXT.title);
    this.eta.setY(viewTop + 43); // under the HUD title bar
    if (this.etaBg) {
      resizeNine(this.etaBg, Math.ceil(this.eta.width) + 13, 18);
      this.etaBg.setY(viewTop + 34);
    }

    if (state.truck.trips > this.shownTrips) this.playTrip(state.truck.lastSale);
    this.shownTrips = state.truck.trips;
    const p = truckProgress(state);
    const left = Math.ceil(BALANCE.truck.interval * (1 - p));
    this.truckStatus.setText(p >= 1 ? 'Waiting for goods' : `Next pickup ${left}s`);
    this.truckBar.update(this.truckStatus.x, this.truckBarY, p, true, 4, p >= 1 ? 'grow' : 'work');
  }

  /** Truck drives out through the gate and comes back; coins float up. */
  private playTrip(coins: number) {
    const { truckX } = WAREHOUSE;
    const floor = this.groundY - SLAB;
    this.tweens.killTweensOf(this.truck);
    this.truck.x = truckX;
    this.tweens.chain({
      targets: this.truck,
      tweens: [
        { x: -120, duration: 500, ease: 'Quad.easeIn' },
        { x: truckX, duration: 900, delay: 600, ease: 'Quad.easeOut' },
      ],
    });
    const txt = createText(this, truckX + 52, floor - 36, `+${formatNum(coins)}`, '#f2c94c').setOrigin(0.5, 1).setDepth(20);
    this.tweens.add({ targets: txt, y: txt.y - 24, alpha: 0, duration: 1200, onComplete: () => txt.destroy() });
  }

  protected workerSpot(w: WorkerState, i: number): WorkerSpot | null {
    if (w.at !== this.building) return null;
    const y = this.groundY - SLAB;
    if (w.phase === Phase.DELIVERING) return { x: WAREHOUSE.dropX + (i % 6) * 12, y, face: 1 };
    return { x: WAREHOUSE.dropX + 80 + (i % 6) * 10, y };
  }

  protected entrySpot() {
    return { x: 0, y: this.groundY - SLAB };
  }
}
