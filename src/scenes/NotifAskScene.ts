import Phaser from 'phaser';
import { SCREEN } from '../config/screens';
import { notifAsked } from '../core/notifications';
import { GameContext, getContext } from '../GameContext';
import { notifications } from '../platform/notifications';
import { CHAR_ORIGIN_Y, charAnimKey, charTexture, OWNER_SPEC, useChars } from '../render/characters';
import { layoutCamera } from '../render/resolution';
import { createText } from '../render/text';
import { makeButton } from '../render/ui/Button';
import { PAPER_TEXT, panel, useArt } from '../render/ui/skin';
import { COLORS } from '../render/visuals';

const W = SCREEN.width;

/** What the owner says before the system prompt (Timber font: ASCII only). */
const LINES = ['Want a heads-up when your', 'warehouse is full, or the', 'Giant Tree is about to fall?', '', 'No more than 2 a day,', 'and never at night.'];

/**
 * The in-game offer before the system notification prompt (HudScene launches it once, at a natural
 * moment: core/notifications.ts notifAskDue). "Sure!" asks the system; "Not now" doesn't ask again
 * (Settings can still turn notifications on).
 */
export class NotifAskScene extends Phaser.Scene {
  private ctx!: GameContext;

  constructor() {
    super('NotifAsk');
  }

  create() {
    layoutCamera(this.cameras.main, { y: 0, h: SCREEN.height });
    this.ctx = getContext(this);
    const art = useArt(this);
    const ink = art ? PAPER_TEXT : { title: '#ffffff', body: COLORS.muted };
    const H = SCREEN.height;
    this.add.rectangle(0, 0, W, H, 0x000000, 0.55).setOrigin(0, 0).setInteractive();
    const pw = 290;
    const ph = 52 + LINES.length * 12 + 38;
    const x = (W - pw) / 2;
    const y = Math.round((H - ph) / 2);
    panel(this, x, y, pw, ph, 'popup').setInteractive();
    // The owner, waving from the left of the card.
    if (useChars(this)) {
      const tex = charTexture(this, OWNER_SPEC);
      const owner = this.add.sprite(x + 36, y + 70, tex, 0).setOrigin(0.5, CHAR_ORIGIN_Y).setScale(2);
      const idle = charAnimKey(tex, 'idle');
      if (this.anims.exists(idle)) owner.play(idle);
    }
    const tx = x + 70;
    createText(this, tx, y + 14, 'A quick word', ink.title).setOrigin(0, 0);
    LINES.forEach((l, i) => createText(this, tx, y + 36 + i * 12, l, ink.body, 8).setOrigin(0, 0));
    const by = y + ph - 34;
    const yes = makeButton(this, W / 2 + 4, by, 96, 24, 'Sure!', async () => {
      yes.setEnabled(false);
      no.setEnabled(false);
      const result = await notifications.requestPermission();
      notifAsked(this.ctx.state, result === 'granted' ? 'granted' : 'denied');
      this.ctx.save();
      this.scene.stop();
    });
    const no = makeButton(this, W / 2 - 100, by, 96, 24, 'Not now', () => {
      notifAsked(this.ctx.state, 'later');
      this.ctx.save();
      this.scene.stop();
    }, { style: 'secondary' });
  }
}
