import Phaser from 'phaser';
import { BALANCE } from '../config/balance';
import { BUILDINGS } from '../config/buildings';
import { INSIDE_SCALE, INTERIOR, WAREHOUSE } from '../config/layout';
import { RESOURCE_BY_ID, RESOURCE_GROUPS, ResourceDef } from '../config/resources';
import { SCREEN } from '../config/screens';
import { truckLoad, truckPriceMult } from '../core/stats';
import { formatClock, stockOf, StockSampler, storageCap, storedResources, timeToFull } from '../core/storage';
import { truckProgress } from '../core/systems/truckSystem';
import { Phase, WorkerState } from '../core/types';
import { createText, UIText } from '../render/text';
import { onTap } from '../render/ui/input';
import { icon, nine, PAPER_TEXT, resizeNine, useArt, useProps } from '../render/ui/skin';
import { buildingSky, gableRoof, propImage, propTile } from '../render/views/BuildingShell';
import { ProgressBar } from '../render/views/ProgressBar';
import { WorkerSpot } from '../render/views/WorkerView';
import { BUILDING_LOOK, COLORS, INTERIOR_COLORS, KIND_ICONS, RESOURCE_ICONS, TRUCK_LOOK, WAREHOUSE_ART } from '../render/visuals';
import { ScreenScene } from './ScreenScene';

/** One rack cell: a resource's stock units, its count tag and capacity bar. */
interface Cell {
  resource: ResourceDef;
  units: Phaser.GameObjects.GameObject[];
  count: UIText;
  bar: ProgressBar;
  /** Padlock on product tags kept for City orders (the truck skips them). */
  lock: Phaser.GameObjects.GameObject | null;
  x: number;
  y: number;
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

/**
 * Warehouse cutaway: pallet racks along the back wall, one cell per stored resource grouped by kind
 * (logs at the top, furniture at the bottom, next to the truck), and the loading bay on the ground
 * floor where the delivery truck picks up furniture. The rack grows with every resource that comes
 * into play; once it doesn't fit the screen it scrolls like the processor floors.
 */
/** The truck sells it: products, and the raw goods it buys cheaply (BALANCE.truck.raw). */
const sellable = (res: ResourceDef) => res.kind === 'product' || res.id in BALANCE.truck.raw;

export class WarehouseScene extends ScreenScene {
  private cells: Cell[] = [];
  private shelfKey = '';
  private truck!: Phaser.GameObjects.Container;
  private truckStatus!: UIText;
  private truckBar!: ProgressBar;
  private truckBarY = 0;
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
    const { cols, rowH, sectionH, bayH } = WAREHOUSE;
    const art = WAREHOUSE_ART;
    this.props = useProps(this);
    const resources = storedResources(this.ctx.state);
    this.shelfKey = resources.map((r) => r.id).join(',');

    // Rack sections, top to bottom: one per resource kind in play, `cols` cells per row.
    const sections = RESOURCE_GROUPS.map((g) => ({ ...g, items: resources.filter((r) => r.kind === g.kind) })).filter((g) => g.items.length);
    const hallH = 6 * S + 8 + sections.reduce((h, g) => h + sectionH + Math.ceil(g.items.length / cols) * rowH, 0);
    const contentH = hallH + SLAB + bayH + groundH;
    this.worldH = Math.max(SCREEN.view.h, contentH + 84);
    this.groundY = this.worldH - groundH;
    const bayTop = this.groundY - bayH;
    const top = bayTop - SLAB - hallH;

    // Outside: sky, ground, frame, roof.
    if (this.props) buildingSky(this, art, top);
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
      const rows = Math.ceil(g.items.length / cols);
      for (let r = 0; r < rows; r++) {
        const items = g.items.slice(r * cols, (r + 1) * cols);
        this.rackRow(y, items.length);
        items.forEach((res, c) => this.cells.push(this.cell(res, this.cellX(c), y)));
        y += rowH;
      }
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
  /** Left edge of a cell's inner space. */
  private cellX(col: number) {
    return this.rackX0 + UPRIGHT_W + col * (this.cellW + UPRIGHT_W);
  }

