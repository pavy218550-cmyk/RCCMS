// Vehicles & heavy equipment, fuel records, maintenance records.
import { Router } from 'express';
import { z } from 'zod';
import { crud } from '../lib/crud.js';
import { allow } from '../auth.js';
import { query, one, tx } from '../db.js';
import { ah, parse, bad, notFound, audit, nextNumber, currentRate, myProjects } from '../lib/util.js';
import { date, optDate, id, optId, optText, money, positiveMoney, currency } from '../lib/schemas.js';
import { fuelTotal, n2, D } from '../lib/money.js';

const TYPES = ['EXCAVATOR', 'BULLDOZER', 'MOTOR_GRADER', 'ROAD_ROLLER', 'ASPHALT_PAVER', 'DUMP_TRUCK', 'WATER_TRUCK', 'PICKUP', 'WHEEL_LOADER', 'BACKHOE', 'CAR', 'CONCRETE_MIXER', 'CRANE_TRUCK', 'OTHER'];

const vehicleSchema = z.object({
  name: z.string().trim().min(1).max(120),
  vehicle_type: z.enum(TYPES),
  brand: optText(60), model: optText(60), plate_no: optText(30),
  manufacture_year: z.coerce.number().int().min(1970).max(2100).optional().nullable(),
  purchase_date: optDate,
  purchase_price: money.optional().nullable(),
  currency: currency.default('USD'),
  driver_id: optId, project_id: optId,
  location: optText(200),
  engine_hours: z.coerce.number().min(0).optional(),
  odometer_km: z.coerce.number().min(0).optional(),
  service_interval_hours: z.coerce.number().int().min(10).max(5000).optional(),
  last_service_hours: z.coerce.number().min(0).optional(),
  fuel_type: z.enum(['DIESEL', 'GASOLINE']).default('DIESEL'),
  status: z.enum(['AVAILABLE', 'IN_USE', 'MAINTENANCE', 'OUT_OF_SERVICE', 'RETIRED']).default('AVAILABLE'),
  photo_url: optText(400),
  notes: optText(1000),
});

const VEHICLE_SELECT = `
  SELECT v.*, d.name_en AS driver_name, d.name_km AS driver_name_km, p.name AS project_name, p.code AS project_code,
         v.engine_hours - v.last_service_hours AS hours_since_service,
         CASE WHEN v.engine_hours - v.last_service_hours >= v.service_interval_hours * 0.9 THEN 'Y' ELSE 'N' END AS service_due,
         (SELECT NVL(SUM(CASE WHEN f.currency='KHR' THEN f.total_amount/f.exchange_rate ELSE f.total_amount END),0) FROM fuel_records f WHERE f.vehicle_id = v.id) AS fuel_cost_usd,
         (SELECT NVL(SUM(CASE WHEN m.currency='KHR' THEN m.total_cost/m.exchange_rate ELSE m.total_cost END),0) FROM maintenance_records m WHERE m.vehicle_id = v.id) AS maint_cost_usd,
         (SELECT MIN(m.next_service_date) FROM maintenance_records m WHERE m.vehicle_id = v.id AND m.next_service_date >= TRUNC(SYSDATE)) AS next_service_date
    FROM vehicles v LEFT JOIN employees d ON d.id = v.driver_id LEFT JOIN projects p ON p.id = v.project_id`;

// Drivers are handed vehicles only through /api/fleet (one holder per vehicle, substitutes, leave checks),
// so the vehicle form never writes driver_id. A project move updates the open hand-over rows.
async function moveProject(db, vehicleId, projectId) {
  await db.exec(`UPDATE vehicle_assignments SET project_id = :p WHERE vehicle_id = :v AND status IN ('ACTIVE','PAUSED')`, { v: vehicleId, p: projectId });
}
const noDriver = (data) => { const { driver_id, ...rest } = data; return rest; };

