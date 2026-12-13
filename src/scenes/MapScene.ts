import Phaser from 'phaser';
import { BUILDINGS } from '../config/buildings';
import { HOME_ID, MAP_BUILDINGS, MAP_GROUND_Y, MAP_SCALE } from '../config/layout';
import { SCREEN } from '../config/screens';
import { RESOURCE_BY_ID } from '../config/resources';
import { buildingAlerts } from '../core/alerts';
import { builtFloors, stationsIn } from '../core/GameState';
import { formatClock, StockSampler, timeToFull } from '../core/storage';
import { dayProgress } from '../core/systems/daySystem';
import { Phase, WorkerState } from '../core/types';
import { daylight, Daylight, landGlow, mix, skyBand, skyTint } from '../render/daylight';
import { createGroup } from '../render/shapes';
import { createText, UIText } from '../render/text';
import { onTap } from '../render/ui/input';
import { icon as kitIcon, kitImage, MAP_ATLAS, nine, PAPER_TEXT, PROPS_ATLAS, UI_DENSITY, useArt, useMapArt, useProps } from '../render/ui/skin';
import { ProgressBar } from '../render/views/ProgressBar';
import { WorkerSpot } from '../render/views/WorkerView';
import { BUILDING_LOOK, COLORS, ICON_COLORS, STATION_ART, STATUS_ICONS, TREE_VISUALS } from '../render/visuals';
import { ScreenScene } from './ScreenScene';
import { crispScale } from '../render/resolution';

interface MapIcons {
  idle: Phaser.GameObjects.Container;
  full: Phaser.GameObjects.Container;
  upgrade: Phaser.GameObjects.Container;
}

const G = MAP_GROUND_Y;
const S = MAP_SCALE;
/** Workers walk the road, this far below the building line. */
const ROAD_Y = G + 10;
/** Sky bands from the top of the screen down to the hills. */
const SKY_BANDS = 12;
const HORIZON = G - 30;

/** Lit window glass per building, in map art px (top-left x, y, w, h); `floor` = workshop floor (0 = ground). */
type Pane = { x: number; y: number; w: number; h: number; floor?: number };
const WINDOWS: Record<string, Pane[]> = {
  house: [{ x: 8, y: 23, w: 5, h: 5 }, { x: 24, y: 23, w: 5, h: 5 }, { x: 17, y: 11, w: 2, h: 2 }],
  warehouse: [{ x: 8, y: 27, w: 6, h: 5 }, { x: 46, y: 27, w: 6, h: 5 }],
  workshop: [
    { x: 7, y: 77, w: 6, h: 5, floor: 0 }, { x: 33, y: 77, w: 6, h: 5, floor: 0 },
    ...[1, 2, 3].flatMap((f) => [{ x: 9, y: 88 - f * 17 - 12, w: 6, h: 6, floor: f }, { x: 31, y: 88 - f * 17 - 12, w: 6, h: 6, floor: f }]),
    { x: 22, y: 10, w: 3, h: 3 },
  ],
  sawmill: [{ x: 7, y: 27, w: 5, h: 5 }, { x: 31, y: 27, w: 5, h: 5 }],
};
/** Chimney tops (art px) that smoke. */
const CHIMNEYS: Record<string, { x: number; y: number }> = { house: { x: 27, y: 1 }, workshop: { x: 8, y: 3 } };
/** Saw-blade sign center on the sawmill gable (art px). */
const SAW_SIGN = { x: 22, y: 9 };
const LAMPS = [54, 138, 204, 288];

/**
 * Main map: a side-view town strip with every building, a sky that follows the day clock
 * (sun arc, dusk, stars and moon), status bubbles above buildings. Tap a building to enter;
 * the house opens the House sheet. At night workers walk home and sleep (Zzz over the house).
 */
export class MapScene extends ScreenScene {
  private icons: Record<string, MapIcons> = {};
  /** Lit windows: glass + glow, shown at night (workshop panes only on built floors). */
  private panes: { building: string; floor?: number; glass: Phaser.GameObjects.Rectangle; glow: Phaser.GameObjects.Rectangle }[] = [];
  /** Boards over the windows of unbuilt workshop floors. */
  private boards: { floor: number; img: Phaser.GameObjects.Image }[] = [];
  /** Placeholder mode: per-floor window strips. */
  private floorWindows = new Map<string, Phaser.GameObjects.Rectangle[]>();
  private eta!: UIText;
  private art = false;

