import Phaser from 'phaser';
import { HAIR_COLORS, HAIR_STYLES, HAT_COLORS, HATS, SHIRTS, SKIN_TONES } from '../config/appearance';
import { BALANCE } from '../config/balance';
import { BUILDINGS } from '../config/buildings';
import { GEAR, GEAR_BY_ID, GearSlot, GIFTS, GiftDef, RARITIES, RARITY_BY_ID, SLOTS } from '../config/gear';
import { HOME_ID } from '../config/layout';
import { ROLE_BY_ID } from '../config/roles';
import { DESIGN_VIEW_H, SCREEN } from '../config/screens';
import { UPGRADE_BY_ID } from '../config/upgrades';
import { bedsMaxed, buyGift, equip, GiftOutcome, hasFreeBed, itemBonusText, itemLevel, pityLeft, wearer } from '../core/gear';
import { buyUpgrade, canBuy, getCost } from '../core/systems/upgradeSystem';
import { Phase, WorkerState } from '../core/types';
import { charAnimKey, charTexture, lookSpec, SLEEP_FRAME, useChars } from '../render/characters';
import { daylight, mix, weatherLook, weatherSky } from '../render/daylight';
import { weatherNow } from '../core/systems/weatherSystem';
import { createText } from '../render/text';
import { Button, makeButton } from '../render/ui/Button';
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

/** A worker's name (rolled with its look; old saves fall back to its number). */
export const workerName = (w: WorkerState) => w.look?.name ?? `Worker ${w.id}`;

/** Who sleeps in which bed: the crew in hiring order. */
const bedOf = (ws: WorkerState[], i: number) => ws[i];
/** In bed: asleep at night, or resting at home when idle. */
const inBed = (w: WorkerState) => w.phase === Phase.SLEEPING || (w.at === HOME_ID && w.phase === Phase.IDLE);

/** Where bed i sits: bunk 0-2 on the ground floor, 3-5 in the loft; even = lower bunk. */
function bedSpot(i: number) {
  const bunk = Math.floor(i / 2);
  const x = BUNK_X[bunk % 3];
  const top = (bunk < 3 ? FLOOR_Y : LOFT_Y) - BUNK_H;
  return { bunk, x, top, y: top + BED_DY[i % 2 === 0 ? 1 : 0] };
}

type BedView = {
  mattress: Phaser.GameObjects.GameObject;
  /** The worker's own head on the pillow (their composed look), or the generic sleeper art. */
  head: Phaser.GameObjects.Image | null;
  /** Dashed outline + "+" for a bed not bought yet. */
  ghost: Phaser.GameObjects.Graphics;
  label: ReturnType<typeof createText>;
  zzz: number;
};

/**
 * The crew's house, side view cutaway: bunk beds on two floors (beds cap how many workers can be
 * hired), a wardrobe (gift boxes) and a stove. Each worker has a bed; they lie in it asleep at night
 * or resting when idle at home. The next bed to buy shows "+ Add bed" with its price. Tap a worker's
 * bed: name, role, look and gear. Upgrades (beds, Cozy Beds) open in the standard bottom sheet.
 */
export class HouseScene extends ScreenScene {
  private art = false;
  private kit = false;
  private chars = false;
  private beds: BedView[] = [];
  private bunks: Phaser.GameObjects.Image[] = [];
  private panes: Phaser.GameObjects.Image[] = [];
  private stoveGlow: Phaser.GameObjects.Arc | null = null;
  private headerText!: ReturnType<typeof createText>;
  private subText!: ReturnType<typeof createText>;
  private addBed: Button | null = null;
  private addBedKey = '';
  private modal: Phaser.GameObjects.GameObject[] = [];
  private modalKey = '';
  private modalRender: (() => void) | null = null;

  constructor() {
    super('house');
  }

