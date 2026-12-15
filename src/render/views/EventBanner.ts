import Phaser from 'phaser';
import { gameNow } from '../../core/clock';
import { currentEvent, eventAlert } from '../../core/timedEvents';
import { GameState } from '../../core/types';
import { anyIcon } from '../eventArt';
import { createText, UIText } from '../text';
import { makeAlertDot } from '../ui/alertDot';
import { Card, formatLeft } from './DailyCards';

/** The timed event on Base: name and time left, a red dot when there is something to do. Tap -> event. */
export class EventBanner extends Card {
  private title: UIText;
  private time: UIText;
  private dot: Phaser.GameObjects.Container;
  private art: Phaser.GameObjects.Image | null = null;
  private artId = '';

  constructor(scene: Phaser.Scene, private x: number, private y: number, w: number, onPress: () => void) {
    super(scene, x, y, w, 24, onPress);
    this.title = createText(scene, x + 26, y + 11, '', this.ink.title, 8).setOrigin(0, 0.5).setDepth(11);
    this.time = createText(scene, x + w - 10, y + 11, '', this.ink.body, 8).setOrigin(1, 0.5).setDepth(11);
    this.parts.push(this.title, this.time);
    this.dot = makeAlertDot(scene, x + w - 3, y + 2, 12);
  }

  update(state: GameState) {
    const now = gameNow();
    const w = state.meta.tutorial.done ? currentEvent(state, now) : null;
    this.show(!!w);
    this.dot.setVisible(!!w && eventAlert(state, w));
    this.art?.setVisible(!!w);
    if (!w) return;
    if (this.artId !== w.def.currency.icon) {
      this.art?.destroy();
      this.artId = w.def.currency.icon;
      this.art = anyIcon(this.scene, this.x + 14, this.y + 11, this.artId)?.setDepth(11) ?? null;
    }
    this.title.setText(w.def.name);
    this.time.setText(w.phase === 'live' ? `${formatLeft((w.end - now) / 1000)} left` : 'Over: spend your last ones');
  }
}
