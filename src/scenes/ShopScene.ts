import Phaser from 'phaser';
import { ACHIEVEMENTS } from '../config/achievements';
import { BALANCE } from '../config/balance';
import { GLOBAL_UPGRADES, GlobalUpgradeDef } from '../config/globalUpgrades';
import { RESOURCE_BY_ID } from '../config/resources';
import { SCREEN } from '../config/screens';
import { onGameEvent } from '../core/events';
import { adsLeft, buyWarp, claimAchievement, claimDaily, dailyStatus, dateKey, isClaimed, previewWarp, rewardAd } from '../core/meta';
import { buyGlobalUpgrade, getModifier, globalUpgradeCost, grantDiamonds } from '../core/modifiers';
import { GameState, WorkerState } from '../core/types';
import { ads } from '../platform/ads';
import { purchases } from '../platform/purchases';
import { createText } from '../render/text';
import { makeButton } from '../render/ui/Button';
import { icon, nine, PAPER_TEXT, useArt } from '../render/ui/skin';
import { WorkerSpot } from '../render/views/WorkerView';
import { COLORS } from '../render/visuals';
import { ScreenScene } from './ScreenScene';

const W = SCREEN.width;
const X = 10;
const CW = W - 2 * X;
const CARD_H = 40;
const GAP = 4;
const SECTION_H = 20;
const HEADER_H = 58;
const BTN_W = 70;

type Tab = 'shop' | 'achievements';

/** Icon per global upgrade's modifier. */
const MOD_ICON: Record<string, string> = {
  income: 'icon_coins', birdFrequency: 'icon_bird', birdValue: 'icon_bird', offlineHours: 'icon_moon_clock',
  storage: 'icon_nav_warehouse', orderSlots: 'icon_nav_city', startWorkers: 'icon_worker',
};

/** Current total effect of a global upgrade, for its card. */
function effectText(s: GameState, u: GlobalUpgradeDef): string {
  const v = getModifier(s, u.modifier);
  if (u.modifier === 'offlineHours') return `+${v}h`;
  if (u.modifier === 'orderSlots' || u.modifier === 'startWorkers') return `+${v}`;
  return `+${Math.round(v * 100)}%`;
}

const fmt = (n: number) => (n >= 10000 ? `${Math.round(n / 1000)}k` : String(Math.round(n)));

/**
 * Shop: diamonds (premium currency) and what they buy. Tabs: Shop (free diamonds, global upgrades,
 * time warp, diamond packs) and Achievements. Every diamond spend goes through a "Spend X?" confirm.
 * The list is rebuilt when anything it shows changes (balance, levels, claims, date, tab).
 */
export class ShopScene extends ScreenScene {
  private tab: Tab = 'shop';
  private art = false;
  private content: Phaser.GameObjects.GameObject[] = [];
  private modal: Phaser.GameObjects.GameObject[] = [];
  private key = '';
  private busy = false;
  /** Scroll to the top on the next rebuild (screen opened or tab switched). */
  private toTop = true;
  /** Scroll position held while the confirm dialog is open. */
  private modalScroll: number | null = null;

  constructor() {
    super('shop');
  }