  protected build() {
    this.art = useArt(this);
    this.kit = useHouseArt(this);
    this.chars = useChars(this);
    this.beds = [];
    this.bunks = [];
    this.panes = [];
    this.modal = [];
    this.modalKey = '';
    this.modalRender = null;
    this.stoveGlow = null;
    this.addBed = null;
    this.addBedKey = '';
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
    // Loft: window, picture, shelf, ladder. Ground floor: window, wardrobe, stove, rug.
    for (const [x, y] of [[22, 150], [22, 300]] as [number, number][]) {
      this.img(x, y, 'house_window');
      this.panes.push(this.img(x + 2 * S, y + 2 * S, 'house_panes').setDepth(0.5));
    }
    this.img(76, 160, 'house_picture');
    this.img(70, 222, 'house_shelf');
    this.add.tileSprite(124, FLOOR_Y, 10, (FLOOR_Y - LOFT_Y + 6) / S, HOUSE_ATLAS.key, 'house_ladder').setOrigin(0, 1).setScale(S).setDepth(1.2);
    const wardrobe = this.img(16, FLOOR_Y, 'house_wardrobe', 0, 1).setDepth(2);
    const stove = this.img(72, FLOOR_Y, 'house_stove', 0, 1).setDepth(2);
    this.stoveGlow = this.add.circle(72 + 11 * S, FLOOR_Y - 10 * S, 18, 0xffa040).setDepth(1.5).setAlpha(0);
    this.img(150, FLOOR_Y + 8, 'house_rug', 0, 0).setDepth(1);
    // The wardrobe holds the gift boxes.
    wardrobe.setInteractive({ useHandCursor: true }).on('pointerup', () => this.openGifts());
    stove.setInteractive().on('pointerup', () => {});
    createText(this, 42, FLOOR_Y + 14, 'Gifts', '#f3e2bd', 8).setOrigin(0.5, 0).setDepth(3);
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
      // Head on the pillow: the sleep frame's head box (cell x 8..15, y 16..23) centered on the pillow.
      const head = this.chars || this.kit ? this.add.image(x + 3 * S + 6 * S, y + 2 * S, HOUSE_ATLAS.key).setScale(S).setDepth(3.5).setVisible(false) : null;
      if (head && this.chars) head.setOrigin(12 / 32, 22 / 32);
      const ghost = this.add.graphics().setDepth(3.2);
      // Empty bed not bought yet: dashed outline where the mattress goes.
      ghost.lineStyle(1, 0xefc65a, 0.8);
      for (let dx = 0; dx < 26 * S; dx += 6) {
        ghost.lineBetween(x + 3 * S + dx, y, x + 3 * S + Math.min(dx + 3, 26 * S), y);
        ghost.lineBetween(x + 3 * S + dx, y + 6 * S, x + 3 * S + Math.min(dx + 3, 26 * S), y + 6 * S);
      }
      const label = createText(this, x + BUNK_W / 2, y - 7, '', '#f3e2bd', 8).setOrigin(0.5, 0.5).setDepth(4);
      // Tap zone over the bed.
      this.add.zone(x, y - 14, BUNK_W, 30).setOrigin(0, 0).setDepth(6).setInteractive({ useHandCursor: true }).on('pointerup', () => this.tapBed(i));
      this.beds.push({ mattress, head, ghost, label, zzz: Math.random() * 2 });
    }
  }

  private buildHeader() {
    const art = this.art;
    const top = this.viewTop();
    if (art) nine(this, 6, top + 6, W - 12, 46, 'ui_panel_popup').setDepth(10);
    else this.add.rectangle(6, top + 6, W - 12, 46, COLORS.uiChip).setOrigin(0, 0).setDepth(10);
    const depth = (b: Button) => b.objects.forEach((o) => (o as unknown as Phaser.GameObjects.Components.Depth).setDepth(11));
    // Back to the Base street (the HUD's building title bar only covers BUILDING_ORDER screens).
    depth(makeButton(this, 12, top + 12, 54, 22, 'Base', () => this.game.events.emit('ui:goto', 'map'), { style: 'secondary', icon: 'icon_nav_map', iconPos: 'left', textSize: 8 }));
    this.headerText = createText(this, 76, top + 18, '', art ? PAPER_TEXT.title : '#ffffff').setOrigin(0, 0.5).setDepth(11);
    this.subText = createText(this, 76, top + 32, '', art ? PAPER_TEXT.body : COLORS.muted, 8).setOrigin(0, 0.5).setDepth(11);
    depth(makeButton(this, W - 98, top + 12, 86, 22, 'Upgrades', () => this.game.events.emit('ui:upgrades', 'house'), { style: 'primary', icon: 'icon_upgrade', iconPos: 'left', textSize: 8 }));
  }

  // --- Per frame ----------------------------------------------------------------------------------

  protected refresh() {
    const s = this.ctx.state;
    const beds = Math.min(s.house.beds, BALANCE.house.maxBeds);
    const crew = s.workers;
    const resting = crew.filter(inBed).length;
    this.headerText.setText(`Crew ${crew.length}   Beds ${beds}/${BALANCE.house.maxBeds}`);
    this.subText.setText(resting ? `${resting} in bed  ·  tap a bed to meet the worker` : 'Tap a bed to meet the worker');
    // A bunk shows once one of its beds is bought (or is the next to buy).
    this.bunks.forEach((b, k) => b.setAlpha(beds > k * 2 ? 1 : beds === k * 2 && !bedsMaxed(s) ? 0.45 : 0.18));
    const dt = Math.min(0.1, this.game.loop.delta / 1000);
    this.beds.forEach((bed, i) => {
      const owned = i < beds;
      const w = owned ? bedOf(crew, i) : undefined;
      const lying = !!w && inBed(w);
      (bed.mattress as unknown as Phaser.GameObjects.Components.Visible).setVisible(owned);
      bed.ghost.setVisible(!owned && i === beds && !bedsMaxed(s));
      if (bed.head) {
        bed.head.setVisible(lying);
        if (lying && w) {
          if (this.chars && w.look) bed.head.setTexture(charTexture(this, lookSpec(w.look, w.role, true)), SLEEP_FRAME);
          else bed.head.setTexture(HOUSE_ATLAS.key, 'house_sleeper').setOrigin(0, 1 / 3);
        }
      }
      // Label: free beds say so; workers away say where.
      bed.label.setText(owned && !w ? 'Free bed' : '').setColor('#efc65a');
      if (lying && w?.phase === Phase.SLEEPING) {
        bed.zzz -= dt;
        if (bed.zzz <= 0) {
          bed.zzz = 1.6 + Math.random();
          this.floatZ(bedSpot(i).x + 26, bedSpot(i).y - 4);
        }
      }
    });
    this.refreshAddBed();
    // Light: panes follow the sky (and the weather outside), the stove glows at night.
    const l = daylight(s.day);
    const look = weatherLook(weatherNow(s));
    const pane = mix(mix(mix(0x8cc8ee, 0x2a3466, l.night), 0xffb070, l.warm * 0.6), weatherSky(look, 0.5, l.night), look.sky * 0.8);
    for (const p of this.panes) p.setTint(pane);
    this.stoveGlow?.setAlpha(0.12 + l.night * 0.25 + Math.sin(this.time.now / 300) * 0.03);
    // Re-render an open popup when what it shows changes.
    if (this.modalRender) {
      const key = JSON.stringify([s.meta.diamonds, s.meta.gear, s.meta.gifts, s.workers.map((w) => [w.gear, w.role, w.phase, w.at]), s.coins >= 0 ? Math.floor(s.coins / 10) : 0]);
      if (key !== this.modalKey && !this.input.activePointer.isDown) {
        this.modalKey = key;
        this.modalRender();
      }
    }
  }

  /** "+ Add bed  <cost>" over the next bed to buy (rebuilt when the bed, price or affordability changes). */
  private refreshAddBed() {
    const s = this.ctx.state;
    const def = UPGRADE_BY_ID.addBed;
    const i = s.house.beds;
    const key = bedsMaxed(s) || !def ? 'none' : `${i}:${getCost(s, def)}:${canBuy(s, def)}`;
    if (key === this.addBedKey) return;
    this.addBedKey = key;
    this.addBed?.destroy();
    this.addBed = null;
    if (key === 'none') return;
    const { x, y } = bedSpot(i);
    this.addBed = makeButton(this, x - 8, y - 6, BUNK_W + 16, 20, `+Bed ${getCost(s, def)}`, () => this.showOffer('Add a bed', 'One more bed: room for one more worker.', 'addBed'), {
      style: canBuy(s, def) ? 'primary' : 'secondary',
      icon: 'icon_coins',
      iconPos: 'left',
      textSize: 8,
    });
    this.addBed.objects.forEach((o) => (o as unknown as Phaser.GameObjects.Components.Depth).setDepth(7));
  }

  private floatZ(x: number, y: number) {
    const z = createText(this, x, y, 'z', '#f3e2bd', 8).setDepth(4.5);
    this.tweens.add({ targets: z, x: x + 8, y: y - 18, alpha: 0, duration: 1600, ease: 'Sine.easeOut', onComplete: () => z.destroy() });
  }

  // --- Taps ---------------------------------------------------------------------------------------

  private tapBed(i: number) {
    if (this.modal.length) return;
    const s = this.ctx.state;
    if (i < s.workers.length && i < s.house.beds) return this.showWorker(s.workers[i].id);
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

  // --- Worker card --------------------------------------------------------------------------------

  /** Name, role, look and what they're up to, with their character big; Gear opens the gear list. */
  private showWorker(workerId: number) {
    this.openModal(300, () => {
      const s = this.ctx.state;
      const w = s.workers.find((x) => x.id === workerId);
      if (!w) return this.closeModal();
      const p = this.panel(300, 196);
      // Portrait: their character on a little paper stage, idle.
      this.m(this.add.rectangle(p.x + 12, p.y + 14, 104, 116, 0x000000, 0.06).setOrigin(0, 0).setStrokeStyle(1, 0xae8a71));
      if (this.chars && w.look) {
        const tex = charTexture(this, lookSpec(w.look, w.role, false));
        const spr = this.m(this.add.sprite(p.x + 66, p.y + 124, tex, 0).setOrigin(0.5, 30 / 32).setScale(4));
        spr.play(charAnimKey(tex, 'idle'));
      }
      const role = w.role ? ROLE_BY_ID[w.role]?.name ?? w.role : 'Generalist';
      const tx = p.x + 128;
      this.mText(tx, p.y + 22, workerName(w), 'title', undefined, 0);
      this.mText(tx, p.y + 40, role, 'highlight', 8, 0);
      this.mText(tx, p.y + 56, this.statusText(w), 'body', 8, 0);
      if (w.look) {
        const l = w.look;
        const hat = HATS[l.hat] ?? 'none';
        const lines = [
          `${SKIN_TONES[l.skin]?.id ?? ''} skin`,
          `${HAIR_COLORS[l.hairColor]?.name ?? ''} ${HAIR_STYLES[l.hair] === 'beard' ? 'hair, beard' : `${HAIR_STYLES[l.hair]} hair`}`,
          `${SHIRTS[l.shirt]?.name ?? ''} shirt`,
          hat === 'none' ? 'no hat' : hat === 'hardhat' ? 'hard hat' : `${HAT_COLORS[l.hatColor]?.id ?? ''} ${hat}`,
        ];
        lines.forEach((t, k) => this.mText(tx, p.y + 76 + k * 12, t, 'body', 8, 0));
      }
      const worn = SLOTS.filter((sl) => w.gear?.[sl.id]).length;
      this.mText(tx, p.y + 128, `Gear ${worn}/${SLOTS.length}`, 'body', 8, 0);
      this.mButton(p.x + 14, p.y + p.h - 32, 120, 'Gear', () => this.showGear(w.id), 'secondary');
      this.mButton(p.x + p.w - 134, p.y + p.h - 32, 120, 'Close', () => this.closeModal(), 'primary');
    });
  }

  private statusText(w: WorkerState) {
    if (w.phase === Phase.SLEEPING) return 'Asleep in bed';
    if (w.phase === Phase.HOMEWARD) return 'Heading home';
    if (inBed(w)) return 'Resting in bed';
    if (w.carrying) return 'Carrying goods';
    const at = w.at ? BUILDINGS[w.at]?.name ?? (w.at === 'giant' ? 'Giant Tree' : w.at) : null;
    if (w.phase === Phase.IDLE) return at ? `Waiting: ${at}` : 'Waiting';
    return at ? `Working: ${at}` : 'On the road';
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
      this.mButton(p.cx - 50, p.y + p.h - 30, 100, 'Back', () => this.showWorker(workerId), 'primary');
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
