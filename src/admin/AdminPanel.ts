import type Phaser from 'phaser';
import { RESOURCES, RESOURCE_BY_ID } from '../config/resources';
import { UPGRADE_BY_ID } from '../config/upgrades';
import { bottlenecks } from '../core/advice';
import { EarningsSampler } from '../core/birds';
import { spawnBush } from '../core/bush';
import { currentGiant, damageGiant, giantPlayable, nextGiant } from '../core/giant';
import { applyOfflineProgress, chainIncomePerSecond, emptyLedger, offlineRates, runChunk } from '../core/offline';
import { eventDefs } from '../config/timedEvents';
import { gameNow } from '../core/clock';
import { prestigeOf } from '../core/prestige';
import { adminClearEvent, adminStartEvent, eventsOf, updateEvents } from '../core/timedEvents';
import { getCost, isMaxed } from '../core/systems/upgradeSystem';
import { GameContext } from '../GameContext';
import { withoutAnalytics } from '../platform/analytics';
import { ensureAdminCss, refreshAdminBadge } from './access';
import {
  currentOf, defaultOf, DEFAULTS, exportNested, importOverrides, loadOverrides, numericPaths, resetAllOverrides, resetOverride, setOverride, whenApplies,
} from './overrides';

/**
 * ADMIN panel (developer / tester tool): balance.ts values by tab, editable live on this device only,
 * plus cheats, live chain stats and export / import of the overrides. Plain DOM over the game canvas,
 * loaded only when opened (admin/access.ts). Everything here is marked ADMIN; cheats send no analytics.
 */

const BALANCE_TABS = ['Forest', 'Cart', 'Workers', 'Buildings', 'Village', 'Bird', 'Bush', 'Giant Trees', 'Offline', 'Shop', 'Other'] as const;
const TABS = [...BALANCE_TABS, 'Cheats', 'Stats', 'Export'] as const;
type Tab = (typeof TABS)[number];

/** balance.ts top-level section -> tab. Sections not listed (new ones too) go to Other. */
const SECTION_TAB: Record<string, Tab> = {
  trees: 'Forest', forest: 'Forest', click: 'Forest', tutorial: 'Forest',
  cart: 'Cart', truck: 'Cart',
  worker: 'Workers', specialistBonus: 'Workers', taskWeights: 'Workers', house: 'Workers', gear: 'Workers',
  storage: 'Buildings', trayBatches: 'Buildings', trayUrgency: 'Buildings', dockCapacity: 'Buildings', stations: 'Buildings', recipes: 'Buildings', products: 'Buildings',
  city: 'Village', missions: 'Village', market: 'Village', bigOrder: 'Village', collection: 'Shop',
  birds: 'Bird', bush: 'Bush', giant: 'Giant Trees', offline: 'Offline',
  shop: 'Shop', diamonds: 'Shop', gifts: 'Shop', prestige: 'Shop',
};
/** Upgrade costs (BALANCE.upgrades.<id>) go to the tab of the sheet they're bought on. */
const SHEET_TAB: Record<string, Tab> = {
  forest: 'Forest', workers: 'Workers', house: 'Workers', sawmill: 'Buildings', workshop: 'Buildings', warehouse: 'Buildings', city: 'Village', giant: 'Giant Trees',
};

function tabOf(path: string): Tab {
  const [top, second] = path.split('.');
  if (top === 'upgrades') return SHEET_TAB[UPGRADE_BY_ID[second]?.sheet ?? ''] ?? 'Other';
  return SECTION_TAB[top] ?? 'Other';
}

/** Group heading (first two path parts, or the section) and the field's own label. */
function split(path: string): [string, string] {
  const parts = path.split('.');
  if (parts.length <= 2) return [parts[0], parts.slice(1).join('.') || parts[0]];
  return [`${parts[0]}.${parts[1]}`, parts.slice(2).join('.')];
}

