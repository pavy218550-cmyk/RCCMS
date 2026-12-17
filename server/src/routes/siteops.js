// Work orders for crews, safety incidents and the company notice board.
// Each has a manager list (crud, with its own permission) and a small "pre" router for what everybody may do
// (a foreman reporting progress, anyone reporting an incident, everyone reading notices). The pre routers are
// mounted before the crud routers so their fixed paths are not taken for an :id.
import { Router } from 'express';
import { z } from 'zod';
import { query, one, tx } from '../db.js';
import { can } from '../lib/permissions.js';
import { crud } from '../lib/crud.js';
import { ah, parse, bad, conflict, forbidden, notFound, audit, notify, todayKH, myProjects } from '../lib/util.js';
import { id, optId, optDate, optText, text, time } from '../lib/schemas.js';
import { WO_COLS, WO_FROM } from './crews.js';

const ownScope = (col) => (req) => (req.user.ownOnly ? { sql: `(q.${col} IN ${myProjects()})`, binds: { me: req.user.employeeId || '-' } } : null);

// =============== work orders ===============
const woCreate = z.object({
  crew_id: id,
  title: text(200).min(3),
  details: optText(2000),
  location: optText(200),
  priority: z.enum(['LOW', 'NORMAL', 'HIGH', 'URGENT']).default('NORMAL'),
  start_date: optDate,
  due_date: optDate,
});
const woUpdate = woCreate.omit({ crew_id: true }).partial().extend({
  status: z.enum(['OPEN', 'IN_PROGRESS', 'DONE', 'CANCELLED']).optional(),
  progress: z.coerce.number().int().min(0).max(100).optional(),
});

export const workOrders = crud({
  module: 'workorders',
  table: 'work_orders',
  select: `SELECT ${WO_COLS}, c.foreman_id, f.name_en AS foreman_name, f.name_km AS foreman_name_km ${WO_FROM} JOIN employees f ON f.id = c.foreman_id`,
  search: ['wo_no', 'title', 'location', 'crew_name', 'crew_code'],
  filters: { crew_id: 'crew_id', status: 'status', priority: 'priority', project_id: 'project_id' },
  orderBy: "CASE status WHEN 'IN_PROGRESS' THEN 0 WHEN 'OPEN' THEN 1 ELSE 2 END, due_date NULLS LAST, wo_no DESC",
  schema: woCreate,
  updateSchema: woUpdate,
  dateCols: ['start_date', 'due_date'],
  scope: ownScope('project_id'),
  async beforeCreate(db, d, req) {
    const c = await db.one(`SELECT id, project_id, status, foreman_id FROM crews WHERE id = :id`, { id: d.crew_id });
    if (!c || c.status !== 'ACTIVE') throw bad('Choose an active crew');
    if (req.user.ownOnly && c.project_id && !(await db.one(`SELECT 1 ok FROM dual WHERE :p IN ${myProjects()}`, { p: c.project_id, me: req.user.employeeId || '-' }))) throw forbidden('Not your project');
    if (d.start_date && d.due_date && d.due_date < d.start_date) throw bad('Due date is before the start date');
    const n = (await db.one('SELECT seq_wo.NEXTVAL n FROM dual')).n;
    const foreman = await db.one(`SELECT id FROM users WHERE employee_id = :e AND status = 'ACTIVE'`, { e: c.foreman_id });
    if (foreman) await notify(db, { userId: foreman.id, link: '/crew', severity: d.priority === 'URGENT' ? 'WARN' : 'INFO', title: `New work for your crew: ${d.title}`.slice(0, 200), message: d.location || '' });
    return { ...d, wo_no: `WO-${todayKH().slice(0, 4)}-${String(n).padStart(4, '0')}`, project_id: c.project_id, created_by: req.user.id };
  },
  canEdit: (old) => old.status !== 'CANCELLED',
  async beforeUpdate(db, d, old, req) {
    const status = d.status || old.status;
    const out = { ...d, updated_by: req.user.id, updated_at: new Date() };
    if (status === 'DONE' && old.status !== 'DONE') { out.done_at = new Date(); out.progress = 100; }
    if (status !== 'DONE' && old.status === 'DONE') out.done_at = null;
    return out;
  },
});

