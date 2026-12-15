import { formatNum } from '../core/format';
import Phaser from 'phaser';
import { BUILDINGS } from '../config/buildings';
import { OwnerView } from '../render/views/OwnerView';
import { GIANT_MAP, HOME_ID, MAP_GROUND_Y, MAP_SCALE, STREET } from '../config/layout';
import { ArtPoint, BUILDING_GROWTH } from '../config/buildingStages';
import { layoutStreet, stageIndex, StreetSpot } from '../core/street';
import { playSfx } from '../platform/sound';
import { SCREEN } from '../config/screens';
import { RESOURCE_BY_ID } from '../config/resources';
import { buildingAlerts } from '../core/alerts';
import { wardrobeAlert } from '../core/gear';
import { makeAlertDot } from '../render/ui/alertDot';
import { canDeliver, cityProgress, urgentOrder, xpToNext } from '../core/city';
import { goalText } from '../core/goals';
import { stationsIn } from '../core/GameState';
import { formatClock, StockSampler, timeToFull } from '../core/storage';
import { dayProgress } from '../core/systems/daySystem';
import { weatherNow } from '../core/systems/weatherSystem';
import { GameState, Phase, WeatherKind, Walker, WorkerState } from '../core/types';
import { cloudTint, daylight, Daylight, landGlow, mix, skyBand, WEATHER_LOOK, weatherLook, weatherSky } from '../render/daylight';
import { createGroup } from '../render/shapes';
import { createText, UIText } from '../render/text';
import { onTap } from '../render/ui/input';
import { GIANT_ATLAS, useGiantArt } from '../render/ui/skin';
import { icon as kitIcon, kitImage, MAP_ATLAS, nine, PAPER_TEXT, PROPS_ATLAS, UI_DENSITY, useArt, useMapArt, useProps } from '../render/ui/skin';
import { BigOrderCard, MarketCard } from '../render/views/DailyCards';
import { BookButton } from '../render/views/BookButton';
import { ProgressBar } from '../render/views/ProgressBar';
import { WorkerSpot } from '../render/views/WorkerView';
import { BUILDING_LOOK, COLORS, ICON_COLORS, STATION_ART, STATUS_ICONS, TREE_VISUALS } from '../render/visuals';
import { ScreenScene } from './ScreenScene';
import { BushView } from '../render/views/BonusBush';
import { crispScale } from '../render/resolution';
import { currentGiant, giantPlayable } from '../core/giant';
import { anchor } from '../render/anchors';
import { ExpeditionStreet } from '../render/views/ExpeditionStreet';
import { EventBanner } from '../render/views/EventBanner';
import { placeDecor } from '../render/eventArt';
import { currentTown } from '../core/prestige';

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

/** Map icon for the day card while the weather shows. */
const WX_ICON: Partial<Record<WeatherKind, string>> = { cloudy: 'wx_cloud', rain: 'wx_rain', hail: 'wx_hail', snow: 'wx_snow' };
/** Registry key: the stage each street building is drawn at (survives screen changes, so a stage
 * reached inside a building screen is built in front of the player on the way back to the street). */
const SHOWN_KEY = 'streetStages';
/** Construction timing (ms): reflow slide, then scaffold up, sprite swap behind it, scaffold down. */
const BUILD = { slide: 450, swap: 1150, done: 1900 };

/** Something placed on the street that slides with its building. */
type Movable = { x: number; destroy(): void };

/** One street building as drawn: its stage, x, and every object that moves / goes with it. */
interface StreetBuilding {
  id: string;
  stage: number;
  x: number;
  w: number;
  h: number;
  objs: { o: Movable; dx: number }[];
  /** Window glass overlay, shown at night. */
  lit: Phaser.GameObjects.Image | null;
  /** Spinning saw blades (sawmill). */
  blades: Phaser.GameObjects.Sprite[];
  snowy: Phaser.GameObjects.Components.Alpha[];
  icons: MapIcons | null;
  /** The main sprite (bumped when a stage is finished). */
  body: Phaser.GameObjects.Image | null;
}

interface Drop {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Where it lands (in front of the town, at varied depths). */
  ground: number;
  bounced: boolean;
  kind: WeatherKind;
  phase: number;
}

/**
 * Main map: a side-view town strip with every building, a sky that follows the day clock
 * (sun arc, dusk, stars and moon), status bubbles above buildings. Tap a building to enter;
 * the house opens the House sheet. At night workers walk home and sleep (Zzz over the house).
 */
export class MapScene extends ScreenScene {
  /** Street buildings as drawn (their stage can lag the state while a construction plays). */
  private blds: Record<string, StreetBuilding> = {};
  /** Red dot over the House while the Wardrobe has better clothes for someone. */
  private houseDot: Phaser.GameObjects.Container | null = null;
  /** Street lamps, one per gap between buildings (they slide when the street reflows). */
  private lamps: { post: Movable; glow: Phaser.GameObjects.Arc }[] = [];
  /** Buildings whose construction animation is running. */
  private constructing = new Set<string>();
  /** Tween targets of the reflow slide, per building. */
  private slides: Record<string, { x: number }> = {};
  /** The golden Bonus Bush when it stands on Base. */
  private bonusBush!: BushView;
  private eta!: UIText;
  /** Order card on the soil: the most urgent City order, or the next goal. Tap -> City. */
  private orderTitle!: UIText;
  private orderLine!: UIText;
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
  /** Distant village skyline and its night windows. */
  private skyline: Phaser.GameObjects.Image | null = null;
  private skylineLit: Phaser.GameObjects.Image | null = null;
  private marketCard!: MarketCard;
  private bigCard!: BigOrderCard;
  private eventBanner!: EventBanner;
  private book!: BookButton;
  /** Little sky window behind the day card's sun / moon. */
  private dayWindow: Phaser.GameObjects.Rectangle | null = null;

  // Day card
  private dayIcon: Phaser.GameObjects.Image | null = null;
  private dayLabel!: UIText;
  private dayBar!: ProgressBar;

