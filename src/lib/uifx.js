// Tap feedback for the whole app: a soft click sound and a small expanding ring where you touch a button,
// link, tab, switch or menu item. Both follow personal settings: the sound is "click_sound" (My settings →
// Display, or Account for customers), the ring follows "Animations" (html.no-motion turns it off).
// Uses the Web Audio API — no sound files to download.

const KEY = 'rccms.clicksound';
let ctx = null;

export const clickSoundOn = () => { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } };
export const rememberClickSound = (on) => { try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* ignore */ } };

function tick() {
  try {
    ctx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(1500, t);
    o.frequency.exponentialRampToValueAtTime(700, t + 0.04);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.06, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + 0.07);
  } catch { /* audio not available */ }
}

function ring(x, y) {
  if (document.documentElement.classList.contains('no-motion')) return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const el = document.createElement('span');
  el.className = 'tap-ring';
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  document.body.appendChild(el);
  el.addEventListener('animationend', () => el.remove(), { once: true });
  setTimeout(() => el.remove(), 700);
}

const TAPPABLE = 'button, a[href], [role="button"], [role="tab"], [role="switch"], [role="menuitem"], summary, label:has(input[type="checkbox"]), label:has(input[type="radio"]), input[type="checkbox"], input[type="radio"], select';

let installed = false;
export function installTapFeedback() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  document.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const target = e.target instanceof Element ? e.target.closest(TAPPABLE) : null;
    if (!target || target.disabled || target.getAttribute('aria-disabled') === 'true' || target.closest('[data-no-tapfx]')) return;
    if (clickSoundOn()) tick();
    ring(e.clientX, e.clientY);
  }, { capture: true, passive: true });
}
