import Phaser from 'phaser';
import { BALANCE } from '../../config/balance';
import { GEAR, GearDef, GIFT_ICON, Rarity, RARITIES, RARITY_BY_ID, SCRAPS_ICON, SLOT_BY_ID } from '../../config/gear';
import { SCREEN } from '../../config/screens';
import { buyGifts, giftLevel, giftOdds, giftPrice, giftProgress, GiftOutcome, itemBonusText, maxGiftLevel, pityLeft } from '../../core/gear';
import { GameState } from '../../core/types';
import { playSfx } from '../../platform/sound';
import { createText } from '../../render/text';
import { makeButton } from '../../render/ui/Button';
import { HOUSE_ATLAS } from '../../render/ui/skin';
import { ModalKit } from './ModalKit';

const W = SCREEN.width;
const GP = BALANCE.gifts;
/** Reveal text colors on the dark overlay (lighter than the paper ones). */
const GLOW_TEXT: Record<Rarity, string> = { common: '#d8d2cc', rare: '#8fc1e3', epic: '#f07a66', legendary: '#efc65a' };
const RANK_PITCH: Record<Rarity, number> = { common: 1, rare: 1.12, epic: 1.26, legendary: 1.5 };
/** Reel: tile spacing, tiles before the prize. */
const STEP = 56;
const PRIZE_AT = 28;

/**
 * Gifts (from the Wardrobe): one kind of gift, 1 or a 5-pack. Shows the Gift Level, progress to the
 * next one and the odds table; scraps explained. Opening plays the reveal: the box rattles and bursts,
 * a reel of items spins and slows onto the prize, light beams in its rarity color. A 5-pack reveals
 * one by one with Skip, then a summary.
 */
export class GiftUI {
  /** Full-screen reveal objects (not the modal's: popups re-render, the reveal must not). */
  private fx: Phaser.GameObjects.GameObject[] = [];
  private skipReel: (() => void) | null = null;

  constructor(
    private ui: ModalKit,
    private state: () => GameState,
    private save: () => void,
    private openWardrobe: () => void,
  ) {}

  private get scene() {
    return this.ui.scene;
  }

  // --- Gift screen -------------------------------------------------------------------------------------

