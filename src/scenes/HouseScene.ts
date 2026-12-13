import Phaser from 'phaser';
import { BALANCE } from '../config/balance';
import { GEAR, GEAR_BY_ID, GearSlot, GIFTS, GiftDef, RARITIES, RARITY_BY_ID, SLOTS } from '../config/gear';
import { DESIGN_VIEW_H, SCREEN } from '../config/screens';
import { UPGRADE_BY_ID } from '../config/upgrades';
import { bedsMaxed, buyGift, equip, GiftOutcome, hasFreeBed, itemBonusText, itemLevel, pityLeft, wearer } from '../core/gear';
import { buyUpgrade, canBuy, getCost } from '../core/systems/upgradeSystem';
import { Phase, WorkerState } from '../core/types';
import { daylight, mix } from '../render/daylight';
import { createText } from '../render/text';
import { makeButton } from '../render/ui/Button';
import { HOUSE_ATLAS, icon, nine, PAPER_TEXT, useArt, useHouseArt } from '../render/ui/skin';
import { WorkerSpot } from '../render/views/WorkerView';
import { COLORS } from '../render/visuals';
import { ScreenScene } from './ScreenScene';

const W = SCREEN.width;
const S = 2; // interior art scale (INSIDE_SCALE)
const LOFT_Y = 250; // loft floor line
const FLOOR_Y = 470; // ground floor line
const BUNK_X = [150, 218, 286];
const BUNK_W = 32 * S;
const BUNK_H = 46 * S;
/** Mattress tops inside a bunk (art px from its top): upper and lower bunk. */
const BED_DY = [11 * S, 35 * S];

/** Short names for the crew, by worker id. */
const NAMES = ['Abe', 'Bo', 'Cal', 'Dot', 'Eli', 'Fay', 'Gus', 'Hal', 'Ivy', 'Jo', 'Kit', 'Lou', 'Max', 'Nan', 'Oz', 'Pip'];
export const workerName = (w: WorkerState) => NAMES[(w.id - 1) % NAMES.length] + (w.id > NAMES.length ? ` ${Math.ceil(w.id / NAMES.length)}` : '');

/** Where bed i sits: bunk 0-2 on the ground floor, 3-5 in the loft; even = lower bunk. */
function bedSpot(i: number) {
  const bunk = Math.floor(i / 2);
  const x = BUNK_X[bunk % 3];
  const top = (bunk < 3 ? FLOOR_Y : LOFT_Y) - BUNK_H;
  return { bunk, x, top, y: top + BED_DY[i % 2 === 0 ? 1 : 0] };
}

/**
 * The crew's house, side view: bunk beds on two floors (beds cap how many workers can be hired),
 * a wardrobe (gift boxes) and a stove. Tap a bed: its worker's gear, a free bed (hire), or the next
 * bed to buy. Workers asleep at night show in their beds.
 */
export class HouseScene extends ScreenScene {
  private art = false;
  private kit = false;
  private beds: { mattress: Phaser.GameObjects.GameObject; sleeper: Phaser.GameObjects.Image | null; plus: Phaser.GameObjects.GameObject }[] = [];
  private bunks: Phaser.GameObjects.Image[] = [];
  private panes: Phaser.GameObjects.Image[] = [];
  private stoveGlow: Phaser.GameObjects.Arc | null = null;
  private headerText!: ReturnType<typeof createText>;
  private modal: Phaser.GameObjects.GameObject[] = [];
  private modalKey = '';
  private modalRender: (() => void) | null = null;

  constructor() {
    super('house');
  }

  protected build() {
    this.art = useArt(this);
    this.kit = useHouseArt(this);
    this.beds = [];
    this.bunks = [];
    this.panes = [];
    this.modal = [];
    this.modalKey = '';
    this.modalRender = null;
    this.stoveGlow = null;
    this.cameras.main.setBackgroundColor(0x4b261d);
    this.buildRoom();
    this.buildBeds();
    this.buildHeader();
  }