  // Weather
  private sheets: Phaser.GameObjects.TileSprite[] = [];
  private bigClouds: { img: Phaser.GameObjects.Image; speed: number }[] = [];
  private gloom!: Phaser.GameObjects.Rectangle;
  private flash!: Phaser.GameObjects.Rectangle;
  /** Rain, hail, snow, splashes and lightning bolts, redrawn every frame. */
  private fx!: Phaser.GameObjects.Graphics;
  private drops: Drop[] = [];
  private splashes: { x: number; y: number; t: number }[] = [];
  private bolt: { pts: number[]; t: number } | null = null;
  private nextBolt = 0;
  /** Snow caps on buildings / trees and the snow strips on the grass. */
  private snowy: Phaser.GameObjects.Components.Alpha[] = [];
  private puddles: Phaser.GameObjects.Image[] = [];
  /** Smoothed 0..1 strength of the current weather. */
  private cover = 0;

  // Giant Tree at the right edge.
  private giantImg: Phaser.GameObjects.Image | null = null;
  private giantDmg: Phaser.GameObjects.Image | null = null;
  private giantBar: Phaser.GameObjects.Rectangle | null = null;

  private nextPuff = 0;
  private nextZ = 0;
  private light: Daylight = { night: 0, warm: 0, dusk: false };
  /** The owner strolling the street (home at night). */
  private owner: OwnerView | null = null;
  /** Expedition crews leaving and coming home, and the backpack waiting to be opened. */
  private expeditions!: ExpeditionStreet;

  constructor() {
    super('map');
    this.workerScale = crispScale(1);
  }

  create() {
    this.blds = {};
    this.lamps = [];
    this.constructing = new Set();
    this.slides = {};
    this.bands = [];
    this.stars = [];
    this.clouds = [];
    this.lampGlows = [];
    this.halo = [];
    this.sheets = [];
    this.bigClouds = [];
    this.drops = [];
    this.splashes = [];
    this.snowy = [];
    this.puddles = [];
    this.bolt = null;
    this.giantImg = this.giantDmg = null;
    this.giantBar = null;
    this.sun = this.moon = this.dayIcon = this.mountains = this.dayWindow = this.skyline = this.skylineLit = null;
    super.create();
  }

  protected build() {
    this.art = useMapArt(this);
    this.buildSky();
    this.buildGround();
    this.buildStreet();
    this.buildGiant();
    // Night: one dark wash over land and buildings (sky has its own colors), lit windows above it.
    this.dark = this.add.rectangle(0, HORIZON - 40, SCREEN.width, SCREEN.view.h - HORIZON + 40, 0x10163a).setOrigin(0, 0).setDepth(7).setAlpha(0);
    this.warmth = this.add.rectangle(0, HORIZON - 40, SCREEN.width, SCREEN.view.h - HORIZON + 40, 0xff8a3a).setOrigin(0, 0).setDepth(7).setAlpha(0);
    this.gloom = this.add.rectangle(0, HORIZON - 40, SCREEN.width, SCREEN.view.h - HORIZON + 40, 0x30384a).setOrigin(0, 0).setDepth(6.9).setAlpha(0);
    this.fx = this.add.graphics().setDepth(6.5);
    this.flash = this.add.rectangle(0, this.viewTop(), SCREEN.width, SCREEN.view.h, 0xf4f0ff).setOrigin(0, 0).setDepth(9.5).setAlpha(0);
    this.buildCards();
    this.bonusBush = new BushView(this, this.ctx, 'map', 212, MAP_GROUND_Y + 6, 1.5);
    this.expeditions = new ExpeditionStreet(this, ROAD_Y, this.workerScale, () => this.goTo('region'));
    const home = this.blds[HOME_ID];
    this.owner = new OwnerView(this, 120 + Math.random() * 120, ROAD_Y + 1, this.workerScale, 5.1).stroll(home.x + home.w + 6, SCREEN.width - 34);
  }

  /** Owner: strolls by day, walks into the house at night and comes back out at dawn. */
  private updateOwner(dt: number) {
    const o = this.owner;
    if (!o) return;
    const home = this.blds[HOME_ID];
    const door = home.x + home.w / 2;
    const day = this.ctx.state.day.phase === 'day';
    // Off pushing the Forest cart (no hauler yet): that trip draws the owner (ScreenScene), not the stroll.
    const cart = this.ctx.state.cart;
    if (cart.pusher === 0) {
      o.setVisible(false);
      return;
    }
    if (!day && o.visible) {
      o.stroll(door, door);
      o.walkTo(door);
      if (o.sprite && Math.abs(o.sprite.x - door) < 2) o.setVisible(false);
    } else if (day && !o.visible) {
      o.setVisible(true).stroll(home.x + home.w + 6, SCREEN.width - 34);
    }
    o.update(dt);
  }

  // --- Sky ------------------------------------------------------------------------------------

