import { formatNum } from '../core/format';
import { WorldSky } from '../render/views/WorldSky';
import { anchor } from '../render/anchors';
import Phaser from 'phaser';
import { BUILDINGS, stationSlots } from '../config/buildings';
import { FLOOR_HEIGHT, INSIDE_SCALE, INTERIOR } from '../config/layout';
import { SCREEN } from '../config/screens';
import { tapStation } from '../core/actions';
import { RECIPE_BY_ID } from '../config/recipes';
import { resourceIcon } from '../render/ui/rows';
import { builtFloors, findStation, stationsIn } from '../core/GameState';
import { buyUpgrade, canBuy, getCost, isMaxed } from '../core/systems/upgradeSystem';
import { WorkerState } from '../core/types';
import { createText, UIText } from '../render/text';
import { Button, makeButton } from '../render/ui/Button';
import { isBlocked } from '../render/ui/input';
import { StationView } from '../render/views/StationView';
import { buildingSky, gableRoof, propTile } from '../render/views/BuildingShell';
import { WorkerSpot } from '../render/views/WorkerView';
import { STATION_TYPES } from '../config/stations';
import { UPGRADES } from '../config/upgrades';
import { icon, PAPER_TEXT, PROPS_ATLAS, useArt, useProps } from '../render/ui/skin';
import { BUILDING_ART, BUILDING_LOOK, BuildingArt, COLORS, INTERIOR_COLORS, STATION_ART } from '../render/visuals';
import { ScreenScene } from './ScreenScene';

const SLAB = 6;
type Vis = Phaser.GameObjects.Rectangle | Phaser.GameObjects.Image | Phaser.GameObjects.TileSprite | Phaser.GameObjects.NineSlice | UIText;

/**
 * Any processor building (sawmill, workshop, a future smelter): cutaway with floors stacked
 * upward, each a row of station slots. Locked floors show "under construction". Each finished batch
 * pops a crate out of the door toward the warehouse (just a picture: it's on the shelves already).
 * Everything is derived from buildings.ts floors + layout.ts, so new buildings need no new scene.
 */
export class ProcessorScene extends ScreenScene {
  /** Slot buttons sit on the ground floor, right where the sheets open: lift it above them. */
  protected liftForSheet = true;
  private stationViews = new Map<string, StationView>();
  private floorOverlays: Vis[][] = [];
  private emptySlots: Vis[][] = [];
  /** "New Saw" + price button, shown in the next empty slot when the building's addStation upgrade is a slot button. */
  private slotBuy: { title: UIText; button: Button }[] = [];
  /** Batches each station had finished when last drawn (a new one pops a crate). */
  private batchesSeen = new Map<string, number>();
  private groundY = 0;
  private floorH = 0;
  private colW = 0;
  private art: BuildingArt | undefined;

  constructor(private building: string) {
    super(building);
  }

  create() {
    this.stationViews = new Map();
    this.floorOverlays = [];
    this.emptySlots = [];
    this.slotBuy = [];
    super.create();
  }

  /** Floors drawn: the open ones plus one "under construction" teaser above them (locked floors beyond stay hidden). */
  private floors = 1;
  private get allFloors() {
    return BUILDINGS[this.building].floors!.length;
  }
  /** Floors with stations, plus the floor holding the next slot the player can buy. */
  private openFloors(): number {
    const state = this.ctx.state;
    const slots = stationSlots(this.building);
    const buy = this.slotUpgrade();
    const next = buy && !isMaxed(state, buy) ? slots[stationsIn(state, this.building).length]?.floor : undefined;
    return Math.max(1, builtFloors(state, this.building), next === undefined ? 0 : next + 1);
  }
  private visibleFloors() {
    return Math.min(this.allFloors, this.openFloors() + 1);
  }
  private floorBottom = (f: number) => this.groundY - f * this.floorH;
  private slotX = (col: number) => INTERIOR.margin + INTERIOR.dockW + this.colW * (col + 0.5);
  private dockX = () => INTERIOR.margin + INTERIOR.dockW / 2 + 2;

