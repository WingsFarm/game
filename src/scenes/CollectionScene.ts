import Phaser from 'phaser';
import { USE_PLACEHOLDERS } from '../config/art';
import { BALANCE } from '../config/balance';
import { CollectionEntry, CollectionPage, COSMETICS, PAGE_BY_ID, PageId, PAGES } from '../config/collection';
import { RARITY_BY_ID } from '../config/gear';
import { SCREEN } from '../config/screens';
import {
  claimPage, discoveryReward, foundCount, isFound, isNew, markStamped, needed, pageBadge, pageClaimable, pageClaimed, pageComplete, rewardText, updateCollection,
  wearCosmetic, wearsCosmetic,
} from '../core/collection';
import { playSfx } from '../platform/sound';
import { entryImage, stampImage } from '../render/collectionArt';
import { createText, PixelText } from '../render/text';
import { Button, makeButton } from '../render/ui/Button';
import { HOUSE_ATLAS, icon, kitImage, PAPER_TEXT, useArt } from '../render/ui/skin';
import { onTap } from '../render/ui/input';
import { WorkerSpot } from '../render/views/WorkerView';
import { ScreenScene } from './ScreenScene';

const W = SCREEN.width;
/** The paper page inside the leather cover. */
const PAGE_X = 22;
const PAGE_W = W - PAGE_X - 18;
const TAB_Y = 34;
const TAB_H = 26;
const BOOK_Y = TAB_Y + TAB_H - 2;
const PAGE_Y = BOOK_Y + 8;
const COLS = 4;
/** Between two stamps when several entries are new. */
const STAMP_GAP = 420;

const INK = 0x21101b;
const PAPER = 0xf3e2bd;
const PAPER_DK = 0xe2c58f;
const LEATHER = 0x6b2c17;
const LEATHER_LT = 0x8a3510;

/** Page icons on the bookmarks (UI kit). */
const TAB_ICONS: Record<PageId, string> = { furniture: 'icon_chair', trees: 'icon_tree_pine', outfits: 'icon_worker', finds: 'icon_nav_region', giants: 'icon_giant' };

interface Cell {
  entry: CollectionEntry;
  x: number;
  y: number;
  /** Picture and caption, replaced when the entry gets stamped. */
  parts: Phaser.GameObjects.GameObject[];
}

/**
 * The Collection Book: a leather book with one paper page per category, bookmarks along its top edge.
 * Entries found since the page was last open get stamped in one after another. Tap an entry for where it
 * comes from; a complete page's reward is claimed at its foot.
 */
export class CollectionScene extends ScreenScene {
  private page: PageId = 'furniture';
  private content: Phaser.GameObjects.GameObject[] = [];
  private tabs: Phaser.GameObjects.GameObject[] = [];
  private cells: Cell[] = [];
  private info!: ReturnType<typeof createText>;
  private timers: Phaser.Time.TimerEvent[] = [];
  private turning = false;
  private key = '';

  constructor() {
    super('collection');
  }

  /** Outfit pictures are in the House atlas, loaded on demand. */
  preload() {
    if (!USE_PLACEHOLDERS && !this.textures.exists(HOUSE_ATLAS.key)) this.load.atlas(HOUSE_ATLAS.key, HOUSE_ATLAS.png, HOUSE_ATLAS.json);
  }

  protected workerSpot(): WorkerSpot | null {
    return null;
  }

  protected build() {
    const s = this.ctx.state;
    updateCollection(s);
    this.worldH = SCREEN.view.h;
    this.content = [];
    this.tabs = [];
    this.cells = [];
    this.timers = [];
    this.turning = false;
    this.key = '';
    this.cameras.main.setBackgroundColor(0x4b2a1e);
    // Open on the first page with something new or to claim.
    this.page = PAGES.find((p) => pageBadge(s, p) > 0)?.id ?? this.page;
    this.drawBook();
    this.drawTabs();
    this.drawPage();
  }

