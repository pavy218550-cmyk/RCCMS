import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import multer from 'multer';
import { z } from 'zod';
import { query, one, tx, exec, oracledb } from '../db.js';
import { trash } from '../lib/trash.js';
import { sniffMime } from './documents.js';
import { allow, clearAuthCache } from '../auth.js';
import { MODULES, ALL_KEYS, SYSTEM_ROLES, defaultKeys, loadPermissions, can } from '../lib/permissions.js';
import { features } from '../lib/features.js';
import { ah, parse, bad, notFound, conflict, forbidden, audit, clearSettingsCache, getSettings, todayKH, assertStrongPassword } from '../lib/util.js';
import { optId, date } from '../lib/schemas.js';

const isSA = (req) => req.user.role === 'SUPER_ADMIN';
const holds = (req, key) => { const [m, a] = key.split('.'); return can(req.user.role, m, a); };

// ---------------- Users & permissions ----------------
export const users = Router();
users.use(allow('users'));

users.get('/', ah(async (req, res) => {
  res.json({ rows: await query(`
    SELECT u.id, u.email, u.full_name, u.role_code, r.name_en AS role_name, r.name_km AS role_name_km, u.employee_id, e.emp_code, e.name_en AS employee_name,
           u.status, CASE WHEN u.google_sub IS NOT NULL THEN 'Y' ELSE 'N' END AS google_linked,
           CASE WHEN u.password_hash IS NOT NULL THEN 'Y' ELSE 'N' END AS has_password,
           CASE WHEN u.locked_until > SYSTIMESTAMP THEN 'Y' ELSE 'N' END AS locked, u.last_login_at, u.created_at
      FROM users u JOIN roles r ON r.code = u.role_code LEFT JOIN employees e ON e.id = u.employee_id ORDER BY r.sort_order, u.full_name`) });
}));

// ---------------- Roles & permission matrix ----------------
const ROLE_SELECT = `SELECT r.code, r.name_en, r.name_km, r.description_en, r.description_km, r.data_scope, r.color, r.is_system, r.sort_order,
                            (SELECT COUNT(*) FROM users u WHERE u.role_code = r.code AND u.status = 'ACTIVE') AS user_count
                       FROM roles r`;

users.get('/roles', ah(async (req, res) => {
  const [roles, perms] = await Promise.all([query(`${ROLE_SELECT} ORDER BY r.sort_order, r.code`), query('SELECT role_code, perm_key FROM role_permissions')]);
  const matrix = Object.fromEntries(roles.map((r) => [r.code, r.code === 'SUPER_ADMIN' ? ALL_KEYS : perms.filter((p) => p.role_code === r.code).map((p) => p.perm_key)]));
  const defaults = Object.fromEntries(SYSTEM_ROLES.map((c) => [c, c === 'SUPER_ADMIN' ? ALL_KEYS : defaultKeys(c)]));
  res.json({ roles, modules: MODULES, matrix, defaults });
}));

const roleSchema = z.object({
  name_en: z.string().trim().min(2).max(60),
  name_km: z.string().trim().min(1).max(120),
  description_en: z.string().trim().max(300).optional().nullable(),
  description_km: z.string().trim().max(600).optional().nullable(),
  data_scope: z.enum(['ALL', 'OWN_PROJECTS']).default('ALL'),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#2563eb'),
});

