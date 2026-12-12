import Phaser from 'phaser';
import { BUILDINGS, STORAGE_ID } from '../config/buildings';
import { MAP_BUILDINGS, MAP_GROUND_Y } from '../config/layout';
import { SCREEN } from '../config/screens';
import { RESOURCE_BY_ID } from '../config/resources';
import { buildingAlerts } from '../core/alerts';
import { builtFloors } from '../core/GameState';
import { formatClock, StockSampler, timeToFull } from '../core/storage';
import { WorkerState } from '../core/types';
import { createGroup } from '../render/shapes';
import { createText, UIText } from '../render/text';
import { onTap } from '../render/ui/input';
import { icon as kitIcon, kitImage, UI_DENSITY, useArt } from '../render/ui/skin';
import { WorkerSpot } from '../render/views/WorkerView';
import { BUILDING_LOOK, COLORS, ICON_COLORS, STATUS_ICONS, TREE_VISUALS } from '../render/visuals';
import { ScreenScene } from './ScreenScene';
import { crispScale } from '../render/resolution';

interface MapIcons {
  idle: Phaser.GameObjects.Container;
  full: Phaser.GameObjects.Container;
  upgrade: Phaser.GameObjects.Container;
}

/** Main map: side-view strip with every building small, status icons above them. Tap a building to enter. */
export class MapScene extends ScreenScene {
  private icons: Record<string, MapIcons> = {};
  /** Lit windows per floor on processor buildings (built floors light up). */
  private floorWindows = new Map<string, Phaser.GameObjects.Rectangle[]>();
  private eta!: UIText;

  constructor() {
    super('map');
    this.workerScale = crispScale(1);
  }

  create() {
    this.icons = {};
    this.floorWindows = new Map();
    super.create();
  }

  protected build() {
    const W = SCREEN.width;
    const G = MAP_GROUND_Y;
    this.add.rectangle(0, G - 160, W, 160, COLORS.skyLow).setOrigin(0, 0);
    this.add.ellipse(70, G + 10, 260, 120, COLORS.hill);
    this.add.ellipse(290, G + 16, 300, 110, COLORS.hill);
    this.add.rectangle(0, G, W, 6, COLORS.grass).setOrigin(0, 0);
    this.add.rectangle(0, G + 6, W, SCREEN.view.h - G - 6, COLORS.dirt).setOrigin(0, 0);
    this.add.rectangle(0, G + 6, W, 8, COLORS.road).setOrigin(0, 0);

    createText(this, W / 2, 16, 'Tap a building to enter', '#20303a').setOrigin(0.5, 0);
    this.legend(W / 2, 34);

    for (const id of Object.keys(MAP_BUILDINGS)) {
      const { x, w, h } = MAP_BUILDINGS[id];
      const def = BUILDINGS[id];
      if (def.kind === 'plots') {
        for (let i = 0; i < 4; i++) createGroup(this, TREE_VISUALS.pine.grown, x + 12 + i * 22, G, i % 2 ? 2 : 2.4).setDepth(1);
      } else {
        const look = BUILDING_LOOK[id];
        this.add.rectangle(x, G - h, w, h, look.wall).setOrigin(0, 0).setStrokeStyle(1, COLORS.outline);
        this.add.rectangle(x - 3, G - h - 8, w + 6, 10, look.roof).setOrigin(0, 0);
        this.add.rectangle(x + w / 2 - 6, G - 16, 12, 16, 0x2a1d14).setOrigin(0, 0);
        if (def.kind === 'processor') {
          const floors = def.floors!.length;
          const fh = (h - 18) / floors;
          const rows: Phaser.GameObjects.Rectangle[] = [];
          for (let f = 0; f < floors; f++) {
            const wy = G - 18 - (f + 1) * fh + fh / 2 - 4;
            rows.push(this.add.rectangle(x + 6, wy, w - 12, Math.max(4, fh - 8), 0x222222).setOrigin(0, 0));
          }
          this.floorWindows.set(id, rows);
        }
        if (id === 'sawmill') this.add.circle(x + w - 12, G - h + 14, 6, 0xd8dce4).setStrokeStyle(1, 0x6d727c);
      }
      createText(this, x + w / 2, G + 18, def.name, '#f0e6d2').setOrigin(0.5, 0);
      onTap(this.add.zone(x + w / 2, G - h / 2 - 6, w + 6, h + 24), () => this.goTo(id));
      this.icons[id] = this.makeIcons(x + w / 2, G - h - 10);
    }
    const wh = MAP_BUILDINGS[STORAGE_ID];
    this.eta = createText(this, wh.x + 2, G - wh.h - 38, '', '#20303a', 8).setOrigin(0, 1);
  }

  private legend(cx: number, y: number) {
    const items: [keyof MapIcons, string][] = [
      ['idle', 'idle'],
      ['full', 'full'],
      ['upgrade', 'upgrade'],
    ];
    let x = cx - 100;
    for (const [kind, label] of items) {
      if (useArt(this)) kitIcon(this, x, y + 6, STATUS_ICONS[kind]).setDepth(8);
      else this.icon(kind, x, y + 6);
      createText(this, x + 9, y, label, '#20303a').setOrigin(0, 0);
      x += 70;
    }
  }

  /** Placeholder status icon centered on (x, y). */
  private icon(kind: keyof MapIcons, x: number, y: number): Phaser.GameObjects.Container {
    const c = this.add.container(x, y).setDepth(8);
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
      return this.add.container(cx, bottom, [bubble, img]).setDepth(8);
    };
    return { idle: make('idle'), full: make('full'), upgrade: make('upgrade') };
  }

  protected refresh() {
    const { state } = this.ctx;
    for (const [id, icons] of Object.entries(this.icons)) {
      const a = buildingAlerts(state, id);
      const shown = (['full', 'idle', 'upgrade'] as const).filter((k) => a[k]);
      (['idle', 'full', 'upgrade'] as const).forEach((k) => icons[k].setVisible(a[k]));
      const cx = MAP_BUILDINGS[id].x + MAP_BUILDINGS[id].w / 2;
      const step = useArt(this) ? 24 : 15;
      shown.forEach((k, i) => (icons[k].x = Math.round(cx + (i - (shown.length - 1) / 2) * step)));
    }
    for (const [id, rows] of this.floorWindows) {
      const built = builtFloors(state, id);
      rows.forEach((r, f) => r.setFillStyle(f < built ? 0xf2d27a : 0x222222));
    }
    const sampler = this.registry.get('sampler') as StockSampler | undefined;
    const t = sampler ? timeToFull(state, sampler.rates()) : null;
    this.eta.setText(!t ? '' : t.seconds <= 0 ? `FULL: ${RESOURCE_BY_ID[t.resource].name}` : `Full in ${formatClock(t.seconds)}`);
    this.eta.setColor(t && t.seconds <= 0 ? '#b3261e' : '#20303a');
  }

  protected workerSpot(w: WorkerState): WorkerSpot | null {
    return w.at === null ? { x: w.x, y: MAP_GROUND_Y + 10, snap: true } : null;
  }
}