  private buildSky() {
    const W = SCREEN.width;
    // On a tall phone the sky starts above y 0 (viewTop); bands, stars and clouds spread over all of it.
    const top = this.viewTop();
    const skyY = (y: number) => Math.round(top + (y * (HORIZON - top)) / HORIZON);
    const bandH = Math.ceil((HORIZON - top) / SKY_BANDS);
    for (let i = 0; i < SKY_BANDS; i++) this.bands.push(this.add.rectangle(0, top + i * bandH, W, bandH + 1, 0).setOrigin(0, 0).setDepth(-10));
    // Stars: 1 render px each, fixed pseudo-random spots in the upper sky.
    const px = 1 / 1.5;
    for (let i = 0; i < 46; i++) {
      const x = Math.round(((i * 137.5) % W) * 1.5) / 1.5;
      const y = Math.round((top + ((i * 71.3) % ((HORIZON - top) * 0.7))) * 1.5) / 1.5 + 4;
      const size = i % 7 === 0 ? px * 2 : px;
      this.stars.push({ r: this.add.rectangle(x, y, size, size, i % 5 === 0 ? 0xf3e2bd : 0xffffff).setOrigin(0, 0).setDepth(-9), phase: i * 1.7 });
    }
    if (!this.art) return;
    this.halo = [44, 28].map((r) => this.add.circle(0, 0, r, 0xffd27a).setDepth(-8.5).setAlpha(0));
    this.sun = this.add.image(0, 0, MAP_ATLAS.key, 'map_sun_big').setScale(S).setDepth(-8);
    this.moon = this.add.image(0, 0, MAP_ATLAS.key, 'map_moon').setScale(S).setDepth(-8);
    if (useProps(this)) {
      const spots: [number, number, string][] = [[40, 70, 'prop_cloud_a'], [170, 40, 'prop_cloud_b'], [260, 96, 'prop_cloud_a'], [110, 150, 'prop_cloud_b'], [320, 176, 'prop_cloud_b']];
      spots.forEach(([x, y, f], i) => this.clouds.push({ img: this.add.image(x, skyY(y), PROPS_ATLAS.key, f).setScale(S).setDepth(-7), speed: 2 + (i % 3) * 1.3 }));
    }
    // Weather clouds: an overcast sheet (two layers) across the top and heavy cumulus below it.
    this.sheets = [0, 22].map((y, k) => this.add.tileSprite(0, top + y - 8, Math.ceil(SCREEN.width / S) + 1, 26, MAP_ATLAS.key, 'map_overcast').setOrigin(0, 0).setScale(S).setDepth(-7.5 + k * 0.1).setAlpha(0));
    this.sheets[1].setFlipY(false).tilePositionX = 23;
    const big: [number, number][] = [[30, 64], [200, 92], [110, 128], [300, 150]];
    big.forEach(([x, y], i) => this.bigClouds.push({ img: this.add.image(x, skyY(y), MAP_ATLAS.key, 'map_cloud_big').setScale(S).setDepth(-6.9).setAlpha(0), speed: 3 + (i % 2) * 2.5 }));
    this.mountains = this.add.tileSprite(-30, G - 14, Math.ceil((W + 30) / S), 44, MAP_ATLAS.key, 'map_mountains').setOrigin(0, 1).setScale(S).setDepth(-6.5);
    // The village in the distance, left of town (shows above the house and between buildings).
    this.skyline = this.add.image(4, G - 30, MAP_ATLAS.key, 'map_skyline').setOrigin(0, 1).setScale(S).setDepth(-6.3);
    this.skylineLit = this.add.image(4, G - 30, MAP_ATLAS.key, 'map_skyline_lit').setOrigin(0, 1).setScale(S).setDepth(-6.25).setAlpha(0);
    this.add.tileSprite(0, G - 6, Math.ceil(W / S), 22, MAP_ATLAS.key, 'map_hills_far').setOrigin(0, 1).setScale(S).setDepth(-6).setTint(0xb8cfe0);
    this.add.tileSprite(-20, G, Math.ceil((W + 20) / S), 26, MAP_ATLAS.key, 'map_hills_near').setOrigin(0, 1).setScale(S).setDepth(-5).setTint(currentTown(this.ctx.state).tint ?? 0xffffff);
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
    // Every town has its own grass and hills.
    const tint = currentTown(this.ctx.state).tint ?? 0xffffff;
    tile(G - 4, 'map_grass', 10).setTint(tint);
    tile(G + 4, 'map_path', 8);
    tile(G + 14, 'map_grass', 10).setTint(tint);
    tile(G + 28, 'map_fence', 9, 1);
    // Decor between buildings and along the verge.
    const decor: [number, number, string][] = [
      [52, G + 1, 'map_bush'], [136, G + 1, 'map_flowers'], [200, G + 1, 'map_rock'], [286, G + 1, 'map_flowers'],
      [20, G + 26, 'map_flowers'], [96, G + 27, 'map_rock'], [176, G + 26, 'map_bush'], [250, G + 26, 'map_flowers'], [330, G + 27, 'map_rock'],
    ];
    for (const [x, y, f] of decor) this.add.image(x, y, MAP_ATLAS.key, f).setOrigin(0.5, 1).setScale(S).setDepth(1);
    placeDecor(this, this.ctx.state.meta.decor, G + 17, S, 4.5);
    // Snow strips over both grass verges and puddles on the road (faded in by the weather).
    for (const y of [G - 5, G + 13]) this.snowy.push(tile(y, 'map_snow_ground', 10, 0.5).setAlpha(0));
    for (const x of [30, 118, 186, 262, 334]) this.puddles.push(this.add.image(x, G + 8 + (x % 3), MAP_ATLAS.key, 'map_puddle').setScale(S).setDepth(0.5).setAlpha(0));
  }

  // --- Buildings: the street, grown in stages (config/buildingStages.ts) ----------------------------

  /** Stage each building is drawn at: kept across screen changes (registry); fresh = the state's. */
  private shownStages(): Record<string, number> {
    let shown = this.registry.get(SHOWN_KEY) as Record<string, number> | undefined;
    if (!shown) {
      shown = Object.fromEntries(STREET.order.map((id) => [id, stageIndex(this.ctx.state, id)]));
      this.registry.set(SHOWN_KEY, shown);
    }
    return shown;
  }

  /** Street positions for the drawn stages. */
  private shownLayout(): Record<string, StreetSpot> {
    const shown = this.shownStages();
    return layoutStreet(
      Object.fromEntries(
        STREET.order.map((id) => {
          const st = BUILDING_GROWTH[id].stages[shown[id]];
          return [id, { w: st.w * S, h: st.h * S }];
        }),
      ),
    );
  }

  private buildStreet() {
    const shown = this.shownStages();
    const lay = this.shownLayout();
    for (const id of STREET.order) this.blds[id] = this.makeBuilding(id, shown[id], lay[id].x);
    // A lamp in every gap between neighbours (in front of the road verge).
    for (let i = 0; i < STREET.order.length - 1; i++) {
      const post: Movable = this.art
        ? this.add.image(0, G + 4, MAP_ATLAS.key, 'map_lamp').setOrigin(0.5, 1).setScale(S).setDepth(3)
        : this.add.rectangle(0, G + 4, 2, 30, 0x403b45).setOrigin(0.5, 1).setDepth(3);
      const glow = this.add.circle(0, G + 4 - 31, 10, 0xffd27a).setDepth(8).setAlpha(0);
      this.lamps.push({ post, glow });
      this.lampGlows.push(glow);
    }
    this.placeLamps(lay);
  }

  /** Lamps at the middle of each gap. */
  private placeLamps(lay: Record<string, StreetSpot>) {
    const ids = STREET.order;
    this.lamps.forEach((l, i) => {
      const a = lay[ids[i]];
      const b = lay[ids[i + 1]];
      const x = this.snap((a.x + a.w + b.x) / 2);
      l.post.x = x;
      l.glow.x = x;
    });
  }