  // Sky
  private bands: Phaser.GameObjects.Rectangle[] = [];
  private stars: { r: Phaser.GameObjects.Rectangle; phase: number }[] = [];
  private sun: Phaser.GameObjects.Image | null = null;
  /** Soft glow around the sun, bigger and warmer near the horizon. */
  private halo: Phaser.GameObjects.Arc[] = [];
  private moon: Phaser.GameObjects.Image | null = null;
  private clouds: { img: Phaser.GameObjects.Image; speed: number }[] = [];
  private dark!: Phaser.GameObjects.Rectangle;
  private warmth!: Phaser.GameObjects.Rectangle;
  private lampGlows: Phaser.GameObjects.Arc[] = [];
  private mountains: Phaser.GameObjects.TileSprite | null = null;
  /** Little sky window behind the day card's sun / moon. */
  private dayWindow: Phaser.GameObjects.Rectangle | null = null;
  private saw: Phaser.GameObjects.Sprite | null = null;

  // Day card
  private dayIcon: Phaser.GameObjects.Image | null = null;
  private dayLabel!: UIText;
  private dayBar!: ProgressBar;

  private nextPuff = 0;
  private nextZ = 0;
  private light: Daylight = { night: 0, warm: 0, dusk: false };

  constructor() {
    super('map');
    this.workerScale = crispScale(1);
  }

  create() {
    this.icons = {};
    this.panes = [];
    this.boards = [];
    this.floorWindows = new Map();
    this.bands = [];
    this.stars = [];
    this.clouds = [];
    this.lampGlows = [];
    this.halo = [];
    this.sun = this.moon = this.saw = this.dayIcon = this.mountains = this.dayWindow = null;
    super.create();
  }

  protected build() {
    this.art = useMapArt(this);
    this.buildSky();
    this.buildGround();
    for (const id of Object.keys(MAP_BUILDINGS)) this.buildBuilding(id);
    // Night: one dark wash over land and buildings (sky has its own colors), lit windows above it.
    this.dark = this.add.rectangle(0, HORIZON - 40, SCREEN.width, SCREEN.view.h - HORIZON + 40, 0x10163a).setOrigin(0, 0).setDepth(7).setAlpha(0);
    this.warmth = this.add.rectangle(0, HORIZON - 40, SCREEN.width, SCREEN.view.h - HORIZON + 40, 0xff8a3a).setOrigin(0, 0).setDepth(7).setAlpha(0);
    this.buildCards();
  }

  // --- Sky ------------------------------------------------------------------------------------

  private buildSky() {
    const W = SCREEN.width;
    const bandH = Math.ceil(HORIZON / SKY_BANDS);
    for (let i = 0; i < SKY_BANDS; i++) this.bands.push(this.add.rectangle(0, i * bandH, W, bandH + 1, 0).setOrigin(0, 0).setDepth(-10));
    // Stars: 1 render px each, fixed pseudo-random spots in the upper sky.
    const px = 1 / 1.5;
    for (let i = 0; i < 46; i++) {
      const x = Math.round(((i * 137.5) % W) * 1.5) / 1.5;
      const y = Math.round(((i * 71.3) % (HORIZON * 0.7)) * 1.5) / 1.5 + 4;
      const size = i % 7 === 0 ? px * 2 : px;
      this.stars.push({ r: this.add.rectangle(x, y, size, size, i % 5 === 0 ? 0xf3e2bd : 0xffffff).setOrigin(0, 0).setDepth(-9), phase: i * 1.7 });
    }
    if (!this.art) return;
    this.halo = [44, 28].map((r) => this.add.circle(0, 0, r, 0xffd27a).setDepth(-8.5).setAlpha(0));
    this.sun = this.add.image(0, 0, MAP_ATLAS.key, 'map_sun_big').setScale(S).setDepth(-8);
    this.moon = this.add.image(0, 0, MAP_ATLAS.key, 'map_moon').setScale(S).setDepth(-8);
    if (useProps(this)) {
      const spots: [number, number, string][] = [[40, 70, 'prop_cloud_a'], [170, 40, 'prop_cloud_b'], [260, 96, 'prop_cloud_a'], [110, 150, 'prop_cloud_b'], [320, 176, 'prop_cloud_b']];
      spots.forEach(([x, y, f], i) => this.clouds.push({ img: this.add.image(x, y, PROPS_ATLAS.key, f).setScale(S).setDepth(-7), speed: 2 + (i % 3) * 1.3 }));
    }
    this.mountains = this.add.tileSprite(-30, G - 14, Math.ceil((W + 30) / S), 44, MAP_ATLAS.key, 'map_mountains').setOrigin(0, 1).setScale(S).setDepth(-6.5);
    this.add.tileSprite(0, G - 6, Math.ceil(W / S), 22, MAP_ATLAS.key, 'map_hills_far').setOrigin(0, 1).setScale(S).setDepth(-6).setTint(0xb8cfe0);
    this.add.tileSprite(-20, G, Math.ceil((W + 20) / S), 26, MAP_ATLAS.key, 'map_hills_near').setOrigin(0, 1).setScale(S).setDepth(-5);
  }