const fmt = (n: number) => (Math.abs(n) >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : Math.abs(n) >= 1e4 ? `${(n / 1e3).toFixed(1)}k` : `${+n.toFixed(2)}`);
const dur = (s: number) => (!Number.isFinite(s) ? 'never (no income)' : s <= 0 ? 'now' : s < 60 ? `${Math.ceil(s)}s` : s < 3600 ? `${Math.floor(s / 60)}m ${Math.round(s % 60)}s` : `${Math.floor(s / 3600)}h ${Math.round((s % 3600) / 60)}m`);
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

const CSS = `
.adm{position:fixed;inset:0;z-index:10000;display:flex;justify-content:center;background:#0007;font:13px/1.35 system-ui,sans-serif;color:#2b1d22}
.adm-box{width:100%;max-width:480px;height:100%;display:flex;flex-direction:column;background:#f3e2bd;border-left:3px solid #b3261e;border-right:3px solid #b3261e}
.adm-head{display:flex;align-items:center;gap:8px;background:#b3261e;color:#fff;padding:8px 10px;font-weight:bold}
.adm-head .sp{flex:1}.adm-head button{background:#fff2;color:#fff;border:1px solid #fff6;border-radius:6px;padding:4px 10px;font-weight:bold}
.adm-warn{background:#2b1d22;color:#f3e2bd;font-size:11px;padding:4px 10px}
.adm-tabs{display:flex;gap:4px;overflow-x:auto;padding:6px;background:#e7cf9f;flex-shrink:0}
.adm-tabs button{flex-shrink:0;border:1px solid #8a5a3c;background:#f3e2bd;border-radius:6px;padding:5px 8px;font:inherit;font-size:12px}
.adm-tabs button.on{background:#2b1d22;color:#f3e2bd}
.adm-tabs button .n{color:#b3261e;font-weight:bold;margin-left:3px}
.adm-tools{display:flex;gap:6px;padding:6px 10px;align-items:center}
.adm-tools input{flex:1;padding:6px;font:inherit;border:1px solid #8a5a3c;border-radius:6px}
.adm-body{flex:1;overflow-y:auto;padding:0 10px 30px}
.adm h4{margin:12px 0 4px;font-size:12px;color:#8a3510;border-bottom:1px solid #d8b98a}
.adm-f{display:grid;grid-template-columns:1fr 84px 28px;gap:2px 6px;align-items:center;padding:4px 0;border-bottom:1px dashed #e0c89c}
.adm-f.ch{background:#ffd9d2}
.adm-f label{font-size:12px;word-break:break-word}.adm-f input[type=number]{width:100%;padding:3px;font:inherit;border:1px solid #8a5a3c;border-radius:4px;box-sizing:border-box}
.adm-f input[type=range]{grid-column:1/3;width:100%;margin:0}
.adm-f .meta{grid-column:1/4;font-size:10px;color:#7a5a46}.adm-f .meta b{color:#b3261e}
.adm-f button{padding:2px;border:1px solid #8a5a3c;background:#fff8;border-radius:4px}
.adm-row{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:6px 0}
.adm-row button,.adm-btn{padding:7px 10px;font:bold 12px system-ui;border:1px solid #8a5a3c;background:#fff8;border-radius:6px}
.adm-row button.red{background:#b3261e;color:#fff;border-color:#7a1712}
.adm-row input,.adm-row select{padding:6px;font:inherit;border:1px solid #8a5a3c;border-radius:6px}
.adm-out{font-size:12px;background:#fff6;border-radius:6px;padding:6px;margin:6px 0;white-space:pre-wrap}
.adm textarea{width:100%;min-height:140px;font:11px monospace;box-sizing:border-box}
.adm table{width:100%;border-collapse:collapse;font-size:12px}.adm td{padding:2px 4px;border-bottom:1px solid #e0c89c}.adm td.r{text-align:right}
`;

let open: AdminPanel | null = null;

/** Open the panel (one at a time). */
export function openAdminPanel(game: Phaser.Game) {
  if (open) return;
  open = new AdminPanel(game);
}