export const vehicles = crud({
  module: 'vehicles',
  table: 'vehicles',
  select: VEHICLE_SELECT,
  search: ['code', 'name', 'brand', 'model', 'plate_no', 'driver_name', 'project_name'],
  filters: { status: 'status', vehicle_type: 'vehicle_type', project_id: 'project_id' },
  orderBy: 'code ASC',
  schema: vehicleSchema,
  dateCols: ['purchase_date'],
  async beforeCreate(db, data) {
    return { ...noDriver(data), code: await nextNumber(db, 'vehicles', 'code', 'EQ-', 3) };
  },
  async beforeUpdate(db, data) { return noDriver(data); },
  async afterUpdate(db, vid, data, old) {
    if (data.project_id !== undefined && data.project_id !== old.project_id) await moveProject(db, vid, data.project_id);
  },
  extra(r) {
    r.get('/:id/history', allow('vehicles'), ah(async (req, res) => {
      const id = req.params.id;
      const [assignments, fuel, maintenance, expenses] = await Promise.all([
        query(`SELECT a.start_date, a.end_date, a.holder_role, a.status, a.reason, d.name_en AS driver_name, d.name_km AS driver_name_km, p.name AS project_name, u.full_name AS assigned_by_name
                 FROM vehicle_assignments a LEFT JOIN employees d ON d.id = a.driver_id LEFT JOIN projects p ON p.id = a.project_id
                 LEFT JOIN users u ON u.id = a.assigned_by WHERE a.vehicle_id = :id ORDER BY a.start_date DESC, a.created_at DESC`, { id }),
        query(`SELECT fuel_no, fuel_date, liters, unit_price, total_amount, currency, meter_reading, supplier, anomaly_flag
                 FROM fuel_records WHERE vehicle_id = :id ORDER BY fuel_date DESC FETCH FIRST 50 ROWS ONLY`, { id }),
        query(`SELECT maint_no, maint_date, maint_type, description, provider, total_cost, currency, status, downtime_days, next_service_date
                 FROM maintenance_records WHERE vehicle_id = :id ORDER BY maint_date DESC`, { id }),
        query(`SELECT txn_no, txn_date, description, amount, currency, status FROM expenses WHERE vehicle_id = :id ORDER BY txn_date DESC FETCH FIRST 50 ROWS ONLY`, { id }),
      ]);
      const monthly = await query(`
        SELECT TO_CHAR(fuel_date,'YYYY-MM') AS month, SUM(liters) liters,
               ROUND(SUM(CASE WHEN currency='KHR' THEN total_amount/exchange_rate ELSE total_amount END),2) cost_usd
          FROM fuel_records WHERE vehicle_id = :id AND fuel_date >= ADD_MONTHS(TRUNC(SYSDATE,'MM'), -5)
         GROUP BY TO_CHAR(fuel_date,'YYYY-MM') ORDER BY 1`, { id });
      res.json({ assignments, fuel, maintenance, expenses, monthly });
    }));
  },
});

// ---------- Fuel ----------
// A fuel record is for one vehicle, or for a whole crew (one fill-up shared by the crew's machines).
const fuelSchema = z.object({
  fuel_date: date,
  vehicle_id: optId,
  crew_id: optId,
  project_id: optId,
  site_id: optId,        // work site of the project (bridge, road section, camp…)
  work_order_id: optId,  // or the job given to a crew
  work_note: optText(200), // what the fuel was for, in a few words
  fuel_type: z.enum(['DIESEL', 'GASOLINE']).default('DIESEL'),
  liters: z.coerce.number().positive().max(5000),
  unit_price: z.coerce.number().positive().max(100000),
  currency: currency.default('USD'),
  meter_reading: z.coerce.number().min(0).optional().nullable(),
  supplier: optText(120),
  receipt_doc_id: optId,
});
// Fuel is counted per work place and job: the project is enough (machine and crew are no longer asked).
const fuelCreateSchema = fuelSchema.refine((d) => d.project_id || d.vehicle_id || d.crew_id, { message: 'Choose the project (work site)', path: ['project_id'] });

/** The site and the job must belong to the chosen project. */
async function checkPlace(db, f) {
  if (f.site_id) {
    const st = await db.one('SELECT project_id FROM project_sites WHERE id = :id', { id: f.site_id });
    if (!st) throw bad('Unknown work site');
    if (f.project_id && st.project_id !== f.project_id) throw bad('That work site belongs to another project');
    f.project_id = st.project_id;
  }
  if (f.work_order_id) {
    const wo = await db.one('SELECT project_id FROM work_orders WHERE id = :id', { id: f.work_order_id });
    if (!wo) throw bad('Unknown job');
    if (f.project_id && wo.project_id && wo.project_id !== f.project_id) throw bad('That job belongs to another project');
    f.project_id = f.project_id || wo.project_id;
  }
  return f;
}