  show() {
    const ui = this.ui;
    ui.open(() => {
      const s = this.state();
      const p = ui.panel(344, s.meta.gifts.free > 0 ? 444 : 410);
      ui.text(p.cx, p.y + 16, 'Gifts', 'title');
      const d = ui.text(p.x + p.w - 14, p.y + 16, `${s.meta.diamonds}`, 'title', undefined, 1);
      ui.icon(p.x + p.w - 22 - d.width, p.y + 16, 'icon_diamond');

      // The box and what's in it.
      const box = ui.image(p.x + 46, p.y + 66, GIFT_ICON, 2);
      this.scene.tweens.add({ targets: box, angle: { from: -4, to: 4 }, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      ui.text(p.x + 86, p.y + 40, 'A gift holds one piece of clothing:', 'body', 8, 0);
      ui.text(p.x + 86, p.y + 53, 'hat, shirt, pants or tool, any rarity.', 'body', 8, 0);

      // Gift Level and progress.
      const lvl = giftLevel(s);
      const prog = giftProgress(s);
      ui.text(p.x + 86, p.y + 72, `Gift Level ${lvl}`, 'highlight', undefined, 0);
      const bx = p.x + 86;
      const bw = p.w - 100;
      ui.frame(bx, p.y + 82, bw, 8, 0x714736, 0x000000, 0.15);
      const f = prog ? prog.done / prog.need : 1;
      if (f > 0) ui.m(this.scene.add.rectangle(bx + 1, p.y + 83, Math.max(1, (bw - 2) * f), 6, 0x6aa84f).setOrigin(0, 0));
      ui.text(bx, p.y + 99, prog ? `${prog.done}/${prog.need} gifts to Level ${lvl + 1}: better odds` : 'Max level: best odds', 'body', 8, 0);

      // Odds table: this level and the next.
      const ty = p.y + 120;
      ui.frame(p.x + 12, ty, p.w - 24, 104);
      const now = giftOdds(lvl);
      const next = lvl < maxGiftLevel() ? giftOdds(lvl + 1) : null;
      const cNow = p.x + 200;
      const cNext = p.x + 280;
      ui.text(p.x + 24, ty + 12, 'Rarity', 'title', 8, 0);
      ui.text(cNow, ty + 12, `Level ${lvl}`, 'title', 8, 1);
      if (next) ui.text(cNext, ty + 12, `Level ${lvl + 1}`, 'body', 8, 1);
      const pct = (v: number) => (v >= 10 ? `${v.toFixed(0)}%` : `${v.toFixed(1)}%`);
      RARITIES.forEach((r, k) => {
        const y = ty + 30 + k * 18;
        ui.m(this.scene.add.rectangle(p.x + 28, y, 8, 8, r.frame).setStrokeStyle(1, 0x21101b));
        ui.text(p.x + 38, y, r.name, r.color, undefined, 0);
        ui.text(cNow, y, pct(now[r.id]), 'title', undefined, 1);
        if (next) ui.text(cNext, y, pct(next[r.id]), next[r.id] > now[r.id] ? '#3e6e34' : 'body', 8, 1);
      });
      const pity = pityLeft(s);
      ui.text(p.cx, ty + 116, `Rare or better within ${pity.rare} gifts  ·  Epic or better within ${pity.epic}`, 'body', 8);

      // Duplicates and scraps.
      const sy = ty + 132;
      ui.frame(p.x + 12, sy, p.w - 24, 52);
      ui.image(p.x + 32, sy + 26, SCRAPS_ICON, 1);
      ui.text(p.x + 54, sy + 12, `Duplicates become scraps  (you have ${s.meta.scraps})`, 'title', 8, 0);
      ui.text(p.x + 54, sy + 26, `Common ${BALANCE.gear.dupScraps.common} · Rare ${BALANCE.gear.dupScraps.rare} · Epic ${BALANCE.gear.dupScraps.epic} · Legendary ${BALANCE.gear.dupScraps.legendary}`, 'body', 8, 0);
      ui.text(p.x + 54, sy + 40, 'Spend scraps in the Wardrobe to level items up.', 'body', 8, 0);

      // Buy.
      const by = sy + 64;
      const free = s.meta.gifts.free;
      const one = giftPrice(1);
      const pack = GP.pack;
      if (free > 0) {
        ui.button(p.x + 12, by, p.w - 24, `Open free gift  (${free} left)`, () => this.buy(1, true), 'primary', 'icon_gift', true, 26);
        ui.dot(p.x + p.w - 16, by + 2);
      }
      const ry = free > 0 ? by + 34 : by;
      const half = (p.w - 36) / 2;
      ui.button(p.x + 12, ry, half, `Open 1   ${one}`, () => this.buy(1, false), 'primary', 'icon_diamond', s.meta.diamonds >= one, 26);
      ui.button(p.x + 24 + half, ry, half, `Open ${pack.count}   ${pack.price}`, () => this.buy(pack.count, false), 'primary', 'icon_diamond', s.meta.diamonds >= pack.price, 26);
      const save = one * pack.count - pack.price;
      if (save > 0) ui.text(p.x + 24 + half * 1.5, ry + 36, `Save ${save} diamonds`, 'highlight', 8);
      ui.text(p.x + 12 + half / 2, ry + 36, `${GEAR.length} items to collect`, 'body', 8);
      ui.button(p.x + 12, p.y + p.h - 32, 120, 'Wardrobe', () => this.openWardrobe(), 'secondary');
      ui.button(p.x + p.w - 112, p.y + p.h - 32, 100, 'Close', () => ui.close(), 'secondary');
    });
  }

  private buy(n: number, free: boolean) {
    const out = buyGifts(this.state(), n, free);
    if (!out) return;
    this.save();
    this.ui.close();
    this.reveal(out, 0);
  }

  // --- Reveal --------------------------------------------------------------------------------------------

  private add<T extends Phaser.GameObjects.GameObject>(o: T, depth = 70): T {
    (o as unknown as Phaser.GameObjects.Components.Depth).setDepth?.(depth);
    this.fx.push(o);
    return o;
  }

  private clearFx() {
    this.skipReel = null;
    this.fx.forEach((o) => {
      this.scene.tweens.killTweensOf(o);
      o.destroy();
    });
    this.fx = [];
  }

  private end(openWardrobe: boolean) {
    this.clearFx();
    this.ui.busy = false;
    if (openWardrobe) this.openWardrobe();
    else this.show();
  }

  private backdrop() {
    const top = this.ui.top;
    const bg = this.add(this.scene.add.rectangle(0, top, W, SCREEN.view.h, 0x150b12, 0.94).setOrigin(0, 0).setInteractive());
    bg.on('pointerup', () => this.skipReel?.());
    return { top, cx: W / 2, cy: Math.round(top + SCREEN.view.h / 2 - 50) };
  }

  /** Reveal gift i of a batch: shake + burst (first only), reel, prize. */
  private reveal(all: GiftOutcome[], i: number) {
    this.clearFx();
    this.ui.busy = true;
    const { cx, cy, top } = this.backdrop();
    const pack = all.length > 1;
    this.add(createText(this.scene, cx, top + 24, pack ? `Gift ${i + 1} of ${all.length}` : 'Opening a gift...  (tap to skip)', '#f3e2bd').setOrigin(0.5, 0.5));
    if (pack) {
      const skip = makeButton(this.scene, W - 82, top + 12, 70, 22, 'Skip', () => this.summary(all), { style: 'secondary', textSize: 8 });
      skip.objects.forEach((o) => this.add(o, 75));
    }
    const reel = () => this.reel(all, i, cx, cy);
    if (i > 0) return reel();
    // The box rattles harder and harder, then bursts in a flash.
    const box = this.add(this.scene.add.image(cx, cy, HOUSE_ATLAS.key, GIFT_ICON).setScale(4));
    playSfx('giftShake');
    this.scene.tweens.add({ targets: box, angle: { from: -6, to: 6 }, duration: 60, yoyo: true, repeat: 4 });
    this.scene.time.delayedCall(520, () => {
      if (!box.active) return;
      playSfx('giftShake', { rate: 1.2 });
      this.scene.tweens.add({ targets: box, angle: { from: -12, to: 12 }, scale: 4.6, duration: 45, yoyo: true, repeat: 5 });
    });
    this.scene.time.delayedCall(1100, () => {
      if (!box.active) return;
      box.destroy();
      const flash = this.add(this.scene.add.circle(cx, cy, 30, 0xfcf4dc, 0.9));
      this.scene.tweens.add({ targets: flash, scale: 5, alpha: 0, duration: 380, ease: 'Cubic.easeOut' });
      this.burst(cx, cy, 0xfcf4dc, 16, 90);
      reel();
    });
    this.skipReel = () => {
      // A tap during the rattle opens it right away.
      if (!box.active) return;
      box.destroy();
      reel();
    };
  }

  /** Fake tiles for the reel, weighted like the real odds, with a near miss right after the prize. */
  private reelItems(prize: GearDef): GearDef[] {
    const odds = giftOdds(giftLevel(this.state()));
    const pick = (): GearDef => {
      let x = Math.random() * 100;
      const r = RARITIES.find((q) => (x -= odds[q.id]) < 0)?.id ?? 'common';
      const pool = GEAR.filter((g) => g.rarity === r);
      return pool[Math.floor(Math.random() * pool.length)];
    };
    const items = Array.from({ length: PRIZE_AT + 4 }, pick);
    items[PRIZE_AT] = prize;
    if (prize.rarity !== 'legendary') {
      const tease = GEAR.filter((g) => g.rarity === 'legendary');
      items[PRIZE_AT + 1] = tease[Math.floor(Math.random() * tease.length)];
    }
    return items;
  }

  private reel(all: GiftOutcome[], i: number, cx: number, cy: number) {
    const out = all[i];
    const items = this.reelItems(out.item);
    // Window and marker.
    const win = this.add(this.scene.add.rectangle(cx, cy, 316, 70, 0x2b1d22, 1).setStrokeStyle(2, 0x714736));
    const marker = this.add(this.scene.add.graphics(), 73);
    marker.fillStyle(0xefc65a, 1).fillTriangle(cx - 7, cy - 42, cx + 7, cy - 42, cx, cy - 32).fillTriangle(cx - 7, cy + 42, cx + 7, cy + 42, cx, cy + 32);
    marker.lineStyle(1, 0xefc65a, 0.6).lineBetween(cx, cy - 32, cx, cy + 32);
    const tiles = items.map((g) => {
      const r = RARITY_BY_ID[g.rarity];
      const bg = this.add(this.scene.add.rectangle(0, cy, 48, 52, r.frame, 0.25).setStrokeStyle(2, r.frame), 71);
      const ic = this.add(this.scene.add.image(0, cy, HOUSE_ATLAS.key, g.icon).setScale(4 / 3), 72);
      return { bg, ic };
    });
    const dist = PRIZE_AT * STEP;
    const layout = (off: number) => {
      tiles.forEach((t, k) => {
        const x = cx + k * STEP - off;
        const a = Math.max(0, 1 - Math.abs(x - cx) / 160);
        t.bg.setPosition(x, cy).setAlpha(a);
        t.ic.setPosition(x, cy).setAlpha(a);
      });
    };
    layout(-STEP * 2);
    let lastTick = -99;
    const counter = this.scene.tweens.addCounter({
      from: -STEP * 2,
      to: dist,
      duration: all.length > 1 ? 2100 : 3000,
      ease: 'Quart.easeOut',
      onUpdate: (tw) => {
        const off = tw.getValue() ?? 0;
        layout(off);
        const k = Math.round(off / STEP);
        if (k !== lastTick) {
          lastTick = k;
          playSfx('giftTick', { rate: 1 + Math.max(0, k) / PRIZE_AT * 0.4 });
        }
      },
      onComplete: () => land(),
    });
    let landed = false;
    const land = () => {
      if (landed) return;
      landed = true;
      counter.stop();
      layout(dist);
      tiles.forEach((t, k) => {
        if (k === PRIZE_AT) return;
        this.scene.tweens.add({ targets: [t.bg, t.ic], alpha: 0, duration: 200 });
      });
      this.scene.tweens.add({ targets: [win, marker], alpha: 0, duration: 250 });
      this.scene.time.delayedCall(180, () => this.prize(all, i, cx, cy, tiles[PRIZE_AT]));
    };
    this.skipReel = land;
  }

  /** The prize: beams, glow, sparks, its card and what happens next. */
  private prize(all: GiftOutcome[], i: number, cx: number, cy: number, tile: { bg: Phaser.GameObjects.Rectangle; ic: Phaser.GameObjects.Image }) {
    this.skipReel = null;
    const out = all[i];
    const r = RARITY_BY_ID[out.item.rarity];
    const rank = RARITIES.findIndex((x) => x.id === out.item.rarity);
    // Light beams in the rarity color, turning slowly (more and brighter for higher rarities).
    const beams = this.add(this.scene.add.graphics({ x: cx, y: cy }), 70.5);
    const n = 8 + rank * 2;
    beams.fillStyle(r.tint, 0.18 + rank * 0.06);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const b = a + Math.PI / n / 1.6;
      beams.fillTriangle(0, 0, Math.cos(a) * 240, Math.sin(a) * 240, Math.cos(b) * 240, Math.sin(b) * 240);
    }
    beams.setScale(0.2).setAlpha(0);
    this.scene.tweens.add({ targets: beams, scale: 1, alpha: 1, duration: 450, ease: 'Back.easeOut' });
    this.scene.tweens.add({ targets: beams, angle: 360, duration: 9000, repeat: -1 });
    const glow = this.add(this.scene.add.circle(cx, cy, 40, r.tint, 0.45), 70.6);
    this.scene.tweens.add({ targets: glow, scale: { from: 0.6, to: 1.3 }, alpha: { from: 0.7, to: 0.3 }, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    tile.bg.setDepth(72);
    this.scene.tweens.add({ targets: tile.bg, scale: 1.6, duration: 350, ease: 'Back.easeOut' });
    this.scene.tweens.add({ targets: tile.ic, scale: 3, duration: 350, ease: 'Back.easeOut' });
    tile.ic.setDepth(73);
    this.burst(cx, cy, r.tint, 12 + rank * 6, 70 + rank * 15);
    playSfx('giftReveal', { rate: RANK_PITCH[out.item.rarity] });
    if (out.item.rarity === 'legendary') {
      playSfx('giftLegendary');
      this.scene.cameras.main.shake(350, 0.006);
      this.scene.cameras.main.flash(250, 255, 236, 170);
    } else if (out.item.rarity === 'epic') this.scene.cameras.main.shake(200, 0.003);

    // Card.
    const ty = cy + 70;
    const T = (y: number, t: string, c: string) => this.add(createText(this.scene, cx, y, t, c).setOrigin(0.5, 0.5), 74);
    T(ty, `${r.name.toUpperCase()}${out.pity ? '  (guaranteed)' : ''}`, GLOW_TEXT[out.item.rarity]);
    T(ty + 17, out.item.name, '#ffffff');
    T(ty + 32, `${SLOT_BY_ID[out.item.slot].name}  ·  ${itemBonusText(out.item, out.level)}`, '#f3e2bd');
    if (out.kind === 'new') T(ty + 52, 'NEW!  Put it on a worker in the Wardrobe', '#a3c55a');
    else {
      const dup = T(ty + 52, `Duplicate: +${out.scraps} scraps`, '#efc65a');
      T(ty + 66, 'Scraps level items up in the Wardrobe', '#ae8a71');
      this.add(this.scene.add.image(cx - dup.width / 2 - 12, ty + 52, HOUSE_ATLAS.key, SCRAPS_ICON).setScale(2 / 3), 74);
    }

    // Next steps (after a short beat so a tap meant for the reel doesn't press them).
    const by = ty + 84;
    const btn = (x: number, w: number, label: string, fn: () => void, style: 'primary' | 'secondary') => {
      const b = makeButton(this.scene, x, by, w, 24, label, fn, { style, textSize: 8 });
      b.setEnabled(false);
      b.objects.forEach((o) => this.add(o, 75));
      this.scene.time.delayedCall(350, () => b.bg.active && b.setEnabled(true));
    };
    if (all.length > 1) {
      if (i + 1 < all.length) btn(cx - 60, 120, `Next  (${i + 2}/${all.length})`, () => this.reveal(all, i + 1), 'primary');
      else btn(cx - 60, 120, 'See all', () => this.summary(all), 'primary');
      return;
    }
    btn(cx - 160, 100, 'Wardrobe', () => this.end(true), 'secondary');
    const s = this.state();
    const again = s.meta.gifts.free > 0 || s.meta.diamonds >= giftPrice(1);
    btn(cx - 50, 100, again ? (s.meta.gifts.free > 0 ? 'Open free' : `Again  ${giftPrice(1)}`) : 'Gifts', () => {
      if (!again) return this.end(false);
      const next = buyGifts(this.state(), 1, this.state().meta.gifts.free > 0);
      if (!next) return this.end(false);
      this.save();
      this.reveal(next, 0);
    }, 'primary');
    btn(cx + 60, 100, 'OK', () => this.end(false), 'secondary');
  }

  /** Every gift of a pack at a glance. */
  private summary(all: GiftOutcome[]) {
    this.clearFx();
    this.ui.busy = true;
    const { cx, cy, top } = this.backdrop();
    this.add(createText(this.scene, cx, top + 40, `${all.length} gifts opened`, '#f3e2bd').setOrigin(0.5, 0.5));
    const best = all.reduce((b, o) => Math.max(b, RARITIES.findIndex((x) => x.id === o.item.rarity)), 0);
    if (best >= 2) this.burst(cx, cy - 20, RARITIES[best].tint, 20, 120);
    all.forEach((o, k) => {
      const r = RARITY_BY_ID[o.item.rarity];
      const x = cx + (k - (all.length - 1) / 2) * 66;
      const y = cy - 20;
      this.add(this.scene.add.rectangle(x, y, 58, 64, r.frame, 0.25).setStrokeStyle(2, r.frame), 71);
      const ic = this.add(this.scene.add.image(x, y - 6, HOUSE_ATLAS.key, o.item.icon).setScale(0), 72);
      this.scene.tweens.add({ targets: ic, scale: 4 / 3, duration: 300, delay: k * 120, ease: 'Back.easeOut' });
      this.add(createText(this.scene, x, y + 20, o.kind === 'new' ? 'NEW' : `+${o.scraps}`, o.kind === 'new' ? '#a3c55a' : '#efc65a').setOrigin(0.5, 0.5), 73);
      this.add(createText(this.scene, x, y + 46, r.name, GLOW_TEXT[o.item.rarity]).setOrigin(0.5, 0.5).setScale(0.75), 73);
    });
    playSfx('giftReveal', { rate: RANK_PITCH[RARITIES[best].id] });
    const scraps = all.reduce((t, o) => t + o.scraps, 0);
    const fresh = all.filter((o) => o.kind === 'new').length;
    this.add(createText(this.scene, cx, cy + 50, `${fresh} new item${fresh === 1 ? '' : 's'}${scraps ? `  ·  +${scraps} scraps from duplicates` : ''}`, '#f3e2bd').setOrigin(0.5, 0.5));
    if (scraps) this.add(createText(this.scene, cx, cy + 66, 'Scraps level items up in the Wardrobe', '#ae8a71').setOrigin(0.5, 0.5));
    const mk = (x: number, label: string, fn: () => void, style: 'primary' | 'secondary') => makeButton(this.scene, x, cy + 86, 110, 24, label, fn, { style, textSize: 8 }).objects.forEach((o) => this.add(o, 75));
    mk(cx - 118, 'Wardrobe', () => this.end(true), 'primary');
    mk(cx + 8, 'OK', () => this.end(false), 'secondary');
  }

  /** Sparks flying out from a point. */
  private burst(x: number, y: number, color: number, n: number, dist: number) {
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + Math.random() * 0.3;
      const d = dist * (0.7 + Math.random() * 0.5);
      const sp = this.add(this.scene.add.rectangle(x, y, 3, 3, color).setAngle(45), 74);
      this.scene.tweens.add({ targets: sp, x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, alpha: 0, duration: 700, ease: 'Cubic.easeOut' });
    }
  }
}
