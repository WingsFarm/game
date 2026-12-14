import Phaser from 'phaser';
import { BALANCE } from '../../config/balance';
import { RESOURCE_BY_ID } from '../../config/resources';
import { GENERALIST_COLOR, ROLE_BY_ID } from '../../config/roles';
import { chopMult, roleMult, workerSpeed } from '../../core/stats';
import { GameState, Phase, WorkerState } from '../../core/types';
import { createVisual, VisualObject } from '../shapes';
import { GEAR_BY_ID } from '../../config/gear';
import { HOUSE_ATLAS, useHouseArt } from '../ui/skin';
import { CHAR_ORIGIN_Y, CharAction, charAnimKey, charTexture, lookSpec, useChars } from '../characters';
import { COLORS, TASK_ANIM, WORKER_HEIGHT, WorkerAction, workerAnim, workerLook, workerVisual } from '../visuals';

/** Hat placement on the worker sprite (sprite px): height of the head top above the feet, forward shift. */
const HAT_Y = 22;
const HAT_DX = 0;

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
  if (w.carrying) return 'carry';
  if (w.phase === Phase.MOVING || w.phase === Phase.HOMEWARD) return 'walk';
  if (w.phase === Phase.WORKING && w.task) return TASK_ANIM[w.task.kind];
  return 'idle';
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
  private item: Phaser.GameObjects.Rectangle;
  /** Worn hat (gear), drawn on the head. */
  private hat: Phaser.GameObjects.Image | null = null;
  private look: number;
  /** Modular character texture (chars kit) in use, or '' with the old PixelLab sheet. */
  private texKey = '';
  private chars: boolean;
  private x = 0;
  private y = 0;
  private facing = 1;

  constructor(scene: Phaser.Scene, workerId: number, private scale = 1) {
    this.look = workerLook(workerId);
    this.chars = useChars(scene);
    this.body = this.chars
      ? scene.add.sprite(0, 0, '__DEFAULT').setOrigin(0.5, CHAR_ORIGIN_Y).setDepth(5).setScale(scale)
      : createVisual(scene, workerVisual(), 0, 0).setDepth(5).setScale(scale);
    this.marker = scene.add.rectangle(0, 0, 8 * scale, 2 * scale, GENERALIST_COLOR).setOrigin(0.5, 0).setDepth(5);
    this.item = scene.add.rectangle(0, 0, 4 * scale, 4 * scale, 0xffffff).setStrokeStyle(1, COLORS.outline).setDepth(6).setVisible(false);
    if (useHouseArt(scene)) this.hat = scene.add.image(0, 0, HOUSE_ATLAS.key, 'hat_common').setOrigin(0.5, 1).setScale(scale).setDepth(5.5).setVisible(false);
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
      const step = workerSpeed(state) * this.scale * 1.5 * dt;
      const dx = spot.x - this.x;
      this.facing = dx > 0 ? 1 : -1;
      this.x = Math.abs(dx) <= step ? spot.x : this.x + Math.sign(dx) * step;
      moving = true;
    }
    if (!moving && spot.face) this.facing = spot.face;

    const x = Math.round(this.x);
    const y = Math.round(this.y);
    this.body.setPosition(x, y);
    if (this.body instanceof Phaser.GameObjects.Sprite) this.animate(state, w, this.body, moving);
    this.marker.setPosition(x, y + 1).setFillStyle(w.role ? ROLE_BY_ID[w.role].color : GENERALIST_COLOR);
    const hatId = w.gear?.hat;
    const worn = hatId ? GEAR_BY_ID[hatId]?.worn : undefined;
    if (this.hat) {
      this.hat.setVisible(!!worn);
      // Head top is HAT_Y sprite px above the feet; the face sits slightly forward of center.
      if (worn) this.hat.setFrame(worn).setFlipX(this.facing < 0).setPosition(x + this.facing * HAT_DX * this.scale, y - HAT_Y * this.scale);
    }
    this.item.setVisible(!!w.carrying);
    if (w.carrying) {
      this.item.setFillStyle(RESOURCE_BY_ID[w.carrying.resource]?.color ?? 0xffffff);
      this.item.setPosition(x, y - (WORKER_HEIGHT + 5) * this.scale);
    }
  }

  private animate(state: GameState, w: WorkerState, sprite: Phaser.GameObjects.Sprite, moving: boolean) {
    sprite.setFlipX(this.facing < 0);
    const action = moving ? (w.carrying ? 'carry' : 'walk') : actionFor(w);
    let key = workerAnim(this.look, action);
    if (this.chars && w.look) {
      // Recompose when the role (tool) or a worn gear hat changes; cached per look.
      const tex = charTexture(sprite.scene, lookSpec(w.look, w.role, !!w.gear?.hat));
      if (tex !== this.texKey) {
        this.texKey = tex;
        sprite.setTexture(tex, 0);
      }
      key = charAnimKey(tex, (action === 'mine' ? 'work' : action) as CharAction);
    }
    if (!sprite.scene.anims.exists(key)) return; // global animation (from the Aseprite tags)
    sprite.play({ key, repeat: -1 }, true); // true = keep going if already playing
    // Animation speed follows the stats so feet don't slide and swings match the work rate.
    const kind = w.task?.kind;
    let ts = 1;
    if (action === 'walk' || action === 'carry') ts = workerSpeed(state) / BALANCE.worker.speed;
    else if (w.phase === Phase.WORKING && kind) ts = (kind === 'chop' ? chopMult(state) : 1) * roleMult(w, kind);
    sprite.anims.timeScale = ts;
  }

  destroy() {
    this.hat?.destroy();
    this.body.destroy();
    this.marker.destroy();
    this.item.destroy();
  }
}
