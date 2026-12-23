import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { rateLimit } from 'express-rate-limit';
import { OAuth2Client } from 'google-auth-library';
import crypto from 'node:crypto';
import multer from 'multer';
import { z } from 'zod';
import { one, exec, query, tx, oracledb } from '../db.js';
import { sealField } from '../lib/fieldcrypt.js';
import { trash } from '../lib/trash.js';
import { signToken, requireAuth, clearAuthCache } from '../auth.js';
import { permissionsFor } from '../lib/permissions.js';
import { ah, parse, HttpError, audit, assertStrongPassword, sha256, randomToken } from '../lib/util.js';
import { mailerReady, sendMail } from '../lib/mailer.js';
import { sniffMime } from './documents.js';
import { recordSignIn, warnFailedLogin } from '../lib/devices.js';
import { getPrefs } from '../lib/prefs.js';
import { features } from '../lib/features.js';
import { BAKONG_ID } from '../../../shared/khqr.js';


const r = Router();
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false,
  handler: (req, res) => {
    const seconds = req.rateLimit?.resetTime
      ? Math.max(1, Math.ceil((req.rateLimit.resetTime.getTime() - Date.now()) / 1000))
      : 15 * 60;
    res.status(429).json({ error: 'Too many login attempts. Try again in 15 minutes.', details: { seconds } });
  } });

const DUMMY_HASH = bcrypt.hashSync("timing-equalizer", 12);
// Wrong-password limit and lock time come from the feature switches (max_failed_logins, lock_minutes).

// ---------- Photo at sign-in ----------
// When the account owner turned it on, a correct password (or Google) gives a one-time ticket instead of a session;
// the sign-in page then takes a photo and sends it with the ticket, and only then is the session issued.
const photoTickets = new Map(); // ticket -> { u, method, ua, exp }
const PHOTO_TTL = 3 * 60 * 1000;
const photoUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 3 * 1024 * 1024, files: 1 } });
const khTime = () => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Phnom_Penh', dateStyle: 'medium', timeStyle: 'medium' }).format(new Date());

// ---------- Face Login helpers ----------
// The face never leaves the browser as an image — only an embedding (a list of numbers). A short HMAC-signed
// challenge ties one capture to one verify (so an old embedding cannot be replayed forever). Matching is a
// cosine similarity against the enrolled samples, done here on the server; the samples are stored encrypted.
const FACE_TTL = 3 * 60 * 1000;
const FACE_MATCH_MIN = Number(process.env.FACE_MATCH_MIN) || 0.6;         // 1:1 verify (email known)
const FACE_IDENTIFY_MIN = Number(process.env.FACE_IDENTIFY_MIN) || 0.62;  // 1:N identify (no email) — a touch stricter
const embSchema = z.array(z.number().finite()).min(64).max(4096);
const faceSecret = () => process.env.JWT_SECRET || 'face-login';
function faceSign(email) {
  const body = Buffer.from(JSON.stringify({ e: email ? String(email).toLowerCase() : '*', x: Date.now() + FACE_TTL, n: crypto.randomBytes(8).toString('hex') })).toString('base64url');
  return `${body}.${crypto.createHmac('sha256', faceSecret()).update(body).digest('base64url')}`;
}
function faceOpen(ch) {
  try {
    const [body, sig] = String(ch).split('.');
    if (!body || !sig) return null;
    const expect = crypto.createHmac('sha256', faceSecret()).update(body).digest('base64url');
    const a = Buffer.from(sig), b = Buffer.from(expect);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const d = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    return d.x > Date.now() ? d : null;
  } catch { return null; }
}
const faceCheck = (ch, email) => { const d = faceOpen(ch); return !!d && d.e === String(email).toLowerCase(); };
const bestCosine = (emb, template) => {
  let samples = null;
  try { samples = JSON.parse(template).samples; } catch { return 0; }
  if (!Array.isArray(samples)) return 0;
  let best = 0;
  for (const s of samples) { const c = cosine(emb, s); if (c > best) best = c; }
  return best;
};
function cosine(a, b) {
  let dot = 0, na = 0, nb = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return na && nb ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
}

async function issue(req, res, u, method, { photoDone = false, loc = null, photo = 'NONE' } = {}) {
  const ff = await features();
  if (ff.maintenance_mode && u.role_code !== 'SUPER_ADMIN') { const e = new HttpError(503, ff.maintenance_message); e.code = 'MAINTENANCE'; throw e; }
  if (ff.login_photo && !photoDone) {
    const p = await one('SELECT login_photo, login_photo_required, login_photo_mode FROM users WHERE id = :id', { id: u.id });
    // Sign-in protection only makes sense if there is a Telegram to deliver the alert to — otherwise it would
    // just add a pointless "verifying" step (and could block). Skip it when no Telegram is linked.
    const chat = p?.login_photo === 'Y' ? await one(`SELECT COALESCE(
         (SELECT chat_id FROM telegram_links tl JOIN users usr ON usr.employee_id = tl.employee_id WHERE usr.id = :u),
         (SELECT chat_id FROM user_telegram_links WHERE user_id = :u)) chat_id`, { u: u.id }) : null;
    if (p?.login_photo === 'Y' && chat?.chat_id) {
      const now = Date.now();
      for (const [k, v] of photoTickets) if (v.exp < now) photoTickets.delete(k);
      const ticket = crypto.randomBytes(24).toString('hex');
      const { password_hash, ...safe } = u; // eslint-disable-line no-unused-vars
      photoTickets.set(ticket, { u: safe, method, ua: req.headers['user-agent'] || '', exp: now + PHOTO_TTL });
      return res.json({ photo_step: true, ticket, required: p.login_photo_required === 'Y', mode: p.login_photo_mode || 'both' });
    }
  }
  // A new session id: with "one device per account" every older session (other devices) stops working now.
  const sid = crypto.randomBytes(16).toString('hex');
  const prev = await one('SELECT session_id FROM users WHERE id = :id', { id: u.id });
  await exec(`UPDATE users SET failed_logins = 0, locked_until = NULL, last_login_at = SYSTIMESTAMP, session_id = :s WHERE id = :id`, { s: sid, id: u.id });
  clearAuthCache(); // a new session must end any cached "one device per account" grace for older tokens at once
  req.user = { id: u.id, email: u.email };
  await audit(req, `LOGIN_${method}`, 'users', u.id, null, ff.single_session && prev?.session_id ? { ended_other_session: true } : null);
  // One row per sign-in (My settings → Security shows them to the owner). Never blocks the sign-in.
  const { deviceLabel } = await import('../lib/devices.js');
  await exec(`INSERT INTO sign_in_events (user_id, method, ip_address, device, latitude, longitude, accuracy_m, photo)
               VALUES (:u, :m, :ip, :d, :la, :lo, :ac, :ph)`, { u: u.id, m: method, ip: req.ip?.slice(0, 60), d: deviceLabel(req.headers['user-agent'] || '').slice(0, 80),
    la: loc?.lat ?? null, lo: loc?.lng ?? null, ac: loc?.acc ?? null, ph: photo }).catch((e) => console.warn('[sign-in events]', e.message));
  await recordSignIn(u, req, ff.login_alerts, (await getPrefs(u.id)).signin_alert).catch((e) => console.warn('[devices]', e.message));
  res.json({ token: signToken({ ...u, session_id: sid }, req, ff.session_hours) });
}

