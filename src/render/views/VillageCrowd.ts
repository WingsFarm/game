import Phaser from 'phaser';
import { INSIDE_SCALE } from '../../config/layout';
import { onTap } from '../ui/input';
import { PROPS_ATLAS } from '../ui/skin';
import { sayFrame, villagerCap, VillagerSay, VillagerType, VILLAGER_BY_ID, VILLAGER_TYPES, villagerFrame } from '../villagers';

const S = INSIDE_SCALE;
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

/** A street lane: feet line and draw depth. */
export interface Lane {
  y: number;
  depth: number;
}

interface Villager {
  type: VillagerType;
  img: Phaser.GameObjects.Image;
  lane: Lane;
  x: number;
  dir: 1 | -1;
  speed: number;
  mode: 'walk' | 'pause';
  pauseLeft: number;
  /** Turn around once the pause is over. */
  turning: boolean;
  /** Next x where it may stop. */
  stopAt: number;
  frame: number;
  frameT: number;
  t: number;
  /** Extra height from a tap hop (layout px, up). */
  hop: number;
  bubble?: { img: Phaser.GameObjects.Image; left: number };
  leader?: Villager;
  gap: number;
}

/**
 * Villagers walking the village street: random types (weighted, gated by village level), speeds,
 * stops, look-arounds, turning back, speech bubbles. Tap one to make it hop and say something.
 * Presentation only; nothing here touches the game state.
 */
export class VillageCrowd {
  private people: Villager[] = [];
  private spawnIn = 0;
  private level = 1;

  constructor(
    private scene: Phaser.Scene,
    private front: Lane,
    private back: Lane,
    private width: number,
    /** Optional village green in front of the road: kids and animals play there. */
    private green?: Lane,
  ) {}

  /** Fill the street at once (opening the screen shouldn't show an empty village). */
  populate(level: number) {
    this.level = level;
    const n = Math.round(villagerCap(level) * 0.6);
    for (let i = 0; i < n; i++) this.spawn(rand(20, this.width - 20));
    this.spawnIn = rand(1, 3);
  }

  update(dt: number, level: number) {
    this.level = level;
    this.spawnIn -= dt;
    const leaders = this.people.filter((p) => !p.leader).length;
    if (this.spawnIn <= 0) {
      if (leaders < villagerCap(level)) this.spawn();
      this.spawnIn = rand(1.2, 4);
    }
    for (const p of this.people) this.step(p, dt);
    this.people = this.people.filter((p) => {
      const gone = p.x < -40 || p.x > this.width + 40;
      if (gone) this.remove(p);
      return !gone;
    });
  }

  destroy() {
    this.people.forEach((p) => this.remove(p));
    this.people = [];
  }

  private remove(p: Villager) {
    p.img.destroy();
    p.bubble?.img.destroy();
    for (const f of this.people) if (f.leader === p) f.leader = undefined;
  }

  /** A new villager walking in from an edge, or standing at `x` (populate). */
  private spawn(x?: number) {
    const type = this.pickType();
    if (!type) return;
    const small = /^(boy|girl|balloonkid|hoopkid|toddler|dog|cat|chicken|goose)$/.test(type.id);
    const r = Math.random();
    const lane = this.green && small && r < 0.5 ? this.green : type.frontOnly || r < 0.65 ? this.front : this.back;
    const dir: 1 | -1 = Math.random() < 0.5 ? 1 : -1;
    const startX = x ?? (dir > 0 ? -24 : this.width + 24);
    const p = this.add(type, lane, startX, dir, rand(type.speed[0], type.speed[1]));
    if (type.followers) {
      const n = Math.round(rand(type.followers.count[0], type.followers.count[1]));
      const ft = VILLAGER_BY_ID[type.followers.id];
      for (let i = 0; i < n; i++) {
        const f = this.add(ft, lane, startX - dir * (16 + i * 13), dir, p.speed);
        f.leader = p;
        f.gap = 16 + i * 13 + rand(-2, 2);
      }
    }
  }

  private pickType(): VillagerType | undefined {
    const count = new Map<string, number>();
    for (const p of this.people) count.set(p.type.id, (count.get(p.type.id) ?? 0) + 1);
    const pool = VILLAGER_TYPES.filter((t) => t.weight > 0 && t.minLevel <= this.level && !(t.unique && count.has(t.id)));
    // Types already on the street are much less likely, so the crowd stays varied.
    const w = (t: VillagerType) => t.weight / (1 + 3 * (count.get(t.id) ?? 0));
    let r = Math.random() * pool.reduce((a, t) => a + w(t), 0);
    for (const t of pool) if ((r -= w(t)) <= 0) return t;
    return pool[pool.length - 1];
  }

