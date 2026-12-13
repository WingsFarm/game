import { execSync } from 'node:child_process';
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

/** Game palette (assets/palette.gpl): wood_dk (top bar) and ui_dark (page background, splash). */
const THEME = '#4b261d';
const BACKGROUND = '#2b1d22';

export default defineConfig({
  // Relative asset paths so the built game also loads from file:// (Electron) and Capacitor webviews.
  base: './',
  define: {
    __BUILD__: JSON.stringify(buildLabel()),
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
      includeAssets: ['icons/*.png'],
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
        // Room for the Phaser chunk (~1.5 MB) as it grows; workbox skips bigger files by default (2 MB).
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        cleanupOutdatedCaches: true,
        // A new service worker takes over at once (even under a page from an older build).
        skipWaiting: true,
        clientsClaim: true,
      },
    }),
  ],
});