  protected build() {
    this.art = useArt(this);
    this.content = [];
    this.modal = [];
    this.key = '';
    this.busy = false;
    this.toTop = true;
    this.modalScroll = null;
    this.cameras.main.setBackgroundColor(0x4b2a1e);
    this.worldH = this.shopHeight();
    const off = onGameEvent((name) => {
      if (name === 'diamonds_earned' || name === 'diamonds_spent') this.key = '';
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, off);
  }

  protected workerSpot(_w: WorkerState): WorkerSpot | null {
    return null;
  }

  private shopHeight() {
    const cards = 3 + GLOBAL_UPGRADES.length + BALANCE.diamonds.warps.length + BALANCE.diamonds.packs.length;
    return HEADER_H + 5 * SECTION_H + cards * (CARD_H + GAP) + 16;
  }

  protected refresh() {
    if (this.modalScroll !== null) this.cameras.main.scrollY = this.modalScroll;
    const s = this.ctx.state;
    const today = dateKey(new Date());
    const key = [this.tab, today, s.meta.diamonds, JSON.stringify(s.meta.global), s.meta.achievements.length, s.meta.daily.lastDate,
      adsLeft(s.meta, today), this.busy, ACHIEVEMENTS.map((a) => Math.min(a.target, Math.floor(a.progress(s)))).join(',')].join('|');
    // Never rebuild under a finger: a tap must land on the button it started on.
    if (key === this.key || this.input.activePointer.isDown) return;
    this.key = key;
    this.rebuild(s, today);
  }

  // --- Layout -------------------------------------------------------------------------------------

  private rebuild(s: GameState, today: string) {
    this.content.forEach((o) => o.destroy());
    this.content = [];
    let y = this.header(s);
    if (this.tab === 'shop') {
      y = this.section(y, 'Free diamonds');
      y = this.dailyCard(y, s, today);
      y = this.adCard(y, s, today);
      y = this.section(y, 'Global upgrades (permanent)');
      for (const u of GLOBAL_UPGRADES) y = this.upgradeCard(y, s, u);
      y = this.section(y, 'Time warp');
      for (const w of BALANCE.diamonds.warps) y = this.warpCard(y, s, w.hours, w.cost);
      y = this.section(y, 'Gift boxes');
      y = this.card(y, 'icon_gift', 'Worker gear gifts', 'Hats, shirts, boots, axes: open them in the House', {
        text: 'House', enabled: true, style: 'secondary', onPress: () => this.game.events.emit('ui:goto', 'house'),
      });
      y = this.section(y, purchases.isMock ? 'Diamond packs (test store, no payment)' : 'Diamond packs');
      for (const p of BALANCE.diamonds.packs) y = this.packCard(y, p.id, p.diamonds, p.price);
    } else {
      y = this.section(y, `Achievements ${s.meta.achievements.length}/${ACHIEVEMENTS.length}`);
      for (const a of ACHIEVEMENTS) y = this.achievementCard(y, s, a.id);
    }
    this.worldH = Math.max(SCREEN.view.h, y + 12);
    this.cameras.main.setBounds(0, 0, W, this.worldH);
    // The zoomed layout camera's top is not scrollY 0: overshoot and let the bounds clamp it.
    if (this.toTop) this.cameras.main.scrollY = -1e6;
    this.toTop = false;
  }

  private add2<T extends Phaser.GameObjects.GameObject>(o: T): T {
    this.content.push(o);
    return o;
  }

  private header(s: GameState): number {
    this.add2(this.art ? nine(this, X, 6, CW, 46, 'ui_panel_popup') : this.add.rectangle(X, 6, CW, 46, COLORS.uiChip).setOrigin(0, 0));
    if (this.art) this.add2(icon(this, X + 18, 20, 'icon_diamond'));
    this.add2(createText(this, X + 32, 20, `${s.meta.diamonds} diamonds`, this.art ? PAPER_TEXT.title : '#ffffff').setOrigin(0, 0.5));
    const tabs: [Tab, string, string][] = [['shop', 'Shop', 'icon_nav_shop'], ['achievements', 'Achievements', 'icon_trophy']];
    tabs.forEach(([id, label, ic], i) => {
      const b = makeButton(this, X + 8 + i * 110, 30, i ? 116 : 100, 18, label, () => this.setTab(id), {
        style: this.tab === id ? 'active' : 'secondary', icon: ic, iconPos: 'left', textSize: 8,
      });
      b.objects.forEach((o) => this.add2(o));
    });
    return HEADER_H;
  }

  private setTab(t: Tab) {
    if (this.tab === t) return;
    this.tab = t;
    this.key = '';
    this.toTop = true;
  }

  private section(y: number, label: string): number {
    this.add2(createText(this, X + 2, y + SECTION_H / 2 + 1, label.toUpperCase(), '#f3e2bd', 8).setOrigin(0, 0.5));
    return y + SECTION_H;
  }

  /** A card with icon, title, subtitle and an optional right-hand button. Returns the next y. */
  private card(
    y: number,
    ic: string,
    title: string,
    sub: string,
    btn: { text: string; gem?: boolean; enabled: boolean; onPress: () => void; style?: 'primary' | 'secondary' } | null,
    extra?: (cy: number) => void,
  ): number {
    this.add2(this.art ? nine(this, X, y, CW, CARD_H, 'ui_panel_popup') : this.add.rectangle(X, y, CW, CARD_H, COLORS.uiChip).setOrigin(0, 0));
    if (this.art) this.add2(icon(this, X + 18, y + CARD_H / 2, ic));
    const tx = this.art ? X + 34 : X + 8;
    this.add2(createText(this, tx, y + 14, title, this.art ? PAPER_TEXT.title : '#ffffff').setOrigin(0, 0.5));
    this.add2(createText(this, tx, y + 28, sub, this.art ? PAPER_TEXT.body : COLORS.muted, 8).setOrigin(0, 0.5));
    if (btn) {
      const b = makeButton(this, X + CW - BTN_W - 7, y + 9, BTN_W, 22, btn.text, btn.onPress, {
        style: btn.style ?? 'primary', icon: btn.gem ? 'icon_diamond' : undefined, iconPos: 'left', textSize: 8, tapOnRelease: true,
      });
      b.setEnabled(btn.enabled);
      b.objects.forEach((o) => this.add2(o));
    }
    extra?.(y + CARD_H / 2);
    return y + CARD_H + GAP;
  }

  // --- Cards --------------------------------------------------------------------------------------

  private dailyCard(y: number, s: GameState, today: string): number {
    const d = dailyStatus(s.meta, today);
    const ladder = BALANCE.diamonds.daily.map((n, i) => (i + 1 === d.day ? `[${n}]` : String(n))).join(' ');
    return this.card(y, 'icon_gift', d.ready ? `Daily reward: day ${d.day}` : 'Daily reward claimed', d.ready ? ladder : `Tomorrow: +${d.amount}  ·  ${ladder}`, {
      text: d.ready ? `+${d.amount}` : 'Tomorrow', gem: d.ready, enabled: d.ready,
      onPress: () => {
        if (claimDaily(this.ctx.state, today) > 0) this.ctx.save();
      },
    });
  }

  private adCard(y: number, s: GameState, today: string): number {
    const left = adsLeft(s.meta, today);
    const amount = BALANCE.diamonds.ad.amount;
    return this.card(y, 'icon_ad', `Watch an ad: +${amount}`, left > 0 ? `${left} left today` : 'Come back tomorrow', {
      text: this.busy ? '...' : 'Watch', enabled: left > 0 && !this.busy, style: 'secondary',
      onPress: async () => {
        this.busy = true;
        const ok = await ads.showRewarded('shop_diamonds');
        this.busy = false;
        if (ok && rewardAd(this.ctx.state, dateKey(new Date())) > 0) this.ctx.save();
      },
    });
  }

  private upgradeCard(y: number, s: GameState, u: GlobalUpgradeDef): number {
    const level = s.meta.global[u.id] ?? 0;
    const cost = globalUpgradeCost(s, u.id);
    return this.card(y, MOD_ICON[u.modifier] ?? 'icon_upgrade', `${u.name}  Lv ${level}/${u.maxLevel}`, `${u.desc}  (now ${effectText(s, u)})`,
      cost === null
        ? { text: 'MAX', enabled: false, onPress: () => {} }
        : {
          text: String(cost), gem: true, enabled: cost <= s.meta.diamonds,
          onPress: () => this.confirm(`Spend ${cost} diamonds?`, [`${u.name} -> Lv ${level + 1}`, u.desc], 'Spend', () => {
            if (buyGlobalUpgrade(this.ctx.state, u.id)) this.ctx.save();
          }),
        });
  }

  private warpCard(y: number, s: GameState, hours: number, cost: number): number {
    return this.card(y, 'icon_warp', `Time warp ${hours}h`, `Get ${hours} hour${hours > 1 ? 's' : ''} of production now`, {
      text: String(cost), gem: true, enabled: cost <= s.meta.diamonds,
      onPress: () => {
        const p = previewWarp(this.ctx.state, hours);
        const items = Object.entries(p.stock).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).slice(0, 2)
          .map(([r, n]) => `+${fmt(n)} ${RESOURCE_BY_ID[r]?.name ?? r}`);
        const lines = [`Expected: +${fmt(p.coins)} coins, ${fmt(p.sold)} sold`, items.length ? items.join(', ') : 'Storage limits apply'];
        this.confirm(`Spend ${cost} diamonds?`, lines, 'Warp', () => {
          if (buyWarp(this.ctx.state, hours)) this.ctx.save();
        });
      },
    });
  }