const FUEL_SELECT = `
  SELECT f.*, v.code AS vehicle_code, v.name AS vehicle_name, v.vehicle_type, c.code AS crew_code, c.name AS crew_name,
         p.name AS project_name, p.code AS project_code, s.name AS site_name, s.name_km AS site_name_km, s.site_type, s.chainage,
         w.wo_no, w.title AS wo_title, u.full_name AS recorded_by_name,
         e.status AS approval_status, e.txn_no, ap.full_name AS approved_by_name,
         CASE WHEN f.currency='KHR' THEN ROUND(f.total_amount/f.exchange_rate,2) ELSE f.total_amount END AS amount_usd
    FROM fuel_records f LEFT JOIN vehicles v ON v.id = f.vehicle_id LEFT JOIN crews c ON c.id = f.crew_id LEFT JOIN projects p ON p.id = f.project_id
    LEFT JOIN project_sites s ON s.id = f.site_id LEFT JOIN work_orders w ON w.id = f.work_order_id
    LEFT JOIN users u ON u.id = f.recorded_by
    LEFT JOIN expenses e ON e.source = 'FUEL' AND e.source_id = f.id LEFT JOIN users ap ON ap.id = e.approved_by`;

/** Flag (never accuse) when liters per engine hour / per km is far above this vehicle's own average. */
async function detectAnomaly(db, data) {
  if (data.meter_reading == null || !data.vehicle_id) return { anomaly_flag: 'N', anomaly_note: null };
  const prev = await db.one(`SELECT meter_reading, fuel_date FROM fuel_records WHERE vehicle_id = :v AND meter_reading IS NOT NULL
                               AND fuel_date <= TO_DATE(:d,'YYYY-MM-DD') ORDER BY fuel_date DESC, meter_reading DESC FETCH FIRST 1 ROWS ONLY`,
  { v: data.vehicle_id, d: data.fuel_date });
  if (!prev) return { anomaly_flag: 'N', anomaly_note: null };
  const used = D(data.meter_reading).minus(prev.meter_reading);
  if (used.lte(0)) return { anomaly_flag: 'Y', anomaly_note: 'Meter reading not higher than previous record — please check' };
  const avg = await db.one(`
    SELECT AVG(ratio) avg_ratio FROM (
      SELECT liters / NULLIF(meter_reading - LAG(meter_reading) OVER (ORDER BY fuel_date, meter_reading), 0) ratio
        FROM fuel_records WHERE vehicle_id = :v AND meter_reading IS NOT NULL) WHERE ratio > 0`, { v: data.vehicle_id });
  const ratio = D(data.liters).div(used);
  if (avg?.avg_ratio && ratio.gt(D(avg.avg_ratio).mul(1.4))) {
    return { anomaly_flag: 'Y', anomaly_note: `Consumption ${ratio.toFixed(2)} L/unit vs usual ${D(avg.avg_ratio).toFixed(2)} — review manually` };
  }
  return { anomaly_flag: 'N', anomaly_note: null };
}

async function linkedExpense(db, { source, sourceId, date: d, categoryCode, description, amount, currency: cur, rate, vendor, projectId, vehicleId, docId, userId }) {
  const cat = await db.one('SELECT id FROM expense_categories WHERE code = :c', { c: categoryCode });
  const existing = await db.one('SELECT id, status FROM expenses WHERE source = :s AND source_id = :id', { s: source, id: sourceId });
  if (existing) {
    if (existing.status === 'APPROVED') throw bad('The linked expense is already approved; this record can no longer be changed');
    await db.exec(`UPDATE expenses SET txn_date = TO_DATE(:d,'YYYY-MM-DD'), description = :de, amount = :a, currency = :c, exchange_rate = :r,
                   vendor = :v, project_id = :p, vehicle_id = :vh, receipt_doc_id = :doc, status = 'PENDING' WHERE id = :id`,
    { d, de: description, a: amount, c: cur, r: rate, v: vendor, p: projectId, vh: vehicleId, doc: docId, id: existing.id });
    return;
  }
  const no = await nextNumber(db, 'expenses', 'txn_no', `EXP-${d.slice(0, 4)}-`);
  await db.exec(`INSERT INTO expenses (txn_no, txn_date, category_id, description, amount, currency, exchange_rate, vendor, project_id, vehicle_id, receipt_doc_id, source, source_id, status, created_by)
                 VALUES (:no, TO_DATE(:d,'YYYY-MM-DD'), :cat, :de, :a, :c, :r, :v, :p, :vh, :doc, :s, :sid, 'PENDING', :u)`,
  { no, d, cat: cat.id, de: description, a: amount, c: cur, r: rate, v: vendor, p: projectId, vh: vehicleId, doc: docId, s: source, sid: sourceId, u: userId });
}