  protected refresh() {
    const s = this.ctx.state;
    const key = PAGES.map((p) => `${foundCount(s, p)}:${pageBadge(s, p)}:${pageClaimed(s, p.id)}`).join() + this.page;
    if (key === this.key) return;
    const first = !this.key;
    this.key = key;
    if (first) return;
    this.drawTabs();
    // Something found while the book is open: draw the page again (unless stamps are still landing).
    const page = PAGE_BY_ID[this.page];
    if (!this.turning && !this.timers.some((t) => t.getRemaining() > 0) && page.entries.some((e) => isNew(s, this.page, e.id))) this.drawPage();
  }

  private get pageH() {
    return this.worldH - PAGE_Y - 18;
  }

  // --- The book ------------------------------------------------------------------------------------

  private drawBook() {
    const art = useArt(this);
    createText(this, 14, 18, 'Collection Book', '#f3e2bd', 11).setOrigin(0, 0.5);
    makeButton(this, W - 62, 8, 52, 20, 'Close', () => this.goTo('map'), { style: 'secondary', textSize: 8 });
    const h = this.worldH - BOOK_Y - 8;
    const r = (x: number, y: number, w: number, hh: number, c: number, a = 1) => this.add.rectangle(x, y, w, hh, c, a).setOrigin(0, 0);
    // Shadow on the desk, leather cover, spine on the left.
    r(10, BOOK_Y + 4, W - 16, h, INK, 0.4);
    r(6, BOOK_Y, W - 12, h, LEATHER).setStrokeStyle(1, INK);
    r(7, BOOK_Y + 1, W - 14, 2, LEATHER_LT);
    r(7, BOOK_Y + 1, 8, h - 2, 0x4b1d10);
    for (const t of [0.12, 0.5, 0.88]) r(6, BOOK_Y + h * t - 3, 10, 6, 0xefc65a).setStrokeStyle(1, INK);
    // The stack of pages showing at the right and bottom edges.
    for (let i = 3; i >= 0; i--) r(PAGE_X - 3 + i, PAGE_Y + i, PAGE_W + 3 + i, this.pageH + i * 2 - 2, i % 2 ? PAPER_DK : 0xfcf4dc).setStrokeStyle(1, 0xae8a71);
    r(PAGE_X - 3, PAGE_Y, PAGE_W + 3, this.pageH, PAPER);
    // The page curves into the spine.
    for (let i = 0; i < 6; i++) r(PAGE_X - 3 + i * 2, PAGE_Y, 2, this.pageH, 0x8d5738, 0.32 - i * 0.05);
    if (!art) return;
    // Faded corner ornaments.
    for (const [x, y] of [[PAGE_X + PAGE_W - 10, PAGE_Y + 10], [PAGE_X + PAGE_W - 10, PAGE_Y + this.pageH - 10]]) this.add.rectangle(x, y, 5, 5, PAPER_DK).setAngle(45);
  }

  private drawTabs() {
    this.tabs.forEach((o) => o.destroy());
    this.tabs = [];
    const s = this.ctx.state;
    const all = PAGES.flatMap((p) => needed(p)).length;
    const got = PAGES.reduce((n, p) => n + foundCount(s, p), 0);
    this.tabs.push(createText(this, W - 72, 18, `${got}/${all}`, '#f3e2bd', 8).setOrigin(1, 0.5));
    const tw = Math.floor((W - 40) / PAGES.length);
    PAGES.forEach((p, i) => {
      const on = p.id === this.page;
      const x = 22 + i * tw;
      const y = on ? TAB_Y - 3 : TAB_Y + 2;
      const h = BOOK_Y - y + 1;
      const bg = this.add.rectangle(x, y, tw - 6, h, p.color).setOrigin(0, 0).setStrokeStyle(1, INK);
      this.tabs.push(bg, this.add.rectangle(x + 1, y + 1, tw - 8, 2, 0xffffff, 0.35).setOrigin(0, 0));
      if (!on) this.tabs.push(this.add.rectangle(x, y, tw - 6, h, INK, 0.28).setOrigin(0, 0));
      const cx = x + (tw - 6) / 2;
      if (useArt(this)) this.tabs.push(icon(this, cx, y + 13, TAB_ICONS[p.id]));
      else this.tabs.push(createText(this, cx, y + 13, p.title.slice(0, 5), '#ffffff', 8).setOrigin(0.5, 0.5));
      const n = pageBadge(s, p);
      if (n) {
        this.tabs.push(this.add.circle(x + tw - 9, y + 2, 6, 0xd9452b).setStrokeStyle(1, INK));
        this.tabs.push(createText(this, x + tw - 9, y + 2, n > 9 ? '9+' : String(n), '#ffffff', 8).setOrigin(0.5, 0.5));
      }
      this.tabs.push(onTap(this.add.zone(cx, y + h / 2, tw, h + 8), () => this.turnTo(p.id)));
    });
  }

