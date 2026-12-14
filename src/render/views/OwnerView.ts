import Phaser from 'phaser';
import { CHAR_ORIGIN_Y, CharAction, charAnimKey, charTexture, OWNER_SPEC, useChars } from '../characters';

/**
 * The owner (the player's character), cosmetic only: strolls the Base street, chops the tree the
 * player taps, cheers when a Giant Tree falls. The scene calls update(dt) every frame.
 */
export class OwnerView {
  readonly sprite: Phaser.GameObjects.Sprite | null;
  private tex = '';
  private x: number;
  private y: number;
  private face = 1;
  /** Walking target (x), or null when standing. */
  private target: number | null = null;
  private speed = 22;
  /** Seconds left in a one-off action (chop / work / cheer), then back to idle. */
  private busy = 0;
  private action: CharAction = 'idle';
  /** Stroll mode: wander between these x (null = stand still). */
  private strollRange: [number, number] | null = null;
  private pause = 1;

  constructor(scene: Phaser.Scene, x: number, y: number, scale: number, depth = 5) {
    this.x = x;
    this.y = y;
    if (!useChars(scene)) {
      this.sprite = null;
      return;
    }
    this.tex = charTexture(scene, OWNER_SPEC);
    this.sprite = scene.add.sprite(x, y, this.tex, 0).setOrigin(0.5, CHAR_ORIGIN_Y).setScale(scale).setDepth(depth);
    this.play('idle');
  }

  /** Wander between minX and maxX on the line y, with pauses. */
  stroll(minX: number, maxX: number) {
    this.strollRange = [minX, maxX];
    return this;
  }

  setVisible(v: boolean) {
    this.sprite?.setVisible(v);
    return this;
  }

  get visible() {
    return !!this.sprite?.visible;
  }

  /** Stand at (x, y) facing `face` and swing (chop: axe, work: short strike) for `seconds`. */
  swingAt(x: number, y: number, face: number, kind: 'chop' | 'work' = 'chop', seconds = 0.9) {
    this.x = x;
    this.y = y;
    this.face = face;
    this.target = null;
    this.busy = Math.max(this.busy, seconds);
    this.play(kind);
  }

  /** Walk to x (on the current line). */
  walkTo(x: number) {
    this.target = x;
  }

  cheer(seconds = 3) {
    this.target = null;
    this.busy = seconds;
    this.play('cheer');
  }

  /** Seconds since the last swing ended are counted by the caller; this says whether one is running. */
  get acting() {
    return this.busy > 0;
  }

  update(dt: number) {
    if (!this.sprite) return;
    if (this.busy > 0) {
      this.busy -= dt;
      if (this.busy <= 0) this.play('idle');
    } else if (this.target !== null) {
      const dx = this.target - this.x;
      const step = this.speed * dt;
      this.face = dx >= 0 ? 1 : -1;
      if (Math.abs(dx) <= step) {
        this.x = this.target;
        this.target = null;
        this.pause = 1.5 + Math.random() * 3;
        this.play('idle');
      } else {
        this.x += Math.sign(dx) * step;
        this.play('walk');
      }
    } else if (this.strollRange) {
      this.pause -= dt;
      if (this.pause <= 0) {
        const [a, b] = this.strollRange;
        // Mostly short walks, sometimes across the street.
        const far = Math.random() < 0.3;
        const span = far ? b - a : 60;
        const t = Phaser.Math.Clamp(this.x + (Math.random() * 2 - 1) * span, a, b);
        if (Math.abs(t - this.x) > 8) this.target = t;
        else this.pause = 1;
      }
    }
    this.sprite.setPosition(Math.round(this.x), Math.round(this.y)).setFlipX(this.face < 0);
  }

  private play(action: CharAction) {
    if (!this.sprite || this.action === action && this.sprite.anims.isPlaying) return;
    this.action = action;
    this.sprite.play(charAnimKey(this.tex, action), true);
  }

  destroy() {
    this.sprite?.destroy();
  }
}