r.get('/config', ah(async (req, res) => {
  const ff = await features();
  res.json({ googleClientId: ff.google_login ? process.env.GOOGLE_CLIENT_ID || null : null, visionOcr: !!process.env.GOOGLE_VISION_API_KEY,
    maintenance: ff.maintenance_mode ? ff.maintenance_message : null, singleSession: ff.single_session, maxFails: ff.max_failed_logins, lockMinutes: ff.lock_minutes,
    customerSignup: !!ff.customer_signup, faceLogin: !!ff.face_login });
}));

r.post('/login', loginLimiter, ah(async (req, res) => {
  const { email, password } = parse(z.object({ email: z.string().email().max(160), password: z.string().min(1).max(200) }), req.body);
  const u = await one(`SELECT id, email, password_hash, status, failed_logins, token_version, role_code,
                       locked_until,
                       CASE WHEN locked_until > SYSTIMESTAMP THEN 'Y' ELSE 'N' END AS locked
                       FROM users WHERE LOWER(email) = LOWER(:e)`, { e: email });
  const ff = await features();
  const MAX_FAILS = ff.max_failed_logins, LOCK_MIN = ff.lock_minutes;
  // Seconds left until a lock clears — the sign-in screen shows this as a live countdown.
  const lockLeft = (until) => Math.max(1, Math.ceil(((until ? new Date(until).getTime() : 0) - Date.now()) / 1000));
  const generic = new HttpError(401, 'Incorrect email or password');
  if (!u || !u.password_hash) { await bcrypt.compare(password, DUMMY_HASH); throw generic; }
  if (u.status !== 'ACTIVE') throw new HttpError(403, 'This account is disabled');
  if (u.locked === 'Y') throw new HttpError(423, `Account locked after ${MAX_FAILS} failed attempts. Try again in ${LOCK_MIN} minutes.`, { seconds: lockLeft(u.locked_until) });
  const ok = await bcrypt.compare(password, u.password_hash);
  if (!ok) {
    await exec(`UPDATE users SET failed_logins = failed_logins + 1,
                locked_until = CASE WHEN failed_logins + 1 >= :mx THEN SYSTIMESTAMP + NUMTODSINTERVAL(:lm, 'MINUTE') END
                WHERE id = :id`, { id: u.id, mx: MAX_FAILS, lm: LOCK_MIN });
    req.user = { id: u.id, email: u.email };
    await audit(req, 'LOGIN_FAILED', 'users', u.id);
    if (ff.login_alerts) await warnFailedLogin(u.id, Number(u.failed_logins) + 1, MAX_FAILS, LOCK_MIN, req).catch(() => {});
    if (Number(u.failed_logins) + 1 >= MAX_FAILS) throw new HttpError(423, `Account locked after ${MAX_FAILS} failed attempts. Try again in ${LOCK_MIN} minutes.`, { seconds: LOCK_MIN * 60 });
    throw generic;
  }
  await issue(req, res, u, 'PASSWORD');
}));

// Google Sign-In: the browser gets an ID token from Google; we verify it here.
// A staff account signs in only if an administrator already registered its e-mail. A visitor with no account
// gets a read-only CUSTOMER account created automatically from their verified Google profile — but only while
// customer sign-up is on. Either way the data is unchanged: Google just becomes another way in.
r.post('/google', loginLimiter, ah(async (req, res) => {
  const ff = await features();
  const clientId = ff.google_login ? process.env.GOOGLE_CLIENT_ID : null;
  if (!clientId) throw new HttpError(501, 'Google Sign-In is not configured (set GOOGLE_CLIENT_ID on the server)');
  const { credential } = parse(z.object({ credential: z.string().min(20) }), req.body);
  const client = new OAuth2Client(clientId);
  let payload;
  try {
    const ticket = await client.verifyIdToken({ idToken: credential, audience: clientId });
    payload = ticket.getPayload();
  } catch { throw new HttpError(401, 'Google sign-in could not be verified'); }
  if (!payload.email_verified) throw new HttpError(401, 'Google e-mail is not verified');
  let u = await one(`SELECT id, email, status, google_sub, token_version, role_code FROM users
                        WHERE google_sub = :s OR LOWER(email) = LOWER(:e) ORDER BY CASE WHEN google_sub = :s THEN 0 ELSE 1 END
                        FETCH FIRST 1 ROWS ONLY`, { s: payload.sub, e: payload.email });
  if (!u) {
    // No account for this Google e-mail: create a customer one on the spot (self-service), when allowed.
    if (!ff.customer_signup) throw new HttpError(403, `${payload.email} is not registered in RCCMS. Ask an administrator to add you.`);
    const ins = await exec(
      `INSERT INTO users (email, full_name, role_code, status, google_sub, must_change_password)
       VALUES (:e, :n, 'CUSTOMER', 'ACTIVE', :s, 'N') RETURNING id, token_version INTO :id, :tv`,
      { e: payload.email, n: (payload.name || payload.email).slice(0, 120), s: payload.sub,
        id: { dir: oracledb.BIND_OUT, type: oracledb.STRING, maxSize: 32 },
        tv: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER } });
    u = { id: ins.outBinds.id[0], email: payload.email, status: 'ACTIVE', google_sub: payload.sub, token_version: ins.outBinds.tv[0], role_code: 'CUSTOMER' };
    req.user = { id: u.id, email: u.email };
    await audit(req, 'SIGNUP_GOOGLE', 'users', u.id, null, { role: 'CUSTOMER' });
  }
  if (u.status !== 'ACTIVE') throw new HttpError(403, 'This account is disabled');
  if (u.google_sub && u.google_sub !== payload.sub) throw new HttpError(403, 'This account is linked to a different Google account');
  if (!u.google_sub) await exec(`UPDATE users SET google_sub = :s WHERE id = :id`, { s: payload.sub, id: u.id });
  // Pre-fill the profile photo from Google the first time (only when there is no avatar yet). Fire-and-forget
  // so it never slows the sign-in; the photo appears on the next load. The user can change or remove it later.
  importGoogleAvatar(u.id, payload.picture).catch(() => {});
  await issue(req, res, u, 'GOOGLE');
}));