  /** Turn to another page: a blank sheet swings over from (or back to) the outer edge. */
  private turnTo(id: PageId) {
    if (this.turning || id === this.page) return;
    const forward = PAGES.findIndex((p) => p.id === id) > PAGES.findIndex((p) => p.id === this.page);
    this.turning = true;
    this.stopStamps();
    playSfx('click');
    const sheet = this.add.rectangle(PAGE_X, PAGE_Y, PAGE_W, this.pageH, 0xfcf4dc).setOrigin(0, 0).setStrokeStyle(1, 0xae8a71).setDepth(30).setScale(forward ? 1 : 0, 1);
    const swap = () => {
      this.page = id;
      this.drawTabs();
      this.drawPage(false);
    };
    const done = () => {
      sheet.destroy();
      this.turning = false;
      this.runStamps();
    };
    if (forward) swap();
    this.tweens.add({
      targets: sheet, scaleX: forward ? 0 : 1, duration: 260, ease: 'Sine.easeInOut',
      onComplete: () => {
        if (!forward) swap();
        done();
      },
    });
  }

  // --- A page --------------------------------------------------------------------------------------

  private put<T extends Phaser.GameObjects.GameObject>(o: T): T {
    this.content.push(o);
    return o;
  }

  private drawPage(stamp = true) {
    this.stopStamps();
    this.content.forEach((o) => o.destroy());
    this.cells.forEach((c) => c.parts.forEach((o) => o.destroy()));
    this.content = [];
    this.cells = [];
    const s = this.ctx.state;
    const page = PAGE_BY_ID[this.page];
    const cx = PAGE_X + PAGE_W / 2;
    const got = foundCount(s, page);
    const all = needed(page).length;
    this.put(createText(this, cx, PAGE_Y + 15, page.title, PAPER_TEXT.title, 12).setOrigin(0.5, 0.5));
    // Progress: a thin ink bar with the count.
    const bw = 150;
    this.put(this.add.rectangle(cx - bw / 2, PAGE_Y + 27, bw, 4, INK).setOrigin(0, 0));
    if (got) this.put(this.add.rectangle(cx - bw / 2 + 1, PAGE_Y + 28, Math.max(1, ((bw - 2) * got) / all), 2, page.color).setOrigin(0, 0));
    this.put(createText(this, cx + bw / 2 + 6, PAGE_Y + 29, `${got}/${all}`, PAPER_TEXT.body, 8).setOrigin(0, 0.5));
    const top = PAGE_Y + 38;
    const bottom = PAGE_Y + this.pageH - 72;
    const rows = Math.ceil(page.entries.length / COLS);
    const cw = (PAGE_W - 8) / COLS;
    const ch = Math.min(104, Math.floor((bottom - top) / rows));
    page.entries.forEach((entry, i) => {
      const cell: Cell = { entry, x: PAGE_X + 4 + cw * (i % COLS) + cw / 2, y: top + ch * Math.floor(i / COLS), parts: [] };
      this.cells.push(cell);
      this.put(this.add.rectangle(cell.x, cell.y + ch / 2 - 1, cw - 4, ch - 4, 0xfcf4dc, 0.55).setStrokeStyle(1, entry.rarity && isFound(s, page.id, entry.id) ? RARITY_BY_ID[entry.rarity].frame : 0xcfae7e));
      this.put(onTap(this.add.zone(cell.x, cell.y + ch / 2, cw - 2, ch - 2).setDepth(3), () => this.describe(page, entry)));
      // New ones stay silhouettes until their stamp lands.
      this.drawCell(page, cell, isFound(s, page.id, entry.id) && !isNew(s, page.id, entry.id));
    });
    this.info = this.put(createText(this, cx, PAGE_Y + this.pageH - 62, got < all ? 'Tap a picture to see where it comes from' : 'This page is complete!', PAPER_TEXT.body, 8).setOrigin(0.5, 0.5));
    this.drawReward(page);
    if (stamp) this.runStamps();
  }