users.post('/roles', allow('users', 'roles'), ah(async (req, res) => {
  const d = parse(roleSchema.extend({
    code: z.string().trim().toUpperCase().regex(/^[A-Z][A-Z0-9_]{2,29}$/, 'Use 3–30 letters, digits or _ (e.g. SITE_ENGINEER)'),
    copy_from: z.string().max(30).optional().nullable(),
  }), req.body);
  await tx(async (db) => {
    if (await db.one('SELECT 1 ok FROM roles WHERE code = :c', { c: d.code })) throw conflict('A role with this code already exists');
    const max = await db.one('SELECT NVL(MAX(sort_order),0) + 1 n FROM roles');
    await db.exec(`INSERT INTO roles (code, name_en, name_km, description_en, description_km, data_scope, color, is_system, perms_initialized, sort_order)
                   VALUES (:c, :ne, :nk, :de, :dk, :sc, :co, 'N', 'Y', :so)`,
    { c: d.code, ne: d.name_en, nk: d.name_km, de: d.description_en || null, dk: d.description_km || null, sc: d.data_scope, co: d.color, so: max.n });
    let keys = ['dashboard.view'];
    if (d.copy_from === 'SUPER_ADMIN') keys = ALL_KEYS;
    else if (d.copy_from) keys = (await db.query('SELECT perm_key FROM role_permissions WHERE role_code = :r', { r: d.copy_from })).map((x) => x.perm_key);
    // A non-Super-Admin can only hand out permissions they hold themselves.
    if (!isSA(req)) keys = keys.filter((k) => holds(req, k));
    for (const k of keys) await db.exec('INSERT INTO role_permissions (role_code, perm_key) VALUES (:r, :k)', { r: d.code, k });
    await audit(req, 'ROLE_CREATE', 'roles', d.code, null, { ...d, permissions: keys.length }, db);
  });
  await loadPermissions();
  res.status(201).json({ ok: true, code: d.code });
}));

users.put('/roles/:code', allow('users', 'roles'), ah(async (req, res) => {
  const d = parse(roleSchema.partial(), req.body);
  if (req.params.code === 'SUPER_ADMIN' && d.data_scope && d.data_scope !== 'ALL') throw bad('Super Admin always sees all data');
  if (!isSA(req) && req.params.code === 'SUPER_ADMIN') throw forbidden('Only a Super Admin can change the Super Admin role');
  if (!isSA(req) && req.params.code === req.user.role && d.data_scope) throw forbidden('You cannot change the data scope of your own role');
  await tx(async (db) => {
    const old = await db.one('SELECT * FROM roles WHERE code = :c FOR UPDATE', { c: req.params.code });
    if (!old) throw notFound();
    const cols = Object.keys(d).filter((k) => d[k] !== undefined);
    if (!cols.length) return;
    await db.exec(`UPDATE roles SET ${cols.map((k) => `${k} = :${k}`).join(', ')} WHERE code = :code`, { ...Object.fromEntries(cols.map((k) => [k, d[k]])), code: old.code });
    await audit(req, 'ROLE_UPDATE', 'roles', old.code, Object.fromEntries(cols.map((k) => [k, old[k]])), d, db);
  });
  await loadPermissions();
  res.json({ ok: true });
}));

users.put('/roles/:code/permissions', allow('users', 'roles'), ah(async (req, res) => {
  const { keys } = parse(z.object({ keys: z.array(z.string().max(60)).max(500) }), req.body);
  const code = req.params.code;
  if (code === 'SUPER_ADMIN') throw bad('Super Admin always has every permission and cannot be restricted');
  if (code === req.user.role) throw bad('You cannot change the permissions of your own role');
  const unknown = keys.filter((k) => !ALL_KEYS.includes(k));
  if (unknown.length) throw bad(`Unknown permission: ${unknown.join(', ')}`);
  // Any action on a module implies being able to see it.
  const set = new Set(keys);
  for (const k of keys) set.add(`${k.split('.')[0]}.view`);
  const next = [...set].sort();
  await tx(async (db) => {
    if (!(await db.one('SELECT 1 ok FROM roles WHERE code = :c', { c: code }))) throw notFound();
    const old = (await db.query('SELECT perm_key FROM role_permissions WHERE role_code = :c', { c: code })).map((x) => x.perm_key).sort();
    if (!isSA(req)) {
      const changed = [...next.filter((k) => !old.includes(k)), ...old.filter((k) => !set.has(k))];
      const notMine = changed.filter((k) => !holds(req, k));
      if (notMine.length) throw forbidden(`You can only grant or remove permissions you hold yourself: ${notMine.join(', ')}`);
    }
    if (old.join() !== next.join()) await trash(db, req, { table: 'role_permissions', where: 'role_code = :c', binds: { c: code } }, { label: `Permissions of role ${code} before change`, recordId: code, reason: 'Permissions changed' });
    else await db.exec('DELETE FROM role_permissions WHERE role_code = :c', { c: code });
    for (const k of next) await db.exec('INSERT INTO role_permissions (role_code, perm_key) VALUES (:c, :k)', { c: code, k });
    await db.exec(`UPDATE roles SET perms_initialized = 'Y' WHERE code = :c`, { c: code });
    await audit(req, 'ROLE_PERMISSIONS', 'roles', code,
      { removed: old.filter((k) => !set.has(k)) }, { added: next.filter((k) => !old.includes(k)), total: next.length }, db);
  });
  await loadPermissions();
  res.json({ ok: true, keys: next });
}));

