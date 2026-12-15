import Phaser from 'phaser';

/**
 * Pixel art of the regional map (scenes/RegionScene.ts), painted at runtime in the game's palette
 * (assets/palette.gpl): the terrain, a landmark per destination (plus a dark silhouette of each for
 * places still locked) and the collection items. One art px = REGION_PX layout px, as the props.
 */
export const REGION_PX = 2;

const C = {
  ink: 0x21101b, plum: 0x39221d, woodDk: 0x4b261d, wood: 0x8d5738, woodLt: 0xae8a71, oak: 0xa8703c, honey: 0xd49a5c,
  blueDk: 0x233454, blue: 0x3b6a90, blueLt: 0x5886a3, grayDk: 0x403b45, gray: 0x605d62, grayLt: 0xa59e98, steel: 0xbec0c6,
  rust: 0x8a3510, orange: 0xcd6726, gold: 0xefc65a, cream: 0xf1dbd1, greenXd: 0x2c4c2e, greenDk: 0x3e6e34, green: 0x6aa84f, greenLt: 0xa3c55a,
  paper: 0xf3e2bd, paperDk: 0xe2c58f, paperLt: 0xfcf4dc, red: 0xc4413a,
};

type Put = (color: number, x: number, y: number, w?: number, h?: number) => void;
const css = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
const putOn = (ctx: CanvasRenderingContext2D): Put => (color, x, y, w = 1, h = 1) => {
  ctx.fillStyle = css(color);
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
};

/** Filled ellipse in whole pixels. */
function blob(put: Put, color: number, cx: number, cy: number, rx: number, ry: number) {
  for (let y = -Math.floor(ry); y <= ry; y++) {
    const w = Math.round(rx * Math.sqrt(Math.max(0, 1 - (y * y) / (ry * ry))));
    if (w > 0) put(color, cx - w, cy + y, w * 2, 1);
  }
}
/** Conifer with its foot at (x, y). */
function pine(put: Put, x: number, y: number, h: number, dark = C.greenXd, mid = C.greenDk) {
  put(C.woodDk, x, y - 1, 1, 2);
  for (let i = 0; i < h; i++) {
    const w = Math.max(0, Math.floor(i / 2) - (i % 3 === 0 ? 1 : 0));
    put(dark, x - w, y - 1 - h + i, w * 2 + 1);
    put(mid, x - w, y - 1 - h + i, w + 1);
  }
}
/** Peak with its foot line at y: lit left side, shaded right side, snow on top. */
function mountain(put: Put, x: number, y: number, h: number) {
  for (let i = 0; i < h; i++) {
    const w = Math.ceil(i * 0.8);
    put(i < h * 0.3 ? C.paperLt : C.grayLt, x - w, y - h + i, w + 1);
    put(i < h * 0.25 ? C.steel : C.gray, x + 1, y - h + i, w);
  }
}
function house(put: Put, x: number, y: number, roof: number) {
  put(C.paperDk, x, y - 5, 8, 5);
  put(C.woodDk, x + 3, y - 3, 2, 3);
  put(C.gold, x + 6, y - 4);
  for (let i = 0; i < 4; i++) put(i < 1 ? C.woodDk : roof, x + 3 - i, y - 9 + i, 2 + i * 2);
}

