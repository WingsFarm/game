import Phaser from 'phaser';
import { playSfx } from '../../platform/sound';
import { createText, UIText } from '../text';

/** Pill size (layout px) and the tap area around it (taller: at least 44 px on a phone). */
export const AUTO_TOGGLE = { w: 84, h: 26, hitH: 44, hitPad: 4 };

const ON_FILL = 0x4caf50;
const ON_EDGE = 0x1f5a23;
const OFF_FILL = 0x4a4550;
const OFF_EDGE = 0x21101b;
const KNOB = 0xf6f0e2;
const SLIDE_MS = 140;

export interface AutoToggle {
  /** A container: add it to a scene, a sheet row or another container. */
  root: Phaser.GameObjects.Container;
  /** Show a state set elsewhere (no sound; animates if it changed). */
  set(on: boolean): AutoToggle;
  get on(): boolean;
  setVisible(v: boolean): AutoToggle;
}

/**
 * The one switch for every "auto" setting (auto-sell, and any later ones): a pill that is green with
 * "AUTO ON" and a pulsing light, or dark grey with "AUTO OFF". The knob slides across when it flips.
 * Tapping fires `onToggle(next)` on release, only if the finger didn't drag (it sits in scrolling
 * lists), and plays the UI sound. `x, y` = top-left of the pill.
 */
export function makeAutoToggle(scene: Phaser.Scene, x: number, y: number, onToggle: (next: boolean) => void, initial = false): AutoToggle {
  const { w, h } = AUTO_TOGGLE;
  const r = h / 2;
  const pill = scene.add.graphics();
  const knob = scene.add.circle(0, r, r - 4, KNOB).setStrokeStyle(1, OFF_EDGE);
  // ON light: a small dot in the knob that pulses.
  const light = scene.add.circle(0, r, 3, ON_FILL);
  const pulse = scene.tweens.add({ targets: light, alpha: { from: 1, to: 0.35 }, scale: { from: 1, to: 0.7 }, duration: 520, yoyo: true, repeat: -1, ease: 'Sine.easeInOut', paused: true });
  const label: UIText = createText(scene, 0, r, '', '#ffffff', 8).setOrigin(0.5, 0.5);
  // Tap area: the pill plus a margin, at least AUTO_TOGGLE.hitH tall.
  const hit = scene.add.zone(w / 2, r, w + AUTO_TOGGLE.hitPad * 2, Math.max(h, AUTO_TOGGLE.hitH)).setInteractive({ useHandCursor: true });
  const root = scene.add.container(x, y, [pill, label, knob, light, hit]);

  let on = initial;
  const knobX = (v: boolean) => (v ? w - r : r);
  const paint = () => {
    pill.clear();
    pill.fillStyle(on ? ON_EDGE : OFF_EDGE, 1).fillRoundedRect(0, 0, w, h, r);
    pill.fillStyle(on ? ON_FILL : OFF_FILL, 1).fillRoundedRect(2, 2, w - 4, h - 4, r - 2);
    // Top shine.
    pill.fillStyle(0xffffff, on ? 0.18 : 0.08).fillRoundedRect(6, 4, w - 12, 5, 2);
    label.setText(on ? 'AUTO ON' : 'AUTO OFF').setColor(on ? '#ffffff' : '#b9b2c0');
    label.setX(on ? (w - 2 * r) / 2 + 2 : r * 2 + (w - 2 * r) / 2 - 2);
    light.setVisible(on);
    if (on) pulse.resume();
    else pulse.pause();
  };
  const place = (animate: boolean) => {
    const tx = knobX(on);
    scene.tweens.killTweensOf(knob);
    if (!animate) {
      knob.setX(tx);
      light.setX(tx);
      return;
    }
    scene.tweens.add({ targets: [knob, light], x: tx, duration: SLIDE_MS, ease: 'Back.easeOut' });
    // A little squash on the knob.
    scene.tweens.add({ targets: knob, scaleX: { from: 1.25, to: 1 }, duration: SLIDE_MS + 40, ease: 'Quad.easeOut' });
  };
  paint();
  place(false);

  let downHere = false;
  hit.on('pointerdown', () => (downHere = true));
  hit.on('pointerout', () => (downHere = false));
  hit.on('pointerup', (p: Phaser.Input.Pointer) => {
    const tap = downHere && p.getDistance() <= 8;
    downHere = false;
    if (!tap) return;
    const next = !on;
    playSfx(next ? 'click' : 'back');
    onToggle(next);
  });

  const toggle: AutoToggle = {
    root,
    set(v: boolean) {
      if (v === on) return toggle;
      on = v;
      paint();
      place(true);
      return toggle;
    },
    get on() {
      return on;
    },
    setVisible(v: boolean) {
      root.setVisible(v);
      return toggle;
    },
  };
  return toggle;
}