  // --- Ground ---------------------------------------------------------------------------------

  private buildGround() {
    const W = SCREEN.width;
    const H = SCREEN.view.h;
    if (!this.art) {
      this.add.ellipse(70, G + 10, 260, 120, COLORS.hill).setDepth(-5);
      this.add.ellipse(290, G + 16, 300, 110, COLORS.hill).setDepth(-5);
      this.add.rectangle(0, G, W, 6, COLORS.grass).setOrigin(0, 0);
      this.add.rectangle(0, G + 6, W, H - G - 6, COLORS.dirt).setOrigin(0, 0);
      this.add.rectangle(0, G + 6, W, 8, COLORS.road).setOrigin(0, 0);
      return;
    }
    const tile = (y: number, frame: string, h: number, depth = 0) =>
      this.add.tileSprite(0, y, Math.ceil(W / S), h, MAP_ATLAS.key, frame).setOrigin(0, 0).setScale(S).setDepth(depth);
    tile(G + 18, 'map_soil', Math.ceil((H - G - 18) / S));
    tile(G - 4, 'map_grass', 10);
    tile(G + 4, 'map_path', 8);
    tile(G + 14, 'map_grass', 10);
    tile(G + 28, 'map_fence', 9, 1);
    // Decor between buildings and along the verge.
    const decor: [number, number, string][] = [
      [52, G + 1, 'map_bush'], [136, G + 1, 'map_flowers'], [200, G + 1, 'map_rock'], [286, G + 1, 'map_flowers'],
      [20, G + 26, 'map_flowers'], [96, G + 27, 'map_rock'], [176, G + 26, 'map_bush'], [250, G + 26, 'map_flowers'], [330, G + 27, 'map_rock'],
    ];
    for (const [x, y, f] of decor) this.add.image(x, y, MAP_ATLAS.key, f).setOrigin(0.5, 1).setScale(S).setDepth(1);
    for (const x of LAMPS) {
      this.add.image(x, G + 4, MAP_ATLAS.key, 'map_lamp').setOrigin(0.5, 1).setScale(S).setDepth(3);
      this.lampGlows.push(this.add.circle(x, G + 4 - 31, 10, 0xffd27a).setDepth(8).setAlpha(0));
    }
  }

  // --- Buildings ------------------------------------------------------------------------------

  private buildBuilding(id: string) {
    const { x, w, h } = MAP_BUILDINGS[id];
    const def = BUILDINGS[id];
    const name = id === HOME_ID ? 'House' : def.name;
    if (this.art) this.artBuilding(id);
    else this.shapeBuilding(id);
    // Name board on the verge below the road.
    const label = createText(this, x + w / 2, G + 24, name, this.art ? PAPER_TEXT.title : '#f0e6d2').setOrigin(0.5, 0.5).setDepth(4);
    if (this.art && useProps(this)) {
      const signW = Math.ceil(label.width / S) + 8;
      this.add.nineslice(x + w / 2, G + 24, PROPS_ATLAS.key, 'prop_sign', signW, 12, 4, 4, 4, 4).setScale(S).setDepth(3);
    }
    const target = id === HOME_ID ? 'workers' : id;
    onTap(this.add.zone(x + w / 2, G - h / 2 + 6, w + 6, h + 24).setDepth(4), () => this.goTo(target));
    if (id !== HOME_ID) this.icons[id] = this.makeIcons(x + w / 2, G - h - 6);
  }