class AdminPanel {
  private root: HTMLDivElement;
  private body: HTMLDivElement;
  private tabsEl: HTMLDivElement;
  private search: HTMLInputElement;
  private tab: Tab = 'Forest';
  private paths = numericPaths(DEFAULTS);
  private timer = 0;
  private resetArmed = 0;
  /** Sales-based income/min, sampled while the panel is open (the HUD's own sampler isn't shared). */
  private sampler = new EarningsSampler(60);

  constructor(private game: Phaser.Game) {
    ensureAdminCss();
    if (!document.getElementById('admin-panel-css')) {
      const s = document.createElement('style');
      s.id = 'admin-panel-css';
      s.textContent = CSS;
      document.head.appendChild(s);
    }
    this.root = document.createElement('div');
    this.root.className = 'adm';
    this.root.innerHTML = `<div class="adm-box">
      <div class="adm-head"><span class="adm-tag" style="background:#fff;color:#b3261e">ADMIN</span><span class="sp">Balance panel</span><button data-close>Close</button></div>
      <div class="adm-warn">Developer tool. Changes apply only to this device (localStorage). Not for players.</div>
      <div class="adm-tabs"></div>
      <div class="adm-tools"><input type="search" placeholder="Search all values (e.g. growTimes, capacity)" /></div>
      <div class="adm-body"></div></div>`;
    this.body = this.root.querySelector('.adm-body')!;
    this.tabsEl = this.root.querySelector('.adm-tabs')!;
    this.search = this.root.querySelector('input[type=search]')!;
    this.root.querySelector('[data-close]')!.addEventListener('click', () => this.close());
    this.search.addEventListener('input', () => this.render());
    // Keys typed here are not game input.
    this.root.addEventListener('keydown', (e) => e.stopPropagation());
    document.body.appendChild(this.root);
    this.render();
    this.timer = window.setInterval(() => this.tick(), 1000);
  }

  private get ctx(): GameContext {
    return this.game.registry.get('ctx') as GameContext;
  }

  private close() {
    clearInterval(this.timer);
    this.root.remove();
    open = null;
    this.ctx?.save();
  }

  private tick() {
    const s = this.ctx?.state;
    if (s) this.sampler.push(performance.now() / 1000, s.stats.earned);
    if (this.tab === 'Stats' && !this.search.value) this.renderStats();
  }

  // --- Layout -----------------------------------------------------------------------------------

  private renderTabs() {
    const o = loadOverrides();
    const count = (t: Tab) => Object.keys(o).filter((p) => tabOf(p) === t).length;
    this.tabsEl.innerHTML = TABS.map((t) => {
      const n = (BALANCE_TABS as readonly string[]).includes(t) ? count(t) : 0;
      return `<button data-tab="${t}" class="${t === this.tab && !this.search.value ? 'on' : ''}">${t}${n ? `<span class="n">${n}</span>` : ''}</button>`;
    }).join('');
    this.tabsEl.querySelectorAll<HTMLButtonElement>('button').forEach((b) =>
      b.addEventListener('click', () => {
        this.tab = b.dataset.tab as Tab;
        this.search.value = '';
        this.render();
      }),
    );
  }

  private render() {
    this.renderTabs();
    refreshAdminBadge();
    const q = this.search.value.trim().toLowerCase();
    if (q) return this.renderFields(this.paths.filter((p) => p.toLowerCase().includes(q)), true);
    if (this.tab === 'Cheats') return this.renderCheats();
    if (this.tab === 'Stats') return this.renderStats();
    if (this.tab === 'Export') return this.renderExport();
    this.renderFields(this.paths.filter((p) => tabOf(p) === this.tab), false);
  }

  // --- Balance fields ---------------------------------------------------------------------------

