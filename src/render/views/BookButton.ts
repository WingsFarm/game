import Phaser from 'phaser';
import { collectionBadge, collectionOpen } from '../../core/collection';
import { GameState } from '../../core/types';
import { bookIcon } from '../collectionArt';
import { createText, UIText } from '../text';
import { onTap } from '../ui/input';

const R = 14;

/** The Collection Book on Base: a round wooden token like the Tasks bubble, with a count of what's new or to claim. */
export class BookButton {
  readonly root: Phaser.GameObjects.Container;
  private badge: Phaser.GameObjects.Container;
  private count: UIText;
  private shown = 0;
  private next = 0;

  constructor(private scene: Phaser.Scene, x: number, y: number, depth: number, onOpen: () => void) {
    const g = scene.add.graphics();
    g.fillStyle(0x21101b, 0.35).fillCircle(0, 2, R + 1);
    g.fillStyle(0x21101b, 1).fillCircle(0, 0, R + 1);
    g.fillStyle(0xa8703c, 1).fillCircle(0, 0, R);
    g.fillStyle(0xd49a5c, 1).fillCircle(-1, -1, R - 3);
    g.fillStyle(0xa8703c, 1).fillCircle(0, 1, R - 4);
    this.count = createText(scene, 0, 0, '', '#ffffff', 8).setOrigin(0.5, 0.5);
    this.badge = scene.add.container(R - 3, -R + 3, [scene.add.circle(0, 0, 6, 0xd9452b).setStrokeStyle(1, 0x21101b), this.count]).setVisible(false);
    const zone = scene.add.zone(0, 0, R * 2 + 10, R * 2 + 10);
    this.root = scene.add.container(x, y, [g, bookIcon(scene, 0, 0), this.badge, zone]).setDepth(depth).setVisible(false);
    onTap(zone, () => this.root.visible && onOpen());
  }

  update(state: GameState) {
    if (this.scene.time.now < this.next) return;
    this.next = this.scene.time.now + 500;
    this.root.setVisible(collectionOpen(state));
    const n = collectionBadge(state);
    if (n === this.shown) return;
    if (n > this.shown) this.scene.tweens.add({ targets: this.root, scale: { from: 1.25, to: 1 }, duration: 320, ease: 'Back.easeOut' });
    this.shown = n;
    this.badge.setVisible(n > 0);
    this.count.setText(n > 9 ? '9+' : String(n));
  }
}
