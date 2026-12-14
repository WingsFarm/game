import { BALANCE } from '../config/balance';
import { MILESTONES, milestoneReward, MissionType } from '../config/missions';
import { dateKey } from '../core/meta';
import {
  chestReady, claimable, claimChest, claimMilestone, claimTask, milestoneClaimed, milestoneList, milestoneProgress, milestoneReady, refreshMissions, taskDef,
  taskProgress, tasksOf, weekKey,
} from '../core/missions';
import { GameState, MissionSlot } from '../core/types';
import { CardListScene } from './CardListScene';

/** Time left until a local date boundary, "5h 12m". */
function untilText(ms: number): string {
  const m = Math.max(0, Math.floor(ms / 60000));
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  return d > 0 ? `${d}d ${h}h` : `${h}h ${m % 60}m`;
}

function nextMidnight(now: Date): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
}

function nextMonday(now: Date): Date {
  const [y, m, d] = weekKey(dateKey(now)).split('-').map(Number);
  return new Date(y, m - 1, d + 7);
}

/**
 * Tasks: Daily (3 tasks + a bonus chest once all are claimed), Weekly (5 bigger ones) and
 * Milestones (one-time progression goals, the nearest open ones shown). Each card: progress bar,
 * diamond reward, claim button. Tabs show how many rewards wait.
 */
export class TasksScene extends CardListScene<MissionType> {
  constructor() {
    super('tasks');
  }

  protected defaultTab(): MissionType {
    const c = claimable(this.ctx.state);
    return c.daily ? 'daily' : c.weekly ? 'weekly' : c.milestone ? 'milestone' : 'daily';
  }

  protected build() {
    refreshMissions(this.ctx.state, dateKey(new Date()));
    super.build();
  }

  protected headerTitle() {
    return `Tasks  ·  ${this.ctx.state.meta.diamonds} diamonds`;
  }

  protected tabs() {
    const c = claimable(this.ctx.state);
    return [
      { id: 'daily' as const, label: 'Daily', icon: 'icon_moon_clock', badge: c.daily },
      { id: 'weekly' as const, label: 'Weekly', icon: 'icon_warp', badge: c.weekly },
      { id: 'milestone' as const, label: 'Milestones', icon: 'icon_trophy', badge: c.milestone },
    ];
  }

  protected listKey() {
    const s = this.ctx.state;
    const now = new Date();
    refreshMissions(s, dateKey(now));
    const ms = s.meta.missions;
    const tasks = [...ms.daily.tasks, ...ms.weekly.tasks].map((t) => `${t.id}:${Math.min(t.target, Math.floor(taskProgress(s, t)))}:${t.claimed}`);
    const miles = milestoneList(s).map((m) => `${m.id}:${Math.min(m.target, Math.floor(milestoneProgress(s, m)))}`);
    // The countdown in the section title changes once a minute.
    return [s.meta.diamonds, ms.daily.key, ms.weekly.key, ms.daily.chest, s.meta.achievements.length, tasks.join(','), miles.join(','), Math.floor(now.getTime() / 60000)].join('|');
  }

  protected rebuild(y: number): number {
    const s = this.ctx.state;
    const now = new Date();
    if (this.tab === 'daily') {
      y = this.section(y, `Daily tasks  ·  new in ${untilText(nextMidnight(now).getTime() - now.getTime())}`);
      for (const t of tasksOf(s, 'daily')) y = this.taskCard(y, s, 'daily', t);
      y = this.chestCard(y, s);
    } else if (this.tab === 'weekly') {
      y = this.section(y, `Weekly tasks  ·  new in ${untilText(nextMonday(now).getTime() - now.getTime())}`);
      for (const t of tasksOf(s, 'weekly')) y = this.taskCard(y, s, 'weekly', t);
    } else {
      y = this.section(y, `Milestones  ${s.meta.achievements.length}/${MILESTONES.length}`);
      for (const m of milestoneList(s)) {
        const ready = milestoneReady(s, m);
        const reward = milestoneReward(m);
        y = this.card(y, m.icon, m.name, m.desc, {
          text: `+${reward}`, gem: true, enabled: ready,
          onPress: () => claimMilestone(this.ctx.state, m.id) && this.ctx.save(),
        }, { value: milestoneProgress(s, m), target: m.target });
      }
      const done = MILESTONES.filter((m) => milestoneClaimed(s, m.id));
      if (done.length) {
        y = this.section(y, 'Completed');
        for (const m of done.slice(-5).reverse()) y = this.card(y, m.icon, m.name, m.desc, { text: 'Claimed', enabled: false, onPress: () => {} }, undefined, true);
      }
    }
    return y;
  }

  private taskCard(y: number, s: GameState, type: 'daily' | 'weekly', t: MissionSlot): number {
    const def = taskDef(t);
    if (!def) return y;
    const p = taskProgress(s, t);
    return this.card(y, def.icon, def.text(t.target), t.claimed ? 'Done' : `Reward: ${t.reward} diamonds`,
      t.claimed
        ? { text: 'Claimed', enabled: false, onPress: () => {} }
        : { text: `+${t.reward}`, gem: true, enabled: p >= t.target, onPress: () => claimTask(this.ctx.state, type, t.id) && this.ctx.save() },
      t.claimed ? undefined : { value: p, target: t.target }, t.claimed);
  }

  private chestCard(y: number, s: GameState): number {
    const ch = BALANCE.missions.daily.chest;
    const d = s.meta.missions.daily;
    const claimed = d.tasks.filter((t) => t.claimed).length;
    const sub = d.chest ? 'Opened: come back tomorrow' : `+${ch.diamonds} diamonds and a Common Gift`;
    return this.card(y, 'icon_gift', 'Bonus chest: finish all 3', sub, {
      text: d.chest ? 'Opened' : `+${ch.diamonds}`, gem: !d.chest, enabled: chestReady(s),
      onPress: () => claimChest(this.ctx.state) && this.ctx.save(),
    }, d.chest ? undefined : { value: claimed, target: d.tasks.length || 3 }, d.chest);
  }
}