  private renderFields(paths: string[], showTab: boolean) {
    const o = loadOverrides();
    const changed = paths.filter((p) => p in o).length;
    let html = `<div class="adm-row"><span>${paths.length} values${changed ? `, <b>${changed} changed</b>` : ''}</span>${changed ? '<button data-reset-tab>Reset these to default</button>' : ''}</div>`;
    let group = '';
    for (const p of paths) {
      const [g, label] = split(p);
      if (g !== group) {
        group = g;
        html += `<h4>${esc(g)}${showTab ? ` <small>(${tabOf(p)})</small>` : ''}</h4>`;
      }
      const def = defaultOf(p)!;
      const cur = currentOf(p) ?? def;
      const max = def > 0 ? def * 4 : def < 0 ? 0 : 10;
      const min = def < 0 ? def * 4 : 0;
      const step = Number.isInteger(def) && Math.abs(def) >= 2 ? 1 : 'any';
      const when = whenApplies(p);
      const note = when === 'reload' ? ' · <b>applies after reload</b>' : when === 'newGame' ? ' · <b>applies to new saves</b>' : '';
      html += `<div class="adm-f ${p in o ? 'ch' : ''}" data-p="${esc(p)}">
        <label>${esc(label)}</label><input type="number" step="${step}" value="${cur}" />
        <button title="Reset to default" data-reset ${p in o ? '' : 'disabled'}>↺</button>
        <input type="range" min="${min}" max="${Math.max(max, cur)}" step="${step === 1 ? 1 : (max - min) / 200 || 0.01}" value="${cur}" />
        <div class="meta">default ${def}${note}</div></div>`;
    }
    this.body.innerHTML = html;
    this.body.querySelector('[data-reset-tab]')?.addEventListener('click', () => {
      for (const p of paths) if (p in loadOverrides()) resetOverride(p);
      this.render();
    });
    this.body.querySelectorAll<HTMLDivElement>('.adm-f').forEach((row) => {
      const p = row.dataset.p!;
      const num = row.querySelector<HTMLInputElement>('input[type=number]')!;
      const range = row.querySelector<HTMLInputElement>('input[type=range]')!;
      const reset = row.querySelector<HTMLButtonElement>('[data-reset]')!;
      const apply = (v: number, from: 'num' | 'range') => {
        if (!Number.isFinite(v) || !setOverride(p, v)) return;
        if (from === 'range') num.value = String(+v.toFixed(4));
        else range.value = String(v);
        const on = p in loadOverrides();
        row.classList.toggle('ch', on);
        reset.disabled = !on;
        this.renderTabs();
        refreshAdminBadge();
      };
      num.addEventListener('change', () => apply(parseFloat(num.value), 'num'));
      range.addEventListener('input', () => apply(parseFloat(range.value), 'range'));
      reset.addEventListener('click', () => {
        resetOverride(p);
        const v = String(defaultOf(p));
        num.value = v;
        range.value = v;
        row.classList.remove('ch');
        reset.disabled = true;
        this.renderTabs();
        refreshAdminBadge();
      });
    });
  }

  // --- Cheats -----------------------------------------------------------------------------------

  /** Run a cheat: no analytics for anything it causes, then save. */
  private cheat(fn: () => string | void) {
    const msg = withoutAnalytics(fn);
    this.ctx.save();
    const out = this.body.querySelector('.adm-out');
    if (out && msg) out.textContent = msg;
  }

