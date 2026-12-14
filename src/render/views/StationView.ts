import { anchor } from '../anchors';
import Phaser from 'phaser';
import { RECIPE_BY_ID } from '../../config/recipes';
import { RESOURCE_BY_ID } from '../../config/resources';
import { STATION_TYPES } from '../../config/stations';
import { currentRecipe, jobProgress, StationStatus, stationStatus } from '../../core/systems/stationSystem';
import { stockOf } from '../../core/storage';
import { GameState, StationState } from '../../core/types';
import { createText, UIText } from '../text';
import { onTap } from '../ui/input';
import { INSIDE_SCALE } from '../../config/layout';
import { kitImage, nine, Panel, PROPS_ATLAS, useArt, useProps } from '../ui/skin';
import { COLORS, STATION_ART, STATION_LOOK, StationArt } from '../visuals';
import { ProgressBar } from './ProgressBar';
import { UpgradeTag } from '../ui/UpgradeTag';
import { canBuyStation } from '../../core/systems/upgradeSystem';

const resName = (id: string) => RESOURCE_BY_ID[id]?.name ?? id;

/** Sawdust specks thrown off a running saw blade. */
const DUST_COLORS = [0xe8cf9a, 0xd9b27a, 0xf3e2b8];
const DUST_EVERY_MS = 60;

/** Short status line under a station's recipe chip: Working / Waiting for X / Output full / No worker. */
export function statusText(s: StationStatus): { text: string; color: string } {
  switch (s.kind) {
    case 'working':
      return { text: 'Working', color: COLORS.good };
    case 'noWorker':
      return s.coming ? { text: 'Worker coming', color: COLORS.good } : { text: 'No worker', color: '#f2c94c' };
    case 'waiting':
      return { text: `Waiting for ${resName(s.resource)}`, color: '#f2c94c' };
    case 'full':
      return { text: `Output full: ${resName(s.resource)}`, color: COLORS.full };
    case 'noRecipe':
      return { text: 'Pick a recipe', color: '#f2c94c' };
    case 'off':
      return { text: 'Off', color: COLORS.muted };
  }
}

/**
 * One station in a cutaway floor: bench + tool, recipe chip (tap = open the station sheet),
 * status line, progress bar, worker slot pips. Tap the bench to work it by hand.
 * Auto stations (saw) have no chip: tapping anywhere on them opens the pop-up, the recipe name is a
 * plain label, the progress bar always shows, and the blade throws sawdust while it cuts.
 */
export class StationView {
  private bench: Phaser.GameObjects.Container;
  private chip: Panel | null = null;
  private auto: boolean;
  /** Blade center and radius relative to the station origin (floor center), for sawdust. */
  private blade: { x: number; y: number; r: number } | null = null;
  private nextDust = 0;
  private chipText: UIText;
  private status: UIText;
  /** Inputs per batch and what the warehouse holds of them ("Board 2 (5)"). */
  private tray: UIText;
  private bar: ProgressBar;
  private pips: (Phaser.GameObjects.Rectangle | Phaser.GameObjects.Image)[] = [];
  /** Work piece on the bench while a job runs (part bench / assembly art). */
  private piece: Phaser.GameObjects.Image | null = null;
  private pieceY = 0;
  /** Pixel-art station parts (props atlas), when the type has art. */
  private art: StationArt | undefined;
  private spinner: Phaser.GameObjects.Sprite | null = null;
  private feed: Phaser.GameObjects.Image | null = null;
  private feedFrom = 0;
  private feedTo = 0;
  /** ⬆ beside the machine: its pop-up (recipe and upgrade); red dot when the upgrade is affordable. */
  private up: UpgradeTag;

