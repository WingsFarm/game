import Phaser from 'phaser';
import { USE_PLACEHOLDERS } from '../config/art';
import { BALANCE } from '../config/balance';
import {
  COLLECTION, COLLECTION_BY_ID, DESTINATION_BY_ID, DestinationDef, DESTINATIONS, EXPEDITION_UPGRADES, ExpeditionTier, FUTURE_SPOTS, LootEntry, MAP_H, TOWN_POS,
} from '../config/expeditions';
import { GEAR_BY_ID, RARITY_BY_ID } from '../config/gear';
import { RESOURCE_BY_ID } from '../config/resources';
import { SCREEN } from '../config/screens';
import {
  bestLog, buyExpUpgrade, canSend, coinsPerWorkerHour, crewChance, destUnlocked, expectedCoins, expMeta, expSlots, expState, expUpgradeCost, expUpgradeLevel,
  expXpToNext, freeSlots, giantsFelled, maxCrew, OpenedLoot, openExpedition, sendExpedition, tripSeconds, tripXp, unlockText, visibleDestinations,
} from '../core/expeditions';
import { formatNum } from '../core/format';
import { ExpeditionRun, WorkerState } from '../core/types';
import { playSfx } from '../platform/sound';
import { gameNow } from '../core/clock';
import { currentTown, nextTown, prestigeBadge, prestigeUnlocked } from '../core/prestige';
import { currentEvent } from '../core/timedEvents';
import { anchor } from '../render/anchors';
import { CHAR_ORIGIN_Y, charAnimKey, charTexture, lookSpec, useChars } from '../render/characters';
import { backpack, itemIcon, landmark, REGION_PX, terrain } from '../render/regionArt';
import { createText, UIText } from '../render/text';
import { Button, makeButton } from '../render/ui/Button';
import { HOUSE_ATLAS, icon, nine, PAPER_TEXT, panel, useArt } from '../render/ui/skin';
import { ProgressBar } from '../render/views/ProgressBar';
import { WorkerSpot } from '../render/views/WorkerView';
import { COLORS, RESOURCE_ICONS } from '../render/visuals';
import { ModalKit } from './house/ModalKit';
import { ScreenScene } from './ScreenScene';

const W = SCREEN.width;
/** Expedition Level strip on top, the map, then one row per expedition slot. */
const HEAD_H = 34;
const ROW_H = 32;
const LIST_PAD = 6;
/** Crew on the map: one art px = one render px. */
const CREW_SCALE = 2 / 3;

type Pt = { x: number; y: number };
const TIER_NAMES: Record<ExpeditionTier, string> = { tutorial: 'Very near', near: 'Near', mid: 'Mid', far: 'Far' };