  protected build() {
    const W = SCREEN.width;
    const { margin, roofH, groundH, dockW, cols } = INTERIOR;
    const look = BUILDING_LOOK[this.building];
    this.art = useProps(this) ? BUILDING_ART[this.building] : undefined;
    this.floors = this.visibleFloors();
    this.floorH = FLOOR_HEIGHT[this.building];
    this.colW = Math.floor((W - 2 * margin - dockW) / cols);
    this.worldH = Math.max(SCREEN.view.h, 34 + roofH + this.floors * this.floorH + groundH);
    this.groundY = this.worldH - groundH;
    const top = this.floorBottom(this.floors);

    if (this.art) this.sky(this.art, top);
    this.add.rectangle(0, this.groundY, W, 5, COLORS.grass).setOrigin(0, 0);
    this.add.rectangle(0, this.groundY + 5, W, groundH, COLORS.dirt).setOrigin(0, 0);
    // Cutaway shell: frame, roof with the name, then each floor's back wall and slab.
    this.add.rectangle(margin - 4, top - 4, W - 2 * margin + 8, this.groundY - top + 4, INTERIOR_COLORS.frame).setOrigin(0, 0);
    if (this.art) this.gableRoof(this.art, top);
    else {
      this.add.rectangle(margin - 8, top - roofH, W - 2 * margin + 16, roofH - 2, look.roof).setOrigin(0, 0);
      createText(this, W / 2, top - roofH / 2 - 1, BUILDINGS[this.building].name.toUpperCase()).setOrigin(0.5, 0.5);
    }

    const slots = stationSlots(this.building);
    for (let f = 0; f < this.floors; f++) {
      const bottom = this.floorBottom(f);
      if (this.art) this.timberFloor(this.art, bottom);
      else {
        this.add.rectangle(margin, bottom - this.floorH, W - 2 * margin, this.floorH - SLAB, look.inside).setOrigin(0, 0);
        this.add.rectangle(margin - 4, bottom - SLAB, W - 2 * margin + 8, SLAB, INTERIOR_COLORS.slab).setOrigin(0, 0);
      }
      if (this.allFloors > 1) createText(this, margin + 4, bottom - this.floorH + (this.art ? 14 : 4), `F${f + 1}`, COLORS.muted, 8).setDepth(2);
      if (f > 0) this.ladder(bottom);

      
      slots.forEach((s, i) => {
        if (s.floor !== f) return;
        const col = slots.slice(0, i).filter((o) => o.floor === f).length;
        const x = this.slotX(col);
        if (this.art) {
          // Chalk outline on the floor + which upgrade fills it.
          const mark = this.add.image(x, bottom - SLAB, PROPS_ATLAS.key, 'prop_slot_empty').setOrigin(0.5, 1).setScale(INSIDE_SCALE).setDepth(1);
          const label = createText(this, x, bottom - SLAB - 40, this.slotHint(), COLORS.muted, 8).setOrigin(0.5, 0.5).setDepth(1);
          this.emptySlots[i] = [mark, label];
        } else {
          const box = this.add.rectangle(x, bottom - SLAB - 22, 64, 40).setStrokeStyle(1, 0xffffff, 0.25);
          const label = createText(this, x, bottom - SLAB - 22, 'Empty slot', COLORS.muted, 8).setOrigin(0.5, 0.5);
          this.emptySlots[i] = [box, label];
        }
        const buy = this.slotUpgrade();
        if (buy) {
          const top = bottom - SLAB - 62;
          const title = createText(this, x, top, `New ${STATION_TYPES[s.type].name}`).setOrigin(0.5, 0.5).setDepth(3);
          const button = makeButton(this, x - 36, top + 10, 72, 24, ' ', () => this.buySlot(buy.id), { icon: 'icon_coins', iconPos: 'left', tapOnRelease: true });
          button.objects.forEach((o) => (o as unknown as Phaser.GameObjects.Components.Depth).setDepth(3));
          if (!this.slotBuy.some(Boolean)) anchor(`slot:${this.building}`, button.bg);
          this.slotBuy[i] = { title, button };
        }
      });

      this.floorOverlays[f] = this.art ? this.scaffolding(this.art, bottom) : this.lockedOverlay(bottom);
    }

    // Ground floor: open door on the left (finished goods pop out of it to the warehouse).
    if (this.art) this.add.image(margin - 6, this.groundY - SLAB, PROPS_ATLAS.key, this.art.door).setOrigin(0, 1).setScale(INSIDE_SCALE).setDepth(1);
    else this.add.rectangle(margin - 4, this.groundY - 44, 10, 44 - SLAB, INTERIOR_COLORS.door).setOrigin(0, 0).setDepth(1);
    if (this.art?.dockDecor) this.add.image(this.dockX(), this.groundY - this.floorH + 74, PROPS_ATLAS.key, this.art.dockDecor).setScale(INSIDE_SCALE).setDepth(1);
  }

  // --- Pixel-art shell (BUILDING_ART) ----------------------------------------------------------

  /** A props-atlas tile repeated over a screen rect (tiles are in art px, drawn at INSIDE_SCALE). */
  private tile(x: number, y: number, w: number, h: number, frame: string, depth = 0) {
    return propTile(this, x, y, w, h, frame, depth);
  }

