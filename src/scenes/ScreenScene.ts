import Phaser from 'phaser';
import { INSIDE_SCALE } from '../config/layout';
import { DESIGN_VIEW_H, SCREEN } from '../config/screens';
import { WorkerState } from '../core/types';
import { GameContext, getContext } from '../GameContext';
import { isBlocked } from '../render/ui/input';
import { WorkerSpot, WorkerView } from '../render/views/WorkerView';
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

  create() {
    this.ctx = getContext(this);
    this.workerViews = new Map();
    this.firstSync = true;
    const cam = this.cameras.main;
    layoutCamera(cam, SCREEN.view);
    cam.setBackgroundColor(COLORS.sky);
    this.build();
    const top = this.viewTop();
    cam.setBounds(0, top, SCREEN.width, Math.max(this.worldH - top, SCREEN.view.h));
    cam.scrollY = this.worldH; // clamped: start at the bottom (ground floor)
    if (this.worldH > SCREEN.view.h) this.setupScroll();
  }

  update(_time: number, deltaMs: number) {
    this.refresh();
    this.syncWorkers(deltaMs / 1000);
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
      const spot = this.workerSpot(w, index);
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
