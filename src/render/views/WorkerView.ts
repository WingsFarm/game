import Phaser from 'phaser';
import { BALANCE } from '../../config/balance';
import { GENERALIST_COLOR, ROLE_BY_ID } from '../../config/roles';
import { chopMult, roleMult, workerSpeed } from '../../core/stats';
import { GameState, Phase, WorkerState } from '../../core/types';
import { createVisual, VisualObject } from '../shapes';
import { CHAR_ANIMS, CHAR_ORIGIN_Y, CharAction, charAnimKey, charTexture, lookSpec, useChars } from '../characters';
import { CartSprite, loadFrames } from './CartView';
import { FOREST } from '../../config/layout';
import { findStation } from '../../core/GameState';
import { giantPlayable } from '../../core/giant';
import { IdleMotion, IdlePose } from './IdleMotion';
import { taskIconName } from '../ui/rows';
import { icon, useArt } from '../ui/skin';

/**
 * Chop strip frame by swing progress (core: the axe lands when the worker's timer wraps): strike right
 * after the hit, follow-through, ready, wind-up, overhead.
 */
const CHOP_FRAMES: [number, number][] = [
  [0.15, 3],
  [0.3, 4],
  [0.45, 0],
  [0.7, 1],
  [1, 2],
];
import { TASK_ANIM, WORKER_HEIGHT, WorkerAction, workerAnim, workerLook, workerVisual } from '../visuals';

/** Where a screen scene wants a worker drawn. snap = follow exactly (map); otherwise the view walks there. */
export interface WorkerSpot {
  x: number;
  y: number;
  /** Facing once arrived: 1 right, -1 left. */
  face?: number;
  snap?: boolean;
}

/** Animation for the worker's phase / task once standing at its spot. */
function actionFor(w: WorkerState): WorkerAction {
  if (w.phase === Phase.MOVING || w.phase === Phase.HOMEWARD) return 'walk';
  if (w.phase === Phase.WORKING && w.task) return TASK_ANIM[w.task.kind];
  return 'idle';
}

/**
 * Nothing to do right now: no task, or standing at a station / the Giant that can't make progress
 * (a saw waiting for logs would otherwise swing at thin air). Those workers fidget instead.
 */
function resting(state: GameState, w: WorkerState): boolean {
  if (w.phase === Phase.IDLE) return true;
  if (w.phase !== Phase.WORKING || !w.task) return false;
  if (w.task.stationId && (w.task.kind === 'operate' || w.task.kind === 'assemble')) return !findStation(state, w.task.stationId)?.job;
  if (w.task.kind === 'giant') return !giantPlayable(state);
  return false;
}

/**
 * A worker drawn in a screen scene. Position comes from the scene (map x, or a spot inside a building);
 * inside buildings the view walks to the spot itself — cosmetic only, the simulation is unaffected.
 */
export class WorkerView {
  private body: VisualObject;
  /** Role marker: a short colored bar under the feet. */
  private marker: Phaser.GameObjects.Rectangle;
  /** Small colored item above the head while carrying. */
  /** What they're doing, as a small icon above their head (none while asleep / indoors at home). */
  private taskIcon: Phaser.GameObjects.Image | null = null;
  private taskIconFrame = '';
  private look: number;
  /** Modular character texture (chars kit) in use, or '' with the old PixelLab sheet. */
  private texKey = '';
  private chars: boolean;
  private x = 0;
  private y = 0;
  private facing = 1;
  /** The Forest cart while this worker pushes it. */
  private cart: CartSprite | null = null;
  /** Fidgets while resting (hops, stretches, sitting, looking around). */
  private idle = new IdleMotion();
  private pose: IdlePose | null = null;

  constructor(scene: Phaser.Scene, workerId: number, private scale = 1) {
    this.look = workerLook(workerId);
    this.chars = useChars(scene);
    this.body = this.chars
      ? scene.add.sprite(0, 0, '__DEFAULT').setOrigin(0.5, CHAR_ORIGIN_Y).setDepth(5).setScale(scale)
      : createVisual(scene, workerVisual(), 0, 0).setDepth(5).setScale(scale);
    this.marker = scene.add.rectangle(0, 0, 8 * scale, 2 * scale, GENERALIST_COLOR).setOrigin(0.5, 0).setDepth(5);
    if (useArt(scene)) this.taskIcon = icon(scene, 0, 0, 'icon_worker').setDepth(6).setDisplaySize(5 * scale, 5 * scale).setAlpha(0.95);
  }

  place(x: number, y: number) {
    this.x = x;
    this.y = y;
  }