  private add(type: VillagerType, lane: Lane, x: number, dir: 1 | -1, speed: number): Villager {
    const img = this.scene.add.image(x, lane.y, PROPS_ATLAS.key, villagerFrame(type.id, 0)).setOrigin(0.5, 1).setScale(S).setDepth(lane.depth);
    const p: Villager = {
      type,
      img,
      lane,
      x,
      dir,
      speed,
      mode: 'walk',
      pauseLeft: 0,
      turning: false,
      stopAt: x + dir * rand(30, 140),
      frame: 0,
      frameT: Math.random(),
      t: Math.random() * 10,
      hop: 0,
      gap: 0,
    };
    onTap(img, () => this.react(p));
    this.people.push(p);
    return p;
  }

  private step(p: Villager, dt: number) {
    p.t += dt;
    const g = p.type.gait;
    if (p.leader) {
      // Followers keep their distance behind the leader and copy its stops.
      p.dir = p.leader.dir;
      p.mode = p.leader.mode;
      const target = p.leader.x - p.dir * p.gap;
      const d = target - p.x;
      if (Math.abs(d) > 1) p.x += Math.sign(d) * Math.min(Math.abs(d), p.speed * 1.4 * dt);
      else p.mode = 'pause';
    } else if (p.mode === 'walk') {
      // Darting animals run in bursts; everyone else walks steadily.
      const burst = g === 'dart' ? 0.5 + Math.abs(Math.sin(p.t * 2.2)) * 1.2 : 1;
      p.x += p.dir * p.speed * burst * dt;
      if ((p.dir > 0 && p.x >= p.stopAt) || (p.dir < 0 && p.x <= p.stopAt)) {
        p.stopAt = p.x + p.dir * rand(30, 160);
        if (Math.random() < p.type.pause) this.pauseAt(p);
      }
    } else {
      p.pauseLeft -= dt;
      // Look around halfway through a long stop.
      if (p.turning && p.pauseLeft < 0.5) {
        p.turning = false;
        p.dir = p.dir > 0 ? -1 : 1;
        p.stopAt = p.x + p.dir * rand(30, 160);
      }
      if (p.pauseLeft <= 0) p.mode = 'walk';
    }

    // Walk cycle: faster steps when faster; standing still shows the legs-together frame.
    const moving = p.mode === 'walk';
    if (moving) {
      p.frameT += dt;
      const period = Phaser.Math.Clamp(2.6 / Math.max(1, p.speed), 0.08, 0.32);
      if (p.frameT >= period) {
        p.frameT = 0;
        p.frame = 1 - p.frame;
      }
    } else p.frame = g === 'peck' && Math.sin(p.t * 9) > 0.3 ? 0 : 1;
    p.img.setFrame(villagerFrame(p.type.id, p.frame));
    p.img.setFlipX(p.dir < 0);

    // Bounce: kids hop while running, trotting horses bob, waddlers rock, chickens peck.
    let lift = 0;
    let angle = 0;
    if (moving && g === 'run') lift = Math.abs(Math.sin(p.t * 11)) * 3;
    else if (moving && g === 'trot') lift = p.frame;
    else if (moving && g === 'waddle') angle = Math.sin(p.t * 9) * 6;
    else if (!moving && g === 'peck') angle = p.frame === 0 ? p.dir * 18 : 0;
    p.img.setPosition(Math.round(p.x), Math.round(p.lane.y - lift - p.hop)).setAngle(angle);

    if (p.bubble) {
      p.bubble.left -= dt;
      p.bubble.img.setPosition(Math.round(p.x + p.dir * 4), Math.round(p.img.y - p.img.displayHeight - 2));
      if (p.bubble.left < 0.3) p.bubble.img.setAlpha(Math.max(0, p.bubble.left / 0.3));
      if (p.bubble.left <= 0) {
        p.bubble.img.destroy();
        p.bubble = undefined;
      }
    }
  }

  private pauseAt(p: Villager) {
    p.mode = 'pause';
    p.pauseLeft = rand(p.type.pauseTime[0], p.type.pauseTime[1]);
    p.turning = Math.random() < p.type.turnBack;
    if (Math.random() < 0.35) this.say(p, pick(p.type.says));
  }

  /** Tapped: a little hop and something to say. */
  private react(p: Villager) {
    this.scene.tweens.killTweensOf(p);
    p.hop = 0;
    this.scene.tweens.add({ targets: p, hop: 6, duration: 130, yoyo: true, ease: 'Quad.easeOut' });
    this.say(p, pick(p.type.says));
    if (p.mode === 'walk' && !p.leader && Math.random() < 0.5) {
      p.mode = 'pause';
      p.pauseLeft = rand(0.6, 1.4);
      p.turning = false;
    }
  }

  private say(p: Villager, say: VillagerSay) {
    p.bubble?.img.destroy();
    const img = this.scene.add.image(p.x, p.img.y, PROPS_ATLAS.key, sayFrame(say)).setOrigin(0.5, 1).setScale(S).setDepth(p.lane.depth + 0.5);
    p.bubble = { img, left: 1.6 };
  }
}
