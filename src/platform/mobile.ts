/**
 * Phone browser / home-screen app polish (index.html has the CSS half: no overscroll, no selection,
 * safe areas). Stops the gestures that zoom, select or open menus over the game, and asks for portrait.
 */
export function setupMobile(): void {
  const stop = (e: Event) => e.preventDefault();
  // iOS Safari ignores user-scalable=no: pinch arrives as gesture events.
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(type, stop, { passive: false });
  // Two-finger pinch and any page drag (pull-to-refresh, rubber-banding) on browsers without overscroll-behavior.
  document.addEventListener('touchmove', stop, { passive: false });
  // Long-press menu (save image / copy) and double-tap zoom.
  document.addEventListener('contextmenu', stop);
  document.addEventListener('dblclick', stop, { passive: false });
  lockPortrait();
}

/**
 * Portrait lock: installed apps get it from the manifest; browsers only allow it in fullscreen, so ask
 * again whenever the page goes fullscreen. Unsupported (iOS) = the CSS "turn your phone" hint instead.
 */
function lockPortrait() {
  const orientation = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
  const tryLock = () => orientation?.lock?.('portrait').catch(() => {});
  tryLock();
  document.addEventListener('fullscreenchange', tryLock);
}

/** The game's box on screen: the #game element sits inside the safe areas (notch, home indicator). */
export function gameBox(): { w: number; h: number } {
  const el = document.getElementById('game');
  const r = el?.getBoundingClientRect();
  return r && r.width > 0 && r.height > 0 ? { w: r.width, h: r.height } : { w: window.innerWidth, h: window.innerHeight };
}