  private artBuilding(id: string) {
    const { x, w } = MAP_BUILDINGS[id];
    if (BUILDINGS[id]?.kind === 'plots') {
      const trees: [number, string][] = [[x + 6, 'map_pine_s'], [x + 18, 'map_pine'], [x + 38, 'map_pine_s'], [x + 52, 'map_pine']];
      trees.forEach(([tx, f]) => this.add.image(tx, G, MAP_ATLAS.key, f).setOrigin(0.5, 1).setScale(S).setDepth(2));
      this.add.image(x + 30, G + 2, MAP_ATLAS.key, 'map_stump').setOrigin(0.5, 1).setScale(S).setDepth(2);
      return;
    }
    this.add.image(x, G, MAP_ATLAS.key, `map_${id}`).setOrigin(0, 1).setScale(S).setDepth(2);
    const top = (artY: number) => G - this.textures.getFrame(MAP_ATLAS.key, `map_${id}`).height * S + artY * S;
    for (const p of WINDOWS[id] ?? []) {
      const gx = x + p.x * S;
      const gy = top(p.y);
      const glow = this.add.rectangle(gx - 2 * S, gy - 2 * S, (p.w + 4) * S, (p.h + 4) * S, 0xffc35a).setOrigin(0, 0).setDepth(8).setAlpha(0);
      const glass = this.add.rectangle(gx, gy, p.w * S, p.h * S, 0xffd98a).setOrigin(0, 0).setDepth(8).setAlpha(0);
      this.panes.push({ building: id, floor: p.floor, glass, glow });
      if (p.floor !== undefined && p.floor > 0) {
        this.boards.push({ floor: p.floor, img: this.add.image(gx - S, gy - S, MAP_ATLAS.key, 'map_win_board').setOrigin(0, 0).setScale(S).setDepth(3) });
      }
    }
    if (id === 'sawmill' && STATION_ART.saw?.spin && useProps(this)) {
      // The sawmill's sign is a saw blade that spins while any saw is cutting.
      this.saw = this.add.sprite(x + SAW_SIGN.x * S, top(SAW_SIGN.y), PROPS_ATLAS.key, STATION_ART.saw.spin.frames[0]).setScale(2 / 3).setDepth(3);
    }
    void w;
  }

  /** Placeholder shapes (no map atlas). */
  private shapeBuilding(id: string) {
    const { x, w, h } = MAP_BUILDINGS[id];
    const def = BUILDINGS[id];
    if (def?.kind === 'plots') {
      for (let i = 0; i < 4; i++) createGroup(this, TREE_VISUALS.pine.grown, x + 10 + i * 16, G, i % 2 ? 2 : 2.4).setDepth(2);
      return;
    }
    const look = BUILDING_LOOK[id] ?? { wall: 0xd9c9a3, roof: 0xa8552f };
    this.add.rectangle(x, G - h, w, h, look.wall).setOrigin(0, 0).setStrokeStyle(1, COLORS.outline).setDepth(2);
    this.add.rectangle(x - 3, G - h - 8, w + 6, 10, look.roof).setOrigin(0, 0).setDepth(2);
    this.add.rectangle(x + w / 2 - 6, G - 16, 12, 16, 0x2a1d14).setOrigin(0, 0).setDepth(2);
    if (def?.kind === 'processor') {
      const floors = def.floors!.length;
      const fh = (h - 18) / floors;
      const rows: Phaser.GameObjects.Rectangle[] = [];
      for (let f = 0; f < floors; f++) {
        const wy = G - 18 - (f + 1) * fh + fh / 2 - 4;
        rows.push(this.add.rectangle(x + 6, wy, w - 12, Math.max(4, fh - 8), 0x222222).setOrigin(0, 0).setDepth(2));
      }
      this.floorWindows.set(id, rows);
    }
  }

