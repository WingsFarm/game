import Phaser from 'phaser';
import { HAIR_COLORS, HAIR_STYLES, HAT_COLORS, HATS, SHIRTS, SKIN_TONES } from '../config/appearance';
import { BALANCE } from '../config/balance';
import { taskInfo } from '../core/systems/taskSystem';
import { GEAR_BY_ID, SLOTS } from '../config/gear';
import { HOME_ID } from '../config/layout';
import { DESIGN_VIEW_H, SCREEN } from '../config/screens';
import { UPGRADE_BY_ID } from '../config/upgrades';
import { bedsMaxed, bonusLines, hasFreeBed, wardrobeAlert } from '../core/gear';
import { buyUpgrade, canBuy, getCost } from '../core/systems/upgradeSystem';
import { Phase, WorkerState } from '../core/types';
import { charAnimKey, charTexture, lookSpec, SLEEP_FRAME, useChars } from '../render/characters';
import { daylight, mix, weatherLook, weatherSky } from '../render/daylight';
import { weatherNow } from '../core/systems/weatherSystem';
import { createText } from '../render/text';
import { Button, makeButton } from '../render/ui/Button';
import { USE_PLACEHOLDERS } from '../config/art';
import { crewTotal } from '../core/crew';
import { HOUSE_ATLAS, nine, PAPER_TEXT, useArt, useHouseArt } from '../render/ui/skin';
import { makeAlertDot } from '../render/ui/alertDot';
import { GiftUI } from './house/GiftUI';
import { HOUSE_OPEN, ModalKit } from './house/ModalKit';
import { roleName, WardrobeUI, workerName } from './house/WardrobeUI';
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