  /** Draw one street building at a stage, left edge at x. */
  private makeBuilding(id: string, stage: number, x: number): StreetBuilding {
    const st = BUILDING_GROWTH[id].stages[stage];
    const w = st.w * S;
    const h = st.h * S;
    const b: StreetBuilding = { id, stage, x, w, h, objs: [], lit: null, blades: [], snowy: [], icons: null, body: null };
    const put = <T extends Movable>(o: T, dx: number): T => {
      b.objs.push({ o, dx });
      o.x = x + dx;
      return o;
    };
    if (this.art && st.trees) {
      // Forest: one pine per plot. The first four alternate big (front) and small (a step behind);
      // plots 5-8 fill a back row between them, so the grove thickens without widening.
      for (let i = 0; i < st.trees; i++) {
        const back = i >= 4;
        const f = i % 2 === 0 && !back ? 'map_pine' : 'map_pine_s';
        const y = G - (back ? 6 : (i % 2) * 3);
        const d = back ? 1.8 : i % 2 ? 1.9 : 2;
        const ax = back ? 10.5 + (i - 4) * 5 : 8 + i * 5;
        put(this.add.image(0, y, MAP_ATLAS.key, f).setOrigin(0.5, 1).setScale(S).setDepth(d), ax * S);
        b.snowy.push(put(this.add.image(0, y, MAP_ATLAS.key, `${f}_snow`).setOrigin(0.5, 1).setScale(S).setDepth(d + 0.05).setAlpha(0), ax * S));
      }
    } else if (this.art && st.frame) {
      b.body = put(this.add.image(0, G, MAP_ATLAS.key, st.frame).setOrigin(0, 1).setScale(S).setDepth(2), 0);
      b.snowy.push(put(this.add.image(0, G, MAP_ATLAS.key, `${st.frame}_snow`).setOrigin(0, 1).setScale(S).setDepth(2.1).setAlpha(0), 0));
      b.lit = put(this.add.image(0, G, MAP_ATLAS.key, `${st.frame}_lit`).setOrigin(0, 1).setScale(S).setDepth(8).setAlpha(0), 0);
      const spin = STATION_ART.saw?.spin;
      if (spin && useProps(this)) {
        // Saw blades spin while any saw is cutting (the gable sign + one per annex saw).
        for (const p of st.blades ?? []) b.blades.push(put(this.add.sprite(0, this.snap(G - h + p.y * S), PROPS_ATLAS.key, spin.frames[0]).setScale(2 / 3).setDepth(3), p.x * S));
      }
    } else this.shapeBuilding(b, put);
    // Name board on the verge below the road.
    const name = id === HOME_ID ? 'House' : BUILDINGS[id].name;
    const label = createText(this, 0, G + 24, name, this.art ? PAPER_TEXT.title : '#f0e6d2').setOrigin(0.5, 0.5).setDepth(4);
    const signW = Math.ceil(label.width / S) + 8; // art px
    // Centered under the building, but kept on screen (a full street runs the forest past the edge).
    const labelDx = Math.min(w / 2, SCREEN.width - (signW * S) / 2 - 2 - x);
    put(label, labelDx);
    if (this.art && useProps(this)) put(this.add.nineslice(0, G + 24, PROPS_ATLAS.key, 'prop_sign', signW, 12, 4, 4, 4, 4).setScale(S).setDepth(3), labelDx);
    const target = id === HOME_ID ? 'house' : id;
    onTap(anchor(`map:${target}`, put(this.add.zone(0, G - h / 2 + 6, Math.max(w, 30) + 6, h + 24).setDepth(4), w / 2)), () => this.goTo(target));
    if (id !== HOME_ID) {
      b.icons = this.makeIcons(0, G - h - 6);
      for (const c of Object.values(b.icons)) put(c, w / 2);
    } else this.houseDot = put(makeAlertDot(this, 0, G - h - 4, 9), w / 2 + 12);
    return b;
  }

  /** Placeholder shapes (no map atlas): a box per stage size, a window row per workshop floor. */
  private shapeBuilding(b: StreetBuilding, put: <T extends Movable>(o: T, dx: number) => T) {
    const { id, w, h } = b;
    const st = BUILDING_GROWTH[id].stages[b.stage];
    if (st.trees) {
      for (let i = 0; i < st.trees; i++) put(createGroup(this, TREE_VISUALS.pine.grown, 0, G, i % 2 ? 2 : 2.4).setDepth(2), 8 + i * 7);
      return;
    }
    const look = BUILDING_LOOK[id] ?? { wall: 0xd9c9a3, roof: 0xa8552f };
    put(this.add.rectangle(0, G - h, w, h, look.wall).setOrigin(0, 0).setStrokeStyle(1, COLORS.outline).setDepth(2), 0);
    put(this.add.rectangle(0, G - h - 8, w + 6, 10, look.roof).setOrigin(0, 0).setDepth(2), -3);
    put(this.add.rectangle(0, G - 16, 12, 16, 0x2a1d14).setOrigin(0, 0).setDepth(2), w / 2 - 6);
  }

  /** Move a building's objects so its left edge is at x. */
  private moveBuilding(b: StreetBuilding, x: number) {
    b.x = x;
    for (const { o, dx } of b.objs) o.x = x + dx;
  }

  private destroyBuilding(b: StreetBuilding) {
    for (const { o } of b.objs) o.destroy();
    b.objs = [];
  }

  /** Slide every building (and lamp) to the street positions of the drawn stages. */
  private reflow(ms: number) {
    const lay = this.shownLayout();
    for (const id of STREET.order) {
      const b = this.blds[id];
      const to = lay[id].x;
      const t = (this.slides[id] ??= { x: b.x });
      this.tweens.killTweensOf(t);
      t.x = b.x;
      if (Math.abs(to - b.x) < 0.01) continue;
      this.tweens.add({ targets: t, x: to, duration: ms, ease: 'Sine.easeInOut', onUpdate: () => this.moveBuilding(this.blds[id], this.snap(t.x)), onComplete: () => this.moveBuilding(this.blds[id], to) });
    }
    const from = this.lamps.map((l) => l.post.x);
    const lampT = { k: 0 };
    const targetLay = lay;
    this.placeLamps(targetLay);
    const to = this.lamps.map((l) => l.post.x);
    this.lamps.forEach((l, i) => (l.post.x = l.glow.x = from[i]));
    this.tweens.add({
      targets: lampT,
      k: 1,
      duration: ms,
      ease: 'Sine.easeInOut',
      onUpdate: () => this.lamps.forEach((l, i) => (l.post.x = l.glow.x = this.snap(from[i] + (to[i] - from[i]) * lampT.k))),
    });
  }

  /** Builds whose stage changed since they were drawn (bought here, or inside a building screen). */
  private checkStages() {
    const shown = this.shownStages();
    for (const id of STREET.order) {
      if (this.constructing.has(id)) continue;
      const cur = stageIndex(this.ctx.state, id);
      if (cur !== shown[id]) this.construct(id, cur);
    }
  }

