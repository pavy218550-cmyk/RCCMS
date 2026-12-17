import { Router } from 'express';
import { z } from 'zod';
import { query, one, tx, oracledb } from '../db.js';
import { allow } from '../auth.js';
import { can } from '../lib/permissions.js';
import { ah, parse, bad, conflict, forbidden, notFound, audit, randomToken, sha256, todayKH, timeKH, getSettings, myProjects } from '../lib/util.js';
import { date, time, id, optId, optText, month } from '../lib/schemas.js';
import { D, r2 } from '../lib/money.js';

const r = Router();

const toMin = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const minToT = (m) => `${String(Math.floor(Math.max(m, 0) / 60)).padStart(2, '0')}:${String(Math.max(m, 0) % 60).padStart(2, '0')}`;

/** Work hours between HH:MM times minus the lunch break when the shift spans midday. */
export function workHours(inT, outT, lunchMin = 60) {
  let mins = toMin(outT) - toMin(inT);
  if (mins < 0) throw new Error('Check-out is before check-in');
  if (mins > 5 * 60) mins -= lunchMin;
  return Number(r2(D(Math.max(mins, 0)).div(60)).toFixed(2));
}
export function lateFlags(inT, outT, s) {
  const start = toMin(s.work_start || '07:00') + Number(s.late_grace_minutes || 10);
  const end = toMin(s.work_end || '17:00');
  return { late: inT ? toMin(inT) > start : false, early: outT ? toMin(outT) < end : false };
}

/** How early before the morning start a scan is accepted (workers arriving early). */
export const EARLY_MINUTES = 120;
/**
 * Which half of the day a scan at HH:MM belongs to, for a session's times.
 * Morning: from (am_start − 2 h) until am_end. Afternoon: from am_end until pm_end.
 * Late when after the half's start time plus the grace minutes (a scan during lunch counts as on time for the afternoon).
 */
export function halfFor(nowT, sess) {
  const n = toMin(nowT);
  const grace = Number(sess.grace_minutes ?? 10);
  if (n < toMin(sess.am_start) - EARLY_MINUTES) return { error: 'EARLY' };
  if (n < toMin(sess.am_end)) return { half: 'AM', late: n > toMin(sess.am_start) + grace };
  if (n < toMin(sess.pm_end)) return { half: 'PM', late: n > toMin(sess.pm_start) + grace };
  return { error: 'CLOSED' };
}
/** Hours credited for the halves scanned: each half counts its scheduled length (no check-out scan in this mode). */
export function sessionHours(sess, am, pm) {
  const mins = (am ? toMin(sess.am_end) - toMin(sess.am_start) : 0) + (pm ? toMin(sess.pm_end) - toMin(sess.pm_start) : 0);
  return Number(r2(D(mins).div(60)).toFixed(2));
}

const scopeSql = (req) => {
  if (can(req.user.role, 'attendance', 'view') && !req.user.ownOnly) return { sql: '', binds: {} };
  if (can(req.user.role, 'attendance', 'view')) {
    return { sql: `AND (a.project_id IN ${myProjects()} OR a.employee_id = :me)`, binds: { me: req.user.employeeId || '-' } };
  }
  return { sql: 'AND a.employee_id = :me', binds: { me: req.user.employeeId || '-' } };
};

const LIST = `
  SELECT a.id, a.employee_id, e.emp_code, e.name_en, e.name_km, e.photo_url, a.work_date, a.project_id, p.name AS project_name,
         a.status, a.check_in, a.check_out, a.work_hours, a.is_late, a.is_early_leave, a.method, a.notes, a.am_in, a.pm_in, a.am_late, a.pm_late,
         u.full_name AS recorded_by_name, a.created_at
    FROM attendance a JOIN employees e ON e.id = a.employee_id
    LEFT JOIN projects p ON p.id = a.project_id LEFT JOIN users u ON u.id = a.recorded_by`;

