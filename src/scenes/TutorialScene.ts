import { formatNum } from '../core/format';
import Phaser from 'phaser';
import { BUILDINGS } from '../config/buildings';
import { SCREEN } from '../config/screens';
import { UPGRADE_BY_ID } from '../config/upgrades';
import { GROWN } from '../config/trees';
import { onGameEvent } from '../core/events';
import { goalText } from '../core/goals';
import { sellableNow } from '../core/systems/truckSystem';
import { stockOf } from '../core/storage';
import { getCost, isMaxed } from '../core/systems/upgradeSystem';
import {
  ackTutorialStep, BUILD_STEPS, cartHasLogs, currentTutorialStep, hasStation, skipTutorial, takeHint, TUTORIAL_STEPS, TUTORIAL_TIPS, tutorialActive, tutorialPrice,
  TutorialView, updateTutorial,
} from '../core/tutorial';
import { ackExpTutorial, ExpTutorialStep, expTutorialNow, skipExpTutorial, TUTORIAL_DEST } from '../core/expeditions';
import { GameContext, getContext } from '../GameContext';
import { anchor, anchorRect, Rect } from '../render/anchors';
import { CHAR_ORIGIN_Y, charTexture, OWNER_SPEC, useChars } from '../render/characters';
import { layoutCamera } from '../render/resolution';
import { createText, UIText } from '../render/text';
import { Button, makeButton } from '../render/ui/Button';
import { nine, PAPER_TEXT, useArt } from '../render/ui/skin';
import { COLORS } from '../render/visuals';
import { WelcomeIntro } from './tutorial/WelcomeIntro';

const W = SCREEN.width;
const DIM = 0x0b0710;
const DIM_ALPHA = 0.7;
const PAD = 4;
/** The Settings gear in the HUD top bar (HudScene.buildTopBar): stays tappable under the overlay. */
const GEAR = { x: W - 28, y: 0, h: 30 };
const BUBBLE_W = 210;
/** Room left of the bubble for the owner standing beside it. */
const OWNER_W = 30;
const GOLD = 0xffd54a;

/**
 * What the overlay shows: the target to spotlight (an anchor id, 'view' = the whole screen area,
 * 'sheet' = the open sheet, null = nothing), the owner's line, whether the player may tap the
 * target (passive = just look), and an OK button (the last step's card, tips).
 */
interface Guide {
  target: string | null;
  text: string;
  passive?: boolean;
  ok?: string;
  /** A sheet belongs to this step (don't close it). */
  sheet?: boolean;
  /** Over a big target ('view'): the bubble in the middle instead of at its bottom (keeps bottom panels clear). */
  middle?: boolean;
}

/** Tips that show over an open sheet (all others wait for a quiet screen). */
const SHEET_TIPS: Record<string, string> = { giantCrew: 'workers' };

const SCREEN_NAMES: Record<string, string> = { city: 'Village', tasks: 'Tasks' };

/** Getting to a screen first: Base street buildings, or a nav tab. Null when already there. */
function hop(screen: string, v: TutorialView, why?: string): Guide | null {
  if (v.screen === screen) return null;
  if (SCREEN_NAMES[screen]) return { target: `nav:${screen}`, text: why ?? `Tap ${SCREEN_NAMES[screen]}.` };
  if (v.screen === 'map') return { target: `map:${screen}`, text: why ?? `Tap the ${BUILDINGS[screen]?.name ?? screen}.` };
  return { target: 'nav:map', text: 'Back to Base.' };
}

/** Just watch (no tap): the screen dims lightly. */
const look = (text: string): Guide => ({ target: 'view', text, passive: true });

/** The building's first station (Saw / Workbench). */
const firstStation = (s: GameContext['state'], building: string) => s.stations.find((st) => st.building === building);