  /**
   * A new stage: the street makes room (slide), scaffolding goes up over the new footprint with
   * hammering and dust, the building swaps behind it, then the scaffold comes down in a dust burst.
   */
  private construct(id: string, stage: number) {
    const shown = this.shownStages();
    const old = this.blds[id];
    shown[id] = stage;
    this.constructing.add(id);
    this.reflow(BUILD.slide);
    const spot = this.shownLayout()[id];
    const w = Math.max(old.w, spot.w);
    const h = Math.max(old.h, spot.h);
    const at = (ms: number, fn: () => void) => this.time.delayedCall(ms, () => this.scene.isActive() && fn());
    let scaffold: Phaser.GameObjects.Graphics | null = null;
    at(BUILD.slide, () => {
      scaffold = this.scaffold(spot.x, w, h);
      this.dust(spot.x, w, 6);
      for (let k = 0; k < 4; k++) at(k * 220, () => playSfx('chop'));
    });
    at(BUILD.swap, () => {
      this.destroyBuilding(this.blds[id]);
      const b = this.makeBuilding(id, stage, spot.x);
      this.blds[id] = b;
      this.slides[id] = { x: spot.x };
      if (b.body) this.tweens.add({ targets: b.body, scaleY: { from: S * 0.92, to: S }, duration: 260, ease: 'Back.easeOut' });
      this.dust(spot.x, w, 5);
    });
    at(BUILD.done, () => {
      if (scaffold) this.tweens.add({ targets: scaffold, alpha: 0, y: 6, duration: 300, onComplete: () => scaffold?.destroy() });
      this.dust(spot.x, w, 10);
      playSfx('grow');
      this.constructing.delete(id);
    });
  }

  /** Wooden scaffolding over a footprint: poles, planks, cross braces (drawn on the render px grid). */
  private scaffold(x: number, w: number, h: number): Phaser.GameObjects.Graphics {
    const g = this.add.graphics().setDepth(3.5);
    const px = 2 / 3;
    const x0 = this.snap(x - 3);
    const x1 = this.snap(x + w + 3);
    const top = this.snap(G - h - 4);
    const poles: number[] = [];
    const n = Math.max(2, Math.round((x1 - x0) / 22));
    for (let i = 0; i <= n; i++) poles.push(this.snap(x0 + ((x1 - x0) * i) / n));
    // Cross braces behind the planks.
    g.lineStyle(px * 2, 0x714736, 1);
    for (let i = 0; i < n; i++) for (let y = G; y - 18 >= top; y -= 18) g.lineBetween(poles[i], y, poles[i + 1], y - 18);
    for (const p of poles) {
      g.fillStyle(0x21101b, 1).fillRect(p - px * 2, top, px * 4, G - top);
      g.fillStyle(0xa8703c, 1).fillRect(p - px, top, px * 2, G - top);
    }
    for (let y = G - 18; y >= top; y -= 18) {
      g.fillStyle(0x21101b, 1).fillRect(x0 - px * 2, this.snap(y) - px, x1 - x0 + px * 4, px * 5);
      g.fillStyle(0xd49a5c, 1).fillRect(x0 - px, this.snap(y), x1 - x0 + px * 2, px * 3);
    }
    // A little warning flag on top.
    g.fillStyle(0xc4413a, 1).fillRect(poles[0], top - px * 8, px * 6, px * 4);
    return g;
  }

  /** Dust puffs rolling out from a building's base. */
  private dust(x: number, w: number, count: number) {
    const color = mix(0xd8c8a8, 0x6a6e86, this.light.night * 0.7);
    for (let i = 0; i < count; i++) {
      const sx = x + Math.random() * w;
      const r = this.add.rectangle(this.snap(sx), this.snap(G - 2 - Math.random() * 6), 4 * S, 3 * S, color, 0.85).setDepth(6);
      this.tweens.add({
        targets: r,
        x: sx + (sx < x + w / 2 ? -1 : 1) * (8 + Math.random() * 14),
        y: r.y - 6 - Math.random() * 14,
        scaleX: 2,
        scaleY: 1.7,
        alpha: 0,
        duration: 700 + Math.random() * 500,
        ease: 'Sine.easeOut',
        onUpdate: () => r.setPosition(this.snap(r.x), this.snap(r.y)),
        onComplete: () => r.destroy(),
      });
    }
  }

  // --- Cards: day clock (sky) and the hint + legend (soil) ----------------------------------------

  private buildCards() {
    const art = useArt(this);
    const W = SCREEN.width;
    // Day card, top left (of the visible view, above y 0 on a tall phone).
    const top = this.viewTop();
    if (art) nine(this, 6, top + 6, 132, 24, 'ui_panel_popup').setDepth(10);
    else this.add.rectangle(6, top + 6, 132, 24, COLORS.uiChip).setOrigin(0, 0).setDepth(10);
    if (this.art) {
      this.dayWindow = this.add.rectangle(12, top + 11, 16, 14, 0x8cc8ee).setOrigin(0, 0).setStrokeStyle(1, 0x21101b).setDepth(11);
      this.dayIcon = this.add.image(20, top + 18, MAP_ATLAS.key, 'map_sun').setScale(2 / 3).setDepth(11);
    }
    this.dayLabel = createText(this, 32, top + 17, '', art ? PAPER_TEXT.title : '#ffffff').setOrigin(0, 0.5).setDepth(11);
    this.dayBar = new ProgressBar(this, 46, 4, 'chop');
    // What's new today: market prices beside the day card, the Big Order under both.
    this.marketCard = new MarketCard(this, 142, top + 6, W - 148, () => this.goTo('warehouse'));
    this.bigCard = new BigOrderCard(this, 6, top + 33, W - 12, () => this.goTo('city'));
    // The timed event, between the Collection Book and the Tasks bubble.
    this.eventBanner = new EventBanner(this, 46, top + 74, W - 112, () => this.goTo('event'));
    // The Collection Book, in the sky on the left (the Tasks bubble starts on the right).
    this.book = new BookButton(this, 24, top + 92, 11, () => this.goTo('collection'));
    // Order card on the soil under the town (tap -> City); the warehouse ETA under it.
    const cy = G + 70;
    const card = art ? nine(this, 10, cy - 22, W - 20, 64, 'ui_panel_popup') : this.add.rectangle(10, cy - 22, W - 20, 64, COLORS.uiChip).setOrigin(0, 0);
    card.setDepth(10);
    if (art) kitIcon(this, 28, cy - 2, 'icon_nav_city').setDepth(11);
    this.orderTitle = createText(this, 44, cy - 10, '', art ? PAPER_TEXT.title : '#ffffff').setOrigin(0, 0.5).setDepth(11);
    this.orderLine = createText(this, 44, cy + 6, '', art ? PAPER_TEXT.body : '#ffffff', 8).setOrigin(0, 0.5).setDepth(11);
    createText(this, W - 20, cy - 2, '›', art ? PAPER_TEXT.title : '#ffffff', 16).setOrigin(1, 0.5).setDepth(11);
    onTap(this.add.zone(W / 2, cy + 10, W - 20, 64).setDepth(12), () => this.goTo('city'));
    this.eta = createText(this, W / 2, cy + 28, '', PAPER_TEXT.title, 8).setOrigin(0.5, 0.5).setDepth(11);
  }