/** The crew's foreman (or a manager) reports progress. Cancelling stays with managers. */
export const workOrdersPre = Router();
workOrdersPre.post('/:id/progress', ah(async (req, res) => {
  const d = parse(z.object({ status: z.enum(['OPEN', 'IN_PROGRESS', 'DONE']), progress: z.coerce.number().int().min(0).max(100), note: optText(1000) }), req.body);
  await tx(async (db) => {
    const w = await db.one(`SELECT w.*, c.foreman_id, c.project_id AS crew_project FROM work_orders w JOIN crews c ON c.id = w.crew_id WHERE w.id = :id FOR UPDATE OF w.status`, { id: req.params.id });
    if (!w) throw notFound('Work order not found');
    const foreman = req.user.employeeId && req.user.employeeId === w.foreman_id;
    if (!foreman && !can(req.user.role, 'workorders', 'edit')) throw forbidden('Only this crew\'s foreman or a manager can report progress');
    if (['DONE', 'CANCELLED'].includes(w.status) && !can(req.user.role, 'workorders', 'edit')) throw conflict(`This work is already ${w.status}`);
    const progress = d.status === 'DONE' ? 100 : d.status === 'OPEN' ? Math.min(d.progress, 99) : Math.min(d.progress, 99);
    await db.exec(`UPDATE work_orders SET status = :s, progress = :p, foreman_note = NVL(:n, foreman_note), updated_by = :u, updated_at = SYSTIMESTAMP,
                          done_at = CASE WHEN :s = 'DONE' THEN NVL(done_at, SYSTIMESTAMP) ELSE NULL END WHERE id = :id`,
    { s: d.status, p: progress, n: d.note, u: req.user.id, id: w.id });
    await audit(req, 'WO_PROGRESS', 'work_orders', w.id, { status: w.status, progress: w.progress }, { status: d.status, progress, note: d.note }, db);
    if (d.status === 'DONE' && w.status !== 'DONE') await notify(db, { userId: w.created_by, link: '/work-orders', title: `${w.wo_no} done: ${w.title}`.slice(0, 200), message: d.note || '' });
  });
  res.json(await one(`SELECT ${WO_COLS} ${WO_FROM} WHERE w.id = :id`, { id: req.params.id }));
}));

// =============== safety incidents ===============
const INC_SELECT = `SELECT i.id, i.inc_no, TO_CHAR(i.incident_date,'YYYY-MM-DD') AS incident_date, i.incident_time, i.project_id, p.code AS project_code, p.name AS project_name,
  i.crew_id, c.code AS crew_code, c.name AS crew_name, i.inc_type, i.severity, i.location, i.description, i.people_involved, i.action_taken, i.lost_days, i.status,
  i.reported_by, ru.full_name AS reported_by_name, i.created_at, i.closed_by, cu.full_name AS closed_by_name, i.closed_at
  FROM safety_incidents i LEFT JOIN projects p ON p.id = i.project_id LEFT JOIN crews c ON c.id = i.crew_id
  LEFT JOIN users ru ON ru.id = i.reported_by LEFT JOIN users cu ON cu.id = i.closed_by`;