  protected workerSpot(_w: WorkerState): WorkerSpot | null {
    return null;
  }

  // --- Static room --------------------------------------------------------------------------------

  private img(x: number, y: number, frame: string, ox = 0, oy = 0) {
    return this.add.image(x, y, HOUSE_ATLAS.key, frame).setOrigin(ox, oy).setScale(S);
  }

  private buildRoom() {
    const H = DESIGN_VIEW_H;
    // On a tall phone the room is bottom-aligned and the roof rises into the extra space (top < 0).
    const top = this.viewTop();
    if (!this.kit) {
      this.add.rectangle(0, top, W, H - top, 0x8d5738).setOrigin(0, 0);
      this.add.rectangle(0, LOFT_Y, W, 6, 0x4b261d).setOrigin(0, 0);
      this.add.rectangle(0, FLOOR_Y, W, H - FLOOR_Y, 0xa8703c).setOrigin(0, 0);
      return;
    }
    this.add.tileSprite(0, top, W / S, (H - top) / S, HOUSE_ATLAS.key, 'house_wall').setOrigin(0, 0).setScale(S);
    // Pitched roof seen from inside: dark attic above the rafters, a ridge post in the middle.
    const roof = this.add.graphics().setDepth(0.8);
    roof.fillStyle(0x2b1d22, 1);
    const ridge = 52 + Math.round(top * 0.6);
    roof.fillTriangle(0, top, W / 2, top, 0, 118);
    roof.fillTriangle(W / 2, top, W, top, W, 118);
    roof.fillTriangle(0, 118, W / 2, top, W / 2, ridge).fillTriangle(W / 2, ridge, W / 2, top, W, 118);
    roof.lineStyle(8, 0x714736, 1).lineBetween(0, 122, W / 2, ridge + 2).lineBetween(W / 2, ridge + 2, W, 122);
    roof.lineStyle(2, 0xa8703c, 1).lineBetween(0, 118, W / 2, ridge - 2).lineBetween(W / 2, ridge - 2, W, 118);
    // King post down to a cross beam above the loft bunks.
    roof.fillStyle(0x714736, 1).fillRect(W / 2 - 4, ridge + 2, 8, 144 - ridge).fillRect(96, 140, W - 192, 6);
    roof.fillStyle(0xa8703c, 1).fillRect(W / 2 - 4, ridge + 2, 2, 144 - ridge).fillRect(96, 140, W - 192, 2);
    this.add.tileSprite(0, LOFT_Y, W / S, 6, HOUSE_ATLAS.key, 'house_beam').setOrigin(0, 0).setScale(S).setDepth(1);
    this.add.tileSprite(0, FLOOR_Y, W / S, (H - FLOOR_Y) / S, HOUSE_ATLAS.key, 'house_floor').setOrigin(0, 0).setScale(S);
    // Loft: window, picture, shelf. Ground floor: window, wardrobe, stove, rug.
    for (const [x, y] of [[22, 150], [22, 300]] as [number, number][]) {
      this.img(x, y, 'house_window');
      this.panes.push(this.img(x + 2 * S, y + 2 * S, 'house_panes').setDepth(0.5));
    }
    this.img(76, 160, 'house_picture');
    this.img(70, 222, 'house_shelf');
    const wardrobe = this.img(16, FLOOR_Y, 'house_wardrobe', 0, 1).setDepth(2);
    const stove = this.img(84, FLOOR_Y, 'house_stove', 0, 1).setDepth(2);
    this.stoveGlow = this.add.circle(84 + 11 * S, FLOOR_Y - 10 * S, 18, 0xffa040).setDepth(1.5).setAlpha(0);
    this.img(150, FLOOR_Y + 8, 'house_rug', 0, 0).setDepth(1);
    // The wardrobe holds the gift boxes.
    wardrobe.setInteractive({ useHandCursor: true }).on('pointerup', () => this.openGifts());
    stove.setInteractive().on('pointerup', () => {});
    createText(this, 42, FLOOR_Y + 14, 'Gifts', '#f3e2bd', 8).setOrigin(0.5, 0).setDepth(3);
    createText(this, W / 2, FLOOR_Y + 40, 'Tap a bed to dress its worker', '#f3e2bd', 8).setOrigin(0.5, 0).setDepth(3);
    createText(this, W / 2, FLOOR_Y + 54, 'Tap the wardrobe for gift boxes', '#f3e2bd', 8).setOrigin(0.5, 0).setDepth(3);
  }

