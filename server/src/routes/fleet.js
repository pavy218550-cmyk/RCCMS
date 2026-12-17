// Who holds which vehicle: drivers / operators, hand-over, substitute drivers and self-service take / return.
// Rules are enforced here and by two unique indexes (08_drivers.sql):
//   one ACTIVE holder per vehicle, one ACTIVE vehicle per driver.
import { Router } from 'express';
import { z } from 'zod';
import { query, one, tx } from '../db.js';
import { allow } from '../auth.js';
import { ah, parse, bad, conflict, forbidden, notFound, audit, notify, todayKH, myProjects } from '../lib/util.js';
import { id, date, optText } from '../lib/schemas.js';
import { skillsForMachine, skillByCode } from '../../../shared/skills.js';
import { features } from '../lib/features.js';

const r = Router();

const HOLDER_SELECT = `
  SELECT a.id, a.vehicle_id, a.driver_id, a.holder_role, a.status, TO_CHAR(a.start_date,'YYYY-MM-DD') AS start_date,
         TO_CHAR(a.planned_end,'YYYY-MM-DD') AS planned_end, a.reason, a.replaces_id,
         e.emp_code, e.name_en, e.name_km, e.phone, e.licence_no, e.licence_class, TO_CHAR(e.licence_expiry,'YYYY-MM-DD') AS licence_expiry
    FROM vehicle_assignments a JOIN employees e ON e.id = a.driver_id`;

const BLOCKED_STATUS = ['MAINTENANCE', 'OUT_OF_SERVICE', 'RETIRED'];

/**
 * End substitute periods that are over (planned end before today) and give the vehicle back to the regular driver.
 * Called before every read / change, so no scheduler is needed.
 */
export async function settleSubstitutes(db, today = todayKH()) {
  const due = await db.query(`SELECT id, vehicle_id, replaces_id, TO_CHAR(planned_end,'YYYY-MM-DD') pe FROM vehicle_assignments
                               WHERE status = 'ACTIVE' AND holder_role = 'SUBSTITUTE' AND planned_end < TO_DATE(:d,'YYYY-MM-DD')`, { d: today });
  for (const s of due) {
    await db.exec(`UPDATE vehicle_assignments SET status = 'ENDED', end_date = planned_end, ended_at = SYSTIMESTAMP WHERE id = :id`, { id: s.id });
    await resumePrimary(db, s.vehicle_id, s.replaces_id, today);
  }
  return due.length;
}

/** After a substitute ends: the paused regular driver takes the vehicle back if still able to drive, else the vehicle is free. */
async function resumePrimary(db, vehicleId, primaryId, today) {
  const p = primaryId && await db.one(`SELECT a.id, a.driver_id FROM vehicle_assignments a WHERE a.id = :id AND a.status = 'PAUSED'`, { id: primaryId });
  if (p && !(await ineligible(db, p.driver_id, today, { ignoreVehicle: vehicleId }))) {
    await db.exec(`UPDATE vehicle_assignments SET status = 'ACTIVE' WHERE id = :id`, { id: p.id });
    await db.exec(`UPDATE vehicles SET driver_id = :d WHERE id = :v`, { d: p.driver_id, v: vehicleId });
    return p.driver_id;
  }
  if (p) await db.exec(`UPDATE vehicle_assignments SET status = 'ENDED', end_date = TO_DATE(:t,'YYYY-MM-DD'), ended_at = SYSTIMESTAMP WHERE id = :id`, { id: p.id, t: today });
  await db.exec(`UPDATE vehicles SET driver_id = NULL, status = CASE WHEN status = 'IN_USE' THEN 'AVAILABLE' ELSE status END WHERE id = :v`, { v: vehicleId });
  return null;
}

