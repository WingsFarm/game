import Phaser from 'phaser';
import { BALANCE } from '../config/balance';
import { WAREHOUSE } from '../config/layout';
import { RESOURCE_BY_ID } from '../config/resources';
import { SCREEN } from '../config/screens';
import { truckLoad } from '../core/stats';
import { formatClock, stockOf, StockSampler, storageCap, storedResources, timeToFull } from '../core/storage';
import { truckProgress } from '../core/systems/truckSystem';
import { Phase, WorkerState } from '../core/types';
import { createText } from '../render/text';
import { ProgressBar } from '../render/views/ProgressBar';
import { WorkerSpot } from '../render/views/WorkerView';
import { BUILDING_LOOK, COLORS, INTERIOR_COLORS, TRUCK_LOOK } from '../render/visuals';
import { ScreenScene } from './ScreenScene';

interface Shelf {
  resource: string;
  label: Phaser.GameObjects.Text;
  crates: Phaser.GameObjects.Rectangle[];
  /** Capacity bar next to the label. */
  bar: ProgressBar;
  barX: number;
  barY: number;
}

const CRATE_W = 14;
const CRATE_H = 12;

/** Warehouse cutaway: one shelf per stored resource filling with crates, loading bay with the delivery truck. */
export class WarehouseScene extends ScreenScene {
  private shelves: Shelf[] = [];
  private truck!: Phaser.GameObjects.Container;
  private truckText!: Phaser.GameObjects.Text;
  private eta!: Phaser.GameObjects.Text;
  private shownTrips = 0;

  constructor(private building: string) {
    super(building);
  }

  create() {
    this.shelves = [];
    super.create();
  }

  protected build() {
    const W = SCREEN.width;
    const { shelfCols, shelfW, shelfH, shelfTop, crates, bayY, truckX } = WAREHOUSE;
    const look = BUILDING_LOOK[this.building];
    this.add.rectangle(4, 30, W - 8, bayY - 30, INTERIOR_COLORS.frame).setOrigin(0, 0);
    this.add.rectangle(0, 22, W, 14, look.roof).setOrigin(0, 0);
    this.add.rectangle(8, 36, W - 16, bayY - 42, look.inside).setOrigin(0, 0);
    this.add.rectangle(4, bayY - 6, W - 8, 6, INTERIOR_COLORS.slab).setOrigin(0, 0);
    this.add.rectangle(0, bayY, W, SCREEN.view.h - bayY, COLORS.dirt).setOrigin(0, 0);
    this.add.rectangle(4, bayY - 70, 18, 64, INTERIOR_COLORS.door).setOrigin(0, 0);
    this.eta = createText(this, 8, 6, '', '#20303a', 9);

    storedResources().forEach((r, i) => {
      const x0 = 16 + (i % shelfCols) * (shelfW + 8);
      const y0 = shelfTop + Math.floor(i / shelfCols) * (shelfH + 14);
      const label = createText(this, x0, y0 - 12, '', undefined, 9);
      for (const by of [y0 + shelfH / 2, y0 + shelfH]) this.add.rectangle(x0 - 2, by, shelfW + 4, 3, 0x8a6a48).setOrigin(0, 0);
      this.add.rectangle(x0 - 2, y0, 3, shelfH + 3, 0x6a4a30).setOrigin(0, 0);
      this.add.rectangle(x0 + shelfW - 1, y0, 3, shelfH + 3, 0x6a4a30).setOrigin(0, 0);
      const perRow = crates / 2;
      const boxes: Phaser.GameObjects.Rectangle[] = [];
      for (let k = 0; k < crates; k++) {
        const row = Math.floor(k / perRow);
        const bx = x0 + 2 + (k % perRow) * (CRATE_W + 2);
        const by = (row === 0 ? y0 + shelfH : y0 + shelfH / 2) - CRATE_H;
        boxes.push(this.add.rectangle(bx, by, CRATE_W, CRATE_H, r.color).setOrigin(0, 0).setStrokeStyle(1, 0x000000, 0.4));
      }
      const barW = 50;
      this.shelves.push({ resource: r.id, label, crates: boxes, bar: new ProgressBar(this, barW, 3, 'grow'), barX: x0 + shelfW - barW / 2 - 2, barY: y0 - 8 });
    });

    // Loading bay: the truck faces left (it drives out through the gate).
    const t = TRUCK_LOOK;
    this.truck = this.add.container(truckX, bayY, [
      this.add.rectangle(0, -8, 24, 22, t.cab).setOrigin(0, 1),
      this.add.rectangle(3, -18, 12, 8, t.window).setOrigin(0, 1),
      this.add.rectangle(24, -8, 60, 30, t.body).setOrigin(0, 1),
      this.add.circle(12, -6, 6, t.wheel),
      this.add.circle(66, -6, 6, t.wheel),
    ]).setDepth(4);
    this.truckText = createText(this, truckX + 42, bayY - 52, '', '#f0e6d2', 9).setOrigin(0.5, 1);
    this.shownTrips = this.ctx.state.truck.trips;
  }

