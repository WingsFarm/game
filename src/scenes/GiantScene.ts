import Phaser from 'phaser';
import { BALANCE } from '../config/balance';
import { GIANT_BY_ID, GiantDef } from '../config/giantTrees';
import { RECIPE_BY_ID } from '../config/recipes';
import { RESOURCE_BY_ID } from '../config/resources';
import { SCREEN } from '../config/screens';
import { TREES } from '../config/trees';
import { MAP_SCALE } from '../config/layout';
import { emitGameEvent } from '../core/events';
import { changeRole } from '../core/GameState';
import { crewCount, crewDps, crewSlots, currentGiant, formatBig, giantPlayable, giantEta, nextGiant, startGiantBoost, tapGiant } from '../core/giant';
import { WorkerState } from '../core/types';
import { ads } from '../platform/ads';
import { daylight, skyBand } from '../render/daylight';
import { createText, UIText } from '../render/text';
import { Button, makeButton } from '../render/ui/Button';
import { GIANT_ATLAS, icon, MAP_ATLAS, nine, PAPER_TEXT, useArt, useGiantArt, useMapArt } from '../render/ui/skin';
import { resourceIcon } from '../render/ui/rows';
import { WorkerSpot } from '../render/views/WorkerView';
import { COLORS, TREE_ART } from '../render/visuals';
import { ScreenScene } from './ScreenScene';

const W = SCREEN.width;
const GROUND = 476;
const TREE_X = 180;
const SKY_BANDS = 10;
/** Where crew workers stand around the trunk. */
const CREW_X = [124, 236, 100, 260, 76, 284, 148, 212];
/** Falling leaf color per giant. */
const LEAF: Record<string, number> = { oak: 0x6aa84f, birch: 0xa3c55a, cherry: 0xf7cab0, maple: 0xcd6726, bolt: 0xbec0c6, slime: 0xa3c55a };

const fmtTime = (s: number) => {
  if (!isFinite(s)) return '--';
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h >= 48) return `${Math.round(h / 24)}d`;
  if (h > 0) return `${h}h ${m}m`;
  return m > 0 ? `${m}m ${Math.floor(s % 60)}s` : `${Math.ceil(s)}s`;
};

/**
 * The Giant Tree screen: the standing giant filling the screen, HP / DPS / time to fell, the crew
 * chopping at its base (assign with + / -), tap damage with floating numbers, damage stages, a
 * preview of what it unlocks and the next giant as a silhouette. When it falls: the fall, a
 * celebration listing the unlocks, then the next giant grows in.
 */
export class GiantScene extends ScreenScene {
  private art = false;
  private kit = false;
  private bands: Phaser.GameObjects.Rectangle[] = [];
  private tree!: Phaser.GameObjects.Image | Phaser.GameObjects.Rectangle;
  private damage: Phaser.GameObjects.Image | null = null;
  private next: Phaser.GameObjects.Image | null = null;
  private nextLabel!: UIText;
  private hpFill!: Phaser.GameObjects.Rectangle;
  private nameText!: UIText;
  private hpText!: UIText;
  private dpsText!: UIText;
  private unlockText!: UIText;
  private unlockIcons: Phaser.GameObjects.GameObject[] = [];
  private crewText!: UIText;
  private crewMinus!: Button;
  private crewPlus!: Button;
  private boostBtn!: Button;
  private shownIndex = -1;
  private lastHp = 0;
  private numberTimer = 0;
  private pendingCrew = 0;
  private leafTimer = 0;
  private falling = false;
  private modal: Phaser.GameObjects.GameObject[] = [];
  private session = { crew: 0, tap: 0 };

  constructor() {
    super('giant');
  }

