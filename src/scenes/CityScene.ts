import { formatNum } from '../core/format';
import { WorldSky } from '../render/views/WorldSky';
import { anchor } from '../render/anchors';
import Phaser from 'phaser';
import { BALANCE } from '../config/balance';
import { TUTORIAL_TEMPLATE } from '../config/orders';
import { RESOURCE_BY_ID } from '../config/resources';
import { SCREEN } from '../config/screens';
import { orderPayout } from '../core/city';
import { canDeliver, cityOpened, cityProgress, declineOrder, deliverOrder, refreshOrders, xpToNext } from '../core/city';
import { bigPayout, bigProgress, canDeliverBig, deliverBig } from '../core/bigOrder';
import { GEAR_BY_ID } from '../config/gear';
import { orderSlots } from '../core/stats';
import { formatClock, stockOf } from '../core/storage';
import { GameState, OrderState, WorkerState } from '../core/types';
import { ads } from '../platform/ads';
import { createText, UIText } from '../render/text';
import { Button, makeButton } from '../render/ui/Button';
import { icon, nine, PAPER_TEXT, useArt, useProps } from '../render/ui/skin';
import { propImage, propTile } from '../render/views/BuildingShell';
import { resIcon, timeLeft } from '../render/views/DailyCards';
import { ProgressBar } from '../render/views/ProgressBar';
import { WorkerSpot } from '../render/views/WorkerView';
import { COLORS, FOREST_ART, KIND_ICONS, RESOURCE_ICONS, VILLAGE_ART } from '../render/visuals';
import { ScreenScene } from './ScreenScene';
import { VillageCrowd } from '../render/views/VillageCrowd';

const W = SCREEN.width;
/** Street ground line the village art was laid out for; the street moves down on taller views. */
const DESIGN_STREET_Y = 172;
const CARD_H = 62;
const CARD_GAP = 6; // even: keeps the board on whole render pixels
/** The Big Order's note, above the other orders. */
const BIG_H = 100;
const CARD_X = 16;
const CARD_W = W - 2 * CARD_X;
/** Notice board: header strip above the cards, frame around them. */
const BOARD_HEAD = 30;
const BOARD_PAD = 8;
/** The street block (sky, hills, houses, road) gets at most this share of the view. */
const STREET_SHARE = 0.5;

/**
 * The village grows with the City level: each lot shows the building of the highest stage reached
 * (minLevel, VILLAGE_ART key). Front lots stand on the street, back lots behind them.
 */
const VILLAGE_LOTS: { x: number; back?: boolean; stages: [number, string][] }[] = [
  { x: 60, back: true, stages: [[2, 'cottageRed']] },
  { x: 250, back: true, stages: [[5, 'townhall']] },
  { x: 330, back: true, stages: [[3, 'cottage']] },
  { x: 196, back: true, stages: [[1, 'tree']] },
  { x: 30, stages: [[1, 'cottage'], [4, 'houseStone']] },
  { x: 80, stages: [[1, 'tree'], [2, 'stallA']] },
  { x: 118, stages: [[1, 'well']] },
  { x: 166, stages: [[1, 'tree'], [3, 'church']] },
  { x: 222, stages: [[1, 'lamp'], [3, 'stallB']] },
  { x: 276, stages: [[1, 'cottageRed'], [4, 'inn']] },
  { x: 334, stages: [[1, 'tree'], [2, 'bakery']] },
  { x: 100, stages: [[5, 'lamp']] },
  { x: 248, stages: [[6, 'lamp']] },
];
/** What the place is called at a City level. */
export const villageName = (level: number) => (level <= 2 ? 'Hamlet' : level <= 4 ? 'Village' : 'Market Town');

/** Which Big Order is on the board ('' = none). */
const bigKey = (s: GameState) => (s.city.big ? `${s.city.bigDay}:${s.city.big.template}` : '');

interface Card {
  orderId: number;
  objects: Phaser.GameObjects.GameObject[];
  items: { res: string; qty: number; text: UIText }[];
  timer: UIText;
  deliver: Button;
}

