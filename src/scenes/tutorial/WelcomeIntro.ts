import Phaser from 'phaser';
import { MAP_SCALE } from '../../config/layout';
import { SCREEN } from '../../config/screens';
import { charAnimKey, CHAR_ORIGIN_Y, charTexture, OWNER_SPEC, useChars } from '../../render/characters';
import { mix, skyBand, skyTint } from '../../render/daylight';
import { createText } from '../../render/text';
import { makeButton } from '../../render/ui/Button';
import { MAP_ATLAS, nine, PAPER_TEXT, PROPS_ATLAS, useArt, useMapArt, useProps } from '../../render/ui/skin';
import { COLORS } from '../../render/visuals';

const W = SCREEN.width;
const S = MAP_SCALE;
const BANDS = 12;
/** The sun rises right of the owner's speech bubble. */
const SUN_X = W - 62;
/** Seconds the sky takes from first light to morning. */
const DAWN = 3.2;
/** Seconds between the owner's lines. */
const LINE_GAP = 0.9;

/** What the owner says before step 1 (Timber font: ASCII only). */
export const WELCOME_LINES = [
  'Welcome! Grandpa left you this little lumber yard.',
  'One pine tree and an old cart. For now...',
  "Let's make it great!",
];

/**
 * Short full-screen welcome before the first tutorial step: the Base street at sunrise (sky warming
 * up, the sun rising over the hills, clouds drifting), the owner walking in, and their lines appearing
 * one by one in a speech bubble above them, then "Let's go" below the street. A tap anywhere shows every line at once. Covers and
 * swallows input for the whole screen; `onDone` runs once, after it has faded out.
 */
export class WelcomeIntro {
  private root: Phaser.GameObjects.Container;
  private bands: Phaser.GameObjects.Rectangle[] = [];
  private tinted: Phaser.GameObjects.Image[] = [];
  private tiles: Phaser.GameObjects.TileSprite[] = [];
  private clouds: { img: Phaser.GameObjects.Image; speed: number }[] = [];
  private sun: Phaser.GameObjects.Image | Phaser.GameObjects.Arc | null = null;
  private halo: Phaser.GameObjects.Arc | null = null;
  private owner: Phaser.GameObjects.Sprite | null = null;
  private ownerTex = '';
  private lines: Phaser.GameObjects.GameObject[] = [];
  private shown = 0;
  private go: ReturnType<typeof makeButton> | null = null;
  private t = 0;
  private leaving = false;
  private readonly horizon: number;
  private readonly ground: number;
  private readonly stopX = 84;

  constructor(private scene: Phaser.Scene, depth: number, private onDone: () => void) {
    const H = SCREEN.height;
    // Even, so the 4/3-scaled tiles land on whole render px (no seams).
    this.horizon = 2 * Math.round(H * 0.3);
    this.ground = this.horizon + 26;
    this.root = scene.add.container(0, 0).setDepth(depth);
    // Swallows every tap; a tap shows the rest of the lines at once.
    const catcher = scene.add.rectangle(0, 0, W, H, 0x000000, 0.001).setOrigin(0, 0).setInteractive();
    catcher.on('pointerdown', () => this.revealAll());
    this.root.add(catcher);
    this.buildSky();
    this.buildStreet();
    this.buildOwner();
    this.buildCard();
    this.root.setAlpha(0);
    scene.tweens.add({ targets: this.root, alpha: 1, duration: 400 });
    this.paint(0);
  }

  private add<T extends Phaser.GameObjects.GameObject>(o: T): T {
    this.root.add(o);
    return o;
  }

  // --- Backdrop ----------------------------------------------------------------------------------

