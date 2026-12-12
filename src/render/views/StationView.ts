import Phaser from 'phaser';
import { RECIPE_BY_ID } from '../../config/recipes';
import { RESOURCE_BY_ID } from '../../config/resources';
import { STATION_TYPES } from '../../config/stations';
import { currentRecipe, jobProgress, StationStatus, stationStatus } from '../../core/systems/stationSystem';
import { GameState, StationState } from '../../core/types';
import { createText, UIText } from '../text';
import { onTap } from '../ui/input';
import { INSIDE_SCALE } from '../../config/layout';
import { nine, Panel, PROPS_ATLAS, useArt, useProps } from '../ui/skin';
import { COLORS, STATION_ART, STATION_LOOK, StationArt } from '../visuals';
import { ProgressBar } from './ProgressBar';

const resName = (id: string) => RESOURCE_BY_ID[id]?.name ?? id;

/** Short status line under a station's recipe chip. */
export function statusText(s: StationStatus, workers: number, auto = false): { text: string; color: string } {
  switch (s.kind) {
    case 'working':
      return { text: 'Working', color: COLORS.good };
    case 'ready':
      return workers || auto ? { text: 'Starting', color: COLORS.good } : { text: 'Ready - tap or assign', color: '#f2c94c' };
    case 'waiting':
      return { text: `Waiting for ${resName(s.resource)}`, color: '#f2c94c' };
    case 'full':
      return { text: `Storage full: ${resName(s.resource)}`, color: COLORS.full };
    case 'dockFull':
      return { text: 'Dock full', color: COLORS.full };
    case 'noRecipe':
      return { text: 'Pick a recipe', color: '#f2c94c' };
  }
}

/**
 * One station in a cutaway floor: bench + tool, recipe chip (tap = open the station sheet),
 * status line, progress bar, worker slot pips. Tap the bench to work it by hand.
 */
export class StationView {
  private bench: Phaser.GameObjects.Container;
  private chip: Panel;
  private chipText: UIText;
  private status: UIText;
  private bar: ProgressBar;
  private pips: Phaser.GameObjects.Rectangle[] = [];
  /** Pixel-art station parts (props atlas), when the type has art. */
  private art: StationArt | undefined;
  private spinner: Phaser.GameObjects.Sprite | null = null;
  private feed: Phaser.GameObjects.Image | null = null;
  private feedFrom = 0;
  private feedTo = 0;

  constructor(
    private scene: Phaser.Scene,
    private x: number,
    private floorY: number,
    station: StationState,
    onWork: () => boolean,
    onOpen: () => void,
  ) {
    this.art = useProps(scene) ? STATION_ART[station.type] : undefined;
    const parts = this.art ? this.artParts(this.art) : this.shapeParts(station.type);
    this.bench = scene.add.container(x, floorY, parts).setDepth(2).setSize(64, 34);
    const hit = scene.add.zone(x, floorY - 22, 72, 44).setDepth(2);
    onTap(hit, () => onWork() && this.shake());

    const chipY = floorY - 112;
    const art = useArt(scene);
    this.chip = (art
      ? nine(scene, x - 43, chipY - 9, 86, 18, 'ui_button_wood')
      : scene.add.rectangle(x, chipY, 86, 18, COLORS.uiChip).setStrokeStyle(1, COLORS.uiPanelBorder)
    ).setDepth(4);
    this.chipText = createText(scene, x, chipY - (art ? 1 : 0), '').setOrigin(0.5, 0.5).setDepth(4);
    onTap(this.chip, onOpen);
    this.status = createText(scene, x, chipY + 12, '', undefined, 8).setOrigin(0.5, 0).setDepth(4);
    this.bar = new ProgressBar(scene, 56, 3);
    const slots = STATION_TYPES[station.type].slots;
    for (let i = 0; i < slots; i++) {
      this.pips.push(scene.add.rectangle(x - (slots - 1) * 4 + i * 8, floorY - 50, 5, 5, 0x333333).setStrokeStyle(1, 0x000000).setDepth(4));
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
    if (type === 'saw') parts.push(scene.add.circle(0, -14, 9, look.tool).setStrokeStyle(2, 0x6d727c));
    else if (type === 'part') parts.push(scene.add.rectangle(10, -14, 14, 8, look.tool).setOrigin(0.5, 1), scene.add.rectangle(-12, -14, 10, 4, 0xe0bd85).setOrigin(0.5, 1));
    else parts.push(scene.add.rectangle(0, -14, 14, 3, look.tool).setOrigin(0.5, 1), scene.add.rectangle(-6, -17, 3, 12, look.tool).setOrigin(0.5, 1));
    return parts;
  }

  update(state: GameState, st: StationState) {
    const r = currentRecipe(state, st);
    const choosable = STATION_TYPES[st.type].choosable;
    const name = st.job ? RECIPE_BY_ID[st.job.recipe].name : r?.name ?? 'No recipe';
    this.chipText.setText(`${choosable ? name : STATION_TYPES[st.type].name}${st.level ? ` L${st.level}` : ''} ▾`);
    const s = stationStatus(state, st);
    const { text, color } = statusText(s, st.workers.length, STATION_TYPES[st.type].auto);
    this.status.setText(text).setColor(color);
    this.bar.update(this.x, this.floorY - 62, jobProgress(st), st.job !== null, 4);
    this.pips.forEach((p, i) => p.setFillStyle(i < st.workers.length ? 0x5fcf5f : 0x333333));
    const running = st.job !== null;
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

  private shake() {
    this.scene.tweens.killTweensOf(this.bench);
    this.bench.x = this.x;
    this.scene.tweens.add({ targets: this.bench, x: this.x + 2, duration: 40, yoyo: true, repeat: 1, onComplete: () => (this.bench.x = this.x) });
  }
}
