import { formatNum } from '../../core/format';
import { awayCount } from '../../core/crew';
import Phaser from 'phaser';
import { RecipeDef, recipesFor } from '../../config/recipes';
import { RESOURCE_BY_ID, RESOURCES, ResourceKind } from '../../config/resources';
import { GENERALIST_COLOR, ROLE_BY_ID, ROLES } from '../../config/roles';
import { SCREEN } from '../../config/screens';
import { UpgradeDef } from '../../config/upgrades';
import { findStation } from '../../core/GameState';
import { stationSpeed } from '../../core/stats';
import { currentRecipe } from '../../core/systems/stationSystem';
import { sellableNow } from '../../core/systems/truckSystem';
import { anchor } from '../anchors';
import { autoSellOn, basePrice, isFurniture, sellPrice } from '../../core/prices';
import { MARKET_KINDS } from '../../config/market';
import { marketMult, multText } from '../../core/market';
import { stockOf } from '../../core/storage';
import { isRecipeLocked, isTreeLocked, recipeCityLevel, recipeInputsMissing, recipeNeedsCity, recipeUnlock, treeUnlock } from '../../core/unlocks';
import { plannedTree } from '../../core/systems/treeSystem';
import { TreeDef } from '../../config/trees';
import {
  canBuy,
  canBuyStation,
  getCost,
  getLevel,
  hasRoom,
  isMaxed,
  stationMaxed,
  stationUpgradeCost,
} from '../../core/systems/upgradeSystem';
import { GameState, WorkerState } from '../../core/types';
import { taskInfo } from '../../core/systems/taskSystem';
import { idleWorkers, roleEffect, staffingNote, unassignedWorkers, upgradeAffects, upgradeChange } from '../../core/advice';
import { createText, UIText } from '../text';
import { COLORS, KIND_ICONS, RESOURCE_ICONS, TEXT_STYLE, TREE_ART } from '../visuals';
import { Button, makeButton } from './Button';
import { AUTO_TOGGLE, makeAutoToggle } from './AutoToggle';
import { icon, kitImage, nine, PAPER_TEXT, UI_DENSITY, useArt } from './skin';
import { giantForRecipe, giantForTree } from '../../config/giantTrees';

/** A row in a bottom sheet. Objects are positioned relative to the sheet container. */
export interface Row {
  height: number;
  objects: Phaser.GameObjects.GameObject[];
  update(state: GameState): void;
}

const PAD = SCREEN.sheet.pad;
const ROW_H = SCREEN.sheet.rowH;
const flat = (...items: (Phaser.GameObjects.GameObject | Button)[]) =>
  items.flatMap((i) => ('objects' in i ? i.objects : [i]));

/**
 * An upgrade card: name + level (and a "SUGGESTED" tag when it's the one to buy next), what it
 * changes as "current -> next" in plain numbers, and its cost + what it affects.
 */