/** "2h 30m", "4m 05s". */
const tripTime = (sec: number) => {
  const s = Math.max(0, Math.ceil(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const two = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}h ${two(m)}m` : `${m}m ${two(s % 60)}s`;
};
/** Local clock time `sec` from now ("back at 07:30"). */
const clockIn = (sec: number) => {
  const d = new Date(Date.now() + sec * 1000);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const pct = (p: number) => (p >= 0.995 ? 'always' : p < 0.01 ? '<1%' : `${Math.round(p * 100)}%`);
const people = (n: number) => `${n} worker${n === 1 ? '' : 's'}`;
const depth = (o: Phaser.GameObjects.GameObject, d: number) => (o as unknown as Phaser.GameObjects.Components.Depth).setDepth(d);

interface TripRow {
  run: ExpeditionRun;
  text: UIText;
  bar: ProgressBar | null;
}

/** One card of the reveal. special: 0 plain, 1 rare, 2 the best finds. */
interface RevealCard {
  draw: (x: number, y: number) => Phaser.GameObjects.GameObject;
  text: string;
  sub?: string;
  color?: string;
  special: number;
}

/**
 * The Map tab: a pixel-art regional map with the player's town, the places workers can be sent to and
 * the roads between them; a row per expedition slot underneath (countdown, or Open once the crew is
 * back). Places still locked are dark silhouettes with what unlocks them. Tapping a place opens its
 * card (trip time, crew, loot odds, Send). Rules are in core/expeditions.ts, places in
 * config/expeditions.ts. The guided first trip points at the anchors tagged here (TutorialScene).
 */
export class RegionScene extends ScreenScene {
  private art = false;
  private ui!: ModalKit;
  private mapH = MAP_H;
  private listY = 0;
  private nodes: Phaser.GameObjects.GameObject[] = [];
  private nodesKey = '';
  private rows: (TripRow | null)[] = [];
  private rowObjs: Phaser.GameObjects.GameObject[] = [];
  private rowsKey = '';
  private crews = new Map<number, Phaser.GameObjects.Container>();
  private levelText!: UIText;
  private xpText!: UIText;
  private xpBar!: ProgressBar;
  private upgradesBtn!: Button;
  /** The open card: a destination, the crew size picked for it and its coin rate. */
  private picked: { dest: DestinationDef; n: number; perHour: number } | null = null;
  private popup: 'dest' | 'upgrades' | 'info' | 'reveal' | null = null;

  constructor() {
    super('region');
  }

  /** Outfit and scraps icons come from the House art, which isn't loaded at boot. */
  preload() {
    if (!USE_PLACEHOLDERS && !this.textures.exists(HOUSE_ATLAS.key)) this.load.atlas(HOUSE_ATLAS.key, HOUSE_ATLAS.png, HOUSE_ATLAS.json);
  }

  protected build() {
    this.worldH = SCREEN.view.h;
    this.art = useArt(this);
    this.ui = new ModalKit(this);
    this.nodes = [];
    this.nodesKey = '';
    this.rows = [];
    this.rowObjs = [];
    this.rowsKey = '';
    this.crews = new Map();
    this.picked = null;
    this.popup = null;
    this.layout();
    this.buildHeader();
    // What the guided first trip needs to know (TutorialScene): the open popup, and its place.
    this.registry.set('regionView', () => ({ popup: this.popup, dest: this.popup === 'dest' ? (this.picked?.dest.id ?? null) : null }));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.registry.set('regionView', null));
  }

  private layout() {
    const listH = LIST_PAD * 2 + expSlots(this.ctx.state) * ROW_H;
    this.mapH = Math.floor((SCREEN.view.h - listH - HEAD_H) / REGION_PX) * REGION_PX;
    this.listY = HEAD_H + this.mapH;
    const keep = [TOWN_POS, ...DESTINATIONS.map((d) => d.pos), ...FUTURE_SPOTS.map((f) => f.pos)].map((p) => {
      const q = this.at(p);
      return { x: q.x / REGION_PX, y: (q.y - HEAD_H) / REGION_PX };
    });
    this.add.image(0, HEAD_H, terrain(this, W / REGION_PX, this.mapH / REGION_PX, keep)).setOrigin(0, 0).setScale(REGION_PX).setDepth(0);
  }

  /** Config map position -> this screen (the map stretches with the view). */
  private at(p: Pt): Pt {
    return { x: p.x, y: HEAD_H + Math.round((p.y * this.mapH) / MAP_H) };
  }

  private buildHeader() {
    panel(this, 0, 0, W, HEAD_H, 'top').setDepth(20);
    this.levelText = createText(this, 8, 10, '').setOrigin(0, 0.5).setDepth(21);
    this.xpText = createText(this, 150, 10, '', COLORS.muted).setOrigin(1, 0.5).setDepth(21);
    this.xpBar = new ProgressBar(this, 140, 4, 'grow');
    const finds = makeButton(this, W - 186, 5, 84, 23, 'Finds', () => this.openFinds(), { style: 'secondary', icon: 'icon_trophy', iconPos: 'left' });
    this.upgradesBtn = makeButton(this, W - 98, 5, 92, 23, 'Upgrades', () => this.openUpgrades(), { style: 'secondary', icon: 'icon_upgrade', iconPos: 'left' });
    for (const o of [...finds.objects, ...this.upgradesBtn.objects]) depth(o, 21);
  }

  // --- The map ------------------------------------------------------------------------------------

  private posOf(id: string): Pt {
    return this.at(DESTINATION_BY_ID[id]?.pos ?? TOWN_POS);
  }

  /** The road from the town to a place, through the places before it. */
  private route(id: string): Pt[] {
    const d = DESTINATION_BY_ID[id];
    return d ? [...this.route(d.from), this.posOf(id)] : [this.at(TOWN_POS)];
  }

  /** Point at 0..1 along a route (its legs bend, as drawn by road()). */
  private along(route: Pt[], t: number): Pt {
    const legs = route.length - 1;
    if (legs <= 0) return route[0];
    const k = Math.min(legs - 1, Math.floor(t * legs));
    return this.bend(route[k], route[k + 1], t * legs - k);
  }

  private bend(a: Pt, b: Pt, t: number): Pt {
    const mx = (a.x + b.x) / 2 + (b.y - a.y) * 0.14;
    const my = (a.y + b.y) / 2 - (b.x - a.x) * 0.14;
    const u = 1 - t;
    return { x: u * u * a.x + 2 * u * t * mx + t * t * b.x, y: u * u * a.y + 2 * u * t * my + t * t * b.y };
  }

  private road(g: Phaser.GameObjects.Graphics, a: Pt, b: Pt, open: boolean) {
    const n = Math.round(Math.hypot(b.x - a.x, b.y - a.y) / 7);
    for (let i = 1; i < n; i++) {
      const p = this.bend(a, b, i / n);
      const x = Math.round(p.x / REGION_PX) * REGION_PX;
      const y = Math.round(p.y / REGION_PX) * REGION_PX;
      g.fillStyle(open ? 0x714736 : 0x2c4c2e, 1).fillRect(x - 2, y, 4, 4);
      if (open) g.fillStyle(0xf3e2bd, 1).fillRect(x - 2, y, 4, 2);
    }
  }

  private node<T extends Phaser.GameObjects.GameObject>(o: T, d: number): T {
    depth(o, d);
    this.nodes.push(o);
    return o;
  }

  /** Name tag: text on a dark chip, centered on x and kept on screen. */
  private tag(x: number, y: number, text: string, color: string, d = 4) {
    const t = this.node(createText(this, 0, y, text, color).setOrigin(0.5, 0.5), d + 0.1);
    const w = Math.ceil(t.width) + 8;
    t.setX(Phaser.Math.Clamp(Math.round(x), w / 2 + 2, W - w / 2 - 2));
    this.node(this.add.rectangle(t.x, y, w, 13, 0x21101b, 0.82), d);
    return t;
  }

  /** Tap zone of a place. The press must start on it: a popup closed by a press must not open a card on release. */
  private tap(p: Pt, fn: () => void) {
    const z = this.node(this.add.zone(p.x, p.y + 4, 58, 58), 6).setInteractive({ useHandCursor: true });
    let down = false;
    z.on('pointerdown', () => (down = true));
    z.on('pointerout', () => (down = false));
    z.on('pointerup', (ptr: Phaser.Input.Pointer) => {
      const hit = down && ptr.getDistance() <= 12;
      down = false;
      if (hit) fn();
    });
    return z;
  }

  private buildNodes() {
    const { state } = this.ctx;
    this.nodes.forEach((o) => {
      this.tweens.killTweensOf(o);
      o.destroy();
    });
    this.nodes = [];
    const dests = visibleDestinations(state);
    const town = this.at(TOWN_POS);
    const roads = this.node(this.add.graphics(), 1);
    for (const f of FUTURE_SPOTS) this.road(roads, this.posOf(f.from), this.at(f.pos), false);
    // The town's road to the north west still starts at the meadow once that place is gone.
    const meadow = DESTINATIONS.find((d) => d.tutorialOnly);
    if (meadow && !dests.includes(meadow)) this.road(roads, town, this.posOf(meadow.id), true);
    for (const d of dests) this.road(roads, this.posOf(d.from), this.posOf(d.id), destUnlocked(state, d));

    this.node(this.add.image(town.x, town.y, landmark(this, 'town')).setScale(REGION_PX), 3);
    this.tag(town.x, town.y + 25, currentTown(state).name, '#efc65a');

    for (const f of FUTURE_SPOTS) {
      const p = this.at(f.pos);
      // The next town: moving there is prestige (core/prestige.ts). The event region opens while one runs.
      const town = f.kind === 'town';
      const open = town ? prestigeUnlocked(state) : !!currentEvent(state, gameNow());
      this.node(this.add.image(p.x, p.y, landmark(this, f.id, !open)).setScale(REGION_PX).setAlpha(open ? 1 : 0.6), 3);
      const label = town ? (open ? 'Move here!' : nextTown(state).name) : open ? 'Event!' : 'Soon';
      this.tag(p.x, p.y + 24, label, open ? '#a3c55a' : '#b8a99a');
      if (town && prestigeBadge(state)) this.tag(p.x, p.y - 26, 'STARS', '#efc65a', 5);
      this.tap(p, () => (town ? this.goTo('prestige') : open ? this.goTo('event') : this.openInfo(f.name, f.hint)));
    }

    const { seen, level } = expMeta(state);
    for (const d of dests) {
      const p = this.posOf(d.id);
      const open = destUnlocked(state, d);
      const run = expState(state).runs.find((r) => r.dest === d.id);
      const img = this.node(this.add.image(p.x, p.y, landmark(this, d.id, !open)).setScale(REGION_PX), 3);
      if (open) this.tag(p.x, p.y + 25, d.name, '#ffffff');
      else {
        // What unlocks it, one line per requirement still missing.
        const lines = [level < d.level ? `Exp. Lv ${d.level}` : '', giantsFelled(state) < d.giants ? `${d.giants} Giant${d.giants > 1 ? 's' : ''} felled` : ''].filter(Boolean);
        lines.forEach((l, i) => this.tag(p.x, p.y + 25 + i * 13, l, '#efc65a'));
        if (this.art) this.node(icon(this, p.x, p.y + 4, 'icon_lock'), 3.5);
      }
      if (open && !seen.includes(d.id) && !run) {
        const n = this.tag(p.x, p.y - 26, 'NEW', '#a3c55a', 5);
        this.tweens.add({ targets: n, alpha: { from: 1, to: 0.4 }, duration: 500, yoyo: true, repeat: -1 });
      }
      if (run?.loot) this.tweens.add({ targets: img, y: p.y - 3, duration: 420, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      anchor(`region:dest:${d.id}`, this.tap(p, () => this.pick(d)));
    }
  }

  // --- Crews walking the map -----------------------------------------------------------------------

  /** A crew walks out during the first half of its trip and home during the second. */
  private updateCrews() {
    const alive = new Set<number>();
    for (const run of expState(this.ctx.state).runs) {
      if (run.loot) continue;
      alive.add(run.id);
      let c = this.crews.get(run.id);
      if (!c) this.crews.set(run.id, (c = this.add.container(0, 0, this.crewSprites(run.crew)).setDepth(3.8)));
      const done = Phaser.Math.Clamp(1 - run.left / Math.max(1, run.duration), 0, 1);
      const out = done < 0.5;
      const t = out ? done * 2 : 2 - done * 2;
      const route = this.route(run.dest);
      const p = this.along(route, t);
      const ahead = this.along(route, Phaser.Math.Clamp(t + (out ? 0.03 : -0.03), 0, 1));
      c.setPosition(Math.round(p.x), Math.round(p.y) + 6);
      for (const s of c.list) if (s instanceof Phaser.GameObjects.Sprite) s.setFlipX(ahead.x < p.x);
    }
    for (const [id, c] of this.crews) {
      if (alive.has(id)) continue;
      c.destroy();
      this.crews.delete(id);
    }
  }

  private crewSprites(crew: WorkerState[]): Phaser.GameObjects.GameObject[] {
    return crew.slice(0, 3).map((w, i, all) => {
      const x = (i - (all.length - 1) / 2) * 9;
      if (!useChars(this) || !w.look) return this.add.circle(x, -4, 4, 0xefc65a).setStrokeStyle(1, 0x21101b);
      const key = charTexture(this, lookSpec(w.look, w.role, w.gear));
      return this.add.sprite(x, 0, key, 0).setOrigin(0.5, CHAR_ORIGIN_Y).setScale(CREW_SCALE).play({ key: charAnimKey(key, 'walk'), startFrame: i * 2 });
    });
  }

  // --- Slots ------------------------------------------------------------------------------------

  private buildRows() {
    const { state } = this.ctx;
    this.rowObjs.forEach((o) => o.destroy());
    this.rows.forEach((r) => r?.bar?.destroy());
    this.rowObjs = [];
    this.rows = [];
    const put = <T extends Phaser.GameObjects.GameObject>(o: T, d = 21): T => {
      depth(o, d);
      this.rowObjs.push(o);
      return o;
    };
    put(panel(this, 0, this.listY, W, SCREEN.view.h - this.listY, 'sheet'), 20);
    const runs = [...expState(state).runs].sort((a, b) => Number(!!b.loot) - Number(!!a.loot) || a.left - b.left);
    let tagged = false;
    for (let i = 0; i < Math.max(expSlots(state), runs.length); i++) {
      const y = this.listY + LIST_PAD + i * ROW_H;
      const mid = y + ROW_H / 2;
      const run = runs[i];
      if (!run) {
        put(createText(this, 14, mid, 'Crew ready: tap a place on the map.', COLORS.muted).setOrigin(0, 0.5));
        this.rows.push(null);
        continue;
      }
      put(this.add.image(24, mid, landmark(this, run.dest)).setScale(4 / 3));
      const name = DESTINATION_BY_ID[run.dest]?.name ?? '?';
      if (run.loot) {
        const text = put(createText(this, 44, mid, `Back from ${name}!`, '#efc65a').setOrigin(0, 0.5));
        const b = makeButton(this, W - 92, y + 3, 82, 25, 'Open', () => this.openLoot(run.id), { style: 'primary', icon: 'icon_gift', iconPos: 'left' });
        b.objects.forEach((o) => put(o, 22));
        if (!tagged) anchor('region:open', b.bg);
        tagged = true;
        this.rows.push({ run, text, bar: null });
      } else {
        put(createText(this, 44, y + 10, `${name}  ·  ${people(run.roles.length)}`).setOrigin(0, 0.5));
        const text = put(createText(this, W - 12, y + 10, '', '#efc65a').setOrigin(1, 0.5));
        this.rows.push({ run, text, bar: new ProgressBar(this, W - 58, 4, 'work') });
      }
    }
  }

  // --- A place's card -----------------------------------------------------------------------------

  private pick(d: DestinationDef) {
    const { state } = this.ctx;
    playSfx('click');
    const { seen } = expMeta(state);
    if (destUnlocked(state, d) && !seen.includes(d.id)) seen.push(d.id);
    const n = Phaser.Math.Clamp(d.tutorialOnly ? 1 : (this.picked?.n ?? 1), 1, Math.max(1, maxCrew(state)));
    this.picked = { dest: d, n, perHour: coinsPerWorkerHour(state, d, n) };
    this.popup = 'dest';
    this.ui.open(() => this.renderDest());
  }

  private close() {
    this.popup = null;
    this.ui.close();
  }

  private openInfo(title: string, text: string) {
    playSfx('click');
    this.popup = 'info';
    this.ui.open(() => {
      const p = this.ui.panel(300, 110);
      this.ui.text(p.cx, p.y + 20, title, 'title');
      this.ui.text(p.cx, p.y + 46, text, 'body');
      this.ui.button(p.cx - 45, p.y + p.h - 34, 90, 'Close', () => this.close(), 'secondary');
    });
  }

  /** How a loot entry reads on the card: icon, "2-4 diamonds". */
  private entryLabel(e: LootEntry): { name: string; draw: (x: number, y: number) => void; color?: string } {
    const ui = this.ui;
    const [a, b] = e.amount ?? [1, 1];
    const range = (k = 1) => {
      const [lo, hi] = [Math.round(a * k), Math.round(b * k)];
      return lo === hi ? (lo > 1 ? `${lo} ` : '') : `${lo}-${hi} `;
    };
    const s = b > 1 ? 's' : '';
    switch (e.kind) {
      case 'diamonds':
        return { name: `${range()}diamond${s}`, draw: (x, y) => ui.icon(x, y, 'icon_diamond') };
      case 'scraps':
        return { name: `${range()}scraps`, draw: (x, y) => ui.image(x, y, 'gear_scraps') };
      case 'gift':
        return { name: `${range()}gift${s}`, draw: (x, y) => ui.icon(x, y, 'icon_gift') };
      case 'sapling':
        return { name: `${range()}rare sapling${s}`, draw: (x, y) => ui.icon(x, y, 'icon_tree_pine') };
      case 'logs': {
        const log = bestLog(this.ctx.state);
        const k = 1 + BALANCE.expeditions.logsPerLevel * (expMeta(this.ctx.state).level - 1);
        return { name: `${range(k)}${RESOURCE_BY_ID[log]?.name ?? 'logs'}`, draw: (x, y) => ui.icon(x, y, RESOURCE_ICONS[log] ?? 'icon_log') };
      }
      case 'gear': {
        const r = RARITY_BY_ID[e.rarity ?? 'common'];
        return { name: `${r.name} outfit`, draw: (x, y) => ui.image(x, y, `gear_hat_${r.id}`), color: r.color };
      }
      default:
        return { name: 'Collection find', draw: (x, y) => ui.m(this.add.image(x, y, itemIcon(this, e.items?.[0] ?? 'coin')).setScale(4 / 3)) };
    }
  }

  private renderDest() {
    const sel = this.picked;
    if (!sel) return;
    const { state } = this.ctx;
    const ui = this.ui;
    const d = sel.dest;
    const open = destUnlocked(state, d);
    const max = Math.max(1, maxCrew(state));
    const n = (sel.n = Phaser.Math.Clamp(sel.n, 1, max));
    const lootH = 20 + Math.ceil(d.loot.length / 2) * 20;
    const p = ui.panel(340, lootH + (open ? 190 : 130));
    const sec = tripSeconds(state, d);
    ui.text(p.cx, p.y + 18, d.name, 'title');
    ui.m(this.add.image(p.x + 30, p.y + 33, landmark(this, d.id, !open)).setScale(REGION_PX));
    ui.text(p.cx, p.y + 34, `${TIER_NAMES[d.tier]}  ·  ${tripTime(sec)}${open ? `  ·  back at ${clockIn(sec)}` : ''}`, 'body');
    ui.text(p.cx, p.y + 49, d.blurb, 'body');
    let y = p.y + 64;
    ui.frame(p.x + 10, y, p.w - 20, lootH);
    // Odds are for the crew picked below (each worker looks on their own).
    ui.text(p.x + 18, y + 10, open ? `${people(n)} may bring back:` : 'May bring back:', 'title', undefined, 0);
    d.loot.forEach((e, i) => {
      const x = p.x + 14 + (i % 2) * 158;
      const ly = y + 28 + Math.floor(i / 2) * 20;
      const l = this.entryLabel(e);
      l.draw(x + 9, ly);
      ui.text(x + 20, ly, l.name, l.color ?? 'body', undefined, 0);
      ui.text(x + 152, ly, pct(crewChance(state, e, n)), 'highlight', undefined, 1);
    });
    y += lootH + 14;
    if (!open) {
      ui.text(p.cx, y, `Unlocks with: ${unlockText(state, d)}`, 'title');
      ui.button(p.cx - 45, p.y + p.h - 34, 90, 'Close', () => this.close(), 'secondary', undefined, true, 25);
      return;
    }
    const coins = expectedCoins(state, d, n, sel.perHour);
    ui.text(p.cx, y, `${coins > 0 ? `${formatNum(coins)} coins for sure  ·  ` : ''}+${tripXp(state, d, n)} Expedition XP`, 'highlight');
    y += 13;
    const step = (k: number) => {
      sel.n = n + k;
      sel.perHour = coinsPerWorkerHour(state, d, sel.n);
      this.ui.open(() => this.renderDest());
    };
    ui.button(p.cx - 84, y, 28, '-', () => step(-1), 'secondary', undefined, n > 1, 24);
    ui.text(p.cx, y + 11, people(n), 'title');
    ui.button(p.cx + 56, y, 28, '+', () => step(1), 'secondary', undefined, n < max && state.workers.length > 0, 24);
    const err = canSend(state, d.id, n);
    const note =
      err === 'slots' ? 'Every crew slot is in use.' : err === 'workers' ? 'Nobody is home to send.' : `${state.workers.length} at home. Away, they don't work in town.`;
    ui.text(p.cx, y + 36, note, err ? '#b3261e' : 'body');
    ui.button(p.x + 16, p.y + p.h - 34, 110, 'Close', () => this.close(), 'secondary', undefined, true, 25);
    const send = ui.button(p.x + p.w - 176, p.y + p.h - 34, 160, `Send ${people(n)}`, () => this.send(), 'primary', undefined, !err, 25);
    anchor('region:send', send.bg);
  }

  private send() {
    const sel = this.picked;
    if (!sel || !sendExpedition(this.ctx.state, sel.dest.id, sel.n)) return;
    playSfx('horn');
    this.ctx.save();
    this.close();
  }

  // --- Upgrades / collection ------------------------------------------------------------------------

  private canAfford = (id: string) => {
    const { state } = this.ctx;
    const u = EXPEDITION_UPGRADES.find((x) => x.id === id)!;
    const cost = expUpgradeCost(state, id);
    return cost !== null && cost <= (u.currency === 'coins' ? state.coins : state.meta.diamonds);
  };

  private openUpgrades() {
    this.popup = 'upgrades';
    this.ui.open(() => this.renderUpgrades());
  }

  private renderUpgrades() {
    const { state } = this.ctx;
    const ui = this.ui;
    const p = ui.panel(340, 74 + EXPEDITION_UPGRADES.length * 46);
    ui.text(p.cx, p.y + 18, 'Expedition upgrades', 'title');
    EXPEDITION_UPGRADES.forEach((u, i) => {
      const y = p.y + 32 + i * 46;
      const cost = expUpgradeCost(state, u.id);
      ui.frame(p.x + 10, y, p.w - 20, 42);
      ui.text(p.x + 18, y + 13, `${u.name}  ${expUpgradeLevel(state, u.id)}/${u.maxLevel}`, 'title', undefined, 0);
      ui.text(p.x + 18, y + 29, u.desc, 'body', undefined, 0);
      if (cost === null) {
        ui.text(p.x + p.w - 54, y + 21, 'MAX', 'highlight');
        return;
      }
      const buy = () => {
        if (!buyExpUpgrade(state, u.id)) return;
        playSfx('purchase');
        this.ctx.save();
        // Another slot: one more row under the map, so the screen is laid out again.
        if (u.effect === 'slots') this.scene.restart();
        else this.openUpgrades();
      };
      ui.button(p.x + p.w - 96, y + 8, 80, formatNum(cost), buy, 'primary', u.currency === 'coins' ? 'icon_coins' : 'icon_diamond', this.canAfford(u.id), 26);
    });
    ui.button(p.cx - 45, p.y + p.h - 34, 90, 'Close', () => this.close(), 'secondary', undefined, true, 25);
  }

  private openFinds() {
    this.popup = 'info';
    this.ui.open(() => {
      const ui = this.ui;
      const got = expMeta(this.ctx.state).collection;
      const p = ui.panel(340, 78 + Math.ceil(COLLECTION.length / 2) * 28);
      ui.text(p.cx, p.y + 18, `Collection  ${COLLECTION.filter((c) => got[c.id]).length}/${COLLECTION.length}`, 'title');
      COLLECTION.forEach((c, i) => {
        const x = p.x + 12 + (i % 2) * 160;
        const y = p.y + 46 + Math.floor(i / 2) * 28;
        const n = got[c.id] ?? 0;
        ui.frame(x, y - 13, 156, 26);
        ui.m(this.add.image(x + 14, y, itemIcon(this, c.id, !n)).setScale(4 / 3).setAlpha(n ? 1 : 0.6));
        ui.text(x + 28, y, n ? `${c.name}${n > 1 ? ` x${n}` : ''}` : '???', n ? 'title' : 'body', undefined, 0);
      });
      ui.button(p.cx - 45, p.y + p.h - 34, 90, 'Close', () => this.close(), 'secondary', undefined, true, 25);
    });
  }

  // --- The reveal ---------------------------------------------------------------------------------

  private openLoot(runId: number) {
    if (this.popup) return;
    const got = openExpedition(this.ctx.state, runId);
    if (!got) return;
    // Granted and saved before the show: closing the game mid-reveal loses nothing.
    this.ctx.save();
    this.popup = 'reveal';
    this.ui.open(() => this.renderReveal(got));
  }

  private revealCards({ loot, logsStored, logCoins, treesGrown, spareScraps, gear, newItems }: OpenedLoot): RevealCard[] {
    const cards: RevealCard[] = [];
    const kit = (frame: string) => (x: number, y: number) => (this.art ? icon(this, x, y, frame) : this.add.circle(x, y, 6, 0xefc65a));
    const outfit = (frame: string) => (x: number, y: number) => this.ui.image(x, y, frame, 1);
    const plural = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`;
    const coins = loot.coins + logCoins;
    if (coins > 0) cards.push({ draw: kit('icon_coins'), text: `${formatNum(coins)} coins`, special: 0 });
    for (const [res, n] of Object.entries(loot.logs)) {
      const kept = logsStored[res] ?? 0;
      cards.push({ draw: kit(RESOURCE_ICONS[res] ?? 'icon_log'), text: `${n} ${RESOURCE_BY_ID[res]?.name ?? res}`, sub: kept < n ? `${kept} kept, rest sold` : undefined, special: 0 });
    }
    if (loot.scraps > 0) cards.push({ draw: outfit('gear_scraps'), text: plural(loot.scraps, 'scrap'), special: 0 });
    if (loot.saplings > 0) cards.push({ draw: kit('icon_tree_pine'), text: plural(loot.saplings, 'rare sapling'), sub: treesGrown ? `${plural(treesGrown, 'tree')} grown!` : `all grown: +${spareScraps} scraps`, special: 1 });
    if (loot.gifts > 0) cards.push({ draw: kit('icon_gift'), text: plural(loot.gifts, 'gift'), sub: 'open at the House', special: 1 });
    if (loot.diamonds > 0) cards.push({ draw: kit('icon_diamond'), text: plural(loot.diamonds, 'diamond'), special: 1 });
    for (const g of gear) {
      const def = GEAR_BY_ID[g.id];
      const r = RARITY_BY_ID[def.rarity];
      cards.push({ draw: outfit(def.icon), text: def.name, sub: g.dup ? `have it: +${g.scraps} scraps` : `${r.name} outfit!`, color: r.color, special: def.rarity === 'legendary' || def.rarity === 'epic' ? 2 : 1 });
    }
    const finds = new Map<string, number>();
    for (const id of loot.collection) finds.set(id, (finds.get(id) ?? 0) + 1);
    for (const [id, n] of finds) {
      const fresh = newItems.includes(id);
      cards.push({ draw: (x, y) => this.add.image(x, y, itemIcon(this, id)).setScale(2), text: `${COLLECTION_BY_ID[id]?.name ?? id}${n > 1 ? ` x${n}` : ''}`, sub: fresh ? 'new find!' : 'another one', special: fresh ? 2 : 1 });
    }
    return cards;
  }

  /**
   * The backpack drops in, shakes and bursts; then the cards pop up one by one (plain loot first,
   * rare last, with a glow). A tap anywhere shows the rest at once.
   */
  private renderReveal(got: OpenedLoot) {
    const ui = this.ui;
    const { state } = this.ctx;
    const cards = this.revealCards(got);
    const rows = Math.max(1, Math.ceil(cards.length / 2));
    const step = Math.min(40, Math.floor((SCREEN.view.h - 160) / rows));
    const p = ui.panel(340, 144 + rows * step);
    ui.text(p.cx, p.y + 18, `Back from ${got.dest.name}!`, 'title');
    const bagY = p.y + 50;
    const bag = ui.m(this.add.image(p.cx, bagY, backpack(this)).setScale(REGION_PX), 63);
    this.tweens.add({ targets: bag, y: { from: p.y - 60, to: bagY }, duration: 380, ease: 'Bounce.easeOut' });
    this.time.delayedCall(400, () => {
      if (!bag.active) return;
      playSfx('giftShake');
      this.tweens.add({ targets: bag, angle: { from: -9, to: 9 }, duration: 70, yoyo: true, repeat: 4, onComplete: () => bag.setAngle(0) });
    });

    const ink = this.art ? PAPER_TEXT : { title: '#ffffff', body: COLORS.muted };
    const show: (() => void)[] = cards.map((c, i) => () => {
      const x = p.x + 12 + (i % 2) * 160;
      const y = p.y + 78 + Math.floor(i / 2) * step;
      const h = step - 4;
      const parts: Phaser.GameObjects.GameObject[] = [
        this.art ? nine(this, 0, 0, 156, h, 'ui_panel_popup') : this.add.rectangle(0, 0, 156, h, COLORS.uiChip).setOrigin(0, 0),
        c.draw(18, h / 2),
        createText(this, 34, c.sub ? h / 2 - 6 : h / 2, c.text, c.color ?? ink.title).setOrigin(0, 0.5),
      ];
      if (c.sub) parts.push(createText(this, 34, h / 2 + 7, c.sub, ink.body).setOrigin(0, 0.5));
      const box = ui.m(this.add.container(x, y, parts), 62);
      this.tweens.add({ targets: box, y: { from: y + 14, to: y }, alpha: { from: 0, to: 1 }, duration: 220, ease: 'Back.easeOut' });
      if (c.special > 0) this.sparkle(x + 18, y + h / 2, c.special);
      playSfx(c.special === 2 ? 'giftLegendary' : c.special === 1 ? 'giftReveal' : 'collect');
    });
    // Last: the XP (or the level-up and what it opened), and Collect.
    show.push(() => {
      const m = expMeta(state);
      const up = got.levelAfter > got.levelBefore;
      const fresh = up ? visibleDestinations(state).find((d) => d.level > got.levelBefore && destUnlocked(state, d)) : undefined;
      const text = up ? `Expedition Level ${got.levelAfter}!${fresh ? ` New: ${fresh.name}` : ''}` : `+${got.loot.xp} Expedition XP  ·  ${m.xp}/${expXpToNext(m.level)}`;
      ui.text(p.cx, p.y + p.h - 50, text, up ? 'highlight' : 'body');
      if (up) playSfx('mission');
      const b = ui.button(p.cx - 60, p.y + p.h - 38, 120, 'Collect', () => this.close(), 'primary', undefined, true, 26);
      b.objects.forEach((o) => depth(o, 64));
      anchor('region:collect', b.bg);
    });

    let next = 0;
    const advance = () => {
      if (!bag.active || next >= show.length) return;
      if (next === 0) this.sparkle(p.cx, bagY, 2);
      show[next++]();
      this.time.delayedCall(280, advance);
    };
    this.time.delayedCall(850, advance);
    const skip = ui.m(this.add.zone(0, ui.top, W, SCREEN.view.h).setOrigin(0, 0).setInteractive(), 63.5);
    skip.on('pointerdown', () => {
      skip.disableInteractive();
      while (next < show.length) show[next++]();
    });
  }

  private sparkle(x: number, y: number, size: number) {
    for (let i = 0; i < 6 + size * 5; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 16 + Math.random() * 20 * size;
      const dot = this.add.rectangle(x, y, 3, 3, [0xefc65a, 0xfcf4dc, 0xcd6726][i % 3]).setDepth(65);
      this.tweens.add({ targets: dot, x: x + Math.cos(a) * r, y: y + Math.sin(a) * r, alpha: 0, duration: 420 + Math.random() * 260, ease: 'Quad.easeOut', onComplete: () => dot.destroy() });
    }
  }

  // --- Every frame -------------------------------------------------------------------------------

  protected refresh() {
    const { state } = this.ctx;
    const m = expMeta(state);
    const trips = expState(state).runs.map((r) => `${r.id}${r.loot ? '!' : ''}`).join(',');
    const nodesKey = [m.level, giantsFelled(state), m.seen.length, m.tutorial >= 0, trips, prestigeUnlocked(state), prestigeBadge(state), !!currentEvent(state, gameNow())].join('|');
    if (nodesKey !== this.nodesKey) {
      this.nodesKey = nodesKey;
      this.buildNodes();
    }
    const rowsKey = `${expSlots(state)}|${trips}`;
    if (rowsKey !== this.rowsKey) {
      this.rowsKey = rowsKey;
      this.buildRows();
    }
    this.rows.forEach((r, i) => {
      if (!r?.bar) return;
      r.text.setText(tripTime(r.run.left));
      r.bar.update((W + 34) / 2, this.listY + LIST_PAD + i * ROW_H + 20, 1 - r.run.left / Math.max(1, r.run.duration), true, 21);
    });
    this.updateCrews();
    this.levelText.setText(`Expedition Lv ${m.level}`);
    this.xpText.setText(`${m.xp}/${expXpToNext(m.level)}`);
    this.xpBar.update(79, 20, m.xp / expXpToNext(m.level), true, 21);
    const affordable = EXPEDITION_UPGRADES.map((u) => this.canAfford(u.id));
    this.upgradesBtn.setStyle(affordable.includes(true) ? 'primary' : 'secondary');
    // Cards follow what changes under them (a crew comes home, coins come in).
    if (this.popup === 'dest') this.ui.tick(`${state.workers.length}|${freeSlots(state)}|${m.level}`);
    else if (this.popup === 'upgrades') this.ui.tick(affordable.join());
  }

  protected workerSpot(_w: WorkerState): WorkerSpot | null {
    return null;
  }
}
