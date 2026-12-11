import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset paths so the built game also loads from file:// (Electron) and Capacitor webviews.
  base: './',
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 2000, // Phaser itself is ~1.5 MB
  },
});
