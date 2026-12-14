import Phaser from 'phaser';
import { BALANCE } from '../../config/balance';
import { BUILDING_ORDER, SCREEN, WORLD_LABELS, WORLDS } from '../../config/screens';
import { EarningsSampler } from '../../core/birds';
import { bushOf, BushSpot, doubleFrenzyCoins, FrenzyResult, frenzyTap, startFrenzy, updateBush } from '../../core/bush';
import { emitGameEvent } from '../../core/events';
import { GameContext } from '../../GameContext';
import { ads } from '../../platform/ads';
import { playSfx } from '../../platform/sound';
import { crispScale, layoutPoint } from '../resolution';
import { createText, UIText } from '../text';
import { makeButton } from '../ui/Button';
import { icon, useArt } from '../ui/skin';
import { COLORS } from '../visuals';

/**
 * Bonus Bush, the visible part (rules in core/bush.ts).
 *  - BushView: the golden bush itself, placed by a world screen (Base, Forest). Glows, sparkles, sways;
 *    tapping it starts the frenzy; it shakes and squashes on every frenzy tap.
 *  - BushFrenzy: lives in the HUD. Ticks the bush (real time), shows "Golden bush in the Forest!" when the
 *    bush is on another screen, runs the frenzy overlay (every tap anywhere counts: floating coins, combo,
 *    timer bar) and the end screen with the optional rewarded ad (x2 frenzy coins).
 * The two talk through game events: bush:tap (view -> HUD), bush:hit (HUD -> view, per counted tap).
 */

// --- Pixel art -------------------------------------------------------------------------------------

/** K ink, G gold, L light gold, D deep gold, O orange, B berry red, W white shine. */
const PAL: Record<string, string> = { K: '#21101b', G: '#efc65a', L: '#fce9a8', D: '#cd8a26', O: '#cd6726', B: '#c0392b', W: '#ffffff' };