// Download the user's Google profile picture into user_avatars, as if they had uploaded it. Best-effort:
// skipped if they already have an avatar, and any failure is swallowed so sign-in is never affected.
async function importGoogleAvatar(userId, pictureUrl) {
  try {
    if (!pictureUrl) return;
    if (await one('SELECT 1 ok FROM user_avatars WHERE user_id = :u', { u: userId })) return;
    const url = String(pictureUrl).replace(/=s\d+-c$/, '=s256-c'); // ask Google for a larger square crop
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 4000);
    let buf;
    try {
      const resp = await fetch(url, { signal: ctrl.signal, redirect: 'follow' });
      if (!resp.ok) return;
      buf = Buffer.from(await resp.arrayBuffer());
    } finally { clearTimeout(timer); }
    if (!buf?.length || buf.length > AVATAR_MAX) return;
    const mime = sniffMime(buf);
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime)) return;
    const token = crypto.randomBytes(24).toString('base64url');
    await exec(`MERGE INTO user_avatars a USING (SELECT :u owner_id FROM dual) x ON (a.user_id = x.owner_id)
                 WHEN MATCHED THEN UPDATE SET a.token = :t, a.mime_type = :m, a.content = :c, a.updated_at = SYSTIMESTAMP
                 WHEN NOT MATCHED THEN INSERT (user_id, token, mime_type, content) VALUES (x.owner_id, :t, :m, :c)`,
    { u: userId, t: token, m: mime, c: { val: buf, type: oracledb.BLOB } });
  } catch { /* the Google photo is optional — never block or fail sign-in */ }
}

// Self-service customer sign-up: anyone may create a read-only CUSTOMER account and is signed straight in.
// New accounts never have "photo at sign-in" on (users.login_photo defaults to 'N').
r.post('/signup', loginLimiter, ah(async (req, res) => {
  const ff = await features();
  if (!ff.customer_signup) throw new HttpError(403, 'Customer sign-up is turned off');
  const { full_name, email, password } = parse(z.object({
    full_name: z.string().trim().min(2).max(120),
    email: z.string().email().max(160),
    password: z.string().min(1).max(200),
  }), req.body);
  assertStrongPassword(password, { email, name: full_name });
  const exists = await one('SELECT id FROM users WHERE LOWER(email) = LOWER(:e)', { e: email });
  if (exists) throw new HttpError(409, 'An account with this e-mail already exists — try signing in instead.');
  const hash = await bcrypt.hash(password, 12);
  const ins = await exec(
    `INSERT INTO users (email, full_name, role_code, status, password_hash, must_change_password)
     VALUES (:e, :n, 'CUSTOMER', 'ACTIVE', :h, 'N') RETURNING id, token_version INTO :id, :tv`,
    { e: email, n: full_name, h: hash,
      id: { dir: oracledb.BIND_OUT, type: oracledb.STRING, maxSize: 32 },
      tv: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER } });
  const u = { id: ins.outBinds.id[0], email, role_code: 'CUSTOMER', token_version: ins.outBinds.tv[0] };
  await issue(req, res, u, 'SIGNUP');
}));

// ---------- Forgot password (one-time code by e-mail and/or Telegram) ----------
const RESET_TTL_S = 15 * 60;
const sixDigit = () => String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');

// Step 1: ask for a reset code. The reply is the same whether or not the account exists (no account probing).
r.post('/forgot', loginLimiter, ah(async (req, res) => {
  const { email } = parse(z.object({ email: z.string().email().max(160) }), req.body);
  const u = await one(`SELECT id, email, full_name FROM users WHERE LOWER(email) = LOWER(:e) AND status = 'ACTIVE'`, { e: email });
  if (!u) return res.json({ ok: true });
  const tg = await one(`SELECT tl.chat_id FROM telegram_links tl JOIN users usr ON usr.employee_id = tl.employee_id
                         WHERE usr.id = :u FETCH FIRST 1 ROWS ONLY`, { u: u.id });
  const canMail = mailerReady();
  if (!tg && !canMail) return res.json({ ok: true, noChannel: true });
  const code = sixDigit();
  const channel = tg && canMail ? 'BOTH' : tg ? 'TELEGRAM' : 'EMAIL';
  await exec(`UPDATE password_reset_codes SET used = 'Y' WHERE user_id = :u AND used = 'N'`, { u: u.id });
  await exec(`INSERT INTO password_reset_codes (user_id, code_hash, channel, expires_at)
              VALUES (:u, :h, :ch, SYSTIMESTAMP + NUMTODSINTERVAL(:ttl,'SECOND'))`,
    { u: u.id, h: sha256(code), ch: channel, ttl: RESET_TTL_S });
  req.user = { id: u.id, email: u.email };
  await audit(req, 'PASSWORD_RESET_REQUEST', 'users', u.id, null, { channel });
  const text = `RCCMS password reset code: ${code}\nIt expires in 15 minutes. If you did not request this, ignore this message.`;
  if (tg) import('../telegram/bot.js').then((b) => b.notifyUser(u.id, '🔑 Password reset code', `លេខកូដកំណត់ពាក្យសម្ងាត់ឡើងវិញ · Your reset code: ${code}\n(ផុតកំណត់ក្នុង ១៥ នាទី · expires in 15 min)`)).catch(() => {});
  if (canMail) sendMail({ to: u.email, subject: 'RCCMS password reset code', text }).catch((e) => console.warn('[reset mail]', e.message));
  res.json({ ok: true, sent: true, channel, emailMasked: maskEmail(u.email) });
}));

function maskEmail(e) {
  const [n, d] = String(e).split('@');
  if (!d) return e;
  return `${n.slice(0, 2)}${'•'.repeat(Math.max(1, n.length - 2))}@${d}`;
}

