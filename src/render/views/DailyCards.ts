import Phaser from 'phaser';
import { MARKET_KINDS } from '../../config/market';
import { RESOURCE_BY_ID } from '../../config/resources';
import { bigProgress } from '../../core/bigOrder';
import { multText } from '../../core/market';
import { formatClock } from '../../core/storage';
import { BigOrderState, GameState } from '../../core/types';
import { createText, UIText } from '../text';
import { onTap } from '../ui/input';
import { icon, nine, PAPER_TEXT, useArt } from '../ui/skin';
import { COLORS, KIND_ICONS, RESOURCE_ICONS } from '../visuals';
import { ProgressBar } from './ProgressBar';

/** "7h 20m", or the m:ss clock in the last hour. */
export const formatLeft = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m` : formatClock(Math.max(0, s)));

/** A resource's icon centered on (x, y). */
export function resIcon(scene: Phaser.Scene, x: number, y: number, res: string): Phaser.GameObjects.Image | Phaser.GameObjects.Rectangle {
  if (useArt(scene)) return icon(scene, x, y, RESOURCE_ICONS[res] ?? KIND_ICONS[RESOURCE_BY_ID[res]?.kind] ?? 'icon_chair');
  return scene.add.rectangle(x, y, 9, 9, RESOURCE_BY_ID[res]?.color ?? 0xffffff);
}

/**
 * Today's prices in a row: item icon + "+80%" (green) or "-30%" (red). Redraws when the day changes.
 * Nothing before the market opens (tutorial).
 */
export class MarketPrices {
  private objects: Phaser.GameObjects.GameObject[] = [];
  private key = '';
  constructor(private scene: Phaser.Scene, private x: number, private y: number, private depth: number, private step = 47) {}

  update(state: GameState) {
    const m = state.city.market;
    const list = m ? [...m.demand.map((d) => ({ ...d, kind: MARKET_KINDS.demand })), ...(m.over ? [{ ...m.over, kind: MARKET_KINDS.over }] : [])] : [];
    const key = list.map((d) => d.res + d.mult).join();
    if (key === this.key) return;
    this.key = key;
    this.objects.forEach((o) => o.destroy());
    this.objects = list.flatMap((d, i) => {
      const x = this.x + i * this.step;
      return [
        resIcon(this.scene, x + 8, this.y, d.res).setDepth(this.depth),
        createText(this.scene, x + 18, this.y, multText(d.mult), d.kind.paper, 8).setOrigin(0, 0.5).setDepth(this.depth),
      ];
    });
  }
}

/** A paper card whose parts show and hide together. */
export abstract class Card {
  protected parts: (Phaser.GameObjects.GameObject & { setVisible(v: boolean): unknown })[] = [];
  protected ink: { title: string; body: string };

  constructor(protected scene: Phaser.Scene, x: number, y: number, w: number, h: number, onPress: () => void) {
    const art = useArt(scene);
    this.ink = art ? PAPER_TEXT : { title: '#ffffff', body: COLORS.muted };
    this.parts.push((art ? nine(scene, x, y, w, h, 'ui_panel_popup') : scene.add.rectangle(x, y, w, h, COLORS.uiChip).setOrigin(0, 0)).setDepth(10));
    const zone = scene.add.zone(x + w / 2, y + h / 2, w, h).setDepth(12);
    onTap(zone, onPress);
    this.parts.push(zone);
  }

  protected show(on: boolean) {
    for (const p of this.parts) p.setVisible(on);
  }
}

/** "Today's market" on Base, next to the day card. */
export class MarketCard extends Card {
  private prices: MarketPrices;

  constructor(scene: Phaser.Scene, x: number, y: number, w: number, onPress: () => void) {
    super(scene, x, y, w, 24, onPress);
    this.parts.push(createText(scene, x + 8, y + 11, 'Market', this.ink.title, 8).setOrigin(0, 0.5).setDepth(11));
    this.prices = new MarketPrices(scene, x + 50, y + 11, 11);
  }

  update(state: GameState) {
    const m = state.city.market;
    this.show(!!m && (m.demand.length > 0 || !!m.over));
    this.prices.update(state);
  }
}

/** The Big Order on Base: title, progress, time left. Hidden without one. */
export class BigOrderCard extends Card {
  private title: UIText;
  private time: UIText;
  private bar: ProgressBar;

  constructor(scene: Phaser.Scene, private x: number, private y: number, private w: number, onPress: () => void) {
    super(scene, x, y, w, 36, onPress);
    if (useArt(scene)) this.parts.push(icon(scene, x + 18, y + 17, 'icon_nav_city').setDepth(11));
    this.title = createText(scene, x + 34, y + 11, '', this.ink.title).setOrigin(0, 0.5).setDepth(11);
    this.time = createText(scene, x + w - 10, y + 11, '', this.ink.body, 8).setOrigin(1, 0.5).setDepth(11);
    this.parts.push(this.title, this.time);
    this.bar = new ProgressBar(scene, w - 46, 4, 'grow');
  }

  update(state: GameState) {
    const o = state.city.big;
    this.show(!!o);
    this.bar.update(this.x + 34 + (this.w - 46) / 2, this.y + 23, o ? bigProgress(o) : 0, !!o, 11);
    if (!o) return;
    this.title.setText(`Big Order: ${o.title}`);
    this.time.setText(timeLeft(o)).setColor(o.left < 3600 ? MARKET_KINDS.over.paper : this.ink.body);
  }
}

export const timeLeft = (o: BigOrderState) => `${formatLeft(o.left)} left`;
