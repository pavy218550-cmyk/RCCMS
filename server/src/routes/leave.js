// Leave requests (សុំច្បាប់): employees ask, HR / Admin approve. Approved days are written into attendance as LEAVE.
import { Router } from 'express';
import { z } from 'zod';
import { crud } from '../lib/crud.js';
import { allow } from '../auth.js';
import { query, one, tx } from '../db.js';
import { ah, parse, bad, forbidden, notFound, conflict, audit, getSettings, myProjects, nextNumber, notify, todayKH } from '../lib/util.js';
import { substituteCandidates } from './fleet.js';
import { date, id, optText } from '../lib/schemas.js';

/** Working days in [start, end]: Monday–Saturday (Sunday is the weekly rest day). A half day counts 0.5. */
export function leaveDays(start, end, half = 'N') {
  const s = new Date(`${start}T00:00:00Z`), e = new Date(`${end}T00:00:00Z`);
  if (Number.isNaN(s) || Number.isNaN(e) || e < s) return 0;
  const days = [];
  for (let d = new Date(s); d <= e; d.setUTCDate(d.getUTCDate() + 1)) if (d.getUTCDay() !== 0) days.push(d.toISOString().slice(0, 10));
  if (half !== 'N') return days.length ? 0.5 : 0;
  return days.length;
}
export function workingDates(start, end) {
  const out = [];
  for (let d = new Date(`${start}T00:00:00Z`); d <= new Date(`${end}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)) if (d.getUTCDay() !== 0) out.push(d.toISOString().slice(0, 10));
  return out;
}

/** Days allowed this year. Annual leave is 1.5 days per month of service (Labour Law art. 166), so a new joiner gets a share. */
function entitlement(type, joinDate, year) {
  if (type.days_per_year == null) return null;
  const perYear = Number(type.days_per_year);
  if (type.code !== 'ANNUAL' || !joinDate) return perYear;
  const j = new Date(joinDate);
  if (j.getUTCFullYear() > year) return 0;
  if (j.getUTCFullYear() < year) return perYear;
  const months = 12 - j.getUTCMonth();
  return Math.min(perYear, Math.floor(months * 1.5 * 2) / 2);
}

export async function balanceFor(db, employeeId, year) {
  const [types, emp, usage] = await Promise.all([
    db.query(`SELECT code, name_en, name_km, days_per_year, paid, needs_document, color FROM leave_types WHERE active = 'Y' ORDER BY sort_order`),
    db.one('SELECT join_date FROM employees WHERE id = :id', { id: employeeId }),
    db.query(`SELECT leave_type, status, SUM(days) days FROM leave_requests
               WHERE employee_id = :id AND status IN ('APPROVED','PENDING') AND TO_CHAR(start_date,'YYYY') = :y GROUP BY leave_type, status`,
    { id: employeeId, y: String(year) }),
  ]);
  return types.map((t) => {
    const used = Number(usage.find((u) => u.leave_type === t.code && u.status === 'APPROVED')?.days || 0);
    const pending = Number(usage.find((u) => u.leave_type === t.code && u.status === 'PENDING')?.days || 0);
    const entitled = entitlement(t, emp?.join_date, year);
    return { ...t, entitled, used, pending, remaining: entitled == null ? null : Math.max(0, entitled - used - pending) };
  });
}

const reqSchema = z.object({
  employee_id: id,
  leave_type: z.string().trim().toUpperCase().max(20),
  start_date: date,
  end_date: date,
  half_day: z.enum(['N', 'AM', 'PM']).default('N'),
  reason: optText(500),
  contact_phone: optText(30),
});

/** Validate and insert a request. Shared by HR (POST /leave) and self-service (POST /me/leave). */
export async function submitLeave(db, d, req) {
  if (d.end_date < d.start_date) throw bad('The end date is before the start date');
  if (d.half_day !== 'N' && d.end_date !== d.start_date) throw bad('A half day must start and end on the same date');
  if (d.start_date.slice(0, 4) !== d.end_date.slice(0, 4)) throw bad('Leave that crosses the new year must be split into two requests');
  const emp = await db.one(`SELECT id, emp_code, name_en, status FROM employees WHERE id = :id`, { id: d.employee_id });
  if (!emp) throw bad('Employee not found');
  if (!['ACTIVE', 'ON_LEAVE'].includes(emp.status)) throw bad('This employee is not active');
  const type = await db.one(`SELECT * FROM leave_types WHERE code = :c AND active = 'Y'`, { c: d.leave_type });
  if (!type) throw bad('Unknown leave type');
  const days = leaveDays(d.start_date, d.end_date, d.half_day);
  if (!days) throw bad('There are no working days in this range (Sunday is not counted)');
  const clash = await db.one(`SELECT leave_no FROM leave_requests WHERE employee_id = :e AND status IN ('PENDING','APPROVED')
                                AND start_date <= TO_DATE(:en,'YYYY-MM-DD') AND end_date >= TO_DATE(:st,'YYYY-MM-DD') FETCH FIRST 1 ROWS ONLY`,
  { e: d.employee_id, st: d.start_date, en: d.end_date });
  if (clash) throw conflict(`These dates overlap request ${clash.leave_no}`);
  const closed = await db.one(`SELECT period_month FROM attendance_periods WHERE period_month IN (:a, :b) FETCH FIRST 1 ROWS ONLY`,
    { a: d.start_date.slice(0, 7), b: d.end_date.slice(0, 7) });
  if (closed) throw bad(`Attendance for ${closed.period_month} is already closed`);
  const bal = (await balanceFor(db, d.employee_id, Number(d.start_date.slice(0, 4)))).find((b) => b.code === type.code);
  if (bal?.remaining != null && days > bal.remaining) throw bad(`Not enough ${type.name_en.toLowerCase()} left: ${bal.remaining} day(s) available, ${days} requested`);
  const no = await nextNumber(db, 'leave_requests', 'leave_no', `LV-${d.start_date.slice(0, 4)}-`, 4);
  const ins = await db.exec(`INSERT INTO leave_requests (leave_no, employee_id, leave_type, start_date, end_date, half_day, days, reason, contact_phone, status, created_by)
                 VALUES (:no, :e, :t, TO_DATE(:s,'YYYY-MM-DD'), TO_DATE(:en,'YYYY-MM-DD'), :h, :days, :r, :ph, 'PENDING', :u)`,
  { no, e: d.employee_id, t: type.code, s: d.start_date, en: d.end_date, h: d.half_day, days, r: d.reason, ph: d.contact_phone, u: req.user.id });
  await notify(db, { role: 'HR', title: `Leave request ${no}`, message: `${emp.name_en}: ${type.name_en}, ${d.start_date} → ${d.end_date} (${days} d)`, link: '/leave', severity: 'WARN' });
  await audit(req, 'LEAVE_REQUEST', 'leave_requests', no, null, { ...d, days }, db);
  const row = await db.one('SELECT id FROM leave_requests WHERE leave_no = :no', { no });
  return { id: row.id, leave_no: no, days, rows: ins.rowsAffected };
}

const SELECT = `
  SELECT l.id, l.leave_no, l.employee_id, e.emp_code, e.name_en, e.name_km, e.photo_url, l.leave_type, t.name_en AS type_en, t.name_km AS type_km,
         t.color AS type_color, t.paid, t.needs_document, l.start_date, l.end_date, l.half_day, l.days, l.reason, l.contact_phone, l.status,
         l.decision_note, l.decided_at, d.full_name AS decided_by_name, l.created_by, c.full_name AS created_by_name, l.created_at
    FROM leave_requests l JOIN employees e ON e.id = l.employee_id JOIN leave_types t ON t.code = l.leave_type
    LEFT JOIN users d ON d.id = l.decided_by LEFT JOIN users c ON c.id = l.created_by`;

const r = Router();

r.get('/types', ah(async (req, res) => {
  res.json(await query(`SELECT code, name_en, name_km, days_per_year, paid, needs_document, color FROM leave_types WHERE active = 'Y' ORDER BY sort_order`));
}));

r.get('/balance', allow('leave', 'view'), ah(async (req, res) => {
  const year = Number(req.query.year) || Number(todayKH().slice(0, 4));
  if (req.query.employee_id) {
    if (req.user.ownOnly) {
      const ok = await one(`SELECT 1 ok FROM project_assignments WHERE employee_id = :e AND end_date IS NULL AND project_id IN ${myProjects()}`,
        { e: req.query.employee_id, me: req.user.employeeId || '-' });
      if (!ok && req.query.employee_id !== req.user.employeeId) throw forbidden();
    }
    return res.json(await balanceFor({ query, one }, String(req.query.employee_id), year));
  }
  // Summary for everyone the user may see: annual leave used / left.
  const rows = await query(`SELECT e.id, e.emp_code, e.name_en, e.name_km, e.join_date,
       NVL(SUM(CASE WHEN l.leave_type = 'ANNUAL' AND l.status = 'APPROVED' THEN l.days END), 0) annual_used,
       NVL(SUM(CASE WHEN l.leave_type = 'SICK' AND l.status = 'APPROVED' THEN l.days END), 0) sick_used,
       NVL(SUM(CASE WHEN l.status = 'APPROVED' THEN l.days END), 0) total_used,
       NVL(SUM(CASE WHEN l.status = 'PENDING' THEN l.days END), 0) pending
     FROM employees e LEFT JOIN leave_requests l ON l.employee_id = e.id AND TO_CHAR(l.start_date,'YYYY') = :y
    WHERE e.status IN ('ACTIVE','ON_LEAVE') ${req.user.ownOnly ? `AND e.id IN (SELECT employee_id FROM project_assignments WHERE end_date IS NULL AND project_id IN ${myProjects()})` : ''}
    GROUP BY e.id, e.emp_code, e.name_en, e.name_km, e.join_date ORDER BY e.emp_code`,
  req.user.ownOnly ? { y: String(year), me: req.user.employeeId || '-' } : { y: String(year) });
  const annual = { code: 'ANNUAL', days_per_year: 18 };
  res.json(rows.map((x) => ({ ...x, annual_entitled: entitlement(annual, x.join_date, year) })));
}));

r.post('/', allow('leave', 'edit'), ah(async (req, res) => {
  const d = parse(reqSchema, req.body);
  const out = await tx((db) => submitLeave(db, d, req));
  res.status(201).json(out);
}));

async function decide(req, decision) {
  const s = await getSettings();
  const b = parse(z.object({ note: optText(500), reason: optText(500) }), req.body || {});
  const note = b.note || b.reason;
  if (decision === 'REJECTED' && !note) throw bad('Please give a reason for the rejection');
  return tx(async (db) => {
    const l = await db.one(`SELECT l.*, TO_CHAR(l.start_date,'YYYY-MM-DD') s, TO_CHAR(l.end_date,'YYYY-MM-DD') e, t.name_en type_en
                              FROM leave_requests l JOIN leave_types t ON t.code = l.leave_type WHERE l.id = :id FOR UPDATE OF l.status`, { id: req.params.id });
    if (!l) throw notFound();
    if (l.status !== 'PENDING') throw bad(`Already ${l.status.toLowerCase()}`);
    const self = l.employee_id === req.user.employeeId || l.created_by === req.user.id;
    if (self && s.allow_self_approval !== 'true') throw forbidden('You cannot decide on your own leave request');
    if (req.user.ownOnly) {
      const ok = await db.one(`SELECT 1 ok FROM project_assignments WHERE employee_id = :e AND end_date IS NULL AND project_id IN ${myProjects()}`,
        { e: l.employee_id, me: req.user.employeeId || '-' });
      if (!ok) throw forbidden();
    }
    let written = 0;
    if (decision === 'APPROVED' && l.half_day === 'N') {
      const dates = workingDates(l.s, l.e);
      const worked = await db.query(`SELECT TO_CHAR(work_date,'YYYY-MM-DD') d FROM attendance WHERE employee_id = :e AND status = 'PRESENT'
                                       AND work_date BETWEEN TO_DATE(:s,'YYYY-MM-DD') AND TO_DATE(:en,'YYYY-MM-DD')`, { e: l.employee_id, s: l.s, en: l.e });
      if (worked.length) throw bad(`The employee was present on ${worked.map((w) => w.d).join(', ')} — shorten the request first`);
      for (const d of dates) {
        const res = await db.exec(`MERGE INTO attendance a USING (SELECT :e emp, TO_DATE(:d,'YYYY-MM-DD') wd FROM dual) x
                                    ON (a.employee_id = x.emp AND a.work_date = x.wd)
                                    WHEN MATCHED THEN UPDATE SET a.status = 'LEAVE', a.leave_id = :lid, a.notes = :n, a.updated_at = SYSTIMESTAMP, a.recorded_by = :u
                                    WHEN NOT MATCHED THEN INSERT (employee_id, work_date, status, method, notes, recorded_by, leave_id)
                                                          VALUES (x.emp, x.wd, 'LEAVE', 'MANUAL', :n, :u, :lid)`,
        { e: l.employee_id, d, lid: l.id, n: `${l.leave_no} ${l.type_en}`, u: req.user.id });
        written += res.rowsAffected || 0;
      }
    }
    await db.exec(`UPDATE leave_requests SET status = :st, decision_note = :n, decided_by = :u, decided_at = SYSTIMESTAMP WHERE id = :id`,
      { st: decision, n: note, u: req.user.id, id: l.id });
    const user = await db.one('SELECT id FROM users WHERE employee_id = :e AND status = \'ACTIVE\' FETCH FIRST 1 ROWS ONLY', { e: l.employee_id });
    if (user) {
      await notify(db, { userId: user.id, title: `Leave ${l.leave_no} ${decision.toLowerCase()}`, link: '/my',
        message: `${l.type_en} ${l.s} → ${l.e}${note ? ` — ${note}` : ''}`, severity: decision === 'APPROVED' ? 'INFO' : 'WARN' });
    }
    // A driver going on leave still holds a vehicle: tell the fleet managers to name a substitute.
    let vehicle = null;
    if (decision === 'APPROVED') {
      vehicle = await db.one(`SELECT v.code, v.plate_no, v.vehicle_type, e.name_en FROM vehicle_assignments a JOIN vehicles v ON v.id = a.vehicle_id JOIN employees e ON e.id = a.driver_id
                               WHERE a.driver_id = :e AND a.status = 'ACTIVE'`, { e: l.employee_id });
      if (vehicle) {
        // Someone else with the same skill who drives nothing now (shared/skills.js), so the manager can confirm in one click.
        const pick = (await substituteCandidates(db, vehicle.vehicle_type, l.s, [l.employee_id])).find((c) => c.free) || null;
        vehicle.suggest = pick ? { id: pick.id, emp_code: pick.emp_code, name_en: pick.name_en, name_km: pick.name_km } : null;
        for (const role of ['PM']) {
          await notify(db, { role, severity: 'WARN', link: '/drivers', title: `${vehicle.code} needs a substitute driver`,
            message: `${vehicle.name_en} is on leave ${l.s} → ${l.e} (${l.leave_no})${pick ? `. Suggested: ${pick.emp_code} ${pick.name_en}` : '. Nobody free with the right skill'}` });
        }
      }
    }
    await audit(req, `LEAVE_${decision}`, 'leave_requests', l.leave_no, { status: l.status }, { status: decision, note, attendance_days: written }, db);
    return { ok: true, attendance_days: written, vehicle };
  });
}

/** Cancel a request. The employee may withdraw their own PENDING request; an approver may also cancel an APPROVED one. */
export async function cancelLeave(req, leaveId, { asOwner }) {
  return tx(async (db) => {
    const l = await db.one(`SELECT l.*, TO_CHAR(l.start_date,'YYYY-MM-DD') s, TO_CHAR(l.end_date,'YYYY-MM-DD') e FROM leave_requests l WHERE id = :id FOR UPDATE`, { id: leaveId });
    if (!l) throw notFound();
    if (asOwner && l.employee_id !== req.user.employeeId) throw forbidden();
    if (asOwner && l.status !== 'PENDING') throw bad('Only a pending request can be withdrawn — ask HR to cancel an approved one');
    if (!['PENDING', 'APPROVED'].includes(l.status)) throw bad(`Already ${l.status.toLowerCase()}`);
    const closed = await db.one(`SELECT period_month FROM attendance_periods WHERE period_month IN (:a, :b) FETCH FIRST 1 ROWS ONLY`, { a: l.s.slice(0, 7), b: l.e.slice(0, 7) });
    if (l.status === 'APPROVED' && closed) throw bad(`Attendance for ${closed.period_month} is closed`);
    const removed = await db.exec(`DELETE FROM attendance WHERE leave_id = :id AND status = 'LEAVE'`, { id: l.id });
    await db.exec(`UPDATE leave_requests SET status = 'CANCELLED', decided_by = :u, decided_at = SYSTIMESTAMP WHERE id = :id`, { u: req.user.id, id: l.id });
    await audit(req, 'LEAVE_CANCEL', 'leave_requests', l.leave_no, { status: l.status }, { status: 'CANCELLED', attendance_removed: removed.rowsAffected || 0 }, db);
    return { ok: true };
  });
}

r.post('/:id/approve', allow('leave', 'approve'), ah(async (req, res) => res.json(await decide(req, 'APPROVED'))));
r.post('/:id/reject', allow('leave', 'approve'), ah(async (req, res) => res.json(await decide(req, 'REJECTED'))));
r.post('/:id/cancel', allow('leave', 'approve'), ah(async (req, res) => res.json(await cancelLeave(req, req.params.id, { asOwner: false }))));

r.use(crud({
  module: 'leave',
  table: 'leave_requests',
  select: SELECT,
  search: ['name_en', 'name_km', 'emp_code', 'leave_no', 'reason'],
  filters: { status: 'status', employee_id: 'employee_id', leave_type: 'leave_type', month: 'month:start_date', from: 'end_date>=', to: 'start_date<=' },
  orderBy: "CASE status WHEN 'PENDING' THEN 0 ELSE 1 END, start_date DESC",
  scope: (req) => (req.user.ownOnly
    ? { sql: `(employee_id IN (SELECT employee_id FROM project_assignments WHERE end_date IS NULL AND project_id IN ${myProjects()}) OR employee_id = :me)`,
      binds: { me: req.user.employeeId || '-' } }
    : null),
}));

export default r;