r.get('/', ah(async (req, res) => {
  if (req.query.export) {
    if (!can(req.user.role, 'attendance', 'export')) throw forbidden('Export is not allowed for your role');
    await audit(req, `EXPORT_${String(req.query.export).toUpperCase().slice(0, 6)}`, 'attendance', null, null, { date: req.query.date || null, month: req.query.month || null });
  }
  const s = scopeSql(req);
  const binds = { ...s.binds };
  let where = 'WHERE 1=1 ' + s.sql;
  if (req.query.date) { where += ` AND a.work_date = TO_DATE(:d,'YYYY-MM-DD')`; binds.d = req.query.date; }
  if (req.query.month) { where += ` AND TO_CHAR(a.work_date,'YYYY-MM') = :m`; binds.m = req.query.month; }
  if (req.query.employee_id) { where += ' AND a.employee_id = :emp'; binds.emp = req.query.employee_id; }
  if (req.query.project_id) { where += ' AND a.project_id = :prj'; binds.prj = req.query.project_id; }
  if (req.query.status) { where += ' AND a.status = :st'; binds.st = req.query.status; }
  if (req.query.q) { where += ' AND (LOWER(e.name_en) LIKE :q OR LOWER(e.emp_code) LIKE :q OR e.name_km LIKE :q)'; binds.q = `%${String(req.query.q).toLowerCase()}%`; }
  const limit = req.query.all === '1' ? 5000 : Math.min(parseInt(req.query.limit) || 20, 200);
  const page = Math.max(parseInt(req.query.page) || 1, 1);
  const total = (await one(`SELECT COUNT(*) n FROM attendance a JOIN employees e ON e.id = a.employee_id ${where}`, binds)).n;
  const rows = await query(`${LIST} ${where} ORDER BY a.work_date DESC, e.emp_code OFFSET :off ROWS FETCH NEXT :lim ROWS ONLY`,
    { ...binds, off: (page - 1) * limit, lim: limit });
  res.json({ rows, total: Number(total), page, limit });
}));

async function assertOpen(db, workDate, req) {
  const closed = await db.one('SELECT closed_at FROM attendance_periods WHERE period_month = :m', { m: workDate.slice(0, 7) });
  if (closed && req.user.role !== 'SUPER_ADMIN') throw forbidden(`Attendance for ${workDate.slice(0, 7)} is closed`);
}

const manualSchema = z.object({
  employee_id: id,
  work_date: date,
  project_id: optId,
  status: z.enum(['PRESENT', 'ABSENT', 'LEAVE', 'HOLIDAY', 'OTHER']),
  check_in: z.union([time, z.literal(''), z.null()]).optional(),
  check_out: z.union([time, z.literal(''), z.null()]).optional(),
  notes: optText(500),
});

// Admin/HR manual entry (insert or correct). Every change is audited with the old values.
r.post('/manual', allow('attendance', 'edit'), ah(async (req, res) => {
  const d = parse(manualSchema, req.body);
  if (d.work_date > todayKH()) throw bad('Cannot record attendance for a future date');
  const cin = d.status === 'PRESENT' ? d.check_in || null : null;
  const cout = d.status === 'PRESENT' ? d.check_out || null : null;
  if (cout && !cin) throw bad('Check-out requires a check-in time');
  if (cin && cout && toMin(cout) < toMin(cin)) throw bad('Check-out must be after check-in');
  const s = await getSettings();
  const hours = cin && cout ? workHours(cin, cout, Number(s.lunch_break_minutes || 60)) : null;
  const f = lateFlags(cin, cout, s);
  await tx(async (db) => {
    await assertOpen(db, d.work_date, req);
    if (req.user.ownOnly && d.project_id) {
      const ok = await db.one(`SELECT 1 ok FROM dual WHERE :p IN ${myProjects()}`, { p: d.project_id, me: req.user.employeeId || '-' });
      if (!ok) throw forbidden('You can only record attendance for your own projects');
    }
    const old = await db.one('SELECT * FROM attendance WHERE employee_id = :e AND work_date = TO_DATE(:d,\'YYYY-MM-DD\') FOR UPDATE', { e: d.employee_id, d: d.work_date });
    const ts = (t) => (t ? `FROM_TZ(TO_TIMESTAMP(:d || ' ' || :${t}, 'YYYY-MM-DD HH24:MI'), '+07:00')` : 'NULL');
    const binds = { e: d.employee_id, d: d.work_date, p: d.project_id, s: d.status, h: hours, l: f.late && cin ? 'Y' : 'N',
      x: f.early && cout ? 'Y' : 'N', n: d.notes, u: req.user.id };
    if (cin) binds.cin = cin;
    if (cout) binds.cout = cout;
    if (old) {
      await db.exec(`UPDATE attendance SET project_id = :p, status = :s, check_in = ${ts(cin && 'cin')}, check_out = ${ts(cout && 'cout')},
                     work_hours = :h, is_late = :l, is_early_leave = :x, method = 'MANUAL', notes = :n, recorded_by = :u, updated_at = SYSTIMESTAMP
                     WHERE employee_id = :e AND work_date = TO_DATE(:d,'YYYY-MM-DD')`, binds);
      await audit(req, 'ATTENDANCE_CORRECT', 'attendance', old.id, old, d, db);
    } else {
      await db.exec(`INSERT INTO attendance (employee_id, work_date, project_id, status, check_in, check_out, work_hours, is_late, is_early_leave, method, notes, recorded_by)
                     VALUES (:e, TO_DATE(:d,'YYYY-MM-DD'), :p, :s, ${ts(cin && 'cin')}, ${ts(cout && 'cout')}, :h, :l, :x, 'MANUAL', :n, :u)`, binds);
      await audit(req, 'ATTENDANCE_MANUAL', 'attendance', `${d.employee_id}:${d.work_date}`, null, d, db);
    }
  });
  res.json({ ok: true });
}));

