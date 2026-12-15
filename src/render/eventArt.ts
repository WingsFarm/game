import Phaser from 'phaser';
import { icon, UI_DENSITY, useArt } from './ui/skin';

/**
 * Small pictures for prestige and timed events, drawn in code (palette colors, one letter per art px):
 * the Craftsman Star, the snowflake, and the street decorations won in events.
 */
const INK: Record<string, string> = {
  k: '#21101b', y: '#efc65a', o: '#cd6726', w: '#fcf4dc', g: '#bec0c6', b: '#5886a3', d: '#3b6a90', r: '#c4413a', n: '#8a3510',
};

const ART: Record<string, string[]> = {
  star: [
    '.......kk.......',
    '......kyyk......',
    '......kyyk......',
    '.....kywyyk.....',
    '.....kywyyk.....',
    'kkkkkkyyyykkkkkk',
    'kyywwyyyyyyyyyok',
    '.kyyyyyyyyyyyok.',
    '..kyyyyyyyyyok..',
    '...kyyyyyyyok...',
    '...kyyyyyyyok...',
    '..kyyyyyyyyyok..',
    '..kyyyyookyyok..',
    '.kyyyook.kooyok.',
    '.kyook.....kook.',
    '.kkk.........kk.',
  ],
  snowflake: [
    '.......dd.......',
    '....d..bb..d....',
    '....bd.bb.db....',
    '.....bdbbdb.....',
    '.dbd..bwwb..dbd.',
    '...bb.bwwb.bb...',
    '....bbbwwbbb....',
    'dbbbwwwwwwwwbbbd',
    'dbbbwwwwwwwwbbbd',
    '....bbbwwbbb....',
    '...bb.bwwb.bb...',
    '.dbd..bwwb..dbd.',
    '.....bdbbdb.....',
    '....bd.bb.db....',
    '....d..bb..d....',
    '.......dd.......',
  ],
  snowman: [
    '.....kkkkkk.....',
    '.....kddddk.....',
    '.....krrrrk.....',
    '...kkkkkkkkkk...',
    '....kwwwwwwk....',
    '....kwkwwkwk....',
    '....kwwoowwk....',
    '....kgwwwwgk....',
    '....krrrrrrk....',
    'n..kwwwwrrwwk..n',
    '.nkwwwkwwrwwwkn.',
    '..nwwwwwwrwwwn..',
    '..kwwwkwwwwwgk..',
    '..kgwwwwwwwwgk..',
    '.kwwwwwwwwwwwwk.',
    'kwwwwwwwwwwwwwgk',
    'kwwwwwwwwwwwwwgk',
    'kgwwwwwwwwwwwggk',
    '.kggwwwwwwwwggk.',
    '..kkkkkkkkkkkk..',
  ],
  lantern: [
    '....kk....',
    '...kggk...',
    '..kkkkkk..',
    '.kwwbbbbk.',
    '.kwbyybbk.',
    '.kwbyybbk.',
    '.kbyyyybk.',
    '.kbyywybk.',
    '.kbyywybk.',
    '.kbbyybbk.',
    '.kdbbbbdk.',
    '.kkkkkkkk.',
    'kggggggggk',
    'kkkkkkkkkk',
  ],
};

/** A drawn picture's texture (made on first use). */
function texture(scene: Phaser.Scene, id: string): string {
  const key = `event_art_${id}`;
  if (scene.textures.exists(key)) return key;
  const rows = ART[id];
  const c = document.createElement('canvas');
  c.width = Math.max(...rows.map((r) => r.length));
  c.height = rows.length;
  const ctx = c.getContext('2d')!;
  rows.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (!INK[ch]) return;
      ctx.fillStyle = INK[ch];
      ctx.fillRect(x, y, 1, 1);
    }),
  );
  scene.textures.addCanvas(key, c)!.setFilter(Phaser.Textures.FilterMode.NEAREST);
  return key;
}

/** An icon by name: one of the drawn ones above, else a UI kit frame. Null without art for it. */
export function anyIcon(scene: Phaser.Scene, x: number, y: number, name: string): Phaser.GameObjects.Image | null {
  if (ART[name]) return scene.add.image(x, y, texture(scene, name)).setScale(1 / UI_DENSITY);
  return useArt(scene) ? icon(scene, x, y, name) : null;
}

/** Street decorations the player owns, standing on the verge (y = their feet). */
export function placeDecor(scene: Phaser.Scene, owned: string[] | undefined, y: number, scale: number, depth: number) {
  const spots: Record<string, number> = { snowman: 226, lantern: 150 };
  for (const id of owned ?? []) if (ART[id]) scene.add.image(spots[id] ?? 190, y, texture(scene, id)).setOrigin(0.5, 1).setScale(scale).setDepth(depth);
}