/** The last card's goal: the early goal chain, else the 2nd tree plot (more logs, more Stools). */
function nextGoal(s: GameContext['state']): string {
  const goal = goalText(s);
  if (goal) return goal;
  const plot = UPGRADE_BY_ID.addPlot;
  if (!isMaxed(s, plot)) return `plant a 2nd tree in the Forest (${formatNum(getCost(s, plot))}c): more logs, more Stools`;
  return 'more trees, more Stools';
}

function guideFor(id: string, ctx: GameContext, v: TutorialView): Guide {
  const s = ctx.state;
  switch (id) {
    case 'chop': {
      const go = hop('forest', v, 'Your trees grow in the Forest. Tap it!');
      if (go) return go;
      const grown = s.plots.find((p) => p.stage === GROWN);
      return grown ? { target: `plot:${grown.id}`, text: 'Tap the tree to chop it down!' } : look('Timber!');
    }
    case 'cart': {
      const go = hop('forest', v);
      if (go) return go;
      const lying = s.plots.find((p) => p.logs > 0);
      if (lying) return { target: `plot:${lying.id}`, text: 'The logs roll into your cart. Tap them to load faster!' };
      if (cartHasLogs(s)) return { target: 'forest:send', text: 'Loaded! Tap Go: the cart takes the logs to the Sawmill.' };
      return look('Off to the Sawmill...');
    }
    case 'build': {
      const b = BUILD_STEPS.find((x) => !hasStation(s, x.building))!;
      const price = formatNum(tutorialPrice(s, b.upgrade) ?? 0);
      const saw = b.building === 'sawmill';
      const go = hop(b.building, v, saw ? `A bonus for your first load: ${formatNum(s.coins)}c! Tap the Sawmill.` : 'Now a Workbench: tap the Workshop.');
      if (go) return go;
      return { target: `slot:${b.building}`, text: saw ? `Build your first Saw: only ${price}c!` : `Build a Workbench: only ${price}c!` };
    }
    case 'saw': {
      const go = hop('sawmill', v, 'Tap the Sawmill: your logs are there.');
      if (go) return go;
      const saw = firstStation(s, 'sawmill');
      if (!saw || (!saw.job && stockOf(s, 'pineLog') < 1)) return look('The cart is bringing your logs...');
      return { target: `station:${saw.id}`, text: 'Tap the Saw: it cuts logs into planks!' };
    }
    case 'stool': {
      const go = hop('workshop', v, 'Planks! Tap the Workshop.');
      if (go) return go;
      const bench = firstStation(s, 'workshop');
      if (!bench || (!bench.job && stockOf(s, 'board') < 2)) return look('The Saw is cutting your planks...');
      return { target: `station:${bench.id}`, text: 'Tap the Workbench: 2 planks make a Stool!' };
    }
    case 'sell': {
      const go = hop('warehouse', v, 'Your Stools wait in the Warehouse. Tap it!');
      if (go) return go;
      if (v.sheet !== 'truck') return { target: 'warehouse:sell', text: 'Tap Sell.' };
      if (sellableNow(s, 'stool') <= 0) return { target: 'sheet', text: 'Your second Stool is almost ready...', passive: true, sheet: true };
      return { target: 'sell:stool', text: 'Tap SELL: the truck buys it. Your first coins!', sheet: true };
    }
    case 'autosell':
      return {
        target: 'auto:stool',
        text: 'AUTO SELL: switch it on and the truck sells Stools by itself, even while you are away.',
        sheet: true,
        passive: true,
        ok: 'Turn it on',
      };
    case 'village': {
      const go = hop('city', v, 'The Mayor wants a Stool! Tap Village.');
      if (go) return go;
      if (!anchorRect('city:deliver')) return look('The Mayor is coming...');
      return { target: 'city:deliver', text: 'Tap Deliver: coins and reputation for the village!' };
    }
    case 'hire': {
      const cost = tutorialPrice(s, 'hire') ?? 0;
      if (s.coins < cost) return look(`${formatNum(cost - s.coins)}c more to hire a helper.`);
      return v.sheet === 'workers'
        ? { target: `buy:${UPGRADE_BY_ID.hireWorker.id}`, text: 'Tap BUY to hire your first worker.', sheet: true }
        : { target: 'nav:workers', text: `${formatNum(s.coins)}c! Enough to hire a helper. Tap Workers.` };
    }
    case 'watch':
      return hop('forest', v, 'Your worker is on the way. Tap the Forest to watch!') ?? look('Workers chop, push the cart and run your Saw and Workbench. All by themselves!');
    default:
      return { target: null, text: `Well done! Next goal: ${nextGoal(s)}.`, ok: "Let's go" };
  }
}

