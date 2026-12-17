import crypto from 'node:crypto';
import { SENSITIVE_KEYS } from './fieldcrypt.js';
import { one, exec, asciiJson } from '../db.js';

export class HttpError extends Error {
  constructor(status, message, details) { super(message); this.status = status; this.details = details; }
}
export const bad = (msg, details) => new HttpError(400, msg, details);
export const forbidden = (msg = 'You do not have permission for this action') => new HttpError(403, msg);
export const notFound = (msg = 'Record not found') => new HttpError(404, msg);
export const conflict = (msg) => new HttpError(409, msg);

/** Wrap async route handlers so errors reach the error middleware. */
export const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/** Validate req.body with a zod schema. */
export function parse(schema, data) {
  const r = schema.safeParse(data);
  if (!r.success) {
    throw bad('Validation failed', r.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })));
  }
  return r.data;
}

export const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');
export const sha256 = (v) => crypto.createHash('sha256').update(v).digest('hex');

/** Next running number like EXP-2026-00042, computed inside the caller's transaction. */
export async function nextNumber(db, table, column, prefix, width = 5) {
  const like = `${prefix}%`;
  const row = await db.one(
    `SELECT NVL(MAX(TO_NUMBER(SUBSTR(${column}, :len + 1))), 0) AS n FROM ${table} WHERE ${column} LIKE :lk`,
    { len: prefix.length, lk: like },
  );
  return prefix + String(Number(row.n) + 1).padStart(width, '0');
}

/** Today's date in Cambodia (UTC+7), as YYYY-MM-DD. */
export function todayKH(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Phnom_Penh' }).format(d);
}
export function timeKH(d = new Date()) {
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Phnom_Penh', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
}

let settingsCache = null;
let settingsAt = 0;
export async function getSettings(force = false) {
  if (!force && settingsCache && Date.now() - settingsAt < 30_000) return settingsCache;
  const { query } = await import('../db.js');
  const rows = await query('SELECT setting_key, setting_value FROM company_settings');
  settingsCache = Object.fromEntries(rows.map((r) => [r.setting_key, r.setting_value]));
  settingsAt = Date.now();
  return settingsCache;
}
export function clearSettingsCache() { settingsCache = null; }

export async function currentRate() {
  const r = await one('SELECT usd_to_khr FROM exchange_rates ORDER BY rate_date DESC, created_at DESC FETCH FIRST 1 ROWS ONLY');
  return r ? Number(r.usd_to_khr) : 4100;
}

export async function audit(req, action, table, recordId, oldValues, newValues, db) {
  const binds = {
    u: req.user?.id || null, e: req.user?.email || null, a: action, t: table || null,
    r: recordId ? String(recordId) : null,
    o: oldValues ? asciiJson(redact(oldValues)) : null,
    n: newValues ? asciiJson(redact(newValues)) : null,
    ip: req.ip?.slice(0, 60) || null, ua: (req.headers['user-agent'] || '').slice(0, 300),
  };
  const sql = `INSERT INTO audit_logs (user_id,user_email,action,table_name,record_id,old_values,new_values,ip_address,user_agent)
               VALUES (:u,:e,:a,:t,:r,:o,:n,:ip,:ua)`;
  if (db) await db.exec(sql, binds); else await exec(sql, binds);
}

function redact(obj) {
  const o = { ...obj };
  for (const k of Object.keys(o)) {
    if (/password|token|content|secret/i.test(k)) o[k] = '[redacted]';
    else if (SENSITIVE_KEYS.has(k) && o[k] != null && o[k] !== '') o[k] = '[encrypted]'; // never copy personal data into the log
  }
  return o;
}

export async function notify(db, { userId = null, role = null, title, message, link = null, severity = 'INFO' }) {
  await db.exec(
    `INSERT INTO notifications (user_id, role_code, title, message, link, severity) VALUES (:u,:r,:t,:m,:l,:s)`,
    { u: userId, r: role, t: title.slice(0, 200), m: (message || '').slice(0, 1000), l: link, s: severity },
  );
  // A person whose Telegram is linked also gets it there (after this transaction; never blocks or fails it).
  if (userId) setTimeout(() => import('./features.js').then((f) => f.feature('telegram_notifications')).then((on) => (on ? import('../telegram/bot.js').then((b) => b.notifyUser(userId, title, message, severity)) : null)).catch(() => {}), 1500);
  // A notification for a whole role: to each member on Telegram and to the managers' group (Features → Notifications).
  else if (role) {
    setTimeout(() => import('./features.js').then((f) => f.features()).then((v) => (v.telegram_notifications
      ? import('../telegram/notifybot.js').then((b) => b.broadcastRole(role, title, message, { members: v.telegram_role_notifications }))
      : null)).catch(() => {}), 1500);
  }
}

/** Projects a user with "own projects" scope may see: those they manage or are assigned to. Uses the named bind :<bind>. */
export const myProjects = (bind = 'me') =>
  `(SELECT id FROM projects WHERE manager_id = :${bind} UNION SELECT project_id FROM project_assignments WHERE employee_id = :${bind} AND end_date IS NULL)`;

// ---------- Password policy (rules live in /shared/password.js, also used by the web form) ----------
import { passwordProblems } from '../../../shared/password.js';
/** Throw 400 with one detail per broken rule (English message; the form shows the bilingual checklist). */
export function assertStrongPassword(pw, ctx) {
  const problems = passwordProblems(pw, ctx);
  if (problems) throw bad(`Password is too weak: ${problems.map((p) => p.en.toLowerCase()).join('; ')}`, problems.map((p) => ({ field: 'password', code: p.code, message: p.en })));
}
