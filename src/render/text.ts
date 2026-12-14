import Phaser from 'phaser';
import { assetUrl } from '../config/assets';
import { USE_PLACEHOLDERS } from '../config/art';
import { RES } from '../config/screens';
import { TEXT_STYLE } from './visuals';

/**
 * "Timber" pixel font (tools/aseprite/font_glyphs.lua -> public/assets/ui/font.png + .fnt):
 * 11px caps with 2px rounded strokes in an 18px cell, drawn at render density and shown at size 12
 * (12/18 = 1/RES, so one font px = one canvas px). White glyphs so a tint gives the exact color,
 * plus a 1px ink shadow under light text so it reads on sky, wood and dark interiors alike.
 */
export const PIXEL_FONT = { key: 'timber', png: assetUrl('assets/ui/font.png'), fnt: assetUrl('assets/ui/font.fnt'), size: 12 };
const SHADOW = 0x21101b;

/** BitmapText with the two Text methods the UI uses, so call sites work with either. */
export class PixelText extends Phaser.GameObjects.BitmapText {
  setColor(color: string): this {
    const c = Phaser.Display.Color.HexStringToColor(color);
    this.setTint(c.color);
    // Dark text sits on light backgrounds (paper, sky): a dark shadow would only smudge it.
    const light = (0.299 * c.red + 0.587 * c.green + 0.114 * c.blue) / 255 > 0.45;
    if (light) this.setDropShadow(0, 1, SHADOW, 1);
    else this.setDropShadow(0, 0, SHADOW, 0);
    return this;
  }

  setWordWrapWidth(width: number): this {
    this.setMaxWidth(width);
    return this;
  }
}

export type UIText = Phaser.GameObjects.Text | PixelText;

/**
 * All UI text goes through here. Uses the pixel font when it's loaded (one native size: `size`
 * only matters for the placeholder system font), otherwise Phaser's canvas Text.
 */
export function createText(scene: Phaser.Scene, x: number, y: number, text: string, color?: string, size?: number): UIText {
  if (!USE_PLACEHOLDERS && scene.cache.bitmapFont.exists(PIXEL_FONT.key)) {
    const t = new PixelText(scene, Math.round(x), Math.round(y), PIXEL_FONT.key, text, PIXEL_FONT.size);
    scene.add.existing(t);
    return t.setColor(color ?? TEXT_STYLE.color);
  }
  return scene.add.text(x, y, text, { ...TEXT_STYLE, resolution: RES, ...(color ? { color } : {}), ...(size ? { fontSize: `${size}px` } : {}) });
}
