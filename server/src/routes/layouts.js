// Each user's own page layouts: the order, size and visibility of the boxes on a page, separately for computer and phone.
// Only ever the signed-in user's own rows. The page decides which boxes exist; unknown or missing boxes fall back to its default.
import { Router } from 'express';
import { z } from 'zod';
import { query, exec } from '../db.js';
import { ah, parse, bad } from '../lib/util.js';

const r = Router();
const KEY = /^[a-z][a-z0-9_-]{1,39}$/;
const DEVICES = ['desktop', 'phone'];
const boxKey = z.string().regex(/^[a-zA-Z0-9_-]{1,40}$/);
const configSchema = z.object({
  order: z.array(boxKey).max(60),
  hidden: z.array(boxKey).max(60).default([]),
  size: z.record(boxKey, z.enum(['third', 'half', 'twothirds', 'full'])).default({}),
});

const check = (key, device) => {
  if (!KEY.test(key)) throw bad('Unknown layout');
  if (!DEVICES.includes(device)) throw bad('Device must be desktop or phone');
};

// { "<layout>": { desktop: {...}, phone: {...} } }
r.get('/', ah(async (req, res) => {
  const rows = await query('SELECT layout_key, device, config FROM user_layouts WHERE user_id = :u', { u: req.user.id });
  const out = {};
  for (const x of rows) {
    try { (out[x.layout_key] ||= {})[x.device] = typeof x.config === 'string' ? JSON.parse(x.config) : x.config; } catch { /* skip a broken row */ }
  }
  res.json(out);
}));

r.put('/:key/:device', ah(async (req, res) => {
  const { key, device } = req.params;
  check(key, device);
  const cfg = parse(configSchema, req.body);
  const json = JSON.stringify(cfg);
  if (json.length > 8000) throw bad('Layout too large');
  await exec(`MERGE INTO user_layouts t USING (SELECT :u u, :k k, :d d FROM dual) x ON (t.user_id = x.u AND t.layout_key = x.k AND t.device = x.d)
              WHEN MATCHED THEN UPDATE SET config = :c, updated_at = SYSTIMESTAMP
              WHEN NOT MATCHED THEN INSERT (user_id, layout_key, device, config) VALUES (x.u, x.k, x.d, :c)`, { u: req.user.id, k: key, d: device, c: json });
  res.json({ ok: true, config: cfg });
}));

// Back to the page's default layout.
r.delete('/:key/:device', ah(async (req, res) => {
  const { key, device } = req.params;
  check(key, device);
  await exec('DELETE FROM user_layouts WHERE user_id = :u AND layout_key = :k AND device = :d', { u: req.user.id, k: key, d: device });
  res.json({ ok: true });
}));

export default r;