const SIZE = 20;
/** Landmark per place (destination id, 'town', future spot id), foot on row 17 of a 20 x 20 cell. */
const LANDMARKS: Record<string, (p: Put) => void> = {
  town: (p) => {
    house(p, 1, 17, C.red);
    house(p, 10, 18, C.blue);
    p(C.grayLt, 13, 6, 2, 3);
  },
  meadow: (p) => {
    blob(p, C.greenDk, 10, 15, 9, 3);
    blob(p, C.greenLt, 10, 14, 8, 3);
    for (const [x, y, c] of [[4, 11, C.red], [8, 9, C.gold], [12, 10, C.paperLt], [15, 12, C.red]]) {
      p(C.greenDk, x, y + 1, 1, 4);
      p(c, x - 1, y, 3, 1);
      p(c, x, y - 1, 1, 3);
    }
  },
  misty: (p) => {
    pine(p, 5, 16, 11);
    pine(p, 14, 16, 12);
    pine(p, 10, 17, 14);
    p(C.steel, 2, 10, 10);
    p(C.paperLt, 5, 14, 13);
  },
  berry: (p) => {
    blob(p, C.greenXd, 10, 12, 8, 6);
    blob(p, C.greenDk, 9, 11, 7, 5);
    blob(p, C.green, 7, 9, 4, 2);
    for (const [x, y] of [[4, 12], [8, 13], [12, 10], [14, 13], [9, 8], [5, 9]]) p(C.red, x, y, 2, 2);
  },
  fox: (p) => {
    blob(p, C.blue, 10, 14, 9, 4);
    p(C.blueLt, 4, 13, 5);
    p(C.blueLt, 11, 16, 5);
    p(C.woodDk, 3, 10, 2, 6);
    p(C.woodDk, 15, 10, 2, 6);
    p(C.honey, 2, 9, 16, 2);
    p(C.oak, 2, 11, 16, 1);
    p(C.wood, 2, 6, 16, 1);
    p(C.wood, 5, 6, 1, 3);
    p(C.wood, 10, 6, 1, 3);
    p(C.wood, 14, 6, 1, 3);
  },
  quarry: (p) => {
    p(C.grayLt, 2, 6, 16, 4);
    p(C.gray, 3, 10, 14, 3);
    p(C.grayDk, 5, 13, 10, 4);
    p(C.steel, 2, 6, 16, 1);
    p(C.wood, 8, 10, 7, 4);
    p(C.gold, 9, 8, 5, 2);
    p(C.plum, 9, 14, 2, 2);
    p(C.plum, 13, 14, 2, 2);
  },
  lake: (p) => {
    blob(p, C.blueDk, 10, 12, 9, 5);
    blob(p, C.blue, 10, 12, 8, 4);
    p(C.blueLt, 5, 11, 4);
    p(C.paperLt, 11, 13, 3);
    p(C.paperLt, 7, 9, 2);
    p(C.greenDk, 2, 5, 1, 7);
    p(C.greenDk, 4, 7, 1, 5);
    p(C.oak, 2, 4, 1, 3);
  },
  peak: (p) => {
    mountain(p, 13, 17, 10);
    mountain(p, 7, 17, 15);
    for (const [x, y, w] of [[15, 0, 3], [14, 1, 3], [13, 2, 3], [12, 3, 5], [14, 4, 2], [13, 5, 2], [12, 6, 2]]) p(C.gold, x, y, w);
  },
  grove: (p) => {
    p(C.woodDk, 8, 10, 5, 8);
    p(C.wood, 8, 10, 2, 8);
    p(C.woodDk, 6, 16, 9, 2);
    blob(p, C.greenXd, 10, 7, 9, 6);
    blob(p, C.greenDk, 9, 6, 8, 5);
    blob(p, C.green, 7, 4, 5, 2);
    for (const [x, y] of [[5, 8], [12, 4], [14, 8], [9, 9]]) p(C.gold, x, y);
  },
  valley: (p) => {
    mountain(p, 3, 17, 12);
    mountain(p, 17, 17, 12);
    p(C.paperDk, 6, 10, 2, 8);
    p(C.paperDk, 12, 10, 2, 8);
    p(C.paper, 5, 8, 10, 2);
    p(C.ink, 8, 10, 4, 8);
    p(C.gold, 9, 13, 2, 2);
  },
  town2: (p) => {
    house(p, 6, 17, C.orange);
    p(C.wood, 2, 14, 1, 4);
    p(C.wood, 17, 14, 1, 4);
  },
  event: (p) => {
    for (let i = 0; i < 9; i++) p(i % 4 < 2 ? C.red : C.paper, 10 - i, 5 + i, i * 2 + 1);
    p(C.paper, 3, 14, 15, 4);
    p(C.red, 6, 14, 2, 4);
    p(C.red, 13, 14, 2, 4);
    p(C.gold, 10, 1, 4, 3);
    p(C.woodDk, 10, 1, 1, 5);
  },
};

/** Ink outline around everything painted; `flat` = one dark color (a locked place's silhouette). */
function finish(ctx: CanvasRenderingContext2D, w: number, h: number, flat: boolean) {
  const img = ctx.getImageData(0, 0, w, h);
  const src = new Uint8ClampedArray(img.data);
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && src[(y * w + x) * 4 + 3] > 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const c = on(x, y) ? (flat ? C.plum : null) : on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1) ? C.ink : null;
      if (c === null) continue;
      img.data.set([c >> 16, (c >> 8) & 255, c & 255, 255], (y * w + x) * 4);
    }
  ctx.putImageData(img, 0, 0);
}

