import Phaser from 'phaser';
import { BUILDINGS } from '../config/buildings';
import { SCREEN } from '../config/screens';
import { onGameEvent } from '../core/events';
import {
  chairBench, currentTutorialStep, finalTutorialStep, inStock, skipTutorial, takeHint, TUTORIAL_STEPS, tutorialActive, TutorialView, updateTutorial,
} from '../core/tutorial';
import { stationsIn } from '../core/GameState';
import { GameContext, getContext } from '../GameContext';
import { anchorRect, Rect } from '../render/anchors';
import { CHAR_ORIGIN_Y, charTexture, OWNER_SPEC, useChars } from '../render/characters';
import { layoutCamera } from '../render/resolution';
import { createText, UIText } from '../render/text';
import { Button, makeButton } from '../render/ui/Button';
import { nine, PAPER_TEXT, useArt } from '../render/ui/skin';
import { COLORS } from '../render/visuals';

const W = SCREEN.width;
const DIM = 0x0b0710;
const DIM_ALPHA = 0.62;
const PAD = 4;
/** The Settings gear in the HUD top bar (HudScene.buildTopBar). */
const GEAR = { x: W - 28, y: 0, h: 30 };

/**
 * What the overlay shows for a step: the target to highlight (an anchor id, 'view' = the whole screen
 * area, null = nothing), the owner's line, whether the player may tap the target (passive = just look),
 * and an OK button (last step).
 */
interface Guide {
  target: string | null;
  text: string;
  passive?: boolean;
  ok?: boolean;
  /** A sheet belongs to this step (don't close it). */
  sheet?: boolean;
}

const SCREEN_NAMES: Record<string, string> = { city: 'Village', tasks: 'Tasks' };

/** Getting to a screen first: Base street buildings, or a nav tab. Null when already there. */
function hop(screen: string, v: TutorialView): Guide | null {
  if (v.screen === screen) return null;
  if (SCREEN_NAMES[screen]) return { target: `nav:${screen}`, text: `Tap ${SCREEN_NAMES[screen]}.` };
  if (v.screen === 'map') return { target: `map:${screen}`, text: `Tap the ${BUILDINGS[screen]?.name ?? screen}.` };
  return { target: 'nav:map', text: 'Back to Base first.' };
}

function guideFor(id: string, ctx: GameContext, v: TutorialView): Guide {
  const s = ctx.state;
  const grown = s.plots.find((p) => p.stage === 2);
  switch (id) {
    case 'forest':
      return hop('forest', v) ?? { target: null, text: '' };
    case 'chop':
      return hop('forest', v) ?? { target: grown ? `plot:${grown.id}` : 'view', text: 'Tap the tree a few times to chop it down!' };
    case 'logs':
      return hop('forest', v) ?? { target: 'forest:cart', text: 'The logs roll into the cart by themselves.', passive: true };
    case 'sell':
      return { target: 'top:coins', text: 'The truck sells your logs. Your first coins!', passive: true };
    case 'hire':
      return v.sheet === 'workers'
        ? { target: 'sheet', text: 'Tap Hire Worker.', sheet: true }
        : { target: 'nav:workers', text: 'Here are a few coins. Hire a helper!' };
    case 'watch':
      return hop('forest', v) ?? { target: 'view', text: 'Your helper chops and hauls for you now. Watch!', passive: true };
    case 'sawmill':
      return hop('sawmill', v) ?? { target: 'slot:sawmill', text: 'Build a saw: it cuts logs into planks.' };
    case 'planks':
      return hop('sawmill', v) ?? { target: `station:${stationsIn(s, 'sawmill')[0]?.id}`, text: 'The saw cuts planks by itself. Watch!', passive: true };
    case 'legs': {
      const bench = stationsIn(s, 'workshop')[0];
      if (v.sheet === 'station') return { target: 'sheet', text: 'Pick Legs.', sheet: true };
      return hop('workshop', v) ?? { target: `station:${bench?.id}`, text: 'This Workbench is idle. Tap it and pick Legs.' };
    }
    case 'parts':
      return hop('workshop', v) ?? { target: 'view', text: 'Benches make legs, a seat and a backrest: a chair!' };
    case 'chair': {
      if (chairBench(s)) return hop('workshop', v) ?? { target: 'view', text: 'Your first chair is on its way!' };
      if (v.sheet === 'station') return { target: 'sheet', text: 'Pick Chair.', sheet: true };
      const bench = stationsIn(s, 'workshop')[0];
      return hop('workshop', v) ?? { target: `station:${bench?.id}`, text: 'Parts ready! Tap a bench and pick Chair.' };
    }
    case 'village':
      if (!inStock(s, 'chair')) return hop('workshop', v) ?? { target: 'dock:workshop', text: 'Tap the dock: the chair goes to the Warehouse.' };
      return hop('city', v) ?? { target: 'city:deliver', text: 'The Mayor wants a chair. Deliver it!' };
    case 'tasks':
      return hop('tasks', v) ?? { target: 'tasks:claim', text: 'You earned diamonds. Claim them!' };
    default:
      return { target: null, text: "You're on your own now. Next goal: fell the Giant Oak!", ok: true };
  }
}

