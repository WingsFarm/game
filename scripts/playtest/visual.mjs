/**
 * npm run playtest:visual [-- --out reports/playtest-YYYY-MM-DD --minutes 30 --scale 20 --url http://localhost:5173]
 *
 * Visual smoke playthrough in a real browser (playwright-core + the installed Chrome/Edge, no download):
 * 375x812 mobile viewport, fresh save (?reset), the dev build's time scale (window.__game.fast).
 * A scripted player taps through the welcome intro and the tutorial (it follows the overlay's own
 * target: TutorialScene.current), then plays ~30 game-minutes: taps trees, sends the cart, buys
 * affordable upgrades, visits every screen and swipes between worlds.
 *
 * Tap targets come from the game's own anchor registry (src/render/anchors.ts), imported in the page
 * through the Vite dev server (same module instance as the game's): no game code changes.
 *
 * Captures: screenshots (screens/), console errors/warnings, failed requests, long frames / FPS,
 * anchors outside the viewport or overlapping, sheets left open across screen changes, taps that
 * did nothing. Writes data/visual.json.
 */
import { chromium } from 'playwright-core';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawn } from 'node:child_process';

const arg = (n, d) => {
  const i = process.argv.indexOf(`--${n}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : d;
};
const d = new Date();
const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const OUT = arg('out', join('reports', `playtest-${today}`));
// Its own dev server by default (another one may restart under us); --url to use a running one.
let URL = arg('url', '');
const GAME_MINUTES = Number(arg('minutes', '30'));
const SCALE = Number(arg('scale', '20'));
const SHOTS = join(OUT, 'screens');
mkdirSync(SHOTS, { recursive: true });
mkdirSync(join(OUT, 'data'), { recursive: true });

const BROWSERS = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
];

const R = {
  url: '', viewport: { width: 375, height: 812 }, scale: SCALE, startedAt: new Date().toISOString(),
  console: [], pageErrors: [], failedRequests: [], tutorial: [], screens: [], issues: [], frames: null, shots: [], timeline: [],
};
const issue = (kind, what, extra = {}) => {
  R.issues.push({ kind, what, ...extra });
  console.log(`  ! ${kind}: ${what}`);
};

async function serverUp(url) {
  try {
    const r = await fetch(url);
    return r.ok;
  } catch {
    return false;
  }
}

async function main() {
  let server = null;
  if (!URL || !(await serverUp(URL))) {
    URL = 'http://localhost:5179';
    console.log(`starting a dev server on ${URL}`);
    server = spawn(process.execPath, [join('node_modules', 'vite', 'bin', 'vite.js'), '--port', '5179', '--strictPort'], { stdio: 'ignore' });
    serverRef = server;
    for (let i = 0; i < 60 && !(await serverUp(URL)); i++) await new Promise((r) => setTimeout(r, 500));
  }
  R.url = URL;
  const exe = BROWSERS.find((p) => existsSync(p));
  if (!exe) throw new Error('No Chrome / Edge found');
  const browser = await chromium.launch({ executablePath: exe, headless: true });
  const ctx = await browser.newContext({ viewport: R.viewport, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') R.console.push({ type: m.type(), text: m.text().slice(0, 400), at: Date.now() });
  });
  page.on('pageerror', (e) => R.pageErrors.push(String(e.stack ?? e).slice(0, 600)));
  page.on('requestfailed', (r) => R.failedRequests.push({ url: r.url(), error: r.failure()?.errorText }));
  page.on('response', (r) => {
    if (r.status() >= 400) R.failedRequests.push({ url: r.url(), status: r.status() });
  });

  await page.goto(`${URL}/?reset`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__game && window.__phaser && window.__phaser.scene.getScene('Tutorial'), null, { timeout: 30000 });
  await page.waitForTimeout(1500);

  // In-page helpers: anchor rects in CSS px, screen / sheet, frame monitor.
  await page.evaluate(async () => {
    const anchors = await import('/src/render/anchors.ts');
    const screens = await import('/src/config/screens.ts');
    const W = window;
    W.__pt = {
      anchors,
      screens,
      toCss(r) {
        const c = document.querySelector('canvas').getBoundingClientRect();
        const k = c.width / screens.SCREEN.width;
        return { x: c.left + r.x * k, y: c.top + r.y * k, w: r.w * k, h: r.h * k };
      },
      rect(id) {
        const r = anchors.anchorRect(id);
        return r ? W.__pt.toCss(r) : null;
      },
      layoutRect(id) {
        return anchors.anchorRect(id);
      },
      view() {
        const f = W.__phaser.registry.get('tutorialView');
        return f ? f() : null;
      },
      canvas() {
        const c = document.querySelector('canvas').getBoundingClientRect();
        return { x: c.left, y: c.top, w: c.width, h: c.height, layoutH: screens.SCREEN.height, navY: screens.SCREEN.nav.y, topBarH: screens.SCREEN.topBarH };
      },
      frames: { n: 0, long: 0, worst: 0, last: performance.now(), fps: [] },
    };
    const f = W.__pt.frames;
    const loop = (t) => {
      const dt = t - f.last;
      f.last = t;
      f.n++;
      if (dt > 50) f.long++;
      if (dt > f.worst) f.worst = dt;
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    setInterval(() => f.fps.push(Math.round(W.__phaser.loop.actualFps)), 1000);
  });

  const shot = async (name) => {
    const file = `${String(R.shots.length + 1).padStart(2, '0')}-${name}.png`;
    await page.screenshot({ path: join(SHOTS, file) });
    R.shots.push(file);
    return `screens/${file}`;
  };
  const tapCss = async (r) => {
    await page.mouse.click(r.x + r.w / 2, r.y + r.h / 2);
  };
  const tapAnchor = async (id) => {
    const r = await page.evaluate((i) => window.__pt.rect(i), id);
    if (!r) return false;
    await tapCss(r);
    return true;
  };
  const view = () => page.evaluate(() => window.__pt.view());

  // --- Welcome intro ---------------------------------------------------------------------------
  R.shots.length === 0 && (await shot('welcome-intro'));
  for (let i = 0; i < 20; i++) {
    const go = await page.evaluate(() => {
      const t = window.__phaser.scene.getScene('Tutorial');
      const btn = t.intro?.go?.bg;
      if (!t.intro) return 'gone';
      if (btn && btn.visible && btn.input?.enabled) {
        const b = btn.getBounds();
        return window.__pt.toCss({ x: b.x, y: b.y, w: b.width, h: b.height });
      }
      return null;
    });
    if (go === 'gone') break;
    if (go) {
      await tapCss(go);
      await page.waitForTimeout(600);
    } else {
      const c = await page.evaluate(() => window.__pt.canvas());
      await page.mouse.click(c.x + c.w / 2, c.y + c.h * 0.3);
      await page.waitForTimeout(400);
    }
  }

  // --- Tutorial: follow the overlay ------------------------------------------------------------
  await page.evaluate((s) => window.__game.fast(s), 3);
  const t0 = Date.now();
  let lastStep = '';
  let sameSince = Date.now();
  let lastTarget = '';
  while (Date.now() - t0 < 240000) {
    const cur = await page.evaluate(() => {
      const t = window.__phaser.scene.getScene('Tutorial');
      const st = window.__game.state.meta.tutorial;
      const ok = t.okRect();
      return { done: st.done, step: t.current?.step ?? null, target: t.current?.target ?? null, text: t.current?.text ?? '', passive: !!t.current?.passive, rect: t.current?.rect ? window.__pt.toCss(t.current.rect) : null, ok: ok ? window.__pt.toCss(ok) : null };
    });
    if (cur.done) break;
    const key = `${cur.step}`;
    if (key !== lastStep) {
      const file = await shot(`tutorial-${(cur.step ?? 'none').replace(/[^a-z0-9]+/gi, '-')}`);
      R.tutorial.push({ step: cur.step, text: cur.text, target: cur.target, atMs: Date.now() - t0, shot: file });
      // Spotlight inside the viewport?
      if (cur.rect && (cur.rect.x < -1 || cur.rect.y < -1 || cur.rect.x + cur.rect.w > R.viewport.width + 1 || cur.rect.y + cur.rect.h > R.viewport.height + 1))
        issue('tutorial-target-offscreen', `step ${cur.step}: target ${cur.target} at ${JSON.stringify(cur.rect)}`, { shot: file });
      lastStep = key;
      sameSince = Date.now();
    }
    if (Date.now() - sameSince > 45000) {
      issue('tutorial-stuck', `step ${cur.step} did not advance in 45 s (target ${cur.target}, "${cur.text}")`, { shot: await shot(`tutorial-stuck-${cur.step}`) });
      sameSince = Date.now();
    }
    if (cur.ok) await tapCss(cur.ok);
    else if (cur.rect && !cur.passive) {
      await tapCss(cur.rect);
      if (cur.target !== lastTarget) lastTarget = cur.target;
    }
    await page.waitForTimeout(cur.passive ? 500 : 350);
  }
  const tut = await page.evaluate(() => window.__game.state.meta.tutorial);
  R.tutorialResult = { done: tut.done, skipped: !!tut.skipped, realSeconds: Math.round((Date.now() - t0) / 1000), steps: R.tutorial.length };
  if (!tut.done) issue('tutorial-incomplete', `tutorial still on step ${tut.step} after 4 min`);
  await page.waitForTimeout(800);
  await shot('after-tutorial');

  // --- Checks used on every screen ------------------------------------------------------------
  const HUD = ['nav:map', 'nav:city', 'nav:region', 'nav:workers', 'nav:shop', 'top:coins', 'tasks:bubble'];
  async function checkLayout(screen, file) {
    const res = await page.evaluate((hud) => {
      const reg = window.__pt.anchors;
      const c = window.__pt.canvas();
      // Every anchor that resolves right now: walk ids we know plus plot/station/slot/map/sell/auto/buy guesses.
      const ids = [...hud, 'warehouse:sell', 'forest:send', 'forest:cart', 'forest:cartUp', 'forest:bed', 'city:deliver', 'sheet'];
      for (let i = 0; i < 40; i++) ids.push(`plot:${i}`);
      for (const b of ['sawmill', 'workshop', 'warehouse', 'forest', 'house']) ids.push(`slot:${b}`, `map:${b}`);
      for (let i = 0; i < 8; i++) for (const b of ['sawmill', 'workshop']) ids.push(`station:${b}:${i}`);
      const rects = {};
      for (const id of ids) {
        const r = reg.anchorRect(id);
        if (r) rects[id] = r;
      }
      return { c, rects, vw: innerWidth, vh: innerHeight };
    }, HUD);
    const { c, rects } = res;
    // Canvas fits the viewport.
    if (c.x < -1 || c.y < -1 || c.x + c.w > res.vw + 1 || c.y + c.h > res.vh + 1) issue('canvas-outside-viewport', `${screen}: canvas ${JSON.stringify(c)} in ${res.vw}x${res.vh}`, { shot: file });
    const W = 360;
    for (const [id, r] of Object.entries(rects)) {
      if (id === 'sheet') continue;
      // anchorRect clips to the camera viewport: a sliver means "cut off".
      if (r.x < -0.5 || r.y < -0.5 || r.x + r.w > W + 0.5 || r.y + r.h > c.layoutH + 0.5) issue('outside-screen', `${screen}: ${id} ${JSON.stringify(r)}`, { shot: file });
      // Content (not HUD) under the top bar or the nav.
      if (!HUD.includes(id) && !id.startsWith('nav:')) {
        const cy = r.y + r.h / 2;
        if (cy < c.topBarH || cy > c.navY) issue('under-hud', `${screen}: ${id} centre at y=${cy.toFixed(0)} (top bar ends ${c.topBarH}, nav starts ${c.navY})`, { shot: file });
      }
    }
    // Overlaps between tappable things (>25% of the smaller one), the sheet excluded.
    const list = Object.entries(rects).filter(([id]) => id !== 'sheet');
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const [a, ra] = list[i];
        const [b, rb] = list[j];
        if ((a.startsWith('map:') && b.startsWith('map:')) || a.split(':')[0] === b.split(':')[0] && a.startsWith('plot')) continue;
        const ox = Math.max(0, Math.min(ra.x + ra.w, rb.x + rb.w) - Math.max(ra.x, rb.x));
        const oy = Math.max(0, Math.min(ra.y + ra.h, rb.y + rb.h) - Math.max(ra.y, rb.y));
        const small = Math.min(ra.w * ra.h, rb.w * rb.h);
        if (small > 0 && (ox * oy) / small > 0.25) issue('overlap', `${screen}: ${a} overlaps ${b} (${Math.round(((ox * oy) / small) * 100)}% of the smaller)`, { shot: file });
      }
    return Object.keys(rects);
  }

  async function visit(name, how) {
    const base = name.replace(/\(.*\)/, '');
    const before = await view();
    const t = Date.now();
    const ok = await how();
    let after = await view();
    for (let i = 0; i < 20 && after?.screen === before?.screen && base !== before?.screen; i++) {
      await page.waitForTimeout(100);
      after = await view();
    }
    await page.waitForTimeout(700); // slide animation
    after = await view();
    const file = await shot(`screen-${name}`);
    const entry = { name, ok, from: before?.screen, screen: after?.screen, sheet: after?.sheet, ms: Date.now() - t, shot: file };
    R.screens.push(entry);
    if (!ok) issue('tap-target-missing', `${name}: no tap target to get there from ${before?.screen}`, { shot: file });
    else if (after?.screen === before?.screen && after?.sheet === before?.sheet && base !== before?.screen) issue('tap-no-response', `${name}: tap did nothing (still on ${after?.screen})`, { shot: file });
    entry.anchors = await checkLayout(name, file);
    return entry;
  }
  const swipe = async (dir) => {
    const c = await page.evaluate(() => window.__pt.canvas());
    const y = c.y + c.h * 0.45;
    const x0 = c.x + c.w * (dir > 0 ? 0.8 : 0.2);
    const x1 = c.x + c.w * (dir > 0 ? 0.15 : 0.85);
    await page.mouse.move(x0, y);
    await page.mouse.down();
    for (let i = 1; i <= 8; i++) {
      await page.mouse.move(x0 + ((x1 - x0) * i) / 8, y);
      await page.waitForTimeout(16);
    }
    await page.mouse.up();
    return true;
  };
  const openUpgrades = async () => {
    const r = await page.evaluate(() => {
      const hud = window.__phaser.scene.getScene('Hud');
      const b = hud.upgradesButton?.bg;
      if (!b || !b.visible) return null;
      const g = b.getBounds();
      return window.__pt.toCss({ x: g.x, y: g.y, w: g.width, h: g.height });
    });
    if (!r) return false;
    await tapCss(r);
    await page.waitForTimeout(500);
    return true;
  };

  // --- Tour of every screen --------------------------------------------------------------------
  await page.evaluate(() => window.__game.fast(1));
  await visit('map', () => tapAnchor('nav:map'));
  for (const b of ['sawmill', 'workshop', 'warehouse', 'house']) {
    await visit(b, () => tapAnchor(`map:${b}`));
    if (b !== 'house') {
      // Upgrades sheet, then a screen change: the sheet must close.
      if (await openUpgrades()) {
        const v = await view();
        const file = await shot(`sheet-upgrades-${b}`);
        if (v?.sheet !== 'upgrades') issue('tap-no-response', `${b}: Upgrades button opened ${v?.sheet}`, { shot: file });
        await checkLayout(`${b}+upgrades`, file);
        await tapAnchor('nav:map');
        await page.waitForTimeout(800);
        const v2 = await view();
        if (v2?.sheet) issue('panel-stays-open', `${b}: '${v2.sheet}' sheet still open after going to ${v2.screen}`, { shot: await shot(`panel-open-${b}`) });
      } else await tapAnchor('nav:map');
      await page.waitForTimeout(700);
    }
  }
  await tapAnchor('nav:map');
  await page.waitForTimeout(700);
  await visit('forest', () => swipe(1));
  await visit('giant', () => swipe(1));
  await visit('forest(back)', () => swipe(-1));
  await visit('map(back)', () => swipe(-1));
  await visit('city', () => swipe(-1));
  await visit('map(nav)', () => tapAnchor('nav:map'));
  await visit('workers', () => tapAnchor('nav:workers'));
  await visit('shop', () => tapAnchor('nav:shop'));
  await visit('tasks(from shop)', () => tapAnchor('tasks:bubble'));
  await visit('map(for tasks)', () => tapAnchor('nav:map'));
  await visit('tasks', () => tapAnchor('tasks:bubble'));
  // Locked until Village level 2 or the Giant Oak (BALANCE.city.mapUnlockLevel): a toast, no screen change (expected).
  const region = await visit('region(locked)', () => tapAnchor('nav:region'));
  if (region.screen !== 'region') R.issues = R.issues.filter((i) => !(i.kind === 'tap-no-response' && i.what.startsWith('region(locked)')));
  await visit('map(final)', () => tapAnchor('nav:map'));

  // --- ~30 game-minutes of simple play at the time scale ---------------------------------------
  await page.evaluate((s) => window.__game.fast(s), SCALE);
  const realMs = (GAME_MINUTES * 60 * 1000) / SCALE;
  const tPlay = Date.now();
  let lastShot = 0;
  let cycle = 0;
  const route = ['forest', 'map', 'sawmill', 'map', 'workshop', 'map', 'warehouse', 'map', 'city', 'map', 'giant', 'forest'];
  while (Date.now() - tPlay < realMs) {
    const where = route[cycle++ % route.length];
    const cur = (await view())?.screen;
    if (where !== cur) {
      if (['forest', 'giant'].includes(where)) {
        if (cur !== 'map' && cur !== 'forest') await tapAnchor('nav:map');
        await page.waitForTimeout(500);
        await swipe(1);
        if (where === 'giant') {
          await page.waitForTimeout(600);
          await swipe(1);
        }
      } else if (where === 'map' || where === 'city') await tapAnchor(`nav:${where}`);
      else await tapAnchor(`map:${where}`);
      await page.waitForTimeout(700);
    }
    // Do what a player does there.
    for (let k = 0; k < 6; k++) {
      const acted = await page.evaluate(() => {
        const reg = window.__pt.anchors;
        const s = window.__game.state;
        const out = [];
        for (const p of s.plots) {
          const r = reg.anchorRect(`plot:${p.id}`);
          if (r && (p.stage === 2 || p.logs > 0)) out.push(window.__pt.toCss(r));
        }
        const send = reg.anchorRect('forest:send');
        if (send) out.push(window.__pt.toCss(send));
        const deliver = reg.anchorRect('city:deliver');
        if (deliver) out.push(window.__pt.toCss(deliver));
        return out.slice(0, 4);
      });
      for (const r of acted) await tapCss(r);
      if ((await view())?.screen === 'giant') {
        const c = await page.evaluate(() => window.__pt.canvas());
        await page.mouse.click(c.x + c.w / 2, c.y + c.h * 0.45);
      }
      await page.waitForTimeout(250);
    }
    // Buy the cheapest affordable upgrade (through the core, like the Upgrades sheet's Buy).
    const bought = await page.evaluate(async () => {
      const up = await import('/src/core/systems/upgradeSystem.ts');
      const cfg = await import('/src/config/upgrades.ts');
      const s = window.__game.state;
      const opts = cfg.UPGRADES.filter((u) => up.isVisible(s, u) && up.canBuy(s, u)).sort((a, b) => up.getCost(s, a) - up.getCost(s, b));
      if (opts[0] && up.buyUpgrade(s, opts[0].id)) return opts[0].id;
      return null;
    });
    if (bought) R.timeline.push({ atMs: Date.now() - tPlay, bought });
    // Close any popup / sheet that came up (tips, level-ups): tap the OK if there is one.
    await page.evaluate(() => null);
    const ok = await page.evaluate(() => {
      const t = window.__phaser.scene.getScene('Tutorial');
      const r = t.okRect();
      // The anchor resolves while its bubble is hidden (anchors.ts checks the button, not its parent).
      return r && t.bubble?.visible ? window.__pt.toCss(r) : null;
    });
    if (ok) {
      const file = await shot(`tip-${R.shots.length}`);
      R.timeline.push({ atMs: Date.now() - tPlay, tip: file });
      await tapCss(ok);
    }
    if (Date.now() - lastShot > realMs / 6) {
      lastShot = Date.now();
      const v = await view();
      const file = await shot(`play-${Math.round(((Date.now() - tPlay) * SCALE) / 60000)}min-${v?.screen}`);
      await checkLayout(`play:${v?.screen}`, file);
    }
  }
  const end = await page.evaluate(() => {
    const s = window.__game.state;
    return { autoSell: { ...s.autoSell }, reserve: { ...s.reserve }, stock: { ...s.stock }, coins: Math.round(s.coins), earned: Math.round(s.stats.earned), workers: s.workers.length, plots: s.plots.length, stations: s.stations.length, level: s.city.level, giant: s.giant.index, giantHp: Math.round(s.giant.hp), day: s.day };
  });
  R.endState = end;
  await shot('end');
  R.frames = await page.evaluate(() => {
    const f = window.__pt.frames;
    const fps = [...f.fps].sort((a, b) => a - b);
    return { frames: f.n, longFrames: f.long, worstMs: Math.round(f.worst), fpsMedian: fps[Math.floor(fps.length / 2)] ?? null, fpsP10: fps[Math.floor(fps.length * 0.1)] ?? null, fpsMin: fps[0] ?? null, samples: fps.length };
  });
  if (R.frames.fpsP10 !== null && R.frames.fpsP10 < 45) issue('fps', `p10 FPS ${R.frames.fpsP10} (median ${R.frames.fpsMedian}) during play at x${SCALE}`);
  if (R.pageErrors.length) issue('page-error', `${R.pageErrors.length} uncaught errors: ${R.pageErrors[0].slice(0, 160)}`);
  const errors = R.console.filter((c) => c.type === 'error');
  if (errors.length) issue('console-error', `${errors.length} console errors, first: ${errors[0].text.slice(0, 160)}`);
  if (R.failedRequests.length) issue('network', `${R.failedRequests.length} failed requests, first: ${JSON.stringify(R.failedRequests[0]).slice(0, 160)}`);

  // De-duplicate issues by kind+what.
  const seen = new Set();
  R.issues = R.issues.filter((i) => {
    const k = `${i.kind}|${i.what}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  writeFileSync(join(OUT, 'data', 'visual.json'), JSON.stringify(R, null, 1));
  console.log(`visual: ${R.shots.length} screenshots, ${R.issues.length} issues, ${R.console.length} console messages -> ${join(OUT, 'data', 'visual.json')}`);
  await browser.close();
  stopServer(server);
}

/** The dev server and anything it started. */
function stopServer(server) {
  if (!server) return;
  if (process.platform === 'win32') spawn('taskkill', ['/PID', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
  else server.kill();
}

let serverRef = null;
main().catch((e) => {
  stopServer(serverRef);
  console.error(e);
  writeFileSync(join(OUT, 'data', 'visual.json'), JSON.stringify({ ...R, fatal: String(e.stack ?? e) }, null, 1));
  process.exit(1);
});