  update(state: GameState, w: WorkerState, spot: WorkerSpot, dt: number) {
    let moving = false;
    if (spot.snap || Math.abs(spot.y - this.y) > 2) {
      if (spot.x !== this.x) this.facing = spot.x > this.x ? 1 : -1;
      moving = !!spot.snap && spot.x !== this.x;
      this.x = spot.x;
      this.y = spot.y;
    } else if (spot.x !== this.x) {
      // Same pace as the simulation's walk inside screens.
      const step = workerSpeed(state) * BALANCE.worker.insideSpeed * dt;
      const dx = spot.x - this.x;
      this.facing = dx > 0 ? 1 : -1;
      this.x = Math.abs(dx) <= step ? spot.x : this.x + Math.sign(dx) * step;
      moving = true;
    }
    if (!moving && spot.face) this.facing = spot.face;
    // Resting workers fidget (modular characters only: the poses use their idle / cheer frames).
    const rest = this.chars && !moving && resting(state, w);
    if (rest) this.pose = this.idle.update(dt);
    else if (this.pose) {
      this.pose = null;
      this.idle.reset();
    }
    if (this.pose?.face) this.facing = this.pose.face;

    const x = Math.round(this.x);
    const y = Math.round(this.y);
    // Lift on the render px grid (scale = render px per art px).
    this.body.setPosition(x, y - Math.round((this.pose?.lift ?? 0) * this.scale * 1.5) / 1.5);
    if (this.body instanceof Phaser.GameObjects.Sprite) this.animate(state, w, this.body, moving);
    this.marker.setPosition(x, y + 1).setFillStyle(w.role ? ROLE_BY_ID[w.role].color : GENERALIST_COLOR);
    // Pushing the cart (out to the Sawmill or back): it rolls ahead of them.
    const pushing = w.task?.kind === 'cart' && w.task.leg !== 'fetch';
    if (pushing && !this.cart) this.cart = new CartSprite(this.body.scene, this.scale, 5.3);
    if (!pushing && this.cart) {
      this.cart.destroy();
      this.cart = null;
    }
    this.cart?.update(x + this.facing * FOREST.pushDX * (this.scale / 2), y, this.facing, w.task?.leg === 'out' ? loadFrames(state.cart.load) : []);
    if (this.taskIcon) {
      const show = w.phase !== Phase.SLEEPING;
      this.taskIcon.setVisible(show);
      if (show) {
        const frame = taskIconName(state, w);
        if (frame !== this.taskIconFrame) {
          this.taskIconFrame = frame;
          this.taskIcon.setFrame(frame).setDisplaySize(5 * this.scale, 5 * this.scale);
        }
        this.taskIcon.setPosition(x, y - (WORKER_HEIGHT + 6) * this.scale - (this.pose?.lift ?? 0) * this.scale);
      }
    }
  }

  private animate(state: GameState, w: WorkerState, sprite: Phaser.GameObjects.Sprite, moving: boolean) {
    sprite.setFlipX(this.facing < 0);
    const action = moving ? 'walk' : actionFor(w);
    let key = workerAnim(this.look, action);
    if (this.chars && w.look) {
      // Recompose when the role (tool) or the worn gear changes; cached per look + gear.
      const tex = charTexture(sprite.scene, lookSpec(w.look, w.role, w.gear));
      if (tex !== this.texKey) {
        this.texKey = tex;
        sprite.setTexture(tex, 0);
      }
      key = charAnimKey(tex, (action === 'mine' ? 'work' : action) as CharAction);
    }
    if (!sprite.scene.anims.exists(key)) return; // global animation (from the Aseprite tags)
    const pose = this.pose;
    sprite.setScale(this.scale * (pose?.sx ?? 1), this.scale * (pose?.sy ?? 1));
    if (pose && this.chars) {
      const tex = this.texKey;
      if (pose.hold !== undefined) {
        sprite.anims.stop();
        sprite.setFrame(CHAR_ANIMS[pose.anim].start + pose.hold);
      } else {
        sprite.play({ key: charAnimKey(tex, pose.anim), repeat: -1 }, true);
        sprite.anims.timeScale = 1;
      }
      return;
    }
    // Chopping a tree: one swing per BALANCE.worker.swing, frames driven by the simulation's swing timer
    // so the axe lands exactly when the chop effort does.
    if (this.chars && !moving && w.phase === Phase.WORKING && w.task?.kind === 'chop') {
      sprite.anims.stop();
      const q = (w.timer % BALANCE.worker.swing) / BALANCE.worker.swing;
      sprite.setFrame(CHAR_ANIMS.chop.start + (CHOP_FRAMES.find(([end]) => q < end)?.[1] ?? 2));
      return;
    }
    sprite.play({ key, repeat: -1 }, true); // true = keep going if already playing
    // Animation speed follows the stats so feet don't slide and swings match the work rate.
    const kind = w.task?.kind;
    let ts = 1;
    if (action === 'walk' || action === 'carry') ts = workerSpeed(state) / BALANCE.worker.speed;
    else if (w.phase === Phase.WORKING && kind) ts = (kind === 'chop' ? chopMult(state) : 1) * roleMult(w, kind);
    sprite.anims.timeScale = ts;
  }

  destroy() {
    this.cart?.destroy();
    this.body.destroy();
    this.marker.destroy();
    this.taskIcon?.destroy();
  }
}