// Step 2: send the code with a new password.
r.post('/reset', loginLimiter, ah(async (req, res) => {
  const { email, code, next } = parse(z.object({
    email: z.string().email().max(160), code: z.string().regex(/^\d{6}$/), next: z.string().max(200),
  }), req.body);
  const u = await one(`SELECT id, email, full_name FROM users WHERE LOWER(email) = LOWER(:e) AND status = 'ACTIVE'`, { e: email });
  const invalid = new HttpError(400, 'The code is wrong or has expired. Please request a new one.');
  if (!u) throw invalid;
  const rec = await one(`SELECT id, code_hash, attempts FROM password_reset_codes
                          WHERE user_id = :u AND used = 'N' AND expires_at > SYSTIMESTAMP
                          ORDER BY created_at DESC FETCH FIRST 1 ROWS ONLY`, { u: u.id });
  if (!rec) throw invalid;
  if (Number(rec.attempts) >= 5) { await exec(`UPDATE password_reset_codes SET used = 'Y' WHERE id = :id`, { id: rec.id }); throw new HttpError(429, 'Too many wrong tries. Request a new code.'); }
  if (rec.code_hash !== sha256(code)) {
    await exec(`UPDATE password_reset_codes SET attempts = attempts + 1 WHERE id = :id`, { id: rec.id });
    throw invalid;
  }
  assertStrongPassword(next, { email: u.email, name: u.full_name });
  await exec(`UPDATE users SET password_hash = :h, token_version = token_version + 1, failed_logins = 0, locked_until = NULL, must_change_password = 'N' WHERE id = :id`,
    { h: await bcrypt.hash(next, 12), id: u.id });
  clearAuthCache();
  await exec(`UPDATE password_reset_codes SET used = 'Y' WHERE id = :id`, { id: rec.id });
  req.user = { id: u.id, email: u.email };
  await audit(req, 'PASSWORD_RESET', 'users', u.id);
  res.json({ ok: true });
}));

// Step 2 of a sign-in with "photo at sign-in": the photo (or "declined") with the one-time ticket.
r.post('/login/photo', loginLimiter, photoUpload.single('photo'), ah(async (req, res) => {
  const { ticket, declined, lat, lng, acc } = parse(z.object({ ticket: z.string().regex(/^[0-9a-f]{48}$/), declined: z.string().optional(),
    lat: z.coerce.number().min(-90).max(90).optional(), lng: z.coerce.number().min(-180).max(180).optional(), acc: z.coerce.number().min(0).max(100000).optional() }), req.body);
  const loc = Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng, acc: Number.isFinite(acc) ? Math.round(acc) : null } : null;
  const t = photoTickets.get(ticket);
  photoTickets.delete(ticket); // one use only
  if (!t || t.exp < Date.now() || t.ua !== (req.headers['user-agent'] || '')) throw new HttpError(401, 'The sign-in expired. Please sign in again.');
  const u = t.u;
  const flags = await one('SELECT login_photo_required, login_photo_mode FROM users WHERE id = :id', { id: u.id });
  const mode = flags?.login_photo_mode || 'both';
  const wantPhoto = mode === 'both' || mode === 'photo';
  const required = flags?.login_photo_required === 'Y';
  const { deviceLabel } = await import('../lib/devices.js');
  const { sendLoginPhoto } = await import('../telegram/bot.js');
  // Which sign-in of the day this is (today, Phnom Penh time).
  const nth = Number((await one(`SELECT COUNT(*) n FROM sign_in_events WHERE user_id = :u
                                  AND created_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Phnom_Penh') AT TIME ZONE 'Asia/Phnom_Penh'`, { u: u.id }))?.n || 0) + 1;
  const where = loc ? `📍 https://maps.google.com/?q=${loc.lat.toFixed(6)},${loc.lng.toFixed(6)}${loc.acc != null ? ` (±${loc.acc} m)` : ''}` : '📍 មិនបានអនុញ្ញាតទីតាំង · location not shared';
  const info = [`👤 ${u.email}`, `🕐 ${khTime()} · ចូលលើកទី ${nth} ថ្ងៃនេះ (sign-in #${nth} today)`, where, `💻 ${deviceLabel(req.headers['user-agent'] || '')}`, `🌐 IP ${req.ip}`, `🔑 ${t.method === 'GOOGLE' ? 'Google' : (req.body.lang === 'en' ? 'Password' : 'ពាក្យសម្ងាត់ត្រឹមត្រូវ')}`].join('\n');
  req.user = { id: u.id, email: u.email };
  let photo = null;
  if (wantPhoto && req.file && !declined) {
    const mime = sniffMime(req.file.buffer);
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime)) throw new HttpError(400, 'The photo must be an image');
    photo = { buffer: req.file.buffer, mime };
  }
  const ask = '\n\nតើនេះជាការចូលប្រើរបស់អ្នកមែនទេ? · Was this you?';
  let photoState = wantPhoto ? 'REFUSED' : 'NONE';
  if (wantPhoto && !photo) {
    // The person did not allow the camera. The owner is told either way; if they require it, nobody gets in.
    const blocked = required;
    await sendLoginPhoto(u.id, null, `📵 មានអ្នកវាយពាក្យសម្ងាត់ត្រូវ ប៉ុន្តែកាមេរ៉ាមិនដំណើរការ${blocked ? ' — ត្រូវបានរារាំងមិនឲ្យចូល' : ''}\nSomeone signed in but the camera did not run${blocked ? ' — blocked' : ''}.\n\n${info}${ask}`, loc).catch(() => false);
    await audit(req, 'LOGIN_PHOTO_REFUSED', 'users', u.id, null, { blocked, mode });
    if (blocked) { const e = new HttpError(403, 'This account needs a photo at sign-in. Allow the camera and try again.'); e.code = 'PHOTO_REQUIRED'; throw e; }
  } else if (!wantPhoto && required && !loc) {
    // "Location only" and it is required, but the place was not shared.
    await sendLoginPhoto(u.id, null, `📍 មានអ្នកចូល ប៉ុន្តែមិនបានចែករំលែកទីតាំង — ត្រូវបានរារាំង\nSomeone signed in without sharing their location — blocked.\n\n${info}${ask}`, null).catch(() => false);
    await audit(req, 'LOGIN_PHOTO_REFUSED', 'users', u.id, null, { blocked: true, mode });
    const e = new HttpError(403, 'This account needs your location at sign-in. Turn on location and try again.'); e.code = 'LOCATION_REQUIRED'; throw e;
  } else {
    // A photo and/or a place to report. Always let the owner know, with the Yes / Not-me buttons.
    const head = photo
      ? '🔐 មានអ្នកចូលគណនី RCCMS របស់អ្នក · Someone signed in to your account'
      : '📍 មានអ្នកចូលគណនី RCCMS របស់អ្នក (ទីតាំង) · Someone signed in to your account';
    const sent = await sendLoginPhoto(u.id, photo, `${head}\n${info}${ask}`, loc)
      .catch((e) => { console.warn('[login-photo]', e.message); return false; });
    // The photo itself is never stored on the server.
    if (photo) { await audit(req, sent ? 'LOGIN_PHOTO_SENT' : 'LOGIN_PHOTO_NOT_DELIVERED', 'users', u.id, null, loc ? { lat: loc.lat, lng: loc.lng, acc: loc.acc } : null); photoState = sent ? 'SENT' : 'NOT_SENT'; }
    else { await audit(req, 'LOGIN_PLACE_SENT', 'users', u.id, null, loc ? { lat: loc.lat, lng: loc.lng, acc: loc.acc } : null); photoState = 'NONE'; }
  }
  await issue(req, res, u, t.method, { photoDone: true, loc, photo: photoState });
}));

