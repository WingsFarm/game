/**
 * Canvas zoom for crisp pixel art. Scale.FIT stretches by any factor (1.083x on a 390px-wide phone),
 * so some game pixels become one screen pixel wider than others and pixel text wobbles. This picks a
 * zoom where one game pixel is a whole number of *device* pixels (e.g. exactly 3 on a 3x phone),
 * unless that would shrink the game too much compared with FIT; then it falls back to FIT.
 */
/**
 * Layout height that fills a window: zoom from the width alone (whole device px where possible),
 * then as many layout px of height as fit. fitScreenHeight clamps it.
 */
export function layoutHeightFor(layoutW: number, res: number, viewW: number, viewH: number, dpr: number): number {
  const zoom = pixelPerfectZoom(layoutW * res, 1, viewW, Number.MAX_SAFE_INTEGER, dpr);
  return Math.floor(viewH / (zoom * res));
}

export function pixelPerfectZoom(gameW: number, gameH: number, viewW: number, viewH: number, dpr: number, minRatio = 0.8): number {
  const fit = Math.min(viewW / gameW, viewH / gameH); // CSS px per game px
  const whole = Math.floor(fit * dpr); // whole device px per game px
  return whole >= 1 && whole / (fit * dpr) >= minRatio ? whole / dpr : fit;
}
