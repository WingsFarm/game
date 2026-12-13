import Phaser from 'phaser';
import { BALANCE } from '../config/balance';
import { TUTORIAL_TEMPLATE } from '../config/orders';
import { RESOURCE_BY_ID } from '../config/resources';
import { SCREEN } from '../config/screens';
import { orderPayout } from '../core/city';
import { canDeliver, cityOpened, cityProgress, declineOrder, deliverOrder, refreshOrders, xpToNext } from '../core/city';
import { orderSlots } from '../core/stats';
import { formatClock, stockOf } from '../core/storage';
import { GameState, OrderState, WorkerState } from '../core/types';
import { ads } from '../platform/ads';
import { createText, UIText } from '../render/text';
import { Button, makeButton } from '../render/ui/Button';
import { icon, nine, PAPER_TEXT, useArt, useProps } from '../render/ui/skin';
import { propImage, propTile } from '../render/views/BuildingShell';
import { ProgressBar } from '../render/views/ProgressBar';
import { WorkerSpot } from '../render/views/WorkerView';
import { COLORS, FOREST_ART, KIND_ICONS, RESOURCE_ICONS, VILLAGE_ART } from '../render/visuals';
import { ScreenScene } from './ScreenScene';
import { VillageCrowd } from '../render/views/VillageCrowd';

const W = SCREEN.width;
const STREET_Y = 172; // ground line of the city street
const BOARD_Y = 186;
const CARD_Y = BOARD_Y + 30;
const CARD_H = 62;
const CARD_GAP = 5;
const CARD_X = 14;
const CARD_W = W - 2 * CARD_X;