  /** Order card text: the most urgent order, else the next goal. */
  private refreshOrderCard(state: GameState) {
    const o = urgentOrder(state);
    if (o) {
      const items = o.items.map((i) => `${Math.min(state.stock[i.res] ?? 0, i.qty)}/${i.qty} ${RESOURCE_BY_ID[i.res]?.name ?? i.res}`).join(' · ');
      const ready = canDeliver(state, o);
      this.orderTitle.setText(ready ? `${o.customer}: ready to deliver!` : `${o.customer} order · ${formatNum(o.reward)}c`);
      this.orderLine.setText(o.deadline ? `${items} · ${formatClock(Math.max(0, o.left))}` : items);
      return;
    }
    // The early goals first (chop, sell, hire, planks, chair), then village levels.
    const early = goalText(state);
    this.orderTitle.setText('Next goal');
    this.orderLine.setText(
      early ?? `Reach village level ${state.city.level + 1}  (${state.city.xp}/${xpToNext(state.city.level)} rep) · ${Math.round(cityProgress(state) * 100)}%`,
    );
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
    this.bonusBush.update();
    this.expeditions.update(state);
    this.marketCard.update(state);
    this.bigCard.update(state);
    this.eventBanner.update(state);
    this.book.update(state);
    const now = this.time.now;
    const dt = Math.min(0.1, this.game.loop.delta / 1000);
    this.light = daylight(state.day);
    const { night, warm } = this.light;
    this.updateOwner(dt);

    // Sky, stars, sun, moon, clouds.
    const wx = state.weather;
    // One global weather (core/systems/weatherSystem.ts), drawn with the shared look (render/daylight.ts).
    const look = weatherLook(weatherNow(state));
    const cover = 1;
    this.cover = look.sky;
    const wxSky = (f: number) => weatherSky(look, f, night);
    this.bands.forEach((b, i) => {
      const f = i / (SKY_BANDS - 1);
      b.setFillStyle(mix(skyBand(i, SKY_BANDS, this.light), wxSky(f), cover * look.sky));
    });
    const starA = Math.max(0, (night - 0.45) / 0.4) * (1 - cover * look.sun);
    for (const s of this.stars) s.r.setAlpha(Math.min(1, starA) * (0.55 + 0.45 * Math.sin(now / 700 + s.phase)));
    const p = dayProgress(state);
    const arc = (u: number, lift: number) => ({ x: 24 + u * (SCREEN.width - 48), y: HORIZON + 10 - Math.sin(Math.PI * u) * lift });
    if (this.sun) {
      // Steady angular speed along an arc: climbs steeply out of the hills at sunrise, glides across
      // at noon, sinks back behind them at sunset (it starts and ends just behind the mountain line).
      const up = state.day.phase === 'day';
      const ang = Math.PI * p;
      const x = SCREEN.width / 2 - Math.cos(ang) * 150;
      const y = G - 46 - Math.sin(ang) * (G - 140 - this.viewTop() * 0.5);
      const low = Math.max(0, 1 - Math.sin(ang) / 0.45); // 1 at the horizon, 0 once well up
      const veil = 1 - cover * look.sun;
      this.sun.setVisible(up && veil > 0.02).setPosition(this.snap(x), this.snap(y)).setTint(mix(0xffffff, 0xff8a3a, low * 0.85)).setAlpha(veil);
      this.halo.forEach((h, k) => {
        h.setVisible(up).setPosition(x, y);
        h.setFillStyle(mix(0xfff0b0, 0xff8a2a, low));
        h.setScale(1 + low * (k === 0 ? 1.2 : 0.6));
        h.setAlpha(((k === 0 ? 0.07 : 0.15) + low * (k === 0 ? 0.09 : 0.12)) * veil);
      });
    }
    if (this.moon) {
      const a = arc(0.2 + 0.6 * p, HORIZON - 90);
      this.moon.setVisible(state.day.phase !== 'day').setPosition(this.snap(a.x), this.snap(a.y)).setAlpha(1 - cover * look.sun * 0.9);
    }
    const tint = cloudTint(this.light, look);
    const overcast = Math.min(1, look.sky * 2);
    for (const c of this.clouds) {
      c.img.x += c.speed * (1 + overcast) * dt;
      if (c.img.x - c.img.displayWidth / 2 > SCREEN.width) c.img.x = -c.img.displayWidth / 2;
      c.img.setTint(tint);
    }
    for (const c of this.bigClouds) {
      c.img.x += c.speed * (1 + overcast) * dt;
      if (c.img.x - c.img.displayWidth / 2 > SCREEN.width) c.img.x = -c.img.displayWidth / 2;
      c.img.setTint(tint).setAlpha(overcast);
    }
    this.sheets.forEach((sh, k) => {
      sh.tilePositionX += (k ? 2.4 : 1.4) * dt;
      sh.setTint(k ? tint : mix(tint, 0x000000, 0.12)).setAlpha(cover * look.sheet * (k ? 0.85 : 1));
    });
    this.gloom.setAlpha(cover * look.gloom * (1 - night * 0.5));
    this.dark.setAlpha(night * 0.55);
    this.warmth.setFillStyle(landGlow(this.light)).setAlpha(warm * 0.2 * (1 - night * 0.6) * (1 - cover * look.sky));
    const snow = Math.min(1, wx.snow * 1.15);
    for (const o of this.snowy) o.setAlpha(snow);
    for (const b of Object.values(this.blds)) for (const o of b.snowy) o.setAlpha(snow);
    for (const pd of this.puddles) pd.setAlpha(wx.wet * 0.9);
    this.weatherFx(look.falls ?? 'rain', look.falls ? look.drops / WEATHER_LOOK[look.falls].drops : 0, look.drops, dt, now);
    const lit = Math.max(0, (night - 0.25) / 0.5);
    for (const g of this.lampGlows) g.setAlpha(Math.min(1, lit) * 0.22);
    const farTint = mix(mix(mix(0xd8e6f0, 0x56628c, night), this.light.dusk ? 0xf09a70 : 0xf0b8b0, warm * 0.6), mix(look.low, 0x1a2040, night), cover * look.sky * 0.6);
    this.mountains?.setTint(farTint);
    // Hazy: blended toward the sky just above the horizon, so it reads as far away.
    this.skyline?.setTint(mix(farTint, skyBand(SKY_BANDS - 1, SKY_BANDS, this.light), 0.4));
    this.skylineLit?.setAlpha(Math.min(1, lit) * 0.9);
    this.dayWindow?.setFillStyle(skyBand(SKY_BANDS - 3, SKY_BANDS, this.light));

    // New stages get built in front of the player; windows glow at night; saw blades spin while a saw cuts.
    this.checkStages();
    const cutting = stationsIn(state, 'sawmill').some((st) => st.job !== null);
    const spin = STATION_ART.saw?.spin;
    for (const b of Object.values(this.blds)) {
      b.lit?.setAlpha(Math.min(1, lit) * 0.95);
      if (!spin) continue;
      for (const s of b.blades) {
        if (cutting && !s.anims.isPlaying) s.play(spin.anim);
        else if (!cutting && s.anims.isPlaying) s.stop();
      }
    }
    if (this.art && now >= this.nextPuff) {
      this.nextPuff = now + 900;
      for (const b of Object.values(this.blds)) {
        const c = BUILDING_GROWTH[b.id].stages[b.stage].chimney;
        if (c && !this.constructing.has(b.id)) this.puff(b, c);
      }
    }
    const sleepers = state.workers.filter((w) => w.phase === Phase.SLEEPING).length;
    if (sleepers > 0 && now >= this.nextZ) {
      this.nextZ = now + 800;
      this.zzz();
    }

    this.refreshGiant(night);

    // Status bubbles, warehouse ETA, day card. The House: red dot when the Wardrobe has better clothes.
    this.houseDot?.setVisible(wardrobeAlert(state));
    for (const { id, icons } of Object.values(this.blds)) {
      if (!icons) continue;
      const a = buildingAlerts(state, id);
      // One bubble per building, by priority: full > idle > upgrade.
      const top = (['full', 'idle', 'upgrade'] as const).find((k) => a[k]);
      (['idle', 'full', 'upgrade'] as const).forEach((k) => icons[k].setVisible(k === top));
    }
    this.refreshOrderCard(state);
    const sampler = this.registry.get('sampler') as StockSampler | undefined;
    const t = sampler ? timeToFull(state, sampler.rates()) : null;
    this.eta.setText(!t ? '' : t.seconds <= 0 ? `Warehouse FULL: ${t.label}` : `Warehouse full in ${formatClock(t.seconds)}`);
    this.eta.setColor(t && t.seconds <= 0 ? '#b3261e' : PAPER_TEXT.body);
    const day = state.day;
    this.dayLabel.setText(day.phase === 'day' ? `Day ${day.count}` : `Night ${day.count}`);
    const wxIcon = this.cover > 0.35 ? WX_ICON[look.shown] : undefined;
    this.dayIcon?.setFrame(wxIcon ?? (day.phase === 'day' ? 'map_sun' : 'map_moon'));
    this.dayBar.update(106, this.viewTop() + 16, day.phase === 'day' ? 1 - p : 0, day.phase === 'day', 11);
  }

