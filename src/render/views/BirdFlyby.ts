import { formatNum } from '../../core/format';
import { tutorialActive } from '../../core/tutorial';
import { emitGameEvent } from '../../core/events';
import Phaser from 'phaser';
import { BALANCE } from '../../config/balance';
import { SCREEN } from '../../config/screens';
import { modMult } from '../../core/modifiers';
import { giantPlayable } from '../../core/giant';
import { BirdKind, BirdReward, collectBirdReward, EarningsSampler, nextBirdDelay, rollBirdKind, rollBirdReward } from '../../core/birds';
import { isNight } from '../../core/systems/daySystem';
import { playSfx } from '../../platform/sound';
import { GameContext } from '../../GameContext';
import { crispScale } from '../resolution';
import { createText } from '../text';
import { icon, useArt } from '../ui/skin';
import { COLORS } from '../visuals';
import { anchor } from '../anchors';

// --- Pixel art (drawn to canvas textures; game palette, assets/palette.gpl) ----------------------

/** Palette letters: K ink outline, B blue, L light blue, D dark blue, O orange chest, C cream, Y gold beak, P pouch, G gold coin. */
const PAL: Record<string, string> = {
  K: '#21101b',
  B: '#3b6a90',
  L: '#5886a3',
  D: '#233454',
  O: '#cd6726',
  C: '#f1dbd1',
  Y: '#efc65a',
  P: '#8d5738',
  G: '#efc65a',
};

/** Golden bird: same sprite, gold feathers, cream chest, orange beak. */
const GOLD_PAL: Record<string, string> = { ...PAL, B: '#efc65a', L: '#fce9a8', D: '#cd6726', O: '#f1dbd1', C: '#fcf4dc', Y: '#cd6726' };
const PALETTES: Record<BirdKind, Record<string, string>> = { blue: PAL, golden: GOLD_PAL };

/** Bluebird facing right, 16x10, drawn at canvas row 4 (room for the raised wing above). */
const BODY = [
  '........KKK.....',
  '.......KBBBK....',
  '.......KBBKBK...',
  '..KKKKKKBBBBKYY.',
  '.KBBBBBBBOOOKY..',
  'KDDBBBBBBOOOOK..',
  'KDDDBBBBOOCCK...',
  '.KKDDBBBCCCCK...',
  '...KKKKKKKKK....',
  '.....K...K......',
];

/** Wing overlays on the 16x14 canvas: up, level, down (played up-level-down-level). */
const WINGS: string[][] = [
  ['..KK', '..KLK', '...KLK', '...KLLK', '....KLLK', '....KLLLK', '.....KKKK'],
  ['', '', '', '', '', '', '..KKKKKK', '.KLLLLLLK', '..KKKKKK'],
  ['', '', '', '', '', '', '', '', '....KLLLK', '....KLLK', '....KLK', '.....KK'],
];
const FLAP_ORDER = [0, 1, 2, 1];
const BIRD_W = 16;
const BIRD_H = 14;

/** Coin pouch hanging from the bird's feet. */
const POUCH = ['..KK..', '.KPPK.', 'KPPPPK', 'KPGGPK', 'KPGGPK', 'KPPPPK', '.KKKK.'];

const FEATHER_COLORS = [0x3b6a90, 0x5886a3, 0xf1dbd1, 0xcd6726];
const SPARKLE_COLORS = [0xefc65a, 0xfce9a8, 0xffffff];

const FLAP_MS = 110;
const SPARKLE_MS = 140;
const DEPTH = 50; // above screen scenes, below sheets (100) and the popup (1000); NightScene draws above the HUD

function paint(scene: Phaser.Scene, key: string, w: number, h: number, layers: { rows: string[]; dy: number }[], pal = PAL) {
  if (scene.textures.exists(key)) return;
  const tex = scene.textures.createCanvas(key, w, h)!;
  const c = tex.getContext();
  for (const { rows, dy } of layers) {
    rows.forEach((row, y) =>
      [...row].forEach((ch, x) => {
        if (!pal[ch]) return;
        c.fillStyle = pal[ch];
        c.fillRect(x, y + dy, 1, 1);
      }),
    );
  }
  tex.refresh();
  tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
}

// --- Flyby ---------------------------------------------------------------------------------

