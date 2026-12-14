import Phaser from 'phaser';
import { FOREST } from '../../config/layout';
import { TREE_LIST } from '../../config/trees';
import { cartCapacity } from '../../core/stats';
import { cartFull, cartLoad, sendCart } from '../../core/systems/cartSystem';
import { GameState } from '../../core/types';
import { anchor } from '../anchors';
import { createText, UIText } from '../text';
import { Button, makeButton } from '../ui/Button';
import { PROPS_ATLAS, useProps } from '../ui/skin';
import { FOREST_ART, TREE_ART } from '../visuals';

/** The "1/2" tag sits this far left of the cart's center, on the path. */
const TAG_DX = 30;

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
 * The Forest cart at home on the path: logs stacked in it, a "1/2" tag above (gold and bouncing when
 * full), and a "Send now" button while it holds some logs but isn't full (or is held: tutorial). Gone while it's away.
 */
export class HomeCartView {
  private cart: CartSprite;
  private tag: UIText;
  private send: Button;
  private shown = '';

  constructor(private scene: Phaser.Scene, scale: number) {
    const { cartX, cartY } = FOREST;
    this.cart = new CartSprite(scene, scale, 5.6);
    anchor('forest:cart', this.cart.body);
    this.tag = createText(scene, cartX - TAG_DX, cartY - 10, '', '#ffffff', 8).setOrigin(1, 0.5).setDepth(9);
    this.send = makeButton(scene, cartX - 30, cartY + 6, 60, 18, 'Send now', () => sendCart(this.ctxState()), { style: 'secondary', textSize: 8, tapOnRelease: true });
    this.send.objects.forEach((o) => (o as unknown as Phaser.GameObjects.Components.Depth).setDepth(9));
    anchor('forest:send', this.send.bg);
  }

  private state!: GameState;
  private ctxState = () => this.state;

  /** Top of the load (flying logs land here). */
  landing() {
    return this.cart.top();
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
    // Full carts leave on their own, unless held (tutorial: the player sends it).
    const canSend = home && n > 0 && (!full || !!c.hold) && !c.sendNow;
    this.send.objects.forEach((o) => (o as unknown as Phaser.GameObjects.Components.Visible).setVisible(canSend));
    this.send.setEnabled(canSend);
    if (!home) {
      this.shown = '';
      return;
    }
    this.cart.update(FOREST.cartX, FOREST.cartY, 1, loadFrames(c.load));
    const key = `${n}/${cap}/${c.sendNow}`;
    if (key === this.shown) return;
    this.shown = key;
    this.tag.setText(c.sendNow && !full ? `${n}/${cap} sending` : `${n}/${cap}`).setColor(full ? '#f2c94c' : '#ffffff');
    const body = this.cart.body;
    // Full: the cart glows gold and its tag hops, waiting for the pusher.
    if (body instanceof Phaser.GameObjects.Image) {
      if (full) body.setTint(0xffe08a);
      else body.clearTint();
    }
    this.scene.tweens.killTweensOf(this.tag);
    this.tag.setY(FOREST.cartY - 10);
    if (full) this.scene.tweens.add({ targets: this.tag, y: '-=4', duration: 220, yoyo: true, repeat: -1, ease: 'Quad.easeOut' });
    else this.scene.tweens.add({ targets: this.tag, y: '-=2', duration: 90, yoyo: true, ease: 'Quad.easeOut' });
  }
}