  /**
   * Precipitation: a pool of drops spawned above the town that fall to varied depths in front of it.
   * Rain slants and splashes, hail falls fast and bounces once, snow drifts and sways.
   * Hail (and the heaviest rain) brings lightning.
   */
  private weatherFx(kind: WeatherKind, strength: number, max: number, dt: number, now: number) {
    const W = SCREEN.width;
    const want = Math.round(max * strength);
    let alive = 0;
    for (const d of this.drops) if (d.y < d.ground || (d.kind === 'hail' && !d.bounced)) alive++;
    // Spawn toward the wanted count; the first ones start spread over the whole height.
    const spawn = (d: Drop | null, spread: boolean) => {
      const n: Drop = d ?? ({} as Drop);
      n.kind = kind;
      n.x = -40 + Math.random() * (W + 50);
      // Respawns start at staggered heights above the screen so drops never fall in waves.
      n.y = spread ? this.viewTop() - 20 + Math.random() * (G - this.viewTop()) : this.viewTop() - 10 - Math.random() * (kind === 'snow' ? 40 : G * 0.6);
      n.vx = kind === 'rain' ? 70 : kind === 'hail' ? 35 : 10;
      n.vy = kind === 'rain' ? 360 + Math.random() * 80 : kind === 'hail' ? 300 + Math.random() * 60 : 22 + Math.random() * 14;
      n.ground = G - 6 + Math.random() * 44;
      n.bounced = false;
      n.phase = Math.random() * 6.28;
      if (!d) this.drops.push(n);
    };
    const g = this.fx;
    g.clear();
    const px = 1 / 1.5;
    for (const d of this.drops) {
      const done = d.y >= d.ground && !(d.kind === 'hail' && !d.bounced) && d.vy >= 0;
      if (done) {
        if (alive < want) {
          spawn(d, false);
          alive++;
        } else continue;
      }
      d.x += (d.vx + (d.kind === 'snow' ? Math.sin(now / 600 + d.phase) * 14 : 0)) * dt;
      if (d.kind === 'hail' && d.bounced) d.vy += 500 * dt;
      d.y += d.vy * dt;
      if (d.y >= d.ground) {
        if (d.kind === 'hail' && !d.bounced) {
          d.bounced = true;
          d.y = d.ground;
          d.vy = -60 - Math.random() * 40;
          d.ground += 2;
        } else if (d.kind === 'rain' && Math.random() < 0.5) this.splashes.push({ x: d.x, y: d.ground, t: 0 });
      }
      if (d.y < -4) continue;
      const x = Math.round(d.x * 1.5) / 1.5;
      const y = Math.round(d.y * 1.5) / 1.5;
      if (d.kind === 'rain') {
        g.lineStyle(px, 0xc4d4ea, 0.65);
        g.lineBetween(x, y, x - d.vx * 0.03, y - d.vy * 0.03);
      } else if (d.kind === 'hail') {
        if (!d.bounced) {
          g.lineStyle(px, 0xc8d2e0, 0.45);
          g.lineBetween(x + px, y, x + px - d.vx * 0.025, y - d.vy * 0.025);
        }
        g.fillStyle(0x6c7688, 1).fillRect(x - px, y - px, px * 4, px * 4);
        g.fillStyle(0xf4f8fc, 1).fillRect(x - px, y - px, px * 3, px * 3);
      } else {
        g.fillStyle(0xffffff, 0.9).fillRect(x, y, d.phase > 4 ? px * 3 : px * 2, d.phase > 4 ? px * 3 : px * 2);
      }
    }
    if (alive < want) for (let i = 0; i < Math.min(12, want - alive); i++) spawn(null, true);
    // Splashes: two droplets hopping out sideways.
    g.fillStyle(0xd4e2f2, 0.8);
    this.splashes = this.splashes.filter((s) => (s.t += dt) < 0.18);
    for (const s of this.splashes) {
      const k = s.t / 0.18;
      const h = Math.sin(k * Math.PI) * 3;
      g.fillRect(Math.round((s.x - 1 - k * 3) * 1.5) / 1.5, Math.round((s.y - h) * 1.5) / 1.5, px, px);
      g.fillRect(Math.round((s.x + 1 + k * 3) * 1.5) / 1.5, Math.round((s.y - h) * 1.5) / 1.5, px, px);
    }
    // Lightning: a jagged bolt from the clouds to the hills plus a double flash of the whole scene.
    // Only hail storms bring lightning (rain is a light drizzle).
    const stormy = kind === 'hail' && strength > 0.5;
    if (stormy && now >= this.nextBolt) {
      this.nextBolt = now + 5000 + Math.random() * 9000;
      let bx = 30 + Math.random() * (W - 60);
      let by = this.viewTop() + 30;
      const pts = [bx, by];
      while (by < HORIZON - 6) {
        bx += (Math.random() - 0.5) * 22;
        by += 8 + Math.random() * 10;
        pts.push(bx, Math.min(by, HORIZON - 6));
      }
      this.bolt = { pts, t: 0 };
      this.flash.setAlpha(0.5);
      this.time.delayedCall(140, () => this.flash.setAlpha(0.35));
    }
    if (this.flash.alpha > 0) this.flash.setAlpha(Math.max(0, this.flash.alpha - dt * 2.4));
    if (this.bolt) {
      this.bolt.t += dt;
      if (this.bolt.t > 0.22) this.bolt = null;
      else {
        g.lineStyle(px * 2, 0xfff6c8, 1);
        const p = this.bolt.pts;
        for (let i = 2; i < p.length; i += 2) g.lineBetween(p[i - 2], p[i - 1], p[i], p[i + 1]);
      }
    }
  }

