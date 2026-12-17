import { z } from 'zod';
import { crud } from '../lib/crud.js';
import { allow } from '../auth.js';
import { query, one, tx, oracledb } from '../db.js';
import { trash } from '../lib/trash.js';
import { ah, parse, bad, forbidden, notFound, audit, nextNumber, todayKH, myProjects } from '../lib/util.js';
import { date, optDate, id, optId, optText, money, currency } from '../lib/schemas.js';

const schema = z.object({
  name: z.string().trim().min(2).max(200),
  name_km: optText(300),
  location: optText(300),
  province: optText(80),
  latitude: z.coerce.number().min(-90).max(90).optional().nullable(),
  longitude: z.coerce.number().min(-180).max(180).optional().nullable(),
  road_length_km: z.coerce.number().min(0).max(10000).optional().nullable(),
  client: optText(200),
  customer_id: optId, // the customer (owner) from the customer list; fills "client" by itself
  start_date: optDate,
  expected_end_date: optDate,
  actual_end_date: optDate,
  budget: money,
  currency: currency.default('USD'),
  manager_id: optId,
  description: optText(2000),
  status: z.enum(['PLANNING', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'CANCELLED']).default('PLANNING'),
  progress: z.coerce.number().min(0).max(100).optional(),
  planned_progress: z.coerce.number().min(0).max(100).optional(),
  photo_url: optText(400),
});

// Spent counts only APPROVED expenses explicitly linked to the project.
const SELECT = `
  SELECT p.*, m.name_en AS manager_name, m.name_km AS manager_name_km, m.photo_url AS manager_photo,
         (SELECT NVL(SUM(e.amount_usd),0) FROM v_expenses_usd e WHERE e.project_id = p.id AND e.status = 'APPROVED') AS spent_usd,
         (SELECT NVL(SUM(e.amount_usd),0) FROM v_expenses_usd e WHERE e.project_id = p.id AND e.status = 'PENDING') AS pending_usd,
         (SELECT NVL(SUM(i.amount_usd),0) FROM v_income_usd i WHERE i.project_id = p.id AND i.status = 'APPROVED') AS income_usd,
         (SELECT COUNT(*) FROM project_assignments a WHERE a.project_id = p.id AND a.end_date IS NULL) AS team_size,
         (SELECT COUNT(*) FROM vehicles v WHERE v.project_id = p.id AND v.status <> 'RETIRED') AS equipment_count,
         (SELECT COUNT(*) FROM project_sites s WHERE s.project_id = p.id AND s.status <> 'CANCELLED') AS site_count
    FROM projects p LEFT JOIN employees m ON m.id = p.manager_id`;

const SITE_TYPES = ['ROAD_SECTION', 'BRIDGE', 'CULVERT', 'DRAINAGE', 'INTERSECTION', 'CAMP', 'QUARRY', 'BATCH_PLANT', 'STOCKPILE', 'OTHER'];
const siteSchema = z.object({
  name: z.string().trim().min(2).max(200),
  name_km: optText(300),
  site_type: z.enum(SITE_TYPES),
  latitude: z.coerce.number().min(9.5).max(14.8, 'Location must be inside Cambodia'),
  longitude: z.coerce.number().min(102.3).max(107.7, 'Location must be inside Cambodia'),
  chainage: optText(40),
  description: optText(1000),
  status: z.enum(['PLANNED', 'IN_PROGRESS', 'DONE', 'ON_HOLD', 'CANCELLED']).default('PLANNED'),
  progress: z.coerce.number().min(0).max(100).default(0),
  planned_start: optDate,
  planned_end: optDate,
  responsible_id: optId,
});

// A road route is a GeoJSON LineString: [[lng, lat], ...]
const routeSchema = z.object({
  latitude: z.coerce.number().min(-90).max(90).nullable().optional(),
  longitude: z.coerce.number().min(-180).max(180).nullable().optional(),
  map_zoom: z.coerce.number().min(3).max(20).nullable().optional(),
  road_length_km: z.coerce.number().min(0).max(10000).nullable().optional(),
  route: z.array(z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)])).max(3000).nullable().optional(),
});

/** Throws unless the user may work on this project (own-projects scope = managed or assigned). */
async function assertMine(projectId, req) {
  if (!req.user.ownOnly) return;
  const ok = await one(`SELECT 1 ok FROM dual WHERE :p IN ${myProjects()}`, { p: projectId, me: req.user.employeeId || '-' });
  if (!ok) throw forbidden('You can only manage your assigned projects');
}

const SITE_SELECT = `
  SELECT s.*, e.name_en AS responsible_name, e.name_km AS responsible_name_km, p.code AS project_code, p.name AS project_name
    FROM project_sites s JOIN projects p ON p.id = s.project_id LEFT JOIN employees e ON e.id = s.responsible_id`;

