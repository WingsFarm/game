/**
 * npm run playtest [-- --runs 50 --days 7 --personas active,casual,idle,diamond --jobs 4 --out reports/playtest-YYYY-MM-DD]
 *
 * Runs every persona N times (bot.ts: a fresh save played with the real core and offline function),
 * in parallel child processes (this same bundle with PLAYTEST_WORKER=1), then writes:
 *   <out>/data/runs-<persona>.json   every RunResult
 *   <out>/data/summary.json          aggregates (analyze.ts), also used by charts.html / REPORT.md
 *   <out>/charts.html                self-contained charts
 *
 * --override file.json: balance overrides in the admin panel's import format (flat "a.b.0": n or nested
 * like balance.ts), applied to every run through src/admin/overrides.ts importOverrides. To try a
 * proposal: --override proposal.json --out <somewhere else>.
 */
import { fork } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { join } from 'node:path';
import { PERSONAS, PersonaId, playRun, RunResult } from './bot';
import { analyze } from './analyze';
import { chartsHtml } from './charts';
import { readFileSync } from 'node:fs';
import { importOverrides } from '../../src/admin/overrides';

/** Apply a balance override file (admin import format). Node has no localStorage: values apply to BALANCE only. */
function applyOverride(file: string | undefined) {
  if (!file) return null;
  const res = importOverrides(readFileSync(file, 'utf8'));
  if (res.unknown.length) throw new Error(`Unknown balance paths in ${file}: ${res.unknown.join(', ')}`);
  return file;
}

function arg(name: string, def: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

async function worker() {
  applyOverride(process.env.PLAYTEST_OVERRIDE);
  process.on('message', async (msg: { persona: PersonaId; run: number; days: number }) => {
    let result: RunResult | { error: string; persona: PersonaId; run: number };
    try {
      result = await playRun(msg.persona, msg.run, msg.days);
    } catch (e) {
      result = { error: String((e as Error).stack ?? e), persona: msg.persona, run: msg.run };
    }
    process.send!(result);
  });
  process.send!({ ready: true });
}

async function main() {
  const runs = Number(arg('runs', '50'));
  const days = Number(arg('days', '7'));
  const personas = arg('personas', 'active,casual,idle,diamond').split(',') as PersonaId[];
  // At most 4 worker processes (leave the machine usable while it runs).
  const jobs = Math.max(1, Math.min(4, Number(arg('jobs', '4')), cpus().length));
  const out = arg('out', join('reports', `playtest-${today()}`));
  const override = applyOverride(arg('override', '') || undefined);
  mkdirSync(join(out, 'data'), { recursive: true });

  // Longest runs first (active / diamond play the most), so the pool ends together.
  const queue: { persona: PersonaId; run: number; days: number }[] = [];
  for (const p of [...personas].sort((a, b) => PERSONAS[b].sessions.length * PERSONAS[b].sessions[0][1] - PERSONAS[a].sessions.length * PERSONAS[a].sessions[0][1]))
    for (let r = 0; r < runs; r++) queue.push({ persona: p, run: r, days });
  const total = queue.length;
  const results: Record<string, RunResult[]> = Object.fromEntries(personas.map((p) => [p, []]));
  const failures: unknown[] = [];
  const t0 = Date.now();
  console.log(`playtest: ${personas.join(', ')} x ${runs} runs x ${days} days on ${jobs} processes -> ${out}`);

  await new Promise<void>((resolve) => {
    let done = 0;
    let live = 0;
    for (let j = 0; j < Math.min(jobs, total); j++) {
      const child = fork(process.argv[1], [], { env: { ...process.env, PLAYTEST_WORKER: '1', ...(override ? { PLAYTEST_OVERRIDE: override } : {}) }, stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
      live++;
      const next = () => {
        const task = queue.shift();
        if (task) child.send(task);
        else child.kill();
      };
      child.on('message', (m: RunResult & { ready?: boolean; error?: string }) => {
        if (m.ready) return next();
        done++;
        if (m.error) failures.push(m);
        else results[m.persona].push(m);
        if (done % 10 === 0 || done === total) console.log(`  ${done}/${total} runs (${Math.round((Date.now() - t0) / 1000)} s)`);
        next();
      });
      child.on('exit', () => {
        if (--live === 0) resolve();
      });
    }
  });

  for (const p of personas) {
    results[p].sort((a, b) => a.run - b.run);
    writeFileSync(join(out, 'data', `runs-${p}.json`), JSON.stringify(results[p]));
  }
  const summary = analyze(results, { runs, days, override: override ? JSON.parse(readFileSync(override, 'utf8')) : null });
  (summary as { failures?: unknown[] }).failures = failures;
  writeFileSync(join(out, 'data', 'summary.json'), JSON.stringify(summary, null, 1));
  writeFileSync(join(out, 'charts.html'), chartsHtml(summary));
  console.log(`done in ${Math.round((Date.now() - t0) / 1000)} s; ${failures.length} failed runs. Summary: ${join(out, 'data', 'summary.json')}`);
}

if (process.env.PLAYTEST_WORKER) worker();
else main();
