import Phaser from 'phaser';
import { BALANCE } from '../config/balance';
import { EventDef, EventReward, EventUpgradeDef } from '../config/timedEvents';
import { gameNow } from '../core/clock';
import {
  buyEventItem, buyEventUpgrade, claimEventMilestone, currentEvent, eventBenches, eventCrew, eventGiantHp, eventGiantReward, eventMilestoneReady, eventPrice, eventRun, eventUpgradeCost, EventWindow, joinEvent, rewardText, shopLeft, tapEventGiant,
} from '../core/timedEvents';
import { EventRun } from '../core/types';
import { playSfx } from '../platform/sound';
import { anyIcon } from '../render/eventArt';
import { createText } from '../render/text';
import { onTap } from '../render/ui/input';
import { GIANT_ATLAS, nine, PAPER_TEXT, useGiantArt } from '../render/ui/skin';
import { formatLeft } from '../render/views/DailyCards';
import { ProgressBar } from '../render/views/ProgressBar';
import { COLORS } from '../render/visuals';
import { CardListScene, CW, fmt, GAP, X } from './CardListScene';

type Tab = 'play' | 'shop' | 'rewards';

const REWARD_ICON: Record<EventReward['kind'], string> = { diamonds: 'icon_diamond', gift: 'icon_gift', gear: 'icon_worker', decor: 'icon_nav_map' };
const STAGE_H = 196;

/**
 * The timed event (core/timedEvents.ts), opened from its banner on Base. Tabs: the event Giant with the
 * crew, benches and upgrades; the event shop; the milestone track. Opening it joins the event.
 */
export class EventScene extends CardListScene<Tab> {
  private bar: ProgressBar | null = null;

  constructor() {
    super('event');
  }

  protected defaultTab(): Tab {
    return this.view()?.w.phase === 'closing' ? 'shop' : 'play';
  }

  protected build() {
    const s = this.ctx.state;
    if (joinEvent(s, gameNow())) this.ctx.save();
    super.build();
    this.bar = new ProgressBar(this, 150, 5, 'chop');
    this.cameras.main.setBackgroundColor(this.view()?.w.def.color ?? 0x4b2a1e);
  }

  /** The open event and this save's progress in it. */
  private view(): { w: EventWindow; def: EventDef; r: EventRun } | null {
    const s = this.ctx.state;
    const w = currentEvent(s, gameNow());
    const r = w && eventRun(s, w);
    return w && r ? { w, def: w.def, r } : null;
  }

  protected headerIcon(x: number, y: number) {
    return anyIcon(this, x, y, this.view()?.def.currency.icon ?? 'icon_giant');
  }

  protected headerTitle() {
    const v = this.view();
    if (!v) return 'Events';
    return `${fmt(Math.floor(v.r.tokens))} ${v.def.currency.name}`;
  }

  protected tabs() {
    const v = this.view();
    const ready = v && eventMilestoneReady(v.def, v.r) ? 1 : 0;
    return [
      { id: 'play' as const, label: v?.def.name ?? 'Event', icon: 'icon_giant' },
      { id: 'shop' as const, label: 'Shop', icon: 'icon_nav_shop' },
      { id: 'rewards' as const, label: 'Rewards', icon: 'icon_trophy', badge: ready },
    ];
  }

  /** The list shows running numbers: redrawn once a second, and when something is bought. */
  protected listKey() {
    const v = this.view();
    if (!v) return 'none';
    return [Math.floor(this.time.now / 1000), v.w.phase, JSON.stringify(v.r.upgrades), JSON.stringify(v.r.bought), v.r.claimed].join('|');
  }

  protected refresh() {
    super.refresh();
    const v = this.view();
    const on = !!v && this.tab === 'play' && v.w.phase === 'live';
    const hp = v ? v.r.hp / eventGiantHp(v.def, v.r.felled) : 0;
    this.bar?.update(X + CW - 12 - 75, this.stageY + 44, hp, on, 5);
  }
  private stageY = 0;

  protected rebuild(y: number): number {
    const v = this.view();
    if (!v) return this.card(y, 'icon_giant', 'No event right now', 'The next one shows up on Base', { text: 'Base', enabled: true, style: 'secondary', onPress: () => this.goTo('map') });
    const left = (v.w.end - gameNow()) / 1000;
    const grace = left + BALANCE.events.shopGraceHours * 3600;
    y = this.section(y, v.w.phase === 'live' ? `${formatLeft(left)} left` : `The event is over. The shop closes in ${formatLeft(grace)}`);
    if (this.tab === 'shop') return this.shopTab(y, v.def, v.r);
    if (this.tab === 'rewards') return this.rewardsTab(y, v.def, v.r);
    if (v.w.phase !== 'live') return this.card(y, 'icon_trophy', `${v.r.felled} x ${v.def.giant.name} felled`, `${fmt(Math.floor(v.r.earned))} ${v.def.currency.name} earned. Well done!`, null);
    y = this.stage(y, v.def, v.r);
    y = this.section(y, 'Upgrades');
    for (const u of v.def.upgrades) y = this.upgradeCard(y, v.def, v.r, u);
    return y;
  }

  // --- Play ---------------------------------------------------------------------------------------------

