// Crew machines and fuel per crew.
//  - Each machine (vehicle) can belong to one crew. The crew's fuel need = Σ machine liters/hour × hours/day.
//  - Fuel is handed out per crew (one fuel record for the whole crew), so nobody has to log every machine.
//  - Seeing: crews / fuel / vehicles viewers, and the crew's own foreman. Changing: crews or vehicles editors.
import { Router } from 'express';
import { z } from 'zod';
import { query, one, tx } from '../db.js';
import { can } from '../lib/permissions.js';
import { ah, parse, bad, conflict, forbidden, notFound, audit, todayKH, myProjects } from '../lib/util.js';
import { id } from '../lib/schemas.js';
import { crewPlan, WORK_DAYS_MONTH, TYPE_RATE_LPH } from '../lib/fuelplan.js';

const r = Router();

const canView = (req) => ['crews', 'fuel', 'vehicles'].some((m) => can(req.user.role, m, 'view'));
const canEdit = (req) => can(req.user.role, 'crews', 'edit') || can(req.user.role, 'vehicles', 'edit');

async function loadCrew(crewId) {
  const c = await one(`SELECT id, code, name, status, project_id, foreman_id FROM crews WHERE id = :id`, { id: crewId });
  if (!c) throw notFound('Crew not found');
  return c;
}
async function inScope(req, crew) {
  if (!req.user.ownOnly || (req.user.employeeId && crew.foreman_id === req.user.employeeId)) return true;
  if (!crew.project_id) return false;
  return !!(await one(`SELECT 1 ok FROM dual WHERE :p IN ${myProjects()}`, { p: crew.project_id, me: req.user.employeeId || '-' }));
}
async function assertSee(req, crew) {
  const foreman = req.user.employeeId && crew.foreman_id === req.user.employeeId;
  if (!foreman && !canView(req)) throw forbidden();
  if (!(await inScope(req, crew))) throw forbidden('Not your project');
}
async function assertEdit(req, crew) {
  if (!canEdit(req)) throw forbidden('Only a crew or vehicle manager can change crew machines');
  if (!(await inScope(req, crew))) throw forbidden('Not your project');
}

const MACHINE_SELECT = `
  SELECT v.id, v.code, v.name, v.vehicle_type, v.brand, v.model, v.plate_no, v.status, v.photo_url, v.fuel_type,
         v.fuel_rate_lph, v.hours_per_day, v.crew_id,
         a.driver_id, e.emp_code AS driver_code, e.name_en AS driver_name, e.name_km AS driver_name_km, e.gender AS driver_gender,
         e.photo_url AS driver_photo, a.holder_role
    FROM vehicles v
    LEFT JOIN vehicle_assignments a ON a.vehicle_id = v.id AND a.status = 'ACTIVE'
    LEFT JOIN employees e ON e.id = a.driver_id`;

/** Liters handed out this month to the crew (crew records + records for its machines). */
async function issuedThisMonth(crewId, month) {
  const x = await one(`
    SELECT NVL(SUM(f.liters),0) AS liters,
           NVL(SUM(CASE WHEN f.currency='KHR' THEN f.total_amount/f.exchange_rate ELSE f.total_amount END),0) AS cost_usd
      FROM fuel_records f
     WHERE TO_CHAR(f.fuel_date,'YYYY-MM') = :m
       AND (f.crew_id = :c OR f.vehicle_id IN (SELECT id FROM vehicles WHERE crew_id = :c))`, { c: crewId, m: month });
  return { liters: Number(x.liters), cost_usd: Math.round(Number(x.cost_usd) * 100) / 100 };
}

const daysParam = (req) => {
  const n = parseInt(req.query.days, 10);
  return Number.isFinite(n) && n >= 1 && n <= 62 ? n : WORK_DAYS_MONTH;
};

// ---------- board: every active crew with its machines and fuel need ----------
r.get('/', ah(async (req, res) => {
  if (!canView(req)) throw forbidden();
  const days = daysParam(req);
  const month = todayKH().slice(0, 7);
  const scope = req.user.ownOnly ? `AND c.project_id IN ${myProjects()}` : '';
  const crews = await query(`
    SELECT c.id, c.code, c.name, c.project_id, p.code AS project_code, p.name AS project_name,
           f.name_en AS foreman_name, f.name_km AS foreman_name_km
      FROM crews c JOIN employees f ON f.id = c.foreman_id LEFT JOIN projects p ON p.id = c.project_id
     WHERE c.status = 'ACTIVE' ${scope} ORDER BY c.code`, req.user.ownOnly ? { me: req.user.employeeId || '-' } : {});
  const machines = await query(`${MACHINE_SELECT} WHERE v.crew_id IS NOT NULL AND v.status <> 'RETIRED' ORDER BY v.code`);
  const issued = await query(`
    SELECT NVL(f.crew_id, v.crew_id) AS crew_id, SUM(f.liters) AS liters
      FROM fuel_records f LEFT JOIN vehicles v ON v.id = f.vehicle_id
     WHERE TO_CHAR(f.fuel_date,'YYYY-MM') = :m AND NVL(f.crew_id, v.crew_id) IS NOT NULL
     GROUP BY NVL(f.crew_id, v.crew_id)`, { m: month });
  const issuedBy = Object.fromEntries(issued.map((i) => [i.crew_id, Number(i.liters)]));
  const rows = crews.map((c) => {
    const plan = crewPlan(machines.filter((m) => m.crew_id === c.id), days);
    return { ...c, ...plan, issued_liters: issuedBy[c.id] || 0 };
  });
  const unassigned = Number((await one(`SELECT COUNT(*) n FROM vehicles WHERE crew_id IS NULL AND status <> 'RETIRED'`)).n);
  res.json({ month, days, crews: rows, unassigned, type_rates: TYPE_RATE_LPH,
    total_daily: rows.reduce((s, c) => s + c.daily_liters, 0), total_period: rows.reduce((s, c) => s + c.period_liters, 0) });
}));