/** Picking a customer writes its name into the free-text client column (old reports keep working). */
async function clientFromCustomer(db, data) {
  if (!data.customer_id) return;
  const c = await db.one('SELECT name FROM customers WHERE id = :id', { id: data.customer_id });
  if (!c) throw bad('Unknown customer');
  data.client = String(c.name).slice(0, 200);
}

export default crud({
  module: 'projects',
  table: 'projects',
  select: SELECT,
  search: ['code', 'name', 'name_km', 'location', 'province', 'client', 'manager_name'],
  filters: { status: 'status', manager_id: 'manager_id', customer_id: 'customer_id' },
  orderBy: "CASE status WHEN 'ACTIVE' THEN 0 WHEN 'PLANNING' THEN 1 WHEN 'ON_HOLD' THEN 2 ELSE 3 END, code",
  schema,
  dateCols: ['start_date', 'expected_end_date', 'actual_end_date'],
  transform: (row) => withRoute(row),
  scope: (req) => (req.user.ownOnly ? { sql: `id IN ${myProjects()}`, binds: { me: req.user.employeeId || '-' } } : null),
  async beforeCreate(db, data, req) {
    if (req.user.ownOnly) data.manager_id = req.user.employeeId;
    await clientFromCustomer(db, data);
    const year = (data.start_date || todayKH()).slice(0, 4);
    return { ...data, code: await nextNumber(db, 'projects', 'code', `PRJ-${year}-`, 3), created_by: req.user.id };
  },
  async beforeUpdate(db, data, old, req) {
    await assertMine(old.id, req);
    if (req.user.ownOnly) delete data.manager_id;
    await clientFromCustomer(db, data);
    if (data.status === 'COMPLETED' && !data.actual_end_date && !old.actual_end_date) data.actual_end_date = todayKH();
    return data;
  },
  async afterUpdate(db, pid, data, old, req) {
    if (data.progress !== undefined && Number(data.progress) !== Number(old.progress)) {
      await db.exec(`INSERT INTO project_progress (project_id, report_date, progress, note, created_by) VALUES (:p, TRUNC(SYSDATE), :g, 'Progress updated', :u)`,
        { p: pid, g: data.progress, u: req.user.id });
    }
  },
  extra(r) {
    // Company-wide map: every visible project with its route and work sites.
    r.get('/map/overview', allow('projects'), ah(async (req, res) => {
      const own = req.user.ownOnly;
      const binds = own ? { me: req.user.employeeId || '-' } : {};
      const where = own ? `WHERE p.id IN ${myProjects()}` : '';
      const projects = await query(`
        SELECT p.id, p.code, p.name, p.name_km, p.status, p.progress, p.planned_progress, p.province, p.location, p.latitude, p.longitude,
               p.map_zoom, p.route_geojson, p.road_length_km, p.photo_url, m.name_en AS manager_name,
               (SELECT COUNT(*) FROM vehicles v WHERE v.project_id = p.id AND v.status <> 'RETIRED') AS equipment_count,
               (SELECT COUNT(*) FROM project_assignments a WHERE a.project_id = p.id AND a.end_date IS NULL) AS team_size
          FROM projects p LEFT JOIN employees m ON m.id = p.manager_id ${where} ORDER BY p.code`, binds);
      const sites = await query(`${SITE_SELECT} ${own ? `WHERE s.project_id IN ${myProjects()}` : ''} ORDER BY p.code, s.chainage, s.name`, binds);
      res.json({ projects: projects.map(withRoute), sites });
    }));

    r.get('/:id/summary', allow('projects'), ah(async (req, res) => {
      const id = req.params.id;
      const p = await one(`SELECT * FROM (${SELECT}) q WHERE q.id = :id`, { id });
      if (!p) throw notFound();
      await assertMine(id, req);
      const [team, equipment, byCategory, progress, monthly, income, attendance, sites] = await Promise.all([
        query(`SELECT a.id, a.site_role, a.start_date, e.id AS employee_id, e.emp_code, e.name_en, e.name_km, e.photo_url, pos.name_en AS position_name
                 FROM project_assignments a JOIN employees e ON e.id = a.employee_id LEFT JOIN positions pos ON pos.id = e.position_id
                WHERE a.project_id = :id AND a.end_date IS NULL ORDER BY e.emp_code`, { id }),
        query(`SELECT v.id, v.code, v.name, v.vehicle_type, v.status, v.photo_url, d.name_en AS driver_name FROM vehicles v
                 LEFT JOIN employees d ON d.id = v.driver_id WHERE v.project_id = :id ORDER BY v.code`, { id }),
        query(`SELECT c.code, c.name_en, c.name_km, c.color, ROUND(SUM(e.amount_usd),2) AS total
                 FROM v_expenses_usd e JOIN expense_categories c ON c.id = e.category_id
                WHERE e.project_id = :id AND e.status = 'APPROVED' GROUP BY c.code, c.name_en, c.name_km, c.color ORDER BY total DESC`, { id }),
        query(`SELECT report_date, progress, note FROM project_progress WHERE project_id = :id ORDER BY report_date`, { id }),
        query(`SELECT TO_CHAR(txn_date,'YYYY-MM') AS month, ROUND(SUM(amount_usd),2) AS expense FROM v_expenses_usd
                WHERE project_id = :id AND status = 'APPROVED' GROUP BY TO_CHAR(txn_date,'YYYY-MM') ORDER BY 1`, { id }),
        query(`SELECT income_no, income_date, description, amount, currency, status FROM income_records WHERE project_id = :id ORDER BY income_date DESC`, { id }),
        one(`SELECT COUNT(*) AS days, NVL(SUM(work_hours),0) AS hours FROM attendance WHERE project_id = :id AND status = 'PRESENT'`, { id }),
        query(`${SITE_SELECT} WHERE s.project_id = :id ORDER BY s.chainage, s.name`, { id }),
      ]);
      res.json({ project: withRoute(p), team, equipment, byCategory, progress, monthly, income, attendance, sites,
        budgetRemaining: Number(p.budget) - Number(p.spent_usd) });
    }));

    // Save the site location and the road route drawn on the map.
    r.put('/:id/map', allow('projects', 'map'), ah(async (req, res) => {
      const d = parse(routeSchema, req.body);
      await assertMine(req.params.id, req);
      await tx(async (db) => {
        const old = await db.one('SELECT id, latitude, longitude, road_length_km FROM projects WHERE id = :id FOR UPDATE', { id: req.params.id });
        if (!old) throw notFound();
        const geo = d.route && d.route.length >= 2 ? JSON.stringify({ type: 'LineString', coordinates: d.route.map(([x, y]) => [Number(x.toFixed(6)), Number(y.toFixed(6))]) }) : null;
        // route omitted → keep the saved route; route null/[] → clear it.
        const setRoute = d.route !== undefined;
        await db.exec(`UPDATE projects SET latitude = :lat, longitude = :lng, map_zoom = NVL(:z, map_zoom),
                       ${setRoute ? 'route_geojson = :g,' : ''} road_length_km = NVL(:len, road_length_km) WHERE id = :id`,
        { lat: d.latitude ?? old.latitude, lng: d.longitude ?? old.longitude, z: d.map_zoom ?? null,
          ...(setRoute ? { g: { val: geo, type: oracledb.CLOB } } : {}), len: d.road_length_km ?? null, id: old.id });
        await audit(req, 'PROJECT_MAP_UPDATE', 'projects', old.id, { latitude: old.latitude, longitude: old.longitude, road_length_km: old.road_length_km },
          { latitude: d.latitude, longitude: d.longitude, route_points: d.route?.length || 0, road_length_km: d.road_length_km }, db);
      });
      res.json({ ok: true });
    }));

    // ---------- Work sites (bridge, culvert, road section, camp …) ----------
    r.post('/:id/sites', allow('projects', 'map'), ah(async (req, res) => {
      const d = parse(siteSchema, req.body);
      await assertMine(req.params.id, req);
      const sid = await tx(async (db) => {
        const p = await db.one('SELECT id, status FROM projects WHERE id = :id', { id: req.params.id });
        if (!p) throw notFound();
        const out = await db.exec(`INSERT INTO project_sites (project_id, name, name_km, site_type, latitude, longitude, chainage, description, status, progress,
                                    planned_start, planned_end, responsible_id, created_by)
                                    VALUES (:p, :n, :nk, :t, :lat, :lng, :ch, :ds, :st, :pg, TO_DATE(:ps,'YYYY-MM-DD'), TO_DATE(:pe,'YYYY-MM-DD'), :rid, :u) RETURNING id INTO :out_id`,
        { p: p.id, n: d.name, nk: d.name_km, t: d.site_type, lat: d.latitude, lng: d.longitude, ch: d.chainage, ds: d.description, st: d.status, pg: d.progress,
          ps: d.planned_start, pe: d.planned_end, rid: d.responsible_id, u: req.user.id, out_id: { dir: oracledb.BIND_OUT, type: oracledb.STRING, maxSize: 32 } });
        const newId = out.outBinds.out_id[0];
        await audit(req, 'SITE_CREATE', 'project_sites', newId, null, d, db);
        return newId;
      });
      res.status(201).json(await one(`${SITE_SELECT} WHERE s.id = :id`, { id: sid }));
    }));

    r.put('/sites/:siteId', allow('projects', 'map'), ah(async (req, res) => {
      const d = parse(siteSchema.partial(), req.body);
      const old = await one('SELECT * FROM project_sites WHERE id = :id', { id: req.params.siteId });
      if (!old) throw notFound();
      await assertMine(old.project_id, req);
      const cols = Object.keys(d).filter((k) => d[k] !== undefined);
      if (cols.length) {
        const sets = cols.map((c) => (['planned_start', 'planned_end'].includes(c) ? `${c} = TO_DATE(:${c},'YYYY-MM-DD')` : `${c} = :${c}`));
        await tx(async (db) => {
          await db.exec(`UPDATE project_sites SET ${sets.join(', ')}, updated_at = SYSTIMESTAMP WHERE id = :id`, { ...Object.fromEntries(cols.map((c) => [c, d[c]])), id: old.id });
          await audit(req, 'SITE_UPDATE', 'project_sites', old.id, old, d, db);
        });
      }
      res.json(await one(`${SITE_SELECT} WHERE s.id = :id`, { id: old.id }));
    }));

    r.delete('/sites/:siteId', allow('projects', 'map'), ah(async (req, res) => {
      const old = await one('SELECT * FROM project_sites WHERE id = :id', { id: req.params.siteId });
      if (!old) throw notFound();
      await assertMine(old.project_id, req);
      if (old.status !== 'PLANNED') throw bad('Only PLANNED sites can be deleted; set the status to CANCELLED instead');
      await tx(async (db) => {
        await trash(db, req, { table: 'project_sites', where: 'id = :id', binds: { id: old.id } }, { label: `Project site: ${old.name || old.id}` });
        await audit(req, 'SITE_DELETE', 'project_sites', old.id, old, null, db);
      });
      res.json({ ok: true });
    }));

    r.post('/:id/assign', allow('projects', 'edit'), ah(async (req, res) => {
      const d = parse(z.object({ employee_id: id, site_role: optText(80), start_date: date }), req.body);
      await assertMine(req.params.id, req);
      await tx(async (db) => {
        const p = await db.one('SELECT id, manager_id, status FROM projects WHERE id = :id', { id: req.params.id });
        if (!p) throw notFound();
        if (['COMPLETED', 'CANCELLED'].includes(p.status)) throw bad('Project is closed');
        const dup = await db.one('SELECT id FROM project_assignments WHERE project_id = :p AND employee_id = :e AND end_date IS NULL', { p: p.id, e: d.employee_id });
        if (dup) throw bad('Employee is already assigned to this project');
        await db.exec(`INSERT INTO project_assignments (project_id, employee_id, site_role, start_date, assigned_by)
                       VALUES (:p, :e, :r, TO_DATE(:s,'YYYY-MM-DD'), :u)`, { p: p.id, e: d.employee_id, r: d.site_role, s: d.start_date, u: req.user.id });
        await audit(req, 'PROJECT_ASSIGN', 'project_assignments', p.id, null, d, db);
      });
      res.status(201).json({ ok: true });
    }));

    r.post('/:id/unassign/:assignmentId', allow('projects', 'edit'), ah(async (req, res) => {
      await assertMine(req.params.id, req);
      await tx(async (db) => {
        const n = await db.exec(`UPDATE project_assignments SET end_date = TRUNC(SYSDATE) WHERE id = :a AND project_id = :p AND end_date IS NULL`,
          { a: req.params.assignmentId, p: req.params.id });
        if (!n.rowsAffected) throw notFound('Assignment not found');
        await audit(req, 'PROJECT_UNASSIGN', 'project_assignments', req.params.assignmentId, null, null, db);
      });
      res.json({ ok: true });
    }));

    r.post('/:id/progress', allow('projects', 'edit'), ah(async (req, res) => {
      const d = parse(z.object({ progress: z.coerce.number().min(0).max(100), report_date: date, note: optText(1000) }), req.body);
      await assertMine(req.params.id, req);
      await tx(async (db) => {
        const p = await db.one('SELECT id, progress FROM projects WHERE id = :id FOR UPDATE', { id: req.params.id });
        if (!p) throw notFound();
        await db.exec(`INSERT INTO project_progress (project_id, report_date, progress, note, created_by) VALUES (:p, TO_DATE(:d,'YYYY-MM-DD'), :g, :n, :u)`,
          { p: p.id, d: d.report_date, g: d.progress, n: d.note, u: req.user.id });
        await db.exec('UPDATE projects SET progress = :g WHERE id = :id', { g: d.progress, id: p.id });
        await audit(req, 'PROJECT_PROGRESS', 'projects', p.id, { progress: p.progress }, d, db);
      });
      res.status(201).json({ ok: true });
    }));
  },
});

function withRoute(p) {
  const { route_geojson: g, ...rest } = p;
  let route = null;
  try { route = g ? JSON.parse(g).coordinates : null; } catch { route = null; }
  return { ...rest, route };
}
