import Phaser from 'phaser';
import { playSfx } from '../../platform/sound';
import { createText, UIText } from '../text';
import { COLORS } from '../visuals';
import { BUTTON_DISABLED, BUTTON_FRAMES, ButtonStyle, icon as makeIcon, nine, PLACEHOLDER_BUTTON_COLORS, PRESS_OFFSET, useArt } from './skin';

export interface Button {
  bg: Phaser.GameObjects.NineSlice | Phaser.GameObjects.Rectangle;
  label: UIText;
  icon: Phaser.GameObjects.Image | null;
  /** Everything to add to a container. */
  objects: Phaser.GameObjects.GameObject[];
  setEnabled(value: boolean): Button;
  setStyle(style: ButtonStyle): Button;
  setVisible(value: boolean): Button;
  destroy(): void;
}

export interface ButtonOptions {
  style?: ButtonStyle;
  /** UI kit icon frame (art mode only): centered when there is no text, else above it ('top') or before it ('left'). */
  icon?: string;
  iconPos?: 'top' | 'left';
  textSize?: number;
  /** Fire on release, and only if the pointer didn't drag: for buttons inside scrolling lists. */
  tapOnRelease?: boolean;
}

/**
 * The one button used everywhere: a NineSlice from the UI kit (normal / pressed / disabled frames)
 * or, with placeholders, a flat rectangle. Coordinates are top-left. Fires on press.
 */
export function makeButton(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  h: number,
  text: string,
  onPress: () => void,
  opts: ButtonOptions = {},
): Button {
  const art = useArt(scene);
  // UI sound: "back" for closing / cancelling, a click otherwise.
  const back = /^(close|back|cancel|done|x)$/i.test(text.trim()) || opts.icon === 'icon_close';
  const fire = () => {
    playSfx(back ? 'back' : 'click');
    onPress();
  };
  let enabled = true;
  let style: ButtonStyle = opts.style ?? 'primary';
  let pressed = false;

  const bg = art
    ? nine(scene, x, y, w, h, BUTTON_FRAMES[style].up)
    : scene.add.rectangle(x, y, w, h, PLACEHOLDER_BUTTON_COLORS[style]).setOrigin(0, 0).setStrokeStyle(1, 0x000000, 0.35);
  bg.setInteractive({ useHandCursor: true });

  const withIcon = art && opts.icon;
  const pos = !text ? 'center' : (opts.iconPos ?? 'top');
  const midY = y + h / 2 - (art ? 1 : 0); // the raised face sits 1px above center (2px lip below)
  const iconImg = withIcon
    ? makeIcon(scene, pos === 'left' ? x + 12 : x + w / 2, pos === 'top' ? midY - 6 : midY, opts.icon!)
    : null;
  const labelX = withIcon && pos === 'left' ? x + w / 2 + 8 : x + w / 2;
  const labelY = withIcon && pos === 'top' ? midY + 11 : midY;
  const label = createText(scene, Math.round(labelX), Math.round(labelY), text, undefined, opts.textSize).setOrigin(0.5, 0.5);
  const baseY = { label: label.y, icon: iconImg?.y ?? 0 };

  const paint = () => {
    if (bg instanceof Phaser.GameObjects.NineSlice) {
      bg.setFrame(!enabled ? BUTTON_DISABLED : pressed ? BUTTON_FRAMES[style].down : BUTTON_FRAMES[style].up, false);
      const dy = pressed && enabled ? PRESS_OFFSET : 0;
      label.y = baseY.label + dy;
      if (iconImg) iconImg.y = baseY.icon + dy;
    } else {
      bg.setFillStyle(enabled ? PLACEHOLDER_BUTTON_COLORS[style] : COLORS.uiButtonDisabled);
    }
    label.setAlpha(enabled ? 1 : 0.5);
    // Art mode: the gray disabled frame says it all; a half-transparent icon would blend off-palette.
    if (!art) iconImg?.setAlpha(enabled ? 1 : 0.5);
  };
  const release = () => {
    if (!pressed || !bg.active) return;
    pressed = false;
    paint();
  };

  if (!art) {
    bg.on('pointerover', () => enabled && style === 'primary' && (bg as Phaser.GameObjects.Rectangle).setFillStyle(COLORS.uiButtonHover));
    bg.on('pointerout', () => enabled && paint());
  }
  let downHere = false;
  // Fires on press: a swipe must not start here (HudScene), or one touch would do both.
  if (!opts.tapOnRelease) bg.setData('pressButton', true);
  bg.on('pointerdown', () => {
    if (!enabled) return;
    downHere = true;
    if (art) {
      pressed = true;
      paint();
      scene.time.delayedCall(120, release);
    }
    if (!opts.tapOnRelease) fire();
  });
  bg.on('pointerup', (p: Phaser.Input.Pointer) => {
    if (opts.tapOnRelease && downHere && enabled && p.getDistance() <= 8) fire();
    downHere = false;
    release();
  });
  bg.on('pointerout', () => {
    downHere = false;
    release();
  });

  const objects: Phaser.GameObjects.GameObject[] = [bg, ...(iconImg ? [iconImg] : []), label];
  const button: Button = {
    bg,
    label,
    icon: iconImg,
    objects,
    setEnabled(value: boolean) {
      if (value === enabled) return button;
      enabled = value;
      paint();
      return button;
    },
    setStyle(value: ButtonStyle) {
      if (value === style) return button;
      style = value;
      paint();
      return button;
    },
    setVisible(value: boolean) {
      for (const o of objects) (o as unknown as Phaser.GameObjects.Components.Visible).setVisible(value);
      return button;
    },
    destroy() {
      for (const o of objects) o.destroy();
    },
  };
  return button;
}
