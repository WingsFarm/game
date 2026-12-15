import { formatNum } from '../core/format';
import Phaser from 'phaser';
import { BALANCE } from '../config/balance';
import { BUILDINGS, stationSlots } from '../config/buildings';
import { RECIPE_BY_ID, RecipeDef, recipesFor } from '../config/recipes';

/** First time a capacity limit binds (core/limits.ts): its upgrade shows up in the shop from now on. */
const LIMIT_TOASTS: Record<string, string> = {
  storage: 'Storage full! Bigger Warehouse is now in the Warehouse upgrades',
  truck: 'Truck full! Truck Load is now in the Warehouse upgrades',
  cart: 'Logs pile up at the cart: Quick Loading is now in its upgrades',
};
import { RESOURCE_BY_ID, RESOURCE_GROUPS } from '../config/resources';
import { ROLES } from '../config/roles';
import { BUILDING_ORDER, NAV, RES, SCREEN, WORLDS } from '../config/screens';
import { checkMapUnlock, expeditionBadge } from '../core/expeditions';
import { BottleneckMeter, suggestedUpgrade, upgradePlace } from '../core/advice';
import { STATION_TYPES } from '../config/stations';
import { UPGRADE_BY_ID, UPGRADES } from '../config/upgrades';
import { buildingAlerts } from '../core/alerts';
import { cityBadge, cityOpened, finishTutorial, mapUnlocked } from '../core/city';
import { onGameEvent } from '../core/events';
import { dateKey, shopBadge } from '../core/meta';
import { claimable, refreshMissions } from '../core/missions';
import { refreshDaily } from '../core/daily';
import { updateCollection } from '../core/collection';
import { multText } from '../core/market';
import { GEAR_BY_ID } from '../config/gear';
import { elementUpgrades } from '../core/elementUpgrades';
import { TasksBubble } from '../render/ui/TasksBubble';
import { tutorialActive, TutorialView } from '../core/tutorial';
import { adminGestureTap } from '../admin/access';
import { anchor, anchorFn } from '../render/anchors';
import { TASK_BY_ID } from '../config/missions';
import { changeRole, findStation, rolesUnlocked } from '../core/GameState';
import { applyOfflineProgress, doubleOfflineCoins, OfflineReport } from '../core/offline';
import { ads } from '../platform/ads';
import { notifications } from '../platform/notifications';
import { notifAskDue, notifAsked, notifOfflineSeen } from '../core/notifications';
import { StockSampler, storedResources } from '../core/storage';
import { truckLoad } from '../core/stats';
import { setAutoSell } from '../core/prices';
import { sellCategory, sellNow } from '../core/systems/truckSystem';
import { EarningsSampler } from '../core/birds';
import { playSfx } from '../platform/sound';
import { setRecipe, setStationOff, stationStatus } from '../core/systems/stationSystem';
import { isRecipeLocked, isTreeLocked, treeUnlock } from '../core/unlocks';
import { buyStationUpgrade, buyUpgrade, isMaxed, isVisible } from '../core/systems/upgradeSystem';
import { recipeUnlock } from '../core/unlocks';
import { GameState, PlotState } from '../core/types';
import { GameContext, getContext } from '../GameContext';
import { createText, UIText } from '../render/text';
import { makeAlertDot } from '../render/ui/alertDot';
import { Button, makeButton } from '../render/ui/Button';
import { icon, nine, PAPER_TEXT, panel, useArt } from '../render/ui/skin';
import { currentRecipeRow, recipeListRow, recipeRow, roleRow, Row, sectionRow, stationOffRow, sellSectionRow, truckSellRow, stationUpgradeRow, textRow, treeListRow, upgradeRow, workerTaskRow, workersSummaryRow } from '../render/ui/rows';
import { GROWN, STUMP, TREES, treesFor } from '../config/trees';
import { growthProgress, plannedTree, plantTree } from '../core/systems/treeSystem';
import { BirdFlyby } from '../render/views/BirdFlyby';
import { statusText } from '../render/views/StationView';
import { COLORS, NAV_ICONS } from '../render/visuals';
import { layoutCamera, layoutPoint } from '../render/resolution';
import { BushFrenzy } from '../render/views/BonusBush';
import { resetBushOnLoad } from '../core/bush';
import { currentGiant, formatBig } from '../core/giant';
import { GIANTS } from '../config/giantTrees';
import { eventDefs } from '../config/timedEvents';
import { gameNow } from '../core/clock';
import { currentTown, offerPrestige } from '../core/prestige';
import { updateEvents } from '../core/timedEvents';

type SheetSpec = { kind: 'upgrades'; building: string; element?: string } | { kind: 'workers' } | { kind: 'station'; id: string } | { kind: 'plot'; id: number } | { kind: 'truck' };

const W = SCREEN.width;
const PAD = SCREEN.sheet.pad;
const HEADER_H = 30;
/** Scrolling sheet bodies live at this x, drawn by their own clipping camera (off the main camera's view). */
const LIST_X = 10000;
/** Warehouse Storage/Sell switch: right of the "Full in" chip, under the title bar. */
const SELL_SWITCH_Y = SCREEN.view.y + 32;

/** The scrolling part of an open sheet: rows drawn by a camera clipped to the body area. */
interface SheetScroll {
  content: Phaser.GameObjects.Container;
  cam: Phaser.Cameras.Scene2D.Camera;
  thumb: Phaser.GameObjects.Rectangle;
  /** Sheet-local y where the scrolling part starts, and its visible height. */
  viewTop: number;
  viewH: number;
  contentH: number;
  scroll: number;
}


/** Titles of the sheets behind the small ⬆ next to a screen element. */
const ELEMENT_TITLES: Record<string, string> = { cart: 'Cart upgrades', plot: 'Tree upgrades' };

/** Upgrades listed in a sheet: prerequisites met, one-time unlocks disappear once bought, slot buttons live in the building. */
const sheetUpgrades = (state: GameState, sheet: string) =>
  UPGRADES.filter((u) => u.sheet === sheet && !u.slotButton && isVisible(state, u) && !(u.maxLevel === 1 && isMaxed(state, u)));

/** Status line of a plot pop-up: what the plot is doing, and the tree planned for the next replant. */
const plotStatus = (plot: PlotState | undefined) => {
  if (!plot) return '';
  const tree = TREES[plot.tree];
  const now =
    plot.stage === STUMP ? `Stump: replant to grow ${TREES[plannedTree(plot)].name}` : plot.stage === GROWN ? `${tree.name} ready to chop` : `${tree.name} growing ${Math.round(growthProgress(plot) * 100)}%`;
  return plot.plan && plot.stage !== STUMP ? `${now} · next: ${TREES[plot.plan].name}` : now;
};

const formatDuration = (s: number) => {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : m > 0 ? `${m}m ${Math.floor(s % 60)}s` : `${Math.floor(s)}s`;
};

/**
 * Always-running overlay: runs the simulation (so every building keeps working whatever screen
 * is open), autosave and offline catch-up, and draws the shared UI — top resource bar, bottom nav,
 * bottom sheets (upgrades per building, workers, station) and the "While you were away" popup.
 */