  private buildBeds() {
    const max = BALANCE.house.maxBeds;
    for (let b = 0; b < max / 2; b++) {
      const { x, top } = bedSpot(b * 2);
      this.bunks.push(this.kit ? this.img(x, top, 'house_bunk').setDepth(2) : (this.add.rectangle(x, top, BUNK_W, BUNK_H, 0x714736).setOrigin(0, 0).setDepth(2) as unknown as Phaser.GameObjects.Image));
    }
    for (let i = 0; i < max; i++) {
      const { x, y } = bedSpot(i);
      const mattress = this.kit
        ? this.img(x + 3 * S, y, 'house_mattress').setDepth(3)
        : this.add.rectangle(x + 3 * S, y, 26 * S, 6 * S, 0xc4413a).setOrigin(0, 0).setDepth(3);
      const sleeper = this.kit ? this.img(x + 3 * S, y - 3 * S, 'house_sleeper').setDepth(4).setVisible(false) : null;
      const plus = createText(this, x + BUNK_W / 2, y + 4, '+ bed', '#efc65a', 8).setOrigin(0.5, 0.5).setDepth(4);
      // Tap zone over the bed.
      this.add.zone(x, y - 14, BUNK_W, 30).setOrigin(0, 0).setDepth(6).setInteractive({ useHandCursor: true }).on('pointerup', () => this.tapBed(i));
      this.beds.push({ mattress, sleeper, plus });
    }
  }

  private buildHeader() {
    const art = this.art;
    const top = this.viewTop();
    if (art) nine(this, 6, top + 6, W - 12, 34, 'ui_panel_popup').setDepth(10);
    else this.add.rectangle(6, top + 6, W - 12, 34, COLORS.uiChip).setOrigin(0, 0).setDepth(10);
    // Back to the Base street (the HUD's building title bar only covers BUILDING_ORDER screens).
    const base = makeButton(this, 12, top + 12, 54, 22, 'Base', () => this.game.events.emit('ui:goto', 'map'), { style: 'secondary', icon: 'icon_nav_map', iconPos: 'left', textSize: 8 });
    base.objects.forEach((o) => (o as unknown as Phaser.GameObjects.Components.Depth).setDepth(11));
    this.headerText = createText(this, 76, top + 23, '', art ? PAPER_TEXT.title : '#ffffff').setOrigin(0, 0.5).setDepth(11);
    const crew = makeButton(this, W - 76, top + 12, 64, 22, 'Crew', () => this.game.events.emit('ui:goto', 'workers'), { style: 'secondary', textSize: 8 });
    crew.objects.forEach((o) => (o as unknown as Phaser.GameObjects.Components.Depth).setDepth(11));
  }

  // --- Per frame ----------------------------------------------------------------------------------

