import { formatNum } from '../core/format';
import { anchor } from '../render/anchors';
import Phaser from 'phaser';
import { SCREEN } from '../config/screens';
import { collectionBadge, collectionOpen } from '../core/collection';
import { WorkerState } from '../core/types';
import { bookIcon } from '../render/collectionArt';
import { createText } from '../render/text';
import { makeButton } from '../render/ui/Button';
import { icon, nine, PAPER_TEXT, useArt } from '../render/ui/skin';
import { WorkerSpot } from '../render/views/WorkerView';
import { COLORS } from '../render/visuals';
import { ScreenScene } from './ScreenScene';

export const W = SCREEN.width;
export const X = 10;
export const CW = W - 2 * X;
export const CARD_H = 40;
export const GAP = 4;
export const SECTION_H = 20;
export const HEADER_H = 58;
export const BTN_W = 70;

export interface CardButton {
  text: string;
  gem?: boolean;
  enabled: boolean;
  onPress: () => void;
  style?: 'primary' | 'secondary';
}

export const fmt = (n: number) => formatNum(n);

/**
 * A scrolling list of cards under a header with tabs (Shop, Tasks). Subclasses build the list in
 * rebuild(); refresh() rebuilds only when listKey() changes and never under a finger. Every diamond
 * spend goes through confirm().
 */
export abstract class CardListScene<Tab extends string> extends ScreenScene {
  protected tab!: Tab;
  protected art = false;
  private content: Phaser.GameObjects.GameObject[] = [];
  private modal: Phaser.GameObjects.GameObject[] = [];
  protected key = '';
  /** Scroll to the top on the next rebuild (screen opened or tab switched). */
  private toTop = true;
  /** Scroll position held while the confirm dialog is open. */
  private modalScroll: number | null = null;
  private claimTagged = false;

  protected abstract defaultTab(): Tab;
  /** Changes whenever anything the list shows changes. */
  protected abstract listKey(): string;
  /** Lay out the list from y (below the header); returns the bottom y. */
  protected abstract rebuild(y: number): number;
  protected abstract headerTitle(): string;
  /** The currency this screen spends (header and confirm dialog). */
  protected headerIcon(x: number, y: number): Phaser.GameObjects.Image | null {
    return this.art ? icon(this, x, y, 'icon_diamond') : null;
  }
  protected abstract tabs(): { id: Tab; label: string; icon: string; badge?: number }[];

  protected build() {
    this.art = useArt(this);
    this.tab = this.defaultTab();
    this.content = [];
    this.modal = [];
    this.key = '';
    this.toTop = true;
    this.modalScroll = null;
    this.cameras.main.setBackgroundColor(0x4b2a1e);
    this.worldH = SCREEN.view.h + 1;
  }

  protected workerSpot(_w: WorkerState): WorkerSpot | null {
    return null;
  }

  protected refresh() {
    if (this.modalScroll !== null) this.cameras.main.scrollY = this.modalScroll;
    const key = `${this.tab}|${collectionBadge(this.ctx.state)}|${this.listKey()}`;
    // Never rebuild under a finger: a tap must land on the button it started on.
    if (key === this.key || this.input.activePointer.isDown) return;
    this.key = key;
    this.claimTagged = false;
    this.content.forEach((o) => o.destroy());
    this.content = [];
    const y = this.rebuild(this.header());
    this.worldH = Math.max(SCREEN.view.h, y + 12);
    this.cameras.main.setBounds(0, 0, W, this.worldH);
    // The zoomed layout camera's top is not scrollY 0: overshoot and let the bounds clamp it.
    if (this.toTop) this.cameras.main.scrollY = -1e6;
    this.toTop = false;
  }

  protected add2<T extends Phaser.GameObjects.GameObject>(o: T): T {
    this.content.push(o);
    return o;
  }

  private header(): number {
    this.add2(this.art ? nine(this, X, 6, CW, 46, 'ui_panel_popup') : this.add.rectangle(X, 6, CW, 46, COLORS.uiChip).setOrigin(0, 0));
    const head = this.headerIcon(X + 18, 20);
    if (head) this.add2(head);
    this.add2(createText(this, X + 32, 20, this.headerTitle(), this.art ? PAPER_TEXT.title : '#ffffff').setOrigin(0, 0.5));
    // The Collection Book.
    if (collectionOpen(this.ctx.state)) {
      const b = makeButton(this, X + CW - 68, 10, 60, 19, '   Book', () => this.goTo('collection'), { style: 'secondary', textSize: 8 });
      b.objects.forEach((o) => this.add2(o));
      this.add2(bookIcon(this, X + CW - 57, 19).setScale(0.5));
      const n = collectionBadge(this.ctx.state);
      if (n) this.badge(X + CW - 8, 12, n > 9 ? 9 : n);
    }
    const tabs = this.tabs();
    const tw = Math.floor((CW - 16) / tabs.length);
    tabs.forEach((t, i) => {
      const bx = X + 8 + i * tw;
      const b = makeButton(this, bx, 30, tw - 4, 18, t.label, () => this.setTab(t.id), {
        style: this.tab === t.id ? 'active' : 'secondary', icon: t.icon, iconPos: 'left', textSize: 8,
      });
      b.objects.forEach((o) => this.add2(o));
      if (t.badge) this.badge(bx + tw - 16, 39, t.badge);
    });
    return HEADER_H;
  }

