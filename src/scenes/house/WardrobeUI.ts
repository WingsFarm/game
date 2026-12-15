import { EVENT_GEAR, GEAR, GEAR_BY_ID, GearDef, GearSlot, RARITY_BY_ID, SCRAPS_ICON, SLOT_BY_ID, SLOTS } from '../../config/gear';
import { BALANCE } from '../../config/balance';
import { ROLE_BY_ID } from '../../config/roles';
import {
  autoEquipAll, autoEquipWorker, bonusLines, equip, itemBonusText, itemLevel, itemValue, ownedFor, slotAlert, statText, upgradeCost, upgradeItem,
  wardrobeAlert, wearer, workerAlert, wornValue,
} from '../../core/gear';
import { GameState, WorkerState } from '../../core/types';
import { charAnimKey, charTexture, lookSpec, useChars } from '../../render/characters';
import { playSfx } from '../../platform/sound';
import { DOWN_COLOR, ModalKit, UP_COLOR } from './ModalKit';

/** A worker's name (rolled with its look; old saves fall back to its number). */
export const workerName = (w: WorkerState) => w.look?.name ?? `Worker ${w.id}`;
export const roleName = (w: WorkerState) => (w.role ? ROLE_BY_ID[w.role]?.name ?? w.role : 'Generalist');

/**
 * The Wardrobe (in the House): the only place to dress the crew. Worker list (portrait, role, bonuses,
 * worn items, red dot when something better is unused) -> equip screen (slots, inventory for the
 * selected slot, compare panel current -> new, upgrade with scraps, auto-equip).
 */
export class WardrobeUI {
  constructor(
    private ui: ModalKit,
    private state: () => GameState,
    private save: () => void,
    private openGifts: () => void,
  ) {}

  // --- Worker list ---------------------------------------------------------------------------------

  showList(page = 0) {
    const ui = this.ui;
    ui.open(() => {
      const s = this.state();
      // Fits the crew (up to a page of rows; more pages past that).
      const p = ui.panel(344, Math.max(200, 60 + Math.max(1, s.workers.length) * 46 + 42));
      ui.text(p.cx, p.y + 16, 'Wardrobe', 'title');
      this.scrapsChip(s, p.x + p.w - 14, p.y + 16);
      ui.text(p.x + 14, p.y + 16, `${GEAR.filter((g) => itemLevel(s, g.id) > 0).length}/${GEAR.length} items`, 'body', 8, 0);
      const any = wardrobeAlert(s);
      ui.button(p.x + 12, p.y + 30, 156, 'Auto-equip all', () => {
        if (autoEquipAll(this.state()) > 0) playSfx('purchase');
        this.save();
      }, any ? 'primary' : 'secondary', undefined, s.workers.length > 0);
      if (any) ui.dot(p.x + 164, p.y + 32);
      const free = s.meta.gifts.free;
      ui.button(p.x + p.w - 168, p.y + 30, 156, free ? `Gifts (${free} free)` : 'Open gifts', () => this.openGifts(), 'primary', 'icon_gift');
      if (free) ui.dot(p.x + p.w - 16, p.y + 32);

      const rowH = 46;
      const listY = p.y + 60;
      const per = Math.max(1, Math.floor((p.y + p.h - 40 - listY) / rowH));
      const pages = Math.max(1, Math.ceil(s.workers.length / per));
      page = Math.min(page, pages - 1);
      if (!s.workers.length) ui.text(p.cx, listY + 40, 'No workers yet: hire one to dress them.', 'body');
      s.workers.slice(page * per, page * per + per).forEach((w, k) => this.workerRow(s, w, p.x + 10, listY + k * rowH, p.w - 20, rowH - 4, page));
      if (pages > 1) {
        ui.button(p.x + 12, p.y + p.h - 32, 44, '<', () => this.showList(page - 1), 'secondary', undefined, page > 0);
        ui.text(p.x + 84, p.y + p.h - 21, `${page + 1}/${pages}`, 'body', 8);
        ui.button(p.x + 112, p.y + p.h - 32, 44, '>', () => this.showList(page + 1), 'secondary', undefined, page < pages - 1);
      }
      ui.button(p.x + p.w - 112, p.y + p.h - 32, 100, 'Close', () => ui.close(), 'secondary');
    });
  }

