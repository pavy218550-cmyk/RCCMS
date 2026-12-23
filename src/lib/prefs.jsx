// The signed-in user's personal settings (My settings). One fetch per user, shared by every component.
// <PrefsEffects/> (in Layout) applies the ones that change the whole app: text size, spacing, animations,
// auto sign-out when idle, hiding the screen when switching away, the start page.
import { useEffect, useReducer, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { api } from './api.js';
import { useAuth } from './auth.jsx';
import { PREF_DEFAULTS } from '../../shared/prefs.js';
import { resolveFonts } from './branding.js';
import { rememberClickSound } from './uifx.js';

let cache = null; let cacheUser = null; let loading = null;
const subs = new Set();
const ping = () => subs.forEach((f) => f());
function load(userId) {
  if (cacheUser !== userId) { cache = null; loading = null; cacheUser = userId; }
  if (!loading) loading = api.get('/my-settings').then((d) => { cache = d.prefs; }).catch(() => { cache = { ...PREF_DEFAULTS }; }).finally(ping);
  return loading;
}

/** The user's settings (defaults until loaded). */
export function usePrefs() {
  const { user } = useAuth();
  const [, force] = useReducer((x) => x + 1, 0);
  useEffect(() => { subs.add(force); if (user?.id) load(user.id); return () => { subs.delete(force); }; }, [user?.id]);
  return { ...PREF_DEFAULTS, ...(cacheUser === user?.id && cache ? cache : {}) };
}
export const prefsLoaded = () => !!cache;

export async function savePrefs(patch) {
  const before = cache;
  cache = { ...(cache || PREF_DEFAULTS), ...patch }; ping(); // feels instant
  try { const r = await api.put('/my-settings', patch); cache = r.prefs; ping(); return r.prefs; }
  catch (e) { cache = before; ping(); throw e; }
}
export async function resetPrefs() { const r = await api.delete('/my-settings'); cache = r.prefs; ping(); return r.prefs; }

const FONT = { sm: '15px', md: '16px', lg: '17.5px', xl: '19px' };

// Fonts are self-hosted (@fontsource) and only downloaded when someone picks them.
export const FONTS = {
  battambang: { family: '"Khmer OS Battambang", "Battambang"', load: () => Promise.resolve() },
  kantumruy: { family: '"Kantumruy Pro Variable"', load: () => Promise.resolve() },
  noto: { family: '"Noto Sans Khmer Variable"', load: () => import('@fontsource-variable/noto-sans-khmer') },
  noto_serif: { family: '"Noto Serif Khmer Variable"', load: () => import('@fontsource-variable/noto-serif-khmer') },
  hanuman: { family: '"Hanuman"', load: () => Promise.all([import('@fontsource/hanuman/400.css'), import('@fontsource/hanuman/700.css')]) },
  nokora: { family: '"Nokora"', load: () => Promise.all([import('@fontsource/nokora/400.css'), import('@fontsource/nokora/700.css')]) },
  siemreap: { family: '"Siemreap"', load: () => import('@fontsource/siemreap/400.css') },
  system: { family: 'system-ui, -apple-system, "Segoe UI", "Khmer UI", Roboto', load: () => Promise.resolve() },
};
export function applyFont(key) {
  const h = document.documentElement;
  const f = FONTS[key];
  // A personal font is an override on top of the company default; record it (or clear it) and let the
  // shared resolver in lib/branding.js settle who wins (personal > company > built-in default).
  if (!f || key === 'battambang') { delete h.dataset.userFont; resolveFonts(h); return; }
  f.load().catch(() => {});
  const latin = key === 'system' ? '' : '"Inter Variable", ';
  h.dataset.userFont = JSON.stringify({ sans: `${latin}${f.family}, system-ui, sans-serif`, khmer: `${f.family}, ${latin}sans-serif` });
  resolveFonts(h);
}

export function PrefsEffects({ children }) {
  const p = usePrefs();
  const { logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  // Text size, spacing, animations: on <html>, so every page follows.
  useEffect(() => {
    const h = document.documentElement;
    h.style.fontSize = FONT[p.font] || '';
    h.classList.toggle('density-compact', p.density === 'compact');
    h.classList.toggle('no-motion', !p.motion);
    return () => { h.style.fontSize = ''; h.classList.remove('density-compact', 'no-motion'); };
  }, [p.font, p.density, p.motion]);
  const loaded = prefsLoaded();
  useEffect(() => { if (loaded) rememberClickSound(p.click_sound !== false); }, [p.click_sound, loaded]);
  useEffect(() => { applyFont(p.font_family); }, [p.font_family]);

  // Auto sign-out after N idle minutes. Counted across tabs (last activity in localStorage).
  const logoutRef = useRef(logout); logoutRef.current = logout;
  useEffect(() => {
    if (!p.idle_lock) return undefined;
    const ms = p.idle_lock * 60_000;
    const mark = () => localStorage.setItem('rccms.lastActive', String(Date.now()));
    mark();
    let last = 0;
    const onAct = () => { const n = Date.now(); if (n - last > 5000) { last = n; mark(); } };
    const ev = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll', 'wheel'];
    ev.forEach((e) => window.addEventListener(e, onAct, { passive: true }));
    const timer = setInterval(() => {
      const at = Number(localStorage.getItem('rccms.lastActive') || Date.now());
      if (Date.now() - at > ms) { sessionStorage.setItem('rccms.idleOut', '1'); logoutRef.current(); }
    }, 15_000);
    return () => { ev.forEach((e) => window.removeEventListener(e, onAct)); clearInterval(timer); };
  }, [p.idle_lock]);

  // Blur the page while another window / app is in front.
  useEffect(() => {
    if (!p.blur_away) return undefined;
    const h = document.documentElement;
    const on = () => h.classList.add('privacy-blur');
    const off = () => h.classList.remove('privacy-blur');
    const vis = () => (document.hidden ? on() : off());
    window.addEventListener('blur', on); window.addEventListener('focus', off); document.addEventListener('visibilitychange', vis);
    return () => { off(); window.removeEventListener('blur', on); window.removeEventListener('focus', off); document.removeEventListener('visibilitychange', vis); };
  }, [p.blur_away]);

  // Start page: once per sign-in, when the app opens on the home page.
  useEffect(() => {
    if (!prefsLoaded() || sessionStorage.getItem('rccms.started')) return;
    sessionStorage.setItem('rccms.started', '1');
    if (p.start_page && p.start_page !== '/' && location.pathname === '/') navigate(p.start_page, { replace: true });
  }, [p.start_page, cache]); // eslint-disable-line react-hooks/exhaustive-deps

  return <MotionConfig reducedMotion={p.motion ? 'user' : 'always'}>{children}</MotionConfig>;
}

/** A short "ding" for a new notification (no audio file needed). */
export function ding() {
  try {
    const C = window.AudioContext || window.webkitAudioContext; const c = new C();
    const o = c.createOscillator(); const g = c.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(880, c.currentTime); o.frequency.setValueAtTime(1320, c.currentTime + 0.09);
    g.gain.setValueAtTime(0.0001, c.currentTime); g.gain.exponentialRampToValueAtTime(0.15, c.currentTime + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.35);
    o.connect(g).connect(c.destination); o.start(); o.stop(c.currentTime + 0.4); setTimeout(() => c.close(), 600);
  } catch { /* no audio */ }
}
