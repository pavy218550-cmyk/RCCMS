// Short sounds and vibration after a scan, so people on a noisy site know it worked without looking.
// Uses the Web Audio API (no sound files). Turned off with localStorage 'rccms.sound' = 'off'.

let ctx;
export const soundOn = () => localStorage.getItem('rccms.sound') !== 'off';
export const setSound = (on) => localStorage.setItem('rccms.sound', on ? 'on' : 'off');

function tone(freq, start, dur, type = 'sine', gain = 0.18) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0, ctx.currentTime + start);
  g.gain.linearRampToValueAtTime(gain, ctx.currentTime + start + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + dur);
  o.connect(g).connect(ctx.destination);
  o.start(ctx.currentTime + start);
  o.stop(ctx.currentTime + start + dur + 0.02);
}

/** kind: 'ok' (two rising notes), 'error' (low buzz), 'shutter' (click). */
export function feedback(kind = 'ok') {
  if (kind === 'ok') navigator.vibrate?.(90);
  if (kind === 'error') navigator.vibrate?.([60, 50, 60]);
  if (!soundOn()) return;
  try {
    ctx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    if (kind === 'ok') { tone(880, 0, 0.12); tone(1320, 0.1, 0.18); }
    else if (kind === 'error') { tone(220, 0, 0.18, 'square', 0.08); tone(180, 0.2, 0.22, 'square', 0.08); }
    else if (kind === 'shutter') { tone(1800, 0, 0.04, 'triangle', 0.12); tone(900, 0.04, 0.06, 'triangle', 0.08); }
  } catch { /* audio not available */ }
}
