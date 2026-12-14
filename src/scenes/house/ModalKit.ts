import Phaser from 'phaser';
import { SCREEN } from '../../config/screens';
import { createText, UIText } from '../../render/text';
import { Button, makeButton } from '../../render/ui/Button';
import { HOUSE_ATLAS, icon, nine, PAPER_TEXT, useArt, useHouseArt } from '../../render/ui/skin';
import { COLORS } from '../../render/visuals';

const W = SCREEN.width;
export type TextColor = 'title' | 'body' | 'highlight' | string;
/** Diff colors on paper (palette green / red). */
export const UP_COLOR = '#3e6e34';
export const DOWN_COLOR = '#b3261e';
/** Registry key: the next House visit opens this popup ('gifts' | 'wardrobe'), e.g. from the Shop. */
export const HOUSE_OPEN = 'house:open';

/**
 * Popups drawn in a screen scene's world coordinates over the visible area (House: worker card, bed
 * offers, Wardrobe, Gifts). One popup at a time: open() takes a render function that rebuilds the
 * whole popup; the host calls tick(key) every frame and it re-renders when what it shows changed.
 */
export class ModalKit {
  readonly art: boolean;
  readonly kit: boolean;
  private objs: Phaser.GameObjects.GameObject[] = [];
  private render: (() => void) | null = null;
  private key = '';
  /** Something full-screen (the gift reveal) owns the screen: no popups, no taps underneath. */
  busy = false;

  constructor(readonly scene: Phaser.Scene) {
    this.art = useArt(scene);
    this.kit = useHouseArt(scene);
  }

  get isOpen() {
    return this.objs.length > 0 || this.busy;
  }

  /** Top of the visible area in world coordinates. */
  get top() {
    return this.scene.cameras.main.midPoint.y - SCREEN.view.h / 2;
  }

  open(render: () => void) {
    this.close();
    this.render = () => {
      this.clear();
      render();
    };
    this.key = '';
    this.render();
  }

  /** Re-render when the key changes (not while a finger is down: a button may be mid-press). */
  tick(key: string) {
    if (!this.render || key === this.key || this.scene.input.activePointer.isDown) return;
    const first = this.key === '';
    this.key = key;
    if (!first) this.render();
  }

  clear() {
    this.objs.forEach((o) => o.destroy());
    this.objs = [];
  }

  close() {
    this.clear();
    this.render = null;
  }

  m<T extends Phaser.GameObjects.GameObject>(o: T, depth = 60): T {
    (o as unknown as Phaser.GameObjects.Components.Depth).setDepth?.(depth);
    this.objs.push(o);
    return o;
  }

  /** Dim the screen and draw a centered paper panel w x h (h capped to the view). */
  panel(w: number, h: number) {
    const top = this.top;
    h = Math.min(h, SCREEN.view.h - 8);
    this.m(this.scene.add.rectangle(0, top, W, SCREEN.view.h, 0x000000, 0.55).setOrigin(0, 0).setInteractive());
    const x = Math.round((W - w) / 2);
    const y = Math.round(top + (SCREEN.view.h - h) / 2);
    this.m(this.art ? nine(this.scene, x, y, w, h, 'ui_panel_popup') : this.scene.add.rectangle(x, y, w, h, COLORS.uiChip).setOrigin(0, 0));
    return { x, y, w, h, cx: x + w / 2 };
  }

  frame(x: number, y: number, w: number, h: number, stroke = 0xae8a71, fill = 0x000000, alpha = 0.06, lineW = 1) {
    return this.m(this.scene.add.rectangle(x, y, w, h, fill, alpha).setOrigin(0, 0).setStrokeStyle(lineW, stroke));
  }

  text(x: number, y: number, text: string, color: TextColor, size?: number, ox = 0.5): UIText {
    const c = color === 'title' || color === 'body' || color === 'highlight' ? (this.art ? PAPER_TEXT[color] : '#ffffff') : color;
    return this.m(createText(this.scene, x, y, text, c, size).setOrigin(ox, 0.5));
  }

  /** House kit frame (gear / gift icons are 24px art: scale 1 = 24 layout px... shown at 2/3 by default). */
  image(x: number, y: number, frame: string, scale = 2 / 3) {
    if (!this.kit) return this.m(this.scene.add.rectangle(x, y, 16 * scale * 1.5, 16 * scale * 1.5, 0xae8a71));
    return this.m(this.scene.add.image(x, y, HOUSE_ATLAS.key, frame).setScale(scale));
  }

  icon(x: number, y: number, frame: string) {
    return this.art ? this.m(icon(this.scene, x, y, frame)) : null;
  }

  button(x: number, y: number, w: number, text: string, fn: () => void, style: 'primary' | 'secondary' | 'active', ic?: string, enabled = true, h = 22): Button {
    const b = makeButton(this.scene, x, y, w, h, text, fn, { style, icon: this.art ? ic : undefined, iconPos: 'left', textSize: 8 });
    b.setEnabled(enabled);
    b.objects.forEach((o) => this.m(o));
    return b;
  }

  /** Red attention dot with a "!" (pulsing). */
  dot(x: number, y: number, depth = 61) {
    const c = this.scene.add.container(x, y, [
      this.scene.add.circle(0, 0, 5, 0xd9452b).setStrokeStyle(1, 0x21101b),
      createText(this.scene, 0, 0, '!', '#ffffff').setOrigin(0.5, 0.5).setScale(0.75),
    ]);
    this.m(c, depth);
    this.scene.tweens.add({ targets: c, scale: { from: 1, to: 1.2 }, duration: 450, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    return c;
  }

  /** Invisible tap zone (top-left). */
  zone(x: number, y: number, w: number, h: number, fn: () => void) {
    const z = this.scene.add.zone(x, y, w, h).setOrigin(0, 0).setInteractive({ useHandCursor: true });
    z.on('pointerup', fn);
    return this.m(z, 62);
  }
}