  protected build() {
    this.art = useArt(this);
    this.kit = useGiantArt(this);
    this.bands = [];
    this.unlockIcons = [];
    this.modal = [];
    this.shownIndex = -1;
    this.falling = false;
    this.session = { crew: 0, tap: 0 };
    this.lastHp = this.ctx.state.giant.hp;
    this.buildBackdrop();
    this.buildTree();
    this.buildCards();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      // Analytics: damage dealt while this screen was open, by source.
      for (const source of ['crew', 'tap'] as const) {
        if (this.session[source] > 0) emitGameEvent('giant_damage_session', { damage: Math.round(this.session[source]), source });
      }
    });
  }

  protected workerSpot(w: WorkerState, i: number): WorkerSpot | null {
    if (w.at !== 'giant') return null;
    const x = CREW_X[i % CREW_X.length];
    return { x, y: GROUND + 14, face: x < TREE_X ? 1 : -1 };
  }

  protected entrySpot() {
    return { x: W - 6, y: GROUND + 14 };
  }

  // --- Static --------------------------------------------------------------------------------------

  private buildBackdrop() {
    const top = this.viewTop();
    const n = SKY_BANDS;
    const h = Math.ceil((GROUND - top) / n);
    for (let i = 0; i < n; i++) this.bands.push(this.add.rectangle(0, top + i * h, W, h + 1, 0x8ec5e8).setOrigin(0, 0).setDepth(-10));
    if (useMapArt(this)) {
      const S = MAP_SCALE;
      this.add.tileSprite(-30, GROUND - 40, Math.ceil((W + 30) / S), 44, MAP_ATLAS.key, 'map_mountains').setOrigin(0, 1).setScale(S).setDepth(-9).setTint(0xd8e6f0);
      this.add.tileSprite(0, GROUND - 10, Math.ceil(W / S), 22, MAP_ATLAS.key, 'map_hills_far').setOrigin(0, 1).setScale(S).setDepth(-8).setTint(0xb8cfe0);
      this.add.tileSprite(-20, GROUND + 2, Math.ceil((W + 20) / S), 26, MAP_ATLAS.key, 'map_hills_near').setOrigin(0, 1).setScale(S).setDepth(-7);
      this.add.tileSprite(0, GROUND - 4, Math.ceil(W / S), 10, MAP_ATLAS.key, 'map_grass').setOrigin(0, 0).setScale(S).setDepth(-2);
      this.add.tileSprite(0, GROUND + 9, Math.ceil(W / S), Math.ceil((SCREEN.view.h) / S), MAP_ATLAS.key, 'map_soil').setOrigin(0, 0).setScale(S).setDepth(-2);
    } else {
      this.add.rectangle(0, GROUND, W, 200, COLORS.dirt).setOrigin(0, 0).setDepth(-2);
    }
  }

  private buildTree() {
    // The next giant: a dark silhouette behind, to the right.
    if (this.kit) {
      this.next = this.add.image(318, GROUND, GIANT_ATLAS.key, 'giant_mystery').setOrigin(0.5, 1).setScale(2 / 3).setDepth(-3).setTint(0x1d2030).setAlpha(0.9);
      this.tree = this.add.image(TREE_X, GROUND + 4, GIANT_ATLAS.key, 'giant_oak').setOrigin(0.5, 1).setScale(2).setDepth(1);
      this.damage = this.add.image(TREE_X, GROUND + 4, GIANT_ATLAS.key, 'giant_damage_1').setOrigin(0.5, 1).setScale(2).setDepth(1.1).setVisible(false);
    } else {
      this.tree = this.add.rectangle(TREE_X, GROUND, 60, 400, 0x6b4426).setOrigin(0.5, 1).setDepth(1);
    }
    this.nextLabel = createText(this, 312, GROUND - 200, '', '#f3e2bd', 8).setOrigin(0.5, 1).setDepth(-2.5);
    // Tap the giant: trunk and crown.
    this.add.zone(TREE_X - 150, GROUND - 540, 300, 540).setOrigin(0, 0).setDepth(2).setInteractive().on('pointerdown', (p: Phaser.Input.Pointer) => this.tap(p));
  }

  private buildCards() {
    const art = this.art;
    const ink = art ? PAPER_TEXT : { title: '#ffffff', body: COLORS.muted, highlight: '#f2c94c' };
    const top = this.viewTop() + 34; // under the HUD's building title bar
    // HP card.
    if (art) nine(this, 6, top, W - 12, 56, 'ui_panel_popup').setDepth(10);
    else this.add.rectangle(6, top, W - 12, 56, COLORS.uiChip).setOrigin(0, 0).setDepth(10);
    if (art) icon(this, 22, top + 15, 'icon_giant').setDepth(11);
    this.nameText = createText(this, 36, top + 15, '', ink.title).setOrigin(0, 0.5).setDepth(11);
    this.hpText = createText(this, W - 16, top + 15, '', ink.body, 8).setOrigin(1, 0.5).setDepth(11);
    this.add.rectangle(16, top + 27, W - 32, 8, 0x21101b).setOrigin(0, 0).setDepth(11);
    this.hpFill = this.add.rectangle(17, top + 28, W - 34, 6, 0x6aa84f).setOrigin(0, 0).setDepth(11);
    this.dpsText = createText(this, W / 2, top + 45, '', ink.highlight, 8).setOrigin(0.5, 0.5).setDepth(11);
    // Unlock preview, left under the HP card.
    const uy = top + 62;
    if (art) nine(this, 6, uy, 170, 46, 'ui_panel_popup').setDepth(10);
    else this.add.rectangle(6, uy, 170, 46, COLORS.uiChip).setOrigin(0, 0).setDepth(10);
    this.unlockText = createText(this, 14, uy + 12, '', ink.title, 8).setOrigin(0, 0.5).setDepth(11);
    // Crew + boost card at the bottom.
    const by = GROUND + 30;
    if (art) nine(this, 6, by, W - 12, 46, 'ui_panel_popup').setDepth(10);
    else this.add.rectangle(6, by, W - 12, 46, COLORS.uiChip).setOrigin(0, 0).setDepth(10);
    if (art) icon(this, 22, by + 23, 'icon_nav_workers').setDepth(11);
    this.crewText = createText(this, 36, by + 16, '', ink.title).setOrigin(0, 0.5).setDepth(11);
    createText(this, 36, by + 31, 'Crew leave other work', ink.body, 8).setOrigin(0, 0.5).setDepth(11);
    const depth = (b: Button) => b.objects.forEach((o) => (o as unknown as Phaser.GameObjects.Components.Depth).setDepth(11));
    this.crewMinus = makeButton(this, 168, by + 12, 26, 22, '-', () => this.setCrew(-1), { style: 'secondary' });
    this.crewPlus = makeButton(this, 198, by + 12, 26, 22, '+', () => this.setCrew(1), { style: 'primary' });
    this.boostBtn = makeButton(this, 232, by + 12, 112, 22, 'x2 for 1h', () => this.adBoost(), { style: 'secondary', icon: 'icon_ad', iconPos: 'left', textSize: 8 });
    [this.crewMinus, this.crewPlus, this.boostBtn].forEach(depth);
  }

  // --- Actions -------------------------------------------------------------------------------------

  private tap(p: Phaser.Input.Pointer) {
    if (this.falling || this.modal.length) return;
    const s = this.ctx.state;
    const hit = tapGiant(s);
    if (!hit) return;
    this.session.tap += hit.amount;
    this.lastHp = s.giant.hp;
    const wp = this.cameras.main.getWorldPoint(p.x, p.y);
    this.floatNumber(wp.x, wp.y, hit.amount, hit.crit);
    if (this.tree instanceof Phaser.GameObjects.Image) {
      this.tweens.add({ targets: this.tree, angle: { from: -0.6, to: 0.6 }, duration: 50, yoyo: true, onComplete: () => (this.tree as Phaser.GameObjects.Image).setAngle(0) });
    }
    this.leaves(2);
  }

  private setCrew(delta: number) {
    const s = this.ctx.state;
    if (changeRole(s, 'giant', delta)) {
      this.ctx.save();
      this.pendingCrew = crewCount(s);
      emitGameEvent('crew_assigned', { count: this.pendingCrew });
    }
  }

  private async adBoost() {
    if (this.ctx.state.giant.boost > 0) return;
    this.boostBtn.setEnabled(false);
    const ok = await ads.showRewarded('giant_boost');
    if (ok) {
      startGiantBoost(this.ctx.state, BALANCE.giant.boost.adSeconds);
      this.ctx.save();
    }
  }

  // --- Per frame -----------------------------------------------------------------------------------

  protected refresh() {
    const s = this.ctx.state;
    const dt = Math.min(0.1, this.game.loop.delta / 1000);
    const l = daylight(s.day);
    this.bands.forEach((b, i) => b.setFillStyle(skyBand(Math.round((i / (SKY_BANDS - 1)) * 11), 12, l)));

    if (s.giant.celebrate && !this.falling) return this.fall(s.giant.celebrate);
    if (this.falling) return;
    const g = currentGiant(s);
    if (this.shownIndex !== s.giant.index) this.showGiant(g);

    // HP card.
    const playable = giantPlayable(s);
    const frac = playable ? Math.max(0, s.giant.hp / g.hp) : 1;
    this.hpFill.width = Math.max(0, (W - 34) * frac);
    this.hpFill.setFillStyle(frac > 0.5 ? 0x6aa84f : frac > 0.25 ? 0xefc65a : 0xc4413a);
    this.hpText.setText(playable ? `${formatBig(s.giant.hp)} / ${formatBig(g.hp)}` : 'Coming soon');
    const dps = crewDps(s);
    const boost = s.giant.boost > 0 ? `  ·  x2 ${fmtTime(s.giant.boost)}` : '';
    this.dpsText.setText(!playable ? g.hint : dps > 0 ? `${dps.toFixed(1)} DPS  ·  ~${fmtTime(giantEta(s))} to fell${boost}` : `No crew yet: assign workers below${boost}`);
    // Damage stages: chop notch + cracks at 75 / 50 / 25 % HP.
    const stage = frac <= 0.25 ? 3 : frac <= 0.5 ? 2 : frac <= 0.75 ? 1 : 0;
    this.damage?.setVisible(playable && stage > 0);
    if (stage > 0) this.damage?.setFrame(`giant_damage_${stage}`);

    // Crew card.
    const crew = crewCount(s);
    const slots = crewSlots(s);
    this.crewText.setText(`Crew ${crew}/${slots}`);
    this.crewMinus.setEnabled(crew > 0);
    this.crewPlus.setEnabled(playable && crew < slots && s.workers.length > Object.values(s.roles).reduce((a, b) => a + b, 0));
    this.boostBtn.setEnabled(playable && s.giant.boost <= 0);
    this.boostBtn.label.setText(s.giant.boost > 0 ? `x2 ${fmtTime(s.giant.boost)}` : 'x2 for 1h');

    // Crew damage numbers (once a second) and falling leaves.
    const lost = this.lastHp - s.giant.hp;
    this.numberTimer += dt;
    if (this.numberTimer >= 1 && lost > 0) {
      this.numberTimer = 0;
      this.session.crew += lost;
      this.lastHp = s.giant.hp;
      this.floatNumber(TREE_X - 40 + Math.random() * 80, GROUND - 90 - Math.random() * 60, lost, false);
    } else if (lost <= 0) this.lastHp = s.giant.hp;
    this.leafTimer -= dt;
    if (playable && this.leafTimer <= 0) {
      this.leafTimer = 0.25 + frac * 1.2;
      this.leaves(1);
    }
  }

  /** Set the sprites and cards for a (new) standing giant. */
  private showGiant(g: GiantDef) {
    const s = this.ctx.state;
    this.shownIndex = s.giant.index;
    this.lastHp = s.giant.hp;
    const playable = giantPlayable(s);
    if (this.tree instanceof Phaser.GameObjects.Image) this.tree.setFrame(g.art).setAngle(0).setScale(2).setTint(playable ? 0xffffff : 0x2a2e40);
    this.nameText.setText(g.name);
    const n = nextGiant(s);
    this.next?.setVisible(!!n).setFrame(n ? n.art : 'giant_mystery');
    this.nextLabel.setText(n ? `?\nNext: ${n.name}` : '');
    // Unlock preview: the species, its recipes' products, diamonds.
    this.unlockIcons.forEach((o) => o.destroy());
    this.unlockIcons = [];
    this.unlockText.setText(playable ? 'When it falls you unlock:' : 'Still growing...');
    if (!playable) return;
    const uy = this.viewTop() + 34 + 62 + 30;
    const items: string[] = [];
    if (TREE_ART[g.tree]) items.push(TREE_ART[g.tree].icon);
    for (const r of g.unlocks.recipes) {
      const out = Object.keys(RECIPE_BY_ID[r]?.output ?? {})[0];
      const ic = out ? resourceIcon(out) : null;
      if (ic && !items.includes(ic)) items.push(ic);
    }
    items.slice(0, 7).forEach((ic, k) => {
      if (this.art) this.unlockIcons.push(icon(this, 20 + k * 20, uy, ic).setDepth(11));
    });
    this.unlockIcons.push(createText(this, 166, uy, `+${g.unlocks.diamonds}`, this.art ? PAPER_TEXT.highlight : '#f2c94c', 8).setOrigin(1, 0.5).setDepth(11));
    emitGameEvent('giant_unlock_viewed', { id: g.id, where: 'preview' });
  }

  // --- Effects -------------------------------------------------------------------------------------

  private floatNumber(x: number, y: number, amount: number, crit: boolean) {
    const n = amount < 10 ? amount.toFixed(1) : formatBig(amount);
    const t = createText(this, x, y, `${crit ? 'CRIT ' : ''}-${n}`, crit ? '#cd6726' : '#ffffff', crit ? undefined : 8).setOrigin(0.5, 0.5).setDepth(20);
    this.tweens.add({ targets: t, y: y - 34, alpha: 0, duration: 900, ease: 'Sine.easeOut', onComplete: () => t.destroy() });
  }

  private leaves(n: number) {
    const s = this.ctx.state;
    const color = LEAF[currentGiant(s).id] ?? 0x6aa84f;
    for (let i = 0; i < n; i++) {
      const x = TREE_X - 120 + Math.random() * 240;
      const y = GROUND - 420 + Math.random() * 160;
      const leaf = this.add.rectangle(x, y, 3, 2, color).setDepth(3);
      this.tweens.add({
        targets: leaf,
        x: x + (Math.random() - 0.3) * 60,
        y: GROUND + Math.random() * 10,
        angle: 360 * (Math.random() > 0.5 ? 1 : -1),
        duration: 2200 + Math.random() * 1500,
        ease: 'Sine.easeIn',
        onComplete: () => leaf.destroy(),
      });
    }
  }

  /** TIMBER: the felled giant tips over, dust, then the celebration card; the next one grows in. */
  private fall(id: string) {
    this.falling = true;
    const g = GIANT_BY_ID[id];
    this.damage?.setVisible(false);
    if (!(this.tree instanceof Phaser.GameObjects.Image)) return this.celebrate(g);
    this.tree.setFrame(g.art).setTint(0xffffff).setAngle(0).setScale(2);
    this.tweens.add({
      targets: this.tree,
      angle: 86,
      duration: 1500,
      ease: 'Cubic.easeIn',
      onComplete: () => {
        this.cameras.main.shake(350, 0.012);
        for (let i = 0; i < 24; i++) {
          const d = this.add.rectangle(TREE_X + Math.random() * 180, GROUND - Math.random() * 10, 5, 4, 0xd8c8a8, 0.9).setDepth(4);
          this.tweens.add({ targets: d, y: d.y - 20 - Math.random() * 30, x: d.x + (Math.random() - 0.5) * 40, alpha: 0, scale: 2, duration: 900, onComplete: () => d.destroy() });
        }
        this.tweens.add({ targets: this.tree, alpha: 0, delay: 600, duration: 500, onComplete: () => this.celebrate(g) });
      },
    });
  }

  private celebrate(g: GiantDef) {
    const s = this.ctx.state;
    emitGameEvent('giant_unlock_viewed', { id: g.id, where: 'celebration' });
    const cam = this.cameras.main;
    const top = cam.midPoint.y - SCREEN.view.h / 2;
    const lines: { ic: string | null; text: string }[] = [];
    const tree = TREES[g.tree];
    if (tree) lines.push({ ic: TREE_ART[g.tree]?.icon ?? null, text: `${tree.name} trees: plant them in the Forest` });
    for (const r of g.unlocks.recipes) {
      const def = RECIPE_BY_ID[r];
      if (def) lines.push({ ic: resourceIcon(Object.keys(def.output)[0]), text: `Recipe: ${def.name}` });
    }
    for (const [res, n] of Object.entries(g.unlocks.stock)) lines.push({ ic: resourceIcon(res), text: `+${n} ${RESOURCE_BY_ID[res]?.name ?? res}` });
    lines.push({ ic: 'icon_diamond', text: `+${g.unlocks.diamonds} diamonds` });
    const h = 78 + lines.length * 18;
    const w = 300;
    const x = (W - w) / 2;
    const y = top + Math.max(40, (SCREEN.view.h - h) / 2);
    const push = <T extends Phaser.GameObjects.GameObject>(o: T): T => {
      (o as unknown as Phaser.GameObjects.Components.Depth).setDepth?.(60);
      this.modal.push(o);
      return o;
    };
    push(this.add.rectangle(0, top, W, SCREEN.view.h, 0x000000, 0.6).setOrigin(0, 0).setInteractive());
    push(this.art ? nine(this, x, y, w, h, 'ui_panel_popup') : this.add.rectangle(x, y, w, h, COLORS.uiChip).setOrigin(0, 0));
    const ink = this.art ? PAPER_TEXT : { title: '#ffffff', body: COLORS.muted, highlight: '#f2c94c' };
    push(createText(this, W / 2, y + 16, 'TIMBER!', ink.highlight).setOrigin(0.5, 0.5));
    push(createText(this, W / 2, y + 32, `The ${g.name} fell. You unlocked:`, ink.title, 8).setOrigin(0.5, 0.5));
    lines.forEach((l, k) => {
      const ly = y + 52 + k * 18;
      if (l.ic && this.art) push(icon(this, x + 24, ly, l.ic));
      push(createText(this, x + 40, ly, l.text, ink.body, 8).setOrigin(0, 0.5));
    });
    // Confetti.
    for (let i = 0; i < 30; i++) {
      const c = push(this.add.rectangle(W / 2, y + 10, 3, 3, [0xefc65a, 0xc4413a, 0x5886a3, 0x6aa84f][i % 4]));
      this.tweens.add({ targets: c, x: W / 2 + (Math.random() - 0.5) * 300, y: y + 40 + Math.random() * 200, angle: 360, alpha: 0, duration: 1400 + Math.random() * 600 });
    }
    const ok = makeButton(this, W / 2 - 60, y + h - 30, 120, 22, 'Great!', () => {
      this.modal.forEach((o) => o.destroy());
      this.modal = [];
      s.giant.celebrate = null;
      this.ctx.save();
      this.falling = false;
      this.shownIndex = -1;
      // The next giant grows in.
      if (this.tree instanceof Phaser.GameObjects.Image) {
        this.showGiant(currentGiant(s));
        this.tree.setAlpha(1).setScale(0.2);
        this.tweens.add({ targets: this.tree, scale: 2, duration: 900, ease: 'Back.easeOut' });
      }
    });
    ok.objects.forEach((o) => push(o));
  }
}
