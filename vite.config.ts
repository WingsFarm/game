import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

/** Which build this is: commit (+ "*" when the working tree had changes) and build date, shown in the HUD. */
function buildLabel(): string {
  const git = (cmd: string) => {
    try {
      return execSync(`git ${cmd}`, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    } catch {
      return '';
    }
  };
  const commit = git('rev-parse --short HEAD') || 'dev';
  const dirty = git('status --porcelain') ? '*' : '';
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${commit}${dirty} ${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Content hash per file under public/assets (path relative to public/, forward slashes). */
function assetVersions(): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else out[relative('public', p).split('\\').join('/')] = createHash('md5').update(readFileSync(p)).digest('hex').slice(0, 10);
    }
  };
  walk('public/assets');
  return out;
}
const ASSET_V = assetVersions();

/** Game palette (assets/palette.gpl): wood_dk (top bar) and ui_dark (page background, splash). */
const THEME = '#4b261d';
const BACKGROUND = '#2b1d22';

export default defineConfig({
  // Relative asset paths so the built game also loads from file:// (Electron) and Capacitor webviews.
  base: './',
  define: {
    __BUILD__: JSON.stringify(buildLabel()),
    __ASSET_V__: JSON.stringify(ASSET_V),
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 2000, // Phaser itself is ~1.5 MB
  },
  plugins: [
    // Installable PWA: manifest + a service worker that precaches the whole build (plays offline).
    // A new deploy is fetched at launch and the page reloads into it once (main.ts registerSW; the save
    // is written on pagehide and lives in localStorage, so nothing is lost).
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      // icons/*.png are already in globPatterns (listing them in includeAssets too made duplicate precache entries).
      manifest: {
        name: 'Idle Gatherer',
        short_name: 'Gatherer',
        description: 'Chop, saw and build furniture: a cozy pixel-art idle game.',
        start_url: './',
        scope: './',
        display: 'fullscreen',
        display_override: ['fullscreen', 'standalone'],
        orientation: 'portrait',
        theme_color: THEME,
        background_color: BACKGROUND,
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,json,fnt,webmanifest}'],
        // The old PixelLab worker sheet is only a fallback (loaded if the modular characters fail): not precached.
        globIgnores: ['**/worker_anim.*'],
        // public/assets files are loaded as "path?v=<content hash>" (config/assets.ts): precache those exact
        // URLs, already versioned, so the first visit's install gets them from the HTTP cache the page just
        // filled (a cache-busted copy downloaded every atlas a second time).
        manifestTransforms: [
          async (entries) => ({
            manifest: entries.map((e) => (ASSET_V[e.url] ? { url: `${e.url}?v=${ASSET_V[e.url]}`, revision: null } : e)),
            warnings: [],
          }),
        ],
        // Room for the Phaser chunk (~1.5 MB) as it grows; workbox skips bigger files by default (2 MB).
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        cleanupOutdatedCaches: true,
        // Notification taps (public/notif-sw.js).
        importScripts: ['notif-sw.js'],
        // A new service worker takes over at once (even under a page from an older build).
        skipWaiting: true,
        clientsClaim: true,
      },
    }),
  ],
});
