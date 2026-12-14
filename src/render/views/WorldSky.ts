import Phaser from 'phaser';
import { SCREEN } from '../../config/screens';
import { weatherNow } from '../../core/systems/weatherSystem';
import { GameContext } from '../../GameContext';
import { cloudTint, daylight, landLight, mix, skyBandWx, WEATHER_LOOK, weatherLook } from '../daylight';
import { RES } from '../../config/screens';

const BANDS = 8;
const STARS = 14;
/** Drops on a screen this tall at full strength = look.drops * DROP_SHARE (mobile-friendly). */
const DROP_SHARE = 0.5;

export interface WorldSkyOptions {
  /** World y of the top of the sky (the screen's viewTop) and of the horizon (where the land starts). */
  top: number;
  horizon: number;
  /** World y where the land ends (the bottom of what gets the night / gloom / glow light), default horizon. */
  landBottom?: number;
  /** Rain falls down to here (world y); default landBottom. Indoors (buildings) it stops at the roof. */
  rainBottom?: number;
  /** Depths: sky bands (behind everything), light over the land, rain. */
  skyDepth?: number;
  lightDepth?: number;
  rainDepth?: number;
  /** The screen's own cloud images: tinted with the light and weather. */
  clouds?: Phaser.GameObjects.Image[];
}

interface Drop {
  x: number;
  y: number;
  vy: number;
  ground: number;
  snow: boolean;
  phase: number;
}

/**
 * The sky, light and weather of a world screen (Village, Forest, Giant Tree, building exteriors), drawn
 * from the one global day clock and weather state with the same colors as Base (render/daylight.ts).
 * Cheap on purpose: a few sky bands, three light rectangles, one Graphics for the drops (pooled).
 * Call update() every frame.
 */
export class WorldSky {
  private bands: Phaser.GameObjects.Rectangle[] = [];
  private stars: { r: Phaser.GameObjects.Rectangle; phase: number }[] = [];
  private veil: Phaser.GameObjects.Rectangle;
  private dark: Phaser.GameObjects.Rectangle | null = null;
  private warm: Phaser.GameObjects.Rectangle | null = null;
  private gloom: Phaser.GameObjects.Rectangle | null = null;
  private fx: Phaser.GameObjects.Graphics;
  private drops: Drop[] = [];
  private clouds: Phaser.GameObjects.Image[];
  private opts: Required<Omit<WorldSkyOptions, 'clouds'>>;

  constructor(private scene: Phaser.Scene, private ctx: GameContext, o: WorldSkyOptions) {
    const W = SCREEN.width;
    const landBottom = o.landBottom ?? o.horizon;
    this.opts = {
      top: o.top,
      horizon: o.horizon,
      landBottom,
      rainBottom: o.rainBottom ?? landBottom,
      skyDepth: o.skyDepth ?? -10,
      lightDepth: o.lightDepth ?? 30,
      rainDepth: o.rainDepth ?? 31,
    };
    const { top, horizon, skyDepth, lightDepth, rainDepth } = this.opts;
    this.clouds = o.clouds ?? [];
    // Sky bands down a bit past the horizon (hills cover the seam).
    const h = horizon + 20 - top;
    for (let i = 0; i < BANDS; i++) {
      this.bands.push(scene.add.rectangle(0, top + (h * i) / BANDS, W, h / BANDS + 1, 0x4f9de0).setOrigin(0, 0).setDepth(skyDepth));
    }
    for (let i = 0; i < STARS; i++) {
      const x = ((i * 97) % (W - 8)) + 4;
      const y = top + 6 + ((i * 53) % Math.max(8, horizon - top - 40));
      this.stars.push({ r: scene.add.rectangle(x, y, 1, 1, i % 4 === 0 ? 0xf3e2bd : 0xffffff).setOrigin(0, 0).setDepth(skyDepth + 0.1), phase: i * 1.7 });
    }
    // Overcast: a thin veil over the sky in the weather's cloud color.
    this.veil = scene.add.rectangle(0, top, W, horizon - top, 0xffffff, 0).setOrigin(0, 0).setDepth(skyDepth + 0.2);
    if (landBottom > horizon) {
      const lh = landBottom - (horizon - 30);
      const rect = (c: number, d: number) => scene.add.rectangle(0, horizon - 30, W, lh, c, 1).setOrigin(0, 0).setDepth(d).setAlpha(0);
      this.gloom = rect(0x30384a, lightDepth);
      this.dark = rect(0x10163a, lightDepth + 0.01);
      this.warm = rect(0xff8a3a, lightDepth + 0.02);
    }
    this.fx = scene.add.graphics().setDepth(rainDepth);
  }

