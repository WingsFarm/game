import Phaser from 'phaser';
import { GENERALIST_TOOL, HAIR_COLORS, HAIR_STYLES, HAT_COLORS, HATS, HatId, Ramp, ROLE_TOOLS, SHIRTS, SKIN_TONES } from '../config/appearance';
import { USE_PLACEHOLDERS } from '../config/art';
import { assetUrl } from '../config/assets';
import { GEAR_BY_ID } from '../config/gear';
import { COSMETICS } from '../config/collection';
import { wearsCosmetic } from '../core/collection';
import { GameState, WorkerLook, WorkerState } from '../core/types';

/**
 * Modular characters (the owner and every worker) from the chars kit (tools/aseprite/chars_assets.lua).
 * Each kit asset is a strip of 32x32 cells, one per animation frame. A character = a stack of strips
 * (body, worn pants, plaid, hair, hat, tool, hands) with template ramps swapped for its colors and a 1px ink outline
 * around the stack. It is composed once into a canvas texture (cached by look), with one animation per
 * action. Frames face right, feet on row 29 (origin 30/32, like the old PixelLab workers).
 */
export const CHARS_ATLAS = { key: 'chars', png: assetUrl('assets/chars/chars.png'), json: assetUrl('assets/chars/chars.json') };
export const useChars = (scene: Phaser.Scene) => !USE_PLACEHOLDERS && scene.textures.exists(CHARS_ATLAS.key);

const CELL = 32;
const FRAMES = 30;
/** Frame ranges in every strip (keep in sync with the pose list in chars_assets.lua). */
export const CHAR_ANIMS = {
  idle: { start: 0, n: 4, fps: 3 },
  walk: { start: 4, n: 6, fps: 10 },
  chop: { start: 10, n: 5, fps: 9 },
  work: { start: 15, n: 4, fps: 8 },
  carry: { start: 19, n: 6, fps: 9 },
  cheer: { start: 25, n: 4, fps: 8 },
};
export type CharAction = keyof typeof CHAR_ANIMS;
/** The head lying on a pillow, face up (top of the head to the left), in the cell's lower left. */
export const SLEEP_FRAME = 29;
/** Feet row as an origin fraction. */
export const CHAR_ORIGIN_Y = 30 / 32;

export interface CharSpec {
  skin: Ramp;
  shirt: Ramp;
  plaid?: boolean;
  hair: string;
  hairRamp: Ramp;
  hat: HatId;
  hatRamp?: Ramp;
  /** Felt hat's wood colors swapped (gear hats); the owner's keeps them. */
  hatWood?: Ramp;
  /** Worn gear trousers (char_pants strip) in this ramp. */
  pants?: Ramp;
  /** Held tool's metal [steel, gray_lt, gray, gray_dk] recolored (gear tool). */
  toolMetal?: number[];
  /** Tool strip id (axe, hammer, saw, sapling, sack) or null. */
  tool: string | null;
}

// Template ramps the strips are drawn with ([light, mid, dark]).
const T_SKIN: Ramp = [0xf7cab0, 0xe3ab92, 0xd9966e];
const T_SHIRT: Ramp = [0x5886a3, 0x3b6a90, 0x233454];
const T_HAIR: Ramp = [0x8d5738, 0x714736, 0x4b261d];
const T_HAT: Ramp = [0xa59e98, 0x605d62, 0x403b45];
const T_METAL = [0xbec0c6, 0xa59e98, 0x605d62, 0x403b45];
const INK = 0x21101b;

/** The owner: fair skin, ginger beard, red flannel, felt hat, axe. */
export const OWNER_SPEC: CharSpec = {
  skin: SKIN_TONES[0].ramp,
  shirt: SHIRTS[1].ramp,
  plaid: true,
  hair: 'beard',
  hairRamp: HAIR_COLORS[2].ramp,
  hat: 'felt',
  tool: 'axe',
};

/** The owner as dressed now: the Collection Book's hat when worn. */
export function ownerSpec(state: GameState): CharSpec {
  if (!wearsCosmetic(state, 'collectorHat')) return OWNER_SPEC;
  const c = COSMETICS.collectorHat;
  return { ...OWNER_SPEC, hatWood: c.hat, hatRamp: c.band };
}

/**
 * A worker's spec: its look and the tool of its role, dressed in its worn gear (config/gear.ts looks):
 * a gear hat replaces the look's hat, a gear shirt its shirt colors, gear pants add the trouser strip,
 * a gear tool recolors the held tool's metal.
 */
export function lookSpec(look: WorkerLook, role: string | null, gear?: WorkerState['gear']): CharSpec {
  const spec: CharSpec = {
    skin: SKIN_TONES[look.skin % SKIN_TONES.length].ramp,
    shirt: SHIRTS[look.shirt % SHIRTS.length].ramp,
    hair: HAIR_STYLES[look.hair % HAIR_STYLES.length],
    hairRamp: HAIR_COLORS[look.hairColor % HAIR_COLORS.length].ramp,
    hat: HATS[look.hat] ?? 'none',
    hatRamp: HAT_COLORS[look.hatColor % HAT_COLORS.length].ramp,
    tool: role ? ROLE_TOOLS[role] ?? GENERALIST_TOOL : GENERALIST_TOOL,
  };
  for (const id of Object.values(gear ?? {})) {
    const l = id ? GEAR_BY_ID[id]?.look : undefined;
    if (!l) continue;
    if (l.slot === 'hat') {
      spec.hat = l.strip;
      if (l.strip === 'felt') spec.hatWood = l.ramp;
      else spec.hatRamp = l.ramp;
    } else if (l.slot === 'shirt') {
      spec.shirt = l.ramp;
      spec.plaid = !!l.plaid;
    } else if (l.slot === 'pants') spec.pants = l.ramp;
    else if (l.metal) spec.toolMetal = l.metal;
  }
  return spec;
}