  // --- Cards: day clock (sky) and the hint + legend (soil) ----------------------------------------

  private buildCards() {
    const art = useArt(this);
    const W = SCREEN.width;
    // Day card, top left.
    if (art) nine(this, 6, 6, 132, 24, 'ui_panel_popup').setDepth(10);
    else this.add.rectangle(6, 6, 132, 24, COLORS.uiChip).setOrigin(0, 0).setDepth(10);
    if (this.art) {
      this.dayWindow = this.add.rectangle(12, 11, 16, 14, 0x8cc8ee).setOrigin(0, 0).setStrokeStyle(1, 0x21101b).setDepth(11);
      this.dayIcon = this.add.image(20, 18, MAP_ATLAS.key, 'map_sun').setScale(2 / 3).setDepth(11);
    }
    this.dayLabel = createText(this, 32, 17, '', art ? PAPER_TEXT.title : '#ffffff').setOrigin(0, 0.5).setDepth(11);
    this.dayBar = new ProgressBar(this, 46, 4, 'chop');
    // Hint + legend, on the soil under the town.
    const cy = G + 70;
    if (art) nine(this, 10, cy - 22, W - 20, 64, 'ui_panel_popup').setDepth(10);
    else this.add.rectangle(10, cy - 22, W - 20, 64, COLORS.uiChip).setOrigin(0, 0).setDepth(10);
    createText(this, W / 2, cy - 10, 'Tap a building to enter', art ? PAPER_TEXT.body : '#ffffff').setOrigin(0.5, 0.5).setDepth(11);
    this.legend(W / 2, cy + 2, art);
    this.eta = createText(this, W / 2, cy + 28, '', PAPER_TEXT.title, 8).setOrigin(0.5, 0.5).setDepth(11);
  }

  private legend(cx: number, y: number, art: boolean) {
    const items: [keyof MapIcons, string][] = [
      ['idle', 'idle'],
      ['full', 'full'],
      ['upgrade', 'upgrade'],
    ];
    let x = cx - 100;
    for (const [kind, label] of items) {
      if (art) kitIcon(this, x, y + 6, STATUS_ICONS[kind]).setDepth(11);
      else this.icon(kind, x, y + 6).setDepth(11);
      createText(this, x + 10, y, label, art ? PAPER_TEXT.title : '#ffffff').setOrigin(0, 0).setDepth(11);
      x += 72;
    }
  }

  /** Placeholder status icon centered on (x, y). */
  private icon(kind: keyof MapIcons, x: number, y: number): Phaser.GameObjects.Container {
    const c = this.add.container(x, y).setDepth(9);
    if (kind === 'idle') c.add([this.add.circle(0, 0, 6, ICON_COLORS.idle).setStrokeStyle(1, 0x000000), createText(this, 0, 0, '!', '#222').setOrigin(0.5, 0.5)]);
    if (kind === 'full') c.add([this.add.rectangle(0, 0, 12, 12, ICON_COLORS.full).setStrokeStyle(1, 0x000000), this.add.rectangle(0, 1, 6, 5, 0xffffff)]);
    if (kind === 'upgrade') c.add([this.add.circle(0, 0, 6, ICON_COLORS.upgrade).setStrokeStyle(1, 0x000000), this.add.triangle(0, 0, -3, 2, 3, 2, 0, -3, 0xffffff).setOrigin(0, 0)]);
    return c;
  }

  /** Status markers above a building; `bottom` = where the bubble's tail points. */
  private makeIcons(cx: number, bottom: number): MapIcons {
    const make = (kind: keyof MapIcons) => {
      if (!useArt(this)) return this.icon(kind, cx, bottom - 10);
      // Speech bubble (34x34 art px, tail tip at the bottom center) holding the 24px icon at (5, 3):
      // the icon's center is 34 - 15 = 19 art px above the tip.
      const bubble = kitImage(this, 0, 0, 'ui_bubble').setOrigin(0.5, 1);
      const img = kitIcon(this, 0, -19 / UI_DENSITY, STATUS_ICONS[kind]);
      return this.add.container(cx, bottom, [bubble, img]).setDepth(9);
    };
    return { idle: make('idle'), full: make('full'), upgrade: make('upgrade') };
  }

