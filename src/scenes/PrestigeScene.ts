import Phaser from 'phaser';
import { BALANCE } from '../config/balance';
import { PRESTIGE_UPGRADES, PrestigeUpgradeDef } from '../config/prestige';
import { onGameEvent } from '../core/events';
import { getModifier } from '../core/modifiers';
import {
  buyPrestigeUpgrade, comebackSeconds, currentTown, doPrestige, nextTown, prestigeBlocked, prestigeGiant, prestigeLevel, prestigeStars, prestigeUpgradeCost, runSeconds,
} from '../core/prestige';
import { GameState } from '../core/types';
import { ads } from '../platform/ads';
import { anyIcon } from '../render/eventArt';
import { createText } from '../render/text';
import { makeButton } from '../render/ui/Button';
import { nine, PAPER_TEXT } from '../render/ui/skin';
import { COLORS } from '../render/visuals';
import { CardListScene, CW, fmt, GAP, X } from './CardListScene';

type Tab = 'move' | 'upgrades';

const STARTS_OVER = ['Coins and everything in the warehouse', 'Workers, beds and their jobs', 'Buildings, stations and coin upgrades', 'Tree plots and unlocked trees', 'Giant Trees and their recipes', 'Village level and orders'];
const STAYS = ['Diamonds and Shop upgrades', 'Outfits, scraps and Gifts', 'Collection Book and Expedition Level', 'Craftsman Stars and star upgrades', 'Milestones, tasks and statistics'];

/** "4d 8h", "7h 20m", "12m". */
function span(seconds: number): string {
  const m = Math.max(1, Math.round(seconds / 60));
  const h = Math.floor(m / 60);
  if (h >= 24) return `${Math.floor(h / 24)}d ${h % 24}h`;
  return h ? `${h}h ${m % 60}m` : `${m}m`;
}

const starText = (n: number) => `${n} star${n === 1 ? '' : 's'}`;

/**
 * Move to a new town (prestige, core/prestige.ts), opened from the Map. Tabs: Move (what it pays, what
 * starts over, what stays, how long the way back takes) and Star upgrades.
 */
export class PrestigeScene extends CardListScene<Tab> {
  private busy = false;

  constructor() {
    super('prestige');
  }

  protected defaultTab(): Tab {
    const s = this.ctx.state;
    return prestigeBlocked(s) === 'giant' && (s.meta.prestige?.total ?? 0) > 0 ? 'upgrades' : 'move';
  }