// ---------- Worksite QR (rotating, short-lived, stored hashed) ----------
async function siteProject(req, projectId) {
  const prj = await one('SELECT id, code, name, manager_id, status FROM projects WHERE id = :id', { id: projectId });
  if (!prj) throw notFound('Project not found');
  if (prj.status !== 'ACTIVE') throw bad('Attendance QR can only be shown for ACTIVE projects');
  if (req.user.ownOnly && !(await one(`SELECT 1 ok FROM dual WHERE :p IN ${myProjects()}`, { p: prj.id, me: req.user.employeeId || '-' }))) throw forbidden('Not your project');
  return prj;
}
const SESSION_COLS = `id, project_id, TO_CHAR(work_date,'YYYY-MM-DD') AS work_date, am_start, am_end, pm_start, pm_end, grace_minutes`;

// Times to pre-fill the "open site QR" dialog: today's session if one exists, else the project's last one, else company settings.
r.get('/sessions/today', allow('attendance', 'edit'), ah(async (req, res) => {
  const { project_id } = parse(z.object({ project_id: id }), req.query);
  await siteProject(req, project_id);
  const today = todayKH();
  const cur = await one(`SELECT ${SESSION_COLS} FROM attendance_sessions WHERE project_id = :p AND work_date = TO_DATE(:d,'YYYY-MM-DD')`, { p: project_id, d: today });
  if (cur) return res.json({ session: cur, source: 'today' });
  const last = await one(`SELECT ${SESSION_COLS} FROM attendance_sessions WHERE project_id = :p ORDER BY work_date DESC FETCH FIRST 1 ROWS ONLY`, { p: project_id });
  const st = await getSettings();
  const d = last || { am_start: st.work_start || '07:00', am_end: '12:00', pm_start: '13:00', pm_end: st.work_end || '17:00', grace_minutes: Number(st.late_grace_minutes ?? 10) };
  res.json({ session: null, defaults: { am_start: d.am_start, am_end: d.am_end, pm_start: d.pm_start, pm_end: d.pm_end, grace_minutes: Number(d.grace_minutes) }, source: last ? 'last' : 'settings' });
}));

const sessionSchema = z.object({
  project_id: id, am_start: time, am_end: time, pm_start: time, pm_end: time,
  grace_minutes: z.coerce.number().int().min(0).max(120),
}).refine((v) => toMin(v.am_start) < toMin(v.am_end) && toMin(v.am_end) <= toMin(v.pm_start) && toMin(v.pm_start) < toMin(v.pm_end),
  { message: 'Times must be in order: morning start < noon ≤ afternoon start < evening end' });

