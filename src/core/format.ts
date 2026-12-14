/**
 * Short numbers for the UI: 999, 1.2K, 12.3K, 123K, 3.4M, 5.6B, 7.8T, then Qa, Qi, Sx, Sp, Oc, No, Dc,
 * and past those aa, ab, ... (idle-game style). Three significant digits at most, trailing ".0" dropped.
 * Below 1000 the value is rounded to a whole number (use `digits` for small fractional values).
 */
const SUFFIXES = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'];

function suffix(tier: number): string {
  if (tier < SUFFIXES.length) return SUFFIXES[tier];
  // aa, ab, ... az, ba, ... after Dc.
  const i = tier - SUFFIXES.length;
  return String.fromCharCode(97 + Math.floor(i / 26) % 26) + String.fromCharCode(97 + (i % 26));
}

export function formatNum(n: number, digits = 0): string {
  if (!Number.isFinite(n)) return n > 0 ? '∞' : n < 0 ? '-∞' : '0';
  const sign = n < 0 ? '-' : '';
  let v = Math.abs(n);
  if (v < 1000) {
    const r = digits > 0 && v < 10 ? Number(v.toFixed(digits)) : Math.round(v);
    if (r < 1000) return sign + String(r);
    v = r;
  }
  let tier = Math.floor(Math.log10(v) / 3);
  let scaled = v / 10 ** (tier * 3);
  // Float edges of log10 (1e6 can come out as tier 1, 1000K).
  if (scaled >= 1000) scaled = v / 10 ** (++tier * 3);
  if (scaled < 1 && tier > 1) scaled = v / 10 ** (--tier * 3);
  // Truncated, not rounded (1999 reads 1.9K), the usual idle-game style.
  const text = scaled >= 100 ? String(Math.floor(scaled)) : String(Math.floor(scaled * 10) / 10);
  return sign + text + suffix(tier);
}

/** Coins as shown on buttons and rows: "1.2Kc". */
export const formatCoins = (n: number) => `${formatNum(n)}c`;