function canvasTexture(scene: Phaser.Scene, key: string, w: number, h: number, paint: (ctx: CanvasRenderingContext2D) => void) {
  if (scene.textures.exists(key)) return key;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  paint(canvas.getContext('2d', { willReadFrequently: true })!);
  scene.textures.addCanvas(key, canvas)!.setFilter(Phaser.Textures.FilterMode.NEAREST);
  return key;
}

/** Texture of a place's landmark, or its silhouette. */
export const landmark = (scene: Phaser.Scene, id: string, silhouette = false) =>
  canvasTexture(scene, `region_${id}${silhouette ? '_dark' : ''}`, SIZE, SIZE, (ctx) => {
    (LANDMARKS[id] ?? LANDMARKS.misty)(putOn(ctx));
    finish(ctx, SIZE, SIZE, silhouette);
  });

type Pt = { x: number; y: number };

/**
 * The land: meadows with a forest belt, mountains along the far (top) edge and a river, w x h art px.
 * `keep` = spots (art px) the scenery stays clear of (places and their labels).
 */
export function terrain(scene: Phaser.Scene, w: number, h: number, keep: Pt[]) {
  return canvasTexture(scene, `region_land_${w}x${h}`, w, h, (ctx) => {
    const put = putOn(ctx);
    let seed = 1234567;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const free = (x: number, y: number, dx = 17, dy = 15) => keep.every((k) => Math.abs(k.x - x) > dx || y < k.y - dy || y > k.y + dy + 8);
    put(C.green, 0, 0, w, h);
    // Softer patches, then grass tufts.
    for (let i = 0; i < 26; i++) blob(put, 0x73b056, rnd() * w, rnd() * h, 8 + rnd() * 16, 3 + rnd() * 6);
    for (let i = 0; i < (w * h) / 70; i++) put(rnd() < 0.5 ? C.greenLt : C.greenDk, rnd() * w, rnd() * h, rnd() < 0.4 ? 2 : 1);
    // River: from the mountains at the top middle, out at the left edge between two places.
    const riverX = (t: number) => w * (0.56 - 0.05 * t - 0.6 * t * t * t) + Math.sin(t * 9) * 4;
    const riverY = (t: number) => 14 + t * (h * 0.6 - 14);
    for (const [extra, color] of [[2, C.greenDk], [1, C.blueDk], [0, C.blue]] as const)
      for (let i = 0; i <= 400; i++) {
        const t = i / 400;
        const r = 2 + t * 2 + extra;
        put(color, riverX(t) - r, riverY(t), r * 2, 2);
      }
    for (let i = 0; i < 34; i++) {
      const t = rnd();
      put(C.blueLt, riverX(t) - 1 + rnd() * 2, riverY(t), 3);
    }
    // Mountains along the top, far ones first.
    for (let i = 0; i < 15; i++) {
      const x = (i + 0.5) * (w / 15) + rnd() * 4 - 2;
      mountain(put, x, 12 + (i % 3) * 3, 9 + rnd() * 8);
    }
    // Woods: denser toward the top, back to front.
    const trees: [number, number, number][] = [];
    for (let i = 0; i < 260; i++) {
      const x = 3 + rnd() * (w - 6);
      const y = 22 + rnd() * (h - 26);
      const t = (y - 14) / (h * 0.6 - 14);
      if (rnd() < (y / h) * 0.75 || !free(x, y) || (t >= 0 && t <= 1.05 && Math.abs(riverX(t) - x) < 9)) continue;
      trees.push([x, y, 6 + Math.floor(rnd() * 5)]);
    }
    for (const [x, y, s] of trees.sort((a, b) => a[1] - b[1])) pine(put, Math.round(x), Math.round(y), s);
    // Fields around the town (bottom middle).
    for (const [x, y] of [[w * 0.64, h - 14], [w * 0.2, h - 11]]) {
      put(C.oak, x, y, 18, 9);
      for (let i = 0; i < 4; i++) put(C.honey, x + 1, y + 1 + i * 2, 16);
    }
  });
}