  // --- Per frame --------------------------------------------------------------------------------

  protected refresh() {
    const { state } = this.ctx;
    const now = this.time.now;
    const dt = Math.min(0.1, this.game.loop.delta / 1000);
    this.light = daylight(state.day);
    const { night, warm } = this.light;

    // Sky, stars, sun, moon, clouds.
    this.bands.forEach((b, i) => b.setFillStyle(skyBand(i, SKY_BANDS, this.light)));
    const starA = Math.max(0, (night - 0.45) / 0.4);
    for (const s of this.stars) s.r.setAlpha(Math.min(1, starA) * (0.55 + 0.45 * Math.sin(now / 700 + s.phase)));
    const p = dayProgress(state);
    const arc = (u: number, lift: number) => ({ x: 24 + u * (SCREEN.width - 48), y: HORIZON + 10 - Math.sin(Math.PI * u) * lift });
    if (this.sun) {
      // Steady angular speed along an arc: climbs steeply out of the hills at sunrise, glides across
      // at noon, sinks back behind them at sunset (it starts and ends just behind the mountain line).
      const up = state.day.phase === 'day';
      const ang = Math.PI * p;
      const x = SCREEN.width / 2 - Math.cos(ang) * 150;
      const y = G - 46 - Math.sin(ang) * (G - 140);
      const low = Math.max(0, 1 - Math.sin(ang) / 0.45); // 1 at the horizon, 0 once well up
      this.sun.setVisible(up).setPosition(this.snap(x), this.snap(y)).setTint(mix(0xffffff, 0xff8a3a, low * 0.85));
      this.halo.forEach((h, k) => {
        h.setVisible(up).setPosition(x, y);
        h.setFillStyle(mix(0xfff0b0, 0xff8a2a, low));
        h.setScale(1 + low * (k === 0 ? 1.2 : 0.6));
        h.setAlpha((k === 0 ? 0.07 : 0.15) + low * (k === 0 ? 0.09 : 0.12));
      });
    }
    if (this.moon) {
      const a = arc(0.2 + 0.6 * p, HORIZON - 90);
      this.moon.setVisible(state.day.phase !== 'day').setPosition(this.snap(a.x), this.snap(a.y));
    }
    const tint = skyTint(this.light);
    for (const c of this.clouds) {
      c.img.x += c.speed * dt;
      if (c.img.x - c.img.displayWidth / 2 > SCREEN.width) c.img.x = -c.img.displayWidth / 2;
      c.img.setTint(tint);
    }
    this.dark.setAlpha(night * 0.55);
    this.warmth.setFillStyle(landGlow(this.light)).setAlpha(warm * 0.2 * (1 - night * 0.6));
    const lit = Math.max(0, (night - 0.25) / 0.5);
    for (const g of this.lampGlows) g.setAlpha(Math.min(1, lit) * 0.22);
    this.mountains?.setTint(mix(mix(0xd8e6f0, 0x56628c, night), this.light.dusk ? 0xf09a70 : 0xf0b8b0, warm * 0.6));
    this.dayWindow?.setFillStyle(skyBand(SKY_BANDS - 3, SKY_BANDS, this.light));

    // Windows: lit at night (workshop: built floors only), boards on unbuilt floors.
    const built = builtFloors(state, 'workshop');
    for (const pane of this.panes) {
      const on = pane.floor === undefined || pane.floor < Math.max(1, built);
      pane.glass.setAlpha(on ? Math.min(1, lit) * 0.95 : 0);
      pane.glow.setAlpha(on ? Math.min(1, lit) * 0.25 : 0);
    }
    for (const b of this.boards) b.img.setVisible(b.floor >= Math.max(1, built));
    for (const [id, rows] of this.floorWindows) {
      const n = builtFloors(state, id);
      rows.forEach((r, f) => r.setFillStyle(f < n ? 0xf2d27a : 0x222222));
    }

    // Sawmill sign spins while a saw cuts; chimneys smoke; Zzz over the house while workers sleep.
    if (this.saw && STATION_ART.saw?.spin) {
      const cutting = stationsIn(state, 'sawmill').some((st) => st.job !== null);
      if (cutting && !this.saw.anims.isPlaying) this.saw.play(STATION_ART.saw.spin.anim);
      else if (!cutting && this.saw.anims.isPlaying) this.saw.stop();
    }
    if (this.art && now >= this.nextPuff) {
      this.nextPuff = now + 900;
      for (const [id, c] of Object.entries(CHIMNEYS)) this.puff(id, c);
    }
    const sleepers = state.workers.filter((w) => w.phase === Phase.SLEEPING).length;
    if (sleepers > 0 && now >= this.nextZ) {
      this.nextZ = now + 800;
      this.zzz();
    }

    // Status bubbles, warehouse ETA, day card.
    for (const [id, icons] of Object.entries(this.icons)) {
      const a = buildingAlerts(state, id);
      const shown = (['full', 'idle', 'upgrade'] as const).filter((k) => a[k]);
      (['idle', 'full', 'upgrade'] as const).forEach((k) => icons[k].setVisible(a[k]));
      const cx = MAP_BUILDINGS[id].x + MAP_BUILDINGS[id].w / 2;
      const step = useArt(this) ? 24 : 15;
      shown.forEach((k, i) => (icons[k].x = Math.round(cx + (i - (shown.length - 1) / 2) * step)));
    }
    const sampler = this.registry.get('sampler') as StockSampler | undefined;
    const t = sampler ? timeToFull(state, sampler.rates()) : null;
    this.eta.setText(!t ? '' : t.seconds <= 0 ? `Storage FULL: ${RESOURCE_BY_ID[t.resource].name}` : `Storage full in ${formatClock(t.seconds)}`);
    this.eta.setColor(t && t.seconds <= 0 ? '#b3261e' : PAPER_TEXT.body);
    const day = state.day;
    this.dayLabel.setText(day.phase === 'day' ? `Day ${day.count}` : `Night ${day.count}`);
    this.dayIcon?.setFrame(day.phase === 'day' ? 'map_sun' : 'map_moon');
    this.dayBar.update(106, 16, day.phase === 'day' ? 1 - p : 0, day.phase === 'day', 11);
  }