  private drawCell(page: CollectionPage, cell: Cell, found: boolean) {
    const { entry, x, y } = cell;
    cell.parts.forEach((o) => o.destroy());
    const tall = page.id === 'giants';
    cell.parts = [entryImage(this, page.id, entry, x, y + (tall ? 30 : 22), !found).setDepth(1)];
    const ty = y + (tall ? 57 : 41);
    if (found) {
      cell.parts.push(this.caption(x, ty, entry.name, PAPER_TEXT.title));
      cell.parts.push(stampImage(this, x + 27, y + 12).setAngle(-14).setAlpha(0.85).setScale(0.45).setDepth(2));
    } else cell.parts.push(this.caption(x, ty, entry.hint, '#7d6048'));
  }

  /** Centered text under a picture, wrapped to its cell. */
  private caption(x: number, y: number, text: string, color: string) {
    const t = createText(this, x, y, text, color, 8).setWordWrapWidth(72);
    if (t instanceof PixelText) t.setCenterAlign();
    else t.setAlign('center');
    return t.setOrigin(0.5, 0).setDepth(2);
  }

  private describe(page: CollectionPage, e: CollectionEntry) {
    const s = this.ctx.state;
    const reward = rewardText(discoveryReward(page.id, e));
    playSfx('click');
    this.info.setText(isFound(s, page.id, e.id) ? `${e.name} · ${e.hint}` : e.soon ? 'Not in the book yet. Coming soon' : `${e.hint} · ${reward}`);
  }

  /** Foot of the page: what the complete page gives, and its button. */
  private drawReward(page: CollectionPage) {
    const s = this.ctx.state;
    const y = PAGE_Y + this.pageH - 50;
    const x = PAGE_X + 8;
    const w = PAGE_W - 16;
    const claimed = pageClaimed(s, page.id);
    const ready = pageClaimable(s, page);
    const b = BALANCE.collection.pages[page.id];
    this.put(this.add.rectangle(x, y, w, 42, ready ? 0xfbe3a0 : PAPER_DK, 0.8).setOrigin(0, 0).setStrokeStyle(1, ready ? 0xcd6726 : 0xae8a71));
    this.put(createText(this, x + 10, y + 13, claimed ? 'Page complete' : 'Complete the page', PAPER_TEXT.title, 8).setOrigin(0, 0.5));
    const cosmetic = page.cosmetic ? COSMETICS[page.cosmetic] : null;
    const extra = cosmetic ? cosmetic.name : `+${Math.round(b.bonus * 100)}% ${page.bonusName}`;
    let tx = x + 10;
    if (!claimed) {
      if (useArt(this)) this.put(kitImage(this, tx + 5, y + 29, 'icon_diamond').setScale(0.5));
      const d = this.put(createText(this, tx + 13, y + 29, String(b.diamonds), PAPER_TEXT.highlight, 8).setOrigin(0, 0.5));
      tx = d.x + d.width + 8;
    }
    this.put(createText(this, tx, y + 29, claimed && !cosmetic ? `${extra}, for good` : extra, PAPER_TEXT.highlight, 8).setOrigin(0, 0.5));
    const button = (text: string, fn: () => void, primary: boolean): Button => {
      const btn = makeButton(this, x + w - 84, y + 10, 76, 22, text, fn, { style: primary ? 'primary' : 'secondary', textSize: 8 });
      btn.objects.forEach((o) => this.put(o));
      return btn;
    };
    if (cosmetic && claimed) {
      const on = wearsCosmetic(s, page.cosmetic!);
      button(on ? 'Take off' : 'Wear', () => {
        wearCosmetic(s, page.cosmetic!, !on);
        this.ctx.save();
        this.drawPage();
      }, !on);
    } else if (claimed) this.put(stampImage(this, x + w - 26, y + 21).setAngle(-12));
    else button('Claim', () => this.claim(page), true).setEnabled(ready);
  }

