import Phaser from 'phaser';
import { BALANCE } from '../../config/balance';
import { SCREEN } from '../../config/screens';
import { collectBirdReward, EarningsSampler, nextBirdDelay, rollBirdReward } from '../../core/birds';
import { GameContext } from '../../GameContext';
import { crispScale } from '../resolution';
import { createText } from '../text';
import { icon, useArt } from '../ui/skin';
import { COLORS } from '../visuals';

/** Placeholder pixel bird, two wing frames (X = body, o = belly, b = beak). Swap for atlas art later. */
const BIRD_FRAMES = [
  ['X........X', '.XX....XX.', '..XXooXXb.', '...XXXX...', '....XX....'],
  ['..........', '...XXXX...', '.XXXooXXbX', 'XX..XX..XX', '....XX....'],
];
const BIRD_COLORS: Record<string, string> = { X: '#3a3f4b', o: '#c9ced8', b: '#f2c94c' };
const FLAP_MS = 150;
const DEPTH = 50; // above screen scenes, below sheets (100) and the popup (1000)

/**
 * Birds in the HUD (so they fly over every screen). One at a time, every 30-120 s (BALANCE.birds);
 * tap one and it drops coins worth about a minute of recent sales, which fly to the coin counter.
 */
export class BirdFlyby {
  private sampler = new EarningsSampler();
  private bird: Phaser.GameObjects.Image | null = null;
  private clock = 0;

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
    this.scene.time.delayedCall(nextBirdDelay() * 1000, () => this.spawn());
  }

  private makeTextures() {
    BIRD_FRAMES.forEach((rows, i) => {
      const key = `bird_${i}`;
      if (this.scene.textures.exists(key)) return;
      const tex = this.scene.textures.createCanvas(key, rows[0].length, rows.length)!;
      const c = tex.getContext();
      rows.forEach((row, y) =>
        [...row].forEach((ch, x) => {
          if (!BIRD_COLORS[ch]) return;
          c.fillStyle = BIRD_COLORS[ch];
          c.fillRect(x, y, 1, 1);
        }),
      );
      tex.refresh();
      tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
    });
  }

  /** Birds sleep at night (the day clock's phase, when the save has one): skip this turn. */
  private isNight(): boolean {
    const phase = (this.ctx.state as { day?: { phase?: string } }).day?.phase;
    return phase !== undefined && phase !== 'day';
  }

  /** Fly across the sky band at a random height, from a random side, bobbing and flapping. */
  private spawn() {
    if (this.isNight()) {
      this.schedule();
      return;
    }
    const scene = this.scene;
    const W = SCREEN.width;
    const S = crispScale(3);
    const leftToRight = Math.random() < 0.5;
    const y0 = SCREEN.view.y + Phaser.Math.Between(40, 170);
    const from = leftToRight ? -20 : W + 20;
    const to = leftToRight ? W + 20 : -20;
    const bird = scene.add.image(from, y0, 'bird_0').setScale(S).setDepth(DEPTH).setFlipX(!leftToRight);
    // Generous hit area: small birds are hard to tap.
    bird.setInteractive({ hitArea: new Phaser.Geom.Rectangle(-6, -8, bird.width + 12, bird.height + 16), hitAreaCallback: Phaser.Geom.Rectangle.Contains, useHandCursor: true });
    this.bird = bird;

    const flap = scene.time.addEvent({ delay: FLAP_MS, loop: true, callback: () => bird.setTexture(bird.texture.key === 'bird_0' ? 'bird_1' : 'bird_0') });
    const flight = scene.tweens.add({
      targets: bird,
      x: to,
      duration: BALANCE.birds.flyTime * 1000,
      onUpdate: (tw) => (bird.y = Math.round(y0 + Math.sin(tw.progress * Math.PI * 4) * 6)),
      onComplete: () => done(),
    });
    const done = () => {
      flap.remove();
      bird.destroy();
      if (this.bird === bird) this.bird = null;
      this.schedule();
    };

    bird.once('pointerdown', () => {
      flight.stop();
      bird.disableInteractive();
      this.dropReward(bird.x, bird.y);
      // Startled: flies up and away fast.
      scene.tweens.add({ targets: bird, x: bird.x + (leftToRight ? 60 : -60), y: SCREEN.view.y - 20, duration: 600, ease: 'Quad.easeIn', onComplete: done });
    });
  }

  private dropReward(x: number, y: number) {
    const reward = rollBirdReward(this.sampler.rate());
    if (!collectBirdReward(this.ctx.state, reward)) return;
    this.ctx.save();
    const scene = this.scene;
    // A few coins pop out and fly to the coin counter (top-left); the HUD shows "+N" when coins land.
    const n = Math.min(6, 2 + Math.floor(Math.log10(reward.amount + 1) * 2));
    for (let i = 0; i < n; i++) {
      const coin = useArt(scene) ? icon(scene, x, y, 'icon_coins') : scene.add.circle(x, y, 4, COLORS.coin);
      coin.setDepth(DEPTH + 1);
      scene.tweens.chain({
        targets: coin,
        tweens: [
          { x: x + Phaser.Math.Between(-18, 18), y: y + Phaser.Math.Between(8, 22), duration: 220, ease: 'Quad.easeOut' },
          { x: 12, y: 10, duration: 450, delay: i * 60, ease: 'Quad.easeIn' },
        ],
        onComplete: () => coin.destroy(),
      });
    }
    const label = createText(scene, x, y - 10, `+${reward.amount}`, '#f2c94c').setOrigin(0.5, 1).setDepth(DEPTH + 1);
    scene.tweens.add({ targets: label, y: label.y - 18, alpha: 0, duration: 1100, ease: 'Quad.easeOut', onComplete: () => label.destroy() });
  }

  /** Dev: send a bird now. */
  spawnNow() {
    if (!this.bird) this.spawn();
  }
}