/**
 * Bonus birds in the HUD (so they fly over every screen). One at a time, every BALANCE.birds interval,
 * daytime only. A bluebird carrying a coin pouch, trailing sparkles. Tap it: a puff of feathers, the bird
 * flees, the pouch drops and bursts into coins (about a minute of recent sales) that fly to the counter.
 */
export class BirdFlyby {
  private sampler = new EarningsSampler();
  private active = false;
  private clock = 0;
  private S = crispScale(2);

  constructor(private scene: Phaser.Scene, private ctx: GameContext) {
    this.makeTextures();
    // Sample sales every few seconds for the average income.
    scene.time.addEvent({
      delay: 5000,
      loop: true,
      callback: () => {
        this.clock += 5;
        this.sampler.push(this.clock, ctx.state.stats.earned);
      },
    });
    this.sampler.push(0, ctx.state.stats.earned);
    this.schedule();
  }

  private schedule() {
    this.scene.time.delayedCall(nextBirdDelay(Math.random, modMult(this.ctx.state, 'birdFrequency')) * 1000, () => this.spawn());
  }

  private makeTextures() {
    for (const kind of Object.keys(PALETTES) as BirdKind[])
      WINGS.forEach((wing, i) => paint(this.scene, `bird_${kind}_${i}`, BIRD_W, BIRD_H, [{ rows: BODY, dy: 4 }, { rows: wing, dy: 0 }], PALETTES[kind]));
    paint(this.scene, 'bird_pouch', POUCH[0].length, POUCH.length, [{ rows: POUCH, dy: 0 }]);
  }

