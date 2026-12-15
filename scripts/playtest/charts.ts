/**
 * charts.html: one self-contained page (inline SVG + vanilla JS, no CDN) drawn from summary.json.
 * Palette: the dataviz reference instance (categorical slots in fixed order: persona = slot).
 */
export function chartsHtml(summary: unknown): string {
  const data = JSON.stringify(summary).replace(/</g, '\\u003c');
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Playtest charts</title>
<style>
.viz-root{color-scheme:light;--surface-1:#ffffff;--surface-2:#f6f6f4;--text-primary:#191919;--text-secondary:#666666;--grid:#e6e6e3;--axis:#bdbdb8;
--s1:#257de0;--s2:#f47230;--s3:#00b894;--s4:#f2a600;--s5:#ee7fac;--s6:#008a17;--s7:#6a4ce2;--s8:#ec4647;--band:rgba(37,125,224,.10);--ok:#008a17;--bad:#c62828}
@media (prefers-color-scheme:dark){:root:where(:not([data-theme="light"])) .viz-root{color-scheme:dark;--surface-1:#191919;--surface-2:#222220;--text-primary:#efefef;--text-secondary:#9c9c9c;--grid:#2f2f2d;--axis:#555552;
--s1:#338ced;--s2:#e76624;--s3:#00a888;--s4:#d28e05;--s5:#e24d8b;--s6:#0aac23;--s7:#9887ef;--s8:#eb6263;--band:rgba(51,140,237,.16);--ok:#0aac23;--bad:#eb6263}}
:root[data-theme="dark"] .viz-root{color-scheme:dark;--surface-1:#191919;--surface-2:#222220;--text-primary:#efefef;--text-secondary:#9c9c9c;--grid:#2f2f2d;--axis:#555552;
--s1:#338ced;--s2:#e76624;--s3:#00a888;--s4:#d28e05;--s5:#e24d8b;--s6:#0aac23;--s7:#9887ef;--s8:#eb6263;--band:rgba(51,140,237,.16);--ok:#0aac23;--bad:#eb6263}
body{margin:0;font:14px/1.45 system-ui,-apple-system,Segoe UI,sans-serif}
.viz-root{background:var(--surface-2);color:var(--text-primary);min-height:100vh;padding:24px}
h1{font-size:22px;margin:0 0 4px}.sub{color:var(--text-secondary);margin:0 0 20px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(520px,1fr));gap:16px}
.card{background:var(--surface-1);border-radius:10px;padding:16px 16px 10px;position:relative}
.card h2{font-size:15px;margin:0 0 2px}.card p{margin:0 0 8px;color:var(--text-secondary);font-size:12.5px}
.legend{display:flex;flex-wrap:wrap;gap:12px;font-size:12px;color:var(--text-secondary);margin:4px 0 6px}
.legend i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:5px;vertical-align:-1px}
svg{display:block;width:100%;height:auto;overflow:visible}
svg text{fill:var(--text-secondary);font-size:11px}
.tip{position:absolute;pointer-events:none;background:var(--surface-1);border:1px solid var(--grid);border-radius:6px;padding:6px 8px;font-size:12px;box-shadow:0 2px 8px rgba(0,0,0,.15);display:none;white-space:nowrap;z-index:2}
details{margin-top:6px;font-size:12px;color:var(--text-secondary)}table{border-collapse:collapse;margin-top:6px}td,th{padding:2px 8px;text-align:right;border-bottom:1px solid var(--grid)}th:first-child,td:first-child{text-align:left}
.toggle{position:absolute;top:20px;right:24px}
</style></head>
<body><div class="viz-root">
<button class="toggle" onclick="document.documentElement.dataset.theme=document.documentElement.dataset.theme==='dark'?'light':'dark'">Light / dark</button>
<h1>Automated playtest: charts</h1>
<p class="sub" id="sub"></p>
<div class="grid" id="grid"></div>
</div>
<script>
const S = ${data};
const P = Object.keys(S.personas);
const COLOR = (i) => 'var(--s' + (i + 1) + ')';
const NAME = (p) => S.personas[p].name;
document.getElementById('sub').textContent = P.map(NAME).join(' / ') + ' · ' + S.opts.runs + ' runs each · ' + S.opts.days + ' simulated days · medians (band = p10-p90 of the first persona)';
const fmt = (v) => { const a = Math.abs(v); if (a >= 1e9) return (v/1e9).toFixed(1)+'B'; if (a >= 1e6) return (v/1e6).toFixed(1)+'M'; if (a >= 1e3) return (v/1e3).toFixed(1)+'K'; return (Math.round(v*10)/10).toString(); };
const hrs = (s) => s >= 86400 ? (s/86400).toFixed(1)+' d' : s >= 3600 ? (s/3600).toFixed(1)+' h' : Math.round(s/60)+' min';
const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs, parent) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; };

function card(title, note) {
  const c = document.createElement('div'); c.className = 'card';
  c.innerHTML = '<h2></h2><p></p>'; c.querySelector('h2').textContent = title; c.querySelector('p').textContent = note;
  document.getElementById('grid').appendChild(c);
  const tip = document.createElement('div'); tip.className = 'tip'; c.appendChild(tip);
  return { c, tip };
}
function legend(c, items) {
  const l = document.createElement('div'); l.className = 'legend';
  for (const [name, color] of items) { const s = document.createElement('span'); s.innerHTML = '<i></i>'; s.querySelector('i').style.background = color; s.append(name); l.appendChild(s); }
  c.appendChild(l);
}
function table(c, head, rows) {
  const d = document.createElement('details'); d.innerHTML = '<summary>Table view</summary>';
  const t = document.createElement('table'); const tr = t.insertRow(); for (const h of head) { const th = document.createElement('th'); th.textContent = h; tr.appendChild(th); }
  for (const r of rows) { const row = t.insertRow(); for (const v of r) row.insertCell().textContent = v; }
  d.appendChild(t); c.appendChild(d);
}

/** Line chart: series [{name,color,pts:[[x,y]],band?:[[x,lo,hi]]}], x in hours (or minutes). */
function lineChart(title, note, series, o) {
  const { c, tip } = card(title, note);
  legend(c, series.map((s) => [s.name, s.color]));
  const W = 560, H = 260, m = { l: 52, r: 14, t: 8, b: 28 };
  const svg = el('svg', { viewBox: '0 0 ' + W + ' ' + H }, c);
  const xs = series.flatMap((s) => s.pts.map((p) => p[0]));
  const ys = series.flatMap((s) => s.pts.map((p) => p[1])).concat(series.flatMap((s) => (s.band || []).map((b) => b[2])));
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  const log = o.log;
  const pos = ys.filter((v) => v > 0);
  const y0 = log ? Math.max(1, Math.min(...pos)) : 0, y1 = Math.max(...ys, 1);
  const X = (v) => m.l + (v - x0) / Math.max(1e-9, x1 - x0) * (W - m.l - m.r);
  const Y = (v) => log ? H - m.b - (Math.log10(Math.max(v, y0)) - Math.log10(y0)) / Math.max(1e-9, Math.log10(y1) - Math.log10(y0)) * (H - m.t - m.b)
                       : H - m.b - (v - y0) / Math.max(1e-9, y1 - y0) * (H - m.t - m.b);
  const ticks = [];
  if (log) { for (let e = Math.floor(Math.log10(y0)); e <= Math.ceil(Math.log10(y1)); e++) if (10**e >= y0 && 10**e <= y1 * 1.01) ticks.push(10**e); }
  else for (let i = 0; i <= 4; i++) ticks.push(y0 + (y1 - y0) * i / 4);
  for (const t of ticks) { el('line', { x1: m.l, x2: W - m.r, y1: Y(t), y2: Y(t), stroke: 'var(--grid)' }, svg); el('text', { x: m.l - 6, y: Y(t) + 4, 'text-anchor': 'end' }, svg).textContent = fmt(t); }
  const xt = o.xTicks || 7;
  for (let i = 0; i <= xt; i++) { const v = x0 + (x1 - x0) * i / xt; el('text', { x: X(v), y: H - 8, 'text-anchor': 'middle' }, svg).textContent = o.xFmt ? o.xFmt(v) : Math.round(v); }
  el('line', { x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b, stroke: 'var(--axis)' }, svg);
  for (const s of series) if (s.band) {
    const up = s.band.map((b) => X(b[0]) + ',' + Y(b[2])), dn = s.band.slice().reverse().map((b) => X(b[0]) + ',' + Y(b[1]));
    el('polygon', { points: up.concat(dn).join(' '), fill: 'var(--band)' }, svg);
  }
  for (const s of series) el('polyline', { points: s.pts.map((p) => X(p[0]) + ',' + Y(p[1])).join(' '), fill: 'none', stroke: s.color, 'stroke-width': 2, 'stroke-linejoin': 'round', ...(s.dash ? { 'stroke-dasharray': '5 4' } : {}) }, svg);
  const cross = el('line', { y1: m.t, y2: H - m.b, stroke: 'var(--axis)', 'stroke-dasharray': '3 3', visibility: 'hidden' }, svg);
  const dots = series.map((s) => el('circle', { r: 4, fill: s.color, stroke: 'var(--surface-1)', 'stroke-width': 2, visibility: 'hidden' }, svg));
  const hit = el('rect', { x: m.l, y: m.t, width: W - m.l - m.r, height: H - m.t - m.b, fill: 'transparent' }, svg);
  hit.addEventListener('mousemove', (ev) => {
    const r = svg.getBoundingClientRect(); const px = (ev.clientX - r.left) / r.width * W;
    const xv = x0 + (px - m.l) / (W - m.l - m.r) * (x1 - x0);
    let html = '<b>' + (o.xFmt ? o.xFmt(xv) : Math.round(xv)) + '</b>';
    series.forEach((s, i) => { let best = s.pts[0]; for (const p of s.pts) if (Math.abs(p[0] - xv) < Math.abs(best[0] - xv)) best = p;
      dots[i].setAttribute('cx', X(best[0])); dots[i].setAttribute('cy', Y(best[1])); dots[i].setAttribute('visibility', 'visible');
      html += '<br><span style="color:' + s.color + '">●</span> ' + s.name + ': ' + fmt(best[1]); });
    cross.setAttribute('x1', px); cross.setAttribute('x2', px); cross.setAttribute('visibility', 'visible');
    tip.innerHTML = html; tip.style.display = 'block'; tip.style.left = Math.min(ev.clientX - c.getBoundingClientRect().left + 12, c.clientWidth - 190) + 'px'; tip.style.top = (ev.clientY - c.getBoundingClientRect().top + 12) + 'px';
  });
  hit.addEventListener('mouseleave', () => { tip.style.display = 'none'; cross.setAttribute('visibility', 'hidden'); dots.forEach((d) => d.setAttribute('visibility', 'hidden')); });
  const every = Math.max(1, Math.floor(series[0].pts.length / 14));
  table(c, ['x'].concat(series.map((s) => s.name)), series[0].pts.filter((_, i) => i % every === 0).map((p, k) => [o.xFmt ? o.xFmt(p[0]) : p[0]].concat(series.map((s) => s.pts[k * every] ? fmt(s.pts[k * every][1]) : ''))));
}

const hourFmt = (h) => 'day ' + (Math.floor(h / 24) + 1) + ' ' + String(Math.round(h % 24)).padStart(2, '0') + ':00';
const dayFmt = (h) => 'd' + (h / 24 + 1).toFixed(1);
const ser = (key, band) => P.map((p, i) => ({ name: NAME(p), color: COLOR(i), pts: S.personas[p].economy[key].map((r) => [r[0], r[1]]), band: band && i === 0 ? S.personas[p].economy[key].map((r) => [r[0], r[2], r[3]]) : null }));

// 1. Time to milestone vs target (ratio, log axis).
(function () {
  const { c, tip } = card('Time to milestone vs target', 'Median time ÷ design target (log axis). Shaded = within ±30%. Hollow = fewer than half the runs reached it (true time is later than shown).');
  const rows = [];
  for (const t of S.targets) rows.push(t);
  legend(c, P.map((p, i) => [NAME(p), COLOR(i)]));
  const W = 560, rowH = 26, m = { l: 210, r: 20, t: 10, b: 30 }, H = m.t + m.b + rows.length * rowH;
  const svg = el('svg', { viewBox: '0 0 ' + W + ' ' + H }, c);
  const lo = Math.log10(0.05), hi = Math.log10(40);
  const X = (v) => m.l + (Math.log10(Math.min(40, Math.max(0.05, v))) - lo) / (hi - lo) * (W - m.l - m.r);
  el('rect', { x: X(0.7), y: m.t, width: X(1.3) - X(0.7), height: rows.length * rowH, fill: 'var(--band)' }, svg);
  for (const v of [0.1, 0.3, 1, 3, 10, 30]) { el('line', { x1: X(v), x2: X(v), y1: m.t, y2: H - m.b, stroke: v === 1 ? 'var(--axis)' : 'var(--grid)' }, svg); el('text', { x: X(v), y: H - 10, 'text-anchor': 'middle' }, svg).textContent = v + '×'; }
  const tbl = [];
  rows.forEach((t, k) => {
    const y = m.t + k * rowH + rowH / 2;
    el('text', { x: m.l - 8, y: y + 4, 'text-anchor': 'end' }, svg).textContent = t.label.replace(/ \\(play time.*\\)/, ' (play)') + ' · ' + hrs(t.seconds);
    const cells = [t.label, hrs(t.seconds)];
    P.forEach((p, i) => {
      const r = S.personas[p].targets.find((x) => x.id === t.id);
      if (!r) { cells.push('–'); return; }
      const ratio = 1 + r.deviation;
      const dot = el('circle', { cx: X(ratio), cy: y + (i - (P.length - 1) / 2) * 4, r: 5, fill: r.lowerBound ? 'var(--surface-1)' : COLOR(i), stroke: COLOR(i), 'stroke-width': 2 }, svg);
      const txt = NAME(p) + ': ' + (r.lowerBound ? '> ' + hrs(r.median ?? S.opts.days * 86400) + ' (reached ' + Math.round(r.reached * 100) + '%)' : hrs(r.median)) + ' · ' + ratio.toFixed(2) + '× target';
      cells.push((r.lowerBound ? '>' : '') + ratio.toFixed(2) + '×');
      const hitc = el('circle', { cx: X(ratio), cy: y, r: 11, fill: 'transparent' }, svg);
      hitc.addEventListener('mousemove', (ev) => { tip.innerHTML = '<b>' + t.label + '</b><br>' + txt; tip.style.display = 'block'; tip.style.left = (ev.clientX - c.getBoundingClientRect().left + 12) + 'px'; tip.style.top = (ev.clientY - c.getBoundingClientRect().top + 12) + 'px'; });
      hitc.addEventListener('mouseleave', () => (tip.style.display = 'none'));
      void dot;
    });
    tbl.push(cells);
  });
  table(c, ['Milestone', 'Target'].concat(P.map(NAME)), tbl);
})();

lineChart('Coins earned (cumulative)', 'Median lifetime coins earned from sales (log axis). Band: p10-p90 of ' + NAME(P[0]) + '.', ser('earnedPerHour', true), { log: true, xFmt: dayFmt, xTicks: S.opts.days });
lineChart('Income per minute (chain estimate)', 'Median coins/minute the production chain makes at that hour (core/offline chainIncomePerSecond; log axis).', ser('chainPerMin', true), { log: true, xFmt: dayFmt, xTicks: S.opts.days });
lineChart('Workers owned', 'Median workers over time.', ser('workers'), { xFmt: dayFmt, xTicks: S.opts.days });

// Pacing: meaningful events per 5 min of active play.
lineChart('Pacing: meaningful unlocks per 5 minutes of play', 'Buys of workers / beds / plots / stations / recipes, Giant fellings, Village levels (mean per run) against cumulative play time.',
  P.map((p, i) => ({ name: NAME(p), color: COLOR(i), pts: S.personas[p].pacing.curve.map((r) => [r[0], r[1]]) })), { xFmt: (m) => (m >= 60 ? (m / 60).toFixed(1) + ' h' : Math.round(m) + ' min') + ' played' });

// Diamonds earned vs spent.
lineChart('Diamonds earned vs spent', 'Median lifetime diamonds earned (solid) and spent (dashed).',
  P.flatMap((p, i) => [
    { name: NAME(p) + ' earned', color: COLOR(i), pts: S.personas[p].diamonds.curve.map((r) => [r[0], r[1]]) },
    ...(S.personas[p].diamonds.curve.some((r) => r[2] > 0) ? [{ name: NAME(p) + ' spent', color: COLOR(i), dash: true, pts: S.personas[p].diamonds.curve.map((r) => [r[0], r[2]]) }] : []),
  ]), { xFmt: dayFmt, xTicks: S.opts.days });

// Bottleneck over days (stacked bars) per persona. One category order (and color) for every persona.
const GTOT = {};
for (const p of P) for (const bag of Object.values(S.personas[p].bottleneckByDay)) for (const [k, v] of Object.entries(bag)) GTOT[k] = (GTOT[k] || 0) + v;
const GKEYS = Object.keys(GTOT).sort((a, b) => GTOT[b] - GTOT[a]);
const GTOP = GKEYS.slice(0, 7);
for (const [pi, p] of P.entries()) {
  const days = Object.keys(S.personas[p].bottleneckByDay).sort((a, b) => +a.slice(1) - +b.slice(1));
  if (!days.length) continue;
  const keys = GKEYS;
  const cats = GTOP.concat(GKEYS.length > 7 ? ['other'] : []);
  const { c, tip } = card('Bottlenecks: ' + NAME(p), 'Share of sampled play minutes each bottleneck (core/advice.ts) was active, per day. A minute can have several.');
  legend(c, cats.map((k, i) => [k, COLOR(i)]));
  const W = 560, H = 240, m = { l: 40, r: 10, t: 8, b: 26 };
  const svg = el('svg', { viewBox: '0 0 ' + W + ' ' + H }, c);
  const bw = (W - m.l - m.r) / days.length;
  const maxStack = Math.max(...days.map((d) => Object.values(S.personas[p].bottleneckByDay[d]).reduce((a, b) => a + b, 0)), 1);
  const Y = (v) => (H - m.b) - v / maxStack * (H - m.t - m.b);
  for (let i = 0; i <= 4; i++) { const v = maxStack * i / 4; el('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), stroke: 'var(--grid)' }, svg); el('text', { x: m.l - 6, y: Y(v) + 4, 'text-anchor': 'end' }, svg).textContent = Math.round(v * 100) + '%'; }
  const rows = [];
  days.forEach((d, k) => {
    const bag = S.personas[p].bottleneckByDay[d];
    let acc = 0; const x = m.l + k * bw + bw * 0.18; const w = bw * 0.64;
    const vals = cats.map((cat) => cat === 'other' ? keys.slice(7).reduce((a, kk) => a + (bag[kk] || 0), 0) : (bag[cat] || 0));
    rows.push([d.replace('d', 'Day ')].concat(vals.map((v) => Math.round(v * 100) + '%')));
    vals.forEach((v, i) => {
      if (v <= 0) return;
      const y1 = Y(acc), y2 = Y(acc + v); acc += v;
      const r = el('rect', { x, y: y2 + 1, width: w, height: Math.max(0, y1 - y2 - 2), fill: COLOR(i), rx: 2 }, svg);
      r.addEventListener('mousemove', (ev) => { tip.innerHTML = '<b>' + d.replace('d', 'Day ') + '</b><br>' + cats[i] + ': ' + Math.round(v * 100) + '% of minutes'; tip.style.display = 'block'; tip.style.left = (ev.clientX - c.getBoundingClientRect().left + 12) + 'px'; tip.style.top = (ev.clientY - c.getBoundingClientRect().top + 12) + 'px'; });
      r.addEventListener('mouseleave', () => (tip.style.display = 'none'));
    });
    el('text', { x: x + w / 2, y: H - 8, 'text-anchor': 'middle' }, svg).textContent = d.replace('d', 'Day ');
  });
  table(c, ['Day'].concat(cats), rows);
  void pi;
}
</script></body></html>`;
}
