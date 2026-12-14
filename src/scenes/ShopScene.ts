import Phaser from 'phaser';
import { BALANCE } from '../config/balance';
import { GLOBAL_UPGRADES, GlobalUpgradeDef, ModifierUnit, UPGRADE_GROUPS } from '../config/globalUpgrades';
import { RESOURCE_BY_ID } from '../config/resources';
import { onGameEvent } from '../core/events';
import { adsLeft, buyWarp, claimDaily, dailyStatus, dateKey, previewWarp, rewardAd } from '../core/meta';
import { tasksBadge } from '../core/missions';
import { buyGlobalUpgrade, getModifier, globalUpgradeCost, grantDiamonds, modifierAtNextLevel } from '../core/modifiers';
import { GameState } from '../core/types';
import { ads } from '../platform/ads';
import { purchases } from '../platform/purchases';
import { CardListScene, fmt } from './CardListScene';
import { HOUSE_OPEN } from './house/ModalKit';

type Tab = 'upgrades' | 'diamonds';

/** Icon per Shop upgrade's modifier. */
const MOD_ICON: Record<string, string> = {
  income: 'icon_coins', birdFrequency: 'icon_bird', birdValue: 'icon_bird', rareBird: 'icon_bird', offlineHours: 'icon_moon_clock',
  storage: 'icon_nav_warehouse', orderSlots: 'icon_nav_city', startWorkers: 'icon_worker', critChance: 'icon_giant', critDamage: 'icon_giant',
  workerSpeed: 'icon_worker', tapPower: 'icon_upgrade', bushYield: 'icon_coins', bushGrowth: 'icon_nav_forest', bushTime: 'icon_moon_clock', bushLuck: 'icon_diamond',
  overnightBonus: 'icon_moon_clock',
};

/** A modifier total as shown on its card. */
function valueText(unit: ModifierUnit, v: number): string {
  const r = (x: number) => Math.round(x * 100) / 100;
  switch (unit) {
    case 'hours':
      return `+${r(v)}h`;
    case 'flat':
      return `+${r(v)}`;
    case 'mult':
      return `+${r(v)}x`;
    case 'seconds':
      return `+${r(v)}s`;
    case 'chance':
      // Absolute points, one decimal for small ones (bush diamond chance +0.1%).
      return `+${r(v * 100)}%`;
    default:
      return `+${Math.round(v * 100)}%`;
  }
}

/**
 * Shop: diamonds (premium currency) and what they buy. Tabs: Upgrades (permanent power / bird /
 * economy upgrades, each card "now -> next") and Diamonds (free diamonds, time warp, gifts, packs).
 * Missions moved to the Tasks screen (a button in the Free diamonds section leads there).
 */
export class ShopScene extends CardListScene<Tab> {
  private busy = false;

  constructor() {
    super('shop');
  }

  protected defaultTab(): Tab {
    return 'upgrades';
  }