  /** Round to the render pixel grid (1/1.5 layout px) so moving sprites stay crisp. */
  private snap(v: number) {
    return Math.round(v * 1.5) / 1.5;
  }

  /** One smoke puff from a chimney: rises, drifts with the wind, fades. */
  private puff(id: string, c: { x: number; y: number }) {
    const frame = this.textures.getFrame(MAP_ATLAS.key, `map_${id}`);
    const { x } = MAP_BUILDINGS[id];
    const x0 = x + (c.x + 1) * S;
    const y0 = G - frame.height * S + c.y * S;
    const color = mix(0xd8d4cc, 0x6a6e86, this.light.night);
    const r = this.add.rectangle(this.snap(x0), this.snap(y0), 4 * S, 3 * S, color, 0.8).setDepth(6);
    this.tweens.add({
      targets: r,
      x: x0 + 10 + Math.random() * 6,
      y: y0 - 26 - Math.random() * 8,
      scaleX: 1.8,
      scaleY: 1.6,
      alpha: 0,
      duration: 2600,
      ease: 'Sine.easeOut',
      onUpdate: () => r.setPosition(this.snap(r.x), this.snap(r.y)),
      onComplete: () => r.destroy(),
    });
  }

  /** A "z" floating up from the house roof while workers sleep. */
  private zzz() {
    const { x, w, h } = MAP_BUILDINGS[HOME_ID];
    const z = createText(this, x + w / 2 + 6, G - h + 4, 'z', '#f3e2bd', 8).setDepth(9);
    this.tweens.add({ targets: z, x: z.x + 10, y: z.y - 22, alpha: 0, duration: 1800, ease: 'Sine.easeOut', onComplete: () => z.destroy() });
  }

  protected workerSpot(w: WorkerState): WorkerSpot | null {
    return w.at === null ? { x: w.x, y: ROAD_Y, snap: true } : null;
  }
}