users.delete('/roles/:code', allow('users', 'roles'), ah(async (req, res) => {
  await tx(async (db) => {
    const r = await db.one('SELECT code, is_system FROM roles WHERE code = :c', { c: req.params.code });
    if (!r) throw notFound();
    if (r.is_system === 'Y') throw bad('Built-in roles cannot be deleted');
    const n = await db.one('SELECT COUNT(*) n FROM users WHERE role_code = :c', { c: r.code });
    if (Number(n.n) > 0) throw bad('Move the users of this role to another role first');
    await trash(db, req, { table: 'roles', where: 'code = :c', binds: { c: r.code } },
      { children: [{ table: 'role_permissions', where: 'role_code = :c', binds: { c: r.code } }], label: `Role: ${r.code}`, recordId: r.code });
    await audit(req, 'ROLE_DELETE', 'roles', r.code, r, null, db);
  });
  await loadPermissions();
  res.json({ ok: true });
}));

// Strength is checked by assertStrongPassword (needs the e-mail and name), not by the schema.
const pw = z.string().max(200);
const userSchema = z.object({
  email: z.string().email().max(160).transform((s) => s.toLowerCase()),
  full_name: z.string().trim().min(2).max(160),
  role_code: z.string().trim().max(30),
  employee_id: optId,
  status: z.enum(['ACTIVE', 'DISABLED']).default('ACTIVE'),
  password: z.union([pw, z.literal('')]).optional(),
});

async function checkRole(code, req) {
  if (!code) return;
  if (!(await one('SELECT 1 ok FROM roles WHERE code = :c', { c: code }))) throw bad('Unknown role');
  if (code === 'SUPER_ADMIN' && req.user.role !== 'SUPER_ADMIN') throw forbidden('Only a Super Admin can grant the Super Admin role');
}

users.post('/', allow('users', 'edit'), ah(async (req, res) => {
  const d = parse(userSchema, req.body);
  await checkRole(d.role_code, req);
  if (d.password) assertStrongPassword(d.password, { email: d.email, name: d.full_name });
  try {
    await tx(async (db) => {
      await db.exec(`INSERT INTO users (email, full_name, role_code, employee_id, status, password_hash) VALUES (:e, :n, :r, :emp, :s, :h)`,
        { e: d.email, n: d.full_name, r: d.role_code, emp: d.employee_id, s: d.status, h: d.password ? await bcrypt.hash(d.password, 12) : null });
      await audit(req, 'USER_CREATE', 'users', d.email, null, { ...d, password: undefined }, db);
    });
  } catch (e) { if (e.errorNum === 1) throw conflict('A user with this e-mail already exists'); throw e; }
  res.status(201).json({ ok: true });
}));

users.put('/:id', allow('users', 'edit'), ah(async (req, res) => {
  const d = parse(userSchema.partial(), req.body);
  await checkRole(d.role_code, req);
  if (req.params.id === req.user.id && (d.role_code && d.role_code !== req.user.role || d.status === 'DISABLED')) {
    throw bad('You cannot change your own role or disable yourself');
  }
  await tx(async (db) => {
    const old = await db.one('SELECT email, full_name, role_code, employee_id, status FROM users WHERE id = :id FOR UPDATE', { id: req.params.id });
    if (!old) throw notFound();
    if (old.role_code === 'SUPER_ADMIN' && req.user.role !== 'SUPER_ADMIN') throw forbidden('Only a Super Admin can change a Super Admin account');
    const sets = [];
    const binds = { id: req.params.id };
    for (const k of ['email', 'full_name', 'role_code', 'employee_id', 'status']) {
      if (d[k] !== undefined) { sets.push(`${k} = :${k}`); binds[k] = d[k]; }
    }
    if (d.password) {
      assertStrongPassword(d.password, { email: d.email || old.email, name: d.full_name || old.full_name });
      sets.push('password_hash = :h'); binds.h = await bcrypt.hash(d.password, 12);
    }
    // Any role/status/password change invalidates existing sessions
    if (d.role_code || d.status || d.password) sets.push('token_version = token_version + 1, failed_logins = 0, locked_until = NULL');
    if (!sets.length) return;
    await db.exec(`UPDATE users SET ${sets.join(', ')} WHERE id = :id`, binds);
    await audit(req, 'USER_UPDATE', 'users', req.params.id, old, { ...d, password: d.password ? '[changed]' : undefined }, db);
  });
  clearAuthCache(); // role/status/password just changed — drop any cached session for the target at once
  res.json({ ok: true });
}));

