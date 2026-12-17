// Crew expense statement (របាយការណ៍ចំណាយតាមក្រុម): what each crew cost, by category and line by line, for the
// last 1 / 3 / 6 months or one calendar month. Laid out like a bank statement; a printed copy gets a verification
// number and code (lib/docverify.js).
//
// Who sees what: managers (reports.view or crews.approve) see every crew and the all-crews overview; a foreman sees
// only the crew he leads. Salaries of named people only appear for roles with employees.salary.
//
// Categories (all amounts in USD; KHR converted at the record's own rate):
//   WAGES        crew cash payouts handed out (PAID)
//   SALARY       payroll (gross) of the crew's members for the months they were in the crew (approved periods)
//   FUEL         fuel for the crew or its machines
//   MAINTENANCE  repairs / service of the crew's machines (not only scheduled)
//   OTHER        approved manual expenses charged to the crew (or to one of its machines)
import { Router } from 'express';
import { z } from 'zod';
import { query, one, tx } from '../db.js';
import { ah, parse, forbidden, notFound, audit, todayKH, currentRate, getSettings } from '../lib/util.js';
import { can } from '../lib/permissions.js';
import { issueVerification } from '../lib/docverify.js';

const r = Router();
export const CATEGORIES = ['WAGES', 'SALARY', 'FUEL', 'MAINTENANCE', 'OTHER'];
const seesAll = (req) => can(req.user.role, 'reports', 'view') || can(req.user.role, 'crews', 'approve');
const seesSalary = (req) => can(req.user.role, 'employees', 'salary');

/** { from, to, label } from ?months=1|3|6 (rolling, ending today) or ?month=YYYY-MM. */
export function periodOf(q) {
  const today = todayKH();
  if (q.month && /^\d{4}-(0[1-9]|1[0-2])$/.test(q.month)) {
    const [y, m] = q.month.split('-').map(Number);
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const to = `${q.month}-${String(last).padStart(2, '0')}`;
    return { from: `${q.month}-01`, to: to > today ? today : to, months: null, month: q.month };
  }
  const months = [1, 3, 6].includes(Number(q.months)) ? Number(q.months) : 1;
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - months);
  d.setUTCDate(d.getUTCDate() + 1);
  return { from: d.toISOString().slice(0, 10), to: today, months, month: null };
}

const usd = (amount, cur, rate) => Math.round((cur === 'KHR' ? Number(amount) / Number(rate || 4100) : Number(amount)) * 100) / 100;