  private stage(y: number, def: EventDef, r: EventRun): number {
    this.stageY = y;
    const ink = this.art ? PAPER_TEXT : { title: '#ffffff', body: COLORS.muted };
    this.add2(this.art ? nine(this, X, y, CW, STAGE_H, 'ui_panel_popup') : this.add.rectangle(X, y, CW, STAGE_H, COLORS.uiChip).setOrigin(0, 0));
    const cx = X + 72;
    if (useGiantArt(this)) {
      const tree = this.add2(this.add.image(cx, y + STAGE_H - 8, GIANT_ATLAS.key, def.giant.art).setOrigin(0.5, 1).setTint(0xd8ecff));
      tree.setScale((STAGE_H - 20) / tree.height);
    } else this.add2(this.add.triangle(cx, y + STAGE_H / 2, 0, 140, 50, 0, 100, 140, 0x9fd8d0));
    onTap(this.add2(this.add.zone(cx, y + STAGE_H / 2, 130, STAGE_H - 10)), () => this.chop(cx, y + STAGE_H - 60));
    const tx = X + CW - 12 - 150;
    const line = (i: number, text: string, strong = false) => this.add2(createText(this, tx, y + 66 + i * 14, text, strong ? ink.title : ink.body, 8).setOrigin(0, 0.5));
    this.add2(createText(this, tx, y + 18, `${def.giant.name} ${r.felled + 1}`, ink.title).setOrigin(0, 0.5));
    this.add2(createText(this, tx, y + 34, `${fmt(Math.ceil(r.hp))} / ${fmt(eventGiantHp(def, r.felled))}`, ink.body, 8).setOrigin(0, 0.5));
    line(0, `Felling it: +${fmt(eventGiantReward(def, r.felled))}`);
    line(1, `Crew ${eventCrew(def, r)}, benches ${eventBenches(def, r)}`);
    line(3, `${def.drop.name}: ${fmt(r.drops)}`, true);
    line(4, `${def.product.name} sold: ${fmt(r.made)}`, true);
    line(5, `Each takes ${def.product.uses} ${def.drop.name}`);
    line(6, `and pays ${Math.round(eventPrice(def, r) * 10) / 10} ${def.currency.name}`);
    line(8, 'Tap the tree to help!', true);
    return y + STAGE_H + GAP;
  }

  private chop(x: number, y: number) {
    const v = this.view();
    const d = v ? tapEventGiant(v.def, v.r) : 0;
    if (!d) return;
    playSfx('chop');
    const t = createText(this, x + Phaser.Math.Between(-20, 20), y, `-${fmt(Math.round(d * 10) / 10)}`, '#ffffff').setOrigin(0.5, 0.5).setDepth(20);
    this.tweens.add({ targets: t, y: y - 34, alpha: 0, duration: 600, onComplete: () => t.destroy() });
  }

  private upgradeCard(y: number, def: EventDef, r: EventRun, u: EventUpgradeDef): number {
    const level = r.upgrades[u.id] ?? 0;
    const cost = eventUpgradeCost(r, u);
    return this.card(y, u.icon, `${u.name}  Lv ${level}/${u.maxLevel}`, cost === null ? u.desc : `${u.desc} for ${fmt(cost)} ${def.currency.name}`, {
      text: cost === null ? 'MAX' : fmt(cost), enabled: cost !== null && r.tokens >= cost,
      onPress: () => {
        if (buyEventUpgrade(r, u)) this.ctx.save();
      },
    });
  }

  // --- Shop and rewards ------------------------------------------------------------------------------------

  private shopTab(y: number, def: EventDef, r: EventRun): number {
    const s = this.ctx.state;
    for (const item of def.shop) {
      const left = shopLeft(s, r, item);
      const only = item.reward.kind === 'gear' || item.reward.kind === 'decor';
      const sub = only ? (left ? 'Only in this event' : 'Yours!') : left ? `${left} left` : 'Sold out';
      y = this.card(y, REWARD_ICON[item.reward.kind], item.name, sub, {
        text: left ? fmt(item.cost) : 'Done', enabled: left > 0 && r.tokens >= item.cost,
        onPress: () => this.confirm(`Spend ${fmt(item.cost)}?`, [`${item.name} for ${fmt(item.cost)} ${def.currency.name}`], 'Buy', () => {
          if (buyEventItem(this.ctx.state, def, r, item.id)) this.ctx.save();
        }),
      }, undefined, left === 0);
    }
    return y;
  }

  private rewardsTab(y: number, def: EventDef, r: EventRun): number {
    def.milestones.forEach((m, i) => {
      const claimed = i < r.claimed;
      const ready = i === r.claimed && eventMilestoneReady(def, r);
      y = this.card(y, REWARD_ICON[m.reward.kind], rewardText(m.reward), `Earn ${fmt(m.at)} ${def.currency.name}`, {
        text: claimed ? 'Claimed' : ready ? 'Claim!' : r.earned >= m.at ? 'Ready' : `${Math.floor((r.earned / m.at) * 100)}%`, enabled: ready,
        onPress: () => {
          if (claimEventMilestone(this.ctx.state, def, r)) this.ctx.save();
        },
      }, undefined, claimed);
    });
    return y;
  }
}
