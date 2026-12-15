import { WorldSky } from '../render/views/WorldSky';
import Phaser from 'phaser';
import { INSIDE_SCALE } from '../config/layout';
import { DESIGN_VIEW_H, SCREEN } from '../config/screens';
import { WorkerState } from '../core/types';
import { GameContext, getContext } from '../GameContext';
import { isBlocked } from '../render/ui/input';
import { WorkerSpot, WorkerView } from '../render/views/WorkerView';
import { CartSprite, loadFrames } from '../render/views/CartView';
import { OwnerView } from '../render/views/OwnerView';
import { Walker } from '../core/types';
import { FOREST } from '../config/layout';
import { COLORS } from '../render/visuals';
import { layoutCamera, layoutPoint } from '../render/resolution';

/**
 * Base for the map and building screens. Draws into the area between the top bar and the
 * bottom nav, scrolls vertically when the screen is taller than that, and draws the workers
 * that are at this screen. The simulation itself runs in HudScene, whatever screen is open.
 */
export abstract class ScreenScene extends Phaser.Scene {
  protected ctx!: GameContext;
  /**
   * World height of this screen: scrolls if taller than the view. Shorter (fixed-layout screens drawn
   * for DESIGN_VIEW_H on a tall phone): bottom-aligned, the camera shows extra space above y 0, which
   * the scene fills (sky, wall) from viewTop().
   */
  protected worldH: number = DESIGN_VIEW_H;
  protected workerScale = INSIDE_SCALE;
  private workerViews = new Map<number, WorkerView>();
  private firstSync = true;
  /** The owner pushing the cart through this screen (no hauler yet): drawn while here. */
  private cartOwner: { owner: OwnerView; cart: CartSprite } | null = null;
  /** Sky, light and weather of a world screen (made in build() by screens that show the outside). */
  protected worldSky: WorldSky | null = null;

  create() {
    this.ctx = getContext(this);
    this.workerViews = new Map();
    this.firstSync = true;
    this.cartOwner = null;
    this.worldSky = null;
    const cam = this.cameras.main;
    layoutCamera(cam, SCREEN.view);
    cam.setBackgroundColor(COLORS.sky);
    this.build();
    this.lift = 0;
    this.setBoundsFor(0);
    cam.scrollY = this.worldH; // clamped: start at the bottom (ground floor)
    if (this.worldH > SCREEN.view.h) this.setupScroll();
  }

  /** Lift the ground floor above an open bottom sheet (building screens: the slot buttons sit low). */
  protected liftForSheet = false;
  private lift = 0;

  /** Camera bounds, with `lift` px of room below the world so the bottom can scroll up past the sheet. */
  private setBoundsFor(lift: number) {
    const top = this.viewTop();
    this.cameras.main.setBounds(0, top, SCREEN.width, Math.max(this.worldH - top, SCREEN.view.h) + lift);
  }

  private updateLift() {
    const lift = this.liftForSheet ? ((this.registry.get('sheetH') as number | undefined) ?? 0) : 0;
    if (lift === this.lift) return;
    const cam = this.cameras.main;
    // worldView, not scrollY: a zoomed camera's scrollY is offset from the top of what it shows.
    const atBottom = cam.worldView.bottom >= cam.getBounds().bottom - 2;
    this.lift = lift;
    this.setBoundsFor(lift);
    if (atBottom) cam.scrollY = 1e6; // clamped: the bottom stays in view, above the sheet
  }

  update(_time: number, deltaMs: number) {
    this.updateLift();
    this.worldSky?.update();
    this.refresh();
    this.syncWorkers(deltaMs / 1000);
    this.syncCartOwner();
  }

  /** Where a walker (map x / inside x) is drawn on this screen, or null if it isn't here. */
  protected walkerSpot(o: Walker): { x: number; y: number } | null {
    return o.at === this.scene.key && o.ix !== undefined ? { x: o.ix, y: this.entrySpot().y } : null;
  }

  /** Scale of the owner and cart while pushing it across this screen. */
  protected get pusherScale() {
    return this.workerScale;
  }