/** The guided first expedition (core/expeditions.ts EXP_TUTORIAL). */
function expeditionGuide(step: ExpTutorialStep, onMap: boolean): Guide {
  switch (step) {
    case 'map':
      return { target: 'nav:region', text: 'The Map is open! Your workers can explore the land. Tap Map.' };
    case 'dest':
      return { target: `region:dest:${TUTORIAL_DEST}`, text: 'Sunny Meadow is just 2 minutes away: a good first trip. Tap it!' };
    case 'send':
      return { target: 'region:send', text: 'These are the things they may find. Send one worker!' };
    case 'wait':
      return { target: 'view', text: 'Off they go! Away workers don\'t work in town, but they come home even while the game is closed. Back in 2 minutes!', passive: true, ok: 'Got it' };
    default:
      return onMap ? { target: 'region:open', text: 'They are back, and the bag is full. Tap Open!' } : { target: 'nav:region', text: 'Your crew is back from the Sunny Meadow! Tap Map.' };
  }
}

/** Later features, the first time they matter: where to point and what the owner says. */
function tipGuide(id: string, v: TutorialView): Guide | null {
  const tip = (target: string, text: string): Guide => ({ target, text, ok: 'Got it' });
  switch (id) {
    case 'sawmill':
      return v.screen === 'sawmill' ? tip('slot:sawmill', 'The Sawmill cuts logs into boards: they sell for more.') : tip('map:sawmill', 'You can afford a saw! The Sawmill turns logs into boards.');
    case 'workshop':
      return v.screen === 'workshop' ? tip('slot:workshop', 'A worker at the Workbench turns boards into Stools.') : tip('map:workshop', 'Boards are ready: the Workshop makes furniture from them.');
    case 'village':
      return tip('view', 'The Village orders furniture. Deliveries pay well and grow the village.');
    case 'giant':
      // Middle: the crew panel at the bottom stays visible.
      return { ...tip('view', 'A Giant Tree! Your crew chops it over time: felling it unlocks new trees.'), middle: true };
    case 'giantCrew':
      return { ...tip('crew:giant', 'One worker joined the Giant crew. Tap + to send more: felling it unlocks new trees and recipes.'), sheet: true };
    case 'expeditions':
      return tip('view', 'More workers bring more loot. Far places pay the most per hour: send a crew before you go to sleep!');
    case 'tasks':
      return tip('tasks:bubble', 'A task is done! Tap the trophy to claim its diamonds.');
    default:
      return null;
  }
}

/** Pixel hand, pointing up (fingertip at the top of the index finger). */
const HAND = [
  '...XX.......',
  '..XWWX......',
  '..XWWX......',
  '..XWWXXX....',
  '..XWWXWWXX..',
  'XXXWWXWWXWX.',
  'XWWXWWWWWXWX',
  'XWWWWWWWWWWX',
  '.XWWWWWWWWWX',
  '..XWWWWWWWX.',
  '...XWWWWWX..',
  '...XWWWWWX..',
  '...XXXXXXX..',
];
const HAND_KEY = 'tutorial_hand';

function makeHandTexture(scene: Phaser.Scene) {
  if (scene.textures.exists(HAND_KEY)) return;
  const g = scene.make.graphics({}, false);
  HAND.forEach((row, y) =>
    [...row].forEach((c, x) => {
      if (c === '.') return;
      g.fillStyle(c === 'X' ? 0x21101b : 0xffffff, 1).fillRect(x, y, 1, 1);
    }),
  );
  g.generateTexture(HAND_KEY, HAND[0].length, HAND.length);
  g.destroy();
}

