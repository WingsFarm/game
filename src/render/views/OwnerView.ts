import Phaser from 'phaser';
import { CHAR_ANIMS, CHAR_ORIGIN_Y, CharAction, charAnimKey, CharSpec, charTexture, OWNER_SPEC, ownerSpec, useChars } from '../characters';
import { getContext } from '../../GameContext';

/** One unhurried axe swing, seconds; the axe lands at HIT_AT of it. Fast tapping shortens it (MIN_SWING). */
export const SWING_SECONDS = 1;
const MIN_SWING = 0.22;
const HIT_AT = 0.5;
/** Chop strip frames by swing progress: ready, wind-up, overhead, (hit) strike, follow-through, ready. */
const SWING_FRAMES: [number, number][] = [
  [0.12, 0],
  [0.3, 1],
  [0.5, 2],
  [0.68, 3],
  [0.85, 4],
  [1, 0],
];
/** Watering: the "work" frame with the arm forward (can tipped), and the rose's offset from the feet (art px). */
const WATER_FRAME = CHAR_ANIMS.work.start + 2;
const SPOUT = { x: 12, y: -6 };

interface Swing {
  x: number;
  y: number;
  face: number;
  onHit: () => void;
  /** Length of this swing, seconds. */
  dur: number;
}

/**
 * The owner (the player's character), cosmetic only: strolls the Base street, chops the tree the
 * player taps, cheers when a Giant Tree falls. The scene calls update(dt) every frame.
 */
export class OwnerView {
  readonly sprite: Phaser.GameObjects.Sprite | null;
  private tex = '';
  private spec: CharSpec = OWNER_SPEC;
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
  /** Timed axe swing in progress (seconds in) and its hit callback. */
  private swingT = -1;
  private current: Swing | null = null;
  private hitDone = false;
  /** Scene time (s) of the last swing request: the gap between taps sets the next swing's length. */
  private lastTap = -Infinity;
  private clock = 0;
  /** Watering seconds left (texture with the can). */
  private waterLeft = 0;
  private canTex = '';
  private scale: number;

  constructor(scene: Phaser.Scene, x: number, y: number, scale: number, depth = 5) {
    this.x = x;
    this.y = y;
    this.scale = scale;
    if (!useChars(scene)) {
      this.sprite = null;
      return;
    }
    this.spec = ownerSpec(getContext(scene).state);
    this.tex = charTexture(scene, this.spec);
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
    this.endWater();
    this.busy = Math.max(this.busy, seconds);
    this.play(kind);
  }

  get facing() {
    return this.face;
  }

  /** Pushing / walking under outside control: placed each frame, walking while x changes. */
  follow(x: number, y: number) {
    this.strollRange = null;
    this.target = null;
    if (Math.abs(x - this.x) > 0.01) {
      this.face = x > this.x ? 1 : -1;
      this.play('walk');
    } else this.play('idle');
    this.x = x;
    this.y = y;
    this.sprite?.setPosition(Math.round(x), Math.round(y)).setFlipX(this.face < 0);
  }

  /**
   * One tap = one axe swing = one hit (onHit runs when the axe lands). The swing lasts as long as the
   * gap since the previous tap (SWING_SECONDS at most, MIN_SWING at least), so fast tapping swings
   * fast. A tap during a swing cuts it short: its hit lands at once if it hadn't yet, then the next
   * swing starts. No tap is ever dropped.
   */
  swing(x: number, y: number, face: number, onHit: () => void): boolean {
    const gap = this.clock - this.lastTap;
    this.lastTap = this.clock;
    const dur = Phaser.Math.Clamp(gap * 0.9, MIN_SWING, SWING_SECONDS);
    if (this.swingT >= 0 && !this.hitDone) {
      this.hitDone = true;
      this.current?.onHit();
    }
    this.startSwing({ x, y, face, onHit, dur });
    return true;
  }

  get swinging() {
    return this.swingT >= 0;
  }

  private startSwing(sw: Swing) {
    this.endWater();
    this.current = sw;
    this.swingT = 0;
    this.hitDone = false;
    this.x = sw.x;
    this.y = sw.y;
    this.face = sw.face;
    this.target = null;
    this.busy = 0;
    this.sprite?.anims.stop();
    this.action = 'chop';
  }

  /** Water a sapling / stump for `seconds`: the can tipped forward. Returns where the water pours from. */
  water(x: number, y: number, face: number, seconds = 0.9): { x: number; y: number } {
    if (this.sprite && this.swingT < 0) {
      if (!this.canTex) this.canTex = charTexture(this.sprite.scene, { ...this.spec, tool: 'can' });
      this.sprite.anims.stop();
      this.sprite.setTexture(this.canTex, WATER_FRAME);
      this.action = 'work';
      this.waterLeft = seconds;
      this.x = x;
      this.y = y;
      this.face = face;
      this.target = null;
      this.busy = 0;
    }
    return { x: x + face * SPOUT.x * this.scale, y: y + SPOUT.y * this.scale };
  }

  private endWater() {
    if (this.waterLeft <= 0 && this.sprite?.texture.key !== this.canTex) return;
    this.waterLeft = 0;
    if (this.sprite && this.sprite.texture.key !== this.tex) this.sprite.setTexture(this.tex, 0);
    this.action = 'idle';
  }

  /** Walk to x (on the current line). */
  walkTo(x: number) {
    this.target = x;
  }

  cheer(seconds = 3) {
    this.target = null;
    this.endWater();
    this.busy = seconds;
    this.play('cheer');
  }

  /** Seconds since the last swing ended are counted by the caller; this says whether one is running. */
  get acting() {
    return this.busy > 0 || this.swingT >= 0 || this.waterLeft > 0;
  }

  update(dt: number) {
    this.clock += dt;
    if (!this.sprite) return;
    if (this.swingT >= 0) {
      this.swingT += dt;
      const dur = this.current?.dur ?? SWING_SECONDS;
      const p = this.swingT / dur;
      if (!this.hitDone && p >= HIT_AT) {
        this.hitDone = true;
        this.current?.onHit();
      }
      if (p >= 1) {
        this.swingT = -1;
        this.current = null;
        this.play('idle');
      }
      if (this.swingT >= 0) {
        const q = this.swingT / dur;
        const k = SWING_FRAMES.find(([end]) => q < end)?.[1] ?? 0;
        this.sprite.setFrame(CHAR_ANIMS.chop.start + k);
      }
    } else if (this.waterLeft > 0) {
      this.waterLeft -= dt;
      // A little tip back and forth while pouring.
      this.sprite.setFrame(this.waterLeft % 0.5 < 0.25 ? WATER_FRAME : WATER_FRAME + 1);
      if (this.waterLeft <= 0) {
        this.endWater();
        this.play('idle');
      }
    } else if (this.busy > 0) {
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