/**
 * City: a side-view street with the Orders Board. Each order card lists what's wanted (have/need),
 * the reward (coins + reputation) and the deadline, with Deliver / Decline. Reputation level and
 * progress sit at the top. Logic is in core/city.ts.
 */
export class CityScene extends ScreenScene {
  private art = false;
  private levelText!: UIText;
  private xpText!: UIText;
  private bar!: ProgressBar;
  private hint!: UIText;
  private refreshBtn!: Button;
  private refreshing = false;
  private cards: Card[] = [];
  private empties: { objects: Phaser.GameObjects.GameObject[]; text: UIText }[] = [];
  private cardsKey = '';
  /** Village street objects, rebuilt when the City level changes. */
  private street: Phaser.GameObjects.GameObject[] = [];
  private streetLevel = 0;
  /** Layout, from the view height and the number of order slots (see layout()). */
  private streetY = DESIGN_STREET_Y;
  private backY = DESIGN_STREET_Y - 20;
  private boardY = DESIGN_STREET_Y + 14;
  private cardY = DESIGN_STREET_Y + 44;
  private slots = 0;
  /** The Big Order the board was laid out for (its window + title), '' = none, and its live parts. */
  private bigKey = '';
  private big: { items: UIText[]; timer: UIText; bar: ProgressBar; deliver: Button; hint: UIText } | null = null;
  /** Villagers walking the street (front: on the cobbles; back: the lane behind the front row). */
  private crowd!: VillageCrowd;

  constructor() {
    super('city');
  }

  protected build() {
    this.layout();
    this.art = useArt(this);
    this.cards = [];
    this.empties = [];
    this.cardsKey = '';
    this.street = [];
    this.streetLevel = 0;
    this.refreshing = false;
    cityOpened(this.ctx.state);
    this.ctx.save();
    this.buildStreet();
    // Lanes: the cobbles, the lane behind the front row, and the green (if there is room for one).
    const greenH = this.boardY - (this.streetY + 18);
    const green = greenH >= 40 ? { y: this.streetY + 18 + Math.round(greenH * 0.55), depth: -4 } : undefined;
    this.crowd = new VillageCrowd(this, { y: this.streetY + 10, depth: -5 }, { y: this.backY + 4, depth: -7 }, W, green);
    if (useProps(this)) this.crowd.populate(this.ctx.state.city.level);
    this.buildHeader();
    this.buildBoard();
    this.buildBig();
  }

  create() {
    super.create();
    this.cameras.main.scrollY = -1e6; // a long board scrolls; start at the top (the bounds clamp it)
  }

  /**
   * Notice board at the bottom, sized to its order slots; the street block (village, sky) fills the
   * rest, up to STREET_SHARE of the view, with a village green between the road and the board. If
   * the board doesn't fit, the screen scrolls.
   */
  private layout() {
    this.slots = orderSlots(this.ctx.state);
    this.bigKey = bigKey(this.ctx.state);
    const bigH = this.bigKey ? BIG_H + CARD_GAP : 0;
    const viewH = SCREEN.view.h;
    const boardH = BOARD_HEAD + bigH + this.slots * (CARD_H + CARD_GAP) + BOARD_PAD;
    this.worldH = Math.max(viewH, DESIGN_STREET_Y + 14 + boardH + 8);
    const boardY = this.worldH - 8 - boardH;
    // Even, so tiles start on a whole render pixel (RES 1.5) and don't bleed at their seams.
    this.streetY = Math.max(DESIGN_STREET_Y, Math.min(boardY - 14, Math.floor((viewH * STREET_SHARE) / 2) * 2));
    this.backY = this.streetY - 20;
    this.boardY = boardY;
    this.cardY = boardY + BOARD_HEAD + bigH;
  }

  protected workerSpot(_w: WorkerState): WorkerSpot | null {
    return null;
  }

  // --- Static scene ---------------------------------------------------------------------------