  /**
   * Fly across the sky band at a random height and side: flapping, bobbing, tilting, trailing sparkles.
   * A golden bird flies faster, glows and sheds a thicker trail.
   */
  private spawn(kind: BirdKind = rollBirdKind(Math.random, modMult(this.ctx.state, 'rareBird'))) {
    // Birds sleep at night, and wait until the first-time tutorial is over: skip this turn.
    if (isNight(this.ctx.state) || this.active || tutorialActive(this.ctx.state)) {
      this.schedule();
      return;
    }
    this.active = true;
    playSfx('chirp');
    const scene = this.scene;
    const S = this.S;
    const W = SCREEN.width;
    const dir = Math.random() < 0.5 ? 1 : -1;
    const y0 = SCREEN.view.y + Phaser.Math.Between(60, 170);
    const from = dir > 0 ? -30 : W + 30;
    const to = dir > 0 ? W + 30 : -30;

    const golden = kind === 'golden';
    const bird = scene.add.image(0, 0, `bird_${kind}_0`).setScale(S).setFlipX(dir < 0);
    // Pouch hangs under the feet on a short string and swings.
    const string = scene.add.rectangle(0, (BIRD_H / 2) * S - 2 * S, S, 2 * S, 0x21101b).setOrigin(0.5, 0);
    const pouch = scene.add.image(0, (BIRD_H / 2) * S - S, 'bird_pouch').setOrigin(0.5, 0).setScale(S);
    const group = scene.add.container(from, y0, [string, pouch, bird]).setDepth(DEPTH);
    anchor('bird', bird);
    // First bird ever: a one-time tip (TutorialScene), a little in from the side it enters.
    emitGameEvent('bird_shown', { x: dir > 0 ? 70 : W - 70, y: y0 });
    let glow: Phaser.Tweens.Tween | null = null;
    if (golden) {
      // Soft pulsing halo so a golden bird catches the eye from across the screen.
      const halo = scene.add.circle(0, 2 * S, 10 * S, 0xfce9a8, 0.28).setBlendMode(Phaser.BlendModes.ADD);
      group.addAt(halo, 0);
      glow = scene.tweens.add({ targets: halo, scale: { from: 0.8, to: 1.15 }, alpha: { from: 0.35, to: 0.12 }, duration: 420, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    }
    // Generous hit area (bird + pouch): small moving targets are hard to tap.
    group.setSize(BIRD_W * S + 24, (BIRD_H + POUCH.length) * S + 20);
    group.setInteractive({ useHandCursor: true });

    let frame = 0;
    const nextFrame = () => bird.setTexture(`bird_${kind}_${FLAP_ORDER[++frame % FLAP_ORDER.length]}`);
    const flap = scene.time.addEvent({ delay: FLAP_MS, loop: true, callback: nextFrame });
    const swing = scene.tweens.add({ targets: pouch, angle: { from: -10, to: 10 }, duration: 520, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    const sparkles = scene.time.addEvent({
      delay: golden ? SPARKLE_MS / 2.5 : SPARKLE_MS,
      loop: true,
      callback: () => this.sparkle(group.x - dir * (golden ? 10 : 4), group.y + (golden ? 0 : (BIRD_H / 2 + 5) * S)),
    });

    const flight = scene.tweens.add({
      targets: group,
      x: to,
      duration: (BALANCE.birds.flyTime * 1000) / (golden ? BALANCE.birds.golden.speed : 1),
      onUpdate: (tw) => {
        const t = tw.progress * Math.PI * 4;
        group.y = Math.round(y0 + Math.sin(t) * 7);
        // Nose up while climbing, down while dipping.
        group.rotation = -dir * Math.cos(t) * 0.12;
      },
      onComplete: () => leave(),
    });

    const leave = () => {
      glow?.stop();
      flap.remove();
      sparkles.remove();
      swing.stop();
      group.destroy();
      this.active = false;
      this.schedule();
    };

    group.once('pointerdown', () => {
      flight.stop();
      swing.stop();
      sparkles.remove();
      group.disableInteractive();
      this.feathers(group.x, group.y);
      // The pouch drops on its own while the bird flees.
      const at = pouch.getWorldTransformMatrix();
      pouch.destroy();
      string.destroy();
      this.dropPouch(at.tx, at.ty, kind);
      // Startled: flaps twice as fast and shoots up and away.
      flap.reset({ delay: FLAP_MS / 2, loop: true, callback: nextFrame });
      scene.tweens.add({ targets: group, x: group.x + dir * 90, y: SCREEN.view.y - 40, rotation: -dir * 0.5, duration: 700, ease: 'Quad.easeIn', onComplete: leave });
    });
  }

  /** A gold speck that drifts down and fades: the trail that says "this bird carries money". */
  private sparkle(x: number, y: number) {
    const s = this.S;
    const color = SPARKLE_COLORS[Phaser.Math.Between(0, SPARKLE_COLORS.length - 1)];
    const p = this.scene.add.rectangle(Math.round(x + Phaser.Math.Between(-4, 4)), Math.round(y), s, s, color).setDepth(DEPTH - 1);
    this.scene.tweens.add({ targets: p, y: p.y + Phaser.Math.Between(10, 22), alpha: 0, duration: 700, ease: 'Sine.easeIn', onComplete: () => p.destroy() });
  }

  /** Puff of feathers where the bird was tapped. */
  private feathers(x: number, y: number) {
    const s = this.S;
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + Math.random() * 0.4;
      const dist = Phaser.Math.Between(14, 30);
      const f = this.scene.add
        .rectangle(x, y, s * (i % 3 === 0 ? 2 : 1), s, FEATHER_COLORS[i % FEATHER_COLORS.length])
        .setDepth(DEPTH + 1)
        .setAngle(Phaser.Math.Between(0, 90));
      this.scene.tweens.add({
        targets: f,
        x: x + Math.cos(a) * dist,
        y: y + Math.sin(a) * dist + 10, // settle downward
        angle: f.angle + Phaser.Math.Between(-180, 180),
        alpha: 0,
        duration: Phaser.Math.Between(600, 900),
        ease: 'Quad.easeOut',
        onComplete: () => f.destroy(),
      });
    }
  }

  /** The pouch falls and squashes open: coins pop out and fly to the counter, or a boost bursts out. */
  private dropPouch(x: number, y: number, kind: BirdKind) {
    playSfx('catch');
    const scene = this.scene;
    const S = this.S;
    const reward = rollBirdReward(kind, this.sampler.rate(), Math.random, modMult(this.ctx.state, 'birdValue'), giantPlayable(this.ctx.state), modMult(this.ctx.state, 'rareBird'));
    const bag = scene.add.image(x, y, 'bird_pouch').setOrigin(0.5, 0).setScale(S).setDepth(DEPTH + 1);
    scene.tweens.add({
      targets: bag,
      y: y + 46,
      angle: Phaser.Math.Between(-25, 25),
      duration: 420,
      ease: 'Quad.easeIn',
      onComplete: () => {
        const cx = bag.x;
        const cy = bag.y + 8;
        scene.tweens.add({ targets: bag, scaleX: S * 1.4, scaleY: S * 0.6, alpha: 0, duration: 160, onComplete: () => bag.destroy() });
        if (!collectBirdReward(this.ctx.state, reward)) return;
        this.ctx.save();
        this.reveal(cx, cy, reward);
      },
    });
  }

  private reveal(x: number, y: number, reward: BirdReward) {
    if (reward.kind === 'coins') {
      this.coinBurst(x, y, reward.amount);
      this.badge(x, y - 22, `+${formatNum(reward.amount)}`, true);
    } else if (reward.kind === 'boost') {
      this.starBurst(x, y);
      this.badge(x, y - 22, `x${reward.mult} income ${reward.seconds}s`, false);
    } else if (reward.kind === 'giantBoost') {
      this.starBurst(x, y);
      this.badge(x, y - 22, `x2 giant damage ${Math.round(reward.seconds / 60)}m`, false);
    } else if (reward.kind === 'diamonds') {
      this.starBurst(x, y);
      this.badge(x, y - 22, `+${reward.amount} diamond${reward.amount > 1 ? 's' : ''}`, false);
    }
  }

  /** A ring of gold sparks: the boost bursting out of the pouch. */
  private starBurst(x: number, y: number) {
    const s = this.S;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const p = this.scene.add.rectangle(x, y, s * 2, s * 2, SPARKLE_COLORS[i % SPARKLE_COLORS.length]).setDepth(DEPTH + 2).setAngle(45);
      this.scene.tweens.add({ targets: p, x: x + Math.cos(a) * 34, y: y + Math.sin(a) * 34, scale: 0.3, alpha: 0, duration: 650, ease: 'Cubic.easeOut', onComplete: () => p.destroy() });
    }
  }

  /** Coins burst out in an arc, hang for a beat, then stream to the coin counter (top-left). */
  private coinBurst(x: number, y: number, amount: number) {
    const scene = this.scene;
    const n = Math.min(10, 4 + Math.floor(Math.log10(amount + 1) * 2));
    for (let i = 0; i < n; i++) {
      const coin = useArt(scene) ? icon(scene, x, y, 'icon_coins') : scene.add.circle(x, y, 4, COLORS.coin);
      coin.setDepth(DEPTH + 2);
      const a = Math.PI + (i / (n - 1)) * Math.PI; // upper half-circle
      const r = Phaser.Math.Between(18, 34);
      scene.tweens.chain({
        targets: coin,
        tweens: [
          { x: x + Math.cos(a) * r, y: y + Math.sin(a) * r, duration: 260, ease: 'Back.easeOut' },
          { x: 12, y: 10, scale: 0.6, duration: 500, delay: 180 + i * 55, ease: 'Cubic.easeIn' },
        ],
        onComplete: () => coin.destroy(),
      });
    }
  }

  /** Reward badge ("+N" with a coin, or the boost) that pops in, floats up and fades. */
  private badge(x: number, y: number, label: string, withCoin: boolean) {
    const scene = this.scene;
    const text = createText(scene, 0, 0, label, '#efc65a').setOrigin(0, 0.5);
    const lead = withCoin ? 20 : 8;
    const w = Math.round(lead + text.width + 8);
    const bg = scene.add.rectangle(0, 0, w, 20, 0x2b1d22, 0.88).setStrokeStyle(1, 0xefc65a, 0.9);
    text.setX(Math.round(-w / 2 + lead));
    const parts: Phaser.GameObjects.GameObject[] = [bg, text];
    if (withCoin) {
      const coin = useArt(scene) ? icon(scene, 0, 0, 'icon_coins') : scene.add.circle(0, 0, 4, COLORS.coin);
      coin.setX(Math.round(-w / 2 + 10));
      parts.push(coin);
    }
    x = Phaser.Math.Clamp(x, w / 2 + 4, SCREEN.width - w / 2 - 4); // keep it on screen near the edges
    const badge = scene.add.container(Math.round(x), Math.round(y), parts).setDepth(DEPTH + 3).setScale(0.4);
    scene.tweens.chain({
      targets: badge,
      tweens: [
        { scale: 1, duration: 220, ease: 'Back.easeOut' },
        { y: y - 26, alpha: 0, duration: 900, delay: 600, ease: 'Quad.easeIn' },
      ],
      onComplete: () => badge.destroy(),
    });
  }

  /** Dev: send a bird now (optionally a given kind). */
  spawnNow(kind?: BirdKind) {
    if (!this.active) this.spawn(kind);
  }
}