export function upgradeRow(scene: Phaser.Scene, y: number, w: number, def: UpgradeDef, onBuy: () => void, isSuggested: (state: GameState) => boolean = () => false): Row {
  const { w: bw, h: bh } = SCREEN.button;
  const H = 44;
  const line = scene.add.rectangle(PAD, y + H - 1, w - PAD * 2, 1, 0x000000, 0.18).setOrigin(0, 0);
  const title = createText(scene, PAD + 2, y + 3, '');
  const tagText = createText(scene, 0, y + 4, 'SUGGESTED', '#2b1d22', 8).setOrigin(0, 0);
  const tagBg = scene.add.rectangle(0, y + 3, tagText.width + 6, 11, 0xefc65a).setOrigin(0, 0).setStrokeStyle(1, 0x8a3510);
  const change = createText(scene, PAD + 2, y + 16, '', '#f2c94c', 9);
  const cost = createText(scene, PAD + 2, y + 29, '', undefined, 9);
  const button = makeButton(scene, w - PAD - bw, y + (H - bh) / 2, bw, bh, 'BUY', onBuy, { tapOnRelease: true });
  anchor(`buy:${def.id}`, button.bg);
  return {
    height: H,
    objects: flat(line, title, tagBg, tagText, change, cost, button),
    update(state) {
      const level = getLevel(state, def.id);
      const maxed = isMaxed(state, def);
      title.setText(`${def.name}${def.maxLevel > 1 ? ` Lv${level}` : ''}`);
      const tag = !maxed && isSuggested(state);
      tagBg.setVisible(tag).setX(title.x + title.width + 6);
      tagText.setVisible(tag).setX(tagBg.x + 3);
      const ch = upgradeChange(state, def);
      if (maxed) change.setText(ch ? `${ch.what}: ${ch.cur} (max)` : def.desc).setColor(COLORS.muted);
      else change.setText(ch ? `${ch.what}: ${ch.cur} -> ${ch.next}` : def.desc).setColor('#f2c94c');
      const affects = upgradeAffects(def);
      if (maxed) cost.setText(`Max level · ${affects}`).setColor(COLORS.muted);
      else if (!hasRoom(state, def)) cost.setText(`${roomNote(def)} · ${affects}`).setColor(COLORS.muted);
      else {
        const c = getCost(state, def);
        // More stations than the crew can run: say so (with what it would really add) instead of what it affects.
        const staff = staffingNote(state, def);
        cost.setText(`${formatNum(c)}c · ${staff ?? affects}`).setColor(staff ? '#f2994a' : state.coins >= c ? COLORS.good : COLORS.bad);
      }
      button.setEnabled(canBuy(state, def));
      button.label.setText(maxed ? 'MAX' : 'BUY');
    },
  };
}

/** Why an upgrade can't apply right now. */
const roomNote = (def: UpgradeDef) => (def.effect.type === 'addWorker' ? 'Needs a free bed' : def.effect.type === 'addBed' ? 'All beds built' : 'No free slot');

export function textRow(scene: Phaser.Scene, y: number, text: (state: GameState) => string, height = 18): Row {
  const t = createText(scene, PAD + 2, y + 2, '', COLORS.muted, 9).setWordWrapWidth(SCREEN.width - PAD * 2 - 4);
  return { height, objects: [t], update: (state) => t.setText(text(state)) };
}

/** Icons for the role rows (UI kit frames). */
const ROLE_ICONS: Record<string, string> = { lumberjack: 'icon_log', hauler: 'icon_nav_warehouse', planter: 'icon_tree_pine', giant: 'icon_giant', '': 'icon_worker' };

/**
 * One worker in the Workers sheet: what they're doing and why ("Hauling - cart full"). Row `index`
 * shows the index-th worker (hidden when there are fewer).
 */
export function workerTaskRow(scene: Phaser.Scene, y: number, w: number, index: number): Row {
  const H = 18;
  const art = useArt(scene);
  const mark = art ? icon(scene, PAD + 10, y + H / 2, 'icon_worker').setDisplaySize(12, 12) : null;
  const label = createText(scene, PAD + 22, y + 3, '', TEXT_STYLE.color, 9).setWordWrapWidth(w - PAD * 2 - 24);
  return {
    height: H,
    objects: mark ? [mark, label] : [label],
    update(state) {
      const wk = state.workers[index];
      label.setVisible(!!wk);
      mark?.setVisible(!!wk);
      if (!wk) return;
      const t = taskInfo(state, wk);
      const role = wk.role ? ROLE_BY_ID[wk.role]?.name : null;
      label.setText(`#${index + 1}${role ? ` ${role}` : ''}: ${t.doing}${t.why ? ` - ${t.why}` : ''}`).setColor(t.kind === 'idle' ? '#f2c94c' : TEXT_STYLE.color);
      if (mark) mark.setFrame(taskIconName(state, wk)).setDisplaySize(12, 12);
    },
  };
}

/** Icon of what a worker is doing (above their head, Workers sheet): role icons, or a station's output. */
export function taskIconName(state: GameState, w: WorkerState): string {
  const t = taskInfo(state, w);
  switch (t.kind) {
    case 'chop':
      return ROLE_ICONS.lumberjack;
    case 'cart':
    case 'haul':
      return ROLE_ICONS.hauler;
    case 'replant':
      return ROLE_ICONS.planter;
    case 'giant':
      return ROLE_ICONS.giant;
    case 'idle':
      return 'icon_idle';
    case 'home':
    case 'sleep':
      return 'icon_moon_clock';
    default: {
      const st = w.task?.stationId ? findStation(state, w.task.stationId) : undefined;
      const r = st ? currentRecipe(state, st) : null;
      return r ? resourceIcon(Object.keys(r.output)[0]) : 'icon_worker';
    }
  }
}

