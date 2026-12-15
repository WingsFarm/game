import Phaser from 'phaser';
import { SCREEN } from '../config/screens';
import { restartTutorial } from '../core/tutorial';
import { NOTIF_CATEGORIES, NOTIF_MASTER_KEY, notifKey, NotifType } from '../config/notifications';
import { NOTIF_LIVE, notifAsked, notifMasterOn, notifTypeOn } from '../core/notifications';
import { notifications } from '../platform/notifications';
import { GameContext, getContext } from '../GameContext';
import { audio, AudioSettings, readAudioSettings } from '../platform/audio/AudioService';
import { playSfx } from '../platform/sound';
import { layoutCamera } from '../render/resolution';
import { createText } from '../render/text';
import { Button, makeButton } from '../render/ui/Button';
import { nine, PAPER_TEXT, useArt } from '../render/ui/skin';
import { COLORS } from '../render/visuals';

const W = SCREEN.width;
const STEPS = 10;

/**
 * Settings popup over everything (opened from the gear in the top bar): Music and Sound effects, each
 * with a volume in 10% steps and an on/off switch (saved in GameState.meta.settings with the game),
 * and Restart tutorial.
 */
export class SettingsScene extends Phaser.Scene {
  private ctx!: GameContext;
  private art = false;
  private notifRows: { type: NotifType | null; toggle: Button }[] = [];
  private notifNote: ReturnType<typeof createText> | null = null;
  private rows: { bars: Phaser.GameObjects.Rectangle[]; pct: ReturnType<typeof createText>; toggle: Button; key: 'music' | 'sfx' }[] = [];

  constructor() {
    super('Settings');
  }

  create(data?: { page?: 'notifs' }) {
    layoutCamera(this.cameras.main, { y: 0, h: SCREEN.height });
    this.ctx = getContext(this);
    this.art = useArt(this);
    this.rows = [];
    this.notifRows = [];
    if (data?.page === 'notifs') return this.buildNotifs();
    const H = SCREEN.height;
    // Dim + swallow taps; tapping outside closes. Only a tap that also started here: the gear opens
    // Settings on pointerdown, and that same press's pointerup must not close it again.
    let downHere = false;
    this.add
      .rectangle(0, 0, W, H, 0x000000, 0.55)
      .setOrigin(0, 0)
      .setInteractive()
      .on('pointerdown', () => (downHere = true))
      .on('pointerout', () => (downHere = false))
      .on('pointerup', () => {
        if (downHere) this.close();
        downHere = false;
      });
    const pw = 300;
    const ph = 240;
    const x = (W - pw) / 2;
    const y = Math.round((H - ph) / 2);
    const card = this.art ? nine(this, x, y, pw, ph, 'ui_panel_popup') : this.add.rectangle(x, y, pw, ph, COLORS.uiChip).setOrigin(0, 0);
    card.setInteractive(); // taps on the card don't close
    const ink = this.art ? PAPER_TEXT : { title: '#ffffff', body: COLORS.muted, highlight: '#f2c94c' };
    createText(this, W / 2, y + 20, 'Settings', ink.title).setOrigin(0.5, 0.5);
    this.row(x, y + 44, 'Music', 'music');
    this.row(x, y + 98, 'Sound effects', 'sfx');
    makeButton(this, W / 2 - 134, y + 152, 128, 22, 'Notifications', () => this.scene.restart({ page: 'notifs' }), { style: 'secondary', textSize: 8 });
    makeButton(this, W / 2 + 6, y + 152, 128, 22, 'Restart tutorial', () => {
      restartTutorial(this.ctx.state, Date.now());
      this.ctx.save();
      this.close();
    }, { style: 'secondary', textSize: 8 });
    createText(this, W / 2, y + ph - 50, 'Sound follows your device: silent mode mutes it', ink.body, 8).setOrigin(0.5, 0.5);
    makeButton(this, W / 2 - 50, y + ph - 36, 100, 22, 'Close', () => this.close(), { style: 'secondary', textSize: 8 });
    this.refresh();
  }

  private get settings(): AudioSettings {
    return readAudioSettings(this.ctx.state.meta.settings);
  }

  private save(next: AudioSettings) {
    const s = this.ctx.state.meta.settings;
    s.musicVolume = next.musicVolume;
    s.sfxVolume = next.sfxVolume;
    s.musicMuted = next.musicMuted;
    s.sfxMuted = next.sfxMuted;
    audio.apply(next);
    this.ctx.save();
    this.refresh();
  }