/** Golden bush, 24x17: three leafy crowns, red berries, a shine. */
const BUSH = [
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

function paintBush(scene: Phaser.Scene) {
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

const DEPTH = 95; // over the screens and the nav, under sheets (100) and popups (1000)

/** The frenzy part of the HUD. Call update(dt, screenId) every frame. */
export class BushFrenzy {
  private sampler = new EarningsSampler();
  private clock = 0;
  private nextSample = 0;
  /** "Golden bush in the Forest!" chip, tap to go there. */
  private chip: Phaser.GameObjects.Container;
  private chipText: UIText;
  private overlay: Phaser.GameObjects.Container | null = null;
  private bar!: Phaser.GameObjects.Rectangle;
  private totalText!: UIText;
  private comboText!: UIText;
  private timeText!: UIText;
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
    return !!this.overlay;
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
    if (b.frenzy && this.overlay) this.updateOverlay();
    // Elsewhere: point the player to it.
    // Only over the worlds and buildings (Shop / Tasks have their own header there).
    const away = !!b.at && !b.frenzy && b.at !== screen && !blocked && (WORLDS.includes(screen) || BUILDING_ORDER.includes(screen));
    this.chip.setVisible(away);
    if (away) this.chipText.setText(`Golden bush in ${b.at === 'map' ? 'Base' : WORLD_LABELS[b.at!]}! ${Math.ceil(b.left)}s`);
  }

  private start() {
    const { state } = this.ctx;
    if (!startFrenzy(state, this.sampler.rate())) return;
    this.buildOverlay();
    this.tap(null);
  }

  private buildOverlay() {
    const scene = this.scene;
    const W = SCREEN.width;
    const top = SCREEN.topBarH;
    // Tap anywhere (below the top bar): the whole screen is the bush now.
    const catcher = scene.add.rectangle(0, top, W, SCREEN.height - top, 0x000000, 0.12).setOrigin(0, 0).setInteractive();
    catcher.on('pointerdown', (p: Phaser.Input.Pointer) => this.tap(layoutPoint(p)));
    // Header under the building title bar (Forest has one), on a dark strip.
    const hy = top + 32;
    const strip = scene.add.rectangle(0, hy, W, 44, 0x2b1d22, 0.85).setOrigin(0, 0);
    const title = createText(scene, W / 2, hy + 4, 'BUSH FRENZY! Tap anywhere!', '#efc65a', 12).setOrigin(0.5, 0);
    const track = scene.add.rectangle(W / 2, hy + 24, W - 40, 6, 0x120a0e, 1).setStrokeStyle(1, 0xefc65a, 0.8);
    this.bar = scene.add.rectangle(20, hy + 24, W - 40, 6, 0xefc65a).setOrigin(0, 0.5);
    this.timeText = createText(scene, W - 20, hy + 30, '', '#ffffff', 9).setOrigin(1, 0);
    this.totalText = createText(scene, 20, hy + 30, '', '#efc65a', 9).setOrigin(0, 0);
    this.comboText = createText(scene, W / 2, hy + 64, '', '#ffffff', 16).setOrigin(0.5, 0.5).setAlpha(0);
    this.overlay = scene.add.container(0, 0, [catcher, strip, track, this.bar, title, this.timeText, this.totalText, this.comboText]).setDepth(DEPTH);
    scene.registry.set('frenzy', true);
  }

  private updateOverlay() {
    const f = bushOf(this.ctx.state).frenzy!;
    const left = Math.max(0, f.duration - f.time);
    this.bar.width = (SCREEN.width - 40) * (left / f.duration);
    this.timeText.setText(`${Math.ceil(left)}s`);
    this.totalText.setText(`+${f.coins} coins${f.diamonds ? `  +${f.diamonds} diamond${f.diamonds > 1 ? 's' : ''}` : ''}`);
    if (f.time - f.lastTap > BALANCE.bush.comboGap) this.comboText.setAlpha(Math.max(0, this.comboText.alpha - 0.05));
  }

  /** One tap: counted -> coins fly to the counter, combo bumps; over the cap -> a grey puff. */
  private tap(at: { x: number; y: number } | null) {
    const r = frenzyTap(this.ctx.state);
    if (!r) return;
    const x = at?.x ?? SCREEN.width / 2;
    const y = at?.y ?? SCREEN.height / 2;
    if (!r.counted) {
      this.floatText(x, y, 'too fast', '#9a8f99', 8);
      return;
    }
    playSfx('frenzy', { combo: r.combo - 1 });
    this.scene.game.events.emit('bush:hit', r.combo);
    this.floatCoin(x, y, r.coins);
    if (r.diamond) this.diamondPop(x, y);
    if (r.combo >= 3) {
      this.comboText.setText(`x${r.combo} COMBO`).setAlpha(1).setScale(1.35);
      this.comboText.setColor(r.combo >= 30 ? '#ff7a3d' : r.combo >= 15 ? '#efc65a' : '#ffffff');
      this.scene.tweens.add({ targets: this.comboText, scale: 1, duration: 160, ease: 'Back.easeOut' });
    }
  }

  private floatCoin(x: number, y: number, coins: number) {
    const scene = this.scene;
    this.floatText(x, y - 10, `+${coins}`, '#efc65a', 10);
    const coin = useArt(scene) ? icon(scene, x, y, 'icon_coins') : scene.add.circle(x, y, 4, COLORS.coin);
    coin.setDepth(DEPTH + 2);
    scene.tweens.chain({
      targets: coin,
      tweens: [
        { x: x + Phaser.Math.Between(-18, 18), y: y - Phaser.Math.Between(14, 28), duration: 180, ease: 'Quad.easeOut' },
        { x: 12, y: 10, scale: 0.6, duration: 420, ease: 'Cubic.easeIn' },
      ],
      onComplete: () => coin.destroy(),
    });
  }

  private diamondPop(x: number, y: number) {
    const scene = this.scene;
    const d = useArt(scene) ? icon(scene, x, y, 'icon_diamond') : scene.add.rectangle(x, y, 7, 7, 0x4f9de0).setAngle(45);
    d.setDepth(DEPTH + 3).setScale(2.4);
    this.floatText(x, y - 24, '+1 DIAMOND!', '#7fd3ff', 12);
    scene.cameras.main.flash(120, 180, 230, 255);
    scene.tweens.chain({
      targets: d,
      tweens: [
        { scale: 3.2, y: y - 30, duration: 300, ease: 'Back.easeOut' },
        { x: SCREEN.width - 40, y: 10, scale: 1, duration: 600, delay: 300, ease: 'Cubic.easeIn' },
      ],
      onComplete: () => d.destroy(),
    });
  }

  private floatText(x: number, y: number, s: string, color: string, size: number) {
    const t = createText(this.scene, x, y, s, color, size).setOrigin(0.5, 0.5).setDepth(DEPTH + 2);
    this.scene.tweens.add({ targets: t, y: y - 22, alpha: 0, duration: 650, ease: 'Quad.easeOut', onComplete: () => t.destroy() });
  }

  /** Frenzy over: drop the overlay, show what it paid (+ the x2 ad). */
  private finish(result: FrenzyResult) {
    this.overlay?.destroy();
    this.overlay = null;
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
    const coins = createText(scene, W / 2, top + 54, `+${result.coins} coins`, '#efc65a', 13).setOrigin(0.5, 0);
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