  private claim(page: CollectionPage) {
    if (!claimPage(this.ctx.state, page.id)) return;
    this.ctx.save();
    playSfx('giftLegendary');
    this.drawTabs();
    this.drawPage();
    const cx = PAGE_X + PAGE_W / 2;
    for (let i = 0; i < 26; i++) {
      const bit = this.add.rectangle(cx, PAGE_Y + this.pageH - 40, 4, 4, [0xefc65a, page.color, 0xfcf4dc][i % 3]).setDepth(40);
      this.tweens.add({
        targets: bit, x: cx + (Math.random() * 2 - 1) * 150, y: PAGE_Y + 40 + Math.random() * 220, angle: 360, alpha: { from: 1, to: 0 },
        duration: 900 + Math.random() * 500, ease: 'Cubic.easeOut', onComplete: () => bit.destroy(),
      });
    }
  }

  // --- Stamps --------------------------------------------------------------------------------------

  private stopStamps() {
    this.timers.forEach((t) => t.remove());
    this.timers = [];
  }

  /** Stamp the page's new entries in, one after another (quicker when there are many). */
  private runStamps() {
    const page = PAGE_BY_ID[this.page];
    const fresh = this.cells.filter((c) => isNew(this.ctx.state, page.id, c.entry.id));
    const gap = fresh.length > 5 ? STAMP_GAP / 2 : STAMP_GAP;
    this.timers = fresh.map((c, i) => this.time.delayedCall(350 + i * gap, () => this.stamp(page, c)));
  }

  private stamp(page: CollectionPage, cell: Cell) {
    markStamped(this.ctx.state, page.id, cell.entry.id);
    this.ctx.save();
    const { x, y } = cell;
    const s = stampImage(this, x, y + 24).setScale(2.4).setAlpha(0).setAngle(20).setDepth(20);
    this.tweens.add({
      targets: s, scale: 1, alpha: 1, angle: -14, duration: 190, ease: 'Quad.easeIn',
      onComplete: () => {
        playSfx('delivered');
        this.cameras.main.shake(70, 0.003);
        // The picture takes its colors, then the stamp moves to its corner.
        if (this.cells.includes(cell)) {
          this.drawCell(page, cell, true);
          const last = cell.parts[cell.parts.length - 1] as Phaser.GameObjects.Image;
          last.setVisible(false);
          this.time.delayedCall(440, () => last.active && last.setVisible(true));
        }
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * Math.PI * 2;
          const drop = this.add.rectangle(x, y + 24, 2, 2, 0xc4413a).setDepth(19);
          this.tweens.add({ targets: drop, x: x + Math.cos(a) * 30, y: y + 24 + Math.sin(a) * 24, alpha: 0, duration: 380, ease: 'Quad.easeOut', onComplete: () => drop.destroy() });
        }
        this.tweens.add({ targets: s, x: x + 27, y: y + 12, scale: 0.45, delay: 200, duration: 220, ease: 'Sine.easeInOut', onComplete: () => s.destroy() });
      },
    });
    if (pageComplete(this.ctx.state, page) && cell === this.cells.filter((c) => !c.entry.soon).at(-1)) this.info.setText('This page is complete!');
  }
}