users.post('/:id/unlink-google', allow('users', 'edit'), ah(async (req, res) => {
  const target = await one('SELECT role_code FROM users WHERE id = :id', { id: req.params.id });
  if (target?.role_code === 'SUPER_ADMIN' && !isSA(req)) throw forbidden('Only a Super Admin can change a Super Admin account');
  await exec('UPDATE users SET google_sub = NULL, token_version = token_version + 1 WHERE id = :id', { id: req.params.id });
  clearAuthCache();
  await audit(req, 'USER_UNLINK_GOOGLE', 'users', req.params.id);
  res.json({ ok: true });
}));

// ---------------- Settings ----------------
export const settings = Router();

// Public-safe subset for every signed-in user (name, logo, currency, language).
settings.get('/public', ah(async (req, res) => {
  const s = await getSettings();
  const keys = ['company_name_en', 'company_name_km', 'company_logo', 'company_address', 'company_phone', 'company_email', 'public_url', 'default_currency', 'default_language', 'work_start', 'work_end',
    'brand_color', 'brand_color_dark', 'nav_color', 'ui_motion', 'ui_font', 'company_bakong'];
  const rate = await one('SELECT usd_to_khr, rate_date FROM exchange_rates ORDER BY rate_date DESC, created_at DESC FETCH FIRST 1 ROWS ONLY');
  res.json({ ...Object.fromEntries(keys.map((k) => [k, s[k] ?? null])), exchange_rate: rate ? Number(rate.usd_to_khr) : 4100, rate_date: rate?.rate_date });
}));

settings.get('/', allow('settings'), ah(async (req, res) => { res.json(await getSettings(true)); }));

settings.put('/', allow('settings', 'edit'), ah(async (req, res) => {
  const d = parse(z.record(z.string().regex(/^[a-z_]{2,60}$/), z.union([z.string().max(2000), z.number(), z.boolean()])), req.body);
  const old = await getSettings(true);
  await tx(async (db) => {
    for (const [k, v] of Object.entries(d)) {
      await db.exec(`MERGE INTO company_settings s USING (SELECT :k k, :v v FROM dual) x ON (s.setting_key = x.k)
                     WHEN MATCHED THEN UPDATE SET setting_value = x.v, updated_by = :u, updated_at = SYSTIMESTAMP
                     WHEN NOT MATCHED THEN INSERT (setting_key, setting_value, updated_by) VALUES (x.k, x.v, :u)`, { k, v: String(v), u: req.user.id });
    }
    await audit(req, 'SETTINGS_UPDATE', 'company_settings', null, Object.fromEntries(Object.keys(d).map((k) => [k, old[k]])), d, db);
  });
  clearSettingsCache();
  res.json({ ok: true });
}));