/** "Site Bridge KM 12 – WO-0003 Base course", or the machine / crew of older records, for the linked expense text. */
async function fuelTarget(db, f) {
  const parts = [];
  if (f.site_id) { const st = await db.one('SELECT name FROM project_sites WHERE id = :id', { id: f.site_id }); if (st) parts.push(`Site ${st.name}`); }
  if (f.work_order_id) { const w = await db.one('SELECT wo_no, title FROM work_orders WHERE id = :id', { id: f.work_order_id }); if (w) parts.push(`${w.wo_no} ${w.title}`); }
  if (f.work_note) parts.push(f.work_note);
  if (!parts.length && !f.vehicle_id && !f.crew_id && f.project_id) { const p = await db.one('SELECT code, name FROM projects WHERE id = :id', { id: f.project_id }); if (p) parts.push(`${p.code} ${p.name}`); }
  if (parts.length) return parts.join(' – ');
  if (f.vehicle_id) {
    const v = await db.one('SELECT code, name FROM vehicles WHERE id = :id', { id: f.vehicle_id });
    if (v) return `${v.code} ${v.name}`;
  }
  const c = f.crew_id && await db.one('SELECT code, name FROM crews WHERE id = :id', { id: f.crew_id });
  return c ? `Crew ${c.code} ${c.name}` : '—';
}

const fuelScope = (req) => (req.user.ownOnly
  ? { sql: `(project_id IN ${myProjects()} OR recorded_by = :me_uid)`, binds: { me: req.user.employeeId || '-', me_uid: req.user.id } }
  : null);

