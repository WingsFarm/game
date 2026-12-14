import Phaser from 'phaser';
import { assetUrl } from '../../config/assets';
import { USE_PLACEHOLDERS } from '../../config/art';
import { RES } from '../../config/screens';
import { COLORS } from '../visuals';

/**
 * Pixel-art UI kit (ART_UI.md): one atlas exported from art/ui/*.aseprite. Panels and buttons are
 * Phaser NineSlices; their margins come from the Aseprite slices stored in the atlas JSON, so editing
 * a slice in Aseprite + `npm run art:ui:export` is all it takes. With USE_PLACEHOLDERS (or if the
 * atlas failed to load) every helper falls back to the old flat shapes.
 *
 * The kit is drawn at render density: UI_DENSITY art px per layout px (a 24px icon is 16 layout px).
 * The helpers below take layout sizes and do the conversion, so callers never see art pixels.
 */
export const UI_ATLAS = { key: 'ui', png: assetUrl('assets/ui/ui.png'), json: assetUrl('assets/ui/ui.json') };
export const UI_DENSITY = RES;
const densityOf = (key: string) => (key === UI_ATLAS.key ? UI_DENSITY : 1);

export const useArt = (scene: Phaser.Scene) => !USE_PLACEHOLDERS && scene.textures.exists(UI_ATLAS.key);

/** Scene props (tools/aseprite/props_assets.lua), drawn at the workers' pixel size and shown at INSIDE_SCALE. */
export const PROPS_ATLAS = { key: 'props', png: assetUrl('assets/props/props.png'), json: assetUrl('assets/props/props.json') };
export const useProps = (scene: Phaser.Scene) => !USE_PLACEHOLDERS && scene.textures.exists(PROPS_ATLAS.key);

/** Main map art (tools/aseprite/map_assets.lua), drawn at MAP_SCALE. */
export const MAP_ATLAS = { key: 'map', png: assetUrl('assets/map/map.png'), json: assetUrl('assets/map/map.json') };
export const useMapArt = (scene: Phaser.Scene) => !USE_PLACEHOLDERS && scene.textures.exists(MAP_ATLAS.key);

/** Giant Tree kit (tools/aseprite/giant_assets.lua): giants at 160x280 and their damage overlays. */
export const GIANT_ATLAS = { key: 'giant', png: assetUrl('assets/giant/giant.png'), json: assetUrl('assets/giant/giant.json') };
export const useGiantArt = (scene: Phaser.Scene) => !USE_PLACEHOLDERS && scene.textures.exists(GIANT_ATLAS.key);

/** House kit (tools/aseprite/house_assets.lua): house interior at 2x, gift / gear icons, worn hats. */
export const HOUSE_ATLAS = { key: 'house', png: assetUrl('assets/house/house.png'), json: assetUrl('assets/house/house.json') };
export const useHouseArt = (scene: Phaser.Scene) => !USE_PLACEHOLDERS && scene.textures.exists(HOUSE_ATLAS.key);

type Margins = { l: number; r: number; t: number; b: number };
type AsepriteSlice = { name: string; keys: { bounds: { w: number; h: number }; center?: { x: number; y: number; w: number; h: number } }[] };

const margins: Record<string, Record<string, Margins>> = {};
function sliceOf(scene: Phaser.Scene, key: string, frame: string): Margins {
  if (!margins[key]) {
    const m: Record<string, Margins> = (margins[key] = {});
    const data = scene.textures.get(key).customData as { meta?: { slices?: AsepriteSlice[] } };
    for (const s of data.meta?.slices ?? []) {
      const { bounds: b, center: c } = s.keys[0];
      if (c) m[s.name] = { l: c.x, t: c.y, r: b.w - c.x - c.w, b: b.h - c.y - c.h };
    }
  }
  return margins[key][frame] ?? { l: 0, r: 0, t: 0, b: 0 };
}

/** A NineSlice of an atlas frame, top-left at (x, y), w x h layout px (whole art px, so pixels stay square). */
export function nine(scene: Phaser.Scene, x: number, y: number, w: number, h: number, frame: string, key = UI_ATLAS.key): Phaser.GameObjects.NineSlice {
  const m = sliceOf(scene, key, frame);
  const d = densityOf(key);
  return scene.add
    .nineslice(Math.round(x), Math.round(y), key, frame, Math.round(w * d), Math.round(h * d), m.l, m.r, m.t, m.b)
    .setOrigin(0, 0)
    .setScale(1 / d);
}

/** Resize a NineSlice made by nine() to w x h layout px. */
export function resizeNine(n: Phaser.GameObjects.NineSlice, w: number, h: number) {
  const d = 1 / n.scaleX;
  const aw = Math.round(w * d);
  const ah = Math.round(h * d);
  if (aw !== n.width || ah !== n.height) n.setSize(aw, ah);
}

/** UI kit icon (16x16 layout px) centered on (x, y). */
export function icon(scene: Phaser.Scene, x: number, y: number, name: string): Phaser.GameObjects.Image {
  return scene.add.image(Math.round(x), Math.round(y), UI_ATLAS.key, name).setScale(1 / UI_DENSITY);
}

/** Any other UI kit frame at layout size (e.g. the map bubble). */
export function kitImage(scene: Phaser.Scene, x: number, y: number, frame: string): Phaser.GameObjects.Image {
  return scene.add.image(Math.round(x), Math.round(y), UI_ATLAS.key, frame).setScale(1 / UI_DENSITY);
}

export type PanelKind = 'sheet' | 'popup' | 'top' | 'nav';
const PANEL_FRAMES: Record<PanelKind, string> = { sheet: 'ui_panel_sheet', popup: 'ui_panel_popup', top: 'ui_bar_top', nav: 'ui_bar_nav' };
export type Panel = Phaser.GameObjects.NineSlice | Phaser.GameObjects.Rectangle;

/** Panel background, top-left at (x, y). Placeholder: flat rectangle with a 1px border. */
export function panel(scene: Phaser.Scene, x: number, y: number, w: number, h: number, kind: PanelKind): Panel {
  if (useArt(scene)) return nine(scene, x, y, w, h, PANEL_FRAMES[kind]);
  const r = scene.add.rectangle(x, y, w, h, COLORS.uiPanel).setOrigin(0, 0);
  return kind === 'top' ? r : r.setStrokeStyle(1, COLORS.uiPanelBorder);
}

/** Button looks: primary = green action, secondary = wood, active = selected tab / chosen option. */
export type ButtonStyle = 'primary' | 'secondary' | 'active';
export const BUTTON_FRAMES: Record<ButtonStyle, { up: string; down: string }> = {
  primary: { up: 'ui_button_normal', down: 'ui_button_pressed' },
  secondary: { up: 'ui_button_wood', down: 'ui_button_wood_pressed' },
  active: { up: 'ui_button_active', down: 'ui_button_active' },
};
export const BUTTON_DISABLED = 'ui_button_disabled';
/** Pressed frames drop the face by 3 art px (2 layout px); the label and icon follow. */
export const PRESS_OFFSET = 2;
export const PLACEHOLDER_BUTTON_COLORS: Record<ButtonStyle, number> = {
  primary: COLORS.uiButton,
  secondary: COLORS.uiTab,
  active: COLORS.uiTabActive,
};

/** Text colors on the paper popup (the wooden panels keep the light default text). */
export const PAPER_TEXT = { title: '#21101b', body: '#714736', highlight: '#3e6e34' };