  private buildSky() {
    const bandH = Math.ceil(this.horizon / BANDS);
    for (let i = 0; i < BANDS; i++) this.bands.push(this.add(this.scene.add.rectangle(0, i * bandH, W, bandH + 1, 0).setOrigin(0, 0)));
    const map = useMapArt(this.scene);
    this.halo = this.add(this.scene.add.circle(SUN_X, this.horizon, 40, 0xffd27a, 0.25));
    this.sun = this.add(map ? this.scene.add.image(SUN_X, this.horizon, MAP_ATLAS.key, 'map_sun_big').setScale(S) : this.scene.add.circle(SUN_X, this.horizon, 16, 0xffd27a));
    if (useProps(this.scene)) {
      const spots: [number, number, string, number][] = [[40, 0.18, 'prop_cloud_a', 3], [200, 0.1, 'prop_cloud_b', 2], [290, 0.3, 'prop_cloud_a', 4], [120, 0.38, 'prop_cloud_b', 2.5]];
      for (const [x, f, frame, speed] of spots) {
        const img = this.add(this.scene.add.image(x, Math.round(this.horizon * f) + 20, PROPS_ATLAS.key, frame).setScale(S));
        this.clouds.push({ img, speed });
        this.tinted.push(img);
      }
    }
    if (!map) return;
    const G = this.horizon;
    const tile = (x: number, y: number, w: number, h: number, frame: string) =>
      this.add(this.scene.add.tileSprite(x, y, Math.ceil(w / S), h, MAP_ATLAS.key, frame).setOrigin(0, 1).setScale(S));
    this.tiles.push(tile(-30, G + 6, W + 30, 44, 'map_mountains'), tile(0, G + 14, W, 22, 'map_hills_far'), tile(-20, G + 22, W + 20, 26, 'map_hills_near'));
  }

  private buildStreet() {
    const G = this.ground;
    const H = SCREEN.height;
    if (!useMapArt(this.scene)) {
      this.add(this.scene.add.rectangle(0, G - 4, W, H - G + 4, COLORS.grass).setOrigin(0, 0));
      this.add(this.scene.add.rectangle(0, G + 6, W, 10, COLORS.road).setOrigin(0, 0));
      return;
    }
    const tile = (y: number, frame: string, h: number) =>
      this.add(this.scene.add.tileSprite(0, y, Math.ceil(W / S), h, MAP_ATLAS.key, frame).setOrigin(0, 0).setScale(S));
    tile(G + 18, 'map_soil', Math.ceil((H - G - 18) / S) + 1);
    tile(G - 4, 'map_grass', 10);
    tile(G + 4, 'map_path', 8);
    tile(G + 14, 'map_grass', 10);
    tile(G + 28, 'map_fence', 9);
    // Grandpa's yard: the house, a lone pine, a lamp, a few weeds.
    const put = (x: number, y: number, frame: string) => this.add(this.scene.add.image(x, y, MAP_ATLAS.key, frame).setOrigin(0.5, 1).setScale(S));
    put(W - 96, G + 1, 'map_house');
    put(W - 36, G + 1, 'map_pine');
    put(W - 150, G + 1, 'map_lamp');
    put(40, G + 1, 'map_pine_s');
    put(18, G + 1, 'map_bush');
    put(150, G + 1, 'map_flowers');
    put(90, G + 27, 'map_rock');
    put(250, G + 26, 'map_flowers');
  }

  private buildOwner() {
    if (!useChars(this.scene)) return;
    this.ownerTex = charTexture(this.scene, OWNER_SPEC);
    this.owner = this.add(this.scene.add.sprite(-20, this.ground + 10, this.ownerTex, 0).setOrigin(0.5, CHAR_ORIGIN_Y).setScale(2));
    this.owner.play(charAnimKey(this.ownerTex, 'walk'));
  }

  // --- The owner's speech bubble ------------------------------------------------------------------

  private buildCard() {
    const art = useArt(this.scene);
    const cw = 226;
    const cx = 14;
    const gap = 8;
    const ink = art ? PAPER_TEXT : { title: '#ffffff', body: COLORS.muted };
    // Lines wrap to the bubble; stacked by their own heights, then the bubble sized around them.
    const texts = WELCOME_LINES.map((l, i) => {
      const t = createText(this.scene, cx + 12, 0, l, i === WELCOME_LINES.length - 1 ? ink.title : ink.body, 8).setOrigin(0, 0);
      (t as unknown as { setWordWrapWidth(w: number): void }).setWordWrapWidth(cw - 24);
      return t as unknown as Phaser.GameObjects.Text;
    });
    const ch = 24 + texts.reduce((h, t) => h + Math.ceil(t.height), 0) + gap * (texts.length - 1);
    // Above the owner's head (2x sprite: ~56 px tall), with a tail pointing down at them.
    const cy = this.ground + 10 - 60 - 18 - ch;
    const paper = art ? 0xf3e2bd : COLORS.uiChip;
    this.add(art ? nine(this.scene, cx, cy, cw, ch, 'ui_panel_popup') : this.scene.add.rectangle(cx, cy, cw, ch, paper).setOrigin(0, 0));
    this.add(this.scene.add.triangle(this.stopX, cy + ch + 3, 0, 0, 14, 0, 7, 10, paper).setOrigin(0.5, 0));
    let y = cy + 12;
    for (const t of texts) {
      t.setY(y).setAlpha(0);
      y += Math.ceil(t.height) + gap;
      this.lines.push(this.add(t));
    }
    const by = Math.min(SCREEN.height - 60, this.ground + 70);
    this.go = makeButton(this.scene, W / 2 - 70, by, 140, 30, "Let's go", () => this.finish());
    this.go.objects.forEach((o) => {
      this.add(o);
      (o as unknown as Phaser.GameObjects.Components.Visible).setVisible(false);
    });
  }