const incBase = z.object({
  incident_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  incident_time: z.union([time, z.literal(''), z.null()]).optional().transform((v) => v || null),
  project_id: optId,
  crew_id: optId,
  inc_type: z.enum(['INJURY', 'NEAR_MISS', 'EQUIPMENT_DAMAGE', 'VEHICLE_ACCIDENT', 'ENVIRONMENT', 'OTHER']),
  severity: z.enum(['MINOR', 'MODERATE', 'SERIOUS', 'CRITICAL']),
  location: optText(200),
  description: text(2000).min(5),
  people_involved: optText(500),
  action_taken: optText(1000),
  lost_days: z.coerce.number().int().min(0).max(3650).default(0),
});
async function newIncident(db, d, req) {
  if (d.incident_date > todayKH()) throw bad('The incident date cannot be in the future');
  if (d.crew_id && !d.project_id) d.project_id = (await db.one(`SELECT project_id FROM crews WHERE id = :id`, { id: d.crew_id }))?.project_id || null;
  const n = (await db.one('SELECT seq_incident.NEXTVAL n FROM dual')).n;
  const no = `INC-${d.incident_date.slice(0, 4)}-${String(n).padStart(4, '0')}`;
  for (const role of ['HR', 'ADMIN']) {
    await notify(db, { role, link: '/safety', severity: ['SERIOUS', 'CRITICAL'].includes(d.severity) ? 'CRITICAL' : 'WARN', title: `Safety ${d.inc_type.replace('_', ' ').toLowerCase()} reported (${no})`, message: d.description.slice(0, 300) });
  }
  return { ...d, inc_no: no, reported_by: req.user.id };
}

export const safety = crud({
  module: 'safety',
  table: 'safety_incidents',
  select: INC_SELECT,
  search: ['inc_no', 'description', 'location', 'people_involved', 'crew_name'],
  filters: { status: 'status', inc_type: 'inc_type', severity: 'severity', project_id: 'project_id', month: 'month:incident_date' },
  orderBy: 'incident_date DESC, inc_no DESC',
  schema: incBase,
  updateSchema: incBase.partial().extend({ status: z.enum(['OPEN', 'INVESTIGATING', 'CLOSED']).optional() }),
  dateCols: ['incident_date'],
  scope: ownScope('project_id'),
  beforeCreate: (db, d, req) => newIncident(db, d, req),
  canEdit: (old, req) => old.status !== 'CLOSED' || req.user.role === 'SUPER_ADMIN',
  async beforeUpdate(db, d, old, req) {
    const out = { ...d };
    if (d.status === 'CLOSED' && old.status !== 'CLOSED') {
      if (!(d.action_taken || old.action_taken)) throw bad('Write what was done about it before closing');
      out.closed_by = req.user.id; out.closed_at = new Date();
    }
    if (d.status && d.status !== 'CLOSED') { out.closed_by = null; out.closed_at = null; }
    return out;
  },
});

export const safetyPre = Router();
// Anyone signed in can report an incident or a near miss.
safetyPre.post('/report', ah(async (req, res) => {
  const d = parse(incBase.omit({ lost_days: true, action_taken: true }), req.body);
  const out = await tx(async (db) => {
    const row = await newIncident(db, { ...d, lost_days: 0 }, req);
    await db.exec(`INSERT INTO safety_incidents (inc_no, incident_date, incident_time, project_id, crew_id, inc_type, severity, location, description, people_involved, reported_by)
                   VALUES (:n, TO_DATE(:dt,'YYYY-MM-DD'), :tm, :p, :c, :t, :s, :l, :de, :pi, :u)`,
    { n: row.inc_no, dt: row.incident_date, tm: row.incident_time, p: row.project_id, c: row.crew_id, t: row.inc_type, s: row.severity, l: row.location, de: row.description, pi: row.people_involved, u: req.user.id });
    await audit(req, 'SAFETY_REPORT', 'safety_incidents', row.inc_no, null, d, db);
    return { inc_no: row.inc_no };
  });
  res.status(201).json(out);
}));
safetyPre.get('/mine', ah(async (req, res) => {
  res.json({ rows: await query(`SELECT * FROM (${INC_SELECT}) q WHERE q.reported_by = :u ORDER BY q.incident_date DESC FETCH FIRST 20 ROWS ONLY`, { u: req.user.id }) });
}));
// Days since the last injury / lost-time incident: shown on dashboards, no names or details.
safetyPre.get('/stats', ah(async (req, res) => {
  const s = await one(`SELECT TRUNC(SYSDATE) - MAX(CASE WHEN inc_type IN ('INJURY','VEHICLE_ACCIDENT') OR lost_days > 0 THEN incident_date END) AS days_since,
                              TRUNC(SYSDATE) - MIN(incident_date) AS days_recorded,
                              COUNT(CASE WHEN status <> 'CLOSED' THEN 1 END) AS open_count,
                              COUNT(CASE WHEN TO_CHAR(incident_date,'YYYY') = TO_CHAR(SYSDATE,'YYYY') THEN 1 END) AS this_year,
                              COUNT(CASE WHEN TO_CHAR(incident_date,'YYYY') = TO_CHAR(SYSDATE,'YYYY') AND inc_type = 'NEAR_MISS' THEN 1 END) AS near_miss_year
                         FROM safety_incidents`);
  res.json({ days_since: s.days_since == null ? null : Number(s.days_since), days_recorded: s.days_recorded == null ? null : Number(s.days_recorded),
    open: Number(s.open_count), this_year: Number(s.this_year), near_miss_year: Number(s.near_miss_year) });
}));