export class HudScene extends Phaser.Scene {
  private ctx!: GameContext;
  private screenId = 'map';
  private coinText!: UIText;
  /** Diamond counter (premium currency), right of the coins. */
  private diamondIcon!: Phaser.GameObjects.GameObject & { setX(x: number): unknown };
  private diamondText!: UIText;
  private shopBadge!: Phaser.GameObjects.Container;
  /** Red dot on the Tasks tab while a mission reward waits. */
  /** Floating Tasks button (the only way into Tasks besides the Shop card). */
  private tasksBubble!: TasksBubble;
  private nextClaimCheck = 0;
  private nextMissionCheck = 0;
  /** Golden-bird sales boost: "x5 0:24" chip under the top bar's right end while it runs. */
  private boostChip!: Phaser.GameObjects.Container;
  /** Warehouse only: [Storage | Sell] switch; Sell = the truck's sell list as a full-height page under it. */
  private sellSwitch!: { storage: Button; sell: Button };
  /** Toasts waiting their turn (one at a time; held during the tutorial). Same key = merged. */
  private heldToasts: { key: string; text: string; n: number }[] = [];
  private nextHeldToast = 0;
  private boostText!: UIText;
  private art = false;
  private navButtons: Record<string, Button> = {};
  private upgradesButton!: Button;
  /** Inside a building: back to Base and the building's name. */
  private titleBar!: { objects: Phaser.GameObjects.GameObject[]; title: UIText; base: Button };
  /** Red dot on the City tab; pointer above it during the tutorial. */
  private cityBadge!: Phaser.GameObjects.Container;
  /** Red dot on the Map tab while an expedition's loot waits to be opened. */
  private mapBadge!: Phaser.GameObjects.Container;
  private tutorialArrow!: Phaser.GameObjects.Container;
  private explainShown = false;
  private sheet: { spec: SheetSpec; key: string; container: Phaser.GameObjects.Container; rows: Row[]; top: number; scroll: SheetScroll | null } | null = null;
  private popup: Phaser.GameObjects.Container | null = null;
  private sampler = new StockSampler();
  /** Sales income over the last few minutes (locked plots show the time to afford them). */
  private income = new EarningsSampler(BALANCE.incomeWindow);
  /** Smoothed bottlenecks (Workers sheet hints) and the suggested upgrade, refreshed a few times a second. */
  private meter = new BottleneckMeter();
  private adviceDt = 0;
  private suggestedId: string | null = null;
  /** Page dots above the nav: which world (Village / Base / Forest / Giant Tree) is open. */
  private dots!: Phaser.GameObjects.Container;
  /** A screen slide (swipe or not) is running: no new swipe until it ends. */
  private sliding = false;
  /** The neighbor world shown beside the open one while a swipe drags (launched early so it slides in with the finger). */
  private peek: { id: string; dir: number; cam: Phaser.Cameras.Scene2D.Camera | null } | null = null;
  private nextSample = 0;
  private lastCoins = 0;
  /** Bonus Bush: ticks it, "Golden bush in ..." chip, the frenzy overlay and its end screen. */
  private bush!: BushFrenzy;

  constructor() {
    super('Hud');
  }

  create() {
    layoutCamera(this.cameras.main);
    this.ctx = getContext(this);
    this.art = useArt(this);
    this.lastCoins = this.ctx.state.coins;
    this.registry.set('sampler', this.sampler);
    this.registry.set('income', this.income);
    this.buildTopBar();
    this.buildNav();
    this.buildSellSwitch();
    this.upgradesButton = makeButton(this, W - 88, SCREEN.view.y + 6, 82, 22, 'Upgrades', () => this.toggleSheet({ kind: 'upgrades', building: this.screenId }), {
      icon: 'icon_upgrade',
      iconPos: 'left',
    });
    this.buildTitleBar();
    this.buildCityBadge();
    this.buildShopBadge();
    const mapTab = this.navButtons.region.bg;
    this.mapBadge = makeAlertDot(this, mapTab.x + mapTab.displayWidth - 9, mapTab.y + 7, 50);
    this.tasksBubble = new TasksBubble(this, () => this.goTo('tasks'));
    // First-time tutorial (TutorialScene): its tap targets up here, and what's open.
    for (const [id, b] of Object.entries(this.navButtons)) anchor(`nav:${id}`, b.bg);
    anchor('tasks:bubble', this.tasksBubble.root);
    anchor('top:coins', this.coinText as unknown as Phaser.GameObjects.GameObject);
    anchorFn('sheet', () => (this.sheet ? { x: 0, y: this.sheet.top, w: W, h: SCREEN.nav.y - this.sheet.top } : null));
    this.registry.set('tutorialView', (): TutorialView => ({ screen: this.screenId, sheet: this.sheet?.spec.kind ?? null }));
    const onCloseSheet = () => this.closeSheet();
    this.game.events.on('ui:closeSheet', onCloseSheet);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.game.events.off('ui:closeSheet', onCloseSheet));
    this.scene.launch('Tutorial');

    this.registry.set('uiBlocks', (x: number, y: number) => {
      if (this.popup) return true;
      if (y < SCREEN.topBarH || y >= SCREEN.nav.y) return true;
      if (this.tasksBubble.contains(x, y)) return true;
      if (this.sheet && y >= this.sheet.top) return true;
      if (this.inBuilding() && y < SCREEN.view.y + 32) return true; // title bar
      const b = this.upgradesButton.bg;
      return b.visible && x >= b.x && x < b.x + b.width && y >= b.y && y < b.y + b.height;
    });