export { workerName };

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
 * hired), the Wardrobe (dress the crew, open gifts: the only way in to clothing) and a stove. Each worker has a bed; they lie in it asleep at night
 * or resting when idle at home. The next bed to buy shows "+ Add bed" with its price. Tap a worker's
 * bed: name, role, look and what they wear. Upgrades (beds, Cozy Beds) open in the standard bottom sheet.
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
  private ui!: ModalKit;
  private wardrobe!: WardrobeUI;
  private gifts!: GiftUI;
  /** Red "!" over the Wardrobe while someone could wear something better. */
  private wardrobeDot: Phaser.GameObjects.Container | null = null;

  constructor() {
    super('house');
  }

  /** The House art is loaded on first visit (not at boot: the Base street doesn't need it). */
  preload() {
    if (!USE_PLACEHOLDERS && !this.textures.exists(HOUSE_ATLAS.key)) this.load.atlas(HOUSE_ATLAS.key, HOUSE_ATLAS.png, HOUSE_ATLAS.json);
  }

  protected build() {
    this.art = useArt(this);
    this.kit = useHouseArt(this);
    this.chars = useChars(this);
    this.beds = [];
    this.bunks = [];
    this.panes = [];
    this.ui = new ModalKit(this);
    const save = () => this.ctx.save();
    const state = () => this.ctx.state;
    this.wardrobe = new WardrobeUI(this.ui, state, save, () => this.gifts.show());
    this.gifts = new GiftUI(this.ui, state, save, () => this.wardrobe.showList());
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
      this.add.rectangle(16, FLOOR_Y, 52, 84, 0x714736).setOrigin(0, 1);
      this.buildWardrobeTap(null);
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
    stove.setInteractive().on('pointerup', () => {});
    this.buildWardrobeTap(wardrobe);
  }

  /** The Wardrobe: tap it (or its sign) to dress the crew; a red "!" when something better is unused. */
  private buildWardrobeTap(wardrobe: Phaser.GameObjects.GameObject | null) {
    const open = () => !this.ui.isOpen && this.wardrobe.showList();
    wardrobe?.setInteractive({ useHandCursor: true }).on('pointerup', open);
    const label = createText(this, 42, FLOOR_Y + 14, 'Wardrobe', this.art ? PAPER_TEXT.title : '#f3e2bd').setOrigin(0.5, 0.5).setDepth(3.1);
    if (this.art) nine(this, 42 - label.width / 2 - 6, FLOOR_Y + 6, label.width + 12, 16, 'ui_panel_popup').setDepth(3);
    this.add.zone(4, FLOOR_Y - 90, 76, 110).setOrigin(0, 0).setDepth(5).setInteractive({ useHandCursor: true }).on('pointerup', open);
    this.wardrobeDot = makeAlertDot(this, 64, FLOOR_Y - 84, 8);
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
          if (this.chars && w.look) bed.head.setTexture(charTexture(this, lookSpec(w.look, w.role, w.gear)), SLEEP_FRAME);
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
    this.wardrobeDot?.setVisible(wardrobeAlert(s));
    // A popup asked for from elsewhere (the Shop's gift card).
    const want = this.registry.get(HOUSE_OPEN) as string | undefined;
    if (want && !this.ui.busy) {
      this.registry.remove(HOUSE_OPEN);
      if (want === 'gifts') this.gifts.show();
      else this.wardrobe.showList();
    }
    // Re-render an open popup when what it shows changes.
    this.ui.tick(JSON.stringify([s.meta.diamonds, s.meta.gear, s.meta.scraps, s.meta.gifts, s.workers.map((w) => [w.id, w.gear, w.role, w.phase, w.at]), s.coins >= 0 ? Math.floor(s.coins / 10) : 0]));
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
    if (this.ui.isOpen) return;
    const s = this.ctx.state;
    if (i < s.workers.length && i < s.house.beds) return this.showWorker(s.workers[i].id);
    if (i < crewTotal(s) && i < s.house.beds) return this.showAway();
    if (i < s.house.beds) return this.showOffer('Free bed', 'Hire a worker to sleep here.', 'hireWorker');
    if (i === s.house.beds && !bedsMaxed(s)) return this.showOffer('Add a bed', 'One more bed: room for one more worker.', 'addBed');
  }

  /** The bed of a worker who is out on an expedition. */
  private showAway() {
    const ui = this.ui;
    ui.open(() => {
      const p = ui.panel(240, 92);
      ui.text(p.cx, p.y + 18, 'Taken bed', 'title');
      ui.text(p.cx, p.y + 38, 'Away on an expedition (see the Map).', 'body');
      ui.button(p.cx - 48, p.y + p.h - 32, 96, 'Close', () => ui.close(), 'secondary');
    });
  }

  /** Buy a coin upgrade (hire / bed) from a bed tap. */
  private showOffer(title: string, text: string, upgradeId: string) {
    const ui = this.ui;
    ui.open(() => {
      const s = this.ctx.state;
      const def = UPGRADE_BY_ID[upgradeId];
      const cost = getCost(s, def);
      const p = ui.panel(240, 110);
      ui.text(p.cx, p.y + 18, title, 'title');
      ui.text(p.cx, p.y + 38, text, 'body');
      const why = upgradeId === 'hireWorker' && !hasFreeBed(s) ? 'No free bed' : !canBuy(s, def) ? `Needs ${cost} coins` : '';
      if (why) ui.text(p.cx, p.y + 54, why, 'body');
      ui.button(p.x + 14, p.y + p.h - 32, 96, 'Close', () => ui.close(), 'secondary');
      ui.button(p.x + p.w - 110, p.y + p.h - 32, 96, `${cost}`, () => {
        if (buyUpgrade(this.ctx.state, upgradeId)) {
          this.ctx.save();
          ui.close();
        }
      }, 'primary', 'icon_coins', canBuy(s, def));
    });
  }

  // --- Worker card --------------------------------------------------------------------------------

  /** Name, role, look, what they wear and what they're up to, with their character big. */
  private showWorker(workerId: number) {
    const ui = this.ui;
    ui.open(() => {
      const s = this.ctx.state;
      const w = s.workers.find((x) => x.id === workerId);
      if (!w) return ui.close();
      const p = ui.panel(300, 196);
      // Portrait: their character (wearing their clothes) on a little paper stage, idle.
      ui.frame(p.x + 12, p.y + 14, 104, 116);
      if (this.chars && w.look) {
        const tex = charTexture(this, lookSpec(w.look, w.role, w.gear));
        const spr = ui.m(this.add.sprite(p.x + 66, p.y + 124, tex, 0).setOrigin(0.5, 30 / 32).setScale(4));
        spr.play(charAnimKey(tex, 'idle'));
      }
      const tx = p.x + 128;
      ui.text(tx, p.y + 22, workerName(w), 'title', undefined, 0);
      ui.text(tx, p.y + 40, roleName(w), 'highlight', 8, 0);
      ui.text(tx, p.y + 56, this.statusText(w), 'body', 8, 0);
      if (w.look) {
        const l = w.look;
        const hat = HATS[l.hat] ?? 'none';
        const lines = [
          `${SKIN_TONES[l.skin]?.id ?? ''} skin`,
          `${HAIR_COLORS[l.hairColor]?.name ?? ''} ${HAIR_STYLES[l.hair] === 'beard' ? 'hair, beard' : `${HAIR_STYLES[l.hair]} hair`}`,
          w.gear?.shirt ? GEAR_BY_ID[w.gear.shirt]?.name ?? '' : `${SHIRTS[l.shirt]?.name ?? ''} shirt`,
          w.gear?.hat ? GEAR_BY_ID[w.gear.hat]?.name ?? '' : hat === 'none' ? 'no hat' : hat === 'hardhat' ? 'hard hat' : `${HAT_COLORS[l.hatColor]?.id ?? ''} ${hat}`,
        ];
        lines.forEach((t, k) => ui.text(tx, p.y + 76 + k * 12, t, 'body', 8, 0));
      }
      const worn = SLOTS.filter((sl) => w.gear?.[sl.id]).length;
      const bonus = bonusLines(s, w);
      ui.text(tx, p.y + 128, `Clothes ${worn}/${SLOTS.length}${bonus.length ? `: ${bonus[0]}${bonus.length > 1 ? '...' : ''}` : ''}`, 'body', 8, 0);
      ui.text(p.x + 14, p.y + 146, 'Dress the crew at the Wardrobe.', 'body', 8, 0);
      ui.button(p.x + p.w - 134, p.y + p.h - 32, 120, 'Close', () => ui.close(), 'primary');
    });
  }

  private statusText(w: WorkerState) {
    if (w.phase === Phase.SLEEPING) return 'Asleep in bed';
    if (w.phase === Phase.HOMEWARD) return 'Heading home';
    if (inBed(w)) return 'Resting in bed';
    const t = taskInfo(this.ctx.state, w);
    return t.kind === 'idle' ? 'Idle: nothing to do' : `${t.doing}${t.why ? ` (${t.why})` : ''}`;
  }
}
