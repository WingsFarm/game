/**
 * Idle fidgets for a worker with nothing to do (no task, or standing at a station / tree that can't
 * progress): little happy hops, a stretch, sitting down for a while, looking around. Built from the
 * existing idle / cheer frames plus a vertical offset and a squash, so it needs no new art.
 * Purely cosmetic: each WorkerView rolls its own, so a crew never fidgets in sync.
 */
export type IdleKind = 'stand' | 'hop' | 'stretch' | 'sit' | 'look';

export interface IdlePose {
  /** 'idle' / 'cheer' animation, or a fixed frame offset into the cheer strip (stretch holds one). */
  anim: 'idle' | 'cheer';
  /** Hold this frame of the anim instead of playing it. */
  hold?: number;
  /** Pixels up (layout px at scale 1; the view multiplies by its scale). */
  lift: number;
  /** Height / width multipliers (feet stay planted: the sprite's origin is at the feet). */
  sy: number;
  sx: number;
  /** Facing flip request: 1 / -1 to face that way, 0 = keep. */
  face: number;
}

const DUR: Record<IdleKind, [number, number]> = { stand: [1.5, 3.5], hop: [1.1, 1.1], stretch: [1.6, 1.6], sit: [3, 6], look: [2.4, 2.4] };
/** Relative odds of each fidget after a stand. */
const ODDS: [IdleKind, number][] = [['hop', 2], ['stretch', 2], ['sit', 2], ['look', 3]];

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const ease = (t: number) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, t)));

export class IdleMotion {
  kind: IdleKind = 'stand';
  private t = 0;
  private len = rand(0.5, 2.5);

  /** Back to plain standing (the worker got busy); the next fidget comes after a short stand. */
  reset() {
    this.kind = 'stand';
    this.t = 0;
    this.len = rand(...DUR.stand);
  }

  update(dt: number): IdlePose {
    this.t += dt;
    if (this.t >= this.len) {
      this.t = 0;
      if (this.kind === 'stand') {
        let r = Math.random() * ODDS.reduce((a, [, w]) => a + w, 0);
        this.kind = ODDS.find(([, w]) => (r -= w) < 0)![0];
      } else this.kind = 'stand';
      this.len = rand(...DUR[this.kind]);
    }
    const u = this.t / this.len;
    switch (this.kind) {
      case 'hop': {
        // Two quick happy hops with a squash on each landing.
        const k = (u * 2) % 1;
        const air = Math.sin(Math.PI * Math.min(1, k / 0.7));
        const land = k > 0.7 ? Math.sin(Math.PI * ((k - 0.7) / 0.3)) : 0;
        return { anim: 'cheer', lift: air * 5, sy: 1 + air * 0.06 - land * 0.1, sx: 1 + land * 0.08, face: 0 };
      }
      case 'stretch': {
        // Arms up, reach tall, hold, back down.
        const up = u < 0.25 ? ease(u / 0.25) : u > 0.75 ? 1 - ease((u - 0.75) / 0.25) : 1;
        return { anim: 'cheer', hold: 1, lift: 0, sy: 1 + up * 0.07, sx: 1 - up * 0.04, face: 0 };
      }
      case 'sit': {
        // Sits down on the ground (squats low), rests, gets back up.
        const down = u < 0.15 ? ease(u / 0.15) : u > 0.88 ? 1 - ease((u - 0.88) / 0.12) : 1;
        return { anim: 'idle', hold: 0, lift: 0, sy: 1 - down * 0.24, sx: 1 + down * 0.08, face: 0 };
      }
      case 'look':
        // Looks one way, the other, then back.
        return { anim: 'idle', lift: 0, sy: 1, sx: 1, face: u < 0.33 ? -1 : u < 0.66 ? 1 : 0 };
      default:
        return { anim: 'idle', lift: 0, sy: 1, sx: 1, face: 0 };
    }
  }
}