// The owner's own switch (Profile, or the shortcut in the user menu). Needs their Telegram linked.
r.get('/security-photo', requireAuth, ah(async (req, res) => {
  const [u, ff] = await Promise.all([
    one(`SELECT u.login_photo, u.login_photo_required, u.login_photo_mode,
           CASE WHEN COALESCE((SELECT chat_id FROM telegram_links WHERE employee_id = u.employee_id),
                              (SELECT chat_id FROM user_telegram_links WHERE user_id = u.id)) IS NULL THEN 'N' ELSE 'Y' END linked
           FROM users u WHERE u.id = :id`, { id: req.user.id }),
    features(),
  ]);
  res.json({ available: !!ff.login_photo, on: u.login_photo === 'Y', required: u.login_photo_required === 'Y', mode: u.login_photo_mode || 'both', telegram: u.linked === 'Y' });
}));
r.put('/security-photo', requireAuth, ah(async (req, res) => {
  const d = parse(z.object({ on: z.boolean(), required: z.boolean().default(false), mode: z.enum(['both', 'photo', 'location']).default('both') }), req.body);
  if (!(await features()).login_photo) throw new HttpError(403, 'The Super Admin has turned this off');
  const u = await one(`SELECT u.login_photo, u.login_photo_required, u.login_photo_mode,
       COALESCE((SELECT chat_id FROM telegram_links WHERE employee_id = u.employee_id),
                (SELECT chat_id FROM user_telegram_links WHERE user_id = u.id)) chat_id
       FROM users u WHERE u.id = :id`, { id: req.user.id });
  if (d.on && !u.chat_id) throw new HttpError(400, 'Link your Telegram first — the alerts are sent there');
  await exec('UPDATE users SET login_photo = :o, login_photo_required = :r, login_photo_mode = :m WHERE id = :id',
    { o: d.on ? 'Y' : 'N', r: d.on && d.required ? 'Y' : 'N', m: d.mode, id: req.user.id });
  await audit(req, 'SECURITY_PHOTO_UPDATE', 'users', req.user.id, { on: u.login_photo, required: u.login_photo_required, mode: u.login_photo_mode }, d);
  if (u.chat_id) {
    const what = d.mode === 'location' ? 'ទីតាំង · location' : d.mode === 'photo' ? 'រូបមុខ · photo' : 'រូបមុខ និងទីតាំង · photo & location';
    const { sayToEmployee } = await import('../telegram/bot.js');
    sayToEmployee(u.chat_id, d.on ? `🛡 បានបើកការការពារពេលចូល (${what})${d.required ? ' — តម្រូវ' : ''}៖ រាល់ពេលមានអ្នកចូលគណនីរបស់អ្នក ព័ត៌មាននឹងផ្ញើមកទីនេះ។\nSign-in protection is on.` : '✅ បានបិទការការពារពេលចូល · Sign-in protection is off.').catch(() => {});
  }
  res.json({ ok: true, on: d.on, required: d.on && d.required, mode: d.mode });
}));

// ---------- Telegram linking for NON-employee accounts (self-signup customers) ----------
// Staff link through /me/telegram (employee-keyed); this pair is user-keyed so every role can turn on
// Sign-in protection. Chat resolution (bot.js) COALESCEs telegram_links and user_telegram_links.
r.get('/user-telegram', requireAuth, ah(async (req, res) => {
  const { botInfo } = await import('../telegram/bot.js');
  const [link, bot] = await Promise.all([
    one('SELECT tg_username, linked_at FROM user_telegram_links WHERE user_id = :u', { u: req.user.id }),
    botInfo().catch(() => null),
  ]);
  res.json({ linked: !!link, tg_username: link?.tg_username || null, linked_at: link?.linked_at || null, bot: bot?.username || null });
}));
r.post('/user-telegram/link', requireAuth, ah(async (req, res) => {
  const { botInfo } = await import('../telegram/bot.js');
  const bot = await botInfo().catch(() => null);
  if (!bot) throw new HttpError(400, 'The Telegram bot is not set up on the server yet');
  const code = randomToken(18);
  await tx(async (db) => {
    await db.exec('DELETE FROM user_telegram_codes WHERE user_id = :u OR expires_at < SYSTIMESTAMP', { u: req.user.id });
    await db.exec(`INSERT INTO user_telegram_codes (code_hash, user_id, expires_at) VALUES (:h, :u, SYSTIMESTAMP + INTERVAL '15' MINUTE)`, { h: sha256(code), u: req.user.id });
  });
  res.json({ url: `https://t.me/${bot.username}?start=${code}`, bot: bot.username, expires_in: 900 });
}));
r.delete('/user-telegram', requireAuth, ah(async (req, res) => {
  const link = await one('SELECT chat_id FROM user_telegram_links WHERE user_id = :u', { u: req.user.id });
  await tx(async (db) => {
    await db.exec('DELETE FROM user_telegram_links WHERE user_id = :u', { u: req.user.id });
    // If no Telegram remains, Sign-in protection can no longer deliver — turn it off so it is not silently broken.
    await db.exec(`UPDATE users SET login_photo = 'N' WHERE id = :u`, { u: req.user.id });
    await audit(req, 'USER_TELEGRAM_UNLINK', 'users', req.user.id, null, null, db);
  });
  if (link) { const { sayToEmployee } = await import('../telegram/bot.js'); sayToEmployee(link.chat_id, '🔓 Telegram ត្រូវបានផ្ដាច់ពីគណនី RCCMS · Unlinked.').catch(() => {}); }
  res.json({ ok: true });
}));

