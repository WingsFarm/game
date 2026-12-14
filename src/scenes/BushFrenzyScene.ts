import { formatNum } from '../core/format';
import Phaser from 'phaser';
import { BALANCE } from '../config/balance';
import { SCREEN } from '../config/screens';
import { bushOf, frenzyTap } from '../core/bush';
import { GameContext, getContext } from '../GameContext';
import { playSfx } from '../platform/sound';
import { crispScale, layoutCamera, layoutPoint } from '../render/resolution';
import { createText, UIText } from '../render/text';
import { icon, useArt } from '../render/ui/skin';
import { BUSH, paintBush } from '../render/views/BonusBush';
import { COLORS } from '../render/visuals';

const W = SCREEN.width;
/** Pixel size of the big bush. */
const BIG = 8;
/** Leaf / berry puff colors. */
const PUFF = [0xefc65a, 0xfce9a8, 0xcd8a26, 0xc0392b];
/** Coin sprites kept for reuse (taps can come 10 a second). */
const COIN_POOL = 24;

/**
 * Bush Frenzy, full screen (above the HUD; the screen you were on waits underneath). A big golden bush
 * in the middle, the timer bar and the coins / diamonds won so far on top, the combo under the bush.
 * Every tap anywhere is a frenzy tap (core/bush.ts frenzyTap: rewards, diamond cap and the taps-per-second
 * cap all live there). The HUD ticks the frenzy clock and, when it runs out, stops this scene and shows
 * the results popup (BushFrenzy in render/views/BonusBush.ts).
 */
export class BushFrenzyScene extends Phaser.Scene {
  private ctx!: GameContext;
  private art = false;
  private bush!: Phaser.GameObjects.Image;
  private halo!: Phaser.GameObjects.Arc;
  private rays!: Phaser.GameObjects.Graphics;
  private bar!: Phaser.GameObjects.Rectangle;
  private barW = 0;
  private timeText!: UIText;
  private coinsText!: UIText;
  private gemsText!: UIText;
  private comboText!: UIText;
  private comboSub!: UIText;
  private hint!: UIText;
  private coinIcon!: { x: number; y: number };
  private coins: Phaser.GameObjects.GameObject[] = [];
  private coinAt = 0;
  private S = BIG;
  private bushY = 0;
  private shownCoins = 0;

  constructor() {
    super('BushFrenzy');
  }

