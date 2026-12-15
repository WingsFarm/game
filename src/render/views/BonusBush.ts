import { formatNum } from '../../core/format';
import Phaser from 'phaser';
import { BUILDING_ORDER, SCREEN, WORLD_LABELS, WORLDS } from '../../config/screens';
import { EarningsSampler } from '../../core/birds';
import { bushOf, BushSpot, doubleFrenzyCoins, FrenzyResult, startFrenzy, updateBush } from '../../core/bush';
import { emitGameEvent } from '../../core/events';
import { GameContext } from '../../GameContext';
import { ads } from '../../platform/ads';
import { crispScale } from '../resolution';
import { createText, UIText } from '../text';
import { makeButton } from '../ui/Button';

/**
 * Bonus Bush, the visible part (rules in core/bush.ts).
 *  - BushView: the golden bush itself, placed by a world screen (Base, Forest). Glows, sparkles, sways;
 *    tapping it starts the frenzy; it shakes and squashes on every frenzy tap.
 *  - BushFrenzy: lives in the HUD. Ticks the bush (real time), shows "Golden bush in the Forest!" when the
 *    bush is on another screen, opens the full-screen frenzy (scenes/BushFrenzyScene.ts: big bush, combo,
 *    timer, flying coins) and, when time is up, the results popup with the optional rewarded ad (x2 coins).
 * The two talk through game events: bush:tap (view -> HUD), bush:hit (HUD -> view, per counted tap).
 */

// --- Pixel art -------------------------------------------------------------------------------------

/** K ink, G gold, L light gold, D deep gold, O orange, B berry red, W white shine. */
const PAL: Record<string, string> = { K: '#21101b', G: '#efc65a', L: '#fce9a8', D: '#cd8a26', O: '#cd6726', B: '#c0392b', W: '#ffffff' };

/** Golden bush, 24x17: three leafy crowns, red berries, a shine. */
export const BUSH = [
  '.........KKKK...........',
  '...KKK..KLLGGK..KKKK....',
  '..KLLGKKLWLGGGKKGGGGK...',
  '.KLWLGGKLLGGDGGKLGGGGK..',
  '.KLLGGGGGGGGGDGKGGBGGDK.',
  'KLLGGBGGDGGGGGGGGGGGGDK.',
  'KLGGGGGGGDKGGBGGGDGGGGDK',
  'KGGGDGGGGGDGGGGGGGDGBGDK',
  'KGBGGDGGGGGGGDGGGGGDGGDK',
  'KGGGGGGBGGDGGGGGBGGGGDDK',
  '.KDGGGGGGGGGGDGGGGGGDDK.',
  '.KDDGGDGGGBGGGGGGDGDDDK.',
  '..KDDDGGGGGGDGGGGDDDDK..',
  '...KKDDDDGGGGGDDDDDKK...',
  '.....KKKDDDDDDDDKKK.....',
  '........KKOOOOKK........',
  '..........KKKK..........',
];

/** Paint the bush texture 'bonus_bush' once (24x17 px). */
export function paintBush(scene: Phaser.Scene) {
  if (scene.textures.exists('bonus_bush')) return;
  const tex = scene.textures.createCanvas('bonus_bush', BUSH[0].length, BUSH.length)!;
  const c = tex.getContext();
  BUSH.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (!PAL[ch]) return;
      c.fillStyle = PAL[ch];
      c.fillRect(x, y, 1, 1);
    }),
  );
  tex.refresh();
  tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
}

const SPARKLE = [0xefc65a, 0xfce9a8, 0xffffff];

// --- The bush on a world screen ------------------------------------------------------------------

/**
 * The bush on one world screen. Call update() each frame from the screen's refresh(): it shows the bush
 * while core/bush.ts says it stands here, hides it otherwise. (x, y) = bottom center, world coords.
 */
export class BushView {
  private group: Phaser.GameObjects.Container;
  private bush: Phaser.GameObjects.Image;
  private halo: Phaser.GameObjects.Arc;
  private label: UIText;
  private sparkles: Phaser.Time.TimerEvent;
  private shown = false;
  private S: number;

