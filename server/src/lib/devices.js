// Devices a user signs in from (table USER_DEVICES), used to:
//   * bind a session token to the browser it was issued to (a copied token does not work elsewhere), and
//   * alert the account owner when their account is used from a new device or someone keeps guessing the password.
import { exec, one } from '../db.js';
import { sha256, notify } from './util.js';

export const deviceHash = (req) => sha256(`rccms-device:${req?.headers?.['user-agent'] || '-'}`);
/** Short token claim (first 24 hex chars of the device hash). */
export const deviceClaim = (req) => deviceHash(req).slice(0, 24);

export function deviceLabel(ua = '') {
  const b = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iPhone/iPad' : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'unknown';
  return `${b} · ${os}`;
}

const db = { exec };

/** After a successful sign-in: remember the device; alert the owner when it is a new one (and not their first ever). */
export async function recordSignIn(user, req, alert = true, mode = 'new') {
  if (mode === 'off') alert = false;
  const h = deviceHash(req);
  const label = deviceLabel(req.headers['user-agent']);
  const known = await one('SELECT sign_ins FROM user_devices WHERE user_id = :u AND device_hash = :h', { u: user.id, h });
  if (known) {
    await exec('UPDATE user_devices SET last_seen = SYSTIMESTAMP, last_ip = :ip, sign_ins = sign_ins + 1 WHERE user_id = :u AND device_hash = :h', { ip: req.ip, u: user.id, h });
    // The owner chose "every sign-in" in My settings → Security.
    if (alert && mode === 'every') {
      await notify(db, { userId: user.id, severity: 'WARN', link: '/preferences',
        title: `🔑 Sign-in: ${label}`, message: `Your account was just opened (${label}, IP ${req.ip}). If this was not you, change your password now.` });
    }
    return { newDevice: false, label };
  }
  const others = Number((await one('SELECT COUNT(*) n FROM user_devices WHERE user_id = :u', { u: user.id })).n);
  await exec('INSERT INTO user_devices (user_id, device_hash, label, first_ip, last_ip) VALUES (:u, :h, :l, :ip, :ip)', { u: user.id, h, l: label, ip: req.ip });
  if (others > 0 && alert) {
    await notify(db, { userId: user.id, severity: 'WARN', link: '/profile',
      title: `🔐 New sign-in: ${label}`, message: `Your account was opened from a new device (${label}, IP ${req.ip}). If this was not you, change your password now — it signs out every other device.` });
  }
  return { newDevice: others > 0, label };
}

/** After a wrong password for an existing account: warn the owner at the 3rd failure and when it locks. */
export async function warnFailedLogin(userId, fails, maxFails, lockMin, req) {
  const label = deviceLabel(req.headers['user-agent']);
  const { getPrefs } = await import('./prefs.js');
  if (fails === 3 && (await getPrefs(userId)).failed_alert) {
    await notify(db, { userId, severity: 'WARN', link: '/profile', title: '⚠️ Wrong password tried 3 times',
      message: `Someone typed a wrong password for your account 3 times (${label}, IP ${req.ip}). After ${maxFails} the account locks for ${lockMin} minutes.` });
  }
  if (fails >= maxFails) {
    await notify(db, { userId, severity: 'DANGER', link: '/profile', title: '🔒 Account locked',
      message: `Your account was locked for ${lockMin} minutes after ${maxFails} wrong passwords (${label}, IP ${req.ip}). If it was not you, tell the administrator.` });
    const u = await one('SELECT email FROM users WHERE id = :u', { u: userId });
    await notify(db, { role: 'SUPER_ADMIN', severity: 'DANGER', link: '/audit', title: `🔒 Account locked: ${u?.email}`,
      message: `${maxFails} wrong passwords from ${label}, IP ${req.ip}.` });
  }
}