/** Why this employee cannot drive today (null = OK). */
async function ineligible(db, empId, today, { ignoreVehicle = null } = {}) {
  const e = await db.one(`SELECT e.id, e.name_en, e.status, e.is_driver, e.licence_no, TO_CHAR(e.licence_expiry,'YYYY-MM-DD') AS licence_expiry,
                                 (SELECT l.leave_no FROM leave_requests l WHERE l.employee_id = e.id AND l.status = 'APPROVED'
                                   AND TO_DATE(:d,'YYYY-MM-DD') BETWEEN l.start_date AND l.end_date FETCH FIRST 1 ROWS ONLY) AS on_leave
                            FROM employees e WHERE e.id = :e`, { e: empId, d: today });
  if (!e) return { code: 'NOT_FOUND', message: 'Employee not found' };
  if (e.is_driver !== 'Y') return { code: 'NOT_DRIVER', message: `${e.name_en} is not registered as a driver / operator` };
  if (e.status !== 'ACTIVE') return { code: 'INACTIVE', message: `${e.name_en} is ${e.status.toLowerCase().replace('_', ' ')}` };
  if (!e.licence_no) return { code: 'NO_LICENCE', message: `${e.name_en} has no driving licence number on file` };
  if (e.licence_expiry && e.licence_expiry < today) return { code: 'LICENCE_EXPIRED', message: `${e.name_en}'s driving licence expired on ${e.licence_expiry}` };
  if (e.on_leave) return { code: 'ON_LEAVE', message: `${e.name_en} is on approved leave today (${e.on_leave})` };
  const other = await db.one(`SELECT v.code, v.plate_no FROM vehicle_assignments a JOIN vehicles v ON v.id = a.vehicle_id
                               WHERE a.driver_id = :e AND a.status = 'ACTIVE' AND (:iv IS NULL OR a.vehicle_id <> :iv)`, { e: empId, iv: ignoreVehicle });
  if (other) return { code: 'HOLDS_OTHER', message: `${e.name_en} already holds ${other.code}${other.plate_no ? ` (${other.plate_no})` : ''}` };
  return null;
}

/**
 * Who can take over a vehicle of this type today: active driver with a valid licence, the matching skill
 * (shared/skills.js) and not on leave. People who drive nothing now come first.
 */
export async function substituteCandidates(db, vehicleType, today, exclude = []) {
  const skills = skillsForMachine(vehicleType);
  if (!skills.length) return [];
  const binds = { d: today };
  skills.forEach((s, i) => { binds[`s${i}`] = s; });
  const inList = skills.map((_, i) => `:s${i}`).join(',');
  const rows = await db.query(`
    SELECT e.id, e.emp_code, e.name_en, e.name_km, e.gender, e.photo_url, e.phone, e.licence_class,
           (SELECT LISTAGG(s.skill_code, ',') WITHIN GROUP (ORDER BY s.skill_code) FROM employee_skills s
             WHERE s.employee_id = e.id AND s.skill_code IN (${inList})) AS matched,
           (SELECT v.code FROM vehicle_assignments a JOIN vehicles v ON v.id = a.vehicle_id
             WHERE a.driver_id = e.id AND a.status = 'ACTIVE' FETCH FIRST 1 ROWS ONLY) AS holds_code
      FROM employees e
     WHERE e.status = 'ACTIVE' AND e.is_driver = 'Y' AND e.licence_no IS NOT NULL
       AND (e.licence_expiry IS NULL OR e.licence_expiry >= TO_DATE(:d,'YYYY-MM-DD'))
       AND EXISTS (SELECT 1 FROM employee_skills s WHERE s.employee_id = e.id AND s.skill_code IN (${inList}))
       AND NOT EXISTS (SELECT 1 FROM leave_requests l WHERE l.employee_id = e.id AND l.status = 'APPROVED'
                        AND TO_DATE(:d,'YYYY-MM-DD') BETWEEN l.start_date AND l.end_date)
     ORDER BY CASE WHEN EXISTS (SELECT 1 FROM vehicle_assignments a WHERE a.driver_id = e.id AND a.status = 'ACTIVE') THEN 1 ELSE 0 END, e.emp_code`, binds);
  return rows.filter((r) => !exclude.includes(r.id)).map((r) => ({
    ...r, free: !r.holds_code, skills: (r.matched || '').split(',').filter(Boolean).map((c) => ({ code: c, en: skillByCode[c]?.en, km: skillByCode[c]?.km })),
  }));
}

/** Switch assign_by_skill: a machine goes only to someone with the skill for that machine type (shared/skills.js). */
async function needsSkill(db, vehicleId, employeeId) {
  if (!(await features()).assign_by_skill) return;
  const v = await db.one('SELECT code, vehicle_type FROM vehicles WHERE id = :id', { id: vehicleId });
  const skills = skillsForMachine(v?.vehicle_type);
  if (!skills.length) return; // a type no skill is tied to: no rule
  const binds = { e: employeeId };
  skills.forEach((k, i) => { binds[`s${i}`] = k; });
  const ok = await db.one(`SELECT 1 ok FROM employee_skills WHERE employee_id = :e AND skill_code IN (${skills.map((_, i) => `:s${i}`).join(',')}) FETCH FIRST 1 ROWS ONLY`, binds);
  if (!ok) throw bad(`${v.code} needs the skill: ${skills.map((k) => skillByCode[k]?.en).join(' / ')} (Employees → Skills)`);
}