  private sky(art: BuildingArt, top: number) {
    // Weather and light outside (global day / weather, same as Base): over the sky and hills only.
    this.worldSky = new WorldSky(this, this.ctx, { top: this.viewTop(), horizon: top - 10, landBottom: top + 60, rainBottom: top, lightDepth: 0, rainDepth: 0, clouds: buildingSky(this, art, top) });
  }

  private gableRoof(art: BuildingArt, top: number) {
    gableRoof(this, art.roof, art.sign, BUILDINGS[this.building].name, top);
  }

  /** Unbuilt floor: dimmed wall behind scaffolding, caution tape, and a board saying what unlocks it. */
  private scaffolding(art: BuildingArt, bottom: number): Vis[] {
    const W = SCREEN.width;
    const { margin } = INTERIOR;
    const S = INSIDE_SCALE;
    const ceil = bottom - this.floorH;
    const h = this.floorH - SLAB;
    const mid = ceil + h / 2;
    const dim = this.add.rectangle(margin, ceil, W - 2 * margin, h, 0x21101b, 0.62).setOrigin(0, 0).setDepth(10);
    const poles = this.tile(margin, ceil, W - 2 * margin, h, art.scaffold, 10);
    const tape = this.tile(margin, Math.round(mid - 30), W - 2 * margin, 4 * S, art.tape, 10);
    const t1 = createText(this, W / 2, mid - 6, 'Under construction', '#f2c94c').setOrigin(0.5, 0.5).setDepth(12);
    const t2 = createText(this, W / 2, mid + 8, this.unlockHint(), PAPER_TEXT.body, 8).setOrigin(0.5, 0.5).setDepth(12);
    const signW = Math.ceil(Math.max(t1.width, t2.width) / S) + 12; // art px
    const sign = this.add.nineslice(W / 2, mid + 1, PROPS_ATLAS.key, art.sign, signW, 20, 4, 4, 4, 4).setScale(S).setDepth(11);
    t1.setColor(PAPER_TEXT.title);
    return [dim, poles, tape, sign, t1, t2];
  }

  /** Placeholder locked-floor overlay. */
  private lockedOverlay(bottom: number): Vis[] {
    const W = SCREEN.width;
    const { margin } = INTERIOR;
    const overlay = this.add.rectangle(margin, bottom - this.floorH, W - 2 * margin, this.floorH - SLAB, INTERIOR_COLORS.locked, 0.88).setOrigin(0, 0).setDepth(10);
    const t1 = createText(this, W / 2, bottom - this.floorH / 2 - 8, 'Under construction', '#f2c94c').setOrigin(0.5, 0.5).setDepth(10);
    const t2 = createText(this, W / 2, bottom - this.floorH / 2 + 8, this.unlockHint(), COLORS.muted, 8).setOrigin(0.5, 0.5).setDepth(10);
    return [overlay, t1, t2];
  }

  /** How an unbuilt floor gets built: a Build Floor upgrade, or filling the floor below slot by slot. */
  private unlockHint(): string {
    const u = UPGRADES.find((d) => d.effect.type === 'addFloor' && d.effect.building === this.building);
    return u ? `${u.name} in Upgrades` : 'Fill the floor below first';
  }

  /** One floor: wall, lower wainscot, shelf, ceiling beam, posts between columns, windows, floor boards. */
  private timberFloor(art: BuildingArt, bottom: number) {
    const W = SCREEN.width;
    const { margin, dockW, cols } = INTERIOR;
    const S = INSIDE_SCALE;
    const ceil = bottom - this.floorH;
    this.tile(margin, ceil, W - 2 * margin, this.floorH - SLAB, art.wall);
    if (art.wainscot) this.tile(margin, bottom - SLAB - 12 * S, W - 2 * margin, 12 * S, art.wainscot);
    if (art.shelf) this.tile(margin + dockW, ceil + 6 * S, W - 2 * margin - dockW, 12 * S, art.shelf);
    if (art.window) for (let c = 0; c < cols; c++) this.add.image(this.slotX(c), ceil + 22, PROPS_ATLAS.key, art.window).setOrigin(0.5, 0).setScale(S);
    const postW = 6 * S;
    const posts = [margin, margin + dockW, ...Array.from({ length: cols - 1 }, (_, k) => margin + dockW + this.colW * (k + 1)), W - margin];
    for (const px of posts) this.tile(Math.round(px - postW / 2), ceil, postW, this.floorH - SLAB, art.post, 1);
    this.tile(margin - 6, ceil, W - 2 * margin + 12, 6 * S, art.beam, 1);
    this.tile(margin - 6, bottom - SLAB, W - 2 * margin + 12, SLAB, art.floor, 1);
  }

  /** Label for an empty station slot: the upgrade that builds it. */
  private slotHint(): string {
    const u = UPGRADES.find((d) => d.effect.type === 'addStation' && d.effect.building === this.building);
    if (u?.slotButton) return 'Locked';
    return u ? `Buy ${u.name}` : 'Empty slot';
  }