// ---------- Face Login (public: sign in with your face) ----------
// Step 1: a short-lived signed challenge. The e-mail is optional (face identify needs none).
r.post('/face/challenge', loginLimiter, ah(async (req, res) => {
  const { email } = parse(z.object({ email: z.string().email().max(160).optional() }), req.body);
  if (!(await features()).face_login) throw new HttpError(403, 'Face Login is turned off');
  res.json({ challenge: faceSign(email), ttl: FACE_TTL / 1000 });
}));
// Step 2 (no e-mail): identify the face among everyone who enrolled, then sign that person in. Sign-in
// protection, if the owner turned it on, still runs on top (issue() handles it).
r.post('/face/identify', loginLimiter, ah(async (req, res) => {
  const { challenge, embedding } = parse(z.object({ challenge: z.string().max(500), embedding: embSchema }), req.body);
  if (!(await features()).face_login) throw new HttpError(403, 'Face Login is turned off');
  const fail = new HttpError(401, 'Face not recognized. Use your password, or try again in better light.');
  if (!faceOpen(challenge)) throw new HttpError(400, 'This face check expired. Please try again.');
  const rows = await query(`SELECT u.id, u.email, u.status, u.token_version, u.role_code, f.template
                              FROM user_face_profiles f JOIN users u ON u.id = f.user_id
                             WHERE f.enabled = 'Y' AND u.status = 'ACTIVE'`);
  let best = { score: 0, u: null };
  for (const row of rows) {
    const s = bestCosine(embedding, row.template);
    if (s > best.score) best = { score: s, u: { id: row.id, email: row.email, status: row.status, token_version: row.token_version, role_code: row.role_code } };
  }
  if (!best.u || best.score < FACE_IDENTIFY_MIN) throw fail;
  const u = best.u;
  await exec(`UPDATE user_face_profiles SET last_used_at = SYSTIMESTAMP WHERE user_id = :u`, { u: u.id }).catch(() => {});
  await issue(req, res, u, 'FACE');
}));
// Step 2 (e-mail known): verify a single account's face.
r.post('/face/verify', loginLimiter, ah(async (req, res) => {
  const { email, challenge, embedding } = parse(z.object({
    email: z.string().email().max(160), challenge: z.string().max(500), embedding: embSchema }), req.body);
  if (!(await features()).face_login) throw new HttpError(403, 'Face Login is turned off');
  const fail = new HttpError(401, 'Face not recognized. Use your password, or try again in better light.');
  if (!faceCheck(challenge, email)) throw new HttpError(400, 'This face check expired. Please try again.');
  const u = await one(`SELECT id, email, status, token_version, role_code FROM users WHERE LOWER(email) = LOWER(:e)`, { e: email });
  if (!u) throw fail;
  if (u.status !== 'ACTIVE') throw new HttpError(403, 'This account is disabled');
  const prof = await one(`SELECT template, enabled FROM user_face_profiles WHERE user_id = :u`, { u: u.id });
  if (!prof || prof.enabled !== 'Y' || !prof.template) throw fail;
  const best = bestCosine(embedding, prof.template);
  if (best < FACE_MATCH_MIN) {
    req.user = { id: u.id, email: u.email };
    await audit(req, 'LOGIN_FACE_FAILED', 'users', u.id, null, { score: Number(best.toFixed(3)) }).catch(() => {});
    throw fail;
  }
  await exec(`UPDATE user_face_profiles SET last_used_at = SYSTIMESTAMP WHERE user_id = :u`, { u: u.id }).catch(() => {});
  await issue(req, res, u, 'FACE');
}));

// ---------- Face Login: the owner's own enrollment (every role may turn it on) ----------
r.get('/face', requireAuth, ah(async (req, res) => {
  const [p, ff] = await Promise.all([
    one(`SELECT samples, enabled, updated_at, last_used_at FROM user_face_profiles WHERE user_id = :u`, { u: req.user.id }),
    features(),
  ]);
  res.json({ available: !!ff.face_login, enrolled: !!p, enabled: p?.enabled === 'Y', samples: Number(p?.samples || 0),
    updated_at: p?.updated_at || null, last_used_at: p?.last_used_at || null });
}));
// ---------- Face Login passcode: a short NUMERIC PIN (like a phone), separate from the account password ----------
const PIN_RE = /^\d{4,6}$/;
r.get('/pin', requireAuth, ah(async (req, res) => {
  const u = await one('SELECT pin_hash FROM users WHERE id = :id', { id: req.user.id });
  res.json({ hasPin: !!u?.pin_hash });
}));
// Create or change the passcode. First time: just set it (you are signed in). To change: give the current
// passcode, or the account password as a fallback if you forgot the passcode.
r.post('/pin', requireAuth, ah(async (req, res) => {
  const { pin, current, password } = parse(z.object({ pin: z.string().min(1).max(12), current: z.string().max(12).optional(), password: z.string().max(200).optional() }), req.body);
  if (!PIN_RE.test(pin)) throw new HttpError(400, 'The passcode must be 4 to 6 digits');
  const u = await one('SELECT pin_hash, password_hash FROM users WHERE id = :id', { id: req.user.id });
  if (u?.pin_hash) {
    const okCur = current && await bcrypt.compare(current, u.pin_hash);
    const okPw = password && u.password_hash && await bcrypt.compare(password, u.password_hash);
    if (!okCur && !okPw) throw new HttpError(401, 'Your current passcode is incorrect');
  }
  await exec('UPDATE users SET pin_hash = :h WHERE id = :id', { h: await bcrypt.hash(pin, 12), id: req.user.id });
  await audit(req, u?.pin_hash ? 'CHANGE_PIN' : 'SET_PIN', 'users', req.user.id);
  res.json({ ok: true, hasPin: true });
}));
r.post('/pin/verify', requireAuth, ah(async (req, res) => {
  const { pin } = parse(z.object({ pin: z.string().min(1).max(12) }), req.body);
  const u = await one('SELECT pin_hash FROM users WHERE id = :id', { id: req.user.id });
  if (!u?.pin_hash) { const e = new HttpError(400, 'Create a passcode first'); e.code = 'NO_PIN'; throw e; }
  if (!(await bcrypt.compare(pin, u.pin_hash))) throw new HttpError(401, 'Passcode is incorrect');
  res.json({ ok: true });
}));
r.post('/face/register', requireAuth, ah(async (req, res) => {
  if (!(await features()).face_login) throw new HttpError(403, 'The Super Admin has turned Face Login off');
  const { embeddings, pin } = parse(z.object({ embeddings: z.array(embSchema).min(1).max(5), pin: z.string().min(1).max(12) }), req.body);
  // Face Login is gated by the numeric passcode (like a phone passcode behind Face ID).
  const acc = await one('SELECT pin_hash FROM users WHERE id = :id', { id: req.user.id });
  if (!acc?.pin_hash) { const e = new HttpError(400, 'Create a passcode first'); e.code = 'NO_PIN'; throw e; }
  if (!(await bcrypt.compare(pin, acc.pin_hash))) throw new HttpError(401, 'Passcode is incorrect');
  const dim = embeddings[0].length;
  if (embeddings.some((e) => e.length !== dim)) throw new HttpError(400, 'The face samples do not match — please capture again');
  const template = sealField(JSON.stringify({ v: 1, dim, samples: embeddings }));
  await tx(async (db) => {
    await db.exec(`DELETE FROM user_face_profiles WHERE user_id = :u`, { u: req.user.id });
    await db.exec(`INSERT INTO user_face_profiles (user_id, template, samples, enabled) VALUES (:u, :t, :n, 'Y')`,
      { u: req.user.id, t: template, n: embeddings.length });
  });
  await audit(req, 'FACE_REGISTER', 'users', req.user.id, null, { samples: embeddings.length });
  res.json({ ok: true, enrolled: true, enabled: true, samples: embeddings.length });
}));
r.put('/face', requireAuth, ah(async (req, res) => {
  const { enabled } = parse(z.object({ enabled: z.boolean() }), req.body);
  const p = await one(`SELECT user_id FROM user_face_profiles WHERE user_id = :u`, { u: req.user.id });
  if (!p) throw new HttpError(400, 'Set up Face Login first');
  await exec(`UPDATE user_face_profiles SET enabled = :e, updated_at = SYSTIMESTAMP WHERE user_id = :u`, { e: enabled ? 'Y' : 'N', u: req.user.id });
  await audit(req, 'FACE_TOGGLE', 'users', req.user.id, null, { enabled });
  res.json({ ok: true, enabled });
}));
r.delete('/face', requireAuth, ah(async (req, res) => {
  await exec(`DELETE FROM user_face_profiles WHERE user_id = :u`, { u: req.user.id });
  await audit(req, 'FACE_DELETE', 'users', req.user.id);
  res.json({ ok: true, enrolled: false });
}));