// ---------------- Brand logo upload (super admin changes the look, no code) ----------------
const logoUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024, files: 1 } });
settings.post('/logo', allow('settings', 'edit'), logoUpload.single('file'), ah(async (req, res) => {
  if (!req.file) throw bad('Choose an image');
  const mime = sniffMime(req.file.buffer) || req.file.mimetype;
  if (!['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'].includes(mime) && !(req.file.mimetype === 'image/svg+xml')) {
    throw bad('Use a PNG, JPG, WebP or SVG image');
  }
  const useMime = mime || req.file.mimetype;
  const token = crypto.randomBytes(24).toString('base64url');
  const url = `/api/public/brand-asset/${token}`;
  await tx(async (db) => {
    await db.exec(`MERGE INTO brand_assets a USING (SELECT 'logo' k FROM dual) x ON (a.asset_key = x.k)
                   WHEN MATCHED THEN UPDATE SET token = :t, mime_type = :m, content = :c, updated_by = :u, updated_at = SYSTIMESTAMP
                   WHEN NOT MATCHED THEN INSERT (asset_key, token, mime_type, content, updated_by) VALUES ('logo', :t, :m, :c, :u)`,
    { t: token, m: useMime, c: { val: req.file.buffer, type: oracledb.BLOB }, u: req.user.id });
    await db.exec(`MERGE INTO company_settings s USING (SELECT 'company_logo' k FROM dual) x ON (s.setting_key = x.k)
                   WHEN MATCHED THEN UPDATE SET setting_value = :v, updated_by = :u, updated_at = SYSTIMESTAMP
                   WHEN NOT MATCHED THEN INSERT (setting_key, setting_value, updated_by) VALUES ('company_logo', :v, :u)`, { v: url, u: req.user.id });
    await audit(req, 'BRAND_LOGO_UPDATE', 'brand_assets', 'logo', null, { bytes: req.file.size, mime: useMime }, db);
  });
  clearSettingsCache();
  res.json({ ok: true, company_logo: url });
}));
settings.delete('/logo', allow('settings', 'edit'), ah(async (req, res) => {
  await tx(async (db) => {
    await db.exec(`DELETE FROM brand_assets WHERE asset_key = 'logo'`);
    await db.exec(`DELETE FROM company_settings WHERE setting_key = 'company_logo'`);
    await audit(req, 'BRAND_LOGO_REMOVE', 'brand_assets', 'logo', null, null, db);
  });
  clearSettingsCache();
  res.json({ ok: true });
}));

// ---------------- Exchange rates ----------------
settings.get('/exchange-rates', ah(async (req, res) => {
  res.json({ rows: await query(`SELECT x.id, x.rate_date, x.usd_to_khr, x.source, u.full_name AS set_by_name, x.created_at
                                  FROM exchange_rates x LEFT JOIN users u ON u.id = x.set_by ORDER BY x.rate_date DESC, x.created_at DESC FETCH FIRST 60 ROWS ONLY`) });
}));
settings.post('/exchange-rates', allow('exchange', 'edit'), ah(async (req, res) => {
  const d = parse(z.object({ rate_date: date, usd_to_khr: z.coerce.number().min(1000).max(10000), source: z.string().max(60).optional() }), req.body);
  await tx(async (db) => {
    await db.exec(`INSERT INTO exchange_rates (rate_date, usd_to_khr, source, set_by) VALUES (TO_DATE(:d,'YYYY-MM-DD'), :r, :s, :u)`,
      { d: d.rate_date, r: d.usd_to_khr, s: d.source || 'Manual', u: req.user.id });
    await audit(req, 'EXCHANGE_RATE_SET', 'exchange_rates', d.rate_date, null, d, db);
  });
  res.status(201).json({ ok: true });
}));

// ---------------- Lookups (positions, categories, pickers) ----------------
export const lookups = Router();
lookups.get('/', ah(async (req, res) => {
  const [positions, categories, projects, employees, vehicles, roles, crews, sites, workOrders, customers] = await Promise.all([
    query('SELECT id, name_en, name_km, department, skill_code FROM positions ORDER BY CASE WHEN skill_code IS NULL THEN 1 ELSE 0 END, department, name_en'),
    query('SELECT id, code, name_en, name_km, color FROM expense_categories ORDER BY name_en'),
    query(`SELECT id, code, name, name_km, status, manager_id FROM projects ORDER BY CASE status WHEN 'ACTIVE' THEN 0 ELSE 1 END, code`),
    query(`SELECT id, emp_code, name_en, name_km, status, salary_currency, photo_url FROM employees WHERE status NOT IN ('RESIGNED','TERMINATED') ORDER BY emp_code`),
    query(`SELECT v.id, v.code, v.name, v.vehicle_type, v.status, v.fuel_type, v.plate_no, v.brand, v.model, v.manufacture_year, v.photo_url,
                  v.engine_hours, v.odometer_km, v.project_id, v.crew_id, p.code AS project_code, d.name_en AS driver_name, d.name_km AS driver_name_km
             FROM vehicles v LEFT JOIN projects p ON p.id = v.project_id LEFT JOIN employees d ON d.id = v.driver_id
            WHERE v.status <> 'RETIRED' ORDER BY v.code`),
    query('SELECT code, name_en, name_km, color, data_scope FROM roles ORDER BY sort_order, code'),
    query(`SELECT c.id, c.code, c.name, c.project_id, c.foreman_id FROM crews c WHERE c.status = 'ACTIVE' ORDER BY c.code`),
    // Work places and open jobs, so fuel and other costs can be put on a site / job.
    query(`SELECT id, project_id, name, name_km, site_type, chainage FROM project_sites WHERE status <> 'CANCELLED' ORDER BY project_id, chainage NULLS LAST, name`),
    query(`SELECT id, wo_no, project_id, title FROM work_orders WHERE status IN ('OPEN','IN_PROGRESS') ORDER BY wo_no DESC`),
    query(`SELECT id, customer_no, name FROM customers WHERE status = 'ACTIVE' ORDER BY name`),
  ]);
  // Whether the position list follows the skills (Settings → Features), so the form can show only matching jobs.
  const positionRule = (await features()).position_from_skills;
  res.json({ positions, categories, projects, employees, vehicles, roles, crews, sites, workOrders, customers, positionRule });
}));

