/**
 * "App is going to background / closing" hook. Web + Electron: page visibility and pagehide.
 * Capacitor webviews fire visibilitychange on pause / resume too; the App plugin's 'pause' event can
 * be added here if a platform needs it; game code doesn't change.
 */
export function onAppBackground(callback: () => void): void {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') callback();
  });
  window.addEventListener('pagehide', callback);
}

/** Back in the foreground (tab shown, app resumed, page restored from the back/forward cache). */
export function onAppForeground(callback: () => void): void {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') callback();
  });
  window.addEventListener('pageshow', (e) => e.persisted && callback());
}
