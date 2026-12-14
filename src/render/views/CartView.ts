import Phaser from 'phaser';
import { FOREST } from '../../config/layout';
import { TREE_LIST } from '../../config/trees';
import { cartCapacity } from '../../core/stats';
import { cartFull, cartLoad, haulerAvailable, sendCart } from '../../core/systems/cartSystem';
import { cartGoShown, cartLoadLeft, tapLoad } from '../../core/systems/cartLoading';
import { cartLoadTime } from '../../core/stats';
import { count } from '../../core/counters';
import { elementBadge } from '../../core/elementUpgrades';
import { playSfx } from '../../platform/sound';
import { onTap } from '../ui/input';
import { UpgradeTag } from '../ui/UpgradeTag';
import { ProgressBar } from './ProgressBar';
import { skipPop } from './PlotView';
import { GameState } from '../../core/types';
import { anchor } from '../anchors';
import { createText, UIText } from '../text';
import { Button, makeButton } from '../ui/Button';
import { PROPS_ATLAS, useProps } from '../ui/skin';
import { FOREST_ART, TREE_ART } from '../visuals';

/** The "2/3" tag sits this far above the cart's wheel (over its load). */
const TAG_DY = 22;
/** The wait bar (no hauler) sits on the path left of the cart. */
const BAR_DX = -38;
const GO_W = 40;

/** Small log frame for a log resource (pine logs for anything unknown). */
const logFrame = (res: string) => TREE_ART[TREE_LIST.find((t) => t.log === res)?.id ?? 'pine']?.log ?? TREE_ART.pine.log;

/** Logs heaped in the cart (cart art px from its bottom center: log bottom), drawn over the rim. */
const LOG_SLOTS = [
  [-5, -8],
  [5, -8],
  [0, -11],
  [-5, -14],
  [5, -14],
  [0, -17],
];

/** Log frames in a cart load, one per log (capped at the slots drawn). */
export function loadFrames(load: Record<string, number>): string[] {
  const out: string[] = [];
  for (const [res, n] of Object.entries(load)) for (let i = 0; i < n && out.length < LOG_SLOTS.length; i++) out.push(logFrame(res));
  return out;
}

/**
 * The cart drawn somewhere (home, or pushed by a worker / the owner): the wheelbarrow with the logs
 * stacked in it. Origin: bottom center (wheel on the ground). Placeholder rectangle without props art.
 */
export class CartSprite {
  readonly body: Phaser.GameObjects.Image | Phaser.GameObjects.Rectangle;
  private logs: Phaser.GameObjects.Image[] = [];
  private key = '';

  constructor(private scene: Phaser.Scene, private scale: number, private depth: number) {
    this.body = useProps(scene)
      ? scene.add.image(0, 0, PROPS_ATLAS.key, FOREST_ART.cart).setOrigin(0.5, 1).setScale(scale).setDepth(depth)
      : scene.add.rectangle(0, 0, 24 * scale, 10 * scale, 0x8d5738).setOrigin(0.5, 1).setDepth(depth);
  }

  /** Cart center x / ground y, facing (1 = handles on the left, pushed rightward). */
  update(x: number, y: number, face: number, frames: string[]) {
    const s = this.scale;
    this.body.setPosition(Math.round(x), Math.round(y));
    // The art has its handles on the right: flip it to push rightward (handles toward the pusher).
    if (this.body instanceof Phaser.GameObjects.Image) this.body.setFlipX(face > 0);
    const key = frames.join();
    if (key !== this.key) {
      this.key = key;
      this.logs.forEach((l) => l.destroy());
      this.logs = useProps(this.scene)
        ? frames.map((fr, i) => this.scene.add.image(0, 0, PROPS_ATLAS.key, fr).setOrigin(0.5, 1).setScale(s).setDepth(this.depth + 0.01 + i * 0.001))
        : [];
    }
    this.logs.forEach((l, i) => l.setPosition(Math.round(x + LOG_SLOTS[i][0] * s * face), Math.round(y + LOG_SLOTS[i][1] * s)));
  }

  /** Where the next log lands (for flying logs). */
  top(): { x: number; y: number } {
    const i = Math.min(this.logs.length, LOG_SLOTS.length - 1);
    return { x: this.body.x + LOG_SLOTS[i][0] * this.scale, y: this.body.y + LOG_SLOTS[i][1] * this.scale };
  }

  setVisible(v: boolean) {
    this.body.setVisible(v);
    this.logs.forEach((l) => l.setVisible(v));
    return this;
  }

  destroy() {
    this.body.destroy();
    this.logs.forEach((l) => l.destroy());
  }
}

/**
 * The Forest cart at home on the path: logs stacked in it and an "n/cap" tag over it. While logs wait
 * to go in with nobody who hauls, a small bar shows the wait; tapping the cart (or the logs) takes
 * BALANCE.forest.tapSkip seconds off it. "Go" sends it whenever it holds a log; full with nobody to push
 * it, "Go" pulses. A ⬆ beside it opens the cart's upgrades. Gone while it's away.
 */
export class HomeCartView {
  private cart: CartSprite;
  private tag: UIText;
  private send: Button;
  private bar: ProgressBar;
  private hit: Phaser.GameObjects.Zone;
  private up: UpgradeTag;
  private shown = '';
  private shownLoad = -1;
  private pulsing = false;
  /** Rest y of the Go button's parts (the pulse hops them). */
  private goY: number[] = [];
  private state!: GameState;