  update() {
    const scene = this.scene;
    const state = this.ctx.state;
    const dt = Math.min(0.1, scene.game.loop.delta / 1000);
    const now = scene.time.now;
    const l = daylight(state.day);
    const look = weatherLook(weatherNow(state));
    this.bands.forEach((b, i) => b.setFillStyle(skyBandWx(i, BANDS, l, look)));
    const starA = Math.max(0, (l.night - 0.45) / 0.4) * (1 - look.sun);
    for (const s of this.stars) s.r.setAlpha(Math.min(1, starA) * (0.55 + 0.45 * Math.sin(now / 700 + s.phase)));
    const tint = cloudTint(l, look);
    for (const c of this.clouds) c.setTint(tint);
    this.veil.setFillStyle(mix(look.cloud, 0x3a4060, l.night * 0.7), look.sheet * 0.3);
    if (this.dark && this.warm && this.gloom) {
      const ll = landLight(l, look);
      this.dark.setAlpha(ll.dark.alpha);
      this.warm.setFillStyle(ll.warm.color).setAlpha(ll.warm.alpha);
      this.gloom.setAlpha(ll.gloom.alpha);
    }
    const max = look.falls ? WEATHER_LOOK[look.falls].drops : 1;
    this.rain(look.falls === 'snow', look.falls ? look.drops / max : 0, max, dt, now);
  }

  /** Pooled drops falling from the top of the view: slanted streaks (rain / hail) or drifting flakes. */
  private rain(snow: boolean, strength: number, max: number, dt: number, now: number) {
    const g = this.fx;
    g.clear();
    const cam = this.scene.cameras.main;
    const viewTop = cam.worldView.y;
    const bottom = this.opts.rainBottom;
    const span = Math.max(0, bottom - Math.max(this.opts.top, viewTop));
    const want = Math.round(max * DROP_SHARE * strength * Math.min(1, span / SCREEN.view.h));
    if (want === 0 && this.drops.length === 0) return;
    const W = SCREEN.width;
    const respawn = (d: Drop, spread: boolean) => {
      d.snow = snow;
      d.x = -30 + Math.random() * (W + 40);
      d.y = spread ? viewTop + Math.random() * span : viewTop - 10 - Math.random() * 60;
      d.vy = snow ? 22 + Math.random() * 14 : 330 + Math.random() * 70;
      d.ground = bottom - Math.random() * Math.min(60, span * 0.4);
      d.phase = Math.random() * 6.28;
    };
    let alive = 0;
    for (const d of this.drops) if (d.y < d.ground) alive++;
    while (this.drops.length < want) {
      const d = {} as Drop;
      respawn(d, true);
      this.drops.push(d);
      alive++;
    }
    const px = 1 / RES;
    for (const d of this.drops) {
      if (d.y >= d.ground) {
        if (alive >= want) continue;
        respawn(d, false);
        alive++;
      }
      const vx = d.snow ? 10 + Math.sin(now / 600 + d.phase) * 14 : 60;
      d.x += vx * dt;
      d.y += d.vy * dt;
      const x = Math.round(d.x * RES) / RES;
      const y = Math.round(d.y * RES) / RES;
      if (d.snow) g.fillStyle(0xffffff, 0.9).fillRect(x, y, px * 2, px * 2);
      else {
        g.lineStyle(px, 0xc4d4ea, 0.55);
        g.lineBetween(x, y, x - vx * 0.03, y - d.vy * 0.03);
      }
    }
    // Drop the extras once the rain has stopped.
    if (want === 0 && alive === 0) this.drops = [];
  }
}
