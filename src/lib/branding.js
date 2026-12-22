// Apply the company's chosen look (accent colour, dark colour, animations) at runtime, so a super admin
// can restyle the app from Settings without any code change. Colours override the theme's CSS variables
// on <html>; an inline style beats the @theme defaults (and the dark-mode block) everywhere.

const ACCENT_VARS = ['--color-brand', '--color-brand-dark', '--color-amber-300', '--color-amber-400', '--color-amber-500', '--color-amber-600'];
const DARK_VARS = ['--color-navy-800', '--color-navy-900'];

// Font families the super admin can pick (Settings → Appearance). Latin keeps Inter where it reads
// best; the chosen Khmer face follows. All are bundled via @fontsource, so they work offline.
export const FONT_STACKS = {
  battambang: '"Inter Variable", "Khmer OS Battambang", "Battambang", system-ui, sans-serif',
  kantumruy: '"Kantumruy Pro Variable", "Inter Variable", "Battambang", sans-serif',
  notosans: '"Inter Variable", "Noto Sans Khmer Variable", "Battambang", sans-serif',
  hanuman: '"Hanuman", "Inter Variable", "Battambang", serif',
  nokora: '"Nokora", "Inter Variable", "Battambang", sans-serif',
  siemreap: '"Siemreap", "Inter Variable", "Battambang", sans-serif',
};
export const FONT_LABELS = {
  battambang: { en: 'Battambang (default)', km: 'បាត់ដំបង (លំនាំដើម)' },
  kantumruy: { en: 'Kantumruy Pro', km: 'កន្ទុយមាស ប្រូ' },
  notosans: { en: 'Noto Sans Khmer', km: 'Noto Sans ខ្មែរ' },
  hanuman: { en: 'Hanuman', km: 'ហនុមាន' },
  nokora: { en: 'Nokora', km: 'នគរ' },
  siemreap: { en: 'Siemreap', km: 'សៀមរាប' },
};

function setAccent(root, c) {
  if (!c) { ACCENT_VARS.forEach((v) => root.style.removeProperty(v)); return; }
  root.style.setProperty('--color-brand', c);
  root.style.setProperty('--color-brand-dark', `color-mix(in oklab, ${c} 82%, black)`);
  root.style.setProperty('--color-amber-300', `color-mix(in oklab, ${c} 78%, white)`);
  root.style.setProperty('--color-amber-400', c);
  root.style.setProperty('--color-amber-500', `color-mix(in oklab, ${c} 88%, black)`);
  root.style.setProperty('--color-amber-600', `color-mix(in oklab, ${c} 74%, black)`);
}

function setDark(root, c) {
  if (!c) { DARK_VARS.forEach((v) => root.style.removeProperty(v)); return; }
  root.style.setProperty('--color-navy-800', c);
  root.style.setProperty('--color-navy-900', `color-mix(in oklab, ${c} 80%, black)`);
}

// The company font (here) and a user's personal font (lib/prefs.jsx) both want --font-sans. Each records
// its choice in a dataset flag and calls this single resolver, so precedence is deterministic:
// a personal font wins, else the company font, else the built-in @theme default.
export function resolveFonts(root) {
  root = root || (typeof document !== 'undefined' ? document.documentElement : null);
  if (!root) return;
  const userRaw = root.dataset.userFont;
  if (userRaw) {
    try {
      const u = JSON.parse(userRaw);
      root.style.setProperty('--font-sans', u.sans);
      if (u.khmer) root.style.setProperty('--font-khmer', u.khmer); else root.style.removeProperty('--font-khmer');
      return;
    } catch { /* fall through */ }
  }
  const co = root.dataset.coFont;
  if (co) { root.style.setProperty('--font-sans', co); root.style.removeProperty('--font-khmer'); return; }
  root.style.removeProperty('--font-sans');
  root.style.removeProperty('--font-khmer');
}

function setFont(root, key) {
  const stack = key && FONT_STACKS[key];
  if (!stack || key === 'battambang') delete root.dataset.coFont;
  else root.dataset.coFont = stack;
  resolveFonts(root);
}

export function applyBranding(company) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  setAccent(root, company?.brand_color || null);
  setDark(root, company?.nav_color || null);
  setFont(root, company?.ui_font || null);
  root.classList.toggle('no-anim', company?.ui_motion === 'off');
}

export const DEFAULT_ACCENT = '#f5b100';
export const DEFAULT_DARK = '#141414';