/** A one-time tip on screen: its guide, and for a bird / bush the spot it popped up at. */
interface Tip {
  id: string;
  guide: Guide;
  rect?: Rect;
  /** Shown (or, waiting, arrived) at this scene time. */
  since?: number;
  until?: number;
}

/**
 * First-time tutorial overlay, above every scene. A strong dim over everything but the step's
 * target (four dim panels around a hole; they swallow taps, so only the target can be tapped), a
 * pulsing gold frame and a tapping hand on the target, and the owner's speech bubble right next to
 * it. Skip (with confirm) in the corner. Steps and their state live in core/tutorial.ts; this scene
 * owns texts and targets. After the tutorial it shows the one-time tips for later features in the
 * same style (core/tutorial.ts TUTORIAL_TIPS, plus the first bird and Bonus Bush).
 */
export class TutorialScene extends Phaser.Scene {
  private ctx!: GameContext;
  private art = false;
  private dims: Phaser.GameObjects.Rectangle[] = [];
  /** Covers the hole on look-only steps. */
  private lid!: Phaser.GameObjects.Rectangle;
  private ring!: Phaser.GameObjects.Graphics;
  private hand!: Phaser.GameObjects.Image;
  private bubble: Phaser.GameObjects.Container | null = null;
  private bubbleKey = '';
  private bubbleH = 0;
  private tail!: Phaser.GameObjects.Triangle;
  private skipBtn!: Button;
  private confirmObjs: Phaser.GameObjects.GameObject[] = [];
  private lastStep = -1;
  private tip: Tip | null = null;
  /** Step of the guided first expedition on screen. */
  private expStep: ExpTutorialStep | null = null;
  /** Bird / bush tips waiting for the overlay (they come as events). */
  private pendingTips: Tip[] = [];
  /** No new tip before this (scene time). */
  private tipFree = 0;
  /** The welcome intro, while it shows (before step 1 of a fresh or restarted tutorial). */
  private intro: WelcomeIntro | null = null;
  /** Shown for this run of the tutorial: cleared once step 1 has started (a restart shows it again). */
  private introShown = false;
  /** What it shows right now (dev tools and the test bot read this). */
  current: { step: string; target: string | null; rect: Rect | null; text: string; passive: boolean } | null = null;

  constructor() {
    super('Tutorial');
  }

  /** The bubble's OK button, in layout px (the test bot taps it). */
  okRect(): Rect | null {
    return anchorRect('tutorial:ok');
  }