// Open (or re-time) today's two-scan session for a project. Scans already made keep the late flag they got when scanned.
r.post('/sessions', allow('attendance', 'edit'), ah(async (req, res) => {
  const d = parse(sessionSchema, req.body);
  const prj = await siteProject(req, d.project_id);
  const today = todayKH();
  const sess = await tx(async (db) => {
    await assertOpen(db, today, req);
    const old = await db.one(`SELECT ${SESSION_COLS} FROM attendance_sessions WHERE project_id = :p AND work_date = TO_DATE(:d,'YYYY-MM-DD') FOR UPDATE`, { p: d.project_id, d: today });
    const b = { p: d.project_id, d: today, a1: d.am_start, a2: d.am_end, p1: d.pm_start, p2: d.pm_end, g: d.grace_minutes, u: req.user.id };
    if (old) {
      await db.exec(`UPDATE attendance_sessions SET am_start = :a1, am_end = :a2, pm_start = :p1, pm_end = :p2, grace_minutes = :g, updated_by = :u, updated_at = SYSTIMESTAMP
                     WHERE project_id = :p AND work_date = TO_DATE(:d,'YYYY-MM-DD')`, b);
    } else {
      await db.exec(`INSERT INTO attendance_sessions (project_id, work_date, am_start, am_end, pm_start, pm_end, grace_minutes, created_by)
                     VALUES (:p, TO_DATE(:d,'YYYY-MM-DD'), :a1, :a2, :p1, :p2, :g, :u)`, b);
    }
    const row = await db.one(`SELECT ${SESSION_COLS} FROM attendance_sessions WHERE project_id = :p AND work_date = TO_DATE(:d,'YYYY-MM-DD')`, { p: d.project_id, d: today });
    await audit(req, old ? 'ATT_SESSION_RETIME' : 'ATT_SESSION_OPEN', 'attendance_sessions', row.id, old, { ...d, project: prj.code }, db);
    return row;
  });
  res.status(201).json(sess);
}));

// Live counts for the site screen: who has scanned this morning / afternoon.
r.get('/sessions/:id/live', allow('attendance', 'edit'), ah(async (req, res) => {
  const sess = await one(`SELECT ${SESSION_COLS} FROM attendance_sessions WHERE id = :id`, { id: req.params.id });
  if (!sess) throw notFound('Session not found');
  await siteProject(req, sess.project_id);
  const counts = await one(`SELECT COUNT(CASE WHEN half='AM' THEN 1 END) am, COUNT(CASE WHEN half='PM' THEN 1 END) pm,
                                   COUNT(CASE WHEN half='AM' AND is_late='Y' THEN 1 END) am_late, COUNT(CASE WHEN half='PM' AND is_late='Y' THEN 1 END) pm_late
                              FROM attendance_half_scans WHERE session_id = :id`, { id: sess.id });
  const recent = await query(`SELECT h.half, h.is_late, TO_CHAR(h.scanned_at AT TIME ZONE '+07:00','HH24:MI') AS at, e.emp_code, e.name_en, e.name_km
                                FROM attendance_half_scans h JOIN employees e ON e.id = h.employee_id
                               WHERE h.session_id = :id ORDER BY h.scanned_at DESC FETCH FIRST 8 ROWS ONLY`, { id: sess.id });
  const now = timeKH();
  res.json({ session: sess, now, current: sess.work_date === todayKH() ? halfFor(now, sess) : { error: 'OTHER_DAY' },
    counts: { am: Number(counts.am), pm: Number(counts.pm), am_late: Number(counts.am_late), pm_late: Number(counts.pm_late) }, recent });
}));

r.post('/qr-token', allow('attendance', 'edit'), ah(async (req, res) => {
  const { project_id, session_id } = parse(z.object({ project_id: id, session_id: optId }), req.body);
  const s = await getSettings();
  // Settings → Working time → 'Site QR rotation (seconds)': a new code every N seconds (5 s – 1 h).
  // A code stays valid GRACE seconds longer than it is shown, so a scan made just before the change still counts.
  const ttl = Math.min(Math.max(Number(s.qr_rotation_seconds || 30), 5), 3600);
  const GRACE = 5;
  const prj = await siteProject(req, project_id);
  let sess = null;
  if (session_id) {
    sess = await one(`SELECT ${SESSION_COLS} FROM attendance_sessions WHERE id = :id`, { id: session_id });
    if (!sess || sess.project_id !== prj.id) throw bad('Session does not belong to this project');
    if (sess.work_date !== todayKH()) throw bad('This session is not for today — open the site QR again');
  }
  const token = randomToken(24);
  const row = await tx(async (db) => {
    await db.exec(`INSERT INTO attendance_qr_tokens (project_id, session_id, token_hash, expires_at, created_by)
                   VALUES (:p, :sid, :h, SYSTIMESTAMP + NUMTODSINTERVAL(:ttl, 'SECOND'), :u)`, { p: project_id, sid: sess?.id || null, h: sha256(token), ttl: ttl + GRACE, u: req.user.id });
    return db.one('SELECT expires_at FROM attendance_qr_tokens WHERE token_hash = :h', { h: sha256(token) });
  });
  res.json({ payload: `RCCMS:ATT:${token}`, expires_at: row.expires_at, ttl, grace: GRACE, project: { code: prj.code, name: prj.name }, session: sess });
}));