/**
 * One role in the Workers sheet: icon, name and count, what one more worker there adds in plain numbers,
 * and - / + buttons. roleId null = Unassigned (generalists: no buttons, the idle count shows there).
 * `hint` returns true when this role would fix the current bottleneck (the row glows).
 * Locked roles (before Specialization) show how to unlock them.
 */
export function roleRow(
  scene: Phaser.Scene,
  y: number,
  w: number,
  roleId: string | null,
  onChange: (delta: number) => void,
  opts: { locked?: (state: GameState) => boolean; hint?: (state: GameState) => boolean } = {},
): Row {
  const def = roleId ? ROLES.find((r) => r.id === roleId)! : null;
  const art = useArt(scene);
  const H = 36;
  const bh = SCREEN.button.h;
  const bw = 32;
  const glow = scene.add.rectangle(PAD, y + 1, w - PAD * 2, H - 2, 0xefc65a, 0.22).setOrigin(0, 0).setStrokeStyle(1, 0xefc65a, 0.8);
  const line = scene.add.rectangle(PAD, y + H - 1, w - PAD * 2, 1, 0x000000, 0.18).setOrigin(0, 0);
  const mark = art
    ? icon(scene, PAD + 12, y + H / 2, ROLE_ICONS[roleId ?? ''] ?? 'icon_worker')
    : scene.add.rectangle(PAD + 12, y + H / 2, 10, 10, def?.color ?? GENERALIST_COLOR);
  const swatch = scene.add.rectangle(PAD + 20, y + H / 2 + 6, 5, 5, def?.color ?? GENERALIST_COLOR).setStrokeStyle(1, 0x21101b);
  const label = createText(scene, PAD + 28, y + 4, '');
  const effect = createText(scene, PAD + 28, y + 19, '', COLORS.muted, 9);
  const minus = makeButton(scene, w - PAD - bw * 2 - PAD, y + (H - bh) / 2, bw, bh, '-', () => onChange(-1));
  const plus = makeButton(scene, w - PAD - bw, y + (H - bh) / 2, bw, bh, '+', () => onChange(1));
  // The Giant crew "+" is the target of the one-time crew tip (TutorialScene).
  if (roleId === 'giant') anchor('crew:giant', plus.bg);
  if (!roleId) (minus.setVisible(false), plus.setVisible(false));
  return {
    height: H,
    objects: flat(glow, line, mark, swatch, label, effect, ...(roleId ? [minus, plus] : [])),
    update(state) {
      const locked = !!opts.locked?.(state);
      const n = roleId ? (state.roles[roleId] ?? 0) : unassignedWorkers(state);
      const idle = idleWorkers(state, roleId);
      label.setText(`${def?.name ?? 'Unassigned'}  ${n}${idle ? `  (${idle} idle)` : ''}`).setColor(locked ? COLORS.muted : idle ? '#f2c94c' : TEXT_STYLE.color);
      effect.setText(locked ? 'Unlock with Specialization (upgrades below)' : roleEffect(state, roleId));
      glow.setVisible(!locked && (!!opts.hint?.(state) || idle > 0));
      (mark as unknown as { setAlpha(a: number): unknown }).setAlpha(locked ? 0.45 : 1);
      if (!roleId) return;
      const assigned = Object.values(state.roles).reduce((a, b) => a + b, 0);
      minus.setEnabled(!locked && n > 0);
      plus.setEnabled(!locked && assigned < state.workers.length);
    },
  };
}

/**
 * Top of the Workers sheet: total workers / beds / idle (idle in warning color), then up to two
 * bottleneck hints and the suggested upgrade, from `advice` (smoothed in HudScene).
 */