const specKey = (s: CharSpec) =>
  'char:' + [s.skin, s.shirt, s.plaid ? 1 : 0, s.hair, s.hairRamp, s.hat, s.hat === 'cap' || s.hat === 'beanie' || s.hat === 'helmet' ? s.hatRamp : '', s.hatWood ?? '', s.pants ?? '', s.toolMetal ?? '', s.tool].join('|');

export const charAnimKey = (texKey: string, action: CharAction) => `${texKey}#${action}`;

let atlasPixels: { data: Uint8ClampedArray; w: number } | null = null;

function readAtlas(scene: Phaser.Scene) {
  if (atlasPixels) return atlasPixels;
  const img = scene.textures.get(CHARS_ATLAS.key).getSourceImage() as HTMLImageElement;
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(img, 0, 0);
  atlasPixels = { data: ctx.getImageData(0, 0, img.width, img.height).data, w: img.width };
  return atlasPixels;
}

function rampMap(from: Ramp, to: Ramp | undefined, into: Map<number, number>) {
  if (to) from.forEach((c, i) => into.set(c, to[i]));
  return into;
}

/** Texture key for a spec, composing the texture and its animations on first use. */
export function charTexture(scene: Phaser.Scene, spec: CharSpec): string {
  const key = specKey(spec);
  if (scene.textures.exists(key)) return key;
  const atlas = readAtlas(scene);
  const W = CELL * FRAMES;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = CELL;
  const ctx = canvas.getContext('2d')!;
  const out = ctx.createImageData(W, CELL);
  const px = out.data;

  const skin = rampMap(T_SKIN, spec.skin, new Map());
  const layers: [string, Map<number, number>][] = [
    ['char_body', rampMap(T_SHIRT, spec.shirt, new Map(skin))],
    ...(spec.pants ? [['char_pants', rampMap(T_HAT, spec.pants, new Map())] as [string, Map<number, number>]] : []),
    ...(spec.plaid ? [['char_plaid', rampMap(T_SHIRT, spec.shirt, new Map())] as [string, Map<number, number>]] : []),
    [`char_hair_${spec.hair}`, rampMap(T_HAIR, spec.hairRamp, new Map())],
    ...(spec.hat !== 'none' ? [[`char_hat_${spec.hat}`, rampMap(T_HAIR, spec.hatWood, rampMap(T_HAT, spec.hatRamp, new Map()))] as [string, Map<number, number>]] : []),
    ...(spec.tool ? [[`char_tool_${spec.tool}`, new Map(spec.toolMetal ? T_METAL.map((c, i) => [c, spec.toolMetal![i]] as [number, number]) : [])] as [string, Map<number, number>]] : []),
    ['char_hands', skin],
  ];
  for (const [name, map] of layers) {
    const f = scene.textures.getFrame(CHARS_ATLAS.key, name);
    if (!f) continue;
    for (let y = 0; y < CELL; y++) {
      for (let x = 0; x < W; x++) {
        const s = ((f.cutY + y) * atlas.w + f.cutX + x) * 4;
        if (atlas.data[s + 3] === 0) continue;
        let rgb = (atlas.data[s] << 16) | (atlas.data[s + 1] << 8) | atlas.data[s + 2];
        rgb = map.get(rgb) ?? rgb;
        const d = (y * W + x) * 4;
        px[d] = rgb >> 16;
        px[d + 1] = (rgb >> 8) & 255;
        px[d + 2] = rgb & 255;
        px[d + 3] = 255;
      }
    }
  }
  // 1px ink outline around the whole stack, per cell.
  const solid = (x: number, y: number) => px[(y * W + x) * 4 + 3] > 0;
  const edge: number[] = [];
  for (let y = 0; y < CELL; y++) {
    for (let x = 0; x < W; x++) {
      if (px[(y * W + x) * 4 + 3]) continue;
      const cx = x % CELL;
      if ((cx > 0 && solid(x - 1, y)) || (cx < CELL - 1 && solid(x + 1, y)) || (y > 0 && solid(x, y - 1)) || (y < CELL - 1 && solid(x, y + 1))) edge.push(x, y);
    }
  }
  for (let k = 0; k < edge.length; k += 2) {
    const d = (edge[k + 1] * W + edge[k]) * 4;
    px[d] = INK >> 16;
    px[d + 1] = (INK >> 8) & 255;
    px[d + 2] = INK & 255;
    px[d + 3] = 255;
  }
  ctx.putImageData(out, 0, 0);
  const tex = scene.textures.addCanvas(key, canvas)!;
  tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
  for (let i = 0; i < FRAMES; i++) tex.add(i, 0, i * CELL, 0, CELL, CELL);
  for (const [action, a] of Object.entries(CHAR_ANIMS)) {
    scene.anims.create({
      key: charAnimKey(key, action as CharAction),
      frames: Array.from({ length: a.n }, (_, i) => ({ key, frame: a.start + i })),
      frameRate: a.fps,
      repeat: -1,
    });
  }
  return key;
}