  private renderCheats() {
    const s = this.ctx.state;
    const giant = giantPlayable(s) ? currentGiant(s) : null;
    const next = nextGiant(s);
    this.body.innerHTML = `
      <h4>Coins <span class="adm-tag">ADMIN</span></h4>
      <div class="adm-row">${[100, 1000, 10000, 1e6].map((n) => `<button data-coins="${n}">+${fmt(n)}</button>`).join('')}</div>
      <h4>Diamonds</h4>
      <div class="adm-row">${[10, 100, 1000].map((n) => `<button data-dia="${n}">+${n}</button>`).join('')}</div>
      <h4>Items (into the warehouse)</h4>
      <div class="adm-row"><select data-res>${RESOURCES.map((r) => `<option value="${r.id}">${esc(r.name)}</option>`).join('')}</select>
        <input data-qty type="number" value="10" style="width:70px" /><button data-items>Add</button></div>
      <h4>Time skip (runs the offline simulation)</h4>
      <div class="adm-row"><button data-skip="60">+1 min</button><button data-skip="3600">+1 h</button><button data-skip="28800">+8 h</button></div>
      <h4>Giant Tree</h4>
      <div class="adm-row"><button data-giant ${giant ? '' : 'disabled'}>Fell ${esc(giant?.name ?? '(none playable)')} now${next ? ` · next: ${esc(next.name)}` : ''}</button></div>
      <h4>Bird and Bush</h4>
      <div class="adm-row"><button data-bird="blue">Bird now</button><button data-bird="golden">Golden bird now</button><button data-bush>Bonus Bush now</button></div>
      <h4>Timed events (this device; also ones that are off)</h4>
      <div class="adm-row"><select data-ev>${eventDefs().map((d) => `<option value="${esc(d.id)}">${esc(d.name)} (${d.enabled ? 'scheduled' : 'off'})</option>`).join('')}</select>
        <button data-ev-go="start">Start now</button><button data-ev-go="late">2 h 5 min before its end</button><button data-ev-go="end">End it</button><button data-ev-go="clear">Clear</button><button data-ev-tok>+1000 event coins</button></div>
      <h4>Prestige</h4>
      <div class="adm-row"><button data-stars="10">+10 stars</button><button data-stars="100">+100 stars</button></div>
      <h4>Save</h4>
      <div class="adm-row"><button class="red" data-wipe>Reset save (wipe progress)</button></div>
      <div class="adm-out">Cheats send no analytics. Coins and diamonds here don't count as earned.</div>`;
    const on = (sel: string, fn: (el: HTMLElement) => void) => this.body.querySelectorAll<HTMLElement>(sel).forEach((el) => el.addEventListener('click', () => fn(el)));
    on('[data-coins]', (el) => this.cheat(() => {
      s.coins += Number(el.dataset.coins);
      return `+${fmt(Number(el.dataset.coins))} coins (now ${fmt(s.coins)})`;
    }));
    on('[data-dia]', (el) => this.cheat(() => {
      s.meta.diamonds += Number(el.dataset.dia);
      return `+${el.dataset.dia} diamonds (now ${s.meta.diamonds})`;
    }));
    on('[data-items]', () => this.cheat(() => {
      const res = this.body.querySelector<HTMLSelectElement>('[data-res]')!.value;
      const n = Math.max(0, Math.floor(Number(this.body.querySelector<HTMLInputElement>('[data-qty]')!.value) || 0));
      s.stock[res] = (s.stock[res] ?? 0) + n;
      return `+${n} ${RESOURCE_BY_ID[res]?.name ?? res} (storage caps ignored)`;
    }));
    on('[data-skip]', (el) => this.cheat(() => {
      const secs = Number(el.dataset.skip);
      const before = s.coins;
      const report = applyOfflineProgress(s, secs);
      if (!report) return 'Too short to simulate.';
      this.game.events.emit('admin:offlineReport', report);
      return `Skipped ${dur(report.seconds)}${report.capped ? ' (capped at the offline max)' : ''}: +${fmt(s.coins - before)} coins, ${report.sold} sold`;
    }));
    on('[data-giant]', () => this.cheat(() => {
      if (!giantPlayable(s)) return 'No playable Giant Tree.';
      const name = currentGiant(s).name;
      damageGiant(s, s.giant.hp + 1, 'tap');
      this.renderCheats();
      return `${name} felled: its unlocks are granted.`;
    }));
    on('[data-bird]', (el) => this.cheat(() => {
      const birds = this.game.registry.get('birds') as { spawnNow(kind?: string): void } | undefined;
      birds?.spawnNow(el.dataset.bird);
      this.close();
    }));
    on('[data-bush]', () => this.cheat(() => {
      spawnBush(s);
      this.close();
    }));
    on('[data-ev-go]', (el) => this.cheat(() => {
      const def = eventDefs().find((d) => d.id === this.body.querySelector<HTMLSelectElement>('[data-ev]')!.value);
      if (!def) return 'No event.';
      const now = gameNow();
      const go = el.dataset.evGo;
      if (go === 'clear') {
        adminClearEvent(s);
        return 'Events are back on their schedule; progress cleared.';
      }
      const ago = go === 'start' ? 0 : go === 'late' ? def.hours * 3600 - 2 * 3600 - 300 : def.hours * 3600 + 1;
      adminStartEvent(s, def.id, now, ago * 1000);
      updateEvents(s, now);
      return `${def.name}: ${go === 'start' ? `running for ${def.hours} h (banner on Base)` : go === 'late' ? '2 h 5 min left' : 'over, its shop is open for a day if you took part'}.`;
    }));
    on('[data-ev-tok]', () => this.cheat(() => {
      const r = eventsOf(s).run;
      if (!r) return 'No event is running.';
      r.tokens += 1000;
      r.earned += 1000;
      return `Event coins: ${Math.floor(r.tokens)}`;
    }));
    on('[data-stars]', (el) => this.cheat(() => {
      prestigeOf(s).stars += Number(el.dataset.stars);
      return `Craftsman Stars: ${prestigeOf(s).stars}`;
    }));
    on('[data-wipe]', (el) => {
      if (Date.now() - this.resetArmed > 3000) {
        this.resetArmed = Date.now();
        el.textContent = 'Tap again to wipe the save';
        return;
      }
      void this.ctx.saves.clear().then(() => location.reload());
    });
  }