  private packCard(y: number, id: string, diamonds: number, price: string): number {
    return this.card(y, 'icon_diamond_pack', `${diamonds} diamonds`, purchases.isMock ? 'Test purchase: nothing is charged' : 'Diamond pack', {
      text: this.busy ? '...' : price, enabled: !this.busy, style: 'secondary',
      onPress: () => this.confirm(`Buy ${diamonds} diamonds?`, [`${price}${purchases.isMock ? ' (test store: no payment)' : ''}`], 'Buy', async () => {
        this.busy = true;
        const r = await purchases.buy(id);
        this.busy = false;
        if (r.ok) {
          grantDiamonds(this.ctx.state, diamonds, 'purchase');
          this.ctx.save();
        }
      }),
    });
  }

  private achievementCard(y: number, s: GameState, id: string): number {
    const a = ACHIEVEMENTS.find((x) => x.id === id)!;
    const claimed = isClaimed(s, id);
    const p = Math.min(a.target, a.progress(s));
    const done = p >= a.target;
    return this.card(y, 'icon_trophy', a.name, a.desc,
      claimed
        ? { text: 'Claimed', enabled: false, onPress: () => {} }
        : { text: `+${a.diamonds}`, gem: true, enabled: done, onPress: () => {
          if (claimAchievement(this.ctx.state, id)) this.ctx.save();
        } },
      (cy) => {
        if (claimed) return;
        // Progress bar under the button.
        const bx = X + CW - BTN_W - 7;
        const by = cy + 13;
        this.add2(this.add.rectangle(bx, by, BTN_W, 3, 0x21101b).setOrigin(0, 0));
        this.add2(this.add.rectangle(bx, by, Math.max(1, Math.round((BTN_W * p) / a.target)), 3, done ? 0x6fb34f : 0xe0a83a).setOrigin(0, 0));
        this.add2(createText(this, bx - 4, cy, `${fmt(p)}/${fmt(a.target)}`, this.art ? PAPER_TEXT.body : COLORS.muted, 8).setOrigin(1, 0.5));
      });
  }