export const fuel = crud({
  module: 'fuel',
  table: 'fuel_records',
  select: FUEL_SELECT,
  search: ['fuel_no', 'vehicle_name', 'vehicle_code', 'crew_name', 'crew_code', 'project_name', 'site_name', 'wo_no', 'wo_title', 'work_note', 'supplier'],
  filters: { vehicle_id: 'vehicle_id', crew_id: 'crew_id', project_id: 'project_id', site_id: 'site_id', work_order_id: 'work_order_id', month: 'month:fuel_date', from: 'fuel_date>=', to: 'fuel_date<=', anomaly: 'anomaly_flag' },
  orderBy: 'fuel_date DESC, fuel_no DESC',
  schema: fuelCreateSchema,
  updateSchema: fuelSchema.partial(),
  dateCols: ['fuel_date'],
  scope: fuelScope,
  async beforeCreate(db, data, req) {
    const rate = await currentRate();
    // A crew fill-up goes on the crew's project unless another one was chosen.
    data = await checkPlace(db, { ...data });
    if (data.crew_id && !data.project_id) data = { ...data, project_id: (await db.one('SELECT project_id FROM crews WHERE id = :c', { c: data.crew_id }))?.project_id || null };
    return { ...data, ...(await detectAnomaly(db, data)), total_amount: n2(fuelTotal(data.liters, data.unit_price)), exchange_rate: rate,
      fuel_no: await nextNumber(db, 'fuel_records', 'fuel_no', `FUEL-${data.fuel_date.slice(0, 4)}-`), recorded_by: req.user.id };
  },
  async afterCreate(db, fid, data, req) {
    const target = await fuelTarget(db, data);
    await linkedExpense(db, { source: 'FUEL', sourceId: fid, date: data.fuel_date, categoryCode: 'FUEL',
      description: `${data.fuel_type} ${data.liters} L – ${target}`, amount: data.total_amount, currency: data.currency,
      rate: data.exchange_rate, vendor: data.supplier, projectId: data.project_id, vehicleId: data.vehicle_id, docId: data.receipt_doc_id, userId: req.user.id });
    if (data.meter_reading != null && data.vehicle_id) {
      await db.exec(`UPDATE vehicles SET engine_hours = GREATEST(engine_hours, :m) WHERE id = :id AND vehicle_type NOT IN ('DUMP_TRUCK','WATER_TRUCK','PICKUP')`, { m: data.meter_reading, id: data.vehicle_id });
      await db.exec(`UPDATE vehicles SET odometer_km = GREATEST(odometer_km, :m) WHERE id = :id AND vehicle_type IN ('DUMP_TRUCK','WATER_TRUCK','PICKUP')`, { m: data.meter_reading, id: data.vehicle_id });
    }
  },
  async beforeUpdate(db, data, old) {
    const merged = { ...old, ...data };
    if ('site_id' in data || 'work_order_id' in data || 'project_id' in data) {
      const placed = await checkPlace(db, { site_id: merged.site_id, work_order_id: merged.work_order_id, project_id: merged.project_id });
      data = { ...data, project_id: placed.project_id };
    }
    return { ...data, total_amount: n2(fuelTotal(merged.liters, merged.unit_price)) };
  },
  async afterUpdate(db, fid, data, old, req) {
    const f = await db.one(`SELECT * FROM fuel_records WHERE id = :id`, { id: fid });
    if (!f.vehicle_id && !f.crew_id && !f.project_id) throw bad('Choose the project (work site)');
    await linkedExpense(db, { source: 'FUEL', sourceId: fid, date: f.fuel_date, categoryCode: 'FUEL',
      description: `${f.fuel_type} ${f.liters} L – ${await fuelTarget(db, f)}`, amount: f.total_amount, currency: f.currency, rate: f.exchange_rate,
      vendor: f.supplier, projectId: f.project_id, vehicleId: f.vehicle_id, docId: f.receipt_doc_id, userId: req.user.id });
  },
});

// ---------- Maintenance ----------
const maintSchema = z.object({
  vehicle_id: id,
  maint_date: date,
  maint_type: z.enum(['PREVENTIVE', 'REPAIR', 'INSPECTION', 'TIRE', 'OIL_CHANGE', 'OTHER']),
  description: optText(1000),
  provider: optText(160),
  spare_parts: optText(500),
  parts_cost: money.default(0),
  labor_cost: money.default(0),
  currency: currency.default('USD'),
  next_service_date: optDate,
  engine_hours: z.coerce.number().min(0).optional().nullable(),
  downtime_days: z.coerce.number().min(0).max(365).optional(),
  status: z.enum(['SCHEDULED', 'IN_PROGRESS', 'COMPLETED']).default('COMPLETED'),
  receipt_doc_id: optId,
});

const MAINT_SELECT = `
  SELECT m.*, v.code AS vehicle_code, v.name AS vehicle_name, v.vehicle_type, v.photo_url, e.status AS approval_status, e.txn_no,
         CASE WHEN m.currency='KHR' THEN ROUND(m.total_cost/m.exchange_rate,2) ELSE m.total_cost END AS amount_usd
    FROM maintenance_records m JOIN vehicles v ON v.id = m.vehicle_id
    LEFT JOIN expenses e ON e.source = 'MAINTENANCE' AND e.source_id = m.id`;