  /** One rack row of `cols` cells (only the shelves in use): uprights between them and the shelf beam. */
  private rackRow(y: number, cols: number) {
    const { rowH } = WAREHOUSE;
    const x0 = this.rackX0;
    const w = this.cellX(cols) - x0;
    const beamY = y + rowH - BEAM_H;
    if (this.props) {
      for (let c = 0; c <= cols; c++) propTile(this, Math.round(this.cellX(c) - UPRIGHT_W), y, UPRIGHT_W, rowH, WAREHOUSE_ART.rackUpright, 1);
      propTile(this, x0, beamY, w, BEAM_H, WAREHOUSE_ART.rackBeam, 2);
    } else {
      for (let c = 0; c <= cols; c++) this.add.rectangle(this.cellX(c) - UPRIGHT_W, y, UPRIGHT_W, rowH, 0x3b6a90).setOrigin(0, 0).setDepth(1);
      this.add.rectangle(x0, beamY, w, BEAM_H, 0xcd6726).setOrigin(0, 0).setDepth(2);
    }
  }

  /** A resource's cell: count tag on top (icon, n/cap, bar), stock units stacked on the beam. */
  private cell(res: ResourceDef, x: number, y: number): Cell {
    const { stockCols, stockRows, rowH } = WAREHOUSE;
    const w = this.cellW;
    // Tag
    const tagW = w - 4;
    if (useArt(this)) nine(this, x + 2, y + 1, tagW, TAG_H, 'ui_slot').setDepth(3);
    else this.add.rectangle(x + 2, y + 1, tagW, TAG_H, 0xf3e2bd).setOrigin(0, 0).setDepth(3);
    if (useArt(this)) icon(this, x + 13, y + 1 + TAG_H / 2, RESOURCE_ICONS[res.id] ?? KIND_ICONS[res.kind]).setDepth(4);
    const count = createText(this, x + 24, y + 7, '', PAPER_TEXT.title, 8).setOrigin(0, 0.5).setDepth(4);
    const bar = new ProgressBar(this, tagW - 30, 2, 'grow');
    // Stock units, filled bottom row first, left to right.
    const units: Phaser.GameObjects.GameObject[] = [];
    const floor = y + rowH - BEAM_H;
    const x0 = x + Math.round((w - stockCols * UNIT_W) / 2);
    for (let k = 0; k < stockCols * stockRows; k++) {
      const ux = x0 + (k % stockCols) * UNIT_W;
      const uy = floor - Math.floor(k / stockCols) * UNIT_H;
      units.push(
        this.props
          ? propImage(this, ux, uy, WAREHOUSE_ART.stock[res.kind]).setOrigin(0, 1).setDepth(2)
          : this.add.rectangle(ux + 1, uy, UNIT_W - 2, UNIT_H - 1, res.color).setOrigin(0, 1).setStrokeStyle(1, 0x000000, 0.4).setDepth(2),
      );
    }
    // Products (and raw goods the truck buys): tapping toggles the reserve; a padlock marks reserved ones.
    const lock = !sellable(res) ? null : useArt(this) ? icon(this, x + tagW - 6, y + 3, 'icon_lock').setScale(0.6).setDepth(5) : this.add.rectangle(x + tagW - 6, y + 4, 6, 6, 0xc4413a).setDepth(5);
    onTap(this.add.zone(x + w / 2, y + rowH / 2, w, rowH).setDepth(5), () => {
      if (sellable(res)) this.toggleReserve(res.id);
      this.showResource(res, x + w / 2, y);
    });
    return { resource: res, units, count, bar, x, y, lock };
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
    onTap(this.add.zone(truckX + truckW / 2, floor - 26, truckW, 52).setDepth(5), () => this.showTruck(truckX + truckW / 2, floor - 56));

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
    createText(this, WAREHOUSE.dropX + 60, bayTop + 14, 'Drop-off', COLORS.muted, 8).setOrigin(0.5, 0).setDepth(2);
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
    const cap = storageCap(state, res.id);
    const rate = (this.registry.get('sampler') as StockSampler | undefined)?.rates()[res.id] ?? 0;
    const perMin = Math.round(rate * 60);
    const trend = perMin > 0 ? `+${perMin}/min` : perMin < 0 ? `${perMin}/min` : 'steady';
    const lines = [res.name, `${n} / ${cap}  ${trend}`];
    if (res.kind === 'product') lines.push(state.reserve[res.id] ? 'Reserved for orders (tap: sell)' : 'The truck sells it (tap: reserve)');
    else if (sellable(res)) lines.push(state.reserve[res.id] ? 'Kept for making things (tap: sell)' : 'The truck buys it cheaply (tap: keep)');
    this.time.delayedCall(0, () => this.showTooltip(lines, x, y));
  }

