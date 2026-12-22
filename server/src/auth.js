import jwt from 'jsonwebtoken';
import { one } from './db.js';
import { can, scopeOf } from './lib/permissions.js';
import { HttpError, forbidden, audit } from './lib/util.js';
import { deviceClaim } from './lib/devices.js';
import { features } from './lib/features.js';

const SECRET = () => {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 32) throw new Error('JWT_SECRET must be set (32+ chars)');
  return s;
};

/** A session token, bound to the device (browser) that signed in: it is refused from any other device. */
export function signToken(user, req, hours = 8) {
  // s = the account's current session (one device per account); d = this device.
  return jwt.sign({ sub: user.id, v: user.token_version, d: deviceClaim(req), s: user.session_id || null }, SECRET(), {
    expiresIn: process.env.JWT_EXPIRES || `${hours}h`, issuer: 'rccms',
  });
}

/** Error with a machine-readable reason the app turns into a pop-up message. */
const kick = (code, message) => { const e = new HttpError(401, message); e.code = code; return e; };

/** Every request re-reads the user so disabled accounts and role changes apply immediately. */
// requireAuth loads the signed-in user from the DB on every request. Against the EU database that is a
// ~300 ms round-trip added to each call, which makes rapid navigation feel sluggish. Cache the row for a
// few seconds per token so a burst of requests shares one lookup. The window is deliberately tiny: a
// revoked token (logout-everywhere, password change, single-session kick, disabled account) keeps working
// for at most AUTH_CACHE_MS after the change, then the next request re-reads the DB and is refused.
const authRowCache = new Map(); // token -> { u, exp }
const AUTH_CACHE_MS = 5000;
export function clearAuthCache() { authRowCache.clear(); }

export async function requireAuth(req, res, next) {
  try {
    const h = req.headers.authorization || '';
    const token = h.startsWith('Bearer ') ? h.slice(7) : null;
    if (!token) throw new HttpError(401, 'Not signed in');
    let payload;
    try { payload = jwt.verify(token, SECRET(), { issuer: 'rccms' }); }
    catch { throw new HttpError(401, 'Session expired, please sign in again'); }
    const now = Date.now();
    const hit = authRowCache.get(token);
    let u;
    if (hit && hit.exp > now) { u = hit.u; }
    else {
      u = await one(
        `SELECT u.id, u.email, u.full_name, NVL(u.name_km, e.name_km) name_km, NVL(u.phone, e.phone) phone, u.role_code, u.employee_id, u.status, u.token_version, u.language, u.must_change_password, u.session_id,
                NVL(u.bakong_id, e.bakong_id) bakong_id,
                e.emp_code, e.photo_url, av.token avatar_token,
                (SELECT MAX(c.id) FROM crews c WHERE c.foreman_id = u.employee_id AND c.status = 'ACTIVE') AS crew_id
           FROM users u LEFT JOIN employees e ON e.id = u.employee_id LEFT JOIN user_avatars av ON av.user_id = u.id WHERE u.id = :id`, { id: payload.sub });
      if (authRowCache.size > 2000) authRowCache.clear();
      if (u) authRowCache.set(token, { u, exp: now + AUTH_CACHE_MS });
    }
    if (!u || u.status !== 'ACTIVE' || Number(u.token_version) !== Number(payload.v)) {
      throw new HttpError(401, 'Session is no longer valid');
    }
    // A token copied to another browser / device is refused, and the attempt is logged.
    const ff = await features();
    // A token copied to another browser / device is refused, and the attempt is logged.
    if (ff.device_binding && (!payload.d || payload.d !== deviceClaim(req))) {
      req.user = { id: u.id, email: u.email };
      await audit(req, 'SESSION_DEVICE_MISMATCH', 'users', u.id).catch(() => {});
      req.user = null;
      throw kick('DEVICE', 'This session belongs to another device. Please sign in again.');
    }
    // One device per account: signing in somewhere else ended this session.
    if (ff.single_session && u.session_id && payload.s !== u.session_id) {
      throw kick('OTHER_DEVICE', 'Your account was signed in on another device, so this one was signed out.');
    }
    if (ff.maintenance_mode && u.role_code !== 'SUPER_ADMIN') {
      const e = new HttpError(503, ff.maintenance_message); e.code = 'MAINTENANCE'; throw e;
    }
    req.user = { id: u.id, email: u.email, name: u.full_name, role: u.role_code, employeeId: u.employee_id,
      empCode: u.emp_code, photo: u.avatar_token ? `/api/public/avatar/${u.avatar_token}` : u.photo_url, hasAvatar: !!u.avatar_token,
      nameKm: u.name_km, phone: u.phone, language: u.language, ownOnly: scopeOf(u.role_code) === 'OWN_PROJECTS',
      bakong: u.bakong_id || null,
      leadsCrew: u.crew_id || null, mustChangePassword: u.must_change_password === 'Y' };
    next();
  } catch (e) { next(e); }
}

/** Route guard: allow(module, action) */
export const allow = (module, action = 'view') => (req, res, next) => {
  if (!req.user || !can(req.user.role, module, action)) return next(forbidden());
  next();
};
export const allowRoles = (...roles) => (req, res, next) => {
  if (!req.user || !roles.includes(req.user.role)) return next(forbidden());
  next();
};