  /** Red count bubble (claimable rewards). */
  protected badge(x: number, y: number, n: number) {
    this.add2(this.add.circle(x, y, 6, 0xd9452b).setStrokeStyle(1, 0x21101b).setDepth(5));
    this.add2(createText(this, x, y, String(n), '#ffffff', 8).setOrigin(0.5, 0.5).setDepth(6));
  }

  protected setTab(t: Tab) {
    if (this.tab === t) return;
    this.tab = t;
    this.key = '';
    this.toTop = true;
  }

  protected section(y: number, label: string): number {
    this.add2(createText(this, X + 2, y + SECTION_H / 2 + 1, label.toUpperCase(), '#f3e2bd', 8).setOrigin(0, 0.5));
    return y + SECTION_H;
  }

  /**
   * A card with icon, title, subtitle and an optional right-hand button; `progress` draws a bar under
   * the button with "value/target" left of it. Returns the next y.
   */
  protected card(y: number, ic: string, title: string, sub: string, btn: CardButton | null, progress?: { value: number; target: number }, dim = false): number {
    const bg = this.add2(this.art ? nine(this, X, y, CW, CARD_H, 'ui_panel_popup') : this.add.rectangle(X, y, CW, CARD_H, COLORS.uiChip).setOrigin(0, 0));
    if (dim) (bg as unknown as Phaser.GameObjects.Components.Alpha).setAlpha(0.6);
    if (this.art) this.add2(icon(this, X + 18, y + CARD_H / 2, ic)).setAlpha(dim ? 0.6 : 1);
    const tx = this.art ? X + 34 : X + 8;
    this.add2(createText(this, tx, y + 14, title, this.art ? PAPER_TEXT.title : '#ffffff').setOrigin(0, 0.5));
    this.add2(createText(this, tx, y + 28, sub, this.art ? PAPER_TEXT.body : COLORS.muted, 8).setOrigin(0, 0.5));
    if (btn) {
      const b = makeButton(this, X + CW - BTN_W - 7, y + 9, BTN_W, 22, btn.text, btn.onPress, {
        style: btn.style ?? 'primary', icon: btn.gem ? 'icon_diamond' : undefined, iconPos: 'left', textSize: 8, tapOnRelease: true,
      });
      b.setEnabled(btn.enabled);
      // The tutorial points at the first reward that can be claimed.
      if (btn.enabled && btn.gem && !this.claimTagged) {
        this.claimTagged = true;
        anchor(`${this.scene.key}:claim`, b.bg);
      }
      b.objects.forEach((o) => this.add2(o));
    }
    if (progress) {
      const cy = y + CARD_H / 2;
      const p = Math.min(progress.target, Math.max(0, progress.value));
      const done = p >= progress.target;
      const bx = X + CW - BTN_W - 7;
      const by = cy + 13;
      this.add2(this.add.rectangle(bx, by, BTN_W, 3, 0x21101b).setOrigin(0, 0));
      this.add2(this.add.rectangle(bx, by, Math.max(1, Math.round((BTN_W * p) / progress.target)), 3, done ? 0x6fb34f : 0xe0a83a).setOrigin(0, 0));
      this.add2(createText(this, bx - 4, cy, `${fmt(Math.floor(p))}/${fmt(progress.target)}`, this.art ? PAPER_TEXT.body : COLORS.muted, 8).setOrigin(1, 0.5));
    }
    return y + CARD_H + GAP;
  }

  // --- Confirm dialog -----------------------------------------------------------------------------

  /**
   * Modal "Spend X?" step over the visible part of the list (world coords: the zoomed layout camera
   * doesn't suit scroll-factor-0 objects). Swallows taps and holds the scroll until Cancel / OK.
   */
  protected confirm(title: string, lines: string[], ok: string, onOk: () => void) {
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
    const head = this.headerIcon(cx + 20, cy + 18);
    if (head) push(head);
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