async function loadVehicle(db, req, vehicleId, { forUpdate = true } = {}) {
  const v = await db.one(`SELECT id, code, name, plate_no, status, project_id, driver_id FROM vehicles WHERE id = :id ${forUpdate ? 'FOR UPDATE' : ''}`, { id: vehicleId });
  if (!v) throw notFound('Vehicle not found');
  if (req.user.ownOnly && v.project_id) {
    const ok = await db.one(`SELECT 1 ok FROM dual WHERE :p IN ${myProjects()}`, { p: v.project_id, me: req.user.employeeId || '-' });
    if (!ok) throw forbidden('This vehicle is on a project you do not manage');
  }
  return v;
}
const holders = (db, vehicleId) => db.query(`${HOLDER_SELECT} WHERE a.vehicle_id = :v AND a.status IN ('ACTIVE','PAUSED') ORDER BY a.status`, { v: vehicleId });
const dup = (e, msg) => { if (e.errorNum === 1) throw conflict(msg); throw e; };

// ---------- Board: every vehicle with its holder, plus alerts ----------
r.get('/board', allow('vehicles'), ah(async (req, res) => {
  const today = todayKH();
  await tx((db) => settleSubstitutes(db, today));
  const [vehicles, hold, alerts, drivers] = await Promise.all([
    query(`SELECT v.id, v.code, v.name, v.vehicle_type, v.brand, v.model, v.plate_no, v.status, v.photo_url, v.project_id, p.name AS project_name,
                  v.engine_hours, v.odometer_km, v.location
             FROM vehicles v LEFT JOIN projects p ON p.id = v.project_id WHERE v.status <> 'RETIRED' ORDER BY v.code`),
    query(`${HOLDER_SELECT} WHERE a.status IN ('ACTIVE','PAUSED')`),
    // Holders who cannot drive today: on approved leave, licence expired, or no longer active.
    query(`SELECT v.id AS vehicle_id, v.code, v.plate_no, v.vehicle_type, e.id AS employee_id, e.name_en, e.name_km,
                  CASE WHEN l.leave_no IS NOT NULL THEN 'ON_LEAVE' WHEN e.licence_expiry < TO_DATE(:d,'YYYY-MM-DD') THEN 'LICENCE_EXPIRED'
                       WHEN e.status <> 'ACTIVE' THEN 'INACTIVE' END AS problem,
                  l.leave_no, TO_CHAR(l.end_date,'YYYY-MM-DD') AS leave_until
             FROM vehicle_assignments a JOIN vehicles v ON v.id = a.vehicle_id JOIN employees e ON e.id = a.driver_id
             LEFT JOIN leave_requests l ON l.employee_id = e.id AND l.status = 'APPROVED' AND TO_DATE(:d,'YYYY-MM-DD') BETWEEN l.start_date AND l.end_date
            WHERE a.status = 'ACTIVE' AND (l.leave_no IS NOT NULL OR e.licence_expiry < TO_DATE(:d,'YYYY-MM-DD') OR e.status <> 'ACTIVE')`, { d: today }),
    query(`SELECT e.id, e.emp_code, e.name_en, e.name_km, e.status, e.phone, e.licence_no, e.licence_class, TO_CHAR(e.licence_expiry,'YYYY-MM-DD') AS licence_expiry,
                  ps.name_en AS position_name, ps.name_km AS position_name_km,
                  (SELECT v.code FROM vehicle_assignments a JOIN vehicles v ON v.id = a.vehicle_id WHERE a.driver_id = e.id AND a.status = 'ACTIVE' FETCH FIRST 1 ROWS ONLY) AS vehicle_code,
                  (SELECT v.id FROM vehicle_assignments a JOIN vehicles v ON v.id = a.vehicle_id WHERE a.driver_id = e.id AND a.status = 'ACTIVE' FETCH FIRST 1 ROWS ONLY) AS vehicle_id,
                  (SELECT a.holder_role FROM vehicle_assignments a WHERE a.driver_id = e.id AND a.status = 'ACTIVE' FETCH FIRST 1 ROWS ONLY) AS holder_role,
                  (SELECT l.leave_no FROM leave_requests l WHERE l.employee_id = e.id AND l.status = 'APPROVED'
                    AND TO_DATE(:d,'YYYY-MM-DD') BETWEEN l.start_date AND l.end_date FETCH FIRST 1 ROWS ONLY) AS on_leave
             FROM employees e LEFT JOIN positions ps ON ps.id = e.position_id
            WHERE e.is_driver = 'Y' AND e.status IN ('ACTIVE','ON_LEAVE') ORDER BY e.emp_code`, { d: today }),
  ]);
  const by = {};
  for (const h of hold) (by[h.vehicle_id] ||= []).push(h);
  const rows = vehicles.map((v) => {
    const hs = by[v.id] || [];
    return { ...v, holder: hs.find((h) => h.status === 'ACTIVE') || null, paused: hs.find((h) => h.status === 'PAUSED') || null };
  });
  // For each driver who cannot drive today: the best person to cover (right skill, free, not on leave).
  await tx(async (db) => {
    for (const a of alerts) a.suggest = (await substituteCandidates(db, a.vehicle_type, today, [a.employee_id])).find((c) => c.free) || null;
  });
  res.json({ today, vehicles: rows, alerts, drivers });
}));