  private workerRow(s: GameState, w: WorkerState, x: number, y: number, rw: number, rh: number, page: number) {
    const ui = this.ui;
    ui.frame(x, y, rw, rh);
    this.portrait(w, x + 20, y + rh - 1, 4 / 3, false);
    ui.text(x + 42, y + 12, workerName(w), 'title', undefined, 0);
    ui.text(x + 42 + workerName(w).length * 6 + 8, y + 12, roleName(w), 'highlight', 8, 0);
    const lines = bonusLines(s, w);
    ui.text(x + 42, y + 29, lines.length ? lines.join(' ') : 'No clothes yet', 'body', 8, 0);
    // Worn items: one little tile per slot.
    SLOTS.forEach((sl, k) => {
      const tx = x + rw - 90 + k * 21;
      const id = w.gear?.[sl.id];
      const def = id ? GEAR_BY_ID[id] : undefined;
      ui.frame(tx, y + 12, 18, 18, def ? RARITY_BY_ID[def.rarity].frame : 0xae8a71, 0x000000, def ? 0.12 : 0.04, def ? 2 : 1);
      if (def) ui.image(tx + 9, y + 21, def.icon, 2 / 3);
    });
    ui.zone(x, y, rw, rh, () => this.showWorker(w.id, null, null, page));
    if (workerAlert(s, w)) ui.dot(x + rw - 4, y + 4);
  }

  /** The worker's character (composed look + gear), idle. Feet at (x, y). */
  private portrait(w: WorkerState, x: number, y: number, scale: number, animate: boolean) {
    const sc = this.ui.scene;
    if (!useChars(sc) || !w.look) return;
    const tex = charTexture(sc, lookSpec(w.look, w.role, w.gear));
    const spr = this.ui.m(sc.add.sprite(x, y, tex, 0).setOrigin(0.5, 30 / 32).setScale(scale));
    if (animate) spr.play(charAnimKey(tex, 'idle'));
  }

  private scrapsChip(s: GameState, right: number, y: number) {
    const t = this.ui.text(right, y, `${s.meta.scraps}`, 'title', undefined, 1);
    this.ui.image(right - t.width - 10, y, SCRAPS_ICON, 2 / 3);
  }

  // --- Equip screen ----------------------------------------------------------------------------------