  // --- Live stats -------------------------------------------------------------------------------

  private renderStats() {
    const s = this.ctx?.state;
    if (!s) return;
    const sold = this.sampler.rate();
    const rates = offlineRates(s);
    const model = chainIncomePerSecond(s, rates);
    const income = sold > 0 ? sold : model;
    // An hour of the offline model (no shelf caps): what each step really makes, against what it could
    // make (forest: what grows; stations: full speed). Steps: 0 = forest, then the chain depth.
    const ledger = emptyLedger();
    runChunk(s, rates, {}, 3600, ledger, { estimate: true });
    const stages: { step: number; name: string; actual: number; cap: number }[] = [];
    for (const [res, max] of Object.entries(rates.logsMax)) stages.push({ step: 0, name: `Forest: ${RESOURCE_BY_ID[res]?.name ?? res}`, actual: (ledger.produced[res] ?? 0) / 60, cap: max * 60 });
    const byOut = new Map<string, { step: number; cap: number; where: string[] }>();
    for (const st of rates.stations)
      for (const [res, k] of Object.entries(st.recipe.output)) {
        const e = byOut.get(res) ?? { step: st.depth, cap: 0, where: [] };
        e.cap += st.batches * k * 60;
        e.step = Math.max(e.step, st.depth);
        e.where.push(st.id);
        byOut.set(res, e);
      }
    for (const [res, e] of byOut) stages.push({ step: e.step, name: `${RESOURCE_BY_ID[res]?.name ?? res} (${e.where.join(', ')})`, actual: (ledger.produced[res] ?? 0) / 60, cap: e.cap });
    stages.sort((a, b) => a.step - b.step);
    const use = (x: { actual: number; cap: number }) => (x.cap > 0 ? x.actual / x.cap : 0);
    const rows = stages.map((x) => `<tr><td>Step ${x.step}: ${esc(x.name)}</td><td class="r">${fmt(x.actual)}/min</td><td class="r">of ${fmt(x.cap)} · ${Math.round(use(x) * 100)}%</td></tr>`);
    // The bottleneck: the first step that runs flat out while a later one waits for it.
    const full = (x: { actual: number; cap: number }) => x.cap > 0 && use(x) >= 0.9;
    const limit = stages.find((x, i) => full(x) && stages.slice(i + 1).some((y) => y.step > x.step && !full(y)));
    const forestShort = stages.find((x) => x.step === 0 && x.cap > 0 && !full(x));
    const issues = bottlenecks(s).map((b) => `• ${esc(b.text)}`);
    if (limit) issues.unshift(`• Chain bottleneck: ${esc(limit.name)}, at ${Math.round(use(limit) * 100)}% while later steps wait`);
    if (forestShort) issues.unshift(`• ${esc(forestShort.name)}: ${fmt(forestShort.actual)}/min of ${fmt(forestShort.cap)} grown (workers or the cart limit it)`);
    const afford = (id: string, label: string) => {
      const def = UPGRADE_BY_ID[id];
      if (!def) return '';
      if (isMaxed(s, def)) return `<tr><td>${label}</td><td class="r" colspan="2">maxed</td></tr>`;
      const cost = getCost(s, def);
      const left = cost - s.coins;
      return `<tr><td>${label} (${fmt(cost)}c)</td><td class="r" colspan="2">${left <= 0 ? 'affordable now' : dur(left / income)}</td></tr>`;
    };
    this.body.innerHTML = `
      <h4>Income</h4>
      <table><tr><td>Sales, last minute</td><td class="r">${fmt(sold * 60)}/min</td></tr>
      <tr><td>Chain model (offline estimate)</td><td class="r">${fmt(model * 60)}/min</td></tr>
      <tr><td>Coins</td><td class="r">${fmt(s.coins)}</td></tr></table>
      <h4>Time to afford</h4>
      <table>${afford('hireWorker', 'Next worker')}${afford('addPlot', 'Next plot')}${afford('addSaw', 'Next saw')}</table>
      <h4>Chain throughput (model: made per min, of what the step could do)</h4>
      <table>${rows.join('') || '<tr><td>No production yet</td></tr>'}</table>
      <h4>Bottlenecks</h4>
      <div class="adm-out">${issues.join('\n') || 'None right now'}</div>
      <div class="adm-out">Updates every second while this tab is open. "Sales" is measured since the panel opened.</div>`;
  }