  protected build() {
    super.build();
    this.busy = false;
    const off = onGameEvent((name) => {
      if (name === 'prestige_upgrade_bought') this.key = '';
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, off);
  }

  protected headerIcon(x: number, y: number) {
    return anyIcon(this, x, y, 'star');
  }

  protected headerTitle() {
    return starText(this.ctx.state.meta.prestige?.stars ?? 0);
  }

  protected tabs() {
    return [
      { id: 'move' as const, label: 'New town', icon: 'icon_nav_region' },
      { id: 'upgrades' as const, label: 'Star upgrades', icon: 'icon_upgrade' },
    ];
  }

  protected listKey() {
    const s = this.ctx.state;
    const p = s.meta.prestige;
    return [p?.stars, p?.moves, JSON.stringify(p?.upgrades), prestigeBlocked(s), prestigeStars(s).total, Math.floor(runSeconds(s, Date.now()) / 600), this.busy].join('|');
  }

  protected rebuild(y: number): number {
    const s = this.ctx.state;
    if (this.tab === 'upgrades') {
      y = this.section(y, 'Permanent, in every town');
      for (const u of PRESTIGE_UPGRADES) y = this.upgradeCard(y, s, u);
      return y;
    }
    return this.moveTab(y, s);
  }

  // --- Move -----------------------------------------------------------------------------------------

  private moveTab(y: number, s: GameState): number {
    const stars = prestigeStars(s);
    const blocked = prestigeBlocked(s);
    const now = Date.now();
    const town = nextTown(s);
    y = this.section(y, `From ${currentTown(s).name} to ${town.name}`);
    y = this.paper(y, 'Sell your lumber yard', [
      [`Coins earned here: ${fmt(s.stats.earned)}`, `+${stars.coins}`],
      [`Giant Trees felled: ${s.giant.felled.length}`, `+${stars.giants}`],
      [`Village level ${s.city.level}`, `+${stars.village}`],
      ['Craftsman Stars', String(stars.total), true],
    ]);
    y = this.paper(y, town.name, [['Travel money to start with', `${fmt(BALANCE.prestige.startCoins)} coins`], ...(town.perk ? [[town.perk.text, ''] as [string, string]] : [])]);
    y = this.paper(y, 'Starts over', STARTS_OVER.map((t) => [t, '']));
    y = this.paper(y, 'Stays with you', STAYS.map((t) => [t, '']));
    if (blocked === 'giant') {
      return this.paper(y, 'Not yet', [[`Fell the ${prestigeGiant().name} first: then a buyer comes.`, '']]);
    }
    const back = (doubled: boolean) => `about ${span(comebackSeconds(s, now, doubled))}`;
    y = this.paper(y, 'Back to where you are now', [
      ['This town took', span(runSeconds(s, now))],
      [`With ${starText(stars.total)} spent`, back(false)],
      [`With ${starText(stars.total * BALANCE.prestige.adMult)} spent`, back(true)],
    ]);
    if (blocked === 'expedition') {
      return this.paper(y, 'A crew is still on a trip', [['Wait for them and open their finds on the Map first.', '']]);
    }
    const w = (CW - GAP) / 2;
    const plain = makeButton(this, X, y, w, 30, `Move: ${starText(stars.total)}`, () => this.ask(false), { style: 'secondary', textSize: 8, tapOnRelease: true });
    const twice = makeButton(this, X + w + GAP, y, w, 30, `x${BALANCE.prestige.adMult}: ${starText(stars.total * BALANCE.prestige.adMult)}`, () => this.ask(true), { icon: 'icon_ad', iconPos: 'left', textSize: 8, tapOnRelease: true });
    for (const b of [plain, twice]) {
      b.setEnabled(!this.busy);
      b.objects.forEach((o) => this.add2(o));
    }
    return y + 34;
  }

  /** A paper card with a title and "text ... value" lines (the last part: a bold line). */
  private paper(y: number, title: string, rows: [string, string, boolean?][]): number {
    const h = 24 + rows.length * 13 + 5;
    this.add2(this.art ? nine(this, X, y, CW, h, 'ui_panel_popup') : this.add.rectangle(X, y, CW, h, COLORS.uiChip).setOrigin(0, 0));
    const ink = this.art ? PAPER_TEXT : { title: '#ffffff', body: COLORS.muted };
    this.add2(createText(this, X + 12, y + 13, title, ink.title).setOrigin(0, 0.5));
    rows.forEach(([text, value, bold], i) => {
      const ry = y + 28 + i * 13;
      const color = bold ? ink.title : ink.body;
      this.add2(createText(this, X + 12, ry, text, color, 8).setOrigin(0, 0.5));
      if (value) this.add2(createText(this, X + CW - 12, ry, value, color, 8).setOrigin(1, 0.5));
    });
    return y + h + GAP;
  }

  private ask(doubled: boolean) {
    const s = this.ctx.state;
    const stars = prestigeStars(s).total * (doubled ? BALANCE.prestige.adMult : 1);
    this.confirm(`Move to ${nextTown(s).name}?`, [
      `You get ${starText(stars)}${doubled ? ' after a short ad' : ''}.`,
      'GONE: coins, stock, workers, buildings,',
      'trees, Giants and the village level.',
      'KEPT: diamonds, Shop and star upgrades,',
      'outfits, Collection Book, statistics.',
      `Back to this point in about ${span(comebackSeconds(s, Date.now(), doubled))}.`,
      'This cannot be undone.',
    ], 'Move', () => void this.move(doubled));
  }

  private async move(doubled: boolean) {
    if (this.busy) return;
    this.busy = true;
    // No reward from the ad: nothing happens, the player can still move without it.
    if (doubled && !(await ads.showRewarded('prestige_double'))) {
      this.busy = false;
      return;
    }
    if (!doPrestige(this.ctx.state, doubled, Date.now())) {
      this.busy = false;
      return;
    }
    // Every screen was built for the old town: save the new run and start the game again on it.
    await this.ctx.saves.save(this.ctx.state);
    window.location.reload();
  }

  // --- Upgrades -----------------------------------------------------------------------------------------

  private upgradeCard(y: number, s: GameState, u: PrestigeUpgradeDef): number {
    const level = prestigeLevel(s, u.id);
    const cost = prestigeUpgradeCost(s, u.id);
    const val = (n: number) => (u.unit === 'pct' ? `+${Math.round(n * u.perLevel * 100)}%` : u.unit === 'hours' ? `+${n * u.perLevel}h` : `+${n * u.perLevel}`);
    if (cost === null) return this.card(y, u.icon, `${u.name}  MAX`, `${u.desc} ${val(level)}`, { text: 'MAX', enabled: false, onPress: () => {} });
    return this.card(y, u.icon, `${u.name}  Lv ${level}/${u.maxLevel}`, `${u.desc} ${val(level)} -> ${val(level + 1)}`, {
      text: starText(cost), enabled: cost <= (s.meta.prestige?.stars ?? 0),
      onPress: () => this.confirm(`Spend ${starText(cost)}?`, [`${u.name} -> Lv ${level + 1}`, u.info, `All bonuses now: ${this.total(s, u)}`], 'Spend', () => {
        if (buyPrestigeUpgrade(this.ctx.state, u.id)) this.ctx.save();
      }),
    });
  }

  /** The stat with Shop upgrades, pages and the town's perk included. */
  private total(s: GameState, u: PrestigeUpgradeDef): string {
    const v = getModifier(s, u.modifier);
    return u.unit === 'pct' ? `+${Math.round(v * 100)}%` : `+${v}${u.unit === 'hours' ? 'h' : ''}`;
  }
}