lookups.post('/positions', allow('employees', 'edit'), ah(async (req, res) => {
  const d = parse(z.object({ name_en: z.string().trim().min(2).max(100), name_km: z.string().max(200).optional(), department: z.string().trim().min(2).max(60) }), req.body);
  try { await exec('INSERT INTO positions (name_en, name_km, department) VALUES (:a, :b, :c)', { a: d.name_en, b: d.name_km || null, c: d.department }); }
  catch (e) { if (e.errorNum === 1) throw conflict('Position already exists'); throw e; }
  res.status(201).json({ ok: true });
}));

// ---------------- Audit logs (read-only; DB trigger blocks update/delete) ----------------
export const auditLogs = Router();
auditLogs.get('/', allow('audit'), ah(async (req, res) => {
  const exporting = !!req.query.export;
  if (exporting) {
    if (!can(req.user.role, 'audit', 'export')) throw forbidden('Export is not allowed for your role');
    await audit(req, `EXPORT_${String(req.query.export).toUpperCase().slice(0, 6)}`, 'audit_logs', null, null, { table: req.query.table || null });
  }
  const binds = {};
  const where = [];
  if (req.query.table) { where.push('table_name = :t'); binds.t = req.query.table; }
  if (req.query.action) { where.push('action LIKE :a'); binds.a = `${String(req.query.action).toUpperCase()}%`; }
  if (req.query.q) { where.push('(LOWER(user_email) LIKE :q OR LOWER(record_id) LIKE :q)'); binds.q = `%${String(req.query.q).toLowerCase()}%`; }
  const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const page = Math.max(parseInt(req.query.page) || 1, 1);
  const limit = exporting ? 5000 : 25;
  const total = (await one(`SELECT COUNT(*) n FROM audit_logs ${w}`, binds)).n;
  const rows = await query(`SELECT id, user_email, action, table_name, record_id, old_values, new_values, ip_address, created_at
                              FROM audit_logs ${w} ORDER BY created_at DESC OFFSET :o ROWS FETCH NEXT :l ROWS ONLY`, { ...binds, o: (page - 1) * limit, l: limit });
  // Stored with \uXXXX escapes (asciiJson); return readable text (Khmer) for the screen and exports.
  const readable = (v) => { if (!v) return v; try { return JSON.stringify(JSON.parse(v)); } catch { return v; } };
  res.json({ rows: rows.map((x) => ({ ...x, old_values: readable(x.old_values), new_values: readable(x.new_values) })), total: Number(total), page, limit });
}));

// ---------------- Notifications ----------------
export const notifications = Router();
notifications.get('/', ah(async (req, res) => {
  const rows = await query(`SELECT id, title, message, link, severity, is_read, created_at FROM notifications
                             WHERE user_id = :u OR (user_id IS NULL AND role_code = :r) ORDER BY created_at DESC FETCH FIRST 30 ROWS ONLY`,
  { u: req.user.id, r: req.user.role });
  res.json({ rows, unread: rows.filter((x) => x.is_read === 'N').length });
}));
notifications.post('/read-all', ah(async (req, res) => {
  await exec(`UPDATE notifications SET is_read = 'Y' WHERE user_id = :u OR (user_id IS NULL AND role_code = :r)`, { u: req.user.id, r: req.user.role });
  res.json({ ok: true });
}));