// Link / unlink a Google account to the signed-in account (each person does it for themselves).
r.get('/google-link', requireAuth, ah(async (req, res) => {
  const ff = await features();
  const u = await one('SELECT google_sub, password_hash, email FROM users WHERE id = :id', { id: req.user.id });
  res.json({ available: !!(ff.google_login && process.env.GOOGLE_CLIENT_ID), clientId: ff.google_login ? process.env.GOOGLE_CLIENT_ID || null : null,
    linked: !!u.google_sub, has_password: !!u.password_hash, email: u.email });
}));
r.post('/google-link', requireAuth, ah(async (req, res) => {
  const clientId = (await features()).google_login ? process.env.GOOGLE_CLIENT_ID : null;
  if (!clientId) throw new HttpError(501, 'Google Sign-In is not configured (set GOOGLE_CLIENT_ID on the server)');
  const { credential } = parse(z.object({ credential: z.string().min(20) }), req.body);
  let payload;
  try {
    const ticket = await new OAuth2Client(clientId).verifyIdToken({ idToken: credential, audience: clientId });
    payload = ticket.getPayload();
  } catch { throw new HttpError(401, 'Google sign-in could not be verified'); }
  if (!payload.email_verified) throw new HttpError(401, 'That Google e-mail is not verified');
  if (await one('SELECT 1 ok FROM users WHERE google_sub = :s AND id <> :id', { s: payload.sub, id: req.user.id }))
    throw new HttpError(409, 'That Google account is already linked to another RCCMS account');
  await exec('UPDATE users SET google_sub = :s WHERE id = :id', { s: payload.sub, id: req.user.id });
  await audit(req, 'GOOGLE_LINK', 'users', req.user.id, null, { google_email: payload.email });
  res.json({ ok: true, linked: true, google_email: payload.email });
}));
r.delete('/google-link', requireAuth, ah(async (req, res) => {
  const u = await one('SELECT password_hash, google_sub FROM users WHERE id = :id', { id: req.user.id });
  if (!u.google_sub) return res.json({ ok: true, linked: false });
  if (!u.password_hash) throw new HttpError(400, 'Set a password first — otherwise you could not sign in');
  await exec('UPDATE users SET google_sub = NULL WHERE id = :id', { id: req.user.id });
  await audit(req, 'GOOGLE_UNLINK', 'users', req.user.id);
  res.json({ ok: true, linked: false });
}));

r.get('/me', requireAuth, ah(async (req, res) => {
  res.json({ user: req.user, permissions: permissionsFor(req.user.role) });
}));

r.post('/logout-all', requireAuth, ah(async (req, res) => {
  await exec(`UPDATE users SET token_version = token_version + 1 WHERE id = :id`, { id: req.user.id });
  clearAuthCache();
  await audit(req, 'LOGOUT_ALL', 'users', req.user.id);
  res.json({ ok: true });
}));

// Change my own sign-in e-mail (the company can change addresses later without an administrator).
// Needs the current password; signs out every other device; a Google link made for the old address is removed.
r.post('/change-email', requireAuth, ah(async (req, res) => {
  const { email, password } = parse(z.object({ email: z.string().trim().email().max(160).transform((s) => s.toLowerCase()), password: z.string().max(200).optional() }), req.body);
  const u = await one('SELECT email, password_hash, google_sub FROM users WHERE id = :id', { id: req.user.id });
  if (!u.password_hash) throw new HttpError(400, 'This account signs in with Google only; ask an administrator to change its e-mail');
  if (!(await bcrypt.compare(password || '', u.password_hash))) throw new HttpError(400, 'Current password is incorrect');
  if (email === u.email.toLowerCase()) throw new HttpError(400, 'That is already your e-mail');
  if (await one('SELECT 1 ok FROM users WHERE LOWER(email) = :e AND id <> :id', { e: email, id: req.user.id })) throw new HttpError(409, 'Another account already uses this e-mail');
  await exec('UPDATE users SET email = :e, google_sub = NULL, token_version = token_version + 1 WHERE id = :id', { e: email, id: req.user.id });
  clearAuthCache();
  await audit(req, 'CHANGE_EMAIL', 'users', req.user.id, { email: u.email, google_linked: !!u.google_sub }, { email });
  const fresh = await one('SELECT id, token_version, session_id FROM users WHERE id = :id', { id: req.user.id });
  res.json({ ok: true, email, token: signToken(fresh, req, (await features()).session_hours) });
}));