  protected refresh() {
    const { state } = this.ctx;
    for (const s of this.shelves) {
      const cap = storageCap(state, s.resource);
      const n = stockOf(state, s.resource);
      const shown = n <= 0 ? 0 : Math.max(1, Math.round((s.crates.length * Math.min(n, cap)) / cap));
      s.crates.forEach((c, i) => c.setVisible(i < shown));
      s.label.setText(`${RESOURCE_BY_ID[s.resource].name} ${n}/${cap}`).setColor(n >= cap ? COLORS.full : '#f0e6d2');
      s.bar.update(s.barX, s.barY, n / cap, true, 3, n >= cap * 0.9 ? 'warn' : 'grow');
    }

    const sampler = this.registry.get('sampler') as StockSampler | undefined;
    const t = sampler ? timeToFull(state, sampler.rates()) : null;
    if (!t) this.eta.setText('Warehouse: nothing filling up').setColor('#20303a');
    else if (t.seconds <= 0) this.eta.setText(`Storage full: ${RESOURCE_BY_ID[t.resource].name}`).setColor('#b3261e');
    else this.eta.setText(`Warehouse full in ${formatClock(t.seconds)} (${RESOURCE_BY_ID[t.resource].name})`).setColor('#20303a');

    if (state.truck.trips > this.shownTrips) this.playTrip(state.truck.lastSale);
    this.shownTrips = state.truck.trips;
    const ready = truckProgress(state) >= 1;
    const left = Math.ceil(BALANCE.truck.interval * (1 - truckProgress(state)));
    this.truckText.setText(ready ? `Truck (${truckLoad(state)}/trip): waiting for products` : `Next pickup ${left}s`);
  }

  /** Truck drives out through the gate and comes back; coins float up. */
  private playTrip(coins: number) {
    const { truckX, bayY } = WAREHOUSE;
    this.tweens.killTweensOf(this.truck);
    this.truck.x = truckX;
    this.tweens.chain({
      targets: this.truck,
      tweens: [
        { x: -110, duration: 500, ease: 'Quad.easeIn' },
        { x: truckX, duration: 900, delay: 600, ease: 'Quad.easeOut' },
      ],
    });
    const txt = createText(this, truckX + 40, bayY - 40, `+${coins}`, '#f2c94c').setOrigin(0.5, 1).setDepth(20);
    this.tweens.add({ targets: txt, y: txt.y - 24, alpha: 0, duration: 1200, onComplete: () => txt.destroy() });
  }

  protected workerSpot(w: WorkerState, i: number): WorkerSpot | null {
    if (w.at !== this.building) return null;
    const y = WAREHOUSE.bayY - 6;
    if (w.phase === Phase.DELIVERING) return { x: 190 + (i % 6) * 12, y, face: 1 };
    return { x: 270 + (i % 6) * 12, y };
  }

  protected entrySpot() {
    return { x: 0, y: WAREHOUSE.bayY - 6 };
  }
}