// =============== announcements ===============
const ANN_SELECT = `SELECT a.id, a.title, a.body, a.severity, a.project_id, p.code AS project_code, p.name AS project_name, a.pinned,
  TO_CHAR(a.publish_on,'YYYY-MM-DD') AS publish_on, TO_CHAR(a.expires_on,'YYYY-MM-DD') AS expires_on, a.status, a.created_by, u.full_name AS created_by_name, a.created_at
  FROM announcements a LEFT JOIN projects p ON p.id = a.project_id LEFT JOIN users u ON u.id = a.created_by`;
const annSchema = z.object({
  title: text(200).min(3),
  body: text(2000).min(3),
  severity: z.enum(['INFO', 'IMPORTANT', 'URGENT']).default('INFO'),
  project_id: optId,
  pinned: z.enum(['Y', 'N']).default('N'),
  publish_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  expires_on: optDate,
});
export const announcements = crud({
  module: 'announcements',
  table: 'announcements',
  select: ANN_SELECT,
  search: ['title', 'body'],
  filters: { status: 'status', project_id: 'project_id' },
  orderBy: "CASE status WHEN 'ACTIVE' THEN 0 ELSE 1 END, pinned DESC, publish_on DESC",
  schema: annSchema,
  updateSchema: annSchema.partial().extend({ status: z.enum(['ACTIVE', 'ARCHIVED']).optional() }),
  dateCols: ['publish_on', 'expires_on'],
  async beforeCreate(db, d, req) {
    if (d.expires_on && d.expires_on < d.publish_on) throw bad('It expires before it is published');
    return { ...d, created_by: req.user.id };
  },
});
export const announcementsPre = Router();
// What the signed-in person should read now: company-wide notices plus those for projects they work on.
announcementsPre.get('/feed', ah(async (req, res) => {
  const seesAll = can(req.user.role, 'announcements', 'view') || (can(req.user.role, 'projects', 'view') && !req.user.ownOnly);
  const rows = await query(`SELECT * FROM (${ANN_SELECT}) q
     WHERE q.status = 'ACTIVE' AND q.publish_on <= :today AND (q.expires_on IS NULL OR q.expires_on >= :today)
       AND (q.project_id IS NULL OR :sees_all = 'Y' OR q.project_id IN ${myProjects()})
     ORDER BY q.pinned DESC, CASE q.severity WHEN 'URGENT' THEN 0 WHEN 'IMPORTANT' THEN 1 ELSE 2 END, q.publish_on DESC FETCH FIRST 20 ROWS ONLY`,
  { today: todayKH(), sees_all: seesAll ? 'Y' : 'N', me: req.user.employeeId || '-' });
  res.json({ rows });
}));
