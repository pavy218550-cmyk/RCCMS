// A user's personal settings (table USER_PREFS, list in /shared/prefs.js), read by the sign-in alerts and Telegram.
import { one, exec } from '../db.js';
import { PREF_DEFAULTS, cleanPrefs } from '../../../shared/prefs.js';

const cache = new Map(); // userId → { at, saved }
const TTL = 30_000;

async function savedPrefs(userId) {
  const c = cache.get(userId);
  if (c && Date.now() - c.at < TTL) return c.saved;
  let saved = {};
  try {
    const row = await one('SELECT prefs FROM user_prefs WHERE user_id = :u', { u: userId });
    if (row?.prefs) saved = cleanPrefs(typeof row.prefs === 'string' ? JSON.parse(row.prefs) : row.prefs);
  } catch { saved = {}; }
  cache.set(userId, { at: Date.now(), saved });
  return saved;
}

/** Defaults with the user's own choices on top. Never throws. */
export async function getPrefs(userId) {
  return { ...PREF_DEFAULTS, ...(userId ? await savedPrefs(userId) : {}) };
}

/** Merge a change into what the user saved; returns { prefs, saved }. */
export async function setPrefs(userId, patch) {
  const saved = { ...(await savedPrefs(userId)), ...cleanPrefs(patch) };
  // Store only what differs from the default, so a later better default still reaches them.
  for (const [k, v] of Object.entries(saved)) if (JSON.stringify(v) === JSON.stringify(PREF_DEFAULTS[k])) delete saved[k];
  await exec(`MERGE INTO user_prefs t USING (SELECT :u u FROM dual) x ON (t.user_id = x.u)
              WHEN MATCHED THEN UPDATE SET prefs = :p, updated_at = SYSTIMESTAMP
              WHEN NOT MATCHED THEN INSERT (user_id, prefs) VALUES (x.u, :p)`, { u: userId, p: JSON.stringify(saved) });
  cache.set(userId, { at: Date.now(), saved });
  return { prefs: { ...PREF_DEFAULTS, ...saved }, saved };
}

export async function resetPrefs(userId) {
  await exec('DELETE FROM user_prefs WHERE user_id = :u', { u: userId });
  cache.delete(userId);
  return { prefs: { ...PREF_DEFAULTS }, saved: {} };
}