  constructor(private scene: Phaser.Scene, scale: number, hooks: { openUpgrades(): void }) {
    const { cartX, cartY } = FOREST;
    this.cart = new CartSprite(scene, scale, 5.6);
    anchor('forest:cart', this.cart.body);
    this.tag = createText(scene, cartX, cartY - TAG_DY, '', '#ffffff', 8).setOrigin(0.5, 1).setDepth(9);
    this.bar = new ProgressBar(scene, 26, 3);
    this.hit = scene.add.zone(cartX, cartY - 12, 48, 34).setDepth(5.7);
    onTap(this.hit, () => this.tapped());
    this.send = makeButton(scene, cartX - GO_W / 2, cartY + 6, GO_W, 18, 'Go', () => sendCart(this.state), { textSize: 9, tapOnRelease: true });
    this.send.objects.forEach((o) => (o as unknown as Phaser.GameObjects.Components.Depth).setDepth(9));
    anchor('forest:send', this.send.bg);
    this.goY = (this.send.objects as unknown as Phaser.GameObjects.Components.Transform[]).map((o) => o.y);
    this.up = new UpgradeTag(scene, cartX + 28, cartY - 26, 9, hooks.openUpgrades);
    anchor('forest:cartUp', this.up.root);
  }

  /** Top of the load (flying logs land here). */
  landing() {
    return this.cart.top();
  }

  /** Cart tapped: logs go in sooner ("-2s"), or one goes in now. */
  private tapped() {
    const r = tapLoad(this.state);
    if (!r) return;
    count(this.state, 'tap');
    playSfx(r === 'load' ? 'collect' : 'click', r === 'load' ? undefined : { rate: 1.4 });
    if (r === 'skip') skipPop(this.scene, FOREST.cartX, FOREST.cartY - TAG_DY - 8);
    this.hop();
  }

  /** The cart jolts (a log landed in it, or a tap). */
  private hop() {
    const b = this.cart.body;
    if (this.scene.tweens.isTweening(b)) return;
    const y = FOREST.cartY;
    this.scene.tweens.add({ targets: b, y: y - 2, duration: 70, yoyo: true, ease: 'Quad.easeOut', onComplete: () => b.setY(y) });
  }

  update(state: GameState) {
    this.state = state;
    const c = state.cart;
    const home = c.where === 'home' && c.pusher === null;
    const n = cartLoad(state);
    const cap = cartCapacity(state);
    const full = cartFull(state);
    this.cart.setVisible(home);
    this.tag.setVisible(home);
    if (this.hit.input) this.hit.input.enabled = home;
    this.up.setBadge(elementBadge(state, 'cart'));
    const go = home && cartGoShown(state);
    this.send.objects.forEach((o) => (o as unknown as Phaser.GameObjects.Components.Visible).setVisible(go));
    this.send.setEnabled(go);
    // Full and nobody who hauls: it waits for the player, "Go" pulses.
    const pulse = go && full && !haulerAvailable(state);
    if (pulse !== this.pulsing) {
      this.pulsing = pulse;
      // The whole button hops (bg, label) and glows: it waits for the player.
      const objs = this.send.objects as unknown as (Phaser.GameObjects.Components.Transform & Phaser.GameObjects.GameObject)[];
      this.scene.tweens.killTweensOf(objs);
      objs.forEach((o, i) => o.setY(this.goY[i]));
      if (this.send.bg instanceof Phaser.GameObjects.NineSlice || this.send.bg instanceof Phaser.GameObjects.Image) {
        if (pulse) this.send.bg.setTint(0xfff1b0);
        else this.send.bg.clearTint();
      }
      if (pulse) this.scene.tweens.add({ targets: objs, y: '-=3', duration: 260, yoyo: true, repeat: -1, repeatDelay: 240, ease: 'Quad.easeOut' });
    }
    // Wait for the next log (nobody who hauls).
    const left = home && !haulerAvailable(state) ? cartLoadLeft(state) : null;
    const wait = cartLoadTime(state);
    this.bar.update(FOREST.cartX + BAR_DX, FOREST.cartY - 6, left === null ? 0 : 1 - left / wait, left !== null, 9, 'work');
    if (!home) {
      this.shown = '';
      this.shownLoad = -1;
      return;
    }
    this.cart.update(FOREST.cartX, FOREST.cartY, 1, loadFrames(c.load));
    // A log went in: the cart jolts when it lands (after its short flight).
    if (this.shownLoad >= 0 && n > this.shownLoad) this.scene.time.delayedCall(420, () => this.hop());
    this.shownLoad = n;
    const key = `${n}/${cap}/${c.sendNow}`;
    if (key === this.shown) return;
    this.shown = key;
    this.tag.setText(c.sendNow && !full ? `${n}/${cap} going` : `${n}/${cap}`).setColor(full ? '#f2c94c' : '#ffffff');
    const body = this.cart.body;
    // Full: the cart glows gold and its tag hops, waiting for the pusher.
    if (body instanceof Phaser.GameObjects.Image) {
      if (full) body.setTint(0xffe08a);
      else body.clearTint();
    }
    this.scene.tweens.killTweensOf(this.tag);
    this.tag.setY(FOREST.cartY - TAG_DY);
    if (full) this.scene.tweens.add({ targets: this.tag, y: '-=4', duration: 220, yoyo: true, repeat: -1, ease: 'Quad.easeOut' });
    else this.scene.tweens.add({ targets: this.tag, y: '-=2', duration: 90, yoyo: true, ease: 'Quad.easeOut' });
  }
}