  constructor(
    private scene: Phaser.Scene,
    private x: number,
    private floorY: number,
    station: StationState,
    onWork: () => boolean,
    onOpen: () => void,
  ) {
    this.auto = !!STATION_TYPES[station.type].auto;
    this.art = useProps(scene) ? STATION_ART[station.type] : undefined;
    const parts = this.art ? this.artParts(this.art) : this.shapeParts(station.type);
    this.bench = scene.add.container(x, floorY, parts).setDepth(2).setSize(64, 34);
    const chipY = floorY - 112;
    if (this.auto) {
      // The whole station (label, bar, machine) is one tap target.
      onTap(anchor(`station:${station.id}`, scene.add.zone(x, floorY - 62, 86, 124).setDepth(2)), onOpen);
      this.chipText = createText(scene, x, chipY, '').setOrigin(0.5, 0.5).setDepth(4);
    } else {
      // The tutorial points at the station's work spot ("Tap the Saw").
      onTap(anchor(`station:${station.id}`, scene.add.zone(x, floorY - 22, 72, 44).setDepth(2)), () => onWork() && this.shake());
      const art = useArt(scene);
      this.chip = (art
        ? nine(scene, x - 43, chipY - 9, 86, 18, 'ui_button_wood')
        : scene.add.rectangle(x, chipY, 86, 18, COLORS.uiChip).setStrokeStyle(1, COLORS.uiPanelBorder)
      ).setDepth(4);
      this.chipText = createText(scene, x, chipY - (art ? 1 : 0), '').setOrigin(0.5, 0.5).setDepth(4);
      onTap(this.chip, onOpen);
    }
    this.up = new UpgradeTag(scene, x + 36, floorY - 40, 4.5, onOpen);
    // Wrap inside the station column (~94px) so long statuses never run into the next station.
    this.status = createText(scene, x, chipY + 12, '', undefined, 8).setOrigin(0.5, 0).setDepth(4).setWordWrapWidth(88);
    this.tray = createText(scene, x, chipY + 25, '', COLORS.muted, 8).setOrigin(0.5, 0).setDepth(4);
    this.bar = this.auto ? new ProgressBar(scene, 60, 4) : new ProgressBar(scene, 56, 3);
    const slots = STATION_TYPES[station.type].slots;
    const kit = useArt(scene);
    for (let i = 0; i < slots; i++) {
      this.pips.push(
        kit
          ? kitImage(scene, x - (slots - 1) * 5 + i * 10, floorY - 52, 'ui_pip_off').setDepth(4)
          : scene.add.rectangle(x - (slots - 1) * 4 + i * 8, floorY - 50, 5, 5, 0x333333).setStrokeStyle(1, 0x000000).setDepth(4),
      );
    }
  }

  /** Pixel-art bench (bottom-centered on the floor) with the spinning part behind it and the feed on top. */
  private artParts(art: StationArt): Phaser.GameObjects.GameObject[] {
    const S = INSIDE_SCALE;
    const bench = this.scene.add.image(0, 0, PROPS_ATLAS.key, art.bench).setOrigin(0.5, 1).setScale(S);
    const top = -bench.height * S;
    const parts: Phaser.GameObjects.GameObject[] = [];
    if (art.spin) {
      this.spinner = this.scene.add.sprite(0, top + art.spin.spinDy * S, PROPS_ATLAS.key, art.spin.frames[0]).setScale(S);
      this.blade = { x: 0, y: this.spinner.y, r: this.spinner.displayWidth / 2 };
      parts.push(this.spinner);
    }
    if (art.feed) {
      // Slides from the bench's left end into the blade as the job progresses.
      this.feed = this.scene.add.image(0, top + S, PROPS_ATLAS.key, art.feed).setOrigin(0.5, 1).setScale(S).setVisible(false);
      this.feedFrom = -(bench.width * S) / 2;
      this.feedTo = -6;
      parts.push(this.feed);
    }
    parts.push(bench);
    if (art.pieces) {
      this.pieceY = top + (art.topDy ?? 0) * S;
      this.piece = this.scene.add.image(0, this.pieceY, PROPS_ATLAS.key, art.pieces.default).setOrigin(0.5, 1).setScale(S).setVisible(false);
      parts.push(this.piece);
      // Shavings fly off the piece (same specks as the saw's sawdust).
      if (art.shavings) this.blade = { x: 0, y: this.pieceY - 2 * S, r: 4 * S };
    }
    return parts;
  }

  /** Placeholder bench + tool shapes. */
  private shapeParts(type: string): Phaser.GameObjects.GameObject[] {
    const scene = this.scene;
    const look = STATION_LOOK[type];
    const parts: Phaser.GameObjects.GameObject[] = [
      scene.add.rectangle(0, 0, 58, 14, look.bench).setOrigin(0.5, 1),
      scene.add.rectangle(-24, 0, 4, 10, look.bench).setOrigin(0.5, 0).setScale(1, -1),
    ];
    if (type === 'saw') {
      parts.push(scene.add.circle(0, -14, 9, look.tool).setStrokeStyle(2, 0x6d727c));
      this.blade = { x: 0, y: -14, r: 9 };
    }
    else if (type === 'bench') parts.push(scene.add.rectangle(10, -14, 14, 8, look.tool).setOrigin(0.5, 1), scene.add.rectangle(-12, -14, 10, 4, 0xe0bd85).setOrigin(0.5, 1));
    else parts.push(scene.add.rectangle(0, -14, 14, 3, look.tool).setOrigin(0.5, 1), scene.add.rectangle(-6, -17, 3, 12, look.tool).setOrigin(0.5, 1));
    return parts;
  }

  /** Where a finished piece leaves the bench (top of the work surface). */
  anchorPoint() {
    return { x: this.x, y: this.floorY - 40 };
  }