/**
 * First-time tutorial overlay, above every scene. Dims all but the step's target (four dim panels
 * around a hole; they swallow taps, so only the target can be tapped), points at it, and shows one
 * line from the owner in a speech bubble. Skip (with confirm) in the corner. Steps and their state
 * live in core/tutorial.ts; this scene owns texts and targets. After the tutorial it shows the
 * one-time tooltips (first bird, first Bonus Bush).
 */
export class TutorialScene extends Phaser.Scene {
  private ctx!: GameContext;
  private art = false;
  private dims: Phaser.GameObjects.Rectangle[] = [];
  /** Covers the hole on look-only steps. */
  private lid!: Phaser.GameObjects.Rectangle;
  private ring!: Phaser.GameObjects.Graphics;
  private pointer!: Phaser.GameObjects.Triangle;
  private bubble!: Phaser.GameObjects.Container;
  private bubbleBg!: Phaser.GameObjects.NineSlice | Phaser.GameObjects.Rectangle;
  private bubbleText!: UIText;
  private owner: Phaser.GameObjects.Sprite | null = null;
  private okBtn!: Button;
  private skipBtn!: Button;
  private confirmObjs: Phaser.GameObjects.GameObject[] = [];
  private shownText = '';
  private lastStep = -1;
  /** What it shows right now (dev tools and the test bot read this). */
  current: { step: string; target: string | null; rect: Rect | null; text: string; passive: boolean } | null = null;

  constructor() {
    super('Tutorial');
  }