  protected refresh() {
    const s = this.ctx.state;
    const beds = s.house.beds;
    this.headerText.setText(`Beds ${Math.min(beds, BALANCE.house.maxBeds)}/${BALANCE.house.maxBeds}   Crew ${s.workers.length}`);
    this.bunks.forEach((b, k) => b.setAlpha(beds > k * 2 ? 1 : 0.28));
    this.beds.forEach((bed, i) => {
      const owned = i < beds;
      const w = s.workers[i];
      (bed.mattress as unknown as Phaser.GameObjects.Components.Visible).setVisible(owned);
      bed.sleeper?.setVisible(owned && !!w && w.phase === Phase.SLEEPING);
      (bed.plus as unknown as Phaser.GameObjects.Components.Visible).setVisible(i === beds && !bedsMaxed(s));
    });
    // Light: panes follow the sky, the stove glows at night.
    const l = daylight(s.day);
    const pane = mix(mix(0x8cc8ee, 0x2a3466, l.night), 0xffb070, l.warm * 0.6);
    for (const p of this.panes) p.setTint(pane);
    this.stoveGlow?.setAlpha(0.12 + l.night * 0.25 + Math.sin(this.time.now / 300) * 0.03);
    // Re-render an open popup when what it shows changes.
    if (this.modalRender) {
      const key = JSON.stringify([s.meta.diamonds, s.meta.gear, s.meta.gifts, s.workers.map((w) => w.gear), s.coins >= 0 ? Math.floor(s.coins / 10) : 0]);
      if (key !== this.modalKey && !this.input.activePointer.isDown) {
        this.modalKey = key;
        this.modalRender();
      }
    }
  }

  // --- Taps ---------------------------------------------------------------------------------------

  private tapBed(i: number) {
    if (this.modal.length) return;
    const s = this.ctx.state;
    if (i < s.workers.length) return this.showGear(s.workers[i].id);
    if (i < s.house.beds) return this.showOffer('Free bed', 'Hire a worker to sleep here.', 'hireWorker');
    if (i === s.house.beds && !bedsMaxed(s)) return this.showOffer('Add a bed', 'One more bed: room for one more worker.', 'addBed');
  }

  /** Buy a coin upgrade (hire / bed) from a bed tap. */
  private showOffer(title: string, text: string, upgradeId: string) {
    this.openModal(240, () => {
      const s = this.ctx.state;
      const def = UPGRADE_BY_ID[upgradeId];
      const cost = getCost(s, def);
      const p = this.panel(240, 110);
      this.mText(p.cx, p.y + 18, title, 'title');
      this.mText(p.cx, p.y + 38, text, 'body');
      const why = upgradeId === 'hireWorker' && !hasFreeBed(s) ? 'No free bed' : !canBuy(s, def) ? `Needs ${cost} coins` : '';
      if (why) this.mText(p.cx, p.y + 54, why, 'body');
      this.mButton(p.x + 14, p.y + p.h - 32, 96, 'Close', () => this.closeModal(), 'secondary');
      this.mButton(p.x + p.w - 110, p.y + p.h - 32, 96, `${cost}`, () => {
        if (buyUpgrade(this.ctx.state, upgradeId)) {
          this.ctx.save();
          this.closeModal();
        }
      }, 'primary', 'icon_coins', canBuy(s, def));
    });
  }

  // --- Gear ---------------------------------------------------------------------------------------

  private showGear(workerId: number, pick: GearSlot | null = null) {
    this.openModal(330, () => {
      const s = this.ctx.state;
      const w = s.workers.find((x) => x.id === workerId);
      if (!w) return this.closeModal();
      if (pick) return this.renderPicker(w, pick);
      const p = this.panel(330, 252);
      this.mText(p.cx, p.y + 16, `${workerName(w)}'s gear`, 'title');
      SLOTS.forEach((slot, k) => {
        const y = p.y + 34 + k * 46;
        const id = w.gear?.[slot.id];
        const def = id ? GEAR_BY_ID[id] : undefined;
        this.mFrame(p.x + 10, y, p.w - 20, 42);
        if (def && this.kit) this.mImage(p.x + 30, y + 21, def.icon, 1);
        else this.mText(p.x + 30, y + 21, slot.name, 'body', 8);
        const lvl = def ? itemLevel(s, def.id) : 0;
        this.mText(p.x + 52, y + 13, def ? `${def.name}  Lv ${lvl}` : `No ${slot.name.toLowerCase()}`, def ? RARITY_BY_ID[def.rarity].color : 'body', undefined, 0);
        this.mText(p.x + 52, y + 29, def ? itemBonusText(def, lvl) : `Boosts ${slot.statName}`, 'body', 8, 0);
        const owned = GEAR.filter((g) => g.slot === slot.id && itemLevel(s, g.id) > 0).length;
        this.mButton(p.x + p.w - 86, y + 10, 70, owned ? 'Change' : 'None yet', () => this.showGear(workerId, slot.id), 'secondary', undefined, owned > 0);
      });
      this.mButton(p.cx - 50, p.y + p.h - 30, 100, 'Done', () => this.closeModal(), 'primary');
    });
  }