export function workersSummaryRow(scene: Phaser.Scene, y: number, w: number, advice: (state: GameState) => { hints: string[]; suggested: string | null }): Row {
  const H = 52;
  const counts = createText(scene, PAD + 2, y + 2, '');
  const idleText = createText(scene, 0, y + 2, '', COLORS.bad);
  const hints = createText(scene, PAD + 2, y + 15, '', '#f2c94c', 9).setWordWrapWidth(w - PAD * 2 - 4);
  const suggest = createText(scene, PAD + 2, y + 39, '', COLORS.good, 9);
  return {
    height: H,
    objects: [counts, idleText, hints, suggest],
    update(state) {
      counts.setText(`Workers ${state.workers.length}${awayCount(state) ? ` (+${awayCount(state)} away)` : ''}  ·  Beds ${state.house.beds}  ·  `);
      const idle = idleWorkers(state);
      idleText.setX(counts.x + counts.width).setText(`Idle ${idle}`).setColor(idle > 0 ? COLORS.bad : COLORS.good);
      const a = advice(state);
      hints.setText(a.hints.length ? a.hints.slice(0, 2).join('\n') : 'Everything is flowing. Nothing is waiting.').setColor(a.hints.length ? '#f2c94c' : COLORS.muted);
      suggest.setText(a.suggested ? `Suggested: ${a.suggested}` : '');
    },
  };
}

/** Recipe picker for a choosable station: one button per recipe, the chosen one highlighted, locked ones greyed. */
export function recipeRow(scene: Phaser.Scene, y: number, w: number, state: GameState, stationId: string, type: string, onPick: (recipe: string) => void): Row {
  const recipes = recipesFor(type);
  const perRow = 3;
  const bw = Math.floor((w - PAD * (perRow + 1)) / perRow);
  const bh = SCREEN.button.h;
  const buttons = recipes.map((r, i) => {
    const bx = PAD + (i % perRow) * (bw + PAD);
    const by = y + Math.floor(i / perRow) * (bh + 4);
    const locked = isRecipeLocked(state, r);
    const art = useArt(scene);
    const text = locked && !art ? `${r.name} (locked)` : r.name;
    const out = Object.keys(r.output)[0];
    return { r, b: makeButton(scene, bx, by, bw, bh, text, () => onPick(r.id), { style: 'secondary', icon: locked ? 'icon_lock' : resourceIcon(out), iconPos: 'left' }) };
  });
  const rows = Math.ceil(recipes.length / perRow);
  return {
    height: rows * (bh + 4) + 4,
    objects: flat(...buttons.map((x) => x.b)),
    update(state) {
      const st = findStation(state, stationId);
      for (const { r, b } of buttons) {
        b.setStyle(st?.recipe === r.id ? 'active' : 'secondary');
        b.setEnabled(!isRecipeLocked(state, r));
      }
    },
  };
}

export function stationUpgradeRow(scene: Phaser.Scene, y: number, w: number, stationId: string, onBuy: () => void): Row {
  const { w: bw, h: bh } = SCREEN.button;
  const title = createText(scene, PAD + 2, y + 3, '');
  const cost = createText(scene, PAD + 2, y + 16, '', undefined, 9);
  const button = makeButton(scene, w - PAD - bw, y + (ROW_H - bh) / 2, bw, bh, 'BUY', onBuy);
  return {
    height: ROW_H,
    objects: flat(title, cost, button),
    update(state) {
      const st = findStation(state, stationId);
      if (!st) return;
      title.setText(`Station Lv${st.level} · speed x${stationSpeed(state, st).toFixed(2)}`);
      if (stationMaxed(st)) cost.setText('Max level').setColor(COLORS.muted);
      else {
        const c = stationUpgradeCost(st);
        cost.setText(`${formatNum(c)}c · +25% speed`).setColor(state.coins >= c ? COLORS.good : COLORS.bad);
      }
      button.setEnabled(canBuyStation(state, st));
      button.label.setText(stationMaxed(st) ? 'MAX' : 'BUY');
    },
  };
}