// ---------- one crew ----------
r.get('/:crewId', ah(async (req, res) => {
  const crew = await loadCrew(req.params.crewId);
  await assertSee(req, crew);
  const days = daysParam(req);
  const month = todayKH().slice(0, 7);
  const machines = await query(`${MACHINE_SELECT} WHERE v.crew_id = :c AND v.status <> 'RETIRED' ORDER BY v.code`, { c: crew.id });
  const recent = await query(`
    SELECT f.id, f.fuel_no, TO_CHAR(f.fuel_date,'YYYY-MM-DD') AS fuel_date, f.liters, f.total_amount, f.currency, f.supplier,
           v.code AS vehicle_code, v.name AS vehicle_name
      FROM fuel_records f LEFT JOIN vehicles v ON v.id = f.vehicle_id
     WHERE f.crew_id = :c OR f.vehicle_id IN (SELECT id FROM vehicles WHERE crew_id = :c)
     ORDER BY f.fuel_date DESC, f.fuel_no DESC FETCH FIRST 10 ROWS ONLY`, { c: crew.id });
  res.json({ crew, month, ...crewPlan(machines, days), issued: await issuedThisMonth(crew.id, month), recent, type_rates: TYPE_RATE_LPH,
    can_edit: canEdit(req) && crew.status === 'ACTIVE' });
}));

const machineSchema = z.object({
  vehicle_id: id,
  fuel_rate_lph: z.coerce.number().positive().max(200).optional().nullable(),
  hours_per_day: z.coerce.number().positive().max(24).optional(),
  move: z.boolean().optional(),
});

// Put a machine in this crew. A machine already in another crew needs `move: true` (the UI asks first).
r.post('/:crewId/machines', ah(async (req, res) => {
  const crew = await loadCrew(req.params.crewId);
  await assertEdit(req, crew);
  if (crew.status !== 'ACTIVE') throw bad('This crew is archived');
  const d = parse(machineSchema, req.body);
  await tx(async (db) => {
    const v = await db.one(`SELECT v.id, v.code, v.status, v.crew_id, c.code AS crew_code FROM vehicles v LEFT JOIN crews c ON c.id = v.crew_id WHERE v.id = :id FOR UPDATE OF v.crew_id`, { id: d.vehicle_id });
    if (!v) throw notFound('Vehicle not found');
    if (v.status === 'RETIRED') throw bad(`${v.code} is retired`);
    if (v.crew_id === crew.id) throw conflict(`${v.code} is already in this crew`);
    if (v.crew_id && !d.move) throw Object.assign(conflict(`${v.code} works with crew ${v.crew_code} — confirm to move it`), { details: { crew_code: v.crew_code } });
    await db.exec(`UPDATE vehicles SET crew_id = :c, fuel_rate_lph = NVL(:r, fuel_rate_lph), hours_per_day = NVL(:h, hours_per_day),
                   project_id = NVL(:p, project_id) WHERE id = :id`,
    { c: crew.id, r: d.fuel_rate_lph ?? null, h: d.hours_per_day ?? null, p: crew.project_id, id: v.id });
    if (crew.project_id) await db.exec(`UPDATE vehicle_assignments SET project_id = :p WHERE vehicle_id = :v AND status IN ('ACTIVE','PAUSED')`, { p: crew.project_id, v: v.id });
    await audit(req, 'CREW_MACHINE_ADD', 'vehicles', v.code, v.crew_id ? { crew: v.crew_code } : null, { crew: crew.code }, db);
  });
  res.status(201).json({ ok: true });
}));

const rateSchema = z.object({
  fuel_rate_lph: z.coerce.number().positive().max(200).nullable(),
  hours_per_day: z.coerce.number().positive().max(24),
});
r.put('/:crewId/machines/:vehicleId', ah(async (req, res) => {
  const crew = await loadCrew(req.params.crewId);
  await assertEdit(req, crew);
  const d = parse(rateSchema, req.body);
  const v = await one(`SELECT code, fuel_rate_lph, hours_per_day FROM vehicles WHERE id = :id AND crew_id = :c`, { id: req.params.vehicleId, c: crew.id });
  if (!v) throw notFound('This machine is not in the crew');
  await tx(async (db) => {
    await db.exec(`UPDATE vehicles SET fuel_rate_lph = :r, hours_per_day = :h WHERE id = :id`, { r: d.fuel_rate_lph, h: d.hours_per_day, id: req.params.vehicleId });
    await audit(req, 'CREW_MACHINE_RATE', 'vehicles', v.code, { fuel_rate_lph: v.fuel_rate_lph, hours_per_day: v.hours_per_day }, d, db);
  });
  res.json({ ok: true });
}));

r.delete('/:crewId/machines/:vehicleId', ah(async (req, res) => {
  const crew = await loadCrew(req.params.crewId);
  await assertEdit(req, crew);
  const v = await one(`SELECT code FROM vehicles WHERE id = :id AND crew_id = :c`, { id: req.params.vehicleId, c: crew.id });
  if (!v) throw notFound('This machine is not in the crew');
  await tx(async (db) => {
    await db.exec(`UPDATE vehicles SET crew_id = NULL WHERE id = :id`, { id: req.params.vehicleId });
    await audit(req, 'CREW_MACHINE_REMOVE', 'vehicles', v.code, { crew: crew.code }, null, db);
  });
  res.json({ ok: true });
}));

export default r;