// Employee scans the worksite QR. Server decides IN/OUT and uses its own clock (never the client's).
r.post('/scan', ah(async (req, res) => {
  const { payload, lat, lng, accuracy } = parse(z.object({ payload: z.string().max(200),
    lat: z.number().min(-90).max(90).optional(), lng: z.number().min(-180).max(180).optional(), accuracy: z.number().min(0).max(100000).optional() }), req.body);
  const m = /^RCCMS:ATT:([A-Za-z0-9_-]{20,64})$/.exec(payload.trim());
  if (!m) throw bad('This is not an RCCMS attendance QR code');
  if (!req.user.employeeId) throw forbidden('Your login is not linked to an employee record');
  const s = await getSettings();
  // Settings → Working time: the phone's location must be on, and (radius > 0) near the site.
  const needLoc = String(s.attendance_require_location ?? 'true') !== 'false';
  const hasLoc = Number.isFinite(lat) && Number.isFinite(lng);
  if (needLoc && !hasLoc) { const e = bad('Turn on location (GPS) to scan attendance'); e.code = 'LOCATION_REQUIRED'; throw e; }
  const loc = { lat: hasLoc ? lat : null, lng: hasLoc ? lng : null, acc: hasLoc && Number.isFinite(accuracy) ? Math.round(accuracy * 10) / 10 : null, dist: null };
  const now = new Date();
  const workDate = todayKH(now);
  const nowT = timeKH(now);
  const result = await tx(async (db) => {
    const tok = await db.one(`SELECT t.id, t.project_id, t.session_id, p.name AS project_name,
                                     CASE WHEN t.expires_at < SYSTIMESTAMP THEN 'Y' ELSE 'N' END AS expired, t.revoked
                                FROM attendance_qr_tokens t JOIN projects p ON p.id = t.project_id WHERE t.token_hash = :h`, { h: sha256(m[1]) });
    const log = (result) => db.exec(`INSERT INTO qr_verifications (qr_kind, token_hint, result, ip_address) VALUES ('ATTENDANCE', :t, :r, :ip)`,
      { t: m[1].slice(0, 6), r: result, ip: req.ip?.slice(0, 60) });
    if (!tok) { await log('UNKNOWN'); throw bad('Unknown QR code'); }
    if (tok.revoked === 'Y' || tok.expired === 'Y') { await log('EXPIRED'); throw bad('QR code expired — scan the current code on the site screen'); }
    if (hasLoc) {
      // Distance to the project point or to its nearest work site.
      const pts = await db.query(`SELECT latitude lat, longitude lng FROM projects WHERE id = :p AND latitude IS NOT NULL AND longitude IS NOT NULL
                                  UNION ALL SELECT latitude, longitude FROM project_sites WHERE project_id = :p AND status <> 'CANCELLED'`, { p: tok.project_id });
      if (pts.length) loc.dist = Math.round(Math.min(...pts.map((x) => metersBetween(lat, lng, Number(x.lat), Number(x.lng)))));
      const radius = Number(s.attendance_radius_m || 0);
      if (radius > 0 && loc.dist != null && loc.dist - Math.min(loc.acc || 0, 150) > radius) {
        await log('TOO_FAR');
        const e = bad(`You are about ${loc.dist >= 1000 ? `${(loc.dist / 1000).toFixed(1)} km` : `${loc.dist} m`} from the site — attendance can be scanned within ${radius} m`);
        e.code = 'TOO_FAR'; throw e;
      }
    }
    await assertOpen(db, workDate, req);
    if (tok.session_id) return halfScan(db, tok, workDate, nowT, log);
    const att = await db.one(`SELECT id, status, check_in, check_out, TO_CHAR(check_in AT TIME ZONE '+07:00','HH24:MI') AS in_t
                                FROM attendance WHERE employee_id = :e AND work_date = TO_DATE(:d,'YYYY-MM-DD') FOR UPDATE`,
    { e: req.user.employeeId, d: workDate });
    let action;
    if (!att || !att.check_in) action = 'IN';
    else if (!att.check_out) action = 'OUT';
    else throw conflict('You have already checked in and out today');
    try {
      await db.exec(`INSERT INTO attendance_qr_uses (token_id, employee_id, action, ip_address, latitude, longitude, accuracy_m, distance_m)
                     VALUES (:t, :e, :a, :ip, :la, :lo, :ac, :di)`,
        { t: tok.id, e: req.user.employeeId, a: action, ip: req.ip?.slice(0, 60), la: loc.lat, lo: loc.lng, ac: loc.acc, di: loc.dist });
    } catch (e) {
      if (e.errorNum === 1) throw conflict('This QR code was already used — wait for the next code');
      throw e;
    }
    if (action === 'IN') {
      const f = lateFlags(nowT, null, s);
      if (att) {
        await db.exec(`UPDATE attendance SET status='PRESENT', check_in = SYSTIMESTAMP, project_id = :p, is_late = :l, method = 'QR', updated_at = SYSTIMESTAMP WHERE id = :id`,
          { p: tok.project_id, l: f.late ? 'Y' : 'N', id: att.id });
      } else {
        await db.exec(`INSERT INTO attendance (employee_id, work_date, project_id, status, check_in, is_late, method, recorded_by)
                       VALUES (:e, TO_DATE(:d,'YYYY-MM-DD'), :p, 'PRESENT', SYSTIMESTAMP, :l, 'QR', :u)`,
        { e: req.user.employeeId, d: workDate, p: tok.project_id, l: f.late ? 'Y' : 'N', u: req.user.id });
      }
      await log('CHECK_IN');
      return { action: 'CHECK_IN', time: nowT, late: f.late, project: tok.project_name };
    }
    const minGap = Number(s.min_shift_minutes || 1);
    if (toMin(nowT) - toMin(att.in_t) < minGap) throw conflict(`Check-out is allowed ${minGap} minute(s) after check-in`);
    const hours = workHours(att.in_t, nowT, Number(s.lunch_break_minutes || 60));
    const f = lateFlags(null, nowT, s);
    await db.exec(`UPDATE attendance SET check_out = SYSTIMESTAMP, work_hours = :h, is_early_leave = :x, updated_at = SYSTIMESTAMP WHERE id = :id`,
      { h: hours, x: f.early ? 'Y' : 'N', id: att.id });
    await log('CHECK_OUT');
    return { action: 'CHECK_OUT', time: nowT, hours, early: f.early, project: tok.project_name };
  });
  await audit(req, `QR_${result.action}`, 'attendance', req.user.employeeId, null, result);
  res.json(result);

  // Morning / afternoon scan: one per half, server clock decides the half and the late flag.
  async function halfScan(db, tok, day, t, log) {
    const sess = await db.one(`SELECT ${SESSION_COLS} FROM attendance_sessions WHERE id = :id`, { id: tok.session_id });
    if (!sess || sess.work_date !== day) { await log('EXPIRED'); throw bad('This attendance session is not for today'); }
    const h = halfFor(t, sess);
    if (h.error === 'EARLY') throw bad(`Too early — scanning opens at ${minToT(toMin(sess.am_start) - EARLY_MINUTES)}`);
    if (h.error === 'CLOSED') throw bad(`Scanning closed at ${sess.pm_end} today`);
    try {
      await db.exec(`INSERT INTO attendance_half_scans (employee_id, work_date, half, session_id, token_id, is_late, ip_address, latitude, longitude, accuracy_m, distance_m)
                     VALUES (:e, TO_DATE(:d,'YYYY-MM-DD'), :h, :s, :t, :l, :ip, :la, :lo, :ac, :di)`,
      { e: req.user.employeeId, d: day, h: h.half, s: sess.id, t: tok.id, l: h.late ? 'Y' : 'N', ip: req.ip?.slice(0, 60), la: loc.lat, lo: loc.lng, ac: loc.acc, di: loc.dist });
    } catch (e) {
      if (e.errorNum === 1) throw conflict(h.half === 'AM' ? 'You have already scanned this morning' : 'You have already scanned this afternoon');
      throw e;
    }
    const att = await db.one(`SELECT id, am_in, pm_in, am_late, pm_late FROM attendance WHERE employee_id = :e AND work_date = TO_DATE(:d,'YYYY-MM-DD') FOR UPDATE`,
      { e: req.user.employeeId, d: day });
    const am = h.half === 'AM' || !!att?.am_in;
    const pm = h.half === 'PM' || !!att?.pm_in;
    const amLate = h.half === 'AM' ? h.late : att?.am_late === 'Y';
    const pmLate = h.half === 'PM' ? h.late : att?.pm_late === 'Y';
    const b = { p: tok.project_id, hrs: sessionHours(sess, am, pm), l: amLate || pmLate ? 'Y' : 'N', al: am ? (amLate ? 'Y' : 'N') : null, pl: pm ? (pmLate ? 'Y' : 'N') : null };
    const col = h.half === 'AM' ? 'am_in' : 'pm_in';
    if (att) {
      await db.exec(`UPDATE attendance SET status = 'PRESENT', ${col} = SYSTIMESTAMP, check_in = NVL(check_in, SYSTIMESTAMP), project_id = :p, work_hours = :hrs,
                            is_late = :l, am_late = :al, pm_late = :pl, method = 'QR', updated_at = SYSTIMESTAMP WHERE id = :id`, { ...b, id: att.id });
    } else {
      await db.exec(`INSERT INTO attendance (employee_id, work_date, project_id, status, check_in, ${col}, work_hours, is_late, am_late, pm_late, method, recorded_by)
                     VALUES (:e, TO_DATE(:d,'YYYY-MM-DD'), :p, 'PRESENT', SYSTIMESTAMP, SYSTIMESTAMP, :hrs, :l, :al, :pl, 'QR', :u)`,
      { ...b, e: req.user.employeeId, d: day, u: req.user.id });
    }
    await log(h.half === 'AM' ? 'AM_IN' : 'PM_IN');
    return { action: h.half === 'AM' ? 'AM_IN' : 'PM_IN', half: h.half, time: t, late: h.late, project: tok.project_name,
      hours: b.hrs, morning: am, afternoon: pm, session: { am_start: sess.am_start, am_end: sess.am_end, pm_start: sess.pm_start, pm_end: sess.pm_end } };
  }
}));