  /** Reserve: the truck won't sell this product / raw good. */
  private toggleReserve(id: string) {
    const r = this.ctx.state.reserve;
    if (r[id]) delete r[id];
    else r[id] = true;
    this.ctx.save();
  }

  private showTruck(x: number, y: number) {
    const { state } = this.ctx;
    const bonus = Math.round((truckPriceMult(state) - 1) * 100);
    const lines = ['Delivery truck', `Takes ${truckLoad(state)} furniture / ${BALANCE.truck.interval}s`, bonus > 0 ? `Prices +${bonus}%` : 'Sells at base price'];
    this.time.delayedCall(0, () => this.showTooltip(lines, x, y));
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
      const cap = storageCap(state, c.resource.id);
      const n = stockOf(state, c.resource.id);
      const full = n >= cap;
      const shown = n <= 0 ? 0 : Math.max(1, Math.round((c.units.length * Math.min(n, cap)) / cap));
      c.units.forEach((u, i) => (u as unknown as Phaser.GameObjects.Components.Visible).setVisible(i < shown));
      c.count.setText(`${n}/${cap}`).setColor(full ? TEXT_FULL : PAPER_TEXT.title);
      (c.lock as unknown as Phaser.GameObjects.Components.Visible | null)?.setVisible(!!state.reserve[c.resource.id]);
      c.bar.update(c.x + 24 + (this.cellW - 30) / 2 - 2, c.y + TAG_H - 6, n / cap, true, 4, n >= cap * 0.9 ? 'warn' : 'grow');
    }

    // Pinned to the top-left of the view while the hall scrolls.
    const viewTop = Math.round(this.cameras.main.worldView.y);
    const sampler = this.registry.get('sampler') as StockSampler | undefined;
    const t = sampler ? timeToFull(state, sampler.rates()) : null;
    if (!t) this.eta.setText('Nothing filling up').setColor(PAPER_TEXT.body);
    else if (t.seconds <= 0) this.eta.setText(`Full: ${RESOURCE_BY_ID[t.resource].name}`).setColor(TEXT_FULL);
    else this.eta.setText(`Full in ${formatClock(t.seconds)}: ${RESOURCE_BY_ID[t.resource].name}`).setColor(PAPER_TEXT.title);
    this.eta.setY(viewTop + 43); // under the HUD title bar
    if (this.etaBg) {
      resizeNine(this.etaBg, Math.ceil(this.eta.width) + 13, 18);
      this.etaBg.setY(viewTop + 34);
    }

    if (state.truck.trips > this.shownTrips) this.playTrip(state.truck.lastSale);
    this.shownTrips = state.truck.trips;
    const p = truckProgress(state);
    const left = Math.ceil(BALANCE.truck.interval * (1 - p));
    this.truckStatus.setText(p >= 1 ? 'Waiting for furniture' : `Next pickup ${left}s`);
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
    const txt = createText(this, truckX + 52, floor - 36, `+${coins}`, '#f2c94c').setOrigin(0.5, 1).setDepth(20);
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