  update(state: GameState, st: StationState) {
    this.up.setBadge(canBuyStation(state, st));
    const r = currentRecipe(state, st);
    const choosable = STATION_TYPES[st.type].choosable;
    const name = st.job ? RECIPE_BY_ID[st.job.recipe].name : st.off ? 'Off' : r?.name ?? 'No recipe';
    const label = `${choosable ? name : STATION_TYPES[st.type].name}${st.level ? ` L${st.level}` : ''}`;
    this.chipText.setText(this.auto ? label : `${label} ▾`);
    const s = stationStatus(state, st);
    const { text, color } = statusText(s);
    this.status.setText(text).setColor(color);
    // Inputs straight from the warehouse: e.g. "Uses Board 2 (have 5)".
    const tr = st.off ? null : r;
    this.tray.setText(tr ? 'Uses ' + Object.entries(tr.input).map(([res, n]) => `${resName(res)} ${n} (have ${Math.floor(stockOf(state, res))})`).join(', ') : '');
    this.bar.update(this.x, this.floorY - 62, jobProgress(st), this.auto || st.job !== null, 4);
    this.pips.forEach((p, i) => {
      const on = i < st.workers.length;
      if (p instanceof Phaser.GameObjects.Image) p.setFrame(on ? 'ui_pip_on' : 'ui_pip_off');
      else p.setFillStyle(on ? 0x5fcf5f : 0x333333);
    });
    const running = st.job !== null;
    // Furniture is assembled (fades in, no shavings); parts are worked whole and throw shavings.
    const out = r ? Object.keys(r.output)[0] : '';
    const product = RESOURCE_BY_ID[out]?.kind === 'product';
    if (this.piece && this.art?.pieces) {
      this.piece.setVisible(running);
      if (running && r) {
        const pieces = this.art.pieces;
        this.piece.setFrame(pieces[out] ?? (product ? pieces.defaultProduct : undefined) ?? pieces.default);
        // A 1px hammer-tap bob either way.
        this.piece.setAlpha(this.art.buildUp && product ? 0.35 + 0.65 * jobProgress(st) : 1);
        const tap = Math.floor(this.scene.time.now / 220) % 3 === 0;
        this.piece.y = this.pieceY - (tap ? INSIDE_SCALE : 0);
      }
    }
    const throwsDust = this.blade && !(this.art?.shavings && product);
    if (running && throwsDust && this.blade && this.scene.time.now >= this.nextDust) {
      this.nextDust = this.scene.time.now + (this.art?.shavings ? DUST_EVERY_MS * 2.5 : DUST_EVERY_MS);
      this.dust(this.blade);
    }
    if (this.spinner && this.art?.spin) {
      if (running && !this.spinner.anims.isPlaying) this.spinner.play(this.art.spin.anim);
      else if (!running && this.spinner.anims.isPlaying) this.spinner.stop().setFrame(this.art.spin.frames[0]);
    }
    if (this.feed) {
      this.feed.setVisible(running);
      // Snap to the art pixel grid so the log doesn't shimmer between screen pixels.
      if (running) this.feed.x = Math.round((this.feedFrom + (this.feedTo - this.feedFrom) * jobProgress(st)) / INSIDE_SCALE) * INSIDE_SCALE;
    }
  }

  /** One sawdust speck flying up and out of the blade's far side, on the art pixel grid. */
  private dust(b: { x: number; y: number; r: number }) {
    const S = INSIDE_SCALE;
    const snap = (v: number) => Math.round(v / S) * S;
    const x0 = this.x + b.x + b.r * 0.4;
    const y0 = this.floorY + b.y - b.r * 0.5;
    const color = DUST_COLORS[Phaser.Math.Between(0, DUST_COLORS.length - 1)];
    const speck = this.scene.add.rectangle(snap(x0), snap(y0), S, S, color).setOrigin(0, 0).setDepth(3);
    const dx = Phaser.Math.Between(6, 24);
    const dy = Phaser.Math.Between(4, 16);
    const life = Phaser.Math.Between(350, 650);
    const onGrid = () => speck.setPosition(snap(speck.x), snap(speck.y));
    // Rise and drift right, then drop a little while fading.
    this.scene.tweens.add({
      targets: speck,
      x: snap(x0 + dx),
      y: snap(y0 - dy),
      duration: life * 0.6,
      ease: 'Quad.easeOut',
      onUpdate: onGrid,
      onComplete: () =>
        this.scene.tweens.add({ targets: speck, y: speck.y + 6, alpha: 0, duration: life * 0.4, ease: 'Quad.easeIn', onUpdate: onGrid, onComplete: () => speck.destroy() }),
    });
  }

  private shake() {
    this.scene.tweens.killTweensOf(this.bench);
    this.bench.x = this.x;
    this.scene.tweens.add({ targets: this.bench, x: this.x + 2, duration: 40, yoyo: true, repeat: 1, onComplete: () => (this.bench.x = this.x) });
  }
}