// People who could cover this vehicle (substitute dialog: the first one is picked automatically).
r.get('/vehicles/:id/candidates', allow('vehicles'), ah(async (req, res) => {
  const v = await one(`SELECT v.id, v.vehicle_type, (SELECT a.driver_id FROM vehicle_assignments a WHERE a.vehicle_id = v.id AND a.status = 'ACTIVE' FETCH FIRST 1 ROWS ONLY) AS holder
                         FROM vehicles v WHERE v.id = :id`, { id: req.params.id });
  if (!v) throw notFound('Vehicle not found');
  const rows = await tx((db) => substituteCandidates(db, v.vehicle_type, todayKH(), v.holder ? [v.holder] : []));
  res.json({ vehicle_type: v.vehicle_type, skills: skillsForMachine(v.vehicle_type), rows });
}));

// One vehicle with its holder(s) and hand-over history (the plate look-up card).
r.get('/vehicles/:id', allow('vehicles'), ah(async (req, res) => {
  await tx((db) => settleSubstitutes(db));
  const v = await one(`SELECT v.*, p.name AS project_name, p.code AS project_code FROM vehicles v LEFT JOIN projects p ON p.id = v.project_id WHERE v.id = :id`, { id: req.params.id });
  if (!v) throw notFound('Vehicle not found');
  const [hs, history] = await Promise.all([
    query(`${HOLDER_SELECT} WHERE a.vehicle_id = :v AND a.status IN ('ACTIVE','PAUSED')`, { v: v.id }),
    query(`SELECT a.holder_role, a.status, TO_CHAR(a.start_date,'YYYY-MM-DD') start_date, TO_CHAR(a.end_date,'YYYY-MM-DD') end_date, TO_CHAR(a.planned_end,'YYYY-MM-DD') planned_end, a.reason,
                  e.name_en, e.name_km, e.emp_code
             FROM vehicle_assignments a JOIN employees e ON e.id = a.driver_id WHERE a.vehicle_id = :v
            ORDER BY a.start_date DESC, a.created_at DESC FETCH FIRST 12 ROWS ONLY`, { v: v.id }),
  ]);
  res.json({ vehicle: v, holder: hs.find((h) => h.status === 'ACTIVE') || null, paused: hs.find((h) => h.status === 'PAUSED') || null, history });
}));