  /** scale: pixel size of the art (Base draws it smaller, among the buildings). */
  constructor(private scene: Phaser.Scene, private ctx: GameContext, private spot: BushSpot, private x: number, private y: number, scale = 2) {
    this.S = crispScale(scale);
    paintBush(scene);
    const S = this.S;
    const h = BUSH.length * S;
    this.halo = scene.add.circle(0, -h / 2, 26 * (S / 2) + 8, 0xfce9a8, 0.3).setBlendMode(Phaser.BlendModes.ADD);
    this.bush = scene.add.image(0, 0, 'bonus_bush').setOrigin(0.5, 1).setScale(S);
    this.label = createText(scene, 0, -h - 10, 'Tap!', '#efc65a', 9).setOrigin(0.5, 1);
    this.group = scene.add.container(x, y, [this.halo, this.bush, this.label]).setDepth(40).setVisible(false);
    // Generous hit area: a bush is a small target on a phone.
    const hit = scene.add.rectangle(0, -h / 2, BUSH[0].length * S + 28, h + 28, 0xffffff, 0.001);
    hit.setInteractive({ useHandCursor: true }).setData('pressButton', true);
    hit.on('pointerdown', () => this.ctx && this.group.visible && !bushOf(this.ctx.state).frenzy && scene.game.events.emit('bush:tap'));
    this.group.add(hit);
    scene.tweens.add({ targets: this.halo, scale: { from: 0.85, to: 1.15 }, alpha: { from: 0.35, to: 0.12 }, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    scene.tweens.add({ targets: this.bush, angle: { from: -2, to: 2 }, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    scene.tweens.add({ targets: this.label, y: this.label.y - 4, duration: 450, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.sparkles = scene.time.addEvent({ delay: 220, loop: true, callback: () => this.group.visible && this.sparkle() });
    const onHit = (combo: number) => this.hit(combo);
    scene.game.events.on('bush:hit', onHit);
    scene.events.once('shutdown', () => {
      scene.game.events.off('bush:hit', onHit);
      this.sparkles.remove();
    });
  }

  update() {
    const b = bushOf(this.ctx.state);
    const here = b.at === this.spot;
    if (here !== this.group.visible) {
      this.group.setVisible(here);
      if (here) this.appear();
    }
    if (!here) this.shown = false;
    this.label.setVisible(here && !b.frenzy);
  }

  /** Pops up out of the ground; tells the tutorial where it is (screen coords) the first time it's seen. */
  private appear() {
    this.bush.setScale(this.S * 0.2, this.S * 0.2);
    this.scene.tweens.add({ targets: this.bush, scale: this.S, duration: 380, ease: 'Back.easeOut' });
    if (this.shown) return;
    this.shown = true;
    const cam = this.scene.cameras.main;
    emitGameEvent('bush_shown', { at: this.spot, x: Math.round(this.x - cam.scrollX), y: Math.round(this.y - cam.scrollY - (BUSH.length * this.S) / 2) });
  }

  private sparkle() {
    const S = this.S;
    const w = BUSH[0].length * S;
    const h = BUSH.length * S;
    const p = this.scene.add
      .rectangle(this.x + Phaser.Math.Between(-w / 2, w / 2), this.y - Phaser.Math.Between(4, h), S, S, SPARKLE[Phaser.Math.Between(0, 2)])
      .setDepth(41)
      .setAngle(45);
    this.scene.tweens.add({ targets: p, y: p.y - 14, alpha: 0, duration: 800, onComplete: () => p.destroy() });
  }

  /** A frenzy tap: squash, a leaf/berry puff, and a small camera shake that grows with the combo. */
  private hit(combo: number) {
    if (!this.group.visible) return;
    const S = this.S;
    this.scene.tweens.killTweensOf(this.bush);
    this.bush.setScale(S * 1.18, S * 0.82);
    this.scene.tweens.add({ targets: this.bush, scaleX: S, scaleY: S, duration: 140, ease: 'Back.easeOut' });
    this.scene.cameras.main.shake(70, Math.min(0.006, 0.002 + combo * 0.0002));
    for (let i = 0; i < 3; i++) {
      const p = this.scene.add.rectangle(this.x, this.y - (BUSH.length * S) / 2, S, S, i === 0 ? 0xc0392b : 0xefc65a).setDepth(41);
      const a = Math.PI + Math.random() * Math.PI;
      this.scene.tweens.add({ targets: p, x: p.x + Math.cos(a) * 26, y: p.y + Math.sin(a) * 22, alpha: 0, duration: 420, ease: 'Quad.easeOut', onComplete: () => p.destroy() });
    }
  }
}

// --- HUD: timer, frenzy, end screen ------------------------------------------------------------------


/** The frenzy part of the HUD. Call update(dt, screenId) every frame. */
export class BushFrenzy {
  private sampler = new EarningsSampler();
  private clock = 0;
  private nextSample = 0;
  /** "Golden bush in the Forest!" chip, tap to go there. */
  private chip: Phaser.GameObjects.Container;
  private chipText: UIText;
  private end: Phaser.GameObjects.Container | null = null;

  constructor(private scene: Phaser.Scene, private ctx: GameContext) {
    this.sampler.push(0, ctx.state.stats.earned);
    this.chipText = createText(scene, 0, 0, '', '#2b1d22', 9).setOrigin(0.5, 0.5);
    const bg = scene.add.rectangle(0, 0, 150, 18, 0xefc65a).setStrokeStyle(1, 0x8a3510).setInteractive({ useHandCursor: true });
    bg.on('pointerdown', () => {
      const at = bushOf(ctx.state).at;
      if (at) scene.game.events.emit('ui:goto', at);
    });
    this.chip = scene.add.container(SCREEN.width / 2, SCREEN.topBarH + 44, [bg, this.chipText]).setDepth(60).setVisible(false);
    scene.tweens.add({ targets: this.chip, scale: { from: 1, to: 1.06 }, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    const onTap = () => this.start();
    scene.game.events.on('bush:tap', onTap);
    scene.events.once('shutdown', () => scene.game.events.off('bush:tap', onTap));
  }

  /** A frenzy is running (the HUD blocks swipes meanwhile). */
  get active() {
    return !!bushOf(this.ctx.state).frenzy;
  }

  /** Real seconds; `screen` = the open screen id. Ticks the bush and the frenzy. */
  update(dt: number, screen: string, blocked: boolean) {
    const { state } = this.ctx;
    this.clock += dt;
    if (this.clock >= this.nextSample) {
      this.sampler.push(this.clock, state.stats.earned);
      this.nextSample = this.clock + 5;
    }
    // Wait while the end screen is up (so a new bush can't sneak in behind it).
    const result = this.end ? null : updateBush(state, dt);
    const b = bushOf(state);
    if (result) this.finish(result);
    // Elsewhere: point the player to it.
    // Only over the worlds and buildings (Shop / Tasks have their own header there).
    const away = !!b.at && !b.frenzy && b.at !== screen && !blocked && (WORLDS.includes(screen) || BUILDING_ORDER.includes(screen));
    // On Base the Big Order card takes the usual spot: one row lower.
    this.chip.setVisible(away).setY(SCREEN.topBarH + (screen === 'map' && state.city.big ? 84 : 44));
    if (away) this.chipText.setText(`Golden bush in ${b.at === 'map' ? 'Base' : WORLD_LABELS[b.at!]}! ${Math.ceil(b.left)}s`);
  }

  /** Tap on the bush: the frenzy starts in its own full-screen scene (BushFrenzyScene). */
  private start() {
    const { state } = this.ctx;
    if (!startFrenzy(state, this.sampler.rate())) return;
    this.scene.scene.launch('BushFrenzy');
    this.scene.registry.set('frenzy', true);
  }

  /** Frenzy over: back to the screen underneath, show what it paid (+ the x2 ad). */
  private finish(result: FrenzyResult) {
    this.scene.scene.stop('BushFrenzy');
    this.scene.registry.set('frenzy', false);
    this.ctx.save();
    this.showEnd(result);
  }

  private showEnd(result: FrenzyResult) {
    const scene = this.scene;
    const W = SCREEN.width;
    const w = 250;
    const h = result.diamonds > 0 ? 132 : 114;
    const top = SCREEN.height / 2 - h / 2;
    const dim = scene.add.rectangle(0, 0, W, SCREEN.height, 0x000000, 0.55).setOrigin(0, 0).setInteractive();
    const box = scene.add.rectangle(W / 2, top + h / 2, w, h, 0x2b1d22, 0.97).setStrokeStyle(2, 0xefc65a);
    const title = createText(scene, W / 2, top + 12, 'Frenzy over!', '#efc65a', 14).setOrigin(0.5, 0);
    const taps = createText(scene, W / 2, top + 36, `${result.taps} taps`, '#c8b8c0', 9).setOrigin(0.5, 0);
    const coins = createText(scene, W / 2, top + 54, `+${formatNum(result.coins)} coins`, '#efc65a', 13).setOrigin(0.5, 0);
    const parts: Phaser.GameObjects.GameObject[] = [dim, box, title, taps, coins];
    if (result.diamonds > 0) parts.push(createText(scene, W / 2, top + 74, `+${result.diamonds} diamond${result.diamonds > 1 ? 's' : ''}`, '#7fd3ff', 11).setOrigin(0.5, 0));
    const close = () => {
      this.end?.destroy();
      this.end = null;
    };
    const ok = makeButton(scene, W / 2 - 112, top + h - 34, 100, 24, 'Collect', close, { style: 'secondary' });
    parts.push(...ok.objects);
    if (result.coins > 0) {
      const ad = makeButton(scene, W / 2 + 4, top + h - 34, 108, 24, 'x2 coins (ad)', () => {
        ad.setEnabled(false);
        ok.setEnabled(false);
        ads.showRewarded('bush_frenzy_x2').then((ok2) => {
          if (ok2) {
            doubleFrenzyCoins(this.ctx.state, result);
            this.ctx.save();
          }
          close();
        });
      });
      parts.push(...ad.objects);
    }
    this.end = scene.add.container(0, 0, parts).setDepth(1000);
  }
}