/** "1 Pine Log -> 1 Cut Board" (ASCII: the pixel font has no arrows). */
const bag = (items: Record<string, number>) =>
  Object.entries(items)
    .map(([id, n]) => `${n} ${RESOURCE_BY_ID[id]?.name ?? id}`)
    .join(' + ');
export const recipeIO = (r: RecipeDef) => `${bag(r.input)} -> ${bag(r.output)}`;

/** UI kit icon frame for a resource. */
export const resourceIcon = (id: string) => RESOURCE_ICONS[id] ?? KIND_ICONS[RESOURCE_BY_ID[id]?.kind ?? 'material'];

/**
 * "[icon]1 [icon]2  >  [icon]3": a recipe's inputs and outputs as icons with counts, left edge at x,
 * vertically centered on cy. Returns the objects (for a container) and the total width.
 */
export function recipeIcons(scene: Phaser.Scene, x: number, cy: number, r: RecipeDef): { objects: Phaser.GameObjects.GameObject[]; width: number } {
  const objects: Phaser.GameObjects.GameObject[] = [];
  let cx = x;
  const items = (bag: Record<string, number>) => {
    for (const [id, n] of Object.entries(bag)) {
      objects.push(icon(scene, cx + 8, cy, resourceIcon(id)));
      const t = createText(scene, cx + 17, cy, `${n}`).setOrigin(0, 0.5);
      objects.push(t);
      cx += 17 + t.width + 6;
    }
  };
  items(r.input);
  objects.push(kitImage(scene, cx + 3, cy, 'icon_arrow'));
  cx += 6 / UI_DENSITY * 2 + 6;
  items(r.output);
  return { objects, width: cx - x };
}

/**
 * The chosen recipe of a station as icons ("[leg]4 [seat]1 [backrest]1 > [chair]1 · 3s"), rebuilt
 * when the recipe changes. Placeholder mode shows the text line instead.
 */
export function currentRecipeRow(scene: Phaser.Scene, y: number, stationId: string): Row {
  const H = 24;
  if (!useArt(scene)) {
    return textRow(scene, y, (s) => {
      const r = currentRecipe(s, findStation(s, stationId)!);
      return r ? `${recipeIO(r)}, ${r.time}s` : 'Pick a recipe';
    });
  }
  const box = scene.add.container(0, 0);
  let shown: string | null | undefined;
  return {
    height: H,
    objects: [box],
    update(state) {
      const r = currentRecipe(state, findStation(state, stationId)!);
      if ((r?.id ?? null) === shown) return;
      shown = r?.id ?? null;
      box.removeAll(true);
      if (!r) {
        box.add(createText(scene, PAD + 2, y + H / 2, 'Pick a recipe', COLORS.muted).setOrigin(0, 0.5));
        return;
      }
      const io = recipeIcons(scene, PAD + 2, y + H / 2, r);
      box.add([...io.objects, createText(scene, PAD + 2 + io.width + 2, y + H / 2, `· ${r.time}s`, COLORS.muted).setOrigin(0, 0.5)]);
    },
  };
}

/**
 * One line of a station's recipe list: name + time, what goes in and what comes out, and a button:
 * MAKING (the chosen one), MAKE (unlocked), or the unlock price (locked). Fires on release so the
 * list can be dragged.
 */
