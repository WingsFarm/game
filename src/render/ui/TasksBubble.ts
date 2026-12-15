import Phaser from 'phaser';
import { SCREEN } from '../../config/screens';
import { layoutPoint } from '../resolution';
import { createText, UIText } from '../text';
import { icon as kitIcon, useArt } from './skin';
import { playSfx } from '../../platform/sound';

/** Where the bubble was left (a UI preference, not game state: kept out of the save). */
const STORE_KEY = 'idle-gatherer-tasks-bubble';
const R = 14;
/** Past this much movement a press is a drag, not a tap. */
const DRAG_SLOP = 6;

/**
 * The Tasks entry point: a small round button floating over the game. Drag it anywhere; on release it
 * snaps to the nearer side edge and remembers where it sits. A badge shows how many rewards can be
 * claimed and the bubble hops when a new one comes in. Tap: the Tasks screen.
 */
export class TasksBubble {
  readonly root: Phaser.GameObjects.Container;
  private badge: Phaser.GameObjects.Container;
  private count: UIText;
  private shown = 0;
  private drag: { px: number; py: number; ox: number; oy: number; moved: boolean } | null = null;

  constructor(private scene: Phaser.Scene, private onOpen: () => void, depth = 90) {
    const g = scene.add.graphics();
    // Wooden token: ink rim, oak face, honey highlight, soft shadow under it.
    g.fillStyle(0x21101b, 0.35).fillCircle(0, 2, R + 1);
    g.fillStyle(0x21101b, 1).fillCircle(0, 0, R + 1);
    g.fillStyle(0xa8703c, 1).fillCircle(0, 0, R);
    g.fillStyle(0xd49a5c, 1).fillCircle(-1, -1, R - 3);
    g.fillStyle(0xa8703c, 1).fillCircle(0, 1, R - 4);
    const parts: Phaser.GameObjects.GameObject[] = [g];
    if (useArt(scene)) parts.push(kitIcon(scene, 0, 0, 'icon_trophy'));
    else parts.push(createText(scene, 0, 0, 'T', '#ffffff').setOrigin(0.5, 0.5));
    const dot = scene.add.circle(0, 0, 6, 0xd9452b).setStrokeStyle(1, 0x21101b);
    this.count = createText(scene, 0, 0, '', '#ffffff', 8).setOrigin(0.5, 0.5);
    this.badge = scene.add.container(R - 3, -R + 3, [dot, this.count]).setVisible(false);
    parts.push(this.badge);
    const pos = this.load();
    this.root = scene.add.container(pos.x, pos.y, parts).setDepth(depth).setSize(R * 2 + 6, R * 2 + 6);
    // A container's hit area is measured from its top-left corner (display origin), not its centre.
    this.root.setInteractive(new Phaser.Geom.Circle(this.root.width / 2, this.root.height / 2, R + 4), Phaser.Geom.Circle.Contains);
    this.root.on('pointerdown', (p: Phaser.Input.Pointer) => {
      const pt = layoutPoint(p);
      this.drag = { px: pt.x, py: pt.y, ox: this.root.x, oy: this.root.y, moved: false };
      scene.tweens.killTweensOf(this.root);
      this.root.setScale(0.92);
    });
    scene.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      const d = this.drag;
      if (!d || !p.isDown) return;
      const pt = layoutPoint(p);
      if (!d.moved && Math.hypot(pt.x - d.px, pt.y - d.py) < DRAG_SLOP) return;
      d.moved = true;
      this.root.setPosition(this.clampX(d.ox + pt.x - d.px), this.clampY(d.oy + pt.y - d.py));
    });
    const up = () => {
      const d = this.drag;
      if (!d) return;
      this.drag = null;
      this.root.setScale(1);
      if (!d.moved) {
        this.onOpen();
        return;
      }
      // Snap to the nearer side edge and remember it.
      const side = this.root.x < SCREEN.width / 2 ? -1 : 1;
      scene.tweens.add({ targets: this.root, x: this.edgeX(side), duration: 180, ease: 'Back.easeOut' });
      this.save(side, this.root.y);
    };
    scene.input.on('pointerup', up);
    scene.input.on('pointerupoutside', up);
  }

  /** True while the bubble is being dragged (the HUD's world swipe must not start). */
  get dragging() {
    return !!this.drag;
  }

  /** Over the bubble (layout px)? */
  contains(x: number, y: number) {
    return this.root.visible && Math.hypot(x - this.root.x, y - this.root.y) <= R + 4;
  }

  setVisible(on: boolean) {
    this.root.setVisible(on);
  }

  /** Rewards waiting: badge count, and a little hop when it goes up. */
  setCount(n: number) {
    if (n === this.shown) return;
    const more = n > this.shown;
    this.shown = n;
    this.badge.setVisible(n > 0);
    this.count.setText(n > 9 ? '9+' : String(n));
    if (more && this.root.visible && !this.drag) {
      const y = this.root.y;
      this.scene.tweens.add({ targets: this.root, y: y - 7, duration: 140, yoyo: true, repeat: 1, ease: 'Quad.easeOut', onComplete: () => this.root.setY(y) });
      this.scene.tweens.add({ targets: this.badge, scale: { from: 1.6, to: 1 }, duration: 320, ease: 'Back.easeOut' });
      playSfx('chirp');
    }
  }

  private edgeX(side: number) {
    return side < 0 ? R + 5 : SCREEN.width - R - 5;
  }
  private clampX(x: number) {
    return Phaser.Math.Clamp(x, R + 2, SCREEN.width - R - 2);
  }
  /** Between the top bar and the nav, clear of both. */
  private clampY(y: number) {
    return Phaser.Math.Clamp(y, SCREEN.topBarH + R + 36, SCREEN.nav.y - R - 18);
  }

  private load(): { x: number; y: number } {
    try {
      const v = JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null') as { side: number; y: number } | null;
      if (v && typeof v.y === 'number') return { x: this.edgeX(v.side < 0 ? -1 : 1), y: this.clampY(v.y) };
    } catch {
      // No storage (private mode): default spot.
    }
    return { x: this.edgeX(1), y: this.clampY(SCREEN.topBarH + 120) };
  }

  private save(side: number, y: number) {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({ side, y: Math.round(y) }));
    } catch {
      // Not saved: it still sits there for this session.
    }
  }
}
