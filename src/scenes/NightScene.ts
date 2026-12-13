import Phaser from 'phaser';
import { BALANCE } from '../config/balance';
import { SCREEN } from '../config/screens';
import { getContext } from '../GameContext';
import { layoutCamera } from '../render/resolution';
import { createText, UIText } from '../render/text';
import { MAP_ATLAS, nine, PAPER_TEXT, useArt, useMapArt } from '../render/ui/skin';
import { ProgressBar } from '../render/views/ProgressBar';
import { WeatherKind } from '../core/types';

const FADE = 0.6;
/** Tomorrow's forecast on the sleep card. */
const FORECAST: Record<WeatherKind, { text: string; icon: string }> = {
  sunny: { text: 'Forecast: sunny', icon: 'map_sun' },
  cloudy: { text: 'Forecast: cloudy', icon: 'wx_cloud' },
  rain: { text: 'Forecast: rain', icon: 'wx_rain' },
  hail: { text: 'Forecast: hailstorm', icon: 'wx_hail' },
  snow: { text: 'Forecast: snow', icon: 'wx_snow' },
};

/**
 * Overlay above the HUD while everyone sleeps (day phase 'sleep'): the screen dims, a card shows
 * "Sleeping..." and a bar fills toward the next day, then it fades away. Swallows taps meanwhile.
 * Driven only by the simulation's day clock, so it works the same after offline catch-up.
 */
export class NightScene extends Phaser.Scene {
  private shade!: Phaser.GameObjects.Rectangle;
  private card!: Phaser.GameObjects.Container;
  private title!: UIText;
  private sub!: UIText;
  private bar!: ProgressBar;
  private forecast!: UIText;
  private forecastIcon: Phaser.GameObjects.Image | null = null;
  private blocker!: Phaser.GameObjects.Zone;
  private alpha = 0;

  constructor() {
    super('Night');
  }

  create() {
    layoutCamera(this.cameras.main, { y: 0, h: SCREEN.height });
    const W = SCREEN.width;
    const H = SCREEN.height;
    const art = useArt(this);
    this.shade = this.add.rectangle(0, 0, W, H, 0x0b1030, 1).setOrigin(0, 0);
    // Taps during the sleep go nowhere.
    this.blocker = this.add.zone(0, 0, W, H).setOrigin(0, 0).setInteractive();
    const cw = 200;
    const ch = 78;
    const parts: Phaser.GameObjects.GameObject[] = [
      art ? nine(this, -cw / 2, -ch / 2, cw, ch, 'ui_panel_popup') : this.add.rectangle(0, 0, cw, ch, 0x2b1d22).setStrokeStyle(1, 0xf3e2bd),
    ];
    if (useMapArt(this)) {
      parts.push(this.add.rectangle(-cw / 2 + 24, -12, 28, 28, 0x1b2350).setStrokeStyle(1, 0x21101b));
      parts.push(this.add.image(-cw / 2 + 24, -12, MAP_ATLAS.key, 'map_moon').setScale(4 / 3));
    }
    this.title = createText(this, 12, -24, 'Sleeping...', art ? PAPER_TEXT.title : '#ffffff').setOrigin(0.5, 0.5);
    this.sub = createText(this, 12, -10, '', art ? PAPER_TEXT.body : '#c9b8a6', 8).setOrigin(0.5, 0.5);
    this.forecast = createText(this, 18, 4, '', art ? PAPER_TEXT.title : '#f3e2bd', 8).setOrigin(0.5, 0.5);
    parts.push(this.title, this.sub, this.forecast);
    if (useMapArt(this)) {
      this.forecastIcon = this.add.image(0, 4, MAP_ATLAS.key, 'map_sun').setScale(2 / 3);
      parts.push(this.forecastIcon);
    }
    this.card = this.add.container(W / 2, H / 2 - 20, parts);
    this.bar = new ProgressBar(this, 150, 6, 'grow');
    this.setShown(0);
  }

  update(_time: number, deltaMs: number) {
    const ctx = getContext(this);
    if (!ctx) return;
    const day = ctx.state.day;
    const asleep = day.phase === 'sleep';
    // Fade in while asleep, out once the day has started.
    this.alpha = Phaser.Math.Clamp(this.alpha + ((asleep ? 1 : -1) * deltaMs) / 1000 / FADE, 0, 1);
    this.setShown(this.alpha);
    if (this.alpha <= 0) return;
    const progress = asleep ? day.time / BALANCE.day.sleepTime : 1;
    this.sub.setText(`Day ${asleep ? day.count + 1 : day.count} is coming`);
    const f = FORECAST[asleep ? ctx.state.weather.next : ctx.state.weather.kind];
    this.forecast.setText(f.text);
    this.forecastIcon?.setFrame(f.icon).setX(this.forecast.x - this.forecast.width / 2 - 10);
    this.bar.update(SCREEN.width / 2, SCREEN.height / 2 + 6, Math.min(1, progress), true, 2);
  }

  private setShown(a: number) {
    this.shade.setAlpha(a * 0.72);
    this.card.setAlpha(a).setVisible(a > 0);
    this.blocker.input!.enabled = a > 0.5;
    if (a <= 0) this.bar.update(0, 0, 0, false, 2);
  }
}