r.post('/change-password', requireAuth, ah(async (req, res) => {
  const { current, next } = parse(z.object({
    current: z.string().optional(),
    next: z.string().max(200),
  }), req.body);
  const u = await one(`SELECT email, full_name, password_hash FROM users WHERE id = :id`, { id: req.user.id });
  if (u.password_hash && !(await bcrypt.compare(current || '', u.password_hash))) throw new HttpError(400, 'Current password is incorrect');
  assertStrongPassword(next, { email: u.email, name: u.full_name });
  if (u.password_hash && await bcrypt.compare(next, u.password_hash)) throw new HttpError(400, 'The new password must be different from the current one');
  await exec(`UPDATE users SET password_hash = :h, token_version = token_version + 1, must_change_password = 'N' WHERE id = :id`,
    { h: await bcrypt.hash(next, 12), id: req.user.id });
  clearAuthCache();
  await audit(req, 'CHANGE_PASSWORD', 'users', req.user.id);
  const fresh = await one(`SELECT id, token_version, session_id FROM users WHERE id = :id`, { id: req.user.id });
  res.json({ token: signToken(fresh, req, (await features()).session_hours) });
}));

r.put('/language', requireAuth, ah(async (req, res) => {
  const { language } = parse(z.object({ language: z.enum(['km', 'en']) }), req.body);
  await exec(`UPDATE users SET language = :l WHERE id = :id`, { l: language, id: req.user.id });
  res.json({ ok: true });
}));

// ---------- My profile (every signed-in user edits only their own) ----------
r.put('/profile', requireAuth, ah(async (req, res) => {
  const d = parse(z.object({
    full_name: z.string().trim().min(2, 'At least 2 characters').max(160)
      .regex(/^[\x20-\x7E\u00C0-\u024F]+$/, 'Write the name in Latin letters here; the Khmer name has its own field'),
    name_km: z.string().trim().max(120).optional().nullable(),
    phone: z.string().trim().max(30).regex(/^[0-9+()\s-]*$/, 'Digits, spaces, + ( ) - only').optional().nullable(),
    // A personal Bakong account ID (name@bank) powers the user's own receive QR. Empty clears it.
    bakong_id: z.string().trim().max(300).refine((v) => !v || BAKONG_ID.test(v), 'Enter a Bakong ID like sok_dara@aclb').optional().nullable(),
  }), req.body);
  const old = await one('SELECT full_name, name_km, phone, bakong_id FROM users WHERE id = :id', { id: req.user.id });
  // bakong_id omitted → leave it unchanged; sent empty → clear it; sent → store it lower-cased.
  const bakong = d.bakong_id === undefined ? (old.bakong_id || null) : (d.bakong_id ? d.bakong_id.toLowerCase() : null);
  await exec('UPDATE users SET full_name = :n, name_km = :k, phone = :p, bakong_id = :b WHERE id = :id',
    { n: d.full_name, k: d.name_km || null, p: d.phone || null, b: bakong, id: req.user.id });
  clearAuthCache(); // the cached session row holds the name/bakong shown across the app — refresh it now
  await audit(req, 'PROFILE_UPDATE', 'users', req.user.id, old, d);
  res.json({ ok: true });
}));

const AVATAR_MAX = 2 * 1024 * 1024;
const avatarUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: AVATAR_MAX, files: 1 } });
r.post('/avatar', requireAuth, avatarUpload.single('file'), ah(async (req, res) => {
  if (!req.file) throw new HttpError(400, 'Choose a photo');
  const mime = sniffMime(req.file.buffer);
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime)) throw new HttpError(400, 'Use a JPG, PNG or WebP photo');
  const token = crypto.randomBytes(24).toString('base64url');
  await exec(`MERGE INTO user_avatars a USING (SELECT :u owner_id FROM dual) x ON (a.user_id = x.owner_id)
               WHEN MATCHED THEN UPDATE SET a.token = :t, a.mime_type = :m, a.content = :c, a.updated_at = SYSTIMESTAMP
               WHEN NOT MATCHED THEN INSERT (user_id, token, mime_type, content) VALUES (x.owner_id, :t, :m, :c)`,
  { u: req.user.id, t: token, m: mime, c: { val: req.file.buffer, type: oracledb.BLOB } });
  await audit(req, 'AVATAR_UPDATE', 'users', req.user.id, null, { bytes: req.file.size, mime });
  clearAuthCache(); // so the very next /auth/me returns the new photo, not the 5s-cached row
  res.json({ ok: true, photo: `/api/public/avatar/${token}` });
}));
r.delete('/avatar', requireAuth, ah(async (req, res) => {
  await tx(async (db) => {
    await trash(db, req, { table: 'user_avatars', where: 'user_id = :u', binds: { u: req.user.id } }, { label: `Profile photo: ${req.user.email}`, recordId: req.user.id });
    await audit(req, 'AVATAR_REMOVE', 'users', req.user.id, null, null, db);
  });
  clearAuthCache(); // the removed photo must disappear on the next /auth/me, not linger 5s
  res.json({ ok: true });
}));

// ---------- My signature (a transparent PNG the user draws once and reuses on documents) ----------
const SIGN_MAX = 400 * 1024; // the data URL of a drawn PNG is small; cap it generously
r.get('/signature', requireAuth, ah(async (req, res) => {
  const row = await one('SELECT image FROM user_signatures WHERE user_id = :u', { u: req.user.id });
  res.json({ image: row?.image || null });
}));
r.put('/signature', requireAuth, ah(async (req, res) => {
  const { image } = parse(z.object({ image: z.string().max(SIGN_MAX) }), req.body);
  if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(image)) throw new HttpError(400, 'The signature must be a PNG image');
  await exec(`MERGE INTO user_signatures s USING (SELECT :u owner_id FROM dual) x ON (s.user_id = x.owner_id)
               WHEN MATCHED THEN UPDATE SET s.image = :img, s.updated_at = SYSTIMESTAMP
               WHEN NOT MATCHED THEN INSERT (user_id, image) VALUES (x.owner_id, :img)`,
  { u: req.user.id, img: image });
  await audit(req, 'SIGNATURE_UPDATE', 'users', req.user.id, null, { bytes: image.length });
  res.json({ ok: true });
}));
r.delete('/signature', requireAuth, ah(async (req, res) => {
  await exec('DELETE FROM user_signatures WHERE user_id = :u', { u: req.user.id });
  await audit(req, 'SIGNATURE_REMOVE', 'users', req.user.id);
  res.json({ ok: true });
}));

export default r;
