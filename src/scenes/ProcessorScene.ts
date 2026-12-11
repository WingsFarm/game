import Phaser from 'phaser';
import { BUILDINGS, stationSlots } from '../config/buildings';
import { FLOOR_HEIGHT, INSIDE_SCALE, INTERIOR } from '../config/layout';
import { SCREEN } from '../config/screens';
import { tapDock, tapStation } from '../core/actions';
import { builtFloors, findStation, stationsIn } from '../core/GameState';
import { WorkerState } from '../core/types';
import { createText } from '../render/text';
import { onTap } from '../render/ui/input';
import { PileView } from '../render/views/PileView';
import { StationView } from '../render/views/StationView';
import { WorkerSpot } from '../render/views/WorkerView';
import { BUILDING_LOOK, COLORS, INTERIOR_COLORS } from '../render/visuals';
import { ScreenScene } from './ScreenScene';

const SLAB = 6;
type Vis = Phaser.GameObjects.Rectangle | Phaser.GameObjects.Text;

/**
 * Any processor building (sawmill, workshop, a future smelter): cutaway with floors stacked
 * upward, each a row of station slots. Locked floors show "under construction". Dock by the door.
 * Everything is derived from buildings.ts floors + layout.ts, so new buildings need no new scene.
 */
export class ProcessorScene extends ScreenScene {
  private stationViews = new Map<string, StationView>();
  private floorOverlays: Vis[][] = [];
  private emptySlots: Vis[][] = [];
  private dock!: PileView;
  private groundY = 0;
  private floorH = 0;
  private colW = 0;

  constructor(private building: string) {
    super(building);
  }

  create() {
    this.stationViews = new Map();
    this.floorOverlays = [];
    this.emptySlots = [];
    super.create();
  }

  private get floors() {
    return BUILDINGS[this.building].floors!.length;
  }
  private floorBottom = (f: number) => this.groundY - f * this.floorH;
  private slotX = (col: number) => INTERIOR.margin + INTERIOR.dockW + this.colW * (col + 0.5);
  private dockX = () => INTERIOR.margin + INTERIOR.dockW / 2 + 2;

  protected build() {
    const W = SCREEN.width;
    const { margin, roofH, groundH, dockW, cols } = INTERIOR;
    const look = BUILDING_LOOK[this.building];
    this.floorH = FLOOR_HEIGHT[this.building];
    this.colW = Math.floor((W - 2 * margin - dockW) / cols);
    this.worldH = Math.max(SCREEN.view.h, 34 + roofH + this.floors * this.floorH + groundH);
    this.groundY = this.worldH - groundH;
    const top = this.floorBottom(this.floors);

    this.add.rectangle(0, this.groundY, W, 5, COLORS.grass).setOrigin(0, 0);
    this.add.rectangle(0, this.groundY + 5, W, groundH, COLORS.dirt).setOrigin(0, 0);
    // Cutaway shell: frame, roof with the name, then each floor's back wall and slab.
    this.add.rectangle(margin - 4, top - 4, W - 2 * margin + 8, this.groundY - top + 4, INTERIOR_COLORS.frame).setOrigin(0, 0);
    this.add.rectangle(margin - 8, top - roofH, W - 2 * margin + 16, roofH - 2, look.roof).setOrigin(0, 0);
    createText(this, W / 2, top - roofH / 2 - 1, BUILDINGS[this.building].name.toUpperCase()).setOrigin(0.5, 0.5);

    const slots = stationSlots(this.building);
    for (let f = 0; f < this.floors; f++) {
      const bottom = this.floorBottom(f);
      this.add.rectangle(margin, bottom - this.floorH, W - 2 * margin, this.floorH - SLAB, look.inside).setOrigin(0, 0);
      this.add.rectangle(margin - 4, bottom - SLAB, W - 2 * margin + 8, SLAB, INTERIOR_COLORS.slab).setOrigin(0, 0);
      createText(this, margin + 4, bottom - this.floorH + 4, `F${f + 1}`, COLORS.muted, 8);
      if (f > 0) this.ladder(bottom);

      
      slots.forEach((s, i) => {
        if (s.floor !== f) return;
        const col = slots.slice(0, i).filter((o) => o.floor === f).length;
        const x = this.slotX(col);
        const box = this.add.rectangle(x, bottom - SLAB - 22, 64, 40).setStrokeStyle(1, 0xffffff, 0.25);
        const label = createText(this, x, bottom - SLAB - 22, 'Empty slot', COLORS.muted, 8).setOrigin(0.5, 0.5);
        this.emptySlots[i] = [box, label];
      });

      const overlay = this.add.rectangle(margin, bottom - this.floorH, W - 2 * margin, this.floorH - SLAB, INTERIOR_COLORS.locked, 0.88).setOrigin(0, 0).setDepth(10);
      const t1 = createText(this, W / 2, bottom - this.floorH / 2 - 8, 'Under construction', '#f2c94c').setOrigin(0.5, 0.5).setDepth(10);
      const t2 = createText(this, W / 2, bottom - this.floorH / 2 + 8, 'Build Floor in Upgrades', COLORS.muted, 8).setOrigin(0.5, 0.5).setDepth(10);
      this.floorOverlays[f] = [overlay, t1, t2];
    }

    // Ground floor: open door on the left, dock pile next to it (tap = carry to the warehouse).
    this.add.rectangle(margin - 4, this.groundY - 44, 10, 44 - SLAB, INTERIOR_COLORS.door).setOrigin(0, 0);
    createText(this, this.dockX(), this.groundY - 74, 'Dock', COLORS.muted, 8).setOrigin(0.5, 1);
    this.dock = new PileView(this, this.dockX(), this.groundY - SLAB, INSIDE_SCALE);
    onTap(this.add.zone(this.dockX(), this.groundY - 40, dockW, 70), () => tapDock(this.ctx.state, this.building));
  }

