// Work crews (ក្រុមការងារ): one foreman (មេការ) holds each crew.
//  - Staff with "crews" permissions create crews, choose the foreman and members, and approve payouts.
//  - The foreman (by employee link, whatever their role) records the crew's attendance — scan a member's ID card
//    or tap the name — and asks for cash payouts for the crew, then hands the cash out person by person.
//  - Money: exact decimals only (decimal.js), the person who asked for a payout and the crew's foreman can never
//    approve it, and payouts are never deleted (they end PAID, REJECTED or CANCELLED).
import { Router } from 'express';
import { z } from 'zod';
import { query, one, tx } from '../db.js';
import { can } from '../lib/permissions.js';
import { ah, parse, bad, conflict, forbidden, notFound, audit, notify, todayKH, timeKH, getSettings, myProjects } from '../lib/util.js';
import { optDate, id, optId, optText, text, currency } from '../lib/schemas.js';
import { D, n2 } from '../lib/money.js';
import { halfFor, sessionHours } from './attendance.js';
import { buildKhqr } from '../../../shared/khqr.js';
import { feature } from '../lib/features.js';

const r = Router();

// ---------- pure helpers (unit-tested) ----------
/** Smallest unit per currency: cents for USD, whole riel for KHR. */
export const SCALE = { USD: 2, KHR: 0 };

/** Amount must be positive and have no more decimals than the currency allows. Returns a Decimal. */
export function checkAmount(v, cur) {
  const d = D(v);
  if (!d.isFinite() || d.lte(0)) throw bad('Amounts must be greater than 0');
  if (d.decimalPlaces() > SCALE[cur]) throw bad(cur === 'KHR' ? 'Riel amounts must be whole numbers' : 'USD amounts have at most 2 decimals');
  return d;
}

/**
 * Split total into shares proportional to weights, in whole smallest units (cents / riel), so the shares always add
 * up to exactly the total. Leftover units go to the largest remainders (ties: earlier in the list).
 * weights: array of non-negative numbers/strings. Returns array of decimal strings.
 */
export function splitAmount(total, weights, cur) {
  const scale = SCALE[cur];
  const units = D(total).mul(D(10).pow(scale));
  if (!units.isInteger() || units.lte(0)) throw bad('Total has too many decimals for the currency');
  const w = weights.map((x) => D(x));
  if (w.some((x) => x.isNegative())) throw bad('Weights cannot be negative');
  const sumW = w.reduce((a, b) => a.plus(b), D(0));
  if (sumW.lte(0)) throw bad('Nobody has a share (no days present in the period?)');
  const raw = w.map((x) => units.mul(x).div(sumW));
  const base = raw.map((x) => x.floor());
  let left = units.minus(base.reduce((a, b) => a.plus(b), D(0))).toNumber();
  const order = raw.map((x, i) => ({ i, rem: x.minus(x.floor()) })).sort((a, b) => b.rem.cmp(a.rem) || a.i - b.i);
  for (const o of order) { if (left <= 0) break; if (w[o.i].gt(0)) { base[o.i] = base[o.i].plus(1); left -= 1; } }
  return base.map((u) => u.div(D(10).pow(scale)).toFixed(scale));
}