// Monthly summary per employee
r.get('/summary', allow('attendance'), ah(async (req, res) => {
  const m = parse(month, req.query.month || todayKH().slice(0, 7));
  const rows = await query(`
    SELECT e.id, e.emp_code, e.name_en, e.name_km, e.photo_url,
           COUNT(CASE WHEN a.status = 'PRESENT' THEN 1 END) AS present,
           COUNT(CASE WHEN a.status = 'ABSENT' THEN 1 END) AS absent,
           COUNT(CASE WHEN a.status = 'LEAVE' THEN 1 END) AS leave,
           COUNT(CASE WHEN a.status = 'HOLIDAY' THEN 1 END) AS holiday,
           COUNT(CASE WHEN a.is_late = 'Y' THEN 1 END) AS late,
           COUNT(CASE WHEN a.is_early_leave = 'Y' THEN 1 END) AS early,
           NVL(SUM(a.work_hours), 0) AS hours
      FROM employees e LEFT JOIN attendance a ON a.employee_id = e.id AND TO_CHAR(a.work_date, 'YYYY-MM') = :m
     WHERE e.status IN ('ACTIVE','ON_LEAVE')
     GROUP BY e.id, e.emp_code, e.name_en, e.name_km, e.photo_url ORDER BY e.emp_code`, { m });
  const closed = await one('SELECT closed_at, u.full_name FROM attendance_periods ap LEFT JOIN users u ON u.id = ap.closed_by WHERE period_month = :m', { m });
  res.json({ month: m, rows, closed });
}));

r.post('/periods/:month/close', allow('attendance', 'approve'), ah(async (req, res) => {
  const m = parse(month, req.params.month);
  if (m >= todayKH().slice(0, 7)) throw bad('Only past months can be closed');
  try {
    await tx(async (db) => {
      await db.exec('INSERT INTO attendance_periods (period_month, closed_by) VALUES (:m, :u)', { m, u: req.user.id });
      await audit(req, 'ATTENDANCE_CLOSE', 'attendance_periods', m, null, { month: m }, db);
    });
  } catch (e) { if (e.errorNum === 1) throw conflict('Already closed'); throw e; }
  res.json({ ok: true });
}));

export default r;

/** Great-circle distance in metres. */
function metersBetween(a1, o1, a2, o2) {
  const R = 6371000, r = Math.PI / 180;
  const dA = (a2 - a1) * r, dO = (o2 - o1) * r;
  const h = Math.sin(dA / 2) ** 2 + Math.cos(a1 * r) * Math.cos(a2 * r) * Math.sin(dO / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