/** Back row of the village street (houses peeking over the front row). */
const BACK_Y = STREET_Y - 20;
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
  /** Villagers walking the street (front: on the cobbles; back: the lane behind the front row). */
  private crowd!: VillageCrowd;

  constructor() {
    super('city');
  }

  protected build() {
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
    this.crowd = new VillageCrowd(this, { y: STREET_Y + 10, depth: -5 }, { y: BACK_Y + 4, depth: -7 }, W);
    if (useProps(this)) this.crowd.populate(this.ctx.state.city.level);
    this.buildHeader();
    this.buildBoard();
  }

  protected workerSpot(_w: WorkerState): WorkerSpot | null {
    return null;
  }

  // --- Static scene ---------------------------------------------------------------------------

  /** Static backdrop: hills with scenery trees, the back lane and the cobbled street (all behind the board). */
  private buildStreet() {
    const D = -10;
    this.add.ellipse(80, 128, 320, 90, COLORS.hill).setAlpha(0.55).setDepth(D);
    this.add.ellipse(300, 120, 280, 100, COLORS.hill).setAlpha(0.55).setDepth(D);
    this.add.rectangle(0, 136, W, STREET_Y - 136, COLORS.hill).setOrigin(0, 0).setDepth(D);
    this.add.rectangle(0, STREET_Y, W, SCREEN.view.h - STREET_Y, 0x605d62).setOrigin(0, 0).setDepth(D);
    if (useProps(this)) {
      const far: [number, number][] = [[14, 124], [40, 118], [132, 128], [154, 122], [226, 120], [290, 116], [318, 122], [350, 126]];
      far.forEach(([x, y], i) => propImage(this, x, y, FOREST_ART.scenery[i % 2]).setOrigin(0.5, 1).setDepth(D + 0.1));
      propTile(this, 0, BACK_Y - 6, W, 12, FOREST_ART.grass, D + 0.2);
      propTile(this, 0, STREET_Y - 2, W, 20, VILLAGE_ART.road, D + 3);
    } else {
      this.add.rectangle(0, STREET_Y, W, 10, 0x9e9a92).setOrigin(0, 0).setDepth(D + 3);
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
      const y = lot.back ? BACK_Y : STREET_Y;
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

  private buildBoard() {
    this.add.rectangle(8, BOARD_Y, W - 16, SCREEN.view.h - BOARD_Y - 6, 0x8d5738).setOrigin(0, 0).setStrokeStyle(2, 0x4b261d);
    this.add.rectangle(8, BOARD_Y, W - 16, 24, 0x6b3e27).setOrigin(0, 0);
    createText(this, 16, BOARD_Y + 12, 'ORDERS', '#f3e2bd').setOrigin(0, 0.5);
    this.hint = createText(this, 76, BOARD_Y + 12, '', '#efc65a', 8).setOrigin(0, 0.5);
    this.refreshBtn = makeButton(this, W - 112, BOARD_Y + 3, 98, 18, 'New orders', () => this.adRefresh(), { style: 'secondary', textSize: 8 });
  }

  // --- Cards ----------------------------------------------------------------------------------

  private rebuildCards(state: GameState) {
    for (const c of this.cards) c.objects.forEach((o) => o.destroy());
    for (const e of this.empties) e.objects.forEach((o) => o.destroy());
    this.cards = [];
    this.empties = [];
    const slots = orderSlots(state);
    state.city.orders.forEach((o, i) => this.cards.push(this.makeCard(o, CARD_Y + i * (CARD_H + CARD_GAP))));
    for (let i = state.city.orders.length; i < slots; i++) {
      const y = CARD_Y + i * (CARD_H + CARD_GAP);
      const bg = this.add.rectangle(CARD_X, y, CARD_W, CARD_H, 0x000000, 0.18).setOrigin(0, 0).setStrokeStyle(1, 0xf3e2bd, 0.4);
      const text = createText(this, W / 2, y + CARD_H / 2, '', '#f3e2bd', 8).setOrigin(0.5, 0.5);
      this.empties.push({ objects: [bg, text], text });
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
    objects.push(bg);
    objects.push(createText(this, CARD_X + 10, y + 11, o.customer, ink.title).setOrigin(0, 0.5));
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
    const rewardText = createText(this, CARD_X + 27, y + 49, `${orderPayout(this.ctx.state, o)}   +${o.xp} rep`, ink.highlight, 8).setOrigin(0, 0.5);
    objects.push(rewardText);
    if (o.diamonds) {
      // Special order: diamonds on top of the coins.
      const gx = rewardText.x + rewardText.width + 12;
      if (this.art) objects.push(icon(this, gx, y + 49, 'icon_diamond'));
      else objects.push(this.add.rectangle(gx, y + 49, 6, 6, 0x4f9de0).setAngle(45));
      objects.push(createText(this, gx + 9, y + 49, `+${o.diamonds}`, ink.highlight, 8).setOrigin(0, 0.5));
    }
    const deliver = makeButton(this, CARD_X + CARD_W - 86, y + 28, 78, 24, 'Deliver', () => this.deliver(o.id), { style: 'primary' });
    objects.push(...deliver.objects);
    if (o.template !== TUTORIAL_TEMPLATE) {
      const decline = this.art
        ? makeButton(this, CARD_X + CARD_W - 112, y + 30, 20, 20, '', () => this.decline(o.id), { style: 'secondary', icon: 'icon_close' })
        : makeButton(this, CARD_X + CARD_W - 114, y + 30, 22, 20, 'X', () => this.decline(o.id), { style: 'secondary' });
      objects.push(...decline.objects);
    }
    return { orderId: o.id, objects, items, timer, deliver };
  }

  // --- Actions --------------------------------------------------------------------------------

  private deliver(id: number) {
    const { state } = this.ctx;
    const o = state.city.orders.find((x) => x.id === id);
    if (!o || !deliverOrder(state, id)) return;
    this.ctx.save();
    const card = this.cards.find((c) => c.orderId === id);
    const y = card ? (card.timer.y as number) + 20 : CARD_Y;
    const pop = createText(this, W / 2, y, `+${o.reward} coins  +${o.xp} rep`, '#efc65a').setOrigin(0.5, 0.5).setDepth(20);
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
    if (city.unseen) cityOpened(state); // orders arriving while the screen is open are seen
    const key = city.orders.map((o) => o.id).join(',') + '|' + orderSlots(state);
    if (key !== this.cardsKey) {
      this.cardsKey = key;
      this.rebuildCards(state);
    }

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
      this.hint.setText(ready ? 'Tap Deliver!' : 'Wait for the chair in the Warehouse');
      this.hint.setAlpha(ready ? 0.55 + 0.45 * Math.abs(Math.sin(this.time.now / 300)) : 1);
    } else this.hint.setText('');

    const cd = city.refreshIn;
    this.refreshBtn.label.setText(this.refreshing ? 'Watching ad...' : cd > 0 ? `New in ${formatClock(cd)}` : 'New orders (ad)');
    this.refreshBtn.setEnabled(!this.refreshing && cd <= 0 && running);
  }
}

/** Placeholder Map screen (unlocks at City level BALANCE.city.mapUnlockLevel). */
export class RegionScene extends ScreenScene {
  constructor() {
    super('region');
  }

  protected build() {
    this.add.rectangle(0, 0, W, SCREEN.view.h, 0x7fae6a).setOrigin(0, 0);
    createText(this, W / 2, SCREEN.view.h / 2 - 10, 'The region map is coming soon', '#21101b').setOrigin(0.5, 0.5);
    createText(this, W / 2, SCREEN.view.h / 2 + 8, `(unlocked at village level ${BALANCE.city.mapUnlockLevel})`, '#21101b', 8).setOrigin(0.5, 0.5);
  }

  protected refresh() {}

  protected workerSpot(_w: WorkerState): WorkerSpot | null {
    return null;
  }
}