/** Card QR → card token. Accepts the verify-card link printed on ID cards, or the bare token. */
export function cardToken(payload) {
  const s = String(payload || '').trim();
  const m = /verify-card\/([A-Za-z0-9_-]{16,80})(?:[?#].*)?$/.exec(s) || /^([A-Za-z0-9_-]{16,80})$/.exec(s);
  return m ? m[1] : null;
}

// ---------- access ----------
const isForeman = (req, crew) => !!req.user.employeeId && crew.foreman_id === req.user.employeeId;
const staffSees = (req) => can(req.user.role, 'crews', 'view');

async function loadCrew(db, crewId) {
  const c = await (db || { one }).one(`SELECT c.*, p.code AS project_code, p.name AS project_name FROM crews c LEFT JOIN projects p ON p.id = c.project_id WHERE c.id = :id`, { id: crewId });
  if (!c) throw notFound('Crew not found');
  return c;
}
/** Own-projects roles (PM) only see crews on their projects. */
async function assertScope(req, crew) {
  if (!req.user.ownOnly || isForeman(req, crew)) return;
  if (!crew.project_id) throw forbidden('Not your project');
  const ok = await one(`SELECT 1 ok FROM dual WHERE :p IN ${myProjects()}`, { p: crew.project_id, me: req.user.employeeId || '-' });
  if (!ok) throw forbidden('Not your project');
}
async function canSee(req, crew) {
  if (isForeman(req, crew)) return;
  if (!staffSees(req)) throw forbidden();
  await assertScope(req, crew);
}
async function canRun(req, crew, module = 'crews', action = 'edit') {
  if (isForeman(req, crew)) return;
  if (!can(req.user.role, module, action)) throw forbidden('Only the crew foreman or a manager can do this');
  await assertScope(req, crew);
}

const CREW_LIST = `
  SELECT c.id, c.code, c.name, c.status, c.notes, c.project_id, p.code AS project_code, p.name AS project_name,
         c.foreman_id, f.emp_code AS foreman_code, f.name_en AS foreman_name, f.name_km AS foreman_name_km, f.photo_url AS foreman_photo, f.phone AS foreman_phone,
         (SELECT COUNT(*) FROM crew_members m WHERE m.crew_id = c.id AND m.left_on IS NULL) AS members,
         (SELECT COUNT(*) FROM crew_members m JOIN attendance a ON a.employee_id = m.employee_id AND a.work_date = TO_DATE(:today,'YYYY-MM-DD') AND a.status = 'PRESENT'
           WHERE m.crew_id = c.id AND m.left_on IS NULL) AS present_today,
         (SELECT COUNT(*) FROM crew_payouts x WHERE x.crew_id = c.id AND x.status = 'SUBMITTED') AS pending_payouts,
         (SELECT COUNT(*) FROM crew_payouts x WHERE x.crew_id = c.id AND x.status = 'APPROVED') AS to_hand_out
    FROM crews c JOIN employees f ON f.id = c.foreman_id LEFT JOIN projects p ON p.id = c.project_id`;

async function members(crewId, day) {
  return query(`SELECT m.id AS membership_id, m.employee_id, TO_CHAR(m.joined_on,'YYYY-MM-DD') AS joined_on, e.emp_code, e.name_en, e.name_km, e.photo_url, e.phone,
                       ps.name_en AS position_name, ps.name_km AS position_name_km, e.status AS employee_status,
                       a.status AS att_status, a.method AS att_method,
                       TO_CHAR(a.am_in AT TIME ZONE '+07:00','HH24:MI') AS am_in, TO_CHAR(a.pm_in AT TIME ZONE '+07:00','HH24:MI') AS pm_in,
                       TO_CHAR(a.check_in AT TIME ZONE '+07:00','HH24:MI') AS check_in, a.am_late, a.pm_late
                  FROM crew_members m JOIN employees e ON e.id = m.employee_id
                  LEFT JOIN positions ps ON ps.id = e.position_id
                  LEFT JOIN attendance a ON a.employee_id = m.employee_id AND a.work_date = TO_DATE(:d,'YYYY-MM-DD')
                 WHERE m.crew_id = :c AND m.left_on IS NULL ORDER BY e.emp_code`, { c: crewId, d: day });
}

const PAYOUT_COLS = `x.id, x.pay_no, x.crew_id, c.code AS crew_code, c.name AS crew_name, x.foreman_id, f.name_en AS foreman_name, f.name_km AS foreman_name_km,
       x.purpose, TO_CHAR(x.period_from,'YYYY-MM-DD') AS period_from, TO_CHAR(x.period_to,'YYYY-MM-DD') AS period_to, x.currency, x.total_amount, x.status,
       x.created_by, cu.full_name AS created_by_name, x.created_at, x.decided_by, du.full_name AS decided_by_name, x.decided_at, x.decision_note, x.paid_at,
       TO_CHAR(x.pay_date,'YYYY-MM-DD') AS pay_date,
       (SELECT COUNT(*) FROM crew_payout_lines l WHERE l.payout_id = x.id) AS lines,
       (SELECT COUNT(*) FROM crew_payout_lines l WHERE l.payout_id = x.id AND l.handed_at IS NOT NULL) AS handed,
       NVL((SELECT SUM(l.amount) FROM crew_payout_lines l WHERE l.payout_id = x.id AND l.handed_at IS NULL), 0) AS remaining_amount`;
const PAYOUT_FROM = `FROM crew_payouts x JOIN crews c ON c.id = x.crew_id JOIN employees f ON f.id = x.foreman_id
       LEFT JOIN users cu ON cu.id = x.created_by LEFT JOIN users du ON du.id = x.decided_by`;

async function payoutLines(pid) {
  return query(`SELECT l.id, l.employee_id, e.emp_code, e.name_en, e.name_km, e.photo_url, l.days_present, l.amount, l.handed_at, l.hand_method, l.pay_ref, u.full_name AS handed_by_name
                  FROM crew_payout_lines l JOIN employees e ON e.id = l.employee_id LEFT JOIN users u ON u.id = l.handed_by
                 WHERE l.payout_id = :p ORDER BY e.emp_code`, { p: pid });
}

// ---------- my crew (foreman) / my crew (member) ----------
r.get('/mine', ah(async (req, res) => {
  const me = req.user.employeeId;
  if (!me) return res.json({ crew: null, member_of: null, received: [] });
  const today = todayKH();
  const crew = await one(`${CREW_LIST} WHERE c.foreman_id = :me AND c.status = 'ACTIVE'`, { me, today });
  let out = { crew: null };
  if (crew) {
    const payouts = await query(`SELECT ${PAYOUT_COLS} ${PAYOUT_FROM} WHERE x.crew_id = :c ORDER BY x.created_at DESC FETCH FIRST 30 ROWS ONLY`, { c: crew.id });
    out = { crew, members: await members(crew.id, today), payouts, today, now: timeKH(), times: await dayTimes(crew.project_id, today),
      work_orders: await crewWorkOrders(crew.id), diary_today: await one(`SELECT ${DIARY_COLS} FROM crew_diaries d WHERE d.crew_id = :c AND d.work_date = TO_DATE(:d,'YYYY-MM-DD')`, { c: crew.id, d: today }) };
  }
  const member_of = await one(`SELECT c.id, c.code, c.name, p.name AS project_name, f.name_en AS foreman_name, f.name_km AS foreman_name_km, f.phone AS foreman_phone, f.photo_url AS foreman_photo
                                 FROM crew_members m JOIN crews c ON c.id = m.crew_id JOIN employees f ON f.id = c.foreman_id LEFT JOIN projects p ON p.id = c.project_id
                                WHERE m.employee_id = :me AND m.left_on IS NULL AND c.status = 'ACTIVE'`, { me });
  const received = await query(`SELECT x.pay_no, x.purpose, x.currency, x.status, l.amount, l.days_present, l.handed_at, c.name AS crew_name
                                  FROM crew_payout_lines l JOIN crew_payouts x ON x.id = l.payout_id JOIN crews c ON c.id = x.crew_id
                                 WHERE l.employee_id = :me AND x.status IN ('APPROVED','PAID') ORDER BY x.created_at DESC FETCH FIRST 20 ROWS ONLY`, { me });
  res.json({ ...out, member_of, received });
}));

// ---------- crews (staff) ----------
r.get('/', ah(async (req, res) => {
  if (!staffSees(req)) throw forbidden();
  const binds = { today: todayKH() };
  let where = 'WHERE 1=1';
  if (req.user.ownOnly) { where += ` AND (c.project_id IN ${myProjects()} OR c.foreman_id = :me)`; binds.me = req.user.employeeId || '-'; }
  if (req.query.status) { where += ' AND c.status = :st'; binds.st = String(req.query.status); } else where += " AND c.status = 'ACTIVE'";
  const rows = await query(`${CREW_LIST} ${where} ORDER BY c.code`, binds);
  const pending = can(req.user.role, 'crews', 'approve')
    ? Number((await one(`SELECT COUNT(*) n FROM crew_payouts WHERE status = 'SUBMITTED'`)).n) : 0;
  res.json({ rows, pending_approval: pending });
}));

// People who can be put in a crew (not already in another active crew / not holding another crew).
r.get('/candidates', ah(async (req, res) => {
  if (!can(req.user.role, 'crews', 'edit')) throw forbidden();
  const crew = req.query.crew_id ? String(req.query.crew_id) : '-';
  const rows = await query(`SELECT e.id, e.emp_code, e.name_en, e.name_km, e.photo_url, ps.name_en AS position_name, ps.name_km AS position_name_km,
                                   mc.code AS in_crew_code, mc.id AS in_crew_id, fc.code AS leads_crew_code, fc.id AS leads_crew_id
                              FROM employees e LEFT JOIN positions ps ON ps.id = e.position_id
                              LEFT JOIN crew_members m ON m.employee_id = e.id AND m.left_on IS NULL
                              LEFT JOIN crews mc ON mc.id = m.crew_id
                              LEFT JOIN crews fc ON fc.foreman_id = e.id AND fc.status = 'ACTIVE'
                             WHERE e.status IN ('ACTIVE','ON_LEAVE') ORDER BY e.emp_code`);
  res.json({ rows: rows.map((x) => ({ ...x, mine: x.in_crew_id === crew || x.leads_crew_id === crew })) });
}));

// ---------- who works where: every site, its crews, foreman and members, today's attendance; people in no crew ----------
r.get('/board', ah(async (req, res) => {
  if (!staffSees(req)) throw forbidden();
  const today = todayKH();
  const binds = { today, mo: today.slice(0, 7) };
  let scope = '';
  if (req.user.ownOnly) { scope = ` AND (c.project_id IN ${myProjects()} OR c.foreman_id = :me)`; binds.me = req.user.employeeId || '-'; }
  const crews = await query(`${CREW_LIST} WHERE c.status = 'ACTIVE' ${scope} ORDER BY p.code NULLS LAST, c.code`, { today, ...(binds.me ? { me: binds.me } : {}) });
  const people = await query(`SELECT m.crew_id, e.id AS employee_id, e.emp_code, e.name_en, e.name_km, e.photo_url, e.phone, ps.name_en AS position_name, ps.name_km AS position_name_km,
                                     a.status AS att_status, TO_CHAR(a.am_in AT TIME ZONE '+07:00','HH24:MI') AS am_in, TO_CHAR(a.pm_in AT TIME ZONE '+07:00','HH24:MI') AS pm_in,
                                     TO_CHAR(a.check_in AT TIME ZONE '+07:00','HH24:MI') AS check_in, a.is_late,
                                     (SELECT COUNT(*) FROM attendance x WHERE x.employee_id = e.id AND x.status = 'PRESENT' AND TO_CHAR(x.work_date,'YYYY-MM') = :mo) AS month_present,
                                     (SELECT COUNT(*) FROM attendance x WHERE x.employee_id = e.id AND x.is_late = 'Y' AND TO_CHAR(x.work_date,'YYYY-MM') = :mo) AS month_late
                                FROM crew_members m JOIN crews c ON c.id = m.crew_id JOIN employees e ON e.id = m.employee_id LEFT JOIN positions ps ON ps.id = e.position_id
                                LEFT JOIN attendance a ON a.employee_id = e.id AND a.work_date = TO_DATE(:today,'YYYY-MM-DD')
                               WHERE m.left_on IS NULL AND c.status = 'ACTIVE' ${scope} ORDER BY e.emp_code`, binds);
  const foremen = await query(`SELECT c.id AS crew_id, a.status AS att_status, TO_CHAR(a.am_in AT TIME ZONE '+07:00','HH24:MI') AS am_in, TO_CHAR(a.check_in AT TIME ZONE '+07:00','HH24:MI') AS check_in,
                                      ps.name_en AS position_name, ps.name_km AS position_name_km
                                 FROM crews c JOIN employees f ON f.id = c.foreman_id LEFT JOIN positions ps ON ps.id = f.position_id
                                 LEFT JOIN attendance a ON a.employee_id = f.id AND a.work_date = TO_DATE(:today,'YYYY-MM-DD')
                                WHERE c.status = 'ACTIVE'`, { today });
  const fm = Object.fromEntries(foremen.map((f) => [f.crew_id, f]));
  const open = await query(`SELECT crew_id, COUNT(*) n FROM work_orders WHERE status IN ('OPEN','IN_PROGRESS') GROUP BY crew_id`);
  const wo = Object.fromEntries(open.map((o) => [o.crew_id, Number(o.n)]));
  // Field staff in no crew (office departments are listed separately by the page).
  const free = await query(`SELECT e.id AS employee_id, e.emp_code, e.name_en, e.name_km, e.photo_url, ps.name_en AS position_name, ps.name_km AS position_name_km,
                                   NVL(e.department, ps.department) AS department, pa.code AS project_code, pa.name AS project_name
                              FROM employees e LEFT JOIN positions ps ON ps.id = e.position_id
                              LEFT JOIN (SELECT a.employee_id, p.code, p.name, ROW_NUMBER() OVER (PARTITION BY a.employee_id ORDER BY a.start_date DESC) rn
                                           FROM project_assignments a JOIN projects p ON p.id = a.project_id WHERE a.end_date IS NULL) pa ON pa.employee_id = e.id AND pa.rn = 1
                             WHERE e.status IN ('ACTIVE','ON_LEAVE')
                               AND NOT EXISTS (SELECT 1 FROM crew_members m JOIN crews c ON c.id = m.crew_id WHERE m.employee_id = e.id AND m.left_on IS NULL AND c.status = 'ACTIVE')
                               AND NOT EXISTS (SELECT 1 FROM crews c WHERE c.foreman_id = e.id AND c.status = 'ACTIVE')
                             ORDER BY e.emp_code`);
  res.json({ today, crews: crews.map((c) => ({ ...c, foreman: fm[c.id] || null, open_work_orders: wo[c.id] || 0, people: people.filter((p) => p.crew_id === c.id) })), free });
}));

r.get('/payouts', ah(async (req, res) => {
  if (!staffSees(req)) throw forbidden();
  const binds = {};
  let where = 'WHERE 1=1';
  if (req.query.status) { where += ' AND x.status = :st'; binds.st = String(req.query.status); }
  if (req.query.crew_id) { where += ' AND x.crew_id = :c'; binds.c = String(req.query.crew_id); }
  if (req.user.ownOnly) { where += ` AND c.project_id IN ${myProjects()}`; binds.me = req.user.employeeId || '-'; }
  const rows = await query(`SELECT ${PAYOUT_COLS} ${PAYOUT_FROM} ${where} ORDER BY x.created_at DESC FETCH FIRST 200 ROWS ONLY`, binds);
  res.json({ rows });
}));

r.get('/payouts/:pid', ah(async (req, res) => {
  const x = await one(`SELECT ${PAYOUT_COLS} ${PAYOUT_FROM} WHERE x.id = :id`, { id: req.params.pid });
  if (!x) throw notFound('Payout not found');
  const crew = await loadCrew(null, x.crew_id);
  await canSee(req, crew);
  const items = await payoutLines(x.id);
  // Whoever may hand the money out gets a Bakong KHQR for each person not paid yet (the Bakong ID itself is not sent).
  let mayPay = false;
  try { await canRun(req, crew); mayPay = x.status === 'APPROVED'; } catch { /* view only */ }
  const khqrOn = await feature('crew_khqr_payouts');
  if (mayPay && khqrOn) {
    const ids = await query(`SELECT l.employee_id, e.bakong_id FROM crew_payout_lines l JOIN employees e ON e.id = l.employee_id WHERE l.payout_id = :p AND l.handed_at IS NULL`, { p: x.id });
    const byEmp = Object.fromEntries(ids.map((r) => [r.employee_id, r.bakong_id]));
    for (const l of items) {
      if (l.handed_at) continue;
      const bid = byEmp[l.employee_id];
      if (!bid) { l.khqr_error = 'NO_ID'; continue; }
      try { l.khqr = buildKhqr({ bakongId: bid, name: l.name_en, amount: Number(l.amount), currency: x.currency, bill: `${x.pay_no}-${l.emp_code}`.slice(0, 25), purpose: `Crew pay ${x.pay_no}` }); }
      catch { l.khqr_error = 'BAD_ID'; }
    }
  }
  res.json({ ...x, items, can_pay: mayPay, khqr_on: khqrOn });
}));

r.get('/:id', ah(async (req, res) => {
  const crew = await loadCrew(null, req.params.id);
  await canSee(req, crew);
  const today = todayKH();
  const full = await one(`${CREW_LIST} WHERE c.id = :id`, { id: crew.id, today });
  const history = await query(`SELECT e.emp_code, e.name_en, e.name_km, TO_CHAR(m.joined_on,'YYYY-MM-DD') AS joined_on, TO_CHAR(m.left_on,'YYYY-MM-DD') AS left_on
                                 FROM crew_members m JOIN employees e ON e.id = m.employee_id WHERE m.crew_id = :c AND m.left_on IS NOT NULL ORDER BY m.left_on DESC`, { c: crew.id });
  const payouts = await query(`SELECT ${PAYOUT_COLS} ${PAYOUT_FROM} WHERE x.crew_id = :c ORDER BY x.created_at DESC FETCH FIRST 50 ROWS ONLY`, { c: crew.id });
  res.json({ crew: full, members: await members(crew.id, today), history, payouts, today, now: timeKH(), times: await dayTimes(crew.project_id, today),
    work_orders: await crewWorkOrders(crew.id), diary_today: await one(`SELECT ${DIARY_COLS} FROM crew_diaries d WHERE d.crew_id = :c AND d.work_date = TO_DATE(:d,'YYYY-MM-DD')`, { c: crew.id, d: today }) });
}));

const crewSchema = z.object({
  name: text(120).min(2),
  project_id: optId,
  foreman_id: id,
  notes: optText(500),
  member_ids: z.array(id).max(200).optional(),
});

async function assertForemanFree(db, foremanId, crewId) {
  const f = await db.one(`SELECT e.status FROM employees e WHERE e.id = :e`, { e: foremanId });
  if (!f) throw bad('Foreman not found');
  if (f.status !== 'ACTIVE') throw bad('The foreman must be an active employee');
  const leads = await db.one(`SELECT code FROM crews WHERE foreman_id = :e AND status = 'ACTIVE' AND id <> :c`, { e: foremanId, c: crewId || '-' });
  if (leads) throw conflict(`This person already leads crew ${leads.code} — one crew per foreman`);
  const inCrew = await db.one(`SELECT c.code FROM crew_members m JOIN crews c ON c.id = m.crew_id WHERE m.employee_id = :e AND m.left_on IS NULL AND m.crew_id <> :c`, { e: foremanId, c: crewId || '-' });
  if (inCrew) throw conflict(`This person is a member of crew ${inCrew.code} — remove them there first`);
}
async function addMember(db, req, crew, employeeId) {
  if (employeeId === crew.foreman_id) throw bad('The foreman leads the crew and is not listed as a member');
  const e = await db.one(`SELECT status, emp_code FROM employees WHERE id = :e`, { e: employeeId });
  if (!e) throw bad('Employee not found');
  if (!['ACTIVE', 'ON_LEAVE'].includes(e.status)) throw bad(`${e.emp_code} is not an active employee`);
  const leads = await db.one(`SELECT code FROM crews WHERE foreman_id = :e AND status = 'ACTIVE'`, { e: employeeId });
  if (leads) throw conflict(`${e.emp_code} is the foreman of crew ${leads.code}`);
  const cur = await db.one(`SELECT c.id, c.code FROM crew_members m JOIN crews c ON c.id = m.crew_id WHERE m.employee_id = :e AND m.left_on IS NULL`, { e: employeeId });
  if (cur?.id === crew.id) return false;
  if (cur) throw conflict(`${e.emp_code} is already in crew ${cur.code} — remove them there first`);
  await db.exec(`INSERT INTO crew_members (crew_id, employee_id, joined_on, added_by) VALUES (:c, :e, TO_DATE(:d,'YYYY-MM-DD'), :u)`,
    { c: crew.id, e: employeeId, d: todayKH(), u: req.user.id });
  return true;
}

r.post('/', ah(async (req, res) => {
  if (!can(req.user.role, 'crews', 'edit')) throw forbidden();
  const d = parse(crewSchema, req.body);
  if (d.project_id && req.user.ownOnly) await assertScope(req, { project_id: d.project_id });
  const crew = await tx(async (db) => {
    await assertForemanFree(db, d.foreman_id, null);
    const n = (await db.one('SELECT seq_crew_code.NEXTVAL n FROM dual')).n;
    const code = `CRW-${String(n).padStart(3, '0')}`;
    try {
      await db.exec(`INSERT INTO crews (code, name, project_id, foreman_id, notes, created_by) VALUES (:code, :n, :p, :f, :notes, :u)`,
        { code, n: d.name, p: d.project_id, f: d.foreman_id, notes: d.notes, u: req.user.id });
    } catch (e) { if (e.errorNum === 1) throw conflict('This person already leads a crew'); throw e; }
    const c = await db.one(`SELECT * FROM crews WHERE code = :code`, { code });
    for (const m of new Set(d.member_ids || [])) await addMember(db, req, c, m);
    await audit(req, 'CREW_CREATE', 'crews', c.id, null, { ...d, code }, db);
    return c;
  });
  res.status(201).json(crew);
}));

r.put('/:id', ah(async (req, res) => {
  if (!can(req.user.role, 'crews', 'edit')) throw forbidden();
  const d = parse(crewSchema.omit({ member_ids: true }).extend({ status: z.enum(['ACTIVE', 'ARCHIVED']).optional() }), req.body);
  const crew = await loadCrew(null, req.params.id);
  await assertScope(req, crew);
  await tx(async (db) => {
    const status = d.status || crew.status;
    if (status === 'ACTIVE') await assertForemanFree(db, d.foreman_id, crew.id);
    if (status === 'ACTIVE' && d.foreman_id !== crew.foreman_id) {
      // The new foreman may have been a member of this crew: they now lead it instead.
      await db.exec(`UPDATE crew_members SET left_on = TO_DATE(:d,'YYYY-MM-DD'), removed_by = :u WHERE crew_id = :c AND employee_id = :e AND left_on IS NULL`,
        { d: todayKH(), u: req.user.id, c: crew.id, e: d.foreman_id });
    }
    if (status === 'ARCHIVED') {
      const open = await db.one(`SELECT COUNT(*) n FROM crew_payouts WHERE crew_id = :c AND status IN ('SUBMITTED','APPROVED')`, { c: crew.id });
      if (Number(open.n) > 0) throw conflict('Finish or cancel this crew\'s open payouts before archiving it');
      await db.exec(`UPDATE crew_members SET left_on = TO_DATE(:d,'YYYY-MM-DD'), removed_by = :u WHERE crew_id = :c AND left_on IS NULL`, { d: todayKH(), u: req.user.id, c: crew.id });
      // Its machines are free for another crew.
      await db.exec(`UPDATE vehicles SET crew_id = NULL WHERE crew_id = :c`, { c: crew.id });
    }
    try {
      await db.exec(`UPDATE crews SET name = :n, project_id = :p, foreman_id = :f, notes = :notes, status = :s, updated_at = SYSTIMESTAMP WHERE id = :id`,
        { n: d.name, p: d.project_id, f: d.foreman_id, notes: d.notes, s: status, id: crew.id });
    } catch (e) { if (e.errorNum === 1) throw conflict('This person already leads a crew'); throw e; }
    await audit(req, d.foreman_id !== crew.foreman_id ? 'CREW_FOREMAN_CHANGE' : status !== crew.status ? `CREW_${status}` : 'CREW_UPDATE', 'crews', crew.id,
      { name: crew.name, project_id: crew.project_id, foreman_id: crew.foreman_id, status: crew.status }, d, db);
  });
  res.json({ ok: true });
}));

r.post('/:id/members', ah(async (req, res) => {
  if (!can(req.user.role, 'crews', 'edit')) throw forbidden();
  const { employee_ids } = parse(z.object({ employee_ids: z.array(id).min(1).max(200) }), req.body);
  const crew = await loadCrew(null, req.params.id);
  await assertScope(req, crew);
  if (crew.status !== 'ACTIVE') throw bad('This crew is archived');
  const added = await tx(async (db) => {
    let n = 0;
    for (const e of new Set(employee_ids)) if (await addMember(db, req, crew, e)) n += 1;
    await audit(req, 'CREW_MEMBER_ADD', 'crews', crew.id, null, { employee_ids }, db);
    return n;
  });
  res.json({ added });
}));

// Removing keeps the membership row with left_on (history), it is never deleted.
r.delete('/:id/members/:employeeId', ah(async (req, res) => {
  if (!can(req.user.role, 'crews', 'edit')) throw forbidden();
  const crew = await loadCrew(null, req.params.id);
  await assertScope(req, crew);
  await tx(async (db) => {
    const open = await db.one(`SELECT COUNT(*) n FROM crew_payout_lines l JOIN crew_payouts x ON x.id = l.payout_id
                                WHERE x.crew_id = :c AND l.employee_id = :e AND (x.status = 'SUBMITTED' OR (x.status = 'APPROVED' AND l.handed_at IS NULL))`,
    { c: crew.id, e: req.params.employeeId });
    if (Number(open.n) > 0) throw conflict('This member still has money waiting in an open payout — hand it out or cancel the payout first');
    const r2 = await db.exec(`UPDATE crew_members SET left_on = TO_DATE(:d,'YYYY-MM-DD'), removed_by = :u WHERE crew_id = :c AND employee_id = :e AND left_on IS NULL`,
      { d: todayKH(), u: req.user.id, c: crew.id, e: req.params.employeeId });
    if (!r2.rowsAffected) throw notFound('Not a member of this crew');
    await audit(req, 'CREW_MEMBER_REMOVE', 'crews', crew.id, { employee_id: req.params.employeeId }, null, db);
  });
  res.json({ ok: true });
}));

// ---------- attendance taken by the foreman ----------
/** Today's two-half times for the crew's project: the site's open session, otherwise company settings. */
async function dayTimes(projectId, day) {
  const sess = projectId ? await one(`SELECT am_start, am_end, pm_start, pm_end, grace_minutes FROM attendance_sessions WHERE project_id = :p AND work_date = TO_DATE(:d,'YYYY-MM-DD')`, { p: projectId, d: day }) : null;
  if (sess) return { ...sess, grace_minutes: Number(sess.grace_minutes), source: 'site' };
  const s = await getSettings();
  return { am_start: s.work_start || '07:00', am_end: '12:00', pm_start: '13:00', pm_end: s.work_end || '17:00', grace_minutes: Number(s.late_grace_minutes ?? 10), source: 'settings' };
}

/** Find a crew member from a scanned card (or an id) — only members of this crew are accepted. */
async function memberFrom(db, crew, { payload, employee_id }) {
  let empId = employee_id;
  if (payload) {
    const tok = cardToken(payload);
    if (!tok) throw bad('This is not an RCCMS employee card');
    const e = await db.one(`SELECT id FROM employees WHERE qr_token = :t`, { t: tok });
    if (!e) throw bad('Unknown employee card');
    empId = e.id;
  }
  if (!empId) throw bad('Scan a card or choose a member');
  const m = await db.one(`SELECT e.id, e.emp_code, e.name_en, e.name_km, e.photo_url, e.status FROM crew_members m JOIN employees e ON e.id = m.employee_id
                           WHERE m.crew_id = :c AND m.employee_id = :e AND m.left_on IS NULL`, { c: crew.id, e: empId });
  if (!m) {
    const who = await db.one(`SELECT emp_code, name_en, name_km FROM employees WHERE id = :e`, { e: empId });
    throw forbidden(who ? `${who.emp_code} ${who.name_en} is not in your crew` : 'Not a member of this crew');
  }
  return m;
}

r.post('/:id/attendance', ah(async (req, res) => {
  const body = parse(z.object({ payload: z.string().max(400).optional(), employee_id: optId }), req.body);
  const crew = await loadCrew(null, req.params.id);
  await canRun(req, crew, 'attendance', 'edit');
  if (crew.status !== 'ACTIVE') throw bad('This crew is archived');
  const day = todayKH();
  const now = timeKH();
  const times = await dayTimes(crew.project_id, day);
  const h = halfFor(now, times);
  if (h.error === 'EARLY') throw bad('Too early to record attendance');
  if (h.error === 'CLOSED') throw bad(`Attendance closed at ${times.pm_end} today`);
  const method = body.payload ? 'SCAN' : 'TAP';
  const result = await tx(async (db) => {
    const closed = await db.one('SELECT closed_at FROM attendance_periods WHERE period_month = :m', { m: day.slice(0, 7) });
    if (closed) throw forbidden(`Attendance for ${day.slice(0, 7)} is closed`);
    const m = await memberFrom(db, crew, body);
    if (m.status !== 'ACTIVE') throw bad(`${m.emp_code} is not active (${m.status})`);
    const att = await db.one(`SELECT id, status, am_in, pm_in, am_late, pm_late FROM attendance WHERE employee_id = :e AND work_date = TO_DATE(:d,'YYYY-MM-DD') FOR UPDATE`, { e: m.id, d: day });
    if (att && att.status !== 'PRESENT' && att.status !== 'ABSENT') throw conflict(`${m.emp_code} is marked ${att.status} today`);
    if (h.half === 'AM' && att?.am_in) throw conflict(`${m.name_en} is already recorded this morning`);
    if (h.half === 'PM' && att?.pm_in) throw conflict(`${m.name_en} is already recorded this afternoon`);
    const am = h.half === 'AM' || !!att?.am_in;
    const pm = h.half === 'PM' || !!att?.pm_in;
    const amLate = h.half === 'AM' ? h.late : att?.am_late === 'Y';
    const pmLate = h.half === 'PM' ? h.late : att?.pm_late === 'Y';
    const col = h.half === 'AM' ? 'am_in' : 'pm_in';
    const b = { p: crew.project_id, hrs: sessionHours(times, am, pm), l: amLate || pmLate ? 'Y' : 'N', al: am ? (amLate ? 'Y' : 'N') : null, pl: pm ? (pmLate ? 'Y' : 'N') : null,
      n: `Crew ${crew.code} (${method === 'SCAN' ? 'card scan' : 'tap'})` };
    if (att) {
      await db.exec(`UPDATE attendance SET status = 'PRESENT', ${col} = SYSTIMESTAMP, check_in = NVL(check_in, SYSTIMESTAMP), project_id = NVL(:p, project_id), work_hours = :hrs,
                            is_late = :l, am_late = :al, pm_late = :pl, method = 'CREW', notes = :n, recorded_by = :u, updated_at = SYSTIMESTAMP WHERE id = :id`, { ...b, u: req.user.id, id: att.id });
    } else {
      await db.exec(`INSERT INTO attendance (employee_id, work_date, project_id, status, check_in, ${col}, work_hours, is_late, am_late, pm_late, method, notes, recorded_by)
                     VALUES (:e, TO_DATE(:d,'YYYY-MM-DD'), :p, 'PRESENT', SYSTIMESTAMP, SYSTIMESTAMP, :hrs, :l, :al, :pl, 'CREW', :n, :u)`, { ...b, e: m.id, d: day, u: req.user.id });
    }
    await audit(req, `CREW_ATT_${h.half}`, 'attendance', `${m.id}:${day}`, att, { crew: crew.code, method, half: h.half, late: h.late }, db);
    return { employee: m, half: h.half, late: h.late, time: now, method };
  });
  res.json(result);
}));

// ---------- payouts ----------
// Suggest a split of a total over the current members: equally, or by days present in a period.
r.post('/:id/payouts/split', ah(async (req, res) => {
  const d = parse(z.object({ total: z.union([z.string(), z.number()]), currency, mode: z.enum(['EQUAL', 'DAYS']), period_from: optDate, period_to: optDate,
    employee_ids: z.array(id).max(200).optional() }), req.body);
  const crew = await loadCrew(null, req.params.id);
  await canRun(req, crew);
  checkAmount(d.total, d.currency);
  if (d.mode === 'DAYS' && (!d.period_from || !d.period_to)) throw bad('Choose the period to count days present');
  let rows = await query(`SELECT m.employee_id, e.emp_code, e.name_en, e.name_km, e.photo_url,
                                   (SELECT NVL(SUM(CASE WHEN (a.am_in IS NULL AND a.pm_in IS NOT NULL) OR (a.am_in IS NOT NULL AND a.pm_in IS NULL) THEN 0.5 ELSE 1 END), 0)
                                      FROM attendance a WHERE a.employee_id = m.employee_id AND a.status = 'PRESENT'
                                       AND a.work_date BETWEEN TO_DATE(:f,'YYYY-MM-DD') AND TO_DATE(:t,'YYYY-MM-DD')) AS days_present
                              FROM crew_members m JOIN employees e ON e.id = m.employee_id WHERE m.crew_id = :c AND m.left_on IS NULL ORDER BY e.emp_code`,
  { c: crew.id, f: d.period_from || todayKH(), t: d.period_to || todayKH() });
  // Paying only some members (e.g. one person): keep the chosen ones.
  if (d.employee_ids?.length) {
    const pick = new Set(d.employee_ids);
    rows = rows.filter((x) => pick.has(x.employee_id));
    if (rows.length !== pick.size) throw forbidden('Some of the chosen people are not in this crew');
  }
  if (!rows.length) throw bad('This crew has no members');
  const shares = splitAmount(String(d.total), rows.map((x) => (d.mode === 'EQUAL' ? 1 : String(x.days_present))), d.currency);
  res.json({ lines: rows.map((x, i) => ({ ...x, days_present: d.period_from ? Number(x.days_present) : null, amount: shares[i] })).filter((x) => D(x.amount).gt(0)) });
}));

const payoutSchema = z.object({
  purpose: text(300).min(2),
  period_from: optDate,
  period_to: optDate,
  currency,
  lines: z.array(z.object({ employee_id: id, amount: z.union([z.string(), z.number()]), days_present: z.coerce.number().min(0).max(366).nullable().optional() })).min(1).max(200),
});

r.post('/:id/payouts', ah(async (req, res) => {
  const d = parse(payoutSchema, req.body);
  const crew = await loadCrew(null, req.params.id);
  await canRun(req, crew);
  if (crew.status !== 'ACTIVE') throw bad('This crew is archived');
  if (d.period_from && d.period_to && d.period_to < d.period_from) throw bad('Period end is before its start');
  const seen = new Set();
  let total = D(0);
  for (const l of d.lines) {
    if (seen.has(l.employee_id)) throw bad('A member is listed twice');
    seen.add(l.employee_id);
    total = total.plus(checkAmount(l.amount, d.currency));
  }
  const out = await tx(async (db) => {
    for (const l of d.lines) await memberFrom(db, crew, { employee_id: l.employee_id });
    const n = (await db.one('SELECT seq_crew_pay.NEXTVAL n FROM dual')).n;
    const payNo = `CP-${todayKH().slice(0, 4)}-${String(n).padStart(4, '0')}`;
    await db.exec(`INSERT INTO crew_payouts (pay_no, crew_id, foreman_id, purpose, period_from, period_to, currency, total_amount, created_by)
                   VALUES (:no, :c, :f, :p, TO_DATE(:pf,'YYYY-MM-DD'), TO_DATE(:pt,'YYYY-MM-DD'), :cur, :tot, :u)`,
    { no: payNo, c: crew.id, f: crew.foreman_id, p: d.purpose, pf: d.period_from, pt: d.period_to, cur: d.currency, tot: n2(total), u: req.user.id });
    const x = await db.one(`SELECT id FROM crew_payouts WHERE pay_no = :no`, { no: payNo });
    for (const l of d.lines) {
      await db.exec(`INSERT INTO crew_payout_lines (payout_id, employee_id, days_present, amount) VALUES (:p, :e, :dp, :a)`,
        { p: x.id, e: l.employee_id, dp: l.days_present ?? null, a: n2(l.amount) });
    }
    await audit(req, 'CREW_PAYOUT_SUBMIT', 'crew_payouts', x.id, null, { pay_no: payNo, crew: crew.code, currency: d.currency, total: total.toFixed(SCALE[d.currency]), lines: d.lines.length }, db);
    await notify(db, { role: 'ACCOUNTANT', severity: 'WARN', link: '/crews', title: `Crew payout ${payNo} to approve`,
      message: `${crew.code} ${crew.name}: ${total.toFixed(SCALE[d.currency])} ${d.currency} — ${d.purpose}` });
    return { id: x.id, pay_no: payNo, total: total.toFixed(SCALE[d.currency]) };
  });
  res.status(201).json(out);
}));

async function loadPayout(db, pid) {
  const x = await db.one(`SELECT x.*, c.code AS crew_code, c.name AS crew_name, c.project_id, c.foreman_id AS crew_foreman_id FROM crew_payouts x JOIN crews c ON c.id = x.crew_id WHERE x.id = :id FOR UPDATE OF x.status`, { id: pid });
  if (!x) throw notFound('Payout not found');
  return x;
}

r.post('/payouts/:pid/:decision', ah(async (req, res, next) => {
  if (!['approve', 'reject'].includes(req.params.decision)) return next();
  if (!can(req.user.role, 'crews', 'approve')) throw forbidden();
  const { note, pay_date } = parse(z.object({ note: optText(300), pay_date: optDate }), req.body || {});
  const approve = req.params.decision === 'approve';
  if (!approve && !note) throw bad('Give a reason for rejecting');
  const s = await getSettings();
  await tx(async (db) => {
    const x = await loadPayout(db, req.params.pid);
    await assertScope(req, { project_id: x.project_id, foreman_id: x.crew_foreman_id });
    if (x.status !== 'SUBMITTED') throw conflict(`This payout is already ${x.status}`);
    if (x.created_by === req.user.id && s.allow_self_approval !== 'true') throw forbidden('You cannot approve or reject a payout you asked for yourself');
    if (req.user.employeeId && req.user.employeeId === x.foreman_id) throw forbidden('The crew foreman cannot approve their own crew\'s payout');
    const status = approve ? 'APPROVED' : 'REJECTED';
    await db.exec(`UPDATE crew_payouts SET status = :s, decided_by = :u, decided_at = SYSTIMESTAMP, decision_note = :n, pay_date = :pd WHERE id = :id`,
      { s: status, u: req.user.id, n: note, pd: approve ? (pay_date || null) : null, id: x.id });
    await audit(req, `CREW_PAYOUT_${status}`, 'crew_payouts', x.id, { status: x.status }, { status, note, pay_date: approve ? pay_date : null }, db);
    await notify(db, { userId: x.created_by, severity: approve ? 'INFO' : 'WARN', link: '/crew',
      title: `Crew payout ${x.pay_no} ${approve ? 'approved — hand out the cash' : 'rejected'}`, message: note || `${x.total_amount} ${x.currency}` });
    // On approval, tell the crew (everyone on the payout) and the foreman when they can come to collect.
    if (approve) {
      const when = pay_date ? ` on ${pay_date}` : ' soon';
      const whenKm = pay_date ? `នៅថ្ងៃ ${pay_date}` : 'ឆាប់ៗ';
      const people = await db.query(
        `SELECT DISTINCT u.id uid FROM crew_payout_lines l JOIN users u ON u.employee_id = l.employee_id WHERE l.payout_id = :p
         UNION SELECT u.id uid FROM users u WHERE u.employee_id = :f`, { p: x.id, f: x.foreman_id });
      for (const row of people) {
        if (!row.uid) continue;
        await notify(db, { userId: row.uid, severity: 'INFO', link: '/crew',
          title: `💵 Cash ready — come to collect${when}`,
          message: `${x.crew_name}: ${x.total_amount} ${x.currency}. សាច់ប្រាក់រួចរាល់ សូមមកទទួល ${whenKm}។` });
      }
    }
  });
  res.json({ ok: true });
}));

r.post('/payouts/:pid/cancel', ah(async (req, res) => {
  const { note } = parse(z.object({ note: optText(300) }), req.body || {});
  await tx(async (db) => {
    const x = await loadPayout(db, req.params.pid);
    const mine = x.created_by === req.user.id;
    if (!mine && !can(req.user.role, 'crews', 'edit')) throw forbidden();
    if (x.status !== 'SUBMITTED') throw conflict('Only a payout that is still waiting for approval can be cancelled');
    await db.exec(`UPDATE crew_payouts SET status = 'CANCELLED', decided_by = :u, decided_at = SYSTIMESTAMP, decision_note = :n WHERE id = :id`, { u: req.user.id, n: note, id: x.id });
    await audit(req, 'CREW_PAYOUT_CANCEL', 'crew_payouts', x.id, { status: x.status }, { status: 'CANCELLED', note }, db);
  });
  res.json({ ok: true });
}));

// The foreman hands the approved cash to one member: scan their card (or tap the name). When everyone has been paid the payout is PAID.
r.post('/payouts/:pid/hand', ah(async (req, res) => {
  // Cash: scan the card (SCAN) or tap the name (TAP). Bakong: the foreman paid the person's KHQR and confirms it (KHQR + bank ref).
  const body = parse(z.object({ payload: z.string().max(400).optional(), employee_id: optId, method: z.enum(['KHQR']).optional(),
    ref: z.string().trim().max(64).regex(/^[A-Za-z0-9 ._#:\/-]*$/, 'Letters and numbers only').optional() }), req.body);
  const out = await tx(async (db) => {
    const x = await loadPayout(db, req.params.pid);
    const crew = await loadCrew(db, x.crew_id);
    await canRun(req, crew);
    if (x.status !== 'APPROVED') throw conflict(x.status === 'SUBMITTED' ? 'This payout is not approved yet' : `This payout is ${x.status}`);
    let empId = body.employee_id;
    if (body.payload) {
      const tok = cardToken(body.payload);
      if (!tok) throw bad('This is not an RCCMS employee card');
      const e = await db.one(`SELECT id FROM employees WHERE qr_token = :t`, { t: tok });
      if (!e) throw bad('Unknown employee card');
      empId = e.id;
    }
    if (!empId) throw bad('Scan a card or choose a member');
    const line = await db.one(`SELECT l.id, l.amount, l.handed_at, e.emp_code, e.name_en, e.name_km FROM crew_payout_lines l JOIN employees e ON e.id = l.employee_id
                                WHERE l.payout_id = :p AND l.employee_id = :e FOR UPDATE OF l.handed_at`, { p: x.id, e: empId });
    if (!line) throw forbidden('This person is not in this payout');
    if (line.handed_at) throw conflict(`${line.name_en} has already received this payout`);
    const method = body.method === 'KHQR' ? 'KHQR' : body.payload ? 'SCAN' : 'TAP';
    if (method === 'KHQR' && !(await feature('crew_khqr_payouts'))) throw bad('KHQR payouts are switched off in Settings');
    if (method === 'KHQR' && !(await db.one('SELECT bakong_id FROM employees WHERE id = :e', { e: empId }))?.bakong_id) throw bad('This person has no Bakong ID — hand the cash instead');
    await db.exec(`UPDATE crew_payout_lines SET handed_at = SYSTIMESTAMP, handed_by = :u, hand_method = :m, pay_ref = :r WHERE id = :id`, { u: req.user.id, m: method, r: method === 'KHQR' ? body.ref || null : null, id: line.id });
    const left = Number((await db.one(`SELECT COUNT(*) n FROM crew_payout_lines WHERE payout_id = :p AND handed_at IS NULL`, { p: x.id })).n);
    if (!left) await db.exec(`UPDATE crew_payouts SET status = 'PAID', paid_at = SYSTIMESTAMP WHERE id = :id`, { id: x.id });
    await audit(req, 'CREW_PAYOUT_HAND', 'crew_payouts', x.id, null, { employee: line.emp_code, amount: line.amount, currency: x.currency, method, ref: body.ref || null }, db);
    return { employee: { emp_code: line.emp_code, name_en: line.name_en, name_km: line.name_km }, amount: line.amount, currency: x.currency, left, paid: !left };
  });
  res.json(out);
}));

// ---------- work orders of a crew (shared with routes/workorders.js) ----------
export const WO_COLS = `w.id, w.wo_no, w.crew_id, c.code AS crew_code, c.name AS crew_name, w.project_id, p.code AS project_code, p.name AS project_name,
  w.title, w.details, w.location, w.priority, TO_CHAR(w.start_date,'YYYY-MM-DD') AS start_date, TO_CHAR(w.due_date,'YYYY-MM-DD') AS due_date,
  w.status, w.progress, w.foreman_note, w.created_by, cu.full_name AS created_by_name, w.created_at, w.updated_at, w.done_at`;
export const WO_FROM = `FROM work_orders w JOIN crews c ON c.id = w.crew_id LEFT JOIN projects p ON p.id = w.project_id LEFT JOIN users cu ON cu.id = w.created_by`;
async function crewWorkOrders(crewId) {
  return query(`SELECT ${WO_COLS} ${WO_FROM} WHERE w.crew_id = :c AND (w.status IN ('OPEN','IN_PROGRESS') OR w.updated_at > SYSTIMESTAMP - INTERVAL '14' DAY)
                 ORDER BY CASE w.status WHEN 'IN_PROGRESS' THEN 0 WHEN 'OPEN' THEN 1 ELSE 2 END,
                          CASE w.priority WHEN 'URGENT' THEN 0 WHEN 'HIGH' THEN 1 WHEN 'NORMAL' THEN 2 ELSE 3 END, w.due_date NULLS LAST`, { c: crewId });
}

// ---------- monthly attendance sheet (printable) ----------
const monthDays = (mo) => {
  const [y, m] = mo.split('-').map(Number);
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${mo}-${String(i + 1).padStart(2, '0')}`);
};
r.get('/:id/sheet', ah(async (req, res) => {
  const crew = await loadCrew(null, req.params.id);
  await canSee(req, crew);
  const mo = /^\d{4}-(0[1-9]|1[0-2])$/.test(String(req.query.month || '')) ? String(req.query.month) : todayKH().slice(0, 7);
  const days = monthDays(mo);
  const first = days[0];
  const last = days[days.length - 1];
  const people = await query(`SELECT e.id AS employee_id, e.emp_code, e.name_en, e.name_km, ps.name_en AS position_name, ps.name_km AS position_name_km,
                                     TO_CHAR(MIN(m.joined_on),'YYYY-MM-DD') AS joined_on, TO_CHAR(MAX(NVL(m.left_on, DATE '9999-12-31')),'YYYY-MM-DD') AS left_on
                                FROM crew_members m JOIN employees e ON e.id = m.employee_id LEFT JOIN positions ps ON ps.id = e.position_id
                               WHERE m.crew_id = :c AND m.joined_on <= TO_DATE(:l,'YYYY-MM-DD') AND (m.left_on IS NULL OR m.left_on >= TO_DATE(:f,'YYYY-MM-DD'))
                               GROUP BY e.id, e.emp_code, e.name_en, e.name_km, ps.name_en, ps.name_km ORDER BY e.emp_code`, { c: crew.id, f: first, l: last });
  const att = people.length ? await query(`SELECT a.employee_id, TO_CHAR(a.work_date,'YYYY-MM-DD') AS d, a.status, a.is_late,
                                          CASE WHEN a.am_in IS NOT NULL THEN 'Y' END AS am, CASE WHEN a.pm_in IS NOT NULL THEN 'Y' END AS pm
                                     FROM attendance a WHERE a.work_date BETWEEN TO_DATE(:f,'YYYY-MM-DD') AND TO_DATE(:l,'YYYY-MM-DD')
                                      AND a.employee_id IN (SELECT employee_id FROM crew_members WHERE crew_id = :c)`, { c: crew.id, f: first, l: last }) : [];
  const cells = {};
  for (const a of att) (cells[a.employee_id] ||= {})[a.d] = { s: a.status, late: a.is_late === 'Y', half: a.status === 'PRESENT' && (a.am === 'Y') !== (a.pm === 'Y') };
  const rows = people.map((p) => {
    // only days while the person was in this crew count towards the totals (matches the greyed-out cells)
    const c = Object.fromEntries(Object.entries(cells[p.employee_id] || {}).filter(([d]) => d >= p.joined_on && d <= p.left_on));
    let present = D(0); let late = 0; let leave = 0; let absent = 0;
    for (const v of Object.values(c)) {
      if (v.s === 'PRESENT') present = present.plus(v.half ? '0.5' : 1);
      if (v.late) late += 1;
      if (v.s === 'LEAVE') leave += 1;
      if (v.s === 'ABSENT') absent += 1;
    }
    return { ...p, cells: c, present: Number(present.toString()), late, leave, absent };
  });
  res.json({ crew: await one(`${CREW_LIST} WHERE c.id = :id`, { id: crew.id, today: todayKH() }), month: mo, days, today: todayKH(), rows });
}));

// ---------- daily site diary ----------
export const DIARY_COLS = `d.id, d.crew_id, TO_CHAR(d.work_date,'YYYY-MM-DD') AS work_date, d.weather, d.work_done, d.location, d.issues, d.headcount,
  d.created_at, d.updated_at, (SELECT full_name FROM users u WHERE u.id = NVL(d.updated_by, d.created_by)) AS written_by`;
r.get('/:id/diary', ah(async (req, res) => {
  const crew = await loadCrew(null, req.params.id);
  await canSee(req, crew);
  const mo = /^\d{4}-(0[1-9]|1[0-2])$/.test(String(req.query.month || '')) ? String(req.query.month) : todayKH().slice(0, 7);
  const rows = await query(`SELECT ${DIARY_COLS} FROM crew_diaries d WHERE d.crew_id = :c AND TO_CHAR(d.work_date,'YYYY-MM') = :m ORDER BY d.work_date DESC`, { c: crew.id, m: mo });
  res.json({ month: mo, rows });
}));

const diarySchema = z.object({
  weather: z.enum(['SUNNY', 'CLOUDY', 'RAIN', 'HEAVY_RAIN']),
  work_done: text(2000).min(3),
  location: optText(200),
  issues: optText(1000),
});
/** Write (or correct) the diary page of one day. The foreman may write today or yesterday; managers any past day. */
r.put('/:id/diary/:date', ah(async (req, res) => {
  const day = String(req.params.date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw bad('Use YYYY-MM-DD');
  const d = parse(diarySchema, req.body);
  const crew = await loadCrew(null, req.params.id);
  await canRun(req, crew);
  const today = todayKH();
  if (day > today) throw bad('Cannot write the diary for a future day');
  const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 864e5).toISOString().slice(0, 10);
  if (day < yesterday && !can(req.user.role, 'crews', 'edit')) throw forbidden('The foreman can write today\'s or yesterday\'s diary; ask a manager to correct older days');
  await tx(async (db) => {
    const head = await db.one(`SELECT COUNT(*) n FROM attendance a JOIN crew_members m ON m.employee_id = a.employee_id AND m.crew_id = :c
                                WHERE a.work_date = TO_DATE(:d,'YYYY-MM-DD') AND a.status = 'PRESENT'
                                  AND m.joined_on <= TO_DATE(:d,'YYYY-MM-DD') AND (m.left_on IS NULL OR m.left_on >= TO_DATE(:d,'YYYY-MM-DD'))`, { c: crew.id, d: day });
    const old = await db.one(`SELECT * FROM crew_diaries WHERE crew_id = :c AND work_date = TO_DATE(:d,'YYYY-MM-DD') FOR UPDATE`, { c: crew.id, d: day });
    const b = { c: crew.id, d: day, w: d.weather, wd: d.work_done, l: d.location, i: d.issues, h: Number(head.n), u: req.user.id };
    if (old) {
      await db.exec(`UPDATE crew_diaries SET weather = :w, work_done = :wd, location = :l, issues = :i, headcount = :h, updated_by = :u, updated_at = SYSTIMESTAMP
                     WHERE crew_id = :c AND work_date = TO_DATE(:d,'YYYY-MM-DD')`, b);
    } else {
      await db.exec(`INSERT INTO crew_diaries (crew_id, work_date, weather, work_done, location, issues, headcount, created_by) VALUES (:c, TO_DATE(:d,'YYYY-MM-DD'), :w, :wd, :l, :i, :h, :u)`, b);
    }
    await audit(req, old ? 'CREW_DIARY_UPDATE' : 'CREW_DIARY_WRITE', 'crew_diaries', `${crew.code}:${day}`, old, d, db);
  });
  res.json(await one(`SELECT ${DIARY_COLS} FROM crew_diaries d WHERE d.crew_id = :c AND d.work_date = TO_DATE(:d,'YYYY-MM-DD')`, { c: crew.id, d: day }));
}));

export default r;