  /** Ladder up through the slab from the floor below (decor: workers just appear upstairs). */
  private ladder(bottom: number) {
    const x = INTERIOR.margin + INTERIOR.dockW - 10;
    const from = bottom + this.floorH - SLAB;
    const to = bottom - 30;
    this.add.rectangle(x, to, 2, from - to, INTERIOR_COLORS.stairs).setOrigin(0, 0);
    this.add.rectangle(x + 10, to, 2, from - to, INTERIOR_COLORS.stairs).setOrigin(0, 0);
    for (let y = to + 6; y < from; y += 10) this.add.rectangle(x, y, 12, 2, INTERIOR_COLORS.stairs).setOrigin(0, 0);
  }

  protected refresh() {
    const { state } = this.ctx;
    const slots = stationSlots(this.building);
    const built = builtFloors(state, this.building);
    for (const st of stationsIn(state, this.building)) {
      let view = this.stationViews.get(st.id);
      if (!view) {
        const s = slots[st.slot];
        const col = slots.slice(0, st.slot).filter((o) => o.floor === s.floor).length;
        view = new StationView(
          this,
          this.slotX(col),
          this.floorBottom(s.floor) - SLAB,
          st,
          () => tapStation(state, st.id),
          () => this.openStation(st.id),
        );
        this.stationViews.set(st.id, view);
      }
      view.update(state, st);
    }
    const builtSlots = stationsIn(state, this.building).length;
    this.emptySlots.forEach((objs, i) => objs?.forEach((o) => o.setVisible(i >= builtSlots && slots[i].floor < built)));
    this.floorOverlays.forEach((objs, f) => objs.forEach((o) => o.setVisible(f >= built)));
    this.dock.update(state.buildings[this.building].dock, BUILDINGS[this.building].dockCapacity);
  }

  protected workerSpot(w: WorkerState, i: number): WorkerSpot | null {
    if (w.at !== this.building) return null;
    const t = w.task;
    const ground = this.groundY - SLAB;
    if (t?.stationId) {
      const st = findStation(this.ctx.state, t.stationId);
      if (st) {
        const slots = stationSlots(this.building);
        const s = slots[st.slot];
        const col = slots.slice(0, st.slot).filter((o) => o.floor === s.floor).length;
        const idx = Math.max(0, st.workers.indexOf(w.id));
        const side = idx % 2 === 0 ? -1 : 1;
        return { x: this.slotX(col) + side * (30 + Math.floor(idx / 2) * 10), y: this.floorBottom(s.floor) - SLAB, face: -side };
      }
    }
    if (t?.kind === 'haul' && w.carrying) return { x: this.dockX() + 16, y: ground, face: -1 };
    return { x: INTERIOR.margin + 8 + (i % 5) * 9, y: ground };
  }

  protected entrySpot() {
    return { x: INTERIOR.margin - 10, y: this.groundY - SLAB };
  }
}