const ITEM = 12;
/** Collection items, 10 x 10 inside a 12 x 12 cell. */
const ITEMS: Record<string, (p: Put) => void> = {
  pinecone: (p) => { blob(p, C.oak, 6, 6, 3, 4); blob(p, C.gold, 5, 5, 2, 3); p(C.oak, 4, 5, 4); p(C.oak, 4, 7, 4); p(C.greenDk, 5, 1, 2, 1); },
  feather: (p) => { for (let i = 0; i < 8; i++) { p(i < 2 ? C.paperLt : C.blueLt, 8 - i, 1 + i, 3); p(C.blue, 9 - i, 2 + i, 2); } },
  arrowhead: (p) => { for (let i = 0; i < 7; i++) p(i % 2 ? C.grayLt : C.steel, 6 - Math.ceil(i / 2), 1 + i, Math.ceil(i / 2) * 2 + 1); p(C.gray, 5, 8, 3, 2); },
  shell: (p) => { blob(p, C.cream, 6, 6, 5, 4); for (const x of [3, 5, 7, 9]) p(C.honey, x, 4, 1, 4); p(C.honey, 5, 9, 3, 1); },
  coin: (p) => { blob(p, C.rust, 6, 6, 4, 4); blob(p, C.orange, 6, 6, 3, 3); p(C.gold, 5, 4, 2, 4); },
  fossil: (p) => { blob(p, C.orange, 6, 6, 5, 4); blob(p, C.gold, 5, 5, 3, 2); p(C.woodDk, 5, 5, 3); p(C.woodDk, 6, 4, 1, 4); },
  crystal: (p) => { p(C.blueLt, 4, 3, 4, 7); p(C.steel, 4, 3, 2, 6); p(C.paperLt, 5, 1, 2, 3); p(C.blue, 7, 5, 2, 5); },
  compass: (p) => { blob(p, C.honey, 6, 6, 5, 4); blob(p, C.paperLt, 6, 6, 3, 3); p(C.red, 6, 3, 1, 3); p(C.blueDk, 6, 6, 1, 3); },
  map: (p) => { p(C.paper, 2, 2, 8, 8); p(C.paperDk, 4, 2, 1, 8); p(C.paperDk, 7, 2, 1, 8); p(C.red, 7, 7, 2, 2); p(C.wood, 3, 4, 3); },
  acorn: (p) => { blob(p, C.honey, 6, 7, 3, 3); p(C.wood, 2, 3, 8, 2); p(C.woodDk, 6, 1, 1, 2); p(C.gold, 4, 6, 1, 2); },
  horn: (p) => { p(C.cream, 2, 2, 3, 2); p(C.cream, 3, 4, 3, 2); p(C.paperDk, 5, 6, 4, 2); p(C.gold, 8, 5, 2, 5); },
  idol: (p) => { p(C.gray, 3, 2, 6, 8); p(C.green, 3, 2, 6, 1); p(C.green, 3, 2, 1, 4); p(C.ink, 4, 4); p(C.ink, 7, 4); p(C.grayDk, 5, 7, 2); },
};
export const itemIcon = (scene: Phaser.Scene, id: string, silhouette = false) =>
  canvasTexture(scene, `region_item_${id}${silhouette ? '_dark' : ''}`, ITEM, ITEM, (ctx) => {
    (ITEMS[id] ?? ITEMS.coin)(putOn(ctx));
    finish(ctx, ITEM, ITEM, silhouette);
  });

/** The crew's backpack (the reveal's "what did they bring?" moment), 20 x 20. */
export const backpack = (scene: Phaser.Scene) =>
  canvasTexture(scene, 'region_backpack', SIZE, SIZE, (ctx) => {
    const p = putOn(ctx);
    p(C.paperDk, 4, 2, 12, 3);
    p(C.woodLt, 4, 4, 12, 1);
    p(C.oak, 3, 5, 14, 12);
    p(C.honey, 3, 5, 14, 5);
    p(C.wood, 5, 11, 10, 5);
    p(C.gold, 9, 9, 2, 3);
    p(C.woodDk, 1, 9, 2, 6);
    p(C.woodDk, 17, 9, 2, 6);
    finish(ctx, SIZE, SIZE, false);
  });
