import Phaser from 'phaser';
import { BALANCE } from '../config/balance';
import { TUTORIAL_TEMPLATE } from '../config/orders';
import { RESOURCE_BY_ID } from '../config/resources';
import { SCREEN } from '../config/screens';
import { canDeliver, cityOpened, cityProgress, declineOrder, deliverOrder, refreshOrders, xpToNext } from '../core/city';
import { orderSlots } from '../core/stats';
import { formatClock, stockOf } from '../core/storage';
import { GameState, OrderState, WorkerState } from '../core/types';
import { ads } from '../platform/ads';
import { createText, UIText } from '../render/text';
import { Button, makeButton } from '../render/ui/Button';
import { icon, nine, PAPER_TEXT, useArt } from '../render/ui/skin';
import { ProgressBar } from '../render/views/ProgressBar';
import { WorkerSpot } from '../render/views/WorkerView';
import { COLORS, KIND_ICONS, RESOURCE_ICONS } from '../render/visuals';
import { ScreenScene } from './ScreenScene';

const W = SCREEN.width;
const STREET_Y = 172; // ground line of the city street
const BOARD_Y = 186;
const CARD_Y = BOARD_Y + 30;
const CARD_H = 62;
const CARD_GAP = 5;
const CARD_X = 14;
const CARD_W = W - 2 * CARD_X;

/** Placeholder skyline: x, width, height, wall color (side view, same perspective as Base). */
const CITY_BLOCKS: [number, number, number, number][] = [
  [0, 46, 70, 0xb9a48a], [44, 38, 104, 0x9c8a7a], [80, 54, 62, 0xc98d6b], [132, 40, 120, 0x8f9aa6], [170, 60, 84, 0xb07a5a],
  [228, 36, 110, 0xa39282], [262, 50, 66, 0xc4a57c], [310, 50, 96, 0x93857a],
];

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

  constructor() {
    super('city');
  }

  protected build() {
    this.art = useArt(this);
    this.cards = [];
    this.empties = [];
    this.cardsKey = '';
    this.refreshing = false;
    cityOpened(this.ctx.state);
    this.ctx.save();
    this.buildStreet();
    this.buildHeader();
    this.buildBoard();
  }

  protected workerSpot(_w: WorkerState): WorkerSpot | null {
    return null;
  }

  // --- Static scene ---------------------------------------------------------------------------

  private buildStreet() {
    // Far towers, then the street blocks with windows, then the pavement.
    for (let i = 0; i < 9; i++) this.add.rectangle(i * 42 - 6, STREET_Y - 40, 30, 90 + ((i * 37) % 50), 0xaab8c8).setOrigin(0, 1).setAlpha(0.6);
    for (const [x, w, h, color] of CITY_BLOCKS) {
      this.add.rectangle(x, STREET_Y, w, h, color).setOrigin(0, 1).setStrokeStyle(1, 0x21101b);
      this.add.rectangle(x - 2, STREET_Y - h, w + 4, 5, 0x5a3b2e).setOrigin(0, 1);
      for (let wy = STREET_Y - h + 10; wy < STREET_Y - 18; wy += 16)
        for (let wx = x + 6; wx < x + w - 8; wx += 12) this.add.rectangle(wx, wy, 6, 8, 0x3b4a66).setOrigin(0, 0);
      this.add.rectangle(x + w / 2 - 5, STREET_Y, 10, 14, 0x3a2418).setOrigin(0, 1);
    }
    this.add.rectangle(0, STREET_Y, W, 8, 0x9e9a92).setOrigin(0, 0);
    this.add.rectangle(0, STREET_Y + 8, W, SCREEN.view.h - STREET_Y, 0x6e6a64).setOrigin(0, 0);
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
    objects.push(createText(this, CARD_X + 27, y + 49, `${o.reward}   +${o.xp} rep`, ink.highlight, 8).setOrigin(0, 0.5));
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

  protected refresh() {
    const { state } = this.ctx;
    const city = state.city;
    if (city.unseen) cityOpened(state); // orders arriving while the screen is open are seen
    const key = city.orders.map((o) => o.id).join(',') + '|' + orderSlots(state);
    if (key !== this.cardsKey) {
      this.cardsKey = key;
      this.rebuildCards(state);
    }

    this.levelText.setText(`City Lv ${city.level}`);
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
    createText(this, W / 2, SCREEN.view.h / 2 + 8, `(unlocked at City level ${BALANCE.city.mapUnlockLevel})`, '#21101b', 8).setOrigin(0.5, 0.5);
  }

  protected refresh() {}

  protected workerSpot(_w: WorkerState): WorkerSpot | null {
    return null;
  }
}