export function recipeListRow(
  scene: Phaser.Scene,
  y: number,
  w: number,
  stationId: string,
  r: RecipeDef,
  onPick: () => void,
  onUnlock: () => void,
): Row {
  const art = useArt(scene);
  const H = art ? 44 : 38;
  const bw = 72;
  const bh = SCREEN.button.h;
  const unlock = recipeUnlock(r.id);
  const line = scene.add.rectangle(PAD, y + H - 1, w - PAD * 2, 1, 0x000000, 0.18).setOrigin(0, 0);
  // Art: [output in a recessed slot]  Name · 2s / [inputs] > [outputs]. Placeholder: two text lines.
  const textX = art ? PAD + 40 : PAD + 2;
  const name = createText(scene, textX, y + (art ? 4 : 5), r.name);
  const time = createText(scene, textX + name.width + 6, y + (art ? 4 : 7), `${r.time}s`, COLORS.muted, 9);
  const dim: { setAlpha(a: number): unknown }[] = [];
  const extra: Phaser.GameObjects.GameObject[] = [];
  let io: UIText | null = null;
  if (art) {
    const [outId, outN] = Object.entries(r.output)[0];
    const slot = nine(scene, PAD + 2, y + 5, 32, 32, 'ui_slot');
    const big = icon(scene, PAD + 18, y + 21, resourceIcon(outId));
    extra.push(slot, big);
    dim.push(big);
    if (outN > 1) {
      const n = createText(scene, PAD + 32, y + 33, `${outN}`, PAPER_TEXT.title).setOrigin(1, 1);
      extra.push(n);
    }
    const icons = recipeIcons(scene, textX, y + 30, r);
    extra.push(...icons.objects);
    dim.push(...(icons.objects as unknown as { setAlpha(a: number): unknown }[]));
  } else {
    io = createText(scene, PAD + 2, y + 21, recipeIO(r), COLORS.muted, 9);
    extra.push(io);
  }
  let locked = false;
  // Non-empty label so the lock icon sits left of the text (an empty label centers the icon).
  const button = makeButton(scene, w - PAD - bw, y + (H - bh) / 2, bw, bh, ' ', () => (locked ? onUnlock() : onPick()), {
    style: 'secondary',
    icon: unlock ? 'icon_lock' : undefined,
    iconPos: 'left',
    tapOnRelease: true,
  });
  return {
    height: H,
    objects: flat(line, ...extra, name, time, button),
    update(state) {
      locked = isRecipeLocked(state, r);
      for (const d of dim) d.setAlpha(locked ? 0.45 : 1);
      const chosen = !locked && currentRecipe(state, findStation(state, stationId)!)?.id === r.id;
      button.icon?.setVisible(locked);
      // Lock icon sits left of the price; centered label otherwise.
      button.label.setX(Math.round(w - PAD - bw / 2 + (locked && button.icon ? 8 : 0)));
      if (locked) {
        const cost = unlock ? getCost(state, unlock) : 0;
        button.label.setText(unlock ? `${formatNum(cost)}c` : 'Locked');
        button.setStyle('primary').setEnabled(!!unlock && canBuy(state, unlock));
      } else {
        button.label.setText(chosen ? 'MAKING' : 'MAKE');
        button.setStyle(chosen ? 'active' : 'secondary').setEnabled(true);
      }
      name.setColor(locked ? COLORS.muted : TEXT_STYLE.color);
      // Unlock order: say which material has to be unlocked first (button is disabled then).
      const missing = locked ? recipeInputsMissing(state, r).map((m) => RESOURCE_BY_ID[m]?.name ?? m) : [];
      // Some unlocks also need a City level (reputation from orders).
      if (locked && recipeNeedsCity(state, r.id)) missing.push(`Village Lv ${recipeCityLevel(r.id)}`);
      const giant = locked ? giantForRecipe(r.id) : undefined;
      if (giant && !state.giant.felled.includes(giant.id)) missing.splice(0, missing.length, `fell the ${giant.name}`);
      time.setText(missing.length ? `${r.time}s · needs ${missing.join(', ')}` : `${r.time}s`);
      time.setColor(missing.length ? '#f2c94c' : COLORS.muted);
    },
  };
}

/**
 * First row of a station's recipe pop-up: switch it off (makes nothing, its inputs stay in stock).
 * OFF while off; picking any recipe below switches it back on.
 */
export function stationOffRow(scene: Phaser.Scene, y: number, w: number, stationId: string, onToggle: (off: boolean) => void): Row {
  const art = useArt(scene);
  const H = art ? 44 : 38;
  const bw = 66;
  const bh = SCREEN.button.h;
  const line = scene.add.rectangle(PAD, y + H - 1, w - PAD * 2, 1, 0x000000, 0.18).setOrigin(0, 0);
  const textX = art ? PAD + 40 : PAD + 2;
  const extra: Phaser.GameObjects.GameObject[] = [];
  if (art) extra.push(nine(scene, PAD + 2, y + 5, 32, 32, 'ui_slot'), icon(scene, PAD + 18, y + 21, 'icon_close'));
  const name = createText(scene, textX, y + (art ? 4 : 5), 'Nothing');
  const sub = createText(scene, textX, y + (art ? 24 : 21), 'Stopped: inputs stay in stock', COLORS.muted, 9);
  let off = false;
  const button = makeButton(scene, w - PAD - bw, y + (H - bh) / 2, bw, bh, 'STOP', () => onToggle(!off), { style: 'secondary', tapOnRelease: true });
  return {
    height: H,
    objects: flat(line, ...extra, name, sub, button),
    update(state) {
      off = !!findStation(state, stationId)?.off;
      button.label.setText(off ? 'OFF' : 'STOP');
      button.setStyle(off ? 'active' : 'secondary').setEnabled(true);
    },
  };
}