  create() {
    layoutCamera(this.cameras.main, { y: 0, h: SCREEN.height });
    this.ctx = getContext(this);
    this.art = useArt(this);
    this.shownCoins = 0;
    this.coins = [];
    this.coinAt = 0;
    const H = SCREEN.height;
    this.S = crispScale(BIG);
    paintBush(this);

    // Backdrop: deep amber bands, a meadow at the bottom.
    const bands = 8;
    for (let i = 0; i < bands; i++) {
      const t = i / (bands - 1);
      const c = Phaser.Display.Color.Interpolate.ColorWithColor(
        Phaser.Display.Color.ValueToColor(0x24131c),
        Phaser.Display.Color.ValueToColor(0x6b3f1c),
        1,
        t,
      );
      this.add.rectangle(0, (H * i) / bands, W, H / bands + 1, Phaser.Display.Color.GetColor(c.r, c.g, c.b)).setOrigin(0, 0);
    }
    // The bush stands a little below the middle; the meadow fills the rest.
    const groundY = Math.round(H * 0.62);
    const meadowH = H - groundY;
    this.add.rectangle(0, groundY, W, meadowH, 0x3c6b2c).setOrigin(0, 0);
    this.add.rectangle(0, groundY, W, 4, 0x5b9a3c).setOrigin(0, 0);
    for (let x = 6; x < W; x += 14) this.add.rectangle(x, groundY, 2, 4 + (x % 3) * 2, 0x5b9a3c).setOrigin(0, 1);

    // The bush, standing on the meadow, with turning light rays and a soft halo behind it.
    const bh = BUSH.length * this.S;
    this.bushY = groundY + 10;
    const cy = this.bushY - bh / 2;
    this.rays = this.add.graphics({ x: W / 2, y: cy }).setBlendMode(Phaser.BlendModes.ADD);
    this.rays.fillStyle(0xfce9a8, 0.07);
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      this.rays.fillTriangle(0, 0, Math.cos(a - 0.11) * 420, Math.sin(a - 0.11) * 420, Math.cos(a + 0.11) * 420, Math.sin(a + 0.11) * 420);
    }
    this.tweens.add({ targets: this.rays, angle: 360, duration: 24000, repeat: -1 });
    this.halo = this.add.circle(W / 2, cy, bh * 0.85, 0xfce9a8, 0.18).setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({ targets: this.halo, scale: { from: 0.9, to: 1.08 }, alpha: { from: 0.22, to: 0.1 }, duration: 650, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.bush = this.add.image(W / 2, this.bushY, 'bonus_bush').setOrigin(0.5, 1).setScale(this.S);

    // Header: title, timer bar, coins and diamonds so far.
    const top = 18;
    createText(this, W / 2, top, 'BUSH FRENZY!', '#efc65a', 18).setOrigin(0.5, 0);
    this.barW = W - 48;
    this.add.rectangle(W / 2, top + 40, this.barW + 4, 14, 0x120a0e).setStrokeStyle(2, 0xefc65a);
    this.bar = this.add.rectangle(24, top + 40, this.barW, 10, 0xefc65a).setOrigin(0, 0.5);
    this.timeText = createText(this, W / 2, top + 40, '', '#2b1d22', 9).setOrigin(0.5, 0.5);
    this.coinIcon = { x: W / 2 - 40, y: top + 68 };
    if (this.art) icon(this, this.coinIcon.x, this.coinIcon.y, 'icon_coins').setScale(1.4);
    else this.add.circle(this.coinIcon.x, this.coinIcon.y, 6, COLORS.coin);
    this.coinsText = createText(this, this.coinIcon.x + 14, this.coinIcon.y, '+0', '#efc65a', 16).setOrigin(0, 0.5);
    this.gemsText = createText(this, W / 2, top + 90, '', '#7fd3ff', 11).setOrigin(0.5, 0.5);

    // Combo under the header, tap hint above the meadow.
    this.comboText = createText(this, W / 2, cy - bh / 2 - 46, '', '#ffffff', 24).setOrigin(0.5, 0.5).setAlpha(0);
    this.comboSub = createText(this, W / 2, cy - bh / 2 - 22, 'COMBO', '#efc65a', 10).setOrigin(0.5, 0.5).setAlpha(0);
    this.hint = createText(this, W / 2, groundY + Math.min(110, meadowH / 2), 'Tap anywhere, fast!', '#f3e2bd', 11).setOrigin(0.5, 0.5);
    this.tweens.add({ targets: this.hint, alpha: { from: 1, to: 0.4 }, duration: 500, yoyo: true, repeat: -1 });

    // The whole screen is the bush.
    const catcher = this.add.zone(0, 0, W, H).setOrigin(0, 0).setInteractive();
    catcher.on('pointerdown', (p: Phaser.Input.Pointer) => this.tap(layoutPoint(p)));
    // Pop in.
    this.cameras.main.fadeIn(180, 36, 19, 28);
    this.bush.setScale(this.S * 0.3);
    this.tweens.add({ targets: this.bush, scale: this.S, duration: 420, ease: 'Back.easeOut' });
    // The tap that opened it counts too.
    this.tap(null);
  }

  update() {
    const f = bushOf(this.ctx.state).frenzy;
    if (!f) return;
    const left = Math.max(0, f.duration - f.time);
    const frac = left / f.duration;
    this.bar.width = this.barW * frac;
    this.bar.setFillStyle(frac < 0.25 ? 0xff7a3d : 0xefc65a);
    this.timeText.setText(`${Math.ceil(left)}s`);
    // Count up toward the total.
    if (this.shownCoins < f.coins) this.shownCoins = Math.min(f.coins, this.shownCoins + Math.max(1, Math.ceil((f.coins - this.shownCoins) / 6)));
    this.coinsText.setText(`+${formatNum(this.shownCoins)}`);
    this.gemsText.setText(f.diamonds ? `+${f.diamonds} diamond${f.diamonds > 1 ? 's' : ''}` : '');
    if (f.time - f.lastTap > BALANCE.bush.comboGap) {
      const a = Math.max(0, this.comboText.alpha - 0.05);
      this.comboText.setAlpha(a);
      this.comboSub.setAlpha(a);
    }
  }

  /** One tap: counted -> the bush squashes, coins fly to the total, the combo grows; too fast -> a grey puff. */
  private tap(at: { x: number; y: number } | null) {
    const r = frenzyTap(this.ctx.state);
    if (!r) return;
    const x = at?.x ?? W / 2;
    const y = at?.y ?? this.bushY - (BUSH.length * this.S) / 2;
    if (!r.counted) {
      this.floatText(x, y, 'too fast', '#9a8f99', 8);
      return;
    }
    playSfx('frenzy', { combo: r.combo - 1 });
    this.squash(r.combo);
    this.flyCoin(x, y, r.coins);
    if (r.diamond) this.diamondPop(x, y);
    if (r.combo >= 2) {
      this.comboText.setText(`x${r.combo}`).setAlpha(1).setScale(1.4);
      this.comboSub.setAlpha(1);
      this.comboText.setColor(r.combo >= 30 ? '#ff7a3d' : r.combo >= 15 ? '#efc65a' : '#ffffff');
      this.tweens.add({ targets: this.comboText, scale: 1, duration: 160, ease: 'Back.easeOut' });
    }
  }

  private squash(combo: number) {
    const S = this.S;
    this.tweens.killTweensOf(this.bush);
    this.bush.setScale(S * 1.12, S * 0.88);
    this.tweens.add({ targets: this.bush, scaleX: S, scaleY: S, duration: 140, ease: 'Back.easeOut' });
    this.cameras.main.shake(60, Math.min(0.006, 0.0015 + combo * 0.00015));
    const cx = W / 2;
    const cy = this.bushY - (BUSH.length * S) / 2;
    for (let i = 0; i < 4; i++) {
      const p = this.add.rectangle(cx + Phaser.Math.Between(-60, 60), cy + Phaser.Math.Between(-30, 30), 4, 4, PUFF[i % PUFF.length]);
      const a = Math.random() * Math.PI * 2;
      this.tweens.add({ targets: p, x: p.x + Math.cos(a) * 50, y: p.y + Math.sin(a) * 40 + 20, angle: 180, alpha: 0, duration: 520, ease: 'Quad.easeOut', onComplete: () => p.destroy() });
    }
  }

  /** A coin hops out of the tap and flies into the total (pooled sprites). */
  private flyCoin(x: number, y: number, coins: number) {
    this.floatText(x, y - 12, `+${formatNum(coins)}`, '#efc65a', 11);
    let coin = this.coins[this.coinAt % COIN_POOL] as (Phaser.GameObjects.Image | Phaser.GameObjects.Arc) | undefined;
    if (!coin) {
      coin = this.art ? icon(this, 0, 0, 'icon_coins') : this.add.circle(0, 0, 4, COLORS.coin);
      this.coins.push(coin);
    }
    this.coinAt++;
    this.tweens.killTweensOf(coin);
    coin.setPosition(x, y).setScale(1.3).setAlpha(1).setVisible(true).setDepth(5);
    const { x: tx, y: ty } = this.coinIcon;
    this.tweens.chain({
      targets: coin,
      tweens: [
        { x: x + Phaser.Math.Between(-24, 24), y: y - Phaser.Math.Between(18, 36), duration: 170, ease: 'Quad.easeOut' },
        { x: tx, y: ty, scale: 0.8, duration: 380, ease: 'Cubic.easeIn' },
      ],
      onComplete: () => coin!.setVisible(false),
    });
  }

  private diamondPop(x: number, y: number) {
    const d = this.art ? icon(this, x, y, 'icon_diamond') : this.add.rectangle(x, y, 7, 7, 0x4f9de0).setAngle(45);
    d.setDepth(6).setScale(2.4);
    this.floatText(x, y - 26, '+1 DIAMOND!', '#7fd3ff', 13);
    this.cameras.main.flash(120, 180, 230, 255);
    this.tweens.chain({
      targets: d,
      tweens: [
        { scale: 3.2, y: y - 30, duration: 300, ease: 'Back.easeOut' },
        { x: W / 2, y: 108, scale: 1, duration: 520, delay: 250, ease: 'Cubic.easeIn' },
      ],
      onComplete: () => d.destroy(),
    });
  }

  private floatText(x: number, y: number, s: string, color: string, size: number) {
    const t = createText(this, x, y, s, color, size).setOrigin(0.5, 0.5).setDepth(6);
    this.tweens.add({ targets: t, y: y - 24, alpha: 0, duration: 650, ease: 'Quad.easeOut', onComplete: () => t.destroy() });
  }
}