  /** One worker: slots, the selected slot's items, and the compare panel for the selected item. */
  showWorker(workerId: number, slot: GearSlot | null, selected: string | null, page = 0) {
    const ui = this.ui;
    ui.open(() => {
      const s = this.state();
      const w = s.workers.find((x) => x.id === workerId);
      if (!w) return this.showList(page);
      // Default slot: the first with a red dot, else hat. Default item: worn, else the best owned.
      slot ??= SLOTS.find((sl) => slotAlert(s, w, sl.id))?.id ?? 'hat';
      const owned = ownedFor(s, slot);
      if (selected && itemLevel(s, selected) <= 0) selected = null;
      selected ??= w.gear?.[slot] ?? owned[0]?.id ?? null;
      const p = ui.panel(344, 540);

      // Header: portrait, name, role, total bonuses; auto-equip and back.
      ui.frame(p.x + 12, p.y + 12, 76, 84);
      this.portrait(w, p.x + 50, p.y + 94, 2, true);
      const tx = p.x + 98;
      ui.text(tx, p.y + 20, workerName(w), 'title', undefined, 0);
      ui.text(tx, p.y + 36, roleName(w), 'highlight', 8, 0);
      ui.text(tx, p.y + 52, 'Total bonuses', 'body', 8, 0);
      const lines = bonusLines(s, w, false);
      if (!lines.length) ui.text(tx, p.y + 66, 'none yet', 'body', 8, 0);
      lines.forEach((l, k) => ui.text(tx + (k % 2) * 112, p.y + 66 + Math.floor(k / 2) * 13, l, UP_COLOR, 8, 0));
      const alert = workerAlert(s, w);
      ui.button(p.x + p.w - 112, p.y + 12, 100, 'Auto-equip', () => {
        if (autoEquipWorker(this.state(), w.id) > 0) playSfx('purchase');
        this.save();
        this.showWorker(workerId, slot, null, page);
      }, alert ? 'primary' : 'secondary', undefined, alert);
      if (alert) ui.dot(p.x + p.w - 14, p.y + 14);

      // Slots.
      const slotY = p.y + 104;
      SLOTS.forEach((sl, k) => {
        const bx = p.x + 12 + k * 81;
        const id = w.gear?.[sl.id];
        const def = id ? GEAR_BY_ID[id] : undefined;
        const on = sl.id === slot;
        ui.frame(bx, slotY, 75, 58, on ? 0xefc65a : def ? RARITY_BY_ID[def.rarity].frame : 0xae8a71, on ? 0xefc65a : 0x000000, on ? 0.25 : 0.06, on || def ? 2 : 1);
        if (def) {
          ui.image(bx + 37, slotY + 20, def.icon, 1);
          ui.text(bx + 37, slotY + 47, `Lv ${itemLevel(s, def.id)}`, RARITY_BY_ID[def.rarity].color, 8);
        } else {
          ui.text(bx + 37, slotY + 20, 'empty', 'body', 8);
          ui.text(bx + 37, slotY + 47, sl.name, 'body', 8);
        }
        if (def) ui.text(bx + 4, slotY + 7, sl.name, 'body', 8, 0).setScale(0.75);
        ui.zone(bx, slotY, 75, 58, () => this.showWorker(workerId, sl.id, null, page));
        if (slotAlert(s, w, sl.id)) ui.dot(bx + 71, slotY + 4);
      });

      // Inventory for the slot: every item of the slot, locked ones dimmed.
      const meta = SLOT_BY_ID[slot];
      const invY = slotY + 70;
      ui.text(p.x + 14, invY, `${meta.name}s  ·  boost ${meta.statName}`, 'title', undefined, 0);
      // Four cells fit: an event outfit the player won replaces an item not found yet (else the plainest).
      const items = [...GEAR.filter((g) => g.slot === slot), ...EVENT_GEAR.filter((g) => g.slot === slot && itemLevel(s, g.id) > 0)];
      while (items.length > 4) items.splice(Math.max(0, items.findIndex((g) => !itemLevel(s, g.id))), 1);
      items.forEach((g, k) => this.itemCell(s, w, g, p.x + 12 + k * 81, invY + 12, g.id === selected, () => this.showWorker(workerId, slot, g.id, page)));

      // Compare panel.
      this.compare(s, w, slot, selected ? GEAR_BY_ID[selected] : null, p.x + 12, invY + 104, p.w - 24, page);

      // Scraps explained.
      const sy = p.y + p.h - 64;
      ui.image(p.x + 24, sy + 8, SCRAPS_ICON, 2 / 3);
      ui.text(p.x + 38, sy + 2, `Scraps: ${s.meta.scraps}`, 'title', undefined, 0);
      ui.text(p.x + 38, sy + 16, 'Duplicate gifts turn into scraps. Spend them to level items up.', 'body', 8, 0);
      ui.button(p.x + 12, p.y + p.h - 32, 100, 'Back', () => this.showList(page), 'secondary');
      ui.button(p.x + p.w - 132, p.y + p.h - 32, 120, 'Open gifts', () => this.openGifts(), 'primary', 'icon_gift');
    });
  }

  private itemCell(s: GameState, w: WorkerState, g: GearDef, x: number, y: number, sel: boolean, pick: () => void) {
    const ui = this.ui;
    const lvl = itemLevel(s, g.id);
    const r = RARITY_BY_ID[g.rarity];
    ui.frame(x, y, 75, 80, r.frame, sel ? r.frame : 0x000000, sel ? 0.3 : lvl ? 0.08 : 0.03, 2);
    // Selected: an ink outline around the rarity frame.
    if (sel) ui.frame(x - 3, y - 3, 81, 86, 0x21101b, 0x000000, 0, 2);
    const img = ui.image(x + 37, y + 24, g.icon, 4 / 3);
    if (!lvl) {
      img.setAlpha(0.25);
      ui.text(x + 37, y + 24, '?', 'title');
      ui.text(x + 37, y + 54, r.name, r.color, 8);
      ui.text(x + 37, y + 68, 'not found yet', 'body', 8).setScale(0.75);
      return;
    }
    ui.text(x + 37, y + 54, `Lv ${lvl}`, r.color, 8);
    const by = wearer(s, g.id);
    const tag = by ? (by.id === w.id ? 'Equipped' : `on ${workerName(by)}`) : 'Unused';
    ui.text(x + 37, y + 68, tag, by?.id === w.id ? UP_COLOR : 'body', 8).setScale(0.75);
    ui.zone(x, y, 75, 80, pick);
  }