  create() {
    layoutCamera(this.cameras.main);
    this.ctx = getContext(this);
    this.art = useArt(this);
    this.confirmObjs = [];
    this.lastStep = -1;
    this.bubble = null;
    this.bubbleKey = '';
    this.tip = null;
    this.pendingTips = [];
    this.intro = null;
    this.introShown = false;
    makeHandTexture(this);
    // Four panels around the hole: they catch every tap outside the target.
    // The Settings gear (top bar, right) stays tappable: the panels let taps there through.
    this.dims = [0, 1, 2, 3].map(() => {
      const d = this.add.rectangle(0, 0, 1, 1, DIM, DIM_ALPHA).setOrigin(0, 0).setDepth(10);
      return d.setInteractive(new Phaser.Geom.Rectangle(0, 0, 1, 1), (area: Phaser.Geom.Rectangle, x: number, y: number) =>
        area.contains(x, y) && !(d.x + x >= GEAR.x && d.y + y < GEAR.y + GEAR.h));
    });
    this.lid = this.add.rectangle(0, 0, 1, 1, 0x000000, 0.001).setOrigin(0, 0).setInteractive().setDepth(11);
    this.ring = this.add.graphics().setDepth(12);
    this.hand = this.add.image(0, 0, HAND_KEY).setOrigin(0.3, 0).setScale(2).setDepth(14);
    this.tweens.add({ targets: this.hand, scale: { from: 2, to: 2.3 }, duration: 420, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.tail = this.add.triangle(0, 0, 0, 0, 14, 0, 7, 9, this.art ? 0xf3e2bd : COLORS.uiChip).setDepth(15);
    this.skipBtn = makeButton(this, W - 80, 4, 48, 18, 'Skip', () => this.confirmSkip(), { style: 'secondary', textSize: 8 });
    this.skipBtn.objects.forEach((o) => (o as unknown as Phaser.GameObjects.Components.Depth).setDepth(20));
    // A tap inside a tip's hole goes to the target underneath and closes the tip.
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      const r = this.current?.rect;
      if (this.tip && r && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h) this.closeTip();
    });

    const off = onGameEvent((name, data) => {
      const x = Number(data.x);
      const y = Number(data.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      const spot = { x: x - 22, y: y - 22, w: 44, h: 44 };
      if (name === 'bird_shown') this.pendingTips.push({ id: 'bird', since: this.time.now, guide: { target: 'bird', text: 'A bird! Tap it for a reward.', ok: 'Got it' } });
      if (name === 'bush_shown') this.pendingTips.push({ id: 'bush', rect: spot, since: this.time.now, guide: { target: 'spot', text: 'A Bonus Bush! Tap it for a coin frenzy.', ok: 'Got it' } });
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, off);
  }

  update(_time: number, deltaMs: number) {
    const s = this.ctx.state;
    if (this.intro) return this.intro.update(deltaMs / 1000);
    const getView = this.registry.get('tutorialView') as (() => TutorialView) | undefined;
    if (!getView || this.scene.isActive('Settings')) return this.hideAll();
    const v = getView();
    if (!tutorialActive(s)) return this.updateExpedition(v) || this.updateTips(v);
    this.tip = null;
    this.tipFree = this.time.now + 4000;
    this.pendingTips = [];
    // Before step 1 starts (fresh save, or restarted from Settings): the welcome intro first.
    if (!this.introShown && s.meta.tutorial.step === 0 && s.meta.tutorial.started < 0) {
      this.introShown = true;
      this.hideAll();
      this.intro = new WelcomeIntro(this, 40, () => (this.intro = null));
      return;
    }
    updateTutorial(s, v, Date.now());
    if (s.meta.tutorial.started >= 0) this.introShown = false;
    const step = currentTutorialStep(s);
    if (!step) return this.hideAll();
    if (s.meta.tutorial.step !== this.lastStep) {
      this.lastStep = s.meta.tutorial.step;
      this.ctx.save();
    }
    const g = guideFor(step.id, this.ctx, v);
    // A sheet left open by the player hides the next target: close it (unless the step uses it).
    if (v.sheet && !g.sheet && g.target !== 'view' && v.screen !== 'tasks') this.game.events.emit('ui:closeSheet');
    this.show(step.id, g, this.rectOf(g.target));
  }

  private rectOf(target: string | null): Rect | null {
    if (target === 'view') return { x: 0, y: SCREEN.view.y, w: W, h: SCREEN.view.h };
    if (target === 'spot') return this.tip?.rect ?? null;
    return target ? anchorRect(target) : null;
  }

  // --- Guided first expedition --------------------------------------------------------------------

  /** Popup open on the Map screen, and the destination whose card it is. */
  private regionView() {
    const get = this.registry.get('regionView') as (() => { popup: string | null; dest: string | null }) | null | undefined;
    return get?.() ?? { popup: null, dest: null };
  }

  /** Show its current step; false when there's nothing to show (tips may). Waits for a quiet screen. */
  private updateExpedition(v: TutorialView): boolean {
    const s = this.ctx.state;
    const onMap = v.screen === 'region';
    const { popup, dest } = this.regionView();
    const busy = !!v.sheet || !!this.registry.get('hudPopup') || !!s.giant.celebrate || !!s.bush?.frenzy || this.scene.isActive('NotifAsk') || (onMap && popup !== null && dest !== TUTORIAL_DEST);
    if (busy || this.tip) return false;
    const step = expTutorialNow(s, onMap, dest);
    if (!step) {
      if (this.expStep) this.closeConfirm();
      this.expStep = null;
      return false;
    }
    if (step !== this.expStep) {
      this.expStep = step;
      this.ctx.save();
    }
    // Keep the tips away for a moment after it.
    this.tipFree = this.time.now + 1500;
    const g = expeditionGuide(step, onMap);
    const rect = this.rectOf(g.target);
    if (rect) this.show(`expedition:${step}`, g, rect);
    else this.hideAll();
    return true;
  }

  // --- One-time tips -----------------------------------------------------------------------------

  private updateTips(v: TutorialView) {
    const s = this.ctx.state;
    const now = this.time.now;
    // A breather after the tutorial and between tips.
    if (!this.tip && now < this.tipFree) return this.hideAll();
    if (this.tip) {
      const rect = this.rectOf(this.tip.guide.target);
      // Gone (left the screen, bird flew off) or timed out: close.
      // (A bird enters from off screen: give it a moment to show up.)
      const missing = !rect && now - (this.tip.since ?? 0) > 1500;
      if (missing || (this.tip.until !== undefined && now > this.tip.until)) this.closeTip();
      else if (!rect) return this.hideAll();
      else return this.show(`tip:${this.tip.id}`, this.tip.guide, rect);
    }
    // Only over a quiet screen: no sheet (except a sheet tip on its own sheet), no HUD popup.
    const popup = !!this.registry.get('hudPopup') || this.regionView().popup !== null;
    const quiet = !v.sheet && !popup;
    const sheetTip = (id: string) => !popup && !!v.sheet && SHEET_TIPS[id] === v.sheet;
    if (quiet) {
      // A bird / bush that showed up while something else was on: only if it's still fresh.
      const event = this.pendingTips.shift();
      if (event && now - (event.since ?? 0) < 1500 && takeHint(s, event.id)) {
        this.tip = { ...event, since: now, until: now + 6000 };
        this.ctx.save();
        return this.hideAll();
      }
    }
    for (const def of TUTORIAL_TIPS) {
      if (!quiet && !sheetTip(def.id)) continue;
      if (s.meta.tutorial.hints.includes(def.id) || !def.when(s, v)) continue;
      const guide = tipGuide(def.id, v);
      if (!guide || !this.rectOf(guide.target) || !takeHint(s, def.id)) continue;
      this.tip = { id: def.id, guide, since: now };
      this.ctx.save();
      return this.show(`tip:${def.id}`, guide, this.rectOf(guide.target));
    }
    this.pendingTips = this.pendingTips.filter((t) => !s.meta.tutorial.hints.includes(t.id)).slice(-2);
    this.hideAll();
  }

  private closeTip() {
    this.tip = null;
    this.tipFree = this.time.now + 4000;
    this.hideAll();
  }

  // --- Drawing -----------------------------------------------------------------------------------

  private hideAll() {
    this.current = null;
    for (const d of this.dims) d.setVisible(false);
    this.lid.setVisible(false);
    this.ring.clear();
    this.hand.setVisible(false);
    this.tail.setVisible(false);
    this.bubble?.setVisible(false);
    this.skipBtn.setVisible(false);
  }

  private show(id: string, g: Guide, target: Rect | null) {
    this.current = { step: id, target: g.target, rect: target, text: g.text, passive: !!g.passive };
    const H = SCREEN.height;
    const modal = this.confirmObjs.length > 0;
    const big = g.target === 'view' || g.target === 'sheet';
    // The hole (padded), or none: everything dims.
    const r = target ? { x: target.x - PAD, y: target.y - PAD, w: target.w + 2 * PAD, h: target.h + 2 * PAD } : { x: W / 2, y: H / 2, w: 0, h: 0 };
    const [top, bottom, left, right] = this.dims;
    // Big targets (a whole screen to watch) dim lightly, so the action shows.
    const alpha = big ? 0.25 : DIM_ALPHA;
    top.setPosition(0, 0).setSize(W, Math.max(0, r.y)).setVisible(true);
    bottom.setPosition(0, r.y + r.h).setSize(W, Math.max(0, H - r.y - r.h)).setVisible(true);
    left.setPosition(0, r.y).setSize(Math.max(0, r.x), r.h).setVisible(true);
    right.setPosition(r.x + r.w, r.y).setSize(Math.max(0, W - r.x - r.w), r.h).setVisible(true);
    for (const d of this.dims) {
      d.setFillStyle(DIM, alpha);
      if (d.input) (d.input.hitArea as Phaser.Geom.Rectangle).setSize(d.width, d.height);
    }
    // Tips let the target take its tap; tutorial steps cover it on look-only steps.
    this.lid.setPosition(r.x, r.y).setSize(r.w, r.h).setVisible(!this.tip && (!!g.passive || modal || !target));
    (this.lid.input!.hitArea as Phaser.Geom.Rectangle).setSize(r.w, r.h);

    this.ring.clear();
    const point = !!target && !big && !g.passive;
    this.hand.setVisible(point);
    if (target && !big) {
      const pulse = 0.55 + 0.45 * Math.sin(this.time.now / 160);
      this.ring.lineStyle(6, GOLD, pulse * 0.35).strokeRoundedRect(r.x - 2, r.y - 2, r.w + 4, r.h + 4, 6);
      this.ring.lineStyle(2, GOLD, pulse).strokeRoundedRect(r.x, r.y, r.w, r.h, 4);
    }
    if (point) {
      // Fingertip on the target's center, tapping (the scale tween), hand below-right of it.
      const tap = Math.max(0, Math.sin(this.time.now / 210)) * 4;
      this.hand.setPosition(r.x + r.w / 2, r.y + r.h / 2 + tap);
    }

    this.placeBubble(g, target && !big ? r : null, big ? target : null);
    this.skipBtn.setVisible(!g.ok && !this.tip);
  }

  /** Rebuild the bubble when its text changes (it sizes to the text). */
  private buildBubble(g: Guide) {
    const key = `${g.text}|${g.ok ?? ''}`;
    if (key === this.bubbleKey && this.bubble) return;
    this.bubbleKey = key;
    this.bubble?.destroy();
    const text = createText(this, 12, 10, g.text, this.art ? PAPER_TEXT.title : '#ffffff', 8).setOrigin(0, 0) as UIText;
    (text as unknown as { setWordWrapWidth(w: number): void }).setWordWrapWidth(BUBBLE_W - 24);
    const okH = g.ok ? 26 : 0;
    const h = Math.max(36, Math.ceil(text.height) + 20 + okH);
    this.bubbleH = h;
    const bg = this.art ? nine(this, 0, 0, BUBBLE_W, h, 'ui_panel_popup') : this.add.rectangle(0, 0, BUBBLE_W, h, COLORS.uiChip).setOrigin(0, 0);
    const parts: Phaser.GameObjects.GameObject[] = [bg, text];
    if (g.ok) {
      const ok = makeButton(this, BUBBLE_W - 84, h - 30, 74, 22, g.ok, () => this.onOk());
      parts.push(...ok.objects);
      anchor('tutorial:ok', ok.bg);
    }
    if (useChars(this)) parts.unshift(this.add.sprite(-OWNER_W / 2, h, charTexture(this, OWNER_SPEC), 0).setOrigin(0.5, CHAR_ORIGIN_Y).setScale(2));
    this.bubble = this.add.container(0, 0, parts).setDepth(15);
  }

  private onOk() {
    if (this.tip) return this.closeTip();
    if (this.expStep) ackExpTutorial(this.ctx.state);
    else ackTutorialStep(this.ctx.state, Date.now());
    this.ctx.save();
  }

  /**
   * The bubble right next to the target: below it when it's in the upper part of the screen, else
   * above, with a tail pointing at it. Over a big target (a screen to watch) it sits at its bottom;
   * with no target, in the middle (the last step's card).
   */
  private placeBubble(g: Guide, hole: Rect | null, area: Rect | null) {
    if (!g.text) {
      this.bubble?.setVisible(false);
      this.tail.setVisible(false);
      return;
    }
    this.buildBubble(g);
    const h = this.bubbleH;
    const minY = SCREEN.view.y + 26;
    const maxY = SCREEN.nav.y - h - 6;
    const clampX = (cx: number) => Phaser.Math.Clamp(cx - BUBBLE_W / 2 + OWNER_W / 2, OWNER_W + 6, W - BUBBLE_W - 6);
    let x = (W - BUBBLE_W + OWNER_W) / 2;
    let y = (SCREEN.height - h) / 2;
    this.tail.setVisible(false);
    if (hole) {
      const cx = hole.x + hole.w / 2;
      const below = hole.y + hole.h / 2 < SCREEN.view.y + SCREEN.view.h * 0.5;
      // The hand hangs below the target's center: leave it room.
      y = below ? hole.y + hole.h + 30 : hole.y - h - 12;
      y = Phaser.Math.Clamp(y, minY, maxY);
      x = clampX(cx);
      const tx = Phaser.Math.Clamp(cx, x + 12, x + BUBBLE_W - 12);
      if (below && y >= hole.y + hole.h) this.tail.setPosition(tx, y - 4).setAngle(180).setVisible(true);
      if (!below && y + h <= hole.y) this.tail.setPosition(tx, y + h + 4).setAngle(0).setVisible(true);
    } else if (area) {
      y = Phaser.Math.Clamp(g.middle ? area.y + (area.h - h) / 2 : area.y + area.h - h - 16, minY, maxY);
    }
    this.bubble!.setPosition(Math.round(x), Math.round(y)).setVisible(true);
  }

  // --- Skip -------------------------------------------------------------------------------------

  private confirmSkip() {
    if (this.confirmObjs.length) return;
    const cw = 250;
    const ch = 84;
    const cx = (W - cw) / 2;
    const cy = SCREEN.height / 2 - ch / 2;
    const bg = this.art ? nine(this, cx, cy, cw, ch, 'ui_panel_popup') : this.add.rectangle(cx, cy, cw, ch, COLORS.uiChip).setOrigin(0, 0);
    const title = createText(this, W / 2, cy + 18, this.expStep ? 'Skip the first trip?' : 'Skip the tutorial?', this.art ? PAPER_TEXT.title : '#ffffff').setOrigin(0.5, 0.5);
    const sub = createText(this, W / 2, cy + 34, this.expStep ? 'The Map stays open.' : 'Restart it any time in Settings.', this.art ? PAPER_TEXT.body : COLORS.muted, 8).setOrigin(0.5, 0.5);
    const no = makeButton(this, cx + 14, cy + ch - 30, 104, 22, 'Keep going', () => this.closeConfirm(), { style: 'secondary' });
    const yes = makeButton(this, cx + cw - 118, cy + ch - 30, 104, 22, 'Skip', () => {
      this.closeConfirm();
      if (this.expStep) skipExpTutorial(this.ctx.state);
      else skipTutorial(this.ctx.state);
      this.ctx.save();
    });
    this.confirmObjs = [bg, title, sub, ...no.objects, ...yes.objects];
    for (const o of this.confirmObjs) (o as unknown as Phaser.GameObjects.Components.Depth).setDepth(30);
  }

  private closeConfirm() {
    this.confirmObjs.forEach((o) => o.destroy());
    this.confirmObjs = [];
  }
}

/** Ids of every step, in order (analytics dashboards read tutorial_step_* by these). */
export const TUTORIAL_STEP_IDS = TUTORIAL_STEPS.map((s) => s.id);