/** Every cost line of one crew in [from, to]. */
async function crewLines(crewId, { from, to }, withSalary) {
  const b = { c: crewId, f: from, t: to };
  const RANGE = (col) => `${col} >= TO_DATE(:f,'YYYY-MM-DD') AND ${col} < TO_DATE(:t,'YYYY-MM-DD') + 1`;
  const MACHINES = 'SELECT id FROM vehicles WHERE crew_id = :c';
  const rate = await currentRate();
  const [wages, salary, fuel, maint, other] = await Promise.all([
    query(`SELECT TO_CHAR(CAST(paid_at AS DATE),'YYYY-MM-DD') d, pay_no ref, purpose detail, total_amount amount, currency
             FROM crew_payouts WHERE crew_id = :c AND status = 'PAID' AND ${RANGE('CAST(paid_at AS DATE)')}`, b),
    withSalary ? query(`
      SELECT TO_CHAR(LAST_DAY(TO_DATE(pp.period_month||'-01','YYYY-MM-DD')),'YYYY-MM-DD') d, pp.period_month ref,
             e.emp_code || ' ' || e.name_en detail, p.gross_salary amount, p.currency, pp.exchange_rate rate
        FROM payrolls p JOIN payroll_periods pp ON pp.id = p.period_id JOIN employees e ON e.id = p.employee_id
        JOIN crew_members m ON m.employee_id = p.employee_id AND m.crew_id = :c
             AND m.joined_on <= LAST_DAY(TO_DATE(pp.period_month||'-01','YYYY-MM-DD'))
             AND (m.left_on IS NULL OR m.left_on >= TO_DATE(pp.period_month||'-01','YYYY-MM-DD'))
       WHERE pp.status IN ('APPROVED','LOCKED','PAID') AND ${RANGE("LAST_DAY(TO_DATE(pp.period_month||'-01','YYYY-MM-DD'))")}`, b) : [],
    query(`SELECT TO_CHAR(f.fuel_date,'YYYY-MM-DD') d, f.fuel_no ref,
                  f.liters || ' L ' || f.fuel_type || NVL2(v.code, ' · ' || v.code || ' ' || v.name, '') detail, f.total_amount amount, f.currency, f.exchange_rate rate, f.vehicle_id vid, f.liters
             FROM fuel_records f LEFT JOIN vehicles v ON v.id = f.vehicle_id
            WHERE (f.crew_id = :c OR f.vehicle_id IN (${MACHINES})) AND ${RANGE('f.fuel_date')}`, b),
    query(`SELECT TO_CHAR(m.maint_date,'YYYY-MM-DD') d, m.maint_no ref,
                  m.maint_type || ' · ' || v.code || ' ' || v.name || NVL2(m.description, ' — ' || SUBSTR(m.description, 1, 120), '') detail,
                  m.total_cost amount, m.currency, m.exchange_rate rate, m.vehicle_id vid
             FROM maintenance_records m JOIN vehicles v ON v.id = m.vehicle_id
            WHERE m.vehicle_id IN (${MACHINES}) AND m.status <> 'SCHEDULED' AND ${RANGE('m.maint_date')}`, b),
    query(`SELECT TO_CHAR(x.txn_date,'YYYY-MM-DD') d, x.txn_no ref, NVL(k.name_km, k.name_en) || ' · ' || x.description || NVL2(x.vendor, ' (' || x.vendor || ')', '') detail,
                  x.amount, x.currency, x.exchange_rate rate, k.name_en cat_en, k.name_km cat_km, x.vehicle_id vid
             FROM expenses x JOIN expense_categories k ON k.id = x.category_id
            WHERE x.status = 'APPROVED' AND x.source = 'MANUAL'
              AND (x.crew_id = :c OR (x.crew_id IS NULL AND x.vehicle_id IN (${MACHINES}))) AND ${RANGE('x.txn_date')}`, b),
  ]);
  const lines = [];
  const add = (cat, rows) => rows.forEach((x) => lines.push({ date: x.d, ref: x.ref, category: cat, detail: x.detail,
    amount: usd(x.amount, x.currency, x.rate || rate), original: x.currency === 'KHR' ? { amount: Number(x.amount), currency: 'KHR' } : null,
    vehicle_id: x.vid || null, liters: x.liters != null ? Number(x.liters) : null }));
  add('WAGES', wages); add('SALARY', salary); add('FUEL', fuel); add('MAINTENANCE', maint); add('OTHER', other);
  lines.sort((a, b2) => a.date.localeCompare(b2.date) || a.ref.localeCompare(b2.ref));
  let run = 0;
  for (const l of lines) { run = Math.round((run + l.amount) * 100) / 100; l.balance = run; }
  return lines;
}

function summarize(lines) {
  const byCat = Object.fromEntries(CATEGORIES.map((k) => [k, 0]));
  const byMonth = {};
  for (const l of lines) {
    byCat[l.category] = Math.round((byCat[l.category] + l.amount) * 100) / 100;
    const m = l.date.slice(0, 7);
    byMonth[m] ??= Object.fromEntries([...CATEGORIES, 'TOTAL'].map((k) => [k, 0]));
    byMonth[m][l.category] = Math.round((byMonth[m][l.category] + l.amount) * 100) / 100;
    byMonth[m].TOTAL = Math.round((byMonth[m].TOTAL + l.amount) * 100) / 100;
  }
  const total = Math.round(lines.reduce((s, l) => s + l.amount, 0) * 100) / 100;
  return { byCat, byMonth: Object.entries(byMonth).sort(([a], [b]) => a.localeCompare(b)).map(([month, v]) => ({ month, ...v })), total, count: lines.length };
}

const CREW = `
  SELECT c.id, c.code, c.name, c.status, p.code AS project_code, p.name AS project_name,
         f.emp_code AS foreman_code, f.name_en AS foreman_en, f.name_km AS foreman_km,
         (SELECT COUNT(*) FROM crew_members m WHERE m.crew_id = c.id AND m.left_on IS NULL) AS members,
         (SELECT COUNT(*) FROM vehicles v WHERE v.crew_id = c.id) AS machines
    FROM crews c LEFT JOIN projects p ON p.id = c.project_id JOIN employees f ON f.id = c.foreman_id`;

function crewAccess(req, crewId) {
  if (seesAll(req)) return;
  if (req.user.leadsCrew && req.user.leadsCrew === crewId) return;
  throw forbidden('You can only see the statement of the crew you lead');
}