  /** Label, on/off switch, then [-] ten-step bar [+] and the percentage. */
  private row(x: number, y: number, label: string, key: 'music' | 'sfx') {
    const ink = this.art ? PAPER_TEXT : { title: '#ffffff', body: COLORS.muted };
    createText(this, x + 20, y + 10, label, ink.title).setOrigin(0, 0.5);
    const toggle = makeButton(this, x + 300 - 84, y, 64, 20, 'On', () => {
      const s = this.settings;
      if (key === 'music') s.musicMuted = !s.musicMuted;
      else s.sfxMuted = !s.sfxMuted;
      this.save(s);
    }, { style: 'primary', textSize: 8 });
    const step = (d: number) => {
      const s = this.settings;
      const k = key === 'music' ? 'musicVolume' : 'sfxVolume';
      s[k] = Math.round(Math.min(1, Math.max(0, s[k] + d / STEPS)) * STEPS) / STEPS;
      if (key === 'music') s.musicMuted = false;
      else s.sfxMuted = false;
      this.save(s);
      if (key === 'sfx') playSfx('coin');
    };
    makeButton(this, x + 20, y + 24, 26, 20, '-', () => step(-1), { style: 'secondary' });
    const bars: Phaser.GameObjects.Rectangle[] = [];
    for (let i = 0; i < STEPS; i++) {
      const b = this.add.rectangle(x + 54 + i * 15, y + 34, 12, 12, 0x3e6e34).setStrokeStyle(1, 0x21101b);
      b.setInteractive({ useHandCursor: true }).on('pointerup', () => step(i + 1 - Math.round((key === 'music' ? this.settings.musicVolume : this.settings.sfxVolume) * STEPS)));
      bars.push(b);
    }
    makeButton(this, x + 54 + STEPS * 15 + 2, y + 24, 26, 20, '+', () => step(1), { style: 'secondary' });
    const pct = createText(this, x + 300 - 20, y + 34, '', ink.body, 8).setOrigin(1, 0.5);
    this.rows.push({ bars, pct, toggle, key });
  }

  private refresh() {
    const s = this.settings;
    for (const r of this.rows) {
      const vol = r.key === 'music' ? s.musicVolume : s.sfxVolume;
      const muted = r.key === 'music' ? s.musicMuted : s.sfxMuted;
      const on = Math.round(vol * STEPS);
      r.bars.forEach((b, i) => b.setFillStyle(i < on ? (muted ? 0xa59e98 : 0x6aa84f) : 0xe2c58f));
      r.pct.setText(muted ? 'Off' : `${Math.round(vol * 100)}%`);
      r.toggle.label.setText(muted ? 'Off' : 'On');
      r.toggle.setStyle(muted ? 'secondary' : 'primary');
    }
  }

  // --- Notifications page ------------------------------------------------------------------

  /** Master switch, one switch per category, and what the device allows. */
  private buildNotifs() {
    const H = SCREEN.height;
    this.add.rectangle(0, 0, W, H, 0x000000, 0.55).setOrigin(0, 0).setInteractive();
    const pw = 300;
    const ph = 124 + NOTIF_LIVE.length * 26;
    const x = (W - pw) / 2;
    const y = Math.round((H - ph) / 2);
    (this.art ? nine(this, x, y, pw, ph, 'ui_panel_popup') : this.add.rectangle(x, y, pw, ph, COLORS.uiChip).setOrigin(0, 0)).setInteractive();
    const ink = this.art ? PAPER_TEXT : { title: '#ffffff', body: COLORS.muted };
    createText(this, W / 2, y + 20, 'Notifications', ink.title).setOrigin(0.5, 0.5);
    this.notifRow(x, y + 38, 'Notifications', null);
    NOTIF_LIVE.forEach((type, i) => this.notifRow(x, y + 66 + i * 26, NOTIF_CATEGORIES[type].label, type));
    this.notifNote = createText(this, W / 2, y + ph - 48, '', ink.body, 8).setOrigin(0.5, 0.5);
    makeButton(this, W / 2 - 50, y + ph - 34, 100, 22, 'Back', () => this.scene.restart(), { style: 'secondary', textSize: 8 });
    this.refreshNotifs();
    // The permission may have changed in the device settings.
    void notifications.refresh().then(() => this.scene.isActive() && this.refreshNotifs());
  }

  private notifRow(x: number, y: number, label: string, type: NotifType | null) {
    const ink = this.art ? PAPER_TEXT : { title: '#ffffff', body: COLORS.muted };
    createText(this, x + (type ? 32 : 20), y + 10, label, type ? ink.body : ink.title, type ? 8 : undefined).setOrigin(0, 0.5);
    const toggle = makeButton(this, x + 300 - 84, y, 64, 20, 'On', () => void this.toggleNotif(type), { style: 'primary', textSize: 8 });
    this.notifRows.push({ type, toggle });
  }

  private async toggleNotif(type: NotifType | null) {
    const s = this.ctx.state.meta.settings;
    const key = type ? notifKey(type) : NOTIF_MASTER_KEY;
    const turningOn = s[key] === false || (!type && notifications.permission !== 'granted');
    s[key] = turningOn;
    // Turning the master switch on asks the device first (if it still can).
    if (!type && turningOn && notifications.permission === 'prompt') {
      const r = await notifications.requestPermission();
      notifAsked(this.ctx.state, r === 'granted' ? 'granted' : 'denied');
    }
    this.ctx.save();
    if (this.scene.isActive()) this.refreshNotifs();
  }

  private refreshNotifs() {
    const s = this.ctx.state.meta.settings;
    const allowed = notifications.supported && notifications.permission === 'granted';
    const master = notifMasterOn(s) && allowed;
    for (const r of this.notifRows) {
      const on = r.type ? master && notifTypeOn(s, r.type) : master;
      r.toggle.label.setText(on ? 'On' : 'Off');
      r.toggle.setStyle(on ? 'primary' : 'secondary');
      if (r.type) r.toggle.setEnabled(master);
    }
    this.notifNote?.setText(
      !notifications.supported
        ? 'Not available on this device'
        : notifications.permission === 'denied'
          ? 'Blocked: allow them in your device settings'
          : 'At most 2 a day, never 22:00-08:00',
    );
  }

  private close() {
    this.scene.stop();
  }
}