// ---------- Manager actions ----------
const assignSchema = z.object({ employee_id: id, replace: z.boolean().optional(), reason: optText(300) });
// Give the vehicle to a driver as its regular driver. If someone holds it, `replace: true` is required (the UI asks first).
r.post('/vehicles/:id/assign', allow('vehicles', 'edit'), ah(async (req, res) => {
  const d = parse(assignSchema, req.body);
  const today = todayKH();
  const out = await tx(async (db) => {
    await settleSubstitutes(db, today);
    const v = await loadVehicle(db, req, req.params.id);
    if (BLOCKED_STATUS.includes(v.status)) throw bad(`${v.code} is ${v.status.toLowerCase().replace(/_/g, ' ')} — it cannot be handed out`);
    const hs = await holders(db, v.id);
    const cur = hs.find((h) => h.status === 'ACTIVE');
    if (cur?.driver_id === d.employee_id) throw conflict(`${cur.name_en} already holds ${v.code}`);
    const why = await ineligible(db, d.employee_id, today, { ignoreVehicle: v.id });
    if (why) throw conflict(why.message);
    await needsSkill(db, v.id, d.employee_id);
    if (hs.length && !d.replace) {
      throw Object.assign(conflict(`${v.code} is held by ${cur?.name_en || hs[0].name_en} — confirm to replace`), { details: { holder: cur || hs[0] } });
    }
    for (const h of hs) {
      await db.exec(`UPDATE vehicle_assignments SET status = 'ENDED', end_date = TO_DATE(:t,'YYYY-MM-DD'), ended_by = :u, ended_at = SYSTIMESTAMP WHERE id = :id`,
        { id: h.id, t: today, u: req.user.id });
    }
    try {
      await db.exec(`INSERT INTO vehicle_assignments (vehicle_id, driver_id, project_id, start_date, assigned_by, holder_role, status, reason)
                     VALUES (:v, :e, :p, TO_DATE(:t,'YYYY-MM-DD'), :u, 'PRIMARY', 'ACTIVE', :r)`,
      { v: v.id, e: d.employee_id, p: v.project_id, t: today, u: req.user.id, r: d.reason || null });
    } catch (e) { dup(e, 'This driver or vehicle was just assigned by someone else — reload'); }
    await db.exec(`UPDATE vehicles SET driver_id = :e, status = CASE WHEN status = 'AVAILABLE' THEN 'IN_USE' ELSE status END WHERE id = :v`, { e: d.employee_id, v: v.id });
    await audit(req, 'VEHICLE_ASSIGN', 'vehicles', v.code, hs.length ? { holders: hs.map((h) => h.emp_code) } : null, { driver: d.employee_id, reason: d.reason }, db);
    return { ok: true };
  });
  res.json(out);
}));

const subSchema = z.object({ employee_id: id, until: date, reason: z.string().trim().min(2).max(300) });
// The regular driver has a problem (sick, leave, rest): a substitute drives until `until`, then the vehicle goes back automatically.
r.post('/vehicles/:id/substitute', allow('vehicles', 'edit'), ah(async (req, res) => {
  const d = parse(subSchema, req.body);
  const today = todayKH();
  if (d.until < today) throw bad('The end date must be today or later');
  const out = await tx(async (db) => {
    await settleSubstitutes(db, today);
    const v = await loadVehicle(db, req, req.params.id);
    const hs = await holders(db, v.id);
    const primary = hs.find((h) => h.holder_role === 'PRIMARY');
    const sub = hs.find((h) => h.holder_role === 'SUBSTITUTE');
    if (!primary) throw bad(`${v.code} has no regular driver — use "Assign driver" instead`);
    if (primary.driver_id === d.employee_id) throw bad('The substitute must be a different person');
    const why = await ineligible(db, d.employee_id, today, { ignoreVehicle: v.id });
    if (why) throw conflict(why.message);
    await needsSkill(db, v.id, d.employee_id);
    if (sub) {
      // Changing the substitute: end the current one, keep the regular driver paused.
      await db.exec(`UPDATE vehicle_assignments SET status = 'ENDED', end_date = TO_DATE(:t,'YYYY-MM-DD'), ended_by = :u, ended_at = SYSTIMESTAMP WHERE id = :id`,
        { id: sub.id, t: today, u: req.user.id });
    } else {
      await db.exec(`UPDATE vehicle_assignments SET status = 'PAUSED' WHERE id = :id`, { id: primary.id });
    }
    try {
      await db.exec(`INSERT INTO vehicle_assignments (vehicle_id, driver_id, project_id, start_date, assigned_by, holder_role, status, planned_end, replaces_id, reason)
                     VALUES (:v, :e, :p, TO_DATE(:t,'YYYY-MM-DD'), :u, 'SUBSTITUTE', 'ACTIVE', TO_DATE(:pe,'YYYY-MM-DD'), :rid, :r)`,
      { v: v.id, e: d.employee_id, p: v.project_id, t: today, u: req.user.id, pe: d.until, rid: primary.id, r: d.reason });
    } catch (e) { dup(e, 'This driver was just given another vehicle — reload'); }
    await db.exec(`UPDATE vehicles SET driver_id = :e WHERE id = :v`, { e: d.employee_id, v: v.id });
    const u = await db.one(`SELECT id FROM users WHERE employee_id = :e AND status = 'ACTIVE' FETCH FIRST 1 ROWS ONLY`, { e: d.employee_id });
    if (u) await notify(db, { userId: u.id, title: `You drive ${v.code}${v.plate_no ? ` (${v.plate_no})` : ''} until ${d.until}`, message: `Substitute for ${primary.name_en}: ${d.reason}`, link: '/my' });
    await audit(req, 'VEHICLE_SUBSTITUTE', 'vehicles', v.code, { driver: primary.emp_code }, { substitute: d.employee_id, until: d.until, reason: d.reason }, db);
    return { ok: true };
  });
  res.json(out);
}));