  private syncCartOwner() {
    const c = this.ctx.state.cart;
    const o = c.pusher === 0 ? c.owner : undefined;
    const spot = o ? this.walkerSpot(o) : null;
    if (!spot) {
      this.cartOwner?.owner.sprite?.destroy();
      this.cartOwner?.cart.destroy();
      this.cartOwner = null;
      return;
    }
    if (!this.cartOwner) {
      this.cartOwner = { owner: new OwnerView(this, spot.x, spot.y, this.pusherScale, 5.2), cart: new CartSprite(this, this.pusherScale, 5.3) };
      this.cartOwner.owner.setVisible(true);
    }
    const { owner, cart } = this.cartOwner;
    // Pushed ahead of the owner: out toward the door, back toward the cart's home.
    owner.follow(spot.x, spot.y);
    const face = owner.facing;
    cart.update(spot.x + face * FOREST.pushDX * (this.pusherScale / 2), spot.y, face, loadFrames(c.load));
  }

  /**
   * Top of the visible world: negative when the view is taller than the world (bottom-aligned),
   * else 0. A screen may override it to crop its top (set worldH = viewTop() + view.h then).
   */
  protected viewTop() {
    return Math.min(0, this.worldH - SCREEN.view.h);
  }

  /** Create the static scene and views. */
  protected abstract build(): void;
  /** Update views from state every frame. */
  protected abstract refresh(): void;
  /** Where to draw a worker on this screen, or null if it isn't here. */
  protected abstract workerSpot(w: WorkerState, indexHere: number): WorkerSpot | null;
  /** Where workers appear when they walk in (the door). */
  protected entrySpot(): { x: number; y: number } {
    return { x: 0, y: this.worldH - 40 };
  }

  private syncWorkers(dt: number) {
    const { state } = this.ctx;
    const alive = new Set<number>();
    let index = 0;
    for (const w of state.workers) {
      let spot = this.workerSpot(w, index);
      // Walking (core moves them inside screens too) or pushing the cart: draw them where the simulation has them.
      if (spot && w.at === this.scene.key && w.ix !== undefined && (w.walking || w.task?.kind === 'cart')) spot = { ...spot, x: w.ix, y: this.entrySpot().y, snap: true };
      if (!spot) continue;
      index++;
      alive.add(w.id);
      let view = this.workerViews.get(w.id);
      if (!view) {
        view = new WorkerView(this, w.id, this.workerScale);
        // Workers already here when the screen opens stand at their spot; newcomers walk in.
        const from = this.firstSync || spot.snap ? spot : this.entrySpot();
        view.place(from.x, from.y);
        this.workerViews.set(w.id, view);
      }
      view.update(state, w, spot, dt);
    }
    for (const [id, view] of this.workerViews) {
      if (!alive.has(id)) {
        view.destroy();
        this.workerViews.delete(id);
      }
    }
    this.firstSync = false;
  }

  /** Drag (touch or mouse) or wheel to scroll a tall screen (workshop floors). */
  private setupScroll() {
    const cam = this.cameras.main;
    let lastY: number | null = null;
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      const { y } = layoutPoint(p);
      const inView = y >= SCREEN.view.y && y < SCREEN.view.y + SCREEN.view.h;
      lastY = inView && !isBlocked(this, p) ? y : null;
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!p.isDown || lastY === null) return;
      // A sideways swipe between worlds (HudScene) owns this drag.
      if (this.registry.get('gesture') === 'h') return;
      const { y } = layoutPoint(p);
      cam.scrollY -= y - lastY;
      lastY = y;
    });
    this.input.on('pointerup', () => (lastY = null));
    this.input.on('wheel', (_p: Phaser.Input.Pointer, _over: unknown, _dx: number, dy: number) => (cam.scrollY += dy * 0.5));
  }

  /** Ask the HUD to show a screen / sheet. */
  protected goTo(screen: string) {
    this.game.events.emit('ui:goto', screen);
  }
  protected openStation(stationId: string) {
    this.game.events.emit('ui:station', stationId);
  }
}