/** The crew's machines and what each one cost in the period (fuel litres and USD, maintenance, other). */
async function machineCosts(crewId, lines) {
  const vs = await query(`SELECT id, code, name, vehicle_type, plate_no, brand, model, status FROM vehicles WHERE crew_id = :c ORDER BY code`, { c: crewId });
  const known = new Set(vs.map((v) => v.id));
  const row = (v) => ({ ...v, liters: 0, FUEL: 0, MAINTENANCE: 0, OTHER: 0, total: 0, lines: 0 });
  const by = Object.fromEntries(vs.map((v) => [v.id, row(v)]));
  const shared = row({ id: null, code: null, name: null, vehicle_type: 'SHARED' });
  const r2 = (n) => Math.round(n * 100) / 100;
  for (const l of lines) {
    if (!['FUEL', 'MAINTENANCE', 'OTHER'].includes(l.category)) continue;
    if (l.category === 'OTHER' && !l.vehicle_id) continue;
    const m = l.vehicle_id && known.has(l.vehicle_id) ? by[l.vehicle_id] : shared;
    m[l.category] = r2(m[l.category] + l.amount); m.total = r2(m.total + l.amount); m.lines += 1;
    if (l.liters) m.liters = Math.round((m.liters + l.liters) * 10) / 10;
  }
  return [...Object.values(by), ...(shared.lines ? [shared] : [])];
}

// Overview: every crew (managers) or just my crew (foreman), with totals per category.
r.get('/', ah(async (req, res) => {
  const all = seesAll(req);
  if (!all && !req.user.leadsCrew) throw forbidden('Only managers and crew foremen see crew expenses');
  const period = periodOf(req.query);
  const crews = await query(`${CREW} ${all ? "WHERE c.status = 'ACTIVE' OR EXISTS (SELECT 1 FROM crew_payouts x WHERE x.crew_id = c.id)" : 'WHERE c.id = :c'} ORDER BY c.code`,
    all ? {} : { c: req.user.leadsCrew });
  const rows = [];
  for (const c of crews) rows.push({ ...c, ...summarize(await crewLines(c.id, period, seesSalary(req))) });
  const grand = Object.fromEntries(CATEGORIES.map((k) => [k, Math.round(rows.reduce((s, x) => s + x.byCat[k], 0) * 100) / 100]));
  res.json({ period, all, salary: seesSalary(req), categories: CATEGORIES, crews: rows.map(({ byMonth, ...x }) => ({ ...x, byMonth })),
    grand: { ...grand, total: Math.round(rows.reduce((s, x) => s + x.total, 0) * 100) / 100 } });
}));

// One crew's statement, line by line.
r.get('/:crewId', ah(async (req, res) => {
  crewAccess(req, req.params.crewId);
  const crew = await one(`${CREW} WHERE c.id = :id`, { id: req.params.crewId });
  if (!crew) throw notFound();
  const period = periodOf(req.query);
  const lines = await crewLines(crew.id, period, seesSalary(req));
  res.json({ period, crew, salary: seesSalary(req), categories: CATEGORIES, lines, machines: await machineCosts(crew.id, lines), ...summarize(lines) });
}));

// Print: give this statement a verification number and code (the totals are stored so a check shows them).
r.post('/:crewId/issue', ah(async (req, res) => {
  crewAccess(req, req.params.crewId);
  const crew = await one(`${CREW} WHERE c.id = :id`, { id: req.params.crewId });
  if (!crew) throw notFound();
  const q = parse(z.object({ months: z.coerce.number().optional(), month: z.string().optional() }), req.body || {});
  const period = periodOf(q);
  const lines = await crewLines(crew.id, period, seesSalary(req));
  const s = summarize(lines);
  const machines = (await machineCosts(crew.id, lines)).map((m) => ({ code: m.code || 'SHARED', name: m.name, total: m.total }));
  const out = await tx(async (db) => {
    const n = await db.one('SELECT seq_crew_statement.NEXTVAL AS n FROM dual');
    const docNo = `CST-${period.to.slice(0, 7).replace('-', '')}-${String(n.n).padStart(4, '0')}`;
    const company = await getSettings();
    const v = await issueVerification(db, { kind: 'CREW_STATEMENT', docNo, refId: null, userId: req.user.id, days: 365, facts: {
      company_km: company.company_name_km, company_en: company.company_name_en, crew_code: crew.code, crew_name: crew.name, project: crew.project_name || null,
      from: period.from, to: period.to, currency: 'USD', by_category: s.byCat, machines, total: s.total, lines: s.count, salary_included: seesSalary(req),
      issued_by: req.user.name || req.user.email } });
    await audit(req, 'CREW_STATEMENT_ISSUE', 'crews', crew.code, null, { doc_no: docNo, from: period.from, to: period.to, total: s.total }, db);
    return v;
  });
  res.json(out);
}));

export default r;
