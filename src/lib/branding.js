// Apply the company's chosen look (accent colour, dark colour, animations) at runtime, so a super admin
// can restyle the app from Settings without any code change. Colours override the theme's CSS variables
// on <html>; an inline style beats the @theme defaults (and the dark-mode block) everywhere.

const ACCENT_VARS = ['--color-brand', '--color-brand-dark', '--color-amber-300', '--color-amber-400', '--color-amber-500', '--color-amber-600'];
const DARK_VARS = ['--color-navy-800', '--color-navy-900'];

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

export function applyBranding(company) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  setAccent(root, company?.brand_color || null);
  setDark(root, company?.nav_color || null);
  root.classList.toggle('no-anim', company?.ui_motion === 'off');
}

export const DEFAULT_ACCENT = '#f5b100';
export const DEFAULT_DARK = '#141414';