  /** Owned items for one slot, best first; tap to wear (moves it off whoever wore it). */
  private renderPicker(w: WorkerState, slot: GearSlot) {
    const s = this.ctx.state;
    const items = GEAR.filter((g) => g.slot === slot && itemLevel(s, g.id) > 0).reverse();
    const h = 60 + (items.length + 1) * 40;
    const p = this.panel(330, h);
    this.mText(p.cx, p.y + 16, `${workerName(w)}: ${SLOTS.find((x) => x.id === slot)!.name}`, 'title');
    const rows: [string | null, string, string, string][] = items.map((g) => {
      const other = wearer(s, g.id);
      const lvl = itemLevel(s, g.id);
      return [g.id, `${g.name}  Lv ${lvl}`, itemBonusText(g, lvl) + (other && other.id !== w.id ? `  (worn by ${workerName(other)})` : ''), RARITY_BY_ID[g.rarity].color];
    });
    rows.push([null, 'Take it off', '', 'body']);
    rows.forEach(([id, name, sub, color], k) => {
      const y = p.y + 32 + k * 40;
      this.mFrame(p.x + 10, y, p.w - 20, 36);
      if (id && this.kit) this.mImage(p.x + 28, y + 18, GEAR_BY_ID[id].icon, 2 / 3);
      this.mText(p.x + 44, y + (sub ? 11 : 18), name, color, undefined, 0);
      if (sub) this.mText(p.x + 44, y + 25, sub, 'body', 8, 0);
      const worn = (w.gear?.[slot] ?? null) === id;
      this.mButton(p.x + p.w - 80, y + 7, 64, worn ? 'Worn' : id ? 'Wear' : 'Off', () => {
        if (equip(this.ctx.state, w.id, slot, id)) this.ctx.save();
        this.showGear(w.id);
      }, 'primary', undefined, !worn);
    });
    this.mButton(p.cx - 50, p.y + p.h - 28, 100, 'Back', () => this.showGear(w.id), 'secondary');
  }

  // --- Gifts --------------------------------------------------------------------------------------

  private openGifts() {
    if (this.modal.length) return;
    this.openModal(330, () => {
      const s = this.ctx.state;
      const p = this.panel(330, 250);
      this.mText(p.cx, p.y + 16, `Gift boxes   ${s.meta.diamonds} diamonds`, 'title');
      const pity = pityLeft(s);
      this.mText(p.cx, p.y + 32, `Rare+ guaranteed in ${pity.rare}  ·  Epic+ in ${pity.epic}`, 'highlight', 8);
      GIFTS.forEach((g, k) => {
        const y = p.y + 44 + k * 52;
        this.mFrame(p.x + 10, y, p.w - 20, 48);
        if (this.kit) this.mImage(p.x + 30, y + 24, g.icon, 1);
        this.mText(p.x + 52, y + 12, g.name, RARITY_BY_ID[g.id].color, undefined, 0);
        const odds = RARITIES.filter((r) => g.odds[r.id] > 0).map((r) => `${r.name[0]} ${g.odds[r.id]}%`).join('  ');
        this.mText(p.x + 52, y + 27, odds, 'body', 8, 0);
        const free = s.meta.gifts.free[g.id] ?? 0;
        this.mText(p.x + 52, y + 39, free ? `${free} free` : '', 'highlight', 8, 0);
        this.mButton(p.x + p.w - 86, y + 13, 70, free ? 'Open' : String(g.cost), () => this.confirmGift(g), 'primary', free ? undefined : 'icon_diamond', free > 0 || s.meta.diamonds >= g.cost);
      });
      const owned = GEAR.filter((g) => itemLevel(s, g.id) > 0).length;
      this.mText(p.cx, p.y + p.h - 44, `Collection ${owned}/${GEAR.length}  ·  duplicates level items up`, 'body', 8);
      this.mButton(p.cx - 50, p.y + p.h - 30, 100, 'Close', () => this.closeModal(), 'secondary');
    });
  }

