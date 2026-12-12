import Phaser from 'phaser';
import { RecipeDef, recipesFor } from '../../config/recipes';
import { RESOURCE_BY_ID } from '../../config/resources';
import { ROLES } from '../../config/roles';
import { SCREEN } from '../../config/screens';
import { UpgradeDef } from '../../config/upgrades';
import { findStation } from '../../core/GameState';
import { stationSpeed } from '../../core/stats';
import { currentRecipe } from '../../core/systems/stationSystem';
import { isRecipeLocked, recipeUnlock } from '../../core/unlocks';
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
import { GameState } from '../../core/types';
import { createText } from '../text';
import { COLORS, TEXT_STYLE } from '../visuals';
import { Button, makeButton } from './Button';
import { useArt } from './skin';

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

export function upgradeRow(scene: Phaser.Scene, y: number, w: number, def: UpgradeDef, onBuy: () => void): Row {
  const { w: bw, h: bh } = SCREEN.button;
  const title = createText(scene, PAD + 2, y + 3, '');
  const cost = createText(scene, PAD + 2, y + 16, '', undefined, 9);
  const button = makeButton(scene, w - PAD - bw, y + (ROW_H - bh) / 2, bw, bh, 'BUY', onBuy);
  return {
    height: ROW_H,
    objects: flat(title, cost, button),
    update(state) {
      const level = getLevel(state, def.id);
      const maxed = isMaxed(state, def);
      title.setText(`${def.name}${def.maxLevel > 1 ? ` Lv${level}` : ''}`);
      if (maxed) cost.setText(def.desc).setColor(COLORS.muted);
      else if (!hasRoom(state, def)) cost.setText('No free slot').setColor(COLORS.muted);
      else {
        const c = getCost(state, def);
        cost.setText(`${c}c · ${def.desc}`).setColor(state.coins >= c ? COLORS.good : COLORS.bad);
      }
      button.setEnabled(canBuy(state, def));
      button.label.setText(maxed ? 'MAX' : 'BUY');
    },
  };
}

export function textRow(scene: Phaser.Scene, y: number, text: (state: GameState) => string, height = 18): Row {
  const t = createText(scene, PAD + 2, y + 2, '', COLORS.muted, 9).setWordWrapWidth(SCREEN.width - PAD * 2 - 4);
  return { height, objects: [t], update: (state) => t.setText(text(state)) };
}

export function roleRow(scene: Phaser.Scene, y: number, w: number, roleId: string, onChange: (delta: number) => void): Row {
  const def = ROLES.find((r) => r.id === roleId)!;
  const bh = SCREEN.button.h;
  const bw = 32;
  const swatch = scene.add.rectangle(PAD + 2, y + ROW_H / 2, 8, 8, def.color).setOrigin(0, 0.5);
  const label = createText(scene, PAD + 14, y + ROW_H / 2, '').setOrigin(0, 0.5);
  const minus = makeButton(scene, w - PAD - bw * 2 - PAD, y + (ROW_H - bh) / 2, bw, bh, '-', () => onChange(-1));
  const plus = makeButton(scene, w - PAD - bw, y + (ROW_H - bh) / 2, bw, bh, '+', () => onChange(1));
  return {
    height: ROW_H,
    objects: flat(swatch, label, minus, plus),
    update(state) {
      const n = state.roles[roleId] ?? 0;
      const assigned = Object.values(state.roles).reduce((a, b) => a + b, 0);
      label.setText(`${def.name}  ${n}`);
      minus.setEnabled(n > 0);
      plus.setEnabled(assigned < state.workers.length);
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
    return { r, b: makeButton(scene, bx, by, bw, bh, text, () => onPick(r.id), { style: 'secondary', icon: locked ? 'icon_lock' : undefined, iconPos: 'left' }) };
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
        cost.setText(`${c}c · +25% speed`).setColor(state.coins >= c ? COLORS.good : COLORS.bad);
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
  const H = 38;
  const bw = 66;
  const bh = SCREEN.button.h;
  const unlock = recipeUnlock(r.id);
  const line = scene.add.rectangle(PAD, y + H - 1, w - PAD * 2, 1, 0x000000, 0.18).setOrigin(0, 0);
  const name = createText(scene, PAD + 2, y + 5, r.name);
  const time = createText(scene, PAD + 2 + name.width + 6, y + 7, `${r.time}s`, COLORS.muted, 9);
  const io = createText(scene, PAD + 2, y + 21, recipeIO(r), COLORS.muted, 9);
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
    objects: flat(line, name, time, io, button),
    update(state) {
      locked = isRecipeLocked(state, r);
      const chosen = !locked && currentRecipe(state, findStation(state, stationId)!)?.id === r.id;
      button.icon?.setVisible(locked);
      // Lock icon sits left of the price; centered label otherwise.
      button.label.setX(Math.round(w - PAD - bw / 2 + (locked && button.icon ? 8 : 0)));
      if (locked) {
        const cost = unlock ? getCost(state, unlock) : 0;
        button.label.setText(unlock ? `${cost}c` : 'Locked');
        button.setStyle('primary').setEnabled(!!unlock && canBuy(state, unlock));
      } else {
        button.label.setText(chosen ? 'MAKING' : 'MAKE');
        button.setStyle(chosen ? 'active' : 'secondary').setEnabled(true);
      }
      name.setColor(locked ? COLORS.muted : TEXT_STYLE.color);
    },
  };
}
