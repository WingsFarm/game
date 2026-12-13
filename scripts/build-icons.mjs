// App icons for the PWA / home screen: a 16x16 pixel-art pine in the game palette (assets/palette.gpl),
// scaled up with whole-pixel nearest neighbour. Writes public/icons/*.png (no dependencies: PNG by hand).
//   node scripts/build-icons.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const P = {
  sky: [88, 134, 163], // blue_lt
  skyLo: [59, 106, 144], // blue
  lt: [163, 197, 90], // green_lt
  md: [106, 168, 79], // green
  dk: [62, 110, 52], // green_dk
  trunk: [75, 38, 29], // wood_dk
  grass: [44, 76, 46], // green_xd
  dirt: [113, 71, 54], // wood_md
  sun: [239, 198, 90], // gold
};

/** The 16x16 design: sky, a sun, a three-tier pine, trunk, grass and soil. */
function design() {
  const g = [];
  for (let y = 0; y < 16; y++) g.push(Array.from({ length: 16 }, () => (y < 7 ? P.sky : P.skyLo)));
  const set = (x, y, c) => x >= 0 && x < 16 && y >= 0 && y < 16 && (g[y][x] = c);
  // Sun, top right.
  for (const [x, y] of [[12, 2], [13, 2], [12, 3], [13, 3], [11, 2], [14, 3], [12, 1], [13, 4]]) set(x, y, P.sun);
  // Pine: rows of [y, width]; left third light, right third dark.
  const tiers = [[1, 2], [2, 4], [3, 6], [4, 4], [5, 6], [6, 8], [7, 6], [8, 8], [9, 10], [10, 12]];
  for (const [y, w] of tiers) {
    const x0 = 8 - w / 2;
    for (let i = 0; i < w; i++) set(x0 + i, y, i < w / 3 ? P.lt : i >= (w * 2) / 3 ? P.dk : P.md);
  }
  for (const y of [11, 12]) for (const x of [7, 8]) set(x, y, P.trunk);
  for (let x = 0; x < 16; x++) {
    set(x, 13, P.grass);
    set(x, 14, P.dirt);
    set(x, 15, P.dirt);
  }
  return g;
}

/** size px, design scaled by `scale` and centered; the border repeats the design's edge pixels. */
function render(size, scale) {
  const g = design();
  const off = Math.floor((size - 16 * scale) / 2);
  const rgb = Buffer.alloc(size * size * 3);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const dx = Math.min(15, Math.max(0, Math.floor((x - off) / scale)));
      const dy = Math.min(15, Math.max(0, Math.floor((y - off) / scale)));
      g[dy][dx].forEach((v, k) => (rgb[(y * size + x) * 3 + k] = v));
    }
  return png(size, size, rgb);
}

function png(w, h, rgb) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3);
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

function crc32(buf) {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

mkdirSync('public/icons', { recursive: true });
const out = {
  'icon-192.png': render(192, 12),
  'icon-512.png': render(512, 32),
  // Maskable: launchers crop to a circle/squircle, so the pine sits in the middle 75%.
  'icon-maskable-512.png': render(512, 24),
  'apple-touch-icon.png': render(180, 11),
  'favicon-32.png': render(32, 2),
};
for (const [name, data] of Object.entries(out)) writeFileSync(`public/icons/${name}`, data);
console.log('icons:', Object.keys(out).join(', '));
