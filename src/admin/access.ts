import type Phaser from 'phaser';
import { ADMIN } from '../config/admin';
import { analyticsFlags } from '../platform/analytics';
import { overrideCount } from './overrides';

/**
 * ADMIN access: `?admin` in the URL, or 5 quick taps on the build label in the top bar, asks for the
 * PIN (config/admin.ts, hashed). Once entered it is remembered on this device. The panel itself is
 * loaded on demand (AdminPanel.ts), so players never download it. While this device has overrides
 * a red "ADMIN" badge stays on screen, and analytics events from it carry admin: 1.
 */

const UNLOCK_KEY = 'adminUnlocked';
let game: Phaser.Game | null = null;
let badge: HTMLElement | null = null;
let busy = false;

const unlocked = () => {
  try {
    return localStorage.getItem(UNLOCK_KEY) === ADMIN.PIN_HASH;
  } catch {
    return false;
  }
};

async function hashPin(pin: string): Promise<string | null> {
  if (!crypto?.subtle) return null; // needs https or localhost
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ADMIN.PIN_SALT + pin));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const ADMIN_CSS_ID = 'admin-css';
/** Shared look for every admin element: dark red frame, "ADMIN" everywhere. */
export function ensureAdminCss() {
  if (document.getElementById(ADMIN_CSS_ID)) return;
  const s = document.createElement('style');
  s.id = ADMIN_CSS_ID;
  s.textContent = `
.adm-badge{position:fixed;top:4px;left:50%;transform:translateX(-50%);z-index:9999;background:#b3261e;color:#fff;font:bold 11px/1 system-ui,sans-serif;padding:4px 8px;border-radius:9px;border:1px solid #fff6;cursor:pointer;user-select:none;letter-spacing:.5px}
.adm-pin{position:fixed;inset:0;z-index:10002;background:#0008;display:flex;align-items:center;justify-content:center;font:14px system-ui,sans-serif}
.adm-pin form{background:#2b1d22;color:#f3e2bd;border:2px solid #b3261e;border-radius:8px;padding:16px;width:240px;display:flex;flex-direction:column;gap:10px}
.adm-pin input{font:18px monospace;padding:6px;text-align:center;letter-spacing:4px}
.adm-pin .row{display:flex;gap:8px}.adm-pin button{flex:1;padding:8px;font:bold 13px system-ui}
.adm-pin .err{color:#ff8a80;min-height:1em;font-size:12px}
.adm-tag{background:#b3261e;color:#fff;font-weight:bold;padding:1px 5px;border-radius:4px;font-size:10px;letter-spacing:.5px}
`;
  document.head.appendChild(s);
}

/** Show or hide the "ADMIN" badge (overrides active on this device). */
export function refreshAdminBadge() {
  const n = overrideCount();
  analyticsFlags.admin = n > 0 || unlocked();
  if (!n) {
    badge?.remove();
    badge = null;
    return;
  }
  ensureAdminCss();
  if (!badge) {
    badge = document.createElement('div');
    badge.className = 'adm-badge';
    badge.title = 'Admin balance overrides are active on this device';
    badge.addEventListener('click', () => requestAdmin());
    document.body.appendChild(badge);
  }
  badge.textContent = `ADMIN · ${n} override${n === 1 ? '' : 's'}`;
}

function askPin(): Promise<boolean> {
  ensureAdminCss();
  return new Promise((resolve) => {
    const wrap = document.createElement('div');
    wrap.className = 'adm-pin';
    wrap.innerHTML = `<form><div><span class="adm-tag">ADMIN</span> Developer panel</div>
      <input type="password" inputmode="numeric" autocomplete="off" placeholder="PIN" />
      <div class="err"></div><div class="row"><button type="button" data-x>Cancel</button><button type="submit">Open</button></div></form>`;
    const form = wrap.querySelector('form')!;
    const input = wrap.querySelector('input')!;
    const err = wrap.querySelector('.err')!;
    const done = (ok: boolean) => {
      wrap.remove();
      resolve(ok);
    };
    wrap.querySelector('[data-x]')!.addEventListener('click', () => done(false));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const h = await hashPin(input.value.trim());
      if (h === null) err.textContent = 'Needs https (or localhost)';
      else if (h !== ADMIN.PIN_HASH) {
        err.textContent = 'Wrong PIN';
        input.select();
      } else {
        try {
          localStorage.setItem(UNLOCK_KEY, h);
        } catch {
          // not remembered: asks again next time
        }
        done(true);
      }
    });
    document.body.appendChild(wrap);
    input.focus();
  });
}

/** Open the admin panel, asking for the PIN first on a device that hasn't entered it. */
export async function requestAdmin() {
  if (!game || busy) return;
  busy = true;
  try {
    if (!unlocked() && !(await askPin())) return;
    analyticsFlags.admin = true;
    const { openAdminPanel } = await import('./AdminPanel');
    openAdminPanel(game);
  } finally {
    busy = false;
  }
}

let taps: number[] = [];
/** A tap on the build label: 5 within a couple of seconds asks for the PIN. */
export function adminGestureTap() {
  const now = Date.now();
  taps = [...taps.filter((t) => now - t < ADMIN.gestureWindow), now];
  if (taps.length >= ADMIN.gestureTaps) {
    taps = [];
    void requestAdmin();
  }
}

/** Call once after the game is created; `openNow` = the URL had ?admin. */
export function initAdminAccess(g: Phaser.Game, openNow: boolean) {
  game = g;
  refreshAdminBadge();
  if (openNow) {
    // Once the game is up (the panel needs the game state).
    const open = () => (g.registry.get('ctx') ? void requestAdmin() : setTimeout(open, 300));
    open();
  }
}
