// Feature switches: shared/features.js lists them; values live in COMPANY_SETTINGS as ff_<key>.
import { FEATURES } from '../../../shared/features.js';
import { getSettings } from './util.js';

export function parseValue(f, raw) {
  if (raw === undefined || raw === null || raw === '') return f.def;
  if (f.type === 'bool') return raw === true || raw === 'true' || raw === 'Y' || raw === '1';
  if (f.type === 'number') { const n = Number(raw); return Number.isFinite(n) ? Math.min(f.max, Math.max(f.min, n)) : f.def; }
  // Text is saved as a JSON string with \uXXXX escapes (the settings column cannot hold Khmer directly).
  if (typeof raw === 'string' && raw.startsWith('"')) { try { return String(JSON.parse(raw)).slice(0, f.max || 300); } catch { /* plain */ } }
  return String(raw).slice(0, f.max || 300);
}

/** { key: value } for every feature (cached with the settings, 30 s). */
export async function features() {
  const s = await getSettings();
  return Object.fromEntries(FEATURES.map((f) => [f.key, parseValue(f, s[`ff_${f.key}`])]));
}
export const feature = async (key) => (await features())[key];