  create() {
    layoutCamera(this.cameras.main);
    this.ctx = getContext(this);
    this.art = useArt(this);
    this.confirmObjs = [];
    this.shownText = '';
    this.lastStep = -1;
    // Four panels around the hole: they catch every tap outside the target.
    // The Settings gear (top bar, right) stays tappable: the panels let taps there through.
    this.dims = [0, 1, 2, 3].map(() => {
      const d = this.add.rectangle(0, 0, 1, 1, DIM, DIM_ALPHA).setOrigin(0, 0).setDepth(10);
      return d.setInteractive(new Phaser.Geom.Rectangle(0, 0, 1, 1), (area: Phaser.Geom.Rectangle, x: number, y: number) =>
        area.contains(x, y) && !(d.x + x >= GEAR.x && d.y + y < GEAR.y + GEAR.h));
    });
    this.lid = this.add.rectangle(0, 0, 1, 1, 0x000000, 0.001).setOrigin(0, 0).setInteractive().setDepth(11);
    this.ring = this.add.graphics().setDepth(12);
    this.pointer = this.add.triangle(0, 0, 0, 0, 16, 0, 8, 12, 0xffd54a).setStrokeStyle(1.5, 0x21101b).setDepth(13);
    this.tweens.add({ targets: this.pointer, scale: { from: 1, to: 1.2 }, duration: 380, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.buildBubble();
    this.skipBtn = makeButton(this, W - 80, 4, 48, 18, 'Skip', () => this.confirmSkip(), { style: 'secondary', textSize: 8 });
    this.skipBtn.objects.forEach((o) => (o as unknown as Phaser.GameObjects.Components.Depth).setDepth(20));

    const off = onGameEvent((name, data) => {
      if (name === 'bird_shown') this.hint('bird', Number(data.x), Number(data.y), 'A bird! Tap it for a reward.');
      if (name === 'bush_shown') this.hint('bush', Number(data.x), Number(data.y), 'A Bonus Bush! Tap it fast for coins.');
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, off);
  }

  private buildBubble() {
    const w = 270;
    const h = 44;
    this.bubbleBg = this.art ? nine(this, 0, 0, w, h, 'ui_panel_popup') : this.add.rectangle(0, 0, w, h, COLORS.uiChip).setOrigin(0, 0);
    this.bubbleText = createText(this, 12, h / 2, '', this.art ? PAPER_TEXT.title : '#ffffff', 8).setOrigin(0, 0.5);
    (this.bubbleText as unknown as { setWordWrapWidth(w: number): void }).setWordWrapWidth(w - 24);
    this.okBtn = makeButton(this, w - 58, h - 4, 52, 20, 'OK', () => {
      finalTutorialStep(this.ctx.state, Date.now());
      this.ctx.save();
    });
    const parts: Phaser.GameObjects.GameObject[] = [this.bubbleBg, this.bubbleText, ...this.okBtn.objects];
    if (useChars(this)) {
      this.owner = this.add.sprite(-22, h + 6, charTexture(this, OWNER_SPEC), 0).setOrigin(0.5, CHAR_ORIGIN_Y).setScale(2);
      parts.unshift(this.owner);
    }
    // Speech tail toward the owner.
    parts.push(this.add.triangle(2, h - 12, 0, 0, 0, 10, -8, 8, this.art ? 0xf3e2bd : COLORS.uiChip));
    this.bubble = this.add.container(0, 0, parts).setDepth(15);
  }

  update() {
    const s = this.ctx.state;
    const getView = this.registry.get('tutorialView') as (() => TutorialView) | undefined;
    if (!getView || !tutorialActive(s) || this.scene.isActive('Settings')) return this.hideAll();
    const v = getView();
    updateTutorial(s, v, Date.now());
    const step = currentTutorialStep(s);
    if (!step) return this.hideAll();
    if (s.meta.tutorial.step !== this.lastStep) {
      this.lastStep = s.meta.tutorial.step;
      this.ctx.save();
    }
    const g = guideFor(step.id, this.ctx, v);
    // A sheet left open by the player hides the next target: close it (unless the step uses it).
    if (v.sheet && !g.sheet && g.target !== 'view' && v.screen !== 'tasks') this.game.events.emit('ui:closeSheet');
    const rect = g.target === 'view' ? { x: 0, y: SCREEN.view.y, w: W, h: SCREEN.view.h } : g.target ? anchorRect(g.target) : null;
    this.current = { step: step.id, target: g.target, rect, text: g.text, passive: !!g.passive };
    this.layout(rect, g);
  }

  private hideAll() {
    this.current = null;
    for (const d of this.dims) d.setVisible(false);
    this.lid.setVisible(false);
    this.ring.clear();
    this.pointer.setVisible(false);
    this.bubble.setVisible(false);
    this.skipBtn.setVisible(false);
  }

  private layout(target: Rect | null, g: Guide) {
    const H = SCREEN.height;
    const modal = this.confirmObjs.length > 0;
    // The hole (padded), or none: everything dims.
    const r = target ? { x: target.x - PAD, y: target.y - PAD, w: target.w + 2 * PAD, h: target.h + 2 * PAD } : { x: W / 2, y: H / 2, w: 0, h: 0 };
    const [top, bottom, left, right] = this.dims;
    top.setPosition(0, 0).setSize(W, Math.max(0, r.y)).setVisible(true);
    bottom.setPosition(0, r.y + r.h).setSize(W, Math.max(0, H - r.y - r.h)).setVisible(true);
    left.setPosition(0, r.y).setSize(Math.max(0, r.x), r.h).setVisible(true);
    right.setPosition(r.x + r.w, r.y).setSize(Math.max(0, W - r.x - r.w), r.h).setVisible(true);
    for (const d of this.dims) d.input && (d.input.hitArea as Phaser.Geom.Rectangle).setSize(d.width, d.height);
    this.lid.setPosition(r.x, r.y).setSize(r.w, r.h).setVisible(!!g.passive || modal || !target);
    (this.lid.input!.hitArea as Phaser.Geom.Rectangle).setSize(r.w, r.h);

    this.ring.clear();
    this.pointer.setVisible(!!target && g.target !== 'view' && g.target !== 'sheet');
    if (target) {
      const pulse = 0.6 + 0.4 * Math.sin(this.time.now / 180);
      this.ring.lineStyle(2, 0xffd54a, pulse).strokeRoundedRect(r.x, r.y, r.w, r.h, 4);
      // Point down at it from above, or up from below when it's near the top.
      const above = r.y > 70;
      this.pointer.setPosition(r.x + r.w / 2, above ? r.y - 12 : r.y + r.h + 12).setAngle(above ? 0 : 180);
    }

    // Owner's bubble: away from the target (top or bottom of the view).
    if (g.text !== this.shownText) {
      this.shownText = g.text;
      this.bubbleText.setText(g.text);
    }
    this.okBtn.setVisible(!!g.ok);
    const lower = !target || target.y + target.h / 2 < SCREEN.view.y + SCREEN.view.h * 0.55;
    const by = lower ? SCREEN.nav.y - 64 : SCREEN.view.y + 30;
    this.bubble.setPosition(58, by).setVisible(g.text !== '');
    this.skipBtn.setVisible(!g.ok);
  }

  // --- Skip -------------------------------------------------------------------------------------

  private confirmSkip() {
    if (this.confirmObjs.length) return;
    const cw = 250;
    const ch = 84;
    const cx = (W - cw) / 2;
    const cy = SCREEN.height / 2 - ch / 2;
    const bg = this.art ? nine(this, cx, cy, cw, ch, 'ui_panel_popup') : this.add.rectangle(cx, cy, cw, ch, COLORS.uiChip).setOrigin(0, 0);
    const title = createText(this, W / 2, cy + 18, 'Skip the tutorial?', this.art ? PAPER_TEXT.title : '#ffffff').setOrigin(0.5, 0.5);
    const sub = createText(this, W / 2, cy + 34, 'You can play on from here.', this.art ? PAPER_TEXT.body : COLORS.muted, 8).setOrigin(0.5, 0.5);
    const no = makeButton(this, cx + 14, cy + ch - 30, 104, 22, 'Keep going', () => this.closeConfirm(), { style: 'secondary' });
    const yes = makeButton(this, cx + cw - 118, cy + ch - 30, 104, 22, 'Skip', () => {
      this.closeConfirm();
      skipTutorial(this.ctx.state);
      this.ctx.save();
    });
    this.confirmObjs = [bg, title, sub, ...no.objects, ...yes.objects];
    for (const o of this.confirmObjs) (o as unknown as Phaser.GameObjects.Components.Depth).setDepth(30);
  }

  private closeConfirm() {
    this.confirmObjs.forEach((o) => o.destroy());
    this.confirmObjs = [];
  }

  // --- One-time tooltips -------------------------------------------------------------------------

  /** A short tip next to something that just appeared, once per save, never during the tutorial. */
  private hint(id: string, x: number, y: number, text: string) {
    const s = this.ctx.state;
    if (tutorialActive(s) || !Number.isFinite(x) || !Number.isFinite(y) || !takeHint(s, id)) return;
    this.ctx.save();
    const t = createText(this, 0, 0, text, this.art ? PAPER_TEXT.title : '#ffffff', 8).setOrigin(0.5, 0.5);
    const w = t.width + 16;
    const bx = Phaser.Math.Clamp(x, w / 2 + 4, W - w / 2 - 4);
    const by = Phaser.Math.Clamp(y + 26, SCREEN.view.y + 12, SCREEN.nav.y - 16);
    const bg = this.art ? nine(this, -w / 2, -10, w, 20, 'ui_panel_popup') : this.add.rectangle(-w / 2, -10, w, 20, COLORS.uiChip).setOrigin(0, 0);
    const c = this.add.container(bx, by, [bg, t]).setDepth(25).setAlpha(0);
    this.tweens.add({ targets: c, alpha: 1, duration: 200 });
    this.tweens.add({ targets: c, alpha: 0, delay: 4000, duration: 400, onComplete: () => c.destroy() });
  }
}

/** Ids of every step, in order (analytics dashboards read tutorial_step_* by these). */
export const TUTORIAL_STEP_IDS = TUTORIAL_STEPS.map((s) => s.id);