async function afterMaint(db, mid, req) {
  const m = await db.one(`SELECT m.*, v.code, v.name, v.project_id FROM maintenance_records m JOIN vehicles v ON v.id = m.vehicle_id WHERE m.id = :id`, { id: mid });
  if (D(m.total_cost).gt(0)) {
    await linkedExpense(db, { source: 'MAINTENANCE', sourceId: mid, date: m.maint_date, categoryCode: D(m.parts_cost).gt(m.labor_cost) ? 'SPARE_PARTS' : 'VEHICLE_REPAIR',
      description: `${m.maint_type} – ${m.code} ${m.name}${m.description ? ': ' + m.description.slice(0, 120) : ''}`, amount: m.total_cost, currency: m.currency,
      rate: m.exchange_rate, vendor: m.provider, projectId: m.project_id, vehicleId: m.vehicle_id, docId: m.receipt_doc_id, userId: req.user.id });
  }
  if (m.status === 'IN_PROGRESS') await db.exec(`UPDATE vehicles SET status = 'MAINTENANCE' WHERE id = :id`, { id: m.vehicle_id });
  if (m.status === 'COMPLETED') {
    await db.exec(`UPDATE vehicles SET status = CASE WHEN status = 'MAINTENANCE' THEN CASE WHEN project_id IS NULL THEN 'AVAILABLE' ELSE 'IN_USE' END ELSE status END,
                   last_service_hours = CASE WHEN :h IS NOT NULL AND :t IN ('PREVENTIVE','OIL_CHANGE') THEN :h ELSE last_service_hours END,
                   engine_hours = GREATEST(engine_hours, NVL(:h, 0)) WHERE id = :id`, { h: m.engine_hours, t: m.maint_type, id: m.vehicle_id });
  }
}

export const maintenance = crud({
  module: 'maintenance',
  table: 'maintenance_records',
  select: MAINT_SELECT,
  search: ['maint_no', 'vehicle_name', 'vehicle_code', 'provider', 'description'],
  filters: { vehicle_id: 'vehicle_id', status: 'status', maint_type: 'maint_type', month: 'month:maint_date' },
  orderBy: 'maint_date DESC, maint_no DESC',
  schema: maintSchema,
  dateCols: ['maint_date', 'next_service_date'],
  async beforeCreate(db, data, req) {
    return { ...data, total_cost: n2(D(data.parts_cost).plus(data.labor_cost)), exchange_rate: await currentRate(),
      maint_no: await nextNumber(db, 'maintenance_records', 'maint_no', `MNT-${data.maint_date.slice(0, 4)}-`, 4), created_by: req.user.id };
  },
  async afterCreate(db, mid, data, req) { await afterMaint(db, mid, req); },
  async beforeUpdate(db, data, old) {
    const merged = { ...old, ...data };
    return { ...data, total_cost: n2(D(merged.parts_cost).plus(merged.labor_cost)) };
  },
  async afterUpdate(db, mid, data, old, req) { await afterMaint(db, mid, req); },
});

export { linkedExpense };

// ---------- Fuel per work place: how much each site / job used (liters and money) ----------
export const fuelByPlace = Router();
fuelByPlace.get('/', allow('fuel'), ah(async (req, res) => {
  const month = /^\d{4}-\d{2}$/.test(req.query.month || '') ? req.query.month : null;
  const months = Math.min(12, Math.max(1, Number(req.query.months) || 1));
  const own = fuelScope(req);
  const where = [month ? `f.fuel_date >= ADD_MONTHS(TO_DATE(:m,'YYYY-MM'), 1 - :n) AND f.fuel_date < ADD_MONTHS(TO_DATE(:m,'YYYY-MM'), 1)` : '1=1'];
  const binds = month ? { m: month, n: months } : {};
  if (req.query.project_id) { where.push('f.project_id = :p'); binds.p = String(req.query.project_id); }
  if (own) { where.push(`(f.project_id IN ${myProjects()} OR f.recorded_by = :me_uid)`); Object.assign(binds, own.binds); }
  const rows = await query(`
    SELECT f.project_id, p.code project_code, p.name project_name, f.site_id, s.name site_name, s.name_km site_name_km, s.site_type, s.chainage,
           f.work_order_id, w.wo_no, w.title wo_title,
           COUNT(*) fills, SUM(f.liters) liters,
           ROUND(SUM(CASE WHEN f.currency='KHR' THEN f.total_amount/f.exchange_rate ELSE f.total_amount END), 2) amount_usd,
           MAX(f.fuel_date) last_date
      FROM fuel_records f LEFT JOIN projects p ON p.id = f.project_id
      LEFT JOIN project_sites s ON s.id = f.site_id LEFT JOIN work_orders w ON w.id = f.work_order_id
     WHERE ${where.join(' AND ')}
     GROUP BY f.project_id, p.code, p.name, f.site_id, s.name, s.name_km, s.site_type, s.chainage, f.work_order_id, w.wo_no, w.title
     ORDER BY amount_usd DESC`, binds);
  res.json({ rows, month, months });
}));