  private confirmGift(g: GiftDef) {
    const s = this.ctx.state;
    const free = (s.meta.gifts.free[g.id] ?? 0) > 0;
    const open = () => {
      const out = buyGift(this.ctx.state, g.id);
      if (!out) return this.openGifts();
      this.ctx.save();
      this.reveal(g, out);
    };
    if (free) return open();
    this.openModal(260, () => {
      const p = this.panel(260, 100);
      if (this.art) this.mIcon(p.x + 20, p.y + 18, 'icon_diamond');
      this.mText(p.cx, p.y + 18, `Spend ${g.cost} diamonds?`, 'title');
      this.mText(p.cx, p.y + 38, `Open a ${g.name}`, 'body');
      this.mButton(p.x + 14, p.y + p.h - 32, 100, 'Cancel', () => this.openGifts(), 'secondary');
      this.mButton(p.x + p.w - 114, p.y + p.h - 32, 100, 'Open', open, 'primary');
    });
  }

  /** The box shakes, bursts, and the item pops out in its rarity's glow. */
  private reveal(g: GiftDef, out: GiftOutcome) {
    this.closeModal();
    const top = this.cameras.main.midPoint.y - SCREEN.view.h / 2;
    const cx = W / 2;
    const cy = top + SCREEN.view.h / 2 - 40;
    const push = <T extends Phaser.GameObjects.GameObject>(o: T): T => {
      (o as unknown as Phaser.GameObjects.Components.Depth).setDepth?.(60);
      this.modal.push(o);
      return o;
    };
    push(this.add.rectangle(0, top, W, SCREEN.view.h, 0x000000, 0.7).setOrigin(0, 0).setInteractive());
    const r = RARITY_BY_ID[out.item.rarity];
    const box = push(this.kit ? this.add.image(cx, cy, HOUSE_ATLAS.key, g.icon).setScale(3) : this.add.rectangle(cx, cy, 48, 48, 0x6aa84f));
    this.tweens.add({ targets: box, angle: { from: -8, to: 8 }, duration: 70, yoyo: true, repeat: 6 });
    this.time.delayedCall(700, () => {
      box.destroy();
      const glow = push(this.add.circle(cx, cy, 44, r.tint).setAlpha(0.35));
      this.tweens.add({ targets: glow, scale: { from: 0.4, to: 1.25 }, alpha: { from: 0.7, to: 0.3 }, duration: 500, ease: 'Back.easeOut' });
      const item = push(this.kit ? this.add.image(cx, cy, HOUSE_ATLAS.key, out.item.icon).setScale(0.5) : this.add.rectangle(cx, cy, 30, 30, r.tint));
      this.tweens.add({ targets: item, scale: this.kit ? 3 : 1.5, duration: 350, ease: 'Back.easeOut' });
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * Math.PI * 2;
        const spark = push(this.add.rectangle(cx, cy, 3, 3, r.tint).setAngle(45));
        this.tweens.add({ targets: spark, x: cx + Math.cos(a) * 60, y: cy + Math.sin(a) * 60, alpha: 0, duration: 650, ease: 'Cubic.easeOut' });
      }
      const line2 = out.kind === 'new' ? 'NEW!' : out.kind === 'levelUp' ? `Level ${out.level}!` : `Max level: +${out.refund} diamonds`;
      push(createText(this, cx, cy + 58, `${r.name}${out.pity ? ' (guaranteed)' : ''}`, r.color === '#7d7a80' ? '#d8d2cc' : r.color).setOrigin(0.5, 0.5));
      push(createText(this, cx, cy + 74, out.item.name, '#ffffff').setOrigin(0.5, 0.5));
      push(createText(this, cx, cy + 90, `${line2}  ${itemBonusText(out.item, out.level)}`, '#efc65a', 8).setOrigin(0.5, 0.5));
      const again = makeButton(this, cx - 112, cy + 108, 104, 22, 'Another', () => {
        this.closeModal();
        this.confirmGift(g);
      }, { style: 'secondary', textSize: 8 });
      const ok = makeButton(this, cx + 8, cy + 108, 104, 22, 'OK', () => {
        this.closeModal();
        this.openGifts();
      });
      [...again.objects, ...ok.objects].forEach((o) => push(o));
    });
  }

  // --- Modal helpers (world coords over the visible area; see ShopScene) -----------------------------

  private openModal(_w: number, render: () => void) {
    this.closeModal();
    this.modalRender = () => {
      this.clearModal();
      render();
    };
    this.modalKey = '';
    this.modalRender();
  }

  private clearModal() {
    this.modal.forEach((o) => o.destroy());
    this.modal = [];
  }

  private closeModal() {
    this.clearModal();
    this.modalRender = null;
  }

  private m<T extends Phaser.GameObjects.GameObject>(o: T): T {
    (o as unknown as Phaser.GameObjects.Components.Depth).setDepth?.(60);
    this.modal.push(o);
    return o;
  }

  private panel(w: number, h: number) {
    const top = this.cameras.main.midPoint.y - SCREEN.view.h / 2;
    this.m(this.add.rectangle(0, top, W, SCREEN.view.h, 0x000000, 0.55).setOrigin(0, 0).setInteractive());
    const x = Math.round((W - w) / 2);
    const y = Math.round(top + (SCREEN.view.h - h) / 2);
    this.m(this.art ? nine(this, x, y, w, h, 'ui_panel_popup') : this.add.rectangle(x, y, w, h, COLORS.uiChip).setOrigin(0, 0));
    return { x, y, w, h, cx: x + w / 2 };
  }

  private mFrame(x: number, y: number, w: number, h: number) {
    this.m(this.add.rectangle(x, y, w, h, 0x000000, 0.06).setOrigin(0, 0).setStrokeStyle(1, 0xae8a71));
  }

  private mText(x: number, y: number, text: string, color: 'title' | 'body' | 'highlight' | string, size?: number, ox = 0.5) {
    const c = color === 'title' || color === 'body' || color === 'highlight' ? (this.art ? PAPER_TEXT[color] : '#ffffff') : color;
    return this.m(createText(this, x, y, text, c, size).setOrigin(ox, 0.5));
  }

  private mImage(x: number, y: number, frame: string, scale: number) {
    return this.m(this.add.image(x, y, HOUSE_ATLAS.key, frame).setScale(scale));
  }

  private mIcon(x: number, y: number, frame: string) {
    return this.m(icon(this, x, y, frame));
  }

  private mButton(x: number, y: number, w: number, text: string, fn: () => void, style: 'primary' | 'secondary', ic?: string, enabled = true) {
    const b = makeButton(this, x, y, w, 22, text, fn, { style, icon: ic, iconPos: 'left', textSize: 8 });
    b.setEnabled(enabled);
    b.objects.forEach((o) => this.m(o));
    return b;
  }
}