  // --- Export / import --------------------------------------------------------------------------

  private renderExport() {
    const o = loadOverrides();
    const json = JSON.stringify(exportNested(o), null, 2);
    this.body.innerHTML = `
      <h4>Export <span class="adm-tag">ADMIN</span></h4>
      <div class="adm-out">${Object.keys(o).length} override(s). Shaped like balance.ts: copy the numbers back into it.</div>
      <textarea readonly data-out>${esc(json)}</textarea>
      <div class="adm-row"><button data-copy>Copy</button><button data-dl>Download .json</button></div>
      <h4>Import</h4>
      <div class="adm-out">Paste exported JSON (nested like balance.ts, or flat {"cart.capacity": 3}). Replaces the current overrides.</div>
      <textarea data-in placeholder='{ "cart": { "capacity": 3 } }'></textarea>
      <div class="adm-row"><button data-import>Import</button><input type="file" accept=".json,application/json" data-file /></div>
      <h4>Reset</h4>
      <div class="adm-row"><button class="red" data-reset-all>Reset ALL values to default</button></div>
      <div class="adm-out" data-msg></div>`;
    const msg = (t: string) => (this.body.querySelector('[data-msg]')!.textContent = t);
    this.body.querySelector('[data-copy]')!.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(json);
        msg('Copied to the clipboard.');
      } catch {
        const ta = this.body.querySelector<HTMLTextAreaElement>('[data-out]')!;
        ta.select();
        msg('Clipboard blocked: the text is selected, copy it by hand.');
      }
    });
    this.body.querySelector('[data-dl]')!.addEventListener('click', () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
      a.download = `balance-overrides-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
    const doImport = (text: string) => {
      try {
        const r = importOverrides(text);
        this.render();
        msg(`Imported ${r.applied} value(s).${r.unknown.length ? ` Unknown, skipped: ${r.unknown.join(', ')}` : ''}`);
      } catch (e) {
        msg(`Import failed: ${(e as Error).message}`);
      }
    };
    this.body.querySelector('[data-import]')!.addEventListener('click', () => doImport(this.body.querySelector<HTMLTextAreaElement>('[data-in]')!.value));
    this.body.querySelector<HTMLInputElement>('[data-file]')!.addEventListener('change', async (e) => {
      const f = (e.target as HTMLInputElement).files?.[0];
      if (f) doImport(await f.text());
    });
    this.body.querySelector('[data-reset-all]')!.addEventListener('click', () => {
      resetAllOverrides();
      this.render();
      msg('Every value is back to balance.ts.');
    });
  }
}