  private showLine(i: number, instant = false) {
    const t = this.lines[i];
    if (!t) return;
    this.scene.tweens.add({ targets: t, alpha: 1, duration: instant ? 1 : 300 });
  }

  private showButton() {
    if (!this.go || (this.go.bg as unknown as { visible: boolean }).visible) return;
    this.go.objects.forEach((o) => (o as unknown as Phaser.GameObjects.Components.Visible).setVisible(true));
    // A moment before it takes taps, so the tap that revealed it doesn't also press it.
    this.go.setEnabled(false);
    this.scene.time.delayedCall(250, () => this.go?.bg.active && this.go.setEnabled(true));
  }

  private revealAll() {
    if (this.leaving) return;
    while (this.shown < this.lines.length) this.showLine(this.shown++, true);
    this.t = Math.max(this.t, DAWN);
    this.showButton();
  }

  private finish() {
    if (this.leaving) return;
    this.leaving = true;
    this.scene.tweens.add({
      targets: this.root,
      alpha: 0,
      duration: 350,
      onComplete: () => {
        this.root.destroy();
        this.onDone();
      },
    });
  }

  // --- Animation ---------------------------------------------------------------------------------

  update(dt: number) {
    if (this.leaving) return;
    this.t += dt;
    // Lines start once the owner is almost there, one per LINE_GAP.
    const due = Math.floor((this.t - 0.9) / LINE_GAP) + 1;
    while (this.shown < Math.min(due, this.lines.length)) this.showLine(this.shown++);
    if (this.shown >= this.lines.length && this.t > 0.9 + LINE_GAP * this.lines.length) this.showButton();
    this.paint(Math.min(1, this.t / DAWN));
    for (const c of this.clouds) {
      c.img.x += c.speed * dt;
      if (c.img.x > W + 30) c.img.x = -30;
    }
    if (this.owner) {
      const x = Math.min(this.stopX, -20 + this.t * 70);
      if (x >= this.stopX && this.owner.anims.currentAnim?.key !== charAnimKey(this.ownerTex, 'idle')) this.owner.play(charAnimKey(this.ownerTex, 'idle'));
      this.owner.x = Math.round(x);
    }
  }

  /** Sky, sun and land light for dawn progress u (0 first light .. 1 morning). */
  private paint(u: number) {
    const e = Phaser.Math.Easing.Sine.Out(u);
    const light = { night: 0.7 * (1 - e), warm: Math.min(1, 0.35 + 1.3 * e) * (1 - 0.35 * Math.max(0, e - 0.6) / 0.4), dusk: false };
    this.bands.forEach((b, i) => b.setFillStyle(skyBand(i, BANDS, light)));
    const sunY = this.horizon + 10 - 110 * e;
    this.sun?.setY(Math.round(sunY));
    this.halo?.setY(Math.round(sunY)).setAlpha(0.15 + 0.2 * light.warm).setScale(1 + 0.25 * Math.sin(this.t * 2));
    const tint = skyTint(light);
    for (const img of this.tinted) img.setTint(tint);
    // The hills catch the light last: dark blue at first light, warm, then plain.
    const land = mix(mix(0xffffff, 0x5c6a9c, light.night * 1.2), 0xffd0a0, light.warm * 0.35);
    for (const t of this.tiles) t.setTint(land);
  }
}