  /** Selected item: name, rarity, level, bonus; current -> new with a green / red diff; Equip and Upgrade. */
  private compare(s: GameState, w: WorkerState, slot: GearSlot, def: GearDef | null, x: number, y: number, cw: number, page: number) {
    const ui = this.ui;
    const h = 128;
    ui.frame(x, y, cw, h);
    const meta = SLOT_BY_ID[slot];
    if (!def) {
      ui.text(x + cw / 2, y + h / 2 - 8, `No ${meta.name.toLowerCase()} found yet.`, 'body');
      ui.text(x + cw / 2, y + h / 2 + 8, 'Open gifts to find clothes for your crew.', 'body', 8);
      return;
    }
    const r = RARITY_BY_ID[def.rarity];
    const lvl = itemLevel(s, def.id);
    ui.image(x + 26, y + 26, def.icon, 4 / 3);
    ui.text(x + 52, y + 14, def.name, r.color, undefined, 0);
    ui.text(x + 52, y + 29, `${r.name}  ·  Level ${lvl}/${BALANCE.gear.maxLevel}`, 'body', 8, 0);
    ui.text(x + 52, y + 43, itemBonusText(def, lvl), 'highlight', 8, 0);
    if (lvl < BALANCE.gear.maxLevel) ui.text(x + cw - 12, y + 43, `Lv ${lvl + 1}: ${itemBonusText(def, lvl + 1)}`, 'body', 8, 1);

    // Compare with what this worker wears now.
    const mine = w.gear?.[slot] === def.id;
    const cur = wornValue(s, w, slot);
    const next = mine ? cur : itemValue(def, lvl);
    const diff = next - cur;
    const stat = meta.stat;
    const fmt = (v: number) => (v === 0 ? 'none' : statText(stat, v, true));
    ui.text(x + 12, y + 64, 'Now', 'body', 8, 0);
    ui.text(x + 44, y + 64, fmt(cur), 'title', 8, 0);
    ui.text(x + 128, y + 64, '->', 'body', 8, 0);
    ui.text(x + 146, y + 64, fmt(next), 'title', 8, 0);
    if (!mine) {
      const d = `${diff > 0 ? '+' : ''}${Math.round(diff * 100)}%`;
      ui.text(x + cw - 12, y + 64, diff === 0 ? 'same' : `(${d})`, diff > 0 ? UP_COLOR : diff < 0 ? DOWN_COLOR : 'body', 8, 1);
    } else ui.text(x + cw - 12, y + 64, 'equipped', UP_COLOR, 8, 1);
    const by = wearer(s, def.id);
    if (by && by.id !== w.id) ui.text(x + 12, y + 80, `Worn by ${workerName(by)}: equipping moves it here.`, 'body', 8, 0);

    // Equip / take off.
    const bw = (cw - 36) / 2;
    ui.button(x + 12, y + h - 32, bw, mine ? 'Take off' : 'Equip', () => {
      if (equip(this.state(), w.id, slot, mine ? null : def.id)) {
        playSfx('click');
        this.save();
      }
      this.showWorker(w.id, slot, def.id, page);
    }, mine ? 'secondary' : 'primary');
    // Upgrade with scraps.
    const cost = upgradeCost(s, def.id);
    if (cost === null) ui.button(x + 24 + bw, y + h - 32, bw, 'Max level', () => {}, 'secondary', undefined, false);
    else {
      ui.button(x + 24 + bw, y + h - 32, bw, `Lv ${lvl + 1}: ${cost}`, () => {
        if (upgradeItem(this.state(), def.id)) {
          playSfx('purchase');
          this.save();
        }
        this.showWorker(w.id, slot, def.id, page);
      }, 'primary', undefined, s.meta.scraps >= cost);
      ui.image(x + 24 + bw + bw - 14, y + h - 21, SCRAPS_ICON, 2 / 3);
    }
  }
}