  /** Static backdrop: hills with scenery trees, the back lane and the cobbled street (all behind the board). */
  private buildStreet() {
    const D = -10;
    const dy = this.streetY - DESIGN_STREET_Y;
    const roadB = this.streetY + 18;
    this.add.ellipse(80, 128 + dy, 320, 90, COLORS.hill).setAlpha(0.55).setDepth(D);
    this.add.ellipse(300, 120 + dy, 280, 100, COLORS.hill).setAlpha(0.55).setDepth(D);
    this.add.rectangle(0, 136 + dy, W, this.streetY - 136 - dy, COLORS.hill).setOrigin(0, 0).setDepth(D);
    // The village green under the road, down to the bottom (the notice board stands on it).
    this.add.rectangle(0, this.streetY, W, this.worldH - this.streetY, COLORS.meadow).setOrigin(0, 0).setDepth(D);
    // Sky, light and weather from the global day / weather state (same look as Base): light over the
    // street block, rain down to the notice board (both behind the board and the header).
    const skyClouds: Phaser.GameObjects.Image[] = [];
    this.worldSky = new WorldSky(this, this.ctx, {
      top: this.viewTop(),
      horizon: 120 + dy,
      landBottom: this.worldH,
      rainBottom: this.boardY,
      skyDepth: D - 1,
      lightDepth: D + 3.5,
      rainDepth: D + 3.6,
      clouds: skyClouds,
    });
    if (useProps(this)) {
      // Clouds in the sky above the header.
      const sky = this.streetY - 60;
      const clouds: [number, number, number][] = [[70, 0.45, 0], [250, 0.3, 1], [320, 0.62, 0]];
      clouds.forEach(([x, f, k], i) => {
        if (sky < 70) return;
        const c = propImage(this, x, Math.round(44 + (sky - 44) * f), FOREST_ART.clouds[k]).setDepth(D);
        skyClouds.push(c);
        this.tweens.add({ targets: c, x: x + 16, duration: 9000 + i * 1700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      });
      const far: [number, number][] = [[14, 124], [40, 118], [132, 128], [154, 122], [226, 120], [290, 116], [318, 122], [350, 126]];
      far.forEach(([x, y], i) => propImage(this, x, y + dy, FOREST_ART.scenery[i % 2]).setOrigin(0.5, 1).setDepth(D + 0.1));
      propTile(this, 0, this.backY - 6, W, 12, FOREST_ART.grass, D + 0.2);
      propTile(this, 0, roadB, W, this.worldH - roadB, FOREST_ART.meadow, D + 0.5);
      propTile(this, 0, this.streetY - 2, W, 20, VILLAGE_ART.road, D + 3);
      // A few flowers and tufts on the green, clear of the board's posts.
      const greenH = this.boardY - roadB;
      if (greenH >= 30) {
        const decor: [number, number, string][] = [[24, 0.4, 'flowers'], [98, 0.75, 'tuft'], [196, 0.3, 'tuft'], [262, 0.7, 'flowers'], [340, 0.45, 'tuft'], [150, 0.85, 'rock']];
        decor.forEach(([x, f, k]) => propImage(this, x, Math.round(roadB + 6 + (greenH - 14) * f), FOREST_ART.decor[k]).setOrigin(0.5, 1).setDepth(D + 0.6));
      }
    } else {
      this.add.rectangle(0, this.streetY, W, 10, 0x9e9a92).setOrigin(0, 0).setDepth(D + 3);
    }
    this.buildVillage(this.ctx.state.city.level);
  }

  /** The buildings of the current City level; new ones pop in when the level goes up. */
  private buildVillage(level: number) {
    const grew = this.streetLevel > 0 && level > this.streetLevel;
    const before = new Map<number, string>();
    if (grew) VILLAGE_LOTS.forEach((lot, i) => before.set(i, this.lotFrame(lot, this.streetLevel) ?? ''));
    this.street.forEach((o) => o.destroy());
    this.street = [];
    this.streetLevel = level;
    const props = useProps(this);
    VILLAGE_LOTS.forEach((lot, i) => {
      const key = this.lotFrame(lot, level);
      if (!key) return;
      const y = lot.back ? this.backY : this.streetY;
      const depth = (lot.back ? -8 : -6) + i * 0.01;
      const obj = props
        ? propImage(this, lot.x, y + 1, VILLAGE_ART[key]).setOrigin(0.5, 1).setDepth(depth)
        : this.add.rectangle(lot.x, y, 30, 30, 0xc98d6b).setOrigin(0.5, 1).setStrokeStyle(1, 0x21101b).setDepth(depth);
      this.street.push(obj);
      if (grew && before.get(i) !== key) {
        const s = obj.scaleX;
        obj.setScale(s * 0.6);
        this.tweens.add({ targets: obj, scaleX: s, scaleY: s, duration: 500, ease: 'Back.easeOut' });
      }
    });
  }

  private lotFrame(lot: (typeof VILLAGE_LOTS)[number], level: number): string | null {
    let key: string | null = null;
    for (const [min, k] of lot.stages) if (level >= min) key = k;
    return key;
  }

  /** City level, progress bar and reputation, top left (the HUD's Upgrades button sits top right). */
  private buildHeader() {
    const w = 258;
    if (this.art) nine(this, 6, 6, w, 34, 'ui_panel_popup').setDepth(10);
    else this.add.rectangle(6, 6, w, 34, COLORS.uiChip).setOrigin(0, 0).setDepth(10);
    if (this.art) icon(this, 22, 23, 'icon_nav_city').setDepth(11);
    this.levelText = createText(this, 36, 16, '', this.art ? PAPER_TEXT.title : '#ffffff').setOrigin(0, 0.5).setDepth(11);
    this.xpText = createText(this, w - 2, 16, '', this.art ? PAPER_TEXT.body : COLORS.muted, 8).setOrigin(1, 0.5).setDepth(11);
    this.bar = new ProgressBar(this, w - 44, 4, 'grow');
  }

  /** Wooden notice board on two posts: a plank face, a dark frame and a header strip. */
  private buildBoard() {
    const y = this.boardY;
    const h = this.worldH - 8 - y;
    const g = this.add.graphics().setDepth(-1);
    // Posts down into the green (visible below the board when it's short).
    for (const px of [40, W - 48]) {
      g.fillStyle(0x4b261d, 1).fillRect(px - 1, y - 6, 10, this.worldH - y + 6);
      g.fillStyle(0x8d5738, 1).fillRect(px + 1, y - 6, 6, this.worldH - y + 6);
    }
    if (useProps(this)) propTile(this, 10, y + 2, W - 20, h - 4, 'prop_wall_planks', -0.9).setTint(0xd8b08c);
    else this.add.rectangle(10, y, W - 20, h, 0x8d5738).setOrigin(0, 0).setDepth(-0.9);
    const f = this.add.graphics().setDepth(-0.8);
    f.lineStyle(4, 0x4b261d, 1).strokeRect(8, y, W - 16, h);
    f.lineStyle(2, 0xa8703c, 1).strokeRect(11, y + 3, W - 22, h - 6);
    f.fillStyle(0x4b261d, 1).fillRect(6, y - 3, W - 12, BOARD_HEAD - 4);
    f.fillStyle(0x6b3e27, 1).fillRect(8, y - 1, W - 16, BOARD_HEAD - 8);
    createText(this, 18, y + 11, 'ORDERS', '#f3e2bd').setOrigin(0, 0.5);
    this.hint = createText(this, 78, y + 11, '', '#efc65a', 8).setOrigin(0, 0.5);
    this.refreshBtn = makeButton(this, W - 114, y + 1, 100, 20, 'New orders', () => this.adRefresh(), { style: 'secondary', textSize: 8 });
  }

  /** A red pin at the top of a note. */
  private pin(x: number, y: number): Phaser.GameObjects.GameObject {
    const g = this.add.graphics().setDepth(2);
    g.fillStyle(0x21101b, 0.35).fillCircle(x + 1, y + 2, 3);
    g.fillStyle(0xb3261e, 1).fillCircle(x, y, 3);
    g.fillStyle(0xf3a08a, 1).fillRect(x - 1.5, y - 1.5, 1.5, 1.5);
    return g;
  }

  // --- Cards ----------------------------------------------------------------------------------

  private rebuildCards(state: GameState) {
    for (const c of this.cards) c.objects.forEach((o) => o.destroy());
    for (const e of this.empties) e.objects.forEach((o) => o.destroy());
    this.cards = [];
    this.empties = [];
    const slots = orderSlots(state);
    state.city.orders.forEach((o, i) => this.cards.push(this.makeCard(o, this.cardY + i * (CARD_H + CARD_GAP))));
    for (let i = state.city.orders.length; i < slots; i++) {
      // Empty slot: a faded blank note, still pinned, saying when the next customer comes.
      const y = this.cardY + i * (CARD_H + CARD_GAP);
      const bg = this.art
        ? nine(this, CARD_X, y, CARD_W, CARD_H, 'ui_panel_popup').setAlpha(0.45)
        : this.add.rectangle(CARD_X, y, CARD_W, CARD_H, 0xf3e2bd, 0.3).setOrigin(0, 0);
      const text = createText(this, W / 2, y + CARD_H / 2, '', this.art ? PAPER_TEXT.title : '#f3e2bd', 8).setOrigin(0.5, 0.5).setAlpha(0.8);
      this.empties.push({ objects: [bg, text, this.pin(W / 2, y + 3)], text });
    }
  }

  private itemIcon(x: number, y: number, res: string): Phaser.GameObjects.GameObject {
    if (this.art) return icon(this, x, y, RESOURCE_ICONS[res] ?? KIND_ICONS[RESOURCE_BY_ID[res]?.kind] ?? 'icon_chair');
    return this.add.rectangle(x, y, 9, 9, RESOURCE_BY_ID[res]?.color ?? 0xffffff);
  }

  private makeCard(o: OrderState, y: number): Card {
    const ink = this.art ? PAPER_TEXT : { title: '#ffffff', body: COLORS.muted, highlight: '#f2c94c' };
    const objects: Phaser.GameObjects.GameObject[] = [];
    const bg = this.art ? nine(this, CARD_X, y, CARD_W, CARD_H, 'ui_panel_popup') : this.add.rectangle(CARD_X, y, CARD_W, CARD_H, COLORS.uiChip).setOrigin(0, 0);
    objects.push(bg, this.pin(W / 2, y + 3));
    const customer = createText(this, CARD_X + 10, y + 11, o.customer, ink.title).setOrigin(0, 0.5);
    objects.push(customer);
    if (o.stretch) {
      // Stretch order: a bit more than the crew makes in time, for a bigger reward. Clearly marked.
      // Background first so the text draws on top; sized once the text is measured.
      const bg = this.add.rectangle(customer.x + customer.width + 6, y + 5, 10, 12, 0xd9653a).setOrigin(0, 0).setStrokeStyle(1, 0x21101b);
      const tag = createText(this, bg.x + 3, y + 11, `STRETCH: tough, pays x${BALANCE.city.stretch.reward}`, '#2b1d22', 8).setOrigin(0, 0.5);
      bg.setSize(tag.width + 6, 12);
      objects.push(bg, tag);
    }
    const timer = createText(this, CARD_X + CARD_W - 10, y + 11, '', ink.body, 8).setOrigin(1, 0.5);
    objects.push(timer);
    const items = o.items.map((it, i) => {
      const x = CARD_X + 16 + i * 62;
      objects.push(this.itemIcon(x, y + 31, it.res));
      const text = createText(this, x + 11, y + 31, '', ink.title, 8).setOrigin(0, 0.5);
      objects.push(text);
      return { res: it.res, qty: it.qty, text };
    });
    // Reward: coins + reputation.
    if (this.art) objects.push(icon(this, CARD_X + 16, y + 49, 'icon_coins'));
    else objects.push(this.add.circle(CARD_X + 16, y + 49, 4, COLORS.coin));
    const rewardText = createText(this, CARD_X + 27, y + 49, `${formatNum(orderPayout(this.ctx.state, o))}   +${formatNum(o.xp)} rep`, ink.highlight, 8).setOrigin(0, 0.5);
    objects.push(rewardText);
    if (o.diamonds) {
      // Special order: diamonds on top of the coins.
      const gx = rewardText.x + rewardText.width + 12;
      if (this.art) objects.push(icon(this, gx, y + 49, 'icon_diamond'));
      else objects.push(this.add.rectangle(gx, y + 49, 6, 6, 0x4f9de0).setAngle(45));
      objects.push(createText(this, gx + 9, y + 49, `+${o.diamonds}`, ink.highlight, 8).setOrigin(0, 0.5));
    }
    const deliver = makeButton(this, CARD_X + CARD_W - 86, y + 28, 78, 24, 'Deliver', () => this.deliver(o.id), { style: 'primary' });
    if (o.template === TUTORIAL_TEMPLATE) anchor('city:deliver', deliver.bg);
    objects.push(...deliver.objects);
    if (o.template !== TUTORIAL_TEMPLATE) {
      const decline = this.art
        ? makeButton(this, CARD_X + CARD_W - 118, y + 28, 26, 24, '', () => this.decline(o.id), { style: 'secondary', icon: 'icon_close' })
        : makeButton(this, CARD_X + CARD_W - 118, y + 28, 26, 24, 'X', () => this.decline(o.id), { style: 'secondary' });
      objects.push(...decline.objects);
    }
    return { orderId: o.id, objects, items, timer, deliver };
  }

  /**
   * The Big Order: a larger note in a gold frame, with what's delivered so far per item, a progress bar,
   * the reward (paid when it's complete) and Deliver (whatever is in stock; then it collects by itself).
   */
  private buildBig() {
    this.big = null;
    const o = this.ctx.state.city.big;
    if (!o) return;
    const y = this.boardY + BOARD_HEAD;
    const ink = this.art ? PAPER_TEXT : { title: '#ffffff', body: COLORS.muted, highlight: '#f2c94c' };
    this.add.rectangle(CARD_X - 2, y - 2, CARD_W + 4, BIG_H + 4, 0xefc65a).setOrigin(0, 0).setStrokeStyle(1, 0x21101b);
    if (this.art) nine(this, CARD_X, y, CARD_W, BIG_H, 'ui_panel_popup');
    else this.add.rectangle(CARD_X, y, CARD_W, BIG_H, COLORS.uiChip).setOrigin(0, 0);
    const tag = this.add.rectangle(CARD_X + 10, y + 8, 10, 13, 0xefc65a).setOrigin(0, 0).setStrokeStyle(1, 0x21101b);
    const tagText = createText(this, CARD_X + 14, y + 14, 'BIG ORDER', '#2b1d22', 8).setOrigin(0, 0.5);
    tag.setSize(tagText.width + 8, 13);
    createText(this, CARD_X + 24 + tagText.width, y + 14, o.title, ink.title).setOrigin(0, 0.5);
    const timer = createText(this, CARD_X + CARD_W - 10, y + 14, '', ink.body, 8).setOrigin(1, 0.5);
    const items = o.items.map((it, i) => {
      const x = CARD_X + 18 + i * 112;
      resIcon(this, x, y + 34, it.res);
      return createText(this, x + 12, y + 34, '', ink.title, 8).setOrigin(0, 0.5);
    });
    const bar = new ProgressBar(this, CARD_W - 24, 4, 'grow');
    // Reward: coins + reputation + diamonds or a rare item.
    if (this.art) icon(this, CARD_X + 18, y + 66, 'icon_coins');
    else this.add.circle(CARD_X + 18, y + 66, 4, COLORS.coin);
    const coins = createText(this, CARD_X + 30, y + 66, `${formatNum(bigPayout(this.ctx.state, o))}  +${o.xp} rep`, ink.highlight, 8).setOrigin(0, 0.5);
    const gx = coins.x + coins.width + 14;
    if (o.gear) createText(this, gx - 8, y + 66, `+ ${GEAR_BY_ID[o.gear]?.name ?? 'rare item'}`, '#3b6a90', 8).setOrigin(0, 0.5);
    else if (o.diamonds) {
      if (this.art) icon(this, gx, y + 66, 'icon_diamond');
      else this.add.rectangle(gx, y + 66, 6, 6, 0x4f9de0).setAngle(45);
      createText(this, gx + 10, y + 66, `+${o.diamonds}`, ink.highlight, 8).setOrigin(0, 0.5);
    }
    const hint = createText(this, CARD_X + 12, y + 85, '', ink.body, 8).setOrigin(0, 0.5);
    const deliver = makeButton(this, CARD_X + CARD_W - 88, y + 68, 78, 24, 'Deliver', () => this.deliverBig(), { style: 'primary' });
    this.big = { items, timer, bar, deliver, hint };
  }

  private deliverBig() {
    const n = deliverBig(this.ctx.state);
    if (n <= 0) return;
    this.ctx.save();
    const y = this.boardY + BOARD_HEAD + 46;
    const pop = createText(this, W / 2, y, `+${n} delivered`, '#3e6e34').setOrigin(0.5, 0.5).setDepth(20);
    this.tweens.add({ targets: pop, y: y - 26, alpha: 0, duration: 1200, ease: 'Quad.easeOut', onComplete: () => pop.destroy() });
  }

  private refreshBig(state: GameState) {
    const o = state.city.big;
    if (!o || !this.big) return;
    o.items.forEach((it, i) => {
      this.big!.items[i].setText(`${it.got}/${it.qty} ${RESOURCE_BY_ID[it.res]?.name ?? it.res}`);
      this.big!.items[i].setColor(it.got >= it.qty ? '#3e6e34' : this.art ? PAPER_TEXT.title : '#ffffff');
    });
    this.big.timer.setText(timeLeft(o)).setColor(o.left < 3600 ? '#b3261e' : this.art ? PAPER_TEXT.body : COLORS.muted);
    this.big.bar.update(W / 2, this.boardY + BOARD_HEAD + 48, bigProgress(o), true, 1, 'grow');
    this.big.hint.setText(o.started ? 'New goods go here first' : 'Deliver bit by bit, paid when full');
    this.big.deliver.setEnabled(canDeliverBig(state));
  }

  // --- Actions --------------------------------------------------------------------------------

  private deliver(id: number) {
    const { state } = this.ctx;
    const o = state.city.orders.find((x) => x.id === id);
    if (!o || !deliverOrder(state, id)) return;
    this.ctx.save();
    const card = this.cards.find((c) => c.orderId === id);
    const y = card ? (card.timer.y as number) + 20 : this.cardY;
    const pop = createText(this, W / 2, y, `+${formatNum(o.reward)} coins  +${formatNum(o.xp)} rep`, '#efc65a').setOrigin(0.5, 0.5).setDepth(20);
    this.tweens.add({ targets: pop, y: y - 30, alpha: 0, duration: 1300, ease: 'Quad.easeOut', onComplete: () => pop.destroy() });
  }

  private decline(id: number) {
    if (declineOrder(this.ctx.state, id)) this.ctx.save();
  }

  private adRefresh() {
    if (this.refreshing || this.ctx.state.city.refreshIn > 0) return;
    this.refreshing = true;
    ads.showRewarded('orders_refresh').then((ok) => {
      this.refreshing = false;
      if (ok && refreshOrders(this.ctx.state)) this.ctx.save();
    });
  }

  // --- Per frame ------------------------------------------------------------------------------

  update(time: number, deltaMs: number) {
    super.update(time, deltaMs);
    if (useProps(this)) this.crowd.update(Math.min(deltaMs, 100) / 1000, this.ctx.state.city.level);
  }

  protected refresh() {
    const { state } = this.ctx;
    const city = state.city;
    if (orderSlots(state) !== this.slots || bigKey(state) !== this.bigKey) {
      this.scene.restart(); // the board grew, or the Big Order came or went: lay the screen out again
      return;
    }
    if (city.unseen) cityOpened(state); // orders arriving while the screen is open are seen
    const key = city.orders.map((o) => o.id).join(',') + '|' + orderSlots(state);
    if (key !== this.cardsKey) {
      this.cardsKey = key;
      this.rebuildCards(state);
    }

    this.refreshBig(state);
    if (city.level !== this.streetLevel) this.buildVillage(city.level);
    this.levelText.setText(`${villageName(city.level)}  Lv ${city.level}`);
    this.xpText.setText(`${city.xp}/${xpToNext(city.level)} rep`);
    this.bar.update(36 + (258 - 44) / 2, 27, cityProgress(state), true, 11, 'grow');

    for (const c of this.cards) {
      const o = city.orders.find((x) => x.id === c.orderId);
      if (!o) continue;
      for (const it of c.items) {
        const have = stockOf(state, it.res);
        it.text.setText(`${Math.min(have, it.qty)}/${it.qty} ${RESOURCE_BY_ID[it.res]?.name ?? it.res}`);
        it.text.setColor(have >= it.qty ? '#3e6e34' : this.art ? PAPER_TEXT.title : '#ffffff');
      }
      c.timer.setText(o.deadline ? formatClock(Math.max(0, o.left)) : 'no rush');
      c.timer.setColor(o.deadline && o.left < 30 ? '#b3261e' : this.art ? PAPER_TEXT.body : COLORS.muted);
      c.deliver.setEnabled(canDeliver(state, o));
    }

    const running = state.tutorial.step === 'explain' || state.tutorial.step === 'done';
    for (const e of this.empties)
      e.text.setText(running ? `New order in ${formatClock(Math.max(0, city.nextOrderIn))}` : 'More customers after the first order');

    // Tutorial hint on the board header.
    const tut = city.orders.find((o) => o.template === TUTORIAL_TEMPLATE);
    if (state.tutorial.step === 'deliver' && tut) {
      const ready = canDeliver(state, tut);
      const what = RESOURCE_BY_ID[tut.items[0].res]?.name ?? 'it';
      this.hint.setText(ready ? 'Tap Deliver!' : `Get ${tut.items[0].qty} ${what} into the Warehouse`);
      this.hint.setAlpha(ready ? 0.55 + 0.45 * Math.abs(Math.sin(this.time.now / 300)) : 1);
    } else this.hint.setText('');

    const cd = city.refreshIn;
    this.refreshBtn.label.setText(this.refreshing ? 'Watching ad...' : cd > 0 ? `New in ${formatClock(cd)}` : 'New orders (ad)');
    this.refreshBtn.setEnabled(!this.refreshing && cd <= 0 && running);
    this.refreshBtn.setVisible(running);
  }
}

/** Placeholder Map screen (unlocks at City level BALANCE.city.mapUnlockLevel). */
export class RegionScene extends ScreenScene {
  constructor() {
    super('region');
  }

  protected build() {
    this.worldH = SCREEN.view.h;
    this.add.rectangle(0, 0, W, SCREEN.view.h, 0x7fae6a).setOrigin(0, 0);
    createText(this, W / 2, SCREEN.view.h / 2 - 10, 'The region map is coming soon', '#21101b').setOrigin(0.5, 0.5);
    createText(this, W / 2, SCREEN.view.h / 2 + 8, `(unlocked at village level ${BALANCE.city.mapUnlockLevel})`, '#21101b', 8).setOrigin(0.5, 0.5);
  }

  protected refresh() {}

  protected workerSpot(_w: WorkerState): WorkerSpot | null {
    return null;
  }
}