/** Coins as shown in the truck list: whole coins, one decimal below 10. */
const fmtPrice = (c: number) => formatNum(c, 1);

/**
 * One good in the Warehouse sell list: the item in a recessed slot, name + stock, what the truck pays
 * per unit, SELL (the truck takes all of it now) and the auto-sell switch (AutoToggle; ON: the truck
 * takes it whenever it comes, offline too).
 */
export function truckSellRow(scene: Phaser.Scene, y: number, w: number, res: string, onToggle: (on: boolean) => void, onSell: () => void): Row {
  const art = useArt(scene);
  const H = 44;
  const line = scene.add.rectangle(PAD, y + H - 1, w - PAD * 2, 1, 0x000000, 0.18).setOrigin(0, 0);
  const textX = art ? PAD + 40 : PAD + 2;
  const extra: Phaser.GameObjects.GameObject[] = [];
  if (art) extra.push(nine(scene, PAD + 2, y + 5, 32, 32, 'ui_slot'), icon(scene, PAD + 18, y + 21, resourceIcon(res)));
  const name = createText(scene, textX, y + (art ? 4 : 5), RESOURCE_BY_ID[res]?.name ?? res);
  const have = createText(scene, 0, y + (art ? 4 : 7), '', COLORS.muted, 9);
  const price = createText(scene, textX, y + (art ? 24 : 21), '', '#f2c94c', 9);
  const toggle = makeAutoToggle(scene, w - PAD - AUTO_TOGGLE.w, y + (H - AUTO_TOGGLE.h) / 2, onToggle);
  const sw = 48;
  const sellBtn = makeButton(scene, w - PAD - AUTO_TOGGLE.w - sw - 6, y + (H - SCREEN.button.h) / 2, sw, SCREEN.button.h, 'SELL', onSell, { tapOnRelease: true, textSize: 9 });
  anchor(`sell:${res}`, sellBtn.bg);
  anchor(`auto:${res}`, toggle.root);
  return {
    height: H,
    objects: flat(line, ...extra, name, have, price, sellBtn, toggle.root),
    update(state) {
      sellBtn.setEnabled(sellableNow(state, res) > 0);
      have.setX(textX + name.width + 6).setText(`x${Math.floor(stockOf(state, res))}`);
      const held = state.reserve[res];
      const mult = marketMult(state, res);
      const kind = mult > 1 ? 'demand' : mult < 1 ? 'over' : null;
      const tag = kind ? ` · ${MARKET_KINDS[kind].label} ${multText(mult)}` : '';
      const note = held ? 'kept for a Village order' : isFurniture(res) ? '' : 'spare only';
      price.setText(`${fmtPrice(sellPrice(state, res))}c each${tag}${note ? ` · ${note}` : ''}`);
      price.setColor(kind ? MARKET_KINDS[kind].dark : '#f2c94c');
      toggle.set(autoSellOn(state, res));
    },
  };
}

/** A category's title in the Warehouse sell list, with SELL ALL (every sellable item in it, now). */
export function sellSectionRow(scene: Phaser.Scene, y: number, w: number, label: string, kind: ResourceKind, onSellAll: () => void): Row {
  const t = createText(scene, PAD + 2, y + 8, label, '#f2c94c');
  const bw = 72;
  const button = makeButton(scene, w - PAD - bw, y + 3, bw, 20, 'SELL ALL', onSellAll, { style: 'secondary', tapOnRelease: true, textSize: 8 });
  return {
    height: 26,
    objects: flat(t, button),
    update(state) {
      button.setEnabled(RESOURCES.some((r) => r.kind === kind && sellableNow(state, r.id) > 0));
    },
  };
}

