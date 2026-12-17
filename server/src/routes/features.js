// Feature switches. Everyone signed in may read the values (the app hides what is off);
// only the Super Admin sees the definitions and changes them.
import { Router } from 'express';
import { z } from 'zod';
import { tx, asciiJson } from '../db.js';
import { ah, parse, bad, forbidden, audit, clearSettingsCache } from '../lib/util.js';
import { features } from '../lib/features.js';
import { loadPermissions } from '../lib/permissions.js';
import { FEATURES, FEATURE_BY_KEY } from '../../../shared/features.js';

const r = Router();
const onlySA = (req, res, next) => (req.user.role === 'SUPER_ADMIN' ? next() : next(forbidden('Only the Super Admin can change features')));

r.get('/', ah(async (req, res) => { res.json(await features()); }));

r.get('/admin', onlySA, ah(async (req, res) => {
  // Whether a needed server secret exists — never its value.
  const env = Object.fromEntries(FEATURES.filter((f) => f.needsEnv).map((f) => [f.needsEnv, !!process.env[f.needsEnv]]));
  res.json({ values: await features(), env });
}));

r.put('/', onlySA, ah(async (req, res) => {
  const d = parse(z.record(z.string(), z.union([z.boolean(), z.number(), z.string().max(300)])), req.body);
  const old = await features();
  const next = {};
  for (const [k, v] of Object.entries(d)) {
    const f = FEATURE_BY_KEY[k];
    if (!f) throw bad(`Unknown feature: ${k}`);
    if (f.type === 'bool' && typeof v !== 'boolean') throw bad(`${k} must be on or off`);
    if (f.type === 'number' && (typeof v !== 'number' || !Number.isInteger(v) || v < f.min || v > f.max)) throw bad(`${k} must be a whole number from ${f.min} to ${f.max}`);
    if (f.type === 'text' && typeof v !== 'string') throw bad(`${k} must be text`);
    next[k] = f.type === 'text' ? v.trim() : v;
  }
  if (!Object.keys(next).length) throw bad('Nothing to change');
  await tx(async (db) => {
    for (const [k, v] of Object.entries(next)) {
      const stored = FEATURE_BY_KEY[k].type === 'text' ? asciiJson(v) : String(v);
      if (stored.length > 2000) throw bad(`${k} is too long`);
      await db.exec(`MERGE INTO company_settings s USING (SELECT :k k, :v v FROM dual) x ON (s.setting_key = x.k)
                     WHEN MATCHED THEN UPDATE SET setting_value = x.v, updated_by = :u, updated_at = SYSTIMESTAMP
                     WHEN NOT MATCHED THEN INSERT (setting_key, setting_value, updated_by) VALUES (x.k, x.v, :u)`, { k: `ff_${k}`, v: stored, u: req.user.id });
    }
    await audit(req, 'FEATURES_UPDATE', 'company_settings', null, Object.fromEntries(Object.keys(next).map((k) => [k, old[k]])), next, db);
  });
  clearSettingsCache();
  await loadPermissions(); // module switches take effect at once
  res.json({ ok: true, values: await features() });
}));

export default r;