  protected build() {
    super.build();
    this.busy = false;
    const off = onGameEvent((name) => {
      if (name === 'diamonds_earned' || name === 'diamonds_spent') this.key = '';
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, off);
  }

  protected headerTitle() {
    return `${this.ctx.state.meta.diamonds} diamonds`;
  }

  protected tabs() {
    return [
      { id: 'upgrades' as const, label: 'Upgrades', icon: 'icon_upgrade' },
      { id: 'diamonds' as const, label: 'Diamonds', icon: 'icon_diamond' },
    ];
  }

  protected listKey() {
    const s = this.ctx.state;
    const today = dateKey(new Date());
    return [today, s.meta.diamonds, JSON.stringify(s.meta.global), s.meta.daily.lastDate, adsLeft(s.meta, today), this.busy, tasksBadge(s)].join('|');
  }

  protected rebuild(y: number): number {
    const s = this.ctx.state;
    if (this.tab === 'upgrades') {
      for (const g of UPGRADE_GROUPS) {
        y = this.section(y, g.label);
        for (const u of GLOBAL_UPGRADES) if (u.group === g.id) y = this.upgradeCard(y, s, u);
      }
      return y;
    }
    const today = dateKey(new Date());
    y = this.section(y, 'Free diamonds');
    y = this.dailyCard(y, s, today);
    y = this.adCard(y, s, today);
    y = this.card(y, 'icon_trophy', 'Tasks', 'Daily, weekly and milestone rewards', {
      text: tasksBadge(s) ? 'Claim!' : 'Open', enabled: true, style: tasksBadge(s) ? 'primary' : 'secondary', onPress: () => this.goTo('tasks'),
    });
    y = this.section(y, 'Time warp');
    for (const w of BALANCE.diamonds.warps) y = this.warpCard(y, s, w.hours, w.cost);
    y = this.section(y, 'Gifts');
    y = this.card(y, 'icon_gift', s.meta.gifts.free > 0 ? `Gifts: ${s.meta.gifts.free} free` : 'Gifts for the crew', `Hats, shirts, pants, tools. ${BALANCE.gifts.price} each, ${BALANCE.gifts.pack.count} for ${BALANCE.gifts.pack.price}`, {
      text: 'Open', enabled: true, style: s.meta.gifts.free > 0 ? 'primary' : 'secondary', onPress: () => {
        this.registry.set(HOUSE_OPEN, 'gifts');
        this.goTo('house');
      },
    });
    y = this.section(y, purchases.isMock ? 'Diamond packs (test store, no payment)' : 'Diamond packs');
    for (const p of BALANCE.diamonds.packs) y = this.packCard(y, p.id, p.diamonds, p.price);
    return y;
  }

  // --- Cards --------------------------------------------------------------------------------------

  private upgradeCard(y: number, s: GameState, u: GlobalUpgradeDef): number {
    const level = s.meta.global[u.id] ?? 0;
    const cost = globalUpgradeCost(s, u.id);
    const now = valueText(u.unit, getModifier(s, u.modifier));
    const ic = MOD_ICON[u.modifier] ?? 'icon_upgrade';
    if (u.placeholder) return this.card(y, ic, u.name, `${u.desc}: coming soon`, { text: 'Soon', enabled: false, onPress: () => {} }, undefined, true);
    if (cost === null) return this.card(y, ic, `${u.name}  MAX`, `${u.desc} ${now}`, { text: 'MAX', enabled: false, onPress: () => {} });
    const next = valueText(u.unit, modifierAtNextLevel(s, u.id));
    return this.card(y, ic, `${u.name}  Lv ${level}/${u.maxLevel}`, `${u.desc} ${now} -> ${next}`, {
      text: String(cost), gem: true, enabled: cost <= s.meta.diamonds,
      onPress: () => this.confirm(`Spend ${cost} diamonds?`, [`${u.name} -> Lv ${level + 1}`, u.info, `${u.desc}: ${now} -> ${next}`], 'Spend', () => {
        if (buyGlobalUpgrade(this.ctx.state, u.id)) this.ctx.save();
      }),
    });
  }

  private dailyCard(y: number, s: GameState, today: string): number {
    const d = dailyStatus(s.meta, today);
    const ladder = BALANCE.diamonds.daily.map((n, i) => (i + 1 === d.day ? `[${n}]` : String(n))).join(' ');
    return this.card(y, 'icon_gift', d.ready ? `Daily reward: day ${d.day}` : 'Daily reward claimed', d.ready ? ladder : `Tomorrow: +${d.amount}  ·  ${ladder}`, {
      text: d.ready ? `+${d.amount}` : 'Tomorrow', gem: d.ready, enabled: d.ready,
      onPress: () => {
        if (claimDaily(this.ctx.state, today) > 0) this.ctx.save();
      },
    });
  }

  private adCard(y: number, s: GameState, today: string): number {
    const left = adsLeft(s.meta, today);
    const amount = BALANCE.diamonds.ad.amount;
    return this.card(y, 'icon_ad', `Watch an ad: +${amount}`, left > 0 ? `${left} left today` : 'Come back tomorrow', {
      text: this.busy ? '...' : 'Watch', enabled: left > 0 && !this.busy, style: 'secondary',
      onPress: async () => {
        this.busy = true;
        const ok = await ads.showRewarded('shop_diamonds');
        this.busy = false;
        if (ok && rewardAd(this.ctx.state, dateKey(new Date())) > 0) this.ctx.save();
      },
    });
  }

  private warpCard(y: number, s: GameState, hours: number, cost: number): number {
    return this.card(y, 'icon_warp', `Time warp ${hours}h`, `Get ${hours} hour${hours > 1 ? 's' : ''} of production now`, {
      text: String(cost), gem: true, enabled: cost <= s.meta.diamonds,
      onPress: () => {
        const p = previewWarp(this.ctx.state, hours);
        const items = Object.entries(p.stock).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).slice(0, 2)
          .map(([r, n]) => `+${fmt(n)} ${RESOURCE_BY_ID[r]?.name ?? r}`);
        const lines = [`Expected: +${fmt(p.coins)} coins, ${fmt(p.sold)} sold`, items.length ? items.join(', ') : 'Storage limits apply'];
        this.confirm(`Spend ${cost} diamonds?`, lines, 'Warp', () => {
          if (buyWarp(this.ctx.state, hours)) this.ctx.save();
        });
      },
    });
  }

  private packCard(y: number, id: string, diamonds: number, price: string): number {
    return this.card(y, 'icon_diamond_pack', `${diamonds} diamonds`, purchases.isMock ? 'Test purchase: nothing is charged' : 'Diamond pack', {
      text: this.busy ? '...' : price, enabled: !this.busy, style: 'secondary',
      onPress: () => this.confirm(`Buy ${diamonds} diamonds?`, [`${price}${purchases.isMock ? ' (test store: no payment)' : ''}`], 'Buy', async () => {
        this.busy = true;
        const r = await purchases.buy(id);
        this.busy = false;
        if (r.ok) {
          grantDiamonds(this.ctx.state, diamonds, 'purchase');
          this.ctx.save();
        }
      }),
    });
  }
}