/** Section title inside a list (e.g. "Parts" / "Furniture" in the workbench pop-up). */
export function sectionRow(scene: Phaser.Scene, y: number, label: string): Row {
  const t = createText(scene, PAD + 2, y + 6, label, '#f2c94c');
  return { height: 22, objects: [t], update: () => {} };
}

/**
 * One tree in a plot's pop-up: the log it gives in a recessed slot, name + grow time + logs, what the
 * wood is for, and a button: GROWING (on the plot now), NEXT (planted at the next replant), PLANT, or
 * the unlock price. Fires on release so the list can be dragged.
 */
export function treeListRow(scene: Phaser.Scene, y: number, w: number, plotId: number, tree: TreeDef, onPlant: () => void, onUnlock: () => void): Row {
  const art = useArt(scene);
  const H = art ? 44 : 38;
  const bw = 66;
  const bh = SCREEN.button.h;
  const unlock = treeUnlock(tree.id);
  const line = scene.add.rectangle(PAD, y + H - 1, w - PAD * 2, 1, 0x000000, 0.18).setOrigin(0, 0);
  const textX = art ? PAD + 40 : PAD + 2;
  const grow = tree.growTimes.reduce((a, b) => a + b, 0);
  const name = createText(scene, textX, y + (art ? 4 : 5), tree.name);
  // Grow time, logs per tree, and what a log of it sells for (the truck's base price).
  const info = createText(scene, textX + name.width + 6, y + (art ? 4 : 7), `${grow}s · ${tree.logs} logs · ${fmtPrice(basePrice(tree.log))}c each`, COLORS.muted, 9);
  const desc = createText(scene, textX, y + (art ? 22 : 21), tree.desc, COLORS.muted, 9);
  const extra: Phaser.GameObjects.GameObject[] = [];
  const dim: { setAlpha(a: number): unknown }[] = [desc];
  if (art) {
    const slot = nine(scene, PAD + 2, y + 5, 32, 32, 'ui_slot');
    const big = icon(scene, PAD + 18, y + 21, TREE_ART[tree.id]?.icon ?? resourceIcon(tree.log));
    extra.push(slot, big);
    dim.push(big);
  }
  let locked = false;
  const button = makeButton(scene, w - PAD - bw, y + (H - bh) / 2, bw, bh, ' ', () => (locked ? onUnlock() : onPlant()), {
    style: 'secondary',
    icon: unlock ? 'icon_lock' : undefined,
    iconPos: 'left',
    tapOnRelease: true,
  });
  return {
    height: H,
    objects: flat(line, ...extra, name, info, desc, button),
    update(state) {
      const plot = state.plots.find((p) => p.id === plotId);
      if (!plot) return;
      locked = isTreeLocked(state, tree.id);
      for (const d of dim) d.setAlpha(locked ? 0.45 : 1);
      name.setColor(locked ? COLORS.muted : TEXT_STYLE.color);
      button.icon?.setVisible(locked);
      button.label.setX(Math.round(w - PAD - bw / 2 + (locked && button.icon ? 8 : 0)));
      const giant = giantForTree(tree.id);
      desc.setText(locked && giant ? `Fell the ${giant.name} to unlock` : tree.desc);
      if (locked) {
        button.label.setText(unlock ? `${formatNum(getCost(state, unlock))}c` : giant ? 'Giant' : 'Locked');
        button.setStyle('primary').setEnabled(!!unlock && canBuy(state, unlock));
        return;
      }
      const planned = plannedTree(plot) === tree.id;
      // KEEP: the tree on the plot now, while another one is planned (tap = cancel the switch).
      const label = planned ? (plot.tree === tree.id ? 'Growing' : 'Next') : plot.tree === tree.id ? 'Keep' : 'Plant this';
      button.label.setText(label);
      button.setStyle(planned ? 'active' : 'secondary').setEnabled(true);
    },
  };
}
