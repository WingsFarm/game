import Phaser from 'phaser';
import { CollectionEntry, PageId } from '../config/collection';
import { GIANTS } from '../config/giantTrees';
import { GEAR_BY_ID } from '../config/gear';
import { TREES } from '../config/trees';
import { itemIcon } from './regionArt';
import { GIANT_ATLAS, HOUSE_ATLAS, UI_ATLAS, UI_DENSITY, useArt, useGiantArt, useHouseArt } from './ui/skin';
import { createText } from './text';
import { RESOURCE_ICONS, TREE_ART } from './visuals';

/** Pictures of the Collection Book: the book icon, the stamp, and every entry's picture or silhouette. */

/** Undiscovered entries: ink shape on paper. */
const SHADE = 0x8b6f52;

function canvas(scene: Phaser.Scene, key: string, w: number, h: number, paint: (ctx: CanvasRenderingContext2D) => void): string {
  if (scene.textures.exists(key)) return key;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  paint(c.getContext('2d')!);
  scene.textures.addCanvas(key, c)!.setFilter(Phaser.Textures.FilterMode.NEAREST);
  return key;
}

/** A closed book, 24 x 24 art px (a UI kit icon's size: draw it at 1 / UI_DENSITY). */
export function bookIcon(scene: Phaser.Scene, x: number, y: number): Phaser.GameObjects.Image {
  const tex = canvas(scene, 'collection_book', 24, 24, (ctx) => {
    const put = (c: string, px: number, py: number, w: number, h: number) => {
      ctx.fillStyle = c;
      ctx.fillRect(px, py, w, h);
    };
    put('#21101b', 3, 1, 18, 22);
    put('#8a3510', 4, 2, 16, 20); // cover
    put('#c4413a', 7, 2, 13, 16);
    put('#cd6726', 7, 2, 13, 1);
    put('#4b261d', 4, 2, 2, 20); // spine
    put('#f3e2bd', 6, 19, 14, 2); // pages
    put('#e2c58f', 6, 20, 14, 1);
    put('#21101b', 6, 18, 14, 1);
    // Gold leaf on the cover.
    put('#efc65a', 12, 5, 3, 8);
    put('#efc65a', 10, 7, 7, 4);
    put('#fcf4dc', 12, 6, 1, 3);
    put('#efc65a', 13, 13, 1, 3);
  });
  return scene.add.image(x, y, tex).setScale(1 / UI_DENSITY);
}

/** Round "found" stamp, 30 x 30 art px: red ink ring with a tick, slightly worn. */
export function stampImage(scene: Phaser.Scene, x: number, y: number): Phaser.GameObjects.Image {
  const tex = canvas(scene, 'collection_stamp', 30, 30, (ctx) => {
    ctx.fillStyle = '#c4413a';
    for (let py = 0; py < 30; py++)
      for (let px = 0; px < 30; px++) {
        const d = Math.hypot(px - 14.5, py - 14.5);
        const ring = (d < 14.5 && d > 12) || (d < 10.5 && d > 9.3);
        const tick = (px >= 8 && px <= 13 && Math.abs(py - (px + 7)) <= 1.5) || (px >= 13 && px <= 21 && Math.abs(py - (33 - px)) <= 1.5);
        // A few gaps, as if the ink didn't take.
        if ((ring || tick) && (px * 7 + py * 13) % 23 > 1) ctx.fillRect(px, py, 1, 1);
      }
  });
  return scene.add.image(x, y, tex).setScale(1 / UI_DENSITY);
}

/** A Giant Tree scaled down smoothly (its art is 160 x 280), as a picture or a silhouette. */
function giantThumb(scene: Phaser.Scene, art: string, dark: boolean): string {
  return canvas(scene, `collection_${art}${dark ? '_dark' : ''}`, 42, 72, (ctx) => {
    const f = scene.textures.getFrame(GIANT_ATLAS.key, art);
    if (!f) return;
    const k = Math.min(42 / f.cutWidth, 72 / f.cutHeight);
    const w = f.cutWidth * k;
    const h = f.cutHeight * k;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(f.source.image as CanvasImageSource, f.cutX, f.cutY, f.cutWidth, f.cutHeight, (42 - w) / 2, 72 - h, w, h);
    if (!dark) return;
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = `#${SHADE.toString(16)}`;
    ctx.fillRect(0, 0, 42, 72);
  });
}

/** An entry's picture centered on (x, y), about 32 layout px (giants 48 tall); `dark` = its silhouette. */
export function entryImage(scene: Phaser.Scene, page: PageId, e: CollectionEntry, x: number, y: number, dark: boolean): Phaser.GameObjects.Image | Phaser.GameObjects.Text {
  const fill = (img: Phaser.GameObjects.Image) => (dark ? img.setTint(SHADE).setTintMode(Phaser.TintModes.FILL) : img);
  const kit = (frame: string) => fill(scene.add.image(x, y, UI_ATLAS.key, frame).setScale(2 / UI_DENSITY));
  if (page === 'finds') {
    const img = scene.add.image(x, y, itemIcon(scene, e.id)).setScale(8 / 3);
    return fill(img);
  }
  if (page === 'outfits' && useHouseArt(scene)) return fill(scene.add.image(x, y, HOUSE_ATLAS.key, GEAR_BY_ID[e.id].icon).setScale(4 / 3));
  if (page === 'furniture' && useArt(scene)) return kit(RESOURCE_ICONS[e.id] ?? 'icon_chair');
  if (page === 'trees' && TREES[e.id] && useArt(scene) && TREE_ART[e.id]) return kit(TREE_ART[e.id].icon);
  const giant = GIANTS.find((g) => (page === 'giants' ? g.id : g.tree) === e.id);
  if (giant && useGiantArt(scene)) return scene.add.image(x, y, giantThumb(scene, giant.art, dark)).setScale((page === 'giants' ? 1 : 0.7) / UI_DENSITY);
  return createText(scene, x, y, '?', dark ? '#8b6f52' : '#21101b', 16).setOrigin(0.5, 0.5) as unknown as Phaser.GameObjects.Text;
}