  /** The addStation upgrade bought from the empty slot itself, if this building has one. */
  private slotUpgrade() {
    return UPGRADES.find((d) => d.slotButton && d.effect.type === 'addStation' && d.effect.building === this.building);
  }

  private buySlot(id: string) {
    if (isBlocked(this, this.input.activePointer)) return;
    if (buyUpgrade(this.ctx.state, id)) this.ctx.save();
  }

  /** Ladder up through the slab from the floor below (decor: workers just appear upstairs). */
  private ladder(bottom: number) {
    const x = INTERIOR.margin + INTERIOR.dockW - 10;
    const from = bottom + this.floorH - SLAB;
    const to = bottom - 30;
    if (this.art) {
      const S = INSIDE_SCALE;
      this.tile(x - 6, to, 12 * S, Math.ceil((from - to) / (8 * S)) * 8 * S, this.art.ladder, 1);
      return;
    }
    this.add.rectangle(x, to, 2, from - to, INTERIOR_COLORS.stairs).setOrigin(0, 0);
    this.add.rectangle(x + 10, to, 2, from - to, INTERIOR_COLORS.stairs).setOrigin(0, 0);
    for (let y = to + 6; y < from; y += 10) this.add.rectangle(x, y, 12, 2, INTERIOR_COLORS.stairs).setOrigin(0, 0);
  }

  protected refresh() {
    const { state } = this.ctx;
    // A floor opened: redraw with the next teaser floor above it.
    if (this.visibleFloors() !== this.floors) {
      this.scene.restart();
      return;
    }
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
      if (st.job) this.lastOutput.set(st.id, Object.keys(RECIPE_BY_ID[st.job.recipe].output)[0]);
      const done = st.batches ?? 0;
      const seen = this.batchesSeen.get(st.id);
      if (seen !== undefined && done > seen && st.job === null) this.popCrate(st, view);
      this.batchesSeen.set(st.id, done);
    }
    const builtSlots = stationsIn(state, this.building).length;
    const buy = this.slotUpgrade();
    const canAdd = !!buy && !isMaxed(state, buy);
    // Floors you can see into: those with stations, plus the one holding the next slot you can buy.
    const nextFloor = canAdd ? slots[builtSlots]?.floor : undefined;
    const open = (f: number) => f < built || f === nextFloor;
    this.emptySlots.forEach((objs, i) => {
      const empty = i >= builtSlots && open(slots[i].floor);
      // The next slot shows the buy button instead of its "Locked" label.
      objs?.forEach((o, k) => o.setVisible(empty && !(k === 1 && canAdd && i === builtSlots)));
    });
    this.slotBuy.forEach((b, i) => {
      if (!b) return;
      const show = canAdd && i === builtSlots;
      b.title.setVisible(show);
      b.button.setVisible(show);
      if (!show) return;
      const cost = getCost(state, buy!);
      b.button.label.setText(`${formatNum(cost)}c`);
      b.button.setEnabled(canBuy(state, buy!));
    });
    this.floorOverlays.forEach((objs, f) => objs.forEach((o) => o.setVisible(!open(f))));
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
        const stand = (this.art && STATION_ART[st.type]?.stand) || 30;
        return { x: this.slotX(col) + side * (stand + Math.floor(idx / 2) * 10), y: this.floorBottom(s.floor) - SLAB, face: -side };
      }
    }
    return { x: INTERIOR.margin + 8 + (i % 5) * 9, y: ground };
  }

  /** A crate (the output's icon) hops off the station and slides out of the door, then fades. */
  private popCrate(st: { id: string; slot: number }, view: StationView) {
    const last = this.lastOutput.get(st.id);
    if (!last) return;
    const from = view.anchorPoint();
    const crate = useArt(this) ? icon(this, from.x, from.y, resourceIcon(last)) : this.add.rectangle(from.x, from.y, 8, 8, 0xc89a5a).setStrokeStyle(1, 0x5a3a1a);
    crate.setDepth(6);
    const toX = this.dockX();
    const toY = this.groundY - SLAB - 8;
    this.tweens.add({ targets: crate, y: from.y - 10, duration: 160, ease: 'Quad.easeOut' });
    this.tweens.add({ targets: crate, x: toX, y: toY, delay: 160, duration: 520, ease: 'Quad.easeIn' });
    this.tweens.add({ targets: crate, alpha: 0, delay: 620, duration: 180, onComplete: () => crate.destroy() });
  }
  /** Output of the batch each station ran last (set while a batch runs; the crate shows it). */
  private lastOutput = new Map<string, string>();

  protected entrySpot() {
    return { x: INTERIOR.margin - 10, y: this.groundY - SLAB };
  }
}