    this.setupSheetScroll();
    this.buildDots();
    this.setupSwipe();
    this.time.addEvent({ delay: BALANCE.autosaveInterval * 1000, loop: true, callback: () => this.ctx.save() });
    // Back from the background (tab hidden / app paused): catch up like an offline session.
    // Phaser's RESUME passes only the paused time (ms); 0 when resumed by code (game.resume()).
    // ADMIN time skip: its offline report shows like a real one.
    this.game.events.on('admin:offlineReport', (report: OfflineReport) => this.showPopup(report));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.game.events.off('admin:offlineReport'));
    const onResume = (pausedMs: number) => {
      const report = applyOfflineProgress(this.ctx.state, pausedMs / 1000);
      if (report) this.showPopup(report);
    };
    // 'workers' = the House (tapped on the map): it's a sheet, not a screen.
    const onGoto = (id: string) => (id === 'workers' ? this.toggleSheet({ kind: 'workers' }) : this.goTo(id));
    const onStation = (id: string) => this.openSheet({ kind: 'station', id });
    const onPlot = (id: number) => this.openSheet({ kind: 'plot', id });
    const onTruck = () => this.openSheet({ kind: 'truck' });
    // A screen asks for its upgrades sheet (the House).
    const onUpgrades = (building: string) => this.toggleSheet({ kind: 'upgrades', building });
    // The small ⬆ next to the cart / a plot: just that element's upgrades.
    const onElementUpgrades = (building: string, element: string) => this.toggleSheet({ kind: 'upgrades', building, element });
    // Level-up toast.
    const offEvents = onGameEvent((name, data) => {
      if (name === 'big_order_posted') this.toast(`Big Order in the Village: ${data.title}!`);
      if (name === 'big_order_completed') this.toast(`${data.title} filled! +${formatBig(Number(data.reward))} coins, +${data.xp} rep${data.gear ? `, ${GEAR_BY_ID[String(data.gear)]?.name}` : `, +${data.diamonds} diamonds`}`);
      if (name === 'big_order_expired') this.toast(`Out of time: the ${data.title} went ahead without us`);
      if (name === 'giant_felled') this.toast(`TIMBER! The ${GIANTS[Number(data.index)]?.name ?? 'giant'} fell: new trees and recipes unlocked`);
      if (name === 'city_level_up') this.toast(`Village level ${data.level}! The village grows: bigger orders, new unlocks`);
      if (name === 'mission_completed' && data.type !== 'milestone') this.toast(`Task done: ${TASK_BY_ID[String(data.id)]?.text(this.missionTarget(String(data.id))) ?? 'claim it in Tasks'}`, 'task', (n) => `${n} tasks done: claim them in Tasks`);
      if (name === 'mission_completed' && data.type === 'milestone') this.toast('Milestone reached! Claim it in Tasks', 'milestone', (n) => `${n} milestones reached! Claim them in Tasks`);
      if (name === 'upgrade_bought' && UPGRADE_BY_ID[String(data.id)]?.effect.type === 'unlockRecipe') {
        const r = RECIPE_BY_ID[(UPGRADE_BY_ID[String(data.id)].effect as { recipe: string }).recipe];
        this.toast(`New recipe: ${r?.name ?? 'unlocked'}`, 'recipe', (n) => `${n} new recipes unlocked`);
      }
      if (name === 'collection_started') this.toast(`Your Collection Book: ${data.entries} ${Number(data.entries) === 1 ? 'entry' : 'entries'} so far, ${data.reward}`);
      if (name === 'collection_discovered' && !data.backfill) this.toast(`New in the Collection Book: ${data.name}  ${data.reward}`, 'collection', (n) => `${n} new entries in the Collection Book`);
      if (name === 'collection_page_completed') this.toast(`${data.title} page complete! Claim its reward in the Collection Book`);
      if (name === 'event_started') this.toast(`${eventDefs().find((d) => d.id === data.id)?.name ?? 'An event'} has begun: tap its banner on Base`);
      if (name === 'event_completed') this.toast('The event is over! Its shop stays open for a day');
      if (name === 'map_unlocked') this.toast('The Map is open: send workers on expeditions!');
      if (name === 'expedition_returned') this.toast(`Your crew is back from the ${data.name}!${this.screenId === 'region' ? '' : ' See the Map'}`);
      if (name === 'expedition_level_up') this.toast(`Expedition Level ${data.level}!`);
      if (name === 'limit_hit') this.toast(LIMIT_TOASTS[String(data.limit)] ?? 'Something is full');
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, offEvents);
    this.game.events.on(Phaser.Core.Events.RESUME, onResume);
    this.game.events.on('ui:goto', onGoto);
    // A tapped notification opens its screen (a tap that launched the game is replayed now).
    notifications.setTapHandler((tap) => onGoto(tap.screen));
    this.game.events.on('ui:station', onStation);
    this.game.events.on('ui:plot', onPlot);
    this.game.events.on('ui:truck', onTruck);
    this.game.events.on('ui:upgrades', onUpgrades);
    this.game.events.on('ui:elementUpgrades', onElementUpgrades);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.game.events.off(Phaser.Core.Events.RESUME, onResume);
      this.game.events.off('ui:goto', onGoto);
      notifications.setTapHandler(null);
      this.game.events.off('ui:station', onStation);
      this.game.events.off('ui:plot', onPlot);
      this.game.events.off('ui:truck', onTruck);
      this.game.events.off('ui:upgrades', onUpgrades);
      this.game.events.off('ui:elementUpgrades', onElementUpgrades);
    });

    this.scene.launch(this.screenId);
    const report = this.registry.get('offlineReport') as OfflineReport | null;
    if (report) this.showPopup(report);
    // Just moved to a new town (PrestigeScene reloads the game).
    const p = this.ctx.state.meta.prestige;
    if (p?.welcome) {
      delete p.welcome;
      this.toast(`Welcome to ${currentTown(this.ctx.state).name}! Spend your stars on the Map`);
    }
    // Bonus birds over every screen (registry 'birds': dev can call .spawnNow()).
    this.registry.set('birds', new BirdFlyby(this, this.ctx));
    // Bonus Bush (a bush standing when the game was closed is gone now).
    resetBushOnLoad(this.ctx.state);
    this.bush = new BushFrenzy(this, this.ctx);
  }

  update(_time: number, deltaMs: number) {
    const { state, sim } = this.ctx;
    sim.update(deltaMs / 1000);
    this.registry.set('hudPopup', !!this.popup);
    // How much of the view an open sheet covers (building screens lift their ground floor above it).
    this.registry.set('sheetH', this.sheet ? Math.max(0, SCREEN.nav.y - this.sheet.top) : 0);
    if (this.heldToasts.length && !tutorialActive(state) && this.time.now >= this.nextHeldToast) {
      this.nextHeldToast = this.time.now + 2200;
      this.showToast(this.heldToasts.shift()!.text);
    }
    if (sim.time >= this.nextSample) {
      this.sampler.push(sim.time, state.stock);
      this.income.push(sim.time, state.stats.earned);
      this.nextSample = sim.time + 1;
    }
    this.updateTopBar(state);
    this.updateSellSwitch();
    this.adviceDt += deltaMs / 1000;
    if (this.adviceDt >= 0.25) {
      this.meter.update(state, this.adviceDt);
      this.suggestedId = suggestedUpgrade(state, this.meter.active())?.id ?? null;
      this.adviceDt = 0;
    }
    this.dots.setVisible(WORLDS.includes(this.screenId) && !this.sheet && !this.popup);
    // Building screens belong to Base.
    // Buildings and the House sit on the Base street: Base stays lit.
    const tab = this.inBuilding() || this.screenId === 'house' || this.screenId === 'collection' ? 'map' : this.screenId;
    for (const n of NAV) this.navButtons[n.id].setStyle(n.id === tab ? 'active' : 'secondary');
    this.navButtons.workers.setStyle(this.sheet?.spec.kind === 'workers' ? 'active' : 'secondary');
    this.navButtons.shop.setStyle(this.screenId === 'shop' ? 'active' : 'secondary');
    // Missions: roll new daily / weekly tasks at midnight, report completions (once a second).
    if (this.time.now >= this.nextMissionCheck) {
      this.nextMissionCheck = this.time.now + 1000;
      refreshMissions(state, dateKey(new Date()));
      // New day: market prices and the Big Order.
      refreshDaily(state, Date.now());
      // Collection Book: anything made or obtained for the first time.
      updateCollection(state);
      checkMapUnlock(state);
      updateEvents(state, gameNow());
      if (offerPrestige(state)) this.toast('A buyer wants your lumber yard! See the Map');
      this.maybeAskNotifications(state);
    }
    this.updateLockedTabs(state);
    const inBuilding = this.inBuilding();
    this.upgradesButton.setVisible(inBuilding || this.screenId === 'city');
    if (inBuilding) this.upgradesButton.setStyle(buildingAlerts(state, this.screenId).upgrade ? 'primary' : 'secondary');
    else this.upgradesButton.setStyle('secondary');
    this.updateTitleBar();
    this.updateTutorial(state);
    if (this.sheet) {
      const key = this.sheetKey(this.sheet.spec);
      if (key !== this.sheet.key) this.openSheet(this.sheet.spec, false, this.sheet.scroll?.scroll ?? 0);
      this.sheet?.rows.forEach((r) => r.update(state));
      this.layoutScroll();
    }
    // No Bonus Bush during the first-time tutorial.
    if (!tutorialActive(state)) this.bush.update(deltaMs / 1000, this.screenId, !!this.sheet || !!this.popup);
    this.coinPop(state);
  }

  // --- Screens ---------------------------------------------------------------------------

  /** Offer notifications once, at a calm moment after the first offline return / Giant progress. */
  private maybeAskNotifications(state: GameState) {
    if (!notifAskDue(state) || !notifications.supported || this.popup || this.sheet || tutorialActive(state) || this.scene.isActive('NotifAsk')) return;
    // Not over a card or a loot reveal on the Map screen.
    const region = this.registry.get('regionView') as (() => { popup: string | null }) | null | undefined;
    if (region?.().popup) return;
    // Already decided at the system level (reinstall, browser setting): nothing to ask.
    if (notifications.permission !== 'prompt') return notifAsked(state, notifications.permission === 'granted' ? 'granted' : 'denied');
    this.scene.launch('NotifAsk');
  }

  private inBuilding() {
    return BUILDING_ORDER.includes(this.screenId);
  }

  private goTo(id: string) {
    // Any tab or screen change closes the open sheet (also tapping the tab you're on).
    this.closeSheet();
    if (id === 'region' && !mapUnlocked(this.ctx.state)) return this.toast(`Map: village level ${BALANCE.city.mapUnlockLevel}, or fell the ${GIANTS.find((g) => g.id === BALANCE.expeditions.unlockGiant)?.name ?? 'Giant Tree'}`);
    if (id === 'shop' && !this.scene.get('shop')) return this.toast('Shop coming soon');
    if (id === 'city') cityOpened(this.ctx.state);
    if (id === this.screenId) return;
    const from = WORLDS.indexOf(this.screenId);
    const to = WORLDS.indexOf(id);
    // Between worlds (nav tap or swipe): slide in from the side it lies on along the street.
    if (from >= 0 && to >= 0 && !this.sliding) return this.slideTo(id, to > from ? 1 : -1);
    this.scene.stop(this.screenId);
    this.screenId = id;
    this.scene.launch(id);
  }

  // --- Swipe between worlds ---------------------------------------------------------------

  private worldCam(id: string): Phaser.Cameras.Scene2D.Camera | null {
    const sc = this.scene.get(id);
    return sc && this.scene.isActive(id) ? sc.cameras.main : null;
  }

  /**
   * Slide the open world out and `id` in (300 ms). dir 1: the new world is to the right (it comes in from
   * the right). Starts from wherever a drag left the open screen.
   */
  private slideTo(id: string, dir: number) {
    const old = this.screenId;
    const oldCam = this.worldCam(old);
    const startX = oldCam?.x ?? 0;
    const w = SCREEN.width * RES;
    this.screenId = id;
    const next = this.scene.get(id);
    const peek = this.peek;
    this.peek = null;
    const run = (cam: Phaser.Cameras.Scene2D.Camera) => {
      const offset = { t: 0 };
      const place = () => {
        const x = Math.round(startX + (-dir * w - startX) * offset.t);
        oldCam?.setPosition(x, oldCam.y);
        cam.setPosition(x + dir * w, cam.y);
      };
      place();
      this.tweens.add({
        targets: offset,
        t: 1,
        duration: 300,
        ease: 'Cubic.easeOut',
        onUpdate: place,
        onComplete: () => {
          cam.setPosition(0, cam.y);
          if (old !== this.screenId) this.scene.stop(old);
          else oldCam?.setPosition(0, oldCam.y);
          this.sliding = false;
        },
      });
    };
    // Already beside the open screen (swipe peek): slide on from where the finger left it.
    if (peek?.id === id && peek.cam) {
      this.sliding = true;
      run(peek.cam);
      return;
    }
    if (this.scene.isActive(id) || !next) {
      // Still running from an earlier slide: just switch.
      if (old !== id) this.scene.stop(old);
      return;
    }
    this.sliding = true;
    next.events.once(Phaser.Scenes.Events.CREATE, () => run(next.cameras.main));
    this.scene.launch(id);
  }

  /**
   * Where a sideways swipe leads. Worlds: the next world along the street (Village <-> Base <-> Forest
   * <-> Giant Tree), none past the ends. Buildings on the Base street (and the House): back to Base,
   * either way. dir 1 = swiping left (the next screen comes in from the right).
   */
  private swipeTarget(dir: number): string | undefined {
    const i = WORLDS.indexOf(this.screenId);
    if (i >= 0) return WORLDS[i + dir];
    return this.inBuilding() || this.screenId === 'house' ? 'map' : undefined;
  }

  /** Show the screen on side `dir` next to the open one while dragging (launch it off-screen). */
  private showPeek(dir: number, dx: number) {
    const id = this.swipeTarget(dir);
    if (this.peek && this.peek.id !== id) this.dropPeek();
    if (!id) return;
    if (!this.peek) {
      if (this.scene.isActive(id)) return;
      const peek: { id: string; dir: number; cam: Phaser.Cameras.Scene2D.Camera | null } = { id, dir, cam: null };
      this.peek = peek;
      const sc = this.scene.get(id);
      sc.events.once(Phaser.Scenes.Events.CREATE, () => {
        peek.cam = sc.cameras.main;
        peek.cam.setPosition(SCREEN.width * RES * 2, peek.cam.y); // off-screen until the next move places it
      });
      this.scene.launch(id);
    }
    this.peek.cam?.setPosition(Math.round((dx + dir * SCREEN.width) * RES), this.peek.cam.y);
  }

  /** A swipe was dropped or turned around: slide the peeked world back out and stop it. */
  private dropPeek() {
    const peek = this.peek;
    this.peek = null;
    if (!peek) return;
    const stop = () => peek.id !== this.screenId && this.scene.stop(peek.id);
    if (!peek.cam) return stop();
    this.tweens.add({ targets: peek.cam, x: peek.dir * SCREEN.width * RES, duration: 160, ease: 'Quad.easeOut', onComplete: stop });
  }

  /**
   * Horizontal swipe: Village <-> Base <-> Forest <-> Giant Tree; inside a building it goes back to Base
   * (swipeTarget). Starts only inside the middle 80% of the
   * width (the edges belong to the phone's back gesture), inside the view, not on a sheet / popup / title
   * bar / press-button. Locks to sideways once it moves clearly sideways (vertical drags keep scrolling);
   * the screen follows the finger and either slides on (a quarter of the width or a flick) or springs back.
   */
  private setupSwipe() {
    const W_PX = SCREEN.width;
    let start: { x: number; y: number; t: number } | null = null;
    let mode: 'h' | 'v' | null = null;
    let dx = 0;
    let rawDx = 0;
    const neighbor = (d: number) => this.swipeTarget(d);
    const setMode = (m: 'h' | 'v' | null) => {
      mode = m;
      this.registry.set('gesture', m);
    };
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      start = null;
      setMode(null);
      if (this.sliding || this.bush.active || !this.swipeTarget(1) && !this.swipeTarget(-1)) return;
      const { x, y } = layoutPoint(p);
      const blocks = this.registry.get('uiBlocks') as (x: number, y: number) => boolean;
      if (x < W_PX * 0.1 || x > W_PX * 0.9 || blocks(x, y)) return;
      // Not from a button that acts on press.
      const sc = this.scene.get(this.screenId);
      const hits = sc.input.hitTestPointer(p) as Phaser.GameObjects.GameObject[];
      if (hits.some((o) => o.getData?.('pressButton'))) return;
      start = { x, y, t: this.time.now };
      dx = 0;
      rawDx = 0;
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!start || !p.isDown) return;
      const pt = layoutPoint(p);
      const mx = pt.x - start.x;
      const my = pt.y - start.y;
      if (!mode) {
        if (Math.abs(mx) > 12 && Math.abs(mx) > Math.abs(my) * 1.5) setMode('h');
        else if (Math.abs(my) > 12) setMode('v');
      }
      rawDx = mx;
      if (mode !== 'h') return;
      // Follow the finger; past the first / last world it only gives a little.
      dx = neighbor(mx < 0 ? 1 : -1) ? mx : mx * 0.25;
      this.worldCam(this.screenId)?.setPosition(Math.round(dx * RES), this.worldCam(this.screenId)!.y);
      this.showPeek(mx < 0 ? 1 : -1, dx);
    });
    const end = () => {
      if (!start) return;
      const wasH = mode === 'h';
      const dt = Math.max(1, this.time.now - start.t);
      start = null;
      // Clear after this frame's other pointerup handlers (taps) have seen it.
      this.time.delayedCall(0, () => setMode(null));
      if (!wasH) return;
      const mx = rawDx;
      const flick = Math.abs(mx) / dt > 0.5 && Math.abs(mx) > 30;
      const target = neighbor(mx < 0 ? 1 : -1);
      if (target && (Math.abs(mx) > W_PX * 0.25 || flick)) {
        this.closeSheet();
        if (target === 'city') cityOpened(this.ctx.state);
        this.slideTo(target, mx < 0 ? 1 : -1);
        return;
      }
      // Spring back.
      this.dropPeek();
      const cam = this.worldCam(this.screenId);
      if (cam) this.tweens.add({ targets: cam, x: 0, duration: 160, ease: 'Quad.easeOut' });
    };
    this.input.on('pointerup', end);
    this.input.on('pointerupoutside', end);
  }

  /** Page dots: one per world, the open one lit, above the nav's middle. */
  private buildDots() {
    const gap = 10;
    const y = SCREEN.nav.y - 7;
    const bg = this.add.rectangle(0, 0, WORLDS.length * gap + 8, 10, 0x21101b, 0.55);
    const dots = WORLDS.map((_, i) => this.add.circle((i - (WORLDS.length - 1) / 2) * gap, 0, 2.5, 0xffffff, 0.45));
    this.dots = this.add.container(W / 2, y, [bg, ...dots]).setDepth(45);
    const refresh = () => {
      const at = WORLDS.indexOf(this.screenId);
      dots.forEach((d, i) => d.setRadius(i === at ? 3.5 : 2.5).setFillStyle(i === at ? 0xefc65a : 0xffffff, i === at ? 1 : 0.45));
    };
    this.events.on(Phaser.Scenes.Events.UPDATE, refresh);
  }

  // --- Top bar & nav ---------------------------------------------------------------------

  private buildTopBar() {
    const h = SCREEN.topBarH;
    const cy = this.art ? 10 : h / 2; // the kit's bar has a 5px ledge at the bottom
    panel(this, 0, 0, W, h, 'top');
    if (this.art) icon(this, 11, cy, 'icon_coins');
    else this.add.circle(10, cy, 5, COLORS.coin);
    this.coinText = createText(this, this.art ? 21 : 18, cy, '').setOrigin(0, 0.5);
    this.diamondIcon = this.art ? icon(this, 0, cy, 'icon_diamond') : this.add.rectangle(0, cy, 6, 6, 0x4f9de0).setAngle(45);
    this.diamondText = createText(this, 0, cy, '').setOrigin(0, 0.5);
    // Which build this is (commit + build time), small in the right corner: handy when testing on a phone.
    // ADMIN: 5 quick taps on it ask for the admin PIN (admin/access.ts).
    const build = createText(this, W - 30, cy, __BUILD__, COLORS.muted, 8).setOrigin(1, 0.5).setAlpha(0.7);
    (build as unknown as Phaser.GameObjects.GameObject).setInteractive().on('pointerdown', () => adminGestureTap());
    // Settings (sound): a gear in the top-right corner.
    makeButton(this, W - 26, cy - 9, 22, 18, '', () => this.scene.launch('Settings'), { style: 'secondary', icon: 'icon_settings' });
    this.buildBoostChip();
  }

  private buildBoostChip() {
    this.boostText = createText(this, 0, 0, '', '#2b1d22', 10).setOrigin(0.5, 0.5);
    const bg = this.add.rectangle(0, 0, 56, 16, 0xefc65a).setStrokeStyle(1, 0x8a3510);
    this.boostChip = this.add.container(W - 34, SCREEN.topBarH + 12, [bg, this.boostText]).setDepth(60).setVisible(false);
    // Gentle pulse while a boost runs.
    this.tweens.add({ targets: this.boostChip, scale: { from: 1, to: 1.08 }, duration: 500, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }

  private updateBoostChip(state: GameState) {
    const { mult, left } = state.boost;
    this.boostChip.setVisible(left > 0);
    if (left <= 0) return;
    const s = Math.ceil(left);
    this.boostText.setText(`x${mult}  ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
    // Blink through the last 5 seconds.
    this.boostChip.setAlpha(left < 5 && Math.floor(left * 4) % 2 === 0 ? 0.45 : 1);
  }

  private updateTopBar(state: GameState) {
    this.updateBoostChip(state);
    this.coinText.setText(formatNum(Math.floor(state.coins)));
    let x = Math.max(62, this.coinText.x + this.coinText.width + 10);
    const gemW = this.art ? 17 : 8;
    this.diamondIcon.setX(x + Math.floor(gemW / 2));
    this.diamondText.setX(x + gemW + 2).setText(String(state.meta.diamonds));
    // Only global currencies up here: item counts live in the Warehouse (there will be many products).
  }

  private buildSellSwitch() {
    const w = 52;
    const h = 20;
    const x = W - 6 - w * 2;
    const y = SELL_SWITCH_Y;
    const opt = { style: 'secondary' as const, textSize: this.art ? 9 : undefined };
    this.sellSwitch = {
      storage: makeButton(this, x, y, w, h, 'Storage', () => this.sheet?.spec.kind === 'truck' && this.closeSheet(), opt),
      sell: makeButton(this, x + w, y, w, h, 'Sell', () => this.sheet?.spec.kind !== 'truck' && this.openSheet({ kind: 'truck' }), opt),
    };
    anchor('warehouse:sell', this.sellSwitch.sell.bg);
    // Above the sheets (depth 100): the switch stays visible over the sell page.
    for (const b of Object.values(this.sellSwitch)) for (const o of b.objects) (o as unknown as Phaser.GameObjects.Components.Depth).setDepth(110);
  }

  private updateSellSwitch() {
    const on = this.screenId === 'warehouse';
    const selling = on && this.sheet?.spec.kind === 'truck';
    this.sellSwitch.storage.setVisible(on).setStyle(selling ? 'secondary' : 'active');
    this.sellSwitch.sell.setVisible(on).setStyle(selling ? 'active' : 'secondary');
  }

  private buildNav() {
    const { y, h } = SCREEN.nav;
    panel(this, 0, y, W, h, 'nav');
    // Workers: hire workers, roles and worker upgrades (a sheet, not a screen). Shop: a screen once it exists.
    // Tasks has no tab: the floating TasksBubble is its entry point.
    const items = [...NAV, { id: 'workers', label: 'Workers' }, { id: 'shop', label: 'Shop' }];
    const bw = W / items.length;
    items.forEach((n, i) => {
      const onPress = n.id === 'workers' ? () => this.toggleSheet({ kind: 'workers' }) : () => this.goTo(n.id);
      const x0 = Math.round(i * bw) + 1;
      this.navButtons[n.id] = makeButton(this, x0, y + 6, Math.round((i + 1) * bw) - x0 - 1, h - 9, n.label, onPress, {
        style: 'secondary',
        icon: NAV_ICONS[n.id],
        textSize: this.art ? 9 : undefined,
      });
    });
  }

  /** Map (City level) and Shop (until a 'shop' scene exists) show a padlock and dim. */
  private updateLockedTabs(state: GameState) {
    const locked: Record<string, boolean> = { region: !mapUnlocked(state), shop: !this.scene.get('shop') };
    for (const [id, on] of Object.entries(locked)) {
      const b = this.navButtons[id];
      if (!b) continue;
      b.icon?.setFrame(on ? 'icon_lock' : NAV_ICONS[id]);
      b.label.setAlpha(on ? 0.55 : 1);
      b.icon?.setAlpha(on ? 0.7 : 1);
    }
  }

  /** Dot on the Shop tab when a free reward, an achievement or an affordable upgrade waits there. */
  private buildShopBadge() {
    const b = this.navButtons.shop.bg;
    const dot = this.add.circle(0, 0, 6, 0x4f9de0).setStrokeStyle(1, 0x21101b);
    const mark = createText(this, 0, 0, '!', '#ffffff', 8).setOrigin(0.5, 0.5);
    this.shopBadge = this.add.container(b.x + b.displayWidth - 9, b.y + 7, [dot, mark]).setDepth(50).setVisible(false);
    this.tweens.add({ targets: this.shopBadge, scale: { from: 1, to: 1.2 }, duration: 450, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }

  /** Target of a rolled daily / weekly task (for the "Task done" toast). */
  private missionTarget(id: string): number {
    const { daily, weekly } = this.ctx.state.meta.missions;
    return [...daily.tasks, ...weekly.tasks].find((t) => t.id === id)?.target ?? 0;
  }

  private buildCityBadge() {
    const b = this.navButtons.city.bg;
    const bw = b.displayWidth; // art buttons are NineSlices scaled down from kit px
    const x = b.x + bw - 9;
    const y = b.y + 7;
    const dot = this.add.circle(0, 0, 6, 0xc4413a).setStrokeStyle(1, 0x21101b);
    const mark = createText(this, 0, 0, '!', '#ffffff', 8).setOrigin(0.5, 0.5);
    this.cityBadge = this.add.container(x, y, [dot, mark]).setDepth(50).setVisible(false);
    this.tweens.add({ targets: this.cityBadge, scale: { from: 1, to: 1.2 }, duration: 450, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    // Tutorial pointer above the City tab.
    const cx = b.x + bw / 2;
    const arrow = this.add.triangle(0, 0, -7, -6, 7, -6, 0, 4, 0xefc65a).setStrokeStyle(1, 0x21101b);
    const label = createText(this, 0, -16, 'A customer is waiting!', '#efc65a', 8).setOrigin(0.5, 0.5);
    const shade = this.add.rectangle(0, -16, label.width + 10, 13, 0x21101b, 0.85);
    this.tutorialArrow = this.add.container(Phaser.Math.Clamp(cx, label.width / 2 + 8, W - label.width / 2 - 8), SCREEN.nav.y - 4, [shade, label, arrow]).setDepth(60).setVisible(false);
    arrow.x = cx - this.tutorialArrow.x;
    this.tweens.add({ targets: this.tutorialArrow, y: SCREEN.nav.y - 9, duration: 420, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }

  /** Top of building screens: [Base] [Building name] (the Upgrades button sits on the right). */
  private buildTitleBar() {
    const y = SCREEN.view.y + 6;
    const base = makeButton(this, 6, y, 54, 22, 'Base', () => this.goTo('map'), { style: 'secondary', icon: 'icon_nav_map', iconPos: 'left', textSize: 8 });
    // Name plate between Base and Upgrades (W - 88).
    const px = 66;
    const pw = W - 88 - 6 - px;
    const plate = this.art ? nine(this, px, y, pw, 22, 'ui_panel_popup') : this.add.rectangle(px, y, pw, 22, COLORS.uiChip).setOrigin(0, 0);
    const title = createText(this, px + pw / 2, y + 11, '', this.art ? PAPER_TEXT.title : '#ffffff').setOrigin(0.5, 0.5);
    const objects = [...base.objects, plate, title];
    for (const o of objects) (o as unknown as Phaser.GameObjects.Components.Depth).setDepth?.(40);
    this.titleBar = { objects, title, base };
  }

  private updateTitleBar() {
    const show = this.inBuilding();
    for (const o of this.titleBar.objects) (o as unknown as Phaser.GameObjects.Components.Visible).setVisible(show);
    if (show) this.titleBar.title.setText(BUILDINGS[this.screenId]?.name ?? (this.screenId === 'giant' ? currentGiant(this.ctx.state).name : this.screenId));
  }

  /** City badge, tutorial pointer to the City tab, and the "how orders work" popup after the first delivery. */
  private updateTutorial(state: GameState) {
    this.cityBadge.setVisible(this.screenId !== 'city' && cityBadge(state));
    this.mapBadge.setVisible(this.screenId !== 'region' && expeditionBadge(state));
    this.shopBadge.setVisible(this.screenId !== 'shop' && !!this.scene.get('shop') && shopBadge(state, dateKey(new Date())));
    // Tasks bubble: hidden on the Tasks screen and under a sheet; the claimable count twice a second.
    // Not on Tasks (it's there) nor the Shop (it would sit on the first row's buy button).
    this.tasksBubble.setVisible(this.screenId !== 'tasks' && this.screenId !== 'shop' && this.screenId !== 'collection' && this.screenId !== 'prestige' && this.screenId !== 'event' && !this.sheet && !this.popup);
    if (this.time.now >= this.nextClaimCheck) {
      this.nextClaimCheck = this.time.now + 500;
      this.tasksBubble.setCount(Object.values(claimable(state)).reduce((a, n) => a + n, 0));
    }
    // The first-time tutorial (TutorialScene) points the way itself while it runs.
    const guided = tutorialActive(state);
    this.tutorialArrow.setVisible(!guided && state.tutorial.step === 'openCity' && this.screenId !== 'city' && !this.popup);
    if (!guided && state.tutorial.step === 'explain' && !this.popup && !this.explainShown) {
      this.explainShown = true;
      this.showMessage('First order delivered!', [
        'Village orders pay more than the truck,',
        'and give Reputation. Reputation grows',
        'the village: bigger orders, new',
        'products, and later the Map.',
        'Tip: Reserve products in the Warehouse',
        'so the truck keeps them for orders.',
      ], () => {
        finishTutorial(this.ctx.state);
        this.ctx.save();
      });
    }
  }

/**
   * Short message above the nav that fades out. They queue (one every 2.2 s, none over the tutorial);
   * a burst with the same key becomes one toast, worded by `many` ("3 new recipes unlocked").
   */
  private toast(text: string, key = text, many?: (n: number) => string) {
    const same = this.heldToasts.find((t) => t.key === key);
    if (same) {
      same.n++;
      same.text = many ? many(same.n) : text;
      return;
    }
    // During the tutorial only the latest few are kept.
    this.heldToasts = [...this.heldToasts, { key, text, n: 1 }].slice(tutorialActive(this.ctx.state) ? -2 : -6);
  }

  private showToast(text: string) {
    const t = createText(this, W / 2, SCREEN.nav.y - 18, text, '#ffffff', 8).setOrigin(0.5, 0.5).setDepth(1001);
    const bg = this.add.rectangle(W / 2, SCREEN.nav.y - 18, t.width + 14, 16, 0x21101b, 0.9).setDepth(1000);
    this.tweens.add({ targets: [t, bg], alpha: 0, delay: 1600, duration: 400, onComplete: () => (t.destroy(), bg.destroy()) });
  }

  /** Modal card with a title, a few lines and an OK button. */
  private showMessage(titleText: string, lines: string[], onOk: () => void) {
    this.popup?.destroy();
    this.destroySheet();
    const w = 280;
    const h = 48 + lines.length * 12 + 34;
    const top = SCREEN.height / 2 - h / 2;
    const ink = this.art ? PAPER_TEXT : { title: undefined, body: COLORS.muted, highlight: '#f2c94c' };
    const dim = this.add.rectangle(0, 0, W, SCREEN.height, 0x000000, 0.55).setOrigin(0, 0).setInteractive();
    const box = panel(this, W / 2 - w / 2, top, w, h, 'popup');
    const title = createText(this, W / 2, top + 12, titleText, ink.title).setOrigin(0.5, 0);
    const body = lines.map((l, i) => createText(this, W / 2, top + 34 + i * 12, l, ink.body, 8).setOrigin(0.5, 0));
    const ok = makeButton(this, W / 2 - 34, top + h - 32, 68, 24, 'OK', () => {
      this.popup?.destroy();
      this.popup = null;
      onOk();
    });
    this.popup = this.add.container(0, 0, [dim, box, title, ...body, ...ok.objects]).setDepth(1000);
  }

  // --- Bottom sheets ---------------------------------------------------------------------

  private toggleSheet(spec: SheetSpec) {
    if (this.sheet && this.sheetKey(this.sheet.spec) === this.sheetKey(spec)) this.closeSheet();
    else this.openSheet(spec);
  }

  /** Rebuild when what the sheet lists changes (new upgrades visible, roles unlocked...). */
  private sheetKey(spec: SheetSpec): string {
    const { state } = this.ctx;
    if (spec.kind === 'upgrades' && spec.element) return `e:${spec.element}:` + elementUpgrades(state, spec.element).map((u) => u.id).join(',');
    if (spec.kind === 'upgrades') return `u:${spec.building}:` + sheetUpgrades(state, spec.building).map((u) => u.id).join(',');
    if (spec.kind === 'workers') return `w:${rolesUnlocked(state)}:` + sheetUpgrades(state, 'workers').map((u) => u.id).join(',');
    // Plot: rebuild when a tree unlocks.
    if (spec.kind === 'plot') {
      const plot = state.plots.find((p) => p.id === spec.id);
      return `p:${spec.id}:` + (plot ? treesFor(TREES[plot.tree].building).filter((t) => !isTreeLocked(state, t.id)).map((t) => t.id).join(',') : '');
    }
    // Truck: rebuild when a new good comes into play.
    if (spec.kind === 'truck') return 't:' + storedResources(state).map((r) => r.id).join(',');
    // Station: rebuild when a recipe unlocks (picker buttons show the lock state).
    const st = findStation(state, spec.id);
    return `s:${spec.id}:` + (st ? recipesFor(st.type).filter((r) => !isRecipeLocked(state, r)).map((r) => r.id).join(',') : '');
  }

  /** After a SELL / SELL ALL: save, and coins float up from the coin counter. */
  private sellByHand(coins: number) {
    if (coins <= 0) return;
    this.ctx.save();
    playSfx('coin');
    const t = createText(this, this.coinText.x + this.coinText.width + 4, this.coinText.y, `+${formatNum(coins)}`, '#f2c94c').setOrigin(0, 0.5).setDepth(120);
    this.tweens.add({ targets: t, y: t.y + 14, alpha: 0, duration: 900, onComplete: () => t.destroy() });
  }

  private openSheet(spec: SheetSpec, animate = true, keepScroll = 0) {
    const { state } = this.ctx;
    this.destroySheet();
    const rows: Row[] = [];
    let y = HEADER_H;
    /** Rows from here down scroll when the sheet is taller than maxH. */
    let scrollFrom = HEADER_H;
    let maxH = SCREEN.sheet.maxH;
    /** Fixed sheet height (a page), else it fits its rows up to maxH. */
    let fullH = 0;
    const rowTops: number[] = [];
    const add = (row: Row) => {
      rows.push(row);
      rowTops.push(y);
      y += row.height;
    };
    let title = '';
    if (spec.kind === 'upgrades' && spec.element) {
      title = ELEMENT_TITLES[spec.element] ?? 'Upgrades';
      for (const def of elementUpgrades(state, spec.element)) add(upgradeRow(this, y, W, def, () => this.buy(def.id), () => this.suggestedId === def.id));
      if (spec.element === 'cart') add(textRow(this, y, () => 'Tap the cart or the logs to load faster. "Go" sends it early.'));
    } else if (spec.kind === 'upgrades') {
      const names: Record<string, string> = { city: 'Village', giant: 'Giant Tree', house: 'House' };
      title = `${BUILDINGS[spec.building]?.name ?? names[spec.building] ?? 'Village'} upgrades`;
      for (const def of sheetUpgrades(state, spec.building)) add(upgradeRow(this, y, W, def, () => this.buy(def.id), () => this.suggestedId === def.id));
      if (BUILDINGS[spec.building]?.kind === 'plots') add(textRow(this, y, () => 'Tap the sign on a plot to pick what grows there.'));
      if (BUILDINGS[spec.building]?.kind === 'processor') {
        const auto = stationSlots(spec.building).some((sl) => STATION_TYPES[sl.type].auto);
        add(textRow(this, y, () => (auto ? 'Tap a station to pick what it makes and upgrade it.' : 'Tap a station name to pick its recipe and upgrade it.')));
      }
    } else if (spec.kind === 'workers') {
      // One place for the crew: counts, where production is stuck, every role with what one more worker
      // there adds, then the crew upgrades (building upgrades stay in their building).
      title = 'Workers';
      add(workersSummaryRow(this, y, W, () => {
        const def = this.suggestedId ? UPGRADES.find((u) => u.id === this.suggestedId) : undefined;
        return { hints: this.meter.active().map((b) => b.text), suggested: def ? `${def.name} (${upgradePlace(def)})` : null };
      }));
      scrollFrom = y;
      add(sectionRow(this, y, 'Doing now'));
      for (let i = 0; i < state.workers.length; i++) add(workerTaskRow(this, y, W, i));
      add(sectionRow(this, y, 'Crew'));
      const helps = (roleId: string) => () => this.meter.active().some((b) => b.role === roleId);
      for (const role of ROLES) {
        const always = role.id === 'giant';
        add(roleRow(this, y, W, role.id, (d) => this.changeRole(role.id, d), { locked: (s) => !always && !rolesUnlocked(s), hint: helps(role.id) }));
      }
      add(roleRow(this, y, W, null, () => {}));
      add(sectionRow(this, y, 'Crew upgrades'));
      for (const def of sheetUpgrades(state, 'workers')) add(upgradeRow(this, y, W, def, () => this.buy(def.id), () => this.suggestedId === def.id));
    } else if (spec.kind === 'truck') {
      // The Warehouse "Sell" view: every good in play, its price, SELL (now) and an auto-sell switch;
      // SELL ALL per category. A full page under the Storage/Sell switch.
      title = 'Sell';
      fullH = SCREEN.nav.y - (SELL_SWITCH_Y + 24);
      add(textRow(this, y, (s) => {
        const left = Math.ceil(BALANCE.truck.interval - s.truck.timer);
        return `SELL: the truck takes it all now. AUTO: it takes it every trip (${left}s), offline too: up to ${truckLoad(s)} furniture + ${BALANCE.truck.rawLoad} other goods, "spare only" = what no station needs.`;
      }, 40));
      if (state.city.market) add(textRow(this, y, marketLine));
      scrollFrom = y;
      maxH = fullH;
      const goods = storedResources(state);
      for (const g of [...RESOURCE_GROUPS].reverse()) {
        const list = goods.filter((r) => r.kind === g.kind);
        if (!list.length) continue;
        add(sellSectionRow(this, y, W, g.label, g.kind, () => this.sellByHand(sellCategory(this.ctx.state, g.kind))));
        for (const r of list) {
          const toggle = (on: boolean) => (setAutoSell(this.ctx.state, r.id, on), this.ctx.save());
          add(truckSellRow(this, y, W, r.id, toggle, () => this.sellByHand(sellNow(this.ctx.state, [r.id]))));
        }
      }
    } else if (spec.kind === 'plot') {
      // Plot pop-up: every tree the plot can grow, locked ones with their unlock price.
      const plot = state.plots.find((p) => p.id === spec.id);
      if (!plot) return;
      title = `Tree plot ${plot.slot + 1}`;
      add(textRow(this, y, (s) => plotStatus(s.plots.find((p) => p.id === spec.id))));
      scrollFrom = y;
      maxH = SCREEN.sheet.listMaxH;
      // Only trees that can be planted now (the stake shows once there is more than one).
      for (const t of treesFor(TREES[plot.tree].building).filter((x) => !isTreeLocked(state, x.id) || x.id === plot.tree)) {
        const unlock = treeUnlock(t.id);
        add(treeListRow(this, y, W, plot.id, t, () => plantTree(this.ctx.state, spec.id, t.id) && this.ctx.save(), () => unlock && this.buy(unlock.id)));
      }
    } else {
      const st = findStation(state, spec.id);
      if (!st) return;
      const type = STATION_TYPES[st.type];
      title = `${type.name} · ${BUILDINGS[st.building].name} F${stationSlots(st.building)[st.slot].floor + 1}`;
      add(textRow(this, y, (s) => {
        const cur = findStation(s, spec.id)!;
        const status = statusText(stationStatus(s, cur)).text;
        return type.auto ? `${status} · runs by itself` : `${status} · workers ${cur.workers.length}/${type.slots}`;
      }));
      if (type.auto && type.choosable) {
        // Pop-up list: every recipe with its input -> output, locked ones show their price.
        scrollFrom = y;
        maxH = SCREEN.sheet.listMaxH;
        // Grouped by what they make (workbench: Parts, then Furniture); one group gets no title.
        const kindOf = (r: RecipeDef) => RESOURCE_BY_ID[Object.keys(r.output)[0]]?.kind;
        const list = recipesFor(st.type);
        const kinds = RESOURCE_GROUPS.filter((g) => list.some((r) => kindOf(r) === g.kind));
        add(stationOffRow(this, y, W, st.id, (off) => setStationOff(this.ctx.state, st.id, off) && this.ctx.save()));
        for (const g of kinds) {
          if (kinds.length > 1) add(sectionRow(this, y, g.label));
          for (const r of list.filter((x) => kindOf(x) === g.kind)) {
            const unlock = recipeUnlock(r.id);
            add(recipeListRow(this, y, W, st.id, r, () => setRecipe(this.ctx.state, st.id, r.id) && this.ctx.save(), () => unlock && this.buy(unlock.id)));
          }
        }
      } else if (type.choosable) {
        add(recipeRow(this, y, W, state, st.id, st.type, (r) => setRecipe(this.ctx.state, st.id, r) && this.ctx.save()));
        add(currentRecipeRow(this, y, st.id));
      } else add(textRow(this, y, () => 'Runs whatever it has inputs for.'));
      add(stationUpgradeRow(this, y, W, st.id, () => buyStationUpgrade(this.ctx.state, st.id) && this.ctx.save()));
    }

    const h = fullH || Math.min(maxH, y + PAD);
    const top = SCREEN.nav.y - h;
    const scrolls = y + PAD > h;
    const fixedRows = scrolls ? rows.filter((_, i) => rowTops[i] < scrollFrom) : rows;
    const scrollRows = scrolls ? rows.filter((_, i) => rowTops[i] >= scrollFrom) : [];
    const bg = panel(this, 0, 0, W, h, 'sheet').setInteractive();
    // The kit's sheet has a nailed rim on top instead of a grab handle.
    const deco = this.art ? [] : [this.add.rectangle(W / 2, 4, 36, 3, COLORS.uiPanelBorder).setOrigin(0.5, 0)];
    const titleText = createText(this, PAD + 2, this.art ? 11 : 9, title);
    const close = this.art
      ? makeButton(this, W - PAD - 20, 8, 20, 20, '', () => this.closeSheet(), { style: 'secondary', icon: 'icon_close' })
      : makeButton(this, W - PAD - 26, 5, 26, 20, 'X', () => this.closeSheet());
    const container = this.add.container(0, animate ? SCREEN.nav.y : top, [bg, ...deco, titleText, ...close.objects, ...fixedRows.flatMap((r) => r.objects)]).setDepth(100);
    if (animate) this.tweens.add({ targets: container, y: top, duration: 160, ease: 'Quad.easeOut' });

    let scroll: SheetScroll | null = null;
    if (scrolls) {
      const viewTop = scrollFrom;
      const viewH = h - scrollFrom - PAD;
      const content = this.add.container(LIST_X, 0, scrollRows.flatMap((r) => r.objects));
      this.cameras.main.ignore(content);
      const cam = this.cameras.add(0, 0, W * RES, viewH * RES).setZoom(RES);
      cam.transparent = true;
      const thumb = this.add.rectangle(W - 4, viewTop, 3, 10, COLORS.uiPanelBorder, 0.9).setOrigin(0.5, 0);
      container.add(thumb);
      scroll = { content, cam, thumb, viewTop, viewH, contentH: y - scrollFrom, scroll: keepScroll };
    }
    this.sheet = { spec, key: this.sheetKey(spec), container, rows, top, scroll };
    rows.forEach((r) => r.update(state));
    this.layoutScroll();
  }

  private closeSheet() {
    if (!this.sheet) return;
    const c = this.sheet.container;
    const sc = this.sheet.scroll;
    this.sheet = null;
    // The list camera can't follow the slide-out cleanly: drop it now.
    if (sc) this.dropScroll(sc);
    this.tweens.add({ targets: c, y: SCREEN.nav.y, duration: 120, ease: 'Quad.easeIn', onComplete: () => c.destroy() });
  }

  private destroySheet() {
    if (!this.sheet) return;
    if (this.sheet.scroll) this.dropScroll(this.sheet.scroll);
    this.sheet.container.destroy();
    this.sheet = null;
  }

  private dropScroll(sc: SheetScroll) {
    this.cameras.remove(sc.cam);
    sc.content.destroy();
  }

  // --- Sheet scrolling --------------------------------------------------------------------

  /** Visible rect of the scrolling body in screen coords, or null. */
  private scrollRect() {
    const sc = this.sheet?.scroll;
    if (!sc) return null;
    return { sc, y: this.sheet!.container.y + sc.viewTop, h: sc.viewH };
  }

  private setScroll(value: number) {
    const sc = this.sheet?.scroll;
    if (!sc) return;
    sc.scroll = Phaser.Math.Clamp(value, 0, Math.max(0, sc.contentH - sc.viewH));
    this.layoutScroll();
  }

  /** Keep the list camera on the sheet (it slides in) and above the nav; place the scrollbar thumb. */
  private layoutScroll() {
    const r = this.scrollRect();
    if (!r) return;
    const { sc } = r;
    const max = Math.max(0, sc.contentH - sc.viewH);
    sc.scroll = Phaser.Math.Clamp(sc.scroll, 0, max);
    // Viewport in render px, zoomed by RES like every camera (see render/resolution.ts).
    const camY = Math.round(r.y);
    const visibleH = Math.min(sc.viewH, SCREEN.nav.y - camY);
    sc.cam.setVisible(visibleH > 0);
    if (visibleH > 0) {
      sc.cam.setViewport(0, camY * RES, W * RES, visibleH * RES);
      // Zoom is around the viewport center: center on the middle of the visible slice.
      sc.cam.centerOn(LIST_X + W / 2, Math.round(sc.viewTop + sc.scroll) + visibleH / 2);
    }
    const thumbH = Math.max(14, Math.round((sc.viewH * sc.viewH) / sc.contentH));
    sc.thumb.setSize(3, thumbH);
    sc.thumb.y = sc.viewTop + (max > 0 ? Math.round((sc.scroll / max) * (sc.viewH - thumbH)) : 0);
  }

  /** Drag (touch or mouse) or wheel over a scrolling sheet body. */
  private setupSheetScroll() {
    let last: number | null = null;
    const inside = (p: Phaser.Input.Pointer) => {
      const r = this.scrollRect();
      const { y } = layoutPoint(p);
      return !!r && !this.popup && y >= r.y && y < r.y + r.h;
    };
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => (last = inside(p) ? layoutPoint(p).y : null));
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!p.isDown || last === null || !this.sheet?.scroll) return;
      const { y } = layoutPoint(p);
      this.setScroll(this.sheet.scroll.scroll - (y - last));
      last = y;
    });
    this.input.on('pointerup', () => (last = null));
    this.input.on('wheel', (p: Phaser.Input.Pointer, _over: unknown, _dx: number, dy: number) => {
      if (inside(p) && this.sheet?.scroll) this.setScroll(this.sheet.scroll.scroll + dy * 0.5);
    });
  }

  private buy(id: string) {
    if (!this.popup && buyUpgrade(this.ctx.state, id)) this.ctx.save();
  }

  private changeRole(id: string, delta: number) {
    if (!this.popup && changeRole(this.ctx.state, id, delta)) this.ctx.save();
  }

  // --- Feedback ---------------------------------------------------------------------------

  /** "+N" floating up from the coin counter whenever coins are earned. */
  private coinPop(state: GameState) {
    const gained = state.coins - this.lastCoins;
    this.lastCoins = state.coins;
    if (gained <= 0) return;
    const t = createText(this, this.coinText.x + 4, SCREEN.topBarH + 2, `+${formatNum(gained)}`, '#f2c94c').setDepth(200);
    this.tweens.add({ targets: t, y: t.y + 14, alpha: 0, duration: 1000, ease: 'Quad.easeOut', onComplete: () => t.destroy() });
  }

  private showPopup(report: OfflineReport) {
    // A short absence during the tutorial: no report card over it.
    if (tutorialActive(this.ctx.state)) return;
    this.popup?.destroy();
    this.destroySheet();
    this.sampler = new StockSampler(); // the jump in stock isn't a real rate
    this.registry.set('sampler', this.sampler);
    this.income = new EarningsSampler(BALANCE.incomeWindow); // nor the offline earnings
    this.registry.set('income', this.income);
    // Art mode: dark ink on the paper card.
    const ink = this.art ? PAPER_TEXT : { title: undefined, body: COLORS.muted, highlight: '#f2c94c' };
    const lines = offlineLines(report);
    const w = 300;
    const lineH = 13;
    const h = 40 + lines.length * lineH + 46;
    const top = Math.round(SCREEN.height / 2 - h / 2);
    const dim = this.add.rectangle(0, 0, W, SCREEN.height, 0x000000, 0.55).setOrigin(0, 0).setInteractive();
    const box = panel(this, W / 2 - w / 2, top, w, h, 'popup');
    const title = createText(this, W / 2, top + 10, 'While you were away', ink.title).setOrigin(0.5, 0);
    const texts = lines.map((l, i) =>
      createText(this, W / 2, top + 30 + i * lineH, l.text, l.tone === 'gain' ? ink.highlight : ink.body, 8).setOrigin(0.5, 0),
    );
    const totalText = texts[lines.length - 1];
    const close = () => {
      this.popup?.destroy();
      this.popup = null;
      this.registry.set('offlineReport', null);
      notifOfflineSeen(this.ctx.state);
    };
    const by = top + h - 34;
    const canDouble = report.coins > 0;
    const ok = makeButton(this, canDouble ? W / 2 + 6 : W / 2 - 40, by, 80, 24, 'Collect', close);
    const objects: Phaser.GameObjects.GameObject[] = [dim, box, title, ...texts, ...ok.objects];
    if (canDouble) {
      const ad = makeButton(this, W / 2 - 126, by, 124, 24, 'Ad: x2 coins', async () => {
        ad.setEnabled(false);
        ok.setEnabled(false);
        const watched = await ads.showRewarded('offline_x2');
        ok.setEnabled(true);
        if (!watched || !this.popup) {
          ad.setEnabled(!report.doubled);
          return;
        }
        if (doubleOfflineCoins(this.ctx.state, report) > 0) {
          this.ctx.save();
          totalText.setText(`Total +${formatBig(report.coins * 2)} coins (x2)`);
        }
      }, { style: 'secondary' });
      objects.push(...ad.objects);
    }
    this.popup = this.add.container(0, 0, objects).setDepth(1000);
  }
}

/** The "While you were away" card, line by line: time, shelves, truck, overflow, Giant, bonus, total. */
/** "Today: Stool +80%, Table -30%" (the Warehouse sell list). */
function marketLine(s: GameState): string {
  const m = s.city.market;
  const list = [...(m?.demand ?? []), ...(m?.over ? [m.over] : [])].map((d) => `${RESOURCE_BY_ID[d.res]?.name ?? d.res} ${multText(d.mult)}`);
  return list.length ? `Today's market: ${list.join(', ')}` : "Today's market: normal prices";
}

function offlineLines(r: OfflineReport): { text: string; tone?: 'gain' }[] {
  const out: { text: string; tone?: 'gain' }[] = [];
  const name = (res: string) => RESOURCE_BY_ID[res]?.name ?? res;
  out.push({ text: r.capped ? `Away ${formatDuration(r.away)} (counted ${formatDuration(r.maxSeconds)}, the max)` : `Away ${formatDuration(r.away)}` });
  const shelves = RESOURCE_GROUPS.filter((g) => Math.round(r.stored[g.kind] ?? 0) !== 0).map((g) => {
    const n = Math.round(r.stored[g.kind]!);
    return `${g.label} ${n > 0 ? '+' : ''}${n}`;
  });
  if (shelves.length) out.push({ text: `Shelves: ${shelves.join('  ')}` });
  if (r.truck.units >= 1) out.push({ text: `Truck sold ${Math.round(r.truck.units)} items: +${formatBig(r.truck.coins)}` });
  const over = Object.entries(r.overflow.items).filter(([, v]) => v.units >= 1 && v.coins >= 1).sort((a, b) => b[1].coins - a[1].coins);
  if (over.length) {
    out.push({ text: `Shelves full, sold at night price (${Math.round(r.overflow.efficiency * 100)}%):` });
    for (const [res, v] of over.slice(0, 3)) out.push({ text: `${name(res)} x${Math.round(v.units)}: +${formatBig(v.coins)}` });
    if (over.length > 3) out.push({ text: `+${over.length - 3} more items: +${formatBig(over.slice(3).reduce((a, [, v]) => a + v.coins, 0))}` });
  }
  if (r.giantDamage > 0) out.push({ text: `Giant Tree: crew dealt ${formatBig(r.giantDamage)} damage` });
  if (r.bigOrder) {
    const { title, units, result } = r.bigOrder;
    if (result === 'done') out.push({ text: `Big Order filled: ${title}! Paid on top`, tone: 'gain' });
    else if (result === 'expired') out.push({ text: `Big Order ran out of time: ${title}` });
    else if (units > 0) out.push({ text: `Big Order: ${units} more packed for the ${title}` });
  }
  if (r.bonus) out.push({ text: `Overnight Bonus (${Math.round(r.bonus.share * 100)}% of a day): +${formatBig(r.bonus.coins)}`, tone: 'gain' });
  out.push({ text: `Total +${formatBig(r.coins)} coins`, tone: 'gain' });
  return out;
}
