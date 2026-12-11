/**
 * "App is going to background / closing" hook. Web + Electron: page visibility and pagehide.
 * For Capacitor, add the App plugin's 'pause' event here; game code doesn't change.
 */
export function onAppBackground(callback: () => void): void {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') callback();
  });
  window.addEventListener('pagehide', callback);
}