// End the substitute now and give the vehicle back to the regular driver.
r.post('/vehicles/:id/return', allow('vehicles', 'edit'), ah(async (req, res) => {
  const today = todayKH();
  const out = await tx(async (db) => {
    await settleSubstitutes(db, today);
    const v = await loadVehicle(db, req, req.params.id);
    const sub = (await holders(db, v.id)).find((h) => h.holder_role === 'SUBSTITUTE' && h.status === 'ACTIVE');
    if (!sub) throw bad(`${v.code} has no substitute driver`);
    await db.exec(`UPDATE vehicle_assignments SET status = 'ENDED', end_date = TO_DATE(:t,'YYYY-MM-DD'), ended_by = :u, ended_at = SYSTIMESTAMP WHERE id = :id`,
      { id: sub.id, t: today, u: req.user.id });
    const back = await resumePrimary(db, v.id, sub.replaces_id, today);
    await audit(req, 'VEHICLE_RETURN', 'vehicles', v.code, { substitute: sub.emp_code }, { driver: back }, db);
    return { ok: true, resumed: !!back };
  });
  res.json(out);
}));

// Nobody holds the vehicle any more (parked at the yard).
r.post('/vehicles/:id/release', allow('vehicles', 'edit'), ah(async (req, res) => {
  const today = todayKH();
  await tx(async (db) => {
    const v = await loadVehicle(db, req, req.params.id);
    const hs = await holders(db, v.id);
    if (!hs.length) throw bad(`${v.code} has no driver`);
    await db.exec(`UPDATE vehicle_assignments SET status = 'ENDED', end_date = TO_DATE(:t,'YYYY-MM-DD'), ended_by = :u, ended_at = SYSTIMESTAMP
                    WHERE vehicle_id = :v AND status IN ('ACTIVE','PAUSED')`, { v: v.id, t: today, u: req.user.id });
    await db.exec(`UPDATE vehicles SET driver_id = NULL, status = CASE WHEN status = 'IN_USE' THEN 'AVAILABLE' ELSE status END WHERE id = :v`, { v: v.id });
    await audit(req, 'VEHICLE_RELEASE', 'vehicles', v.code, { holders: hs.map((h) => h.emp_code) }, null, db);
  });
  res.json({ ok: true });
}));

// ---------- Driver self-service ----------
const meDriver = async (db, req) => {
  if (!req.user.employeeId) throw forbidden('Your login is not linked to an employee record');
  const e = await db.one(`SELECT is_driver FROM employees WHERE id = :e`, { e: req.user.employeeId });
  if (e?.is_driver !== 'Y') throw forbidden('Only employees registered as drivers / operators can take a vehicle');
};