  // --- Confirm dialog -----------------------------------------------------------------------------

  /**
   * Modal "Spend X?" step over the visible part of the list (world coords: the zoomed layout camera
   * doesn't suit scroll-factor-0 objects). Swallows taps and holds the scroll until Cancel / OK.
   */
  private confirm(title: string, lines: string[], ok: string, onOk: () => void) {
    this.closeModal();
    const cam = this.cameras.main;
    this.modalScroll = cam.scrollY;
    const top = cam.midPoint.y - SCREEN.view.h / 2;
    const vh = SCREEN.view.h;
    const cw = 280;
    const ch = 70 + lines.length * 13;
    const cx = (W - cw) / 2;
    const cy = top + (vh - ch) / 2;
    const push = <T extends Phaser.GameObjects.GameObject>(o: T): T => {
      (o as unknown as Phaser.GameObjects.Components.Depth).setDepth?.(60);
      this.modal.push(o);
      return o;
    };
    push(this.add.rectangle(0, top, W, vh, 0x000000, 0.55).setOrigin(0, 0).setInteractive());
    push(this.art ? nine(this, cx, cy, cw, ch, 'ui_panel_popup') : this.add.rectangle(cx, cy, cw, ch, COLORS.uiChip).setOrigin(0, 0));
    if (this.art) push(icon(this, cx + 20, cy + 18, 'icon_diamond'));
    push(createText(this, W / 2, cy + 18, title, this.art ? PAPER_TEXT.title : '#ffffff').setOrigin(0.5, 0.5));
    lines.forEach((l, i) => push(createText(this, W / 2, cy + 36 + i * 13, l, this.art ? PAPER_TEXT.body : COLORS.muted, 8).setOrigin(0.5, 0.5)));
    const by = cy + ch - 30;
    const cancel = makeButton(this, cx + 16, by, 110, 22, 'Cancel', () => this.closeModal(), { style: 'secondary' });
    const yes = makeButton(this, cx + cw - 126, by, 110, 22, ok, () => {
      this.closeModal();
      onOk();
    });
    [...cancel.objects, ...yes.objects].forEach((o) => push(o));
  }

  private closeModal() {
    this.modal.forEach((o) => o.destroy());
    this.modal = [];
    this.modalScroll = null;
  }
}