  /**
   * The Giant Tree towers at the right edge behind the forest (2/3 of its screen size, partly off
   * screen), with a thin HP bar over its crown. Tap the crown: the Giant Tree screen.
   */
  private buildGiant() {
    if (!useGiantArt(this)) return;
    const x = GIANT_MAP.x;
    this.giantImg = this.add.image(x, G + 2, GIANT_ATLAS.key, 'giant_oak').setOrigin(0.5, 1).setScale(2 / 3).setDepth(1.5);
    this.giantDmg = this.add.image(x, G + 2, GIANT_ATLAS.key, 'giant_damage_1').setOrigin(0.5, 1).setScale(2 / 3).setDepth(1.6).setVisible(false);
    const top = G + 2 - 280 * (2 / 3);
    // HP bar over the visible part of the crown (the tree runs off the right edge).
    this.add.rectangle(x - 36, top - 6, 44, 4, 0x21101b).setOrigin(0, 0).setDepth(9);
    this.giantBar = this.add.rectangle(x - 35, top - 5, 42, 2, 0x6aa84f).setOrigin(0, 0).setDepth(9);
    onTap(this.add.zone(x - 54, top, 108, G - 72 - top).setOrigin(0, 0).setDepth(4), () => this.goTo('giant'));
  }

  private refreshGiant(night: number) {
    if (!this.giantImg) return;
    const s = this.ctx.state;
    const g = currentGiant(s);
    const playable = giantPlayable(s);
    const frac = playable ? Math.max(0, s.giant.hp / g.hp) : 1;
    const shade = mix(0xffffff, 0x5c6a9c, night);
    this.giantImg.setFrame(g.art).setTint(playable ? shade : 0x2a2e40);
    const stage = frac <= 0.25 ? 3 : frac <= 0.5 ? 2 : frac <= 0.75 ? 1 : 0;
    this.giantDmg?.setVisible(playable && stage > 0).setTint(shade);
    if (stage > 0) this.giantDmg?.setFrame(`giant_damage_${stage}`);
    this.giantBar?.setVisible(playable).setFillStyle(frac > 0.5 ? 0x6aa84f : frac > 0.25 ? 0xefc65a : 0xc4413a);
    if (this.giantBar) this.giantBar.width = 42 * frac;
  }

  /** Round to the render pixel grid (1/1.5 layout px) so moving sprites stay crisp. */
  private snap(v: number) {
    return Math.round(v * 1.5) / 1.5;
  }

  /** One smoke puff from a chimney: rises, drifts with the wind, fades. */
  private puff(b: StreetBuilding, c: ArtPoint) {
    const x0 = b.x + (c.x + 1) * S;
    const y0 = G - b.h + c.y * S;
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
    const { x, w, h } = this.blds[HOME_ID];
    const z = createText(this, x + w / 2 + 6, G - h + 4, 'z', '#f3e2bd', 8).setDepth(9);
    this.tweens.add({ targets: z, x: z.x + 10, y: z.y - 22, alpha: 0, duration: 1800, ease: 'Sine.easeOut', onComplete: () => z.destroy() });
  }

  /** The owner pushing the cart along the street. */
  protected walkerSpot(o: Walker) {
    return o.at === null ? { x: o.x, y: ROAD_Y + 1 } : null;
  }

  protected workerSpot(w: WorkerState): WorkerSpot | null {
    return w.at === null ? { x: w.x, y: ROAD_Y, snap: true } : null;
  }
}