r.get('/me', ah(async (req, res) => {
  const today = todayKH();
  await tx((db) => settleSubstitutes(db, today));
  if (!req.user.employeeId) return res.json({ driver: false });
  const e = await one(`SELECT is_driver, licence_no, licence_class, TO_CHAR(licence_expiry,'YYYY-MM-DD') licence_expiry FROM employees WHERE id = :e`, { e: req.user.employeeId });
  if (e?.is_driver !== 'Y') return res.json({ driver: false });
  const mine = await one(`SELECT a.holder_role, TO_CHAR(a.start_date,'YYYY-MM-DD') start_date, TO_CHAR(a.planned_end,'YYYY-MM-DD') planned_end, a.reason,
                                 v.id, v.code, v.name, v.vehicle_type, v.plate_no, v.brand, v.model, v.photo_url, v.status, v.engine_hours, v.odometer_km, p.name AS project_name
                            FROM vehicle_assignments a JOIN vehicles v ON v.id = a.vehicle_id LEFT JOIN projects p ON p.id = v.project_id
                           WHERE a.driver_id = :e AND a.status = 'ACTIVE'`, { e: req.user.employeeId });
  // Vehicles nobody holds and that can be driven.
  const free = mine ? [] : await query(`SELECT v.id, v.code, v.name, v.vehicle_type, v.plate_no, v.brand, v.model, v.photo_url, v.status, p.name AS project_name
                                          FROM vehicles v LEFT JOIN projects p ON p.id = v.project_id
                                         WHERE v.status IN ('AVAILABLE','IN_USE')
                                           AND NOT EXISTS (SELECT 1 FROM vehicle_assignments a WHERE a.vehicle_id = v.id AND a.status IN ('ACTIVE','PAUSED'))
                                         ORDER BY v.code`);
  const why = await tx((db) => ineligible(db, req.user.employeeId, today));
  res.json({ driver: true, licence: e, vehicle: mine, free, blocked: why && why.code !== 'HOLDS_OTHER' ? why : null });
}));

r.post('/me/take', ah(async (req, res) => {
  const { vehicle_id } = parse(z.object({ vehicle_id: id }), req.body);
  const today = todayKH();
  const out = await tx(async (db) => {
    await meDriver(db, req);
    await settleSubstitutes(db, today);
    const v = await db.one(`SELECT id, code, plate_no, status, project_id FROM vehicles WHERE id = :id FOR UPDATE`, { id: vehicle_id });
    if (!v) throw notFound('Vehicle not found');
    if (!['AVAILABLE', 'IN_USE'].includes(v.status)) throw bad(`${v.code} is ${v.status.toLowerCase().replace(/_/g, ' ')}`);
    const held = (await holders(db, v.id))[0];
    if (held) throw conflict(`${v.code} is already held by ${held.name_en}`);
    const why = await ineligible(db, req.user.employeeId, today);
    if (why) throw conflict(why.message);
    try {
      await db.exec(`INSERT INTO vehicle_assignments (vehicle_id, driver_id, project_id, start_date, assigned_by, holder_role, status, reason)
                     VALUES (:v, :e, :p, TO_DATE(:t,'YYYY-MM-DD'), :u, 'PRIMARY', 'ACTIVE', 'Taken by the driver')`,
      { v: v.id, e: req.user.employeeId, p: v.project_id, t: today, u: req.user.id });
    } catch (e) { dup(e, 'Someone took this vehicle a moment ago — choose another'); }
    await db.exec(`UPDATE vehicles SET driver_id = :e, status = 'IN_USE' WHERE id = :v`, { e: req.user.employeeId, v: v.id });
    await audit(req, 'VEHICLE_TAKE', 'vehicles', v.code, null, { driver: req.user.employeeId }, db);
    return { ok: true, code: v.code, plate_no: v.plate_no };
  });
  res.json(out);
}));

r.post('/me/release', ah(async (req, res) => {
  const today = todayKH();
  const out = await tx(async (db) => {
    await meDriver(db, req);
    const a = await db.one(`SELECT a.id, a.vehicle_id, a.holder_role, a.replaces_id, v.code FROM vehicle_assignments a JOIN vehicles v ON v.id = a.vehicle_id
                             WHERE a.driver_id = :e AND a.status = 'ACTIVE' FOR UPDATE OF a.status`, { e: req.user.employeeId });
    if (!a) throw bad('You do not hold a vehicle');
    await db.exec(`UPDATE vehicle_assignments SET status = 'ENDED', end_date = TO_DATE(:t,'YYYY-MM-DD'), ended_by = :u, ended_at = SYSTIMESTAMP WHERE id = :id`,
      { id: a.id, t: today, u: req.user.id });
    if (a.holder_role === 'SUBSTITUTE') await resumePrimary(db, a.vehicle_id, a.replaces_id, today);
    else await db.exec(`UPDATE vehicles SET driver_id = NULL, status = CASE WHEN status = 'IN_USE' THEN 'AVAILABLE' ELSE status END WHERE id = :v`, { v: a.vehicle_id });
    await audit(req, 'VEHICLE_HAND_BACK', 'vehicles', a.code, null, { driver: req.user.employeeId }, db);
    return { ok: true, code: a.code };
  });
  res.json(out);
}));

export default r;
