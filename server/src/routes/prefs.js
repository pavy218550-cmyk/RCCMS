// "My settings": every signed-in user, any role, manages their own personal settings, devices and sign-in history.
// Only ever the caller's own data; nothing here needs a permission.
import { Router } from 'express';
import { query, exec } from '../db.js';
import { ah, bad, audit } from '../lib/util.js';
import { getPrefs, setPrefs, resetPrefs } from '../lib/prefs.js';
import { deviceHash } from '../lib/devices.js';
import { PREF_DEFAULTS } from '../../../shared/prefs.js';

const r = Router();

r.get('/', ah(async (req, res) => {
  res.json({ prefs: await getPrefs(req.user.id), defaults: PREF_DEFAULTS });
}));

r.put('/', ah(async (req, res) => {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) throw bad('Settings must be an object');
  const out = await setPrefs(req.user.id, req.body);
  // Security choices are written to the audit log (who turned off their own alerts, and when).
  const sec = ['signin_alert', 'failed_alert', 'idle_lock', 'blur_away'].filter((k) => k in req.body);
  if (sec.length) await audit(req, 'PREFS_SECURITY', 'users', req.user.id, null, Object.fromEntries(sec.map((k) => [k, out.prefs[k]])));
  res.json(out);
}));

r.delete('/', ah(async (req, res) => res.json(await resetPrefs(req.user.id))));

// Devices this account was signed in from.
r.get('/devices', ah(async (req, res) => {
  const here = deviceHash(req);
  const rows = await query(`SELECT device_hash, label, first_ip, last_ip, first_seen, last_seen, sign_ins
                            FROM user_devices WHERE user_id = :u ORDER BY last_seen DESC`, { u: req.user.id });
  res.json(rows.map((d) => ({ id: d.device_hash.slice(0, 16), label: d.label, first_ip: d.first_ip, last_ip: d.last_ip,
    first_seen: d.first_seen, last_seen: d.last_seen, sign_ins: Number(d.sign_ins), current: d.device_hash === here })));
}));

// Forget a device: the next sign-in from it counts as a new device again (and alerts). Cannot forget the one in use.
r.delete('/devices/:id', ah(async (req, res) => {
  if (!/^[0-9a-f]{16}$/.test(req.params.id)) throw bad('Unknown device');
  if (deviceHash(req).startsWith(req.params.id)) throw bad('This is the device you are using now');
  const n = await exec(`DELETE FROM user_devices WHERE user_id = :u AND SUBSTR(device_hash, 1, 16) = :h`, { u: req.user.id, h: req.params.id });
  if (!n?.rowsAffected) throw bad('Unknown device');
  await audit(req, 'FORGET_DEVICE', 'users', req.user.id);
  res.json({ ok: true });
}));

// The last sign-ins (with the place, when it was shared) and security changes on this account.
r.get('/activity', ah(async (req, res) => {
  const signins = await query(`SELECT method, ip_address ip, device, latitude lat, longitude lng, accuracy_m acc, photo, created_at at
                                FROM sign_in_events WHERE user_id = :u ORDER BY created_at DESC FETCH FIRST 20 ROWS ONLY`, { u: req.user.id });
  const changes = await query(`SELECT action, ip_address ip, created_at at FROM audit_logs
                                WHERE user_id = :u AND (action LIKE 'LOGOUT%' OR action IN ('LOGIN_FAILED','CHANGE_PASSWORD','CHANGE_EMAIL','PREFS_SECURITY','FORGET_DEVICE','SECURITY_PHOTO_UPDATE','LOGIN_PHOTO_REFUSED','GOOGLE_LINK','GOOGLE_UNLINK'))
                                ORDER BY created_at DESC FETCH FIRST 15 ROWS ONLY`, { u: req.user.id });
  res.json({ signins: signins.map((x) => ({ ...x, lat: x.lat == null ? null : Number(x.lat), lng: x.lng == null ? null : Number(x.lng), acc: x.acc == null ? null : Number(x.acc) })), changes });
}));

export default r;
