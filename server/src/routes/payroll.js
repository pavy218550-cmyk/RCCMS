import { Router } from 'express';
import { z } from 'zod';
import { query, one, tx, oracledb } from '../db.js';
import { allow } from '../auth.js';
import { can } from '../lib/permissions.js';
import { ah, parse, bad, forbidden, notFound, conflict, audit, randomToken, currentRate, getSettings, notify, nextNumber } from '../lib/util.js';
import { trash } from '../lib/trash.js';
import { month, money, date, optText, currency } from '../lib/schemas.js';
import { D, n2, r2, calcPayroll, planLoanDeductions, applyRepayment, toUSD } from '../lib/money.js';
import { createHash } from 'node:crypto';
import { buildKhqr } from '../../../shared/khqr.js';
import { features } from '../lib/features.js';

const r = Router();

const daysInMonth = (m) => { const [y, mo] = m.split('-').map(Number); return new Date(y, mo, 0).getDate(); };

/** Build all payroll rows for a period inside an open transaction. */
async function generateLines(db, period, req) {
  const m = period.period_month;
  const start = `${m}-01`;
  const end = `${m}-${String(daysInMonth(m)).padStart(2, '0')}`;
  const emps = await db.query(`
    SELECT e.id, e.emp_code, e.name_en, e.basic_salary, e.allowance, e.salary_currency, e.join_date, p.name_en AS position_name
      FROM employees e LEFT JOIN positions p ON p.id = e.position_id
     WHERE e.status IN ('ACTIVE','ON_LEAVE') AND e.join_date <= TO_DATE(:e,'YYYY-MM-DD') ORDER BY e.emp_code`, { e: end });
  let count = 0;
  for (const e of emps) {
    const flags = [];
    let basic = D(e.basic_salary);
    if (e.join_date > start) {
      const dim = daysInMonth(m);
      const worked = dim - Number(e.join_date.slice(8, 10)) + 1;
      basic = r2(basic.mul(worked).div(dim));
      flags.push(`Prorated ${worked}/${dim} days (joined ${e.join_date})`);
    }
    const ots = await db.query(`SELECT id, hours, amount, work_date FROM overtime_records
                                 WHERE employee_id = :id AND status = 'APPROVED' AND payroll_id IS NULL AND currency = :c
                                   AND work_date BETWEEN TO_DATE(:s,'YYYY-MM-DD') AND TO_DATE(:e,'YYYY-MM-DD')`,
    { id: e.id, c: e.salary_currency, s: start, e: end });
    const pendingOt = await db.one(`SELECT COUNT(*) n FROM overtime_records WHERE employee_id = :id AND status = 'PENDING'
                                      AND work_date BETWEEN TO_DATE(:s,'YYYY-MM-DD') AND TO_DATE(:e,'YYYY-MM-DD')`, { id: e.id, s: start, e: end });
    if (Number(pendingOt.n) > 0) flags.push(`${pendingOt.n} overtime record(s) still pending approval (excluded)`);
    const otHours = ots.reduce((s, o) => s.plus(o.hours), D(0));
    const otAmount = ots.reduce((s, o) => s.plus(o.amount), D(0));
    const allowance = D(e.allowance);
    const att = await db.one(`SELECT COUNT(CASE WHEN status='PRESENT' THEN 1 END) p, COUNT(CASE WHEN status='ABSENT' THEN 1 END) a
                                FROM attendance WHERE employee_id = :id AND work_date BETWEEN TO_DATE(:s,'YYYY-MM-DD') AND TO_DATE(:e,'YYYY-MM-DD')`,
    { id: e.id, s: start, e: end });

    const unpaid = await db.one(`SELECT COUNT(*) n FROM attendance a JOIN leave_requests l ON l.id = a.leave_id JOIN leave_types t ON t.code = l.leave_type
                                   WHERE a.employee_id = :id AND t.paid = 'N' AND a.work_date BETWEEN TO_DATE(:s,'YYYY-MM-DD') AND TO_DATE(:e,'YYYY-MM-DD')`,
    { id: e.id, s: start, e: end });
    if (Number(unpaid.n) > 0) flags.push(`${unpaid.n} day(s) of unpaid leave — deduct manually if company policy requires`);

    const loans = await db.query(`SELECT id, loan_no, principal, repaid_amount AS repaid, monthly_deduction AS monthly, currency
                                    FROM employee_loans WHERE employee_id = :id AND status = 'ACTIVE' ORDER BY loan_date`, { id: e.id });
    const sameCur = loans.filter((l) => l.currency === e.salary_currency);
    if (sameCur.length < loans.length) flags.push('Loan in another currency — deduct manually');
    const pre = calcPayroll({ basic, overtime: otAmount, allowances: allowance });
    const plan = planLoanDeductions(sameCur, pre.gross);
    if (plan.shortfall.gt(0)) flags.push(`Insufficient net salary: loan deduction short by ${plan.shortfall.toFixed(2)}`);
    const calc = calcPayroll({ basic, overtime: otAmount, allowances: allowance, loanDeduction: plan.total });

    const ins = await db.exec(`
      INSERT INTO payrolls (period_id, employee_id, position_name, currency, days_present, days_absent, basic_salary, overtime_hours,
                            overtime_amount, allowances, bonuses, other_income, loan_deduction, other_deductions, gross_salary, net_salary, flagged, flag_reason)
      VALUES (:pid, :eid, :pos, :cur, :dp, :da, :b, :oth, :ota, :al, 0, 0, :ld, 0, :g, :n, :f, :fr) RETURNING id INTO :id`,
    { pid: period.id, eid: e.id, pos: e.position_name, cur: e.salary_currency, dp: Number(att.p), da: Number(att.a),
      b: n2(basic), oth: n2(otHours), ota: n2(otAmount), al: n2(allowance), ld: n2(plan.total), g: n2(calc.gross), n: n2(calc.net),
      f: flags.length ? 'Y' : 'N', fr: flags.join('; ').slice(0, 300) || null,
      id: { dir: oracledb.BIND_OUT, type: oracledb.STRING, maxSize: 32 } });
    const pid = ins.outBinds.id[0];
    const item = (type, code, desc, amount, refTable = null, refId = null) => db.exec(
      `INSERT INTO payroll_items (payroll_id, item_type, item_code, description, amount, ref_table, ref_id) VALUES (:p,:t,:c,:d,:a,:rt,:ri)`,
      { p: pid, t: type, c: code, d: desc, a: n2(amount), rt: refTable, ri: refId });
    await item('INCOME', 'BASIC', 'Basic salary', basic);
    for (const o of ots) await item('INCOME', 'OVERTIME', `Overtime ${o.work_date} (${o.hours}h)`, o.amount, 'overtime_records', o.id);
    if (allowance.gt(0)) await item('INCOME', 'ALLOWANCE', 'Monthly allowance', allowance);
    for (const p of plan.plan) {
      const l = sameCur.find((x) => x.id === p.loanId);
      await item('DEDUCTION', 'LOAN', `Loan ${l.loan_no} repayment (balance after: ${p.remainingAfter.toFixed(2)})`, p.amount, 'employee_loans', p.loanId);
    }
    count += 1;
  }
  return count;
}

const PERIOD_SELECT = `
  SELECT pp.*, c.full_name AS created_by_name, h.full_name AS hr_reviewed_by_name, a.full_name AS acct_reviewed_by_name,
         ap.full_name AS approved_by_name, lk.full_name AS locked_by_name,
         (SELECT COUNT(*) FROM payrolls x WHERE x.period_id = pp.id) AS employees,
         (SELECT NVL(SUM(CASE WHEN x.currency='KHR' THEN ROUND(x.gross_salary/pp.exchange_rate,2) ELSE x.gross_salary END),0) FROM payrolls x WHERE x.period_id = pp.id) AS gross_usd,
         (SELECT NVL(SUM(CASE WHEN x.currency='KHR' THEN ROUND(x.net_salary/pp.exchange_rate,2) ELSE x.net_salary END),0) FROM payrolls x WHERE x.period_id = pp.id) AS net_usd,
         (SELECT NVL(SUM(CASE WHEN x.currency='KHR' THEN ROUND(x.loan_deduction/pp.exchange_rate,2) ELSE x.loan_deduction END),0) FROM payrolls x WHERE x.period_id = pp.id) AS loan_usd,
         (SELECT COUNT(*) FROM payrolls x WHERE x.period_id = pp.id AND x.flagged = 'Y') AS flagged_count
    FROM payroll_periods pp
    LEFT JOIN users c ON c.id = pp.created_by LEFT JOIN users h ON h.id = pp.hr_reviewed_by
    LEFT JOIN users a ON a.id = pp.acct_reviewed_by LEFT JOIN users ap ON ap.id = pp.approved_by LEFT JOIN users lk ON lk.id = pp.locked_by`;

// ---------- Employee self-service (before role guard) ----------
r.get('/my', ah(async (req, res) => {
  if (!req.user.employeeId) return res.json({ rows: [] });
  const rows = await query(`
    SELECT py.id, pp.period_month, pp.status AS period_status, py.basic_salary, py.overtime_amount, py.allowances, py.bonuses,
           py.loan_deduction, py.other_deductions, py.gross_salary, py.net_salary, py.currency, py.payment_status, py.payment_date, py.payment_method, py.payment_ref, py.paid_at, ps.payslip_no
      FROM payrolls py JOIN payroll_periods pp ON pp.id = py.period_id LEFT JOIN payslips ps ON ps.payroll_id = py.id
     WHERE py.employee_id = :me AND pp.status IN ('LOCKED','PAID') ORDER BY pp.period_month DESC`, { me: req.user.employeeId });
  res.json({ rows });
}));

// Payslip: payroll staff, or the employee themself once the payroll is locked.
r.get('/payslips/:payrollId', ah(async (req, res) => {
  const p = await one(`
    SELECT py.*, pp.period_month, pp.status AS period_status, pp.exchange_rate, e.emp_code, e.name_en, e.name_km, e.bank_account,
           NVL(e.department, pos.department) AS department, ps.payslip_no, ps.verify_token, ps.issued_at, ap.full_name AS approved_by_name
      FROM payrolls py JOIN payroll_periods pp ON pp.id = py.period_id JOIN employees e ON e.id = py.employee_id
      LEFT JOIN positions pos ON pos.id = e.position_id LEFT JOIN payslips ps ON ps.payroll_id = py.id
      LEFT JOIN users ap ON ap.id = pp.approved_by WHERE py.id = :id`, { id: req.params.payrollId });
  if (!p) throw notFound();
  const staff = can(req.user.role, 'payroll', 'view');
  const own = p.employee_id === req.user.employeeId && ['LOCKED', 'PAID'].includes(p.period_status);
  if (!staff && !own) throw forbidden();
  const items = await query('SELECT item_type, item_code, description, amount FROM payroll_items WHERE payroll_id = :id ORDER BY item_type DESC, item_code', { id: p.id });
  const ff = await features();
  // "How much do I still owe?" — every unfinished loan, plus any loan repaid on this payslip.
  const loans = ff.payslip_show_loans ? await query(`
    SELECT l.loan_no, l.loan_date, l.principal, l.repaid_amount, l.principal - l.repaid_amount AS balance, l.monthly_deduction, l.currency, l.status,
           (SELECT NVL(SUM(r.amount),0) FROM loan_repayments r WHERE r.loan_id = l.id AND r.payroll_id = :p) AS this_month
      FROM employee_loans l WHERE l.employee_id = :e AND (l.status = 'ACTIVE' OR EXISTS (SELECT 1 FROM loan_repayments r WHERE r.loan_id = l.id AND r.payroll_id = :p))
     ORDER BY l.loan_date`, { e: p.employee_id, p: p.id }) : null;
  const payer = p.paid_by ? await one('SELECT full_name FROM users WHERE id = :id', { id: p.paid_by }) : null;
  delete p.khqr_md5;
  await audit(req, 'VIEW_PAYSLIP', 'payrolls', p.id);
  res.json({ ...p, items, loans, paid_by_name: payer?.full_name || null });
}));

r.use(allow('payroll', 'view'));

r.get('/periods', ah(async (req, res) => {
  res.json({ rows: await query(`${PERIOD_SELECT} ORDER BY pp.period_month DESC, pp.created_at DESC`) });
}));

r.get('/periods/:id', ah(async (req, res) => {
  const period = await one(`${PERIOD_SELECT} WHERE pp.id = :id`, { id: req.params.id });
  if (!period) throw notFound();
  const lines = await query(`
    SELECT py.*, e.emp_code, e.name_en, e.name_km, e.photo_url, e.bakong_id, ps.payslip_no
      FROM payrolls py JOIN employees e ON e.id = py.employee_id LEFT JOIN payslips ps ON ps.payroll_id = py.id
     WHERE py.period_id = :id ORDER BY e.emp_code`, { id: req.params.id });
  res.json({ period, lines });
}));

r.post('/periods', allow('payroll', 'edit'), ah(async (req, res) => {
  const { period_month } = parse(z.object({ period_month: month }), req.body);
  const rate = await currentRate();
  const id = await tx(async (db) => {
    const exists = await db.one(`SELECT id FROM payroll_periods WHERE period_month = :m AND status <> 'CANCELLED'`, { m: period_month });
    if (exists) throw conflict(`Payroll for ${period_month} already exists`);
    const ins = await db.exec(`INSERT INTO payroll_periods (period_month, exchange_rate, created_by) VALUES (:m, :r, :u) RETURNING id INTO :id`,
      { m: period_month, r: rate, u: req.user.id, id: { dir: oracledb.BIND_OUT, type: oracledb.STRING, maxSize: 32 } });
    const pid = ins.outBinds.id[0];
    const n = await generateLines(db, { id: pid, period_month }, req);
    if (!n) throw bad('No active employees for this month');
    await audit(req, 'PAYROLL_GENERATE', 'payroll_periods', pid, null, { period_month, employees: n, rate }, db);
    return pid;
  });
  res.status(201).json({ id });
}));

async function lockPeriod(db, id) {
  const p = await db.one('SELECT * FROM payroll_periods WHERE id = :id FOR UPDATE', { id });
  if (!p) throw notFound();
  return p;
}

r.post('/periods/:id/regenerate', allow('payroll', 'edit'), ah(async (req, res) => {
  await tx(async (db) => {
    const p = await lockPeriod(db, req.params.id);
    if (p.status !== 'DRAFT') throw bad('Only DRAFT payroll can be recalculated');
    // The old lines go to the recycle bin (nothing deleted is ever lost).
    await trash(db, req, { table: 'payrolls', where: 'period_id = :id', binds: { id: p.id } }, {
      children: [{ table: 'payroll_items', where: 'payroll_id IN (SELECT id FROM payrolls WHERE period_id = :id)', binds: { id: p.id } }],
      label: `Payroll ${p.period_month}: lines before recalculation`, recordId: p.id, reason: 'Recalculated' });
    await db.exec('UPDATE payroll_periods SET exchange_rate = :r WHERE id = :id', { r: await currentRate(), id: p.id });
    const n = await generateLines(db, p, req);
    await audit(req, 'PAYROLL_REGENERATE', 'payroll_periods', p.id, null, { employees: n }, db);
  });
  res.json({ ok: true });
}));

// Edit bonus / other income / other deductions on a line (DRAFT or REVIEW only).
r.put('/lines/:id', allow('payroll', 'edit'), ah(async (req, res) => {
  const d = parse(z.object({ bonuses: money.optional(), other_income: money.optional(), other_deductions: money.optional(), note: optText(200) }), req.body);
  const out = await tx(async (db) => {
    const line = await db.one(`SELECT py.*, pp.status AS period_status FROM payrolls py JOIN payroll_periods pp ON pp.id = py.period_id
                                WHERE py.id = :id FOR UPDATE OF py.bonuses`, { id: req.params.id });
    if (!line) throw notFound();
    if (!['DRAFT', 'REVIEW'].includes(line.period_status)) throw bad('Payroll is no longer editable');
    const next = { bonuses: d.bonuses ?? line.bonuses, other_income: d.other_income ?? line.other_income, other_deductions: d.other_deductions ?? line.other_deductions };
    const calc = calcPayroll({ basic: line.basic_salary, overtime: line.overtime_amount, allowances: line.allowances, bonuses: next.bonuses,
      otherIncome: next.other_income, loanDeduction: line.loan_deduction, otherDeductions: next.other_deductions });
    if (calc.insufficient) throw bad(`Net salary would be negative (${calc.net.toFixed(2)}). Reduce deductions.`);
    await db.exec(`UPDATE payrolls SET bonuses = :b, other_income = :oi, other_deductions = :od, gross_salary = :g, net_salary = :n WHERE id = :id`,
      { b: n2(next.bonuses), oi: n2(next.other_income), od: n2(next.other_deductions), g: n2(calc.gross), n: n2(calc.net), id: line.id });
    await trash(db, req, { table: 'payroll_items', where: `payroll_id = :id AND item_code IN ('BONUS','OTHER_INCOME','OTHER_DEDUCTION')`, binds: { id: line.id } },
      { label: 'Payroll line: bonus / other items before edit', recordId: line.id, reason: 'Edited' });
    const add = (t, c, desc, a) => (D(a).gt(0) ? db.exec(`INSERT INTO payroll_items (payroll_id, item_type, item_code, description, amount) VALUES (:p,:t,:c,:d,:a)`,
      { p: line.id, t, c, d: desc, a: n2(a) }) : null);
    await add('INCOME', 'BONUS', d.note ? `Bonus – ${d.note}` : 'Bonus', next.bonuses);
    await add('INCOME', 'OTHER_INCOME', 'Other approved income', next.other_income);
    await add('DEDUCTION', 'OTHER_DEDUCTION', 'Other authorized deduction', next.other_deductions);
    await audit(req, 'PAYROLL_LINE_EDIT', 'payrolls', line.id,
      { bonuses: line.bonuses, other_income: line.other_income, other_deductions: line.other_deductions }, next, db);
    return calc;
  });
  res.json({ gross: n2(out.gross), net: n2(out.net) });
}));

const transition = (name, perms, fn) => r.post(`/periods/:id/${name}`, (req, res, next) => (perms.some((a) => can(req.user.role, 'payroll', a)) ? next() : next(forbidden())), ah(async (req, res) => {
  const s = await getSettings();
  const result = await tx(async (db) => {
    const p = await lockPeriod(db, req.params.id);
    const out = await fn(db, p, req, s);
    await audit(req, `PAYROLL_${name.toUpperCase()}`, 'payroll_periods', p.id, { status: p.status }, out || {}, db);
    return out;
  });
  res.json({ ok: true, ...(result || {}) });
}));

transition('submit', ['edit'], async (db, p, req) => {
  if (p.status !== 'DRAFT') throw bad('Only DRAFT payroll can be submitted');
  await db.exec(`UPDATE payroll_periods SET status = 'REVIEW', hr_reviewed_by = :u, hr_reviewed_at = SYSTIMESTAMP WHERE id = :id`, { u: req.user.id, id: p.id });
  await notify(db, { role: 'ACCOUNTANT', title: `Payroll ${p.period_month} ready for accounting review`, link: `/payroll/${p.id}`, severity: 'WARN' });
  return { status: 'REVIEW' };
});

transition('account-review', ['review'], async (db, p, req, s) => {
  if (p.status !== 'REVIEW') throw bad('Payroll must be in REVIEW');
  if (s.allow_self_approval !== 'true' && p.hr_reviewed_by === req.user.id) throw forbidden('The reviewer must be different from the person who submitted the payroll');
  await db.exec(`UPDATE payroll_periods SET acct_reviewed_by = :u, acct_reviewed_at = SYSTIMESTAMP WHERE id = :id`, { u: req.user.id, id: p.id });
  await notify(db, { role: 'SUPER_ADMIN', title: `Payroll ${p.period_month} reviewed by accounting — awaiting approval`, link: `/payroll/${p.id}`, severity: 'WARN' });
  return { acctReviewed: true };
});

transition('approve', ['approve'], async (db, p, req, s) => {
  if (p.status !== 'REVIEW') throw bad('Payroll must be in REVIEW');
  if (!p.acct_reviewed_by) throw bad('Accountant review is required before approval');
  if (s.allow_self_approval !== 'true' && [p.hr_reviewed_by, p.acct_reviewed_by].includes(req.user.id)) {
    throw forbidden('The approver must be different from the HR and accounting reviewers');
  }
  await db.exec(`UPDATE payroll_periods SET status = 'APPROVED', approved_by = :u, approved_at = SYSTIMESTAMP WHERE id = :id`, { u: req.user.id, id: p.id });
  return { status: 'APPROVED' };
});

transition('return', ['review', 'approve'], async (db, p) => {
  if (!['REVIEW', 'APPROVED'].includes(p.status)) throw bad('Only REVIEW or APPROVED payroll can be returned to draft');
  await db.exec(`UPDATE payroll_periods SET status = 'DRAFT', hr_reviewed_by = NULL, hr_reviewed_at = NULL, acct_reviewed_by = NULL,
                 acct_reviewed_at = NULL, approved_by = NULL, approved_at = NULL WHERE id = :id`, { id: p.id });
  return { status: 'DRAFT' };
});

// LOCK: one transaction — loan repayments, overtime linking, payslips. Unique keys block double deduction.
transition('lock', ['approve'], async (db, p, req) => {
  if (p.status !== 'APPROVED') throw bad('Only APPROVED payroll can be locked');
  const lines = await db.query(`SELECT py.id, py.employee_id, e.emp_code FROM payrolls py JOIN employees e ON e.id = py.employee_id WHERE py.period_id = :id`, { id: p.id });
  let repayments = 0;
  for (const line of lines) {
    const loanItems = await db.query(`SELECT ref_id, amount FROM payroll_items WHERE payroll_id = :id AND item_code = 'LOAN'`, { id: line.id });
    for (const it of loanItems) {
      const loan = await db.one('SELECT id, principal, repaid_amount, status FROM employee_loans WHERE id = :id FOR UPDATE', { id: it.ref_id });
      if (!loan || loan.status !== 'ACTIVE') throw bad(`Loan for ${line.emp_code} is no longer active — return payroll to draft and recalculate`);
      let next;
      try { next = applyRepayment(loan.principal, loan.repaid_amount, it.amount); } catch (e) { throw bad(`${line.emp_code}: ${e.message}`); }
      try {
        await db.exec(`INSERT INTO loan_repayments (loan_id, payroll_id, amount, repay_date, method, note, created_by)
                       VALUES (:l, :p, :a, LAST_DAY(TO_DATE(:m,'YYYY-MM')), 'PAYROLL', :n, :u)`,
        { l: loan.id, p: line.id, a: it.amount, m: p.period_month, n: `Payroll ${p.period_month}`, u: req.user.id });
      } catch (e) {
        if (e.errorNum === 1) throw conflict(`Loan repayment for ${line.emp_code} was already recorded for this payroll`);
        throw e;
      }
      await db.exec(`UPDATE employee_loans SET repaid_amount = :r, status = CASE WHEN :r = principal THEN 'PAID' ELSE status END WHERE id = :id`,
        { r: n2(next.repaid), id: loan.id });
      repayments += 1;
    }
    await db.exec(`UPDATE overtime_records SET payroll_id = :p WHERE id IN
                   (SELECT ref_id FROM payroll_items WHERE payroll_id = :p AND item_code = 'OVERTIME') AND payroll_id IS NULL`, { p: line.id });
    const slipNo = `PS-${p.period_month.replace('-', '')}-${line.emp_code}`;
    await db.exec(`INSERT INTO payslips (payroll_id, payslip_no, verify_token) VALUES (:p, :n, :t)`, { p: line.id, n: slipNo, t: randomToken(24) });
    const u = await db.one('SELECT id FROM users WHERE employee_id = :e', { e: line.employee_id });
    if (u) await notify(db, { userId: u.id, title: `Your payslip for ${p.period_month} is ready`, link: '/my', severity: 'SUCCESS' });
  }
  await db.exec(`UPDATE payroll_periods SET status = 'LOCKED', locked_by = :u, locked_at = SYSTIMESTAMP WHERE id = :id`, { u: req.user.id, id: p.id });
  return { status: 'LOCKED', payslips: lines.length, loanRepayments: repayments };
});

transition('pay', ['pay'], async (db, p, req) => {
  const d = parse(z.object({ payment_date: date, payment_method: z.enum(['CASH', 'BANK', 'ABA', 'ACLEDA', 'WING']), payment_currency: currency.optional() }), req.body);
  if (p.status !== 'LOCKED') throw bad('Payroll must be LOCKED before recording payment');
  // Only people not already paid one by one (KHQR / cash) are marked here.
  const unpaid = await db.query(`SELECT id FROM payrolls WHERE period_id = :id AND payment_status = 'UNPAID'`, { id: p.id });
  for (const l of unpaid) await markLinePaid(db, l.id, req, { method: d.payment_method, date: d.payment_date, currency: d.payment_currency });
  await finishPeriod(db, p, req, d.payment_date, d.payment_method);
  return { status: 'PAID', paid: unpaid.length };
});

// ---------- One person at a time: KHQR with the amount filled in, then "paid" → the employee is told ----------
const canPay = (req, res, next) => (can(req.user.role, 'payroll', 'pay') ? next() : next(forbidden()));
const today = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10); // Phnom Penh date

/** Mark one payroll line paid and tell the employee (in the app + Telegram). Caller holds the period lock. */
async function markLinePaid(db, lineId, req, { method, ref = null, date = today(), currency = null }) {
  const ff = await features();
  await db.exec(`UPDATE payrolls SET payment_status = 'PAID', payment_date = TO_DATE(:d,'YYYY-MM-DD'), payment_method = :m, payment_ref = :ref,
                 payment_currency = NVL(:c, currency), paid_by = :u, paid_at = SYSTIMESTAMP WHERE id = :id AND payment_status = 'UNPAID'`,
  { d: date, m: method, ref, c: currency, u: req.user?.id || null, id: lineId });
  if (!ff.notify_salary_paid) return;
  const l = await db.one(`SELECT py.net_salary, py.currency, pp.period_month, u.id AS user_id FROM payrolls py JOIN payroll_periods pp ON pp.id = py.period_id
                          LEFT JOIN users u ON u.employee_id = py.employee_id WHERE py.id = :id`, { id: lineId });
  if (!l?.user_id) return;
  const amt = l.currency === 'KHR' ? `${Math.round(l.net_salary).toLocaleString('en-US')} KHR` : `$${Number(l.net_salary).toFixed(2)}`;
  await notify(db, { userId: l.user_id, severity: 'SUCCESS', link: `/payslip/${lineId}`,
    title: `💰 ប្រាក់ខែ ${l.period_month} បានបើកហើយ · Salary paid: ${amt}`,
    message: `${amt} · ${method === 'KHQR' ? 'Bakong KHQR' : method}${ref ? ` · Ref ${ref}` : ''}` });
}

/** When nobody is left unpaid: the salary cost goes into the cashbook once, and the month becomes PAID. */
async function finishPeriod(db, p, req, payDate = today(), method = null) {
  const left = await db.one(`SELECT COUNT(*) n FROM payrolls WHERE period_id = :id AND payment_status = 'UNPAID'`, { id: p.id });
  if (Number(left.n) > 0) return false;
  const cat = await db.one(`SELECT id FROM expense_categories WHERE code = 'SALARY'`);
  const totals = await db.query(`SELECT currency, SUM(net_salary) net, MAX(payment_method) m1, MIN(payment_method) m2 FROM payrolls WHERE period_id = :id GROUP BY currency`, { id: p.id });
  const asCash = (m) => (['CASH', 'BANK', 'ABA', 'ACLEDA', 'WING', 'CHEQUE'].includes(m) ? m : 'BANK'); // KHQR is a bank transfer
  for (const t of totals) {
    if (D(t.net).lte(0)) continue;
    const no = await nextNumber(db, 'expenses', 'txn_no', `EXP-${payDate.slice(0, 4)}-`);
    await db.exec(`INSERT INTO expenses (txn_no, txn_date, category_id, description, amount, currency, exchange_rate, payment_method, source, source_id, status, created_by, approved_by, approved_at)
                   VALUES (:no, TO_DATE(:d,'YYYY-MM-DD'), :c, :ds, :a, :cur, :r, :m, 'PAYROLL', :sid, 'APPROVED', :u, :ap, SYSTIMESTAMP)`,
    { no, d: payDate, c: cat.id, ds: `Net salaries ${p.period_month} (${t.currency})`, a: n2(t.net), cur: t.currency, r: p.exchange_rate,
      m: asCash(method || (t.m1 === t.m2 ? t.m1 : 'BANK')), sid: p.id, u: req.user.id, ap: p.approved_by });
  }
  await db.exec(`UPDATE payroll_periods SET status = 'PAID', paid_at = SYSTIMESTAMP WHERE id = :id`, { id: p.id });
  return true;
}

async function lineForPay(db, id) {
  const l = await db.one(`SELECT py.*, pp.period_month, pp.status AS period_status, e.emp_code, e.name_en, e.bakong_id, ps.payslip_no
                           FROM payrolls py JOIN payroll_periods pp ON pp.id = py.period_id JOIN employees e ON e.id = py.employee_id
                           LEFT JOIN payslips ps ON ps.payroll_id = py.id WHERE py.id = :id`, { id });
  if (!l) throw notFound();
  return l;
}

// The KHQR is built here (not in the browser) so its md5 is kept — that is what Bakong is asked about later.
r.get('/lines/:id/khqr', canPay, ah(async (req, res) => {
  const ff = await features();
  if (!ff.payroll_khqr) throw bad('Salary KHQR is switched off in Settings');
  const out = await tx(async (db) => {
    const l = await lineForPay(db, req.params.id);
    if (!['LOCKED', 'PAID'].includes(l.period_status)) throw bad('Lock the payroll before paying');
    const base = { amount: l.net_salary, currency: l.currency, name: l.name_en, name_km: l.name_km, emp_code: l.emp_code, bakong_id: l.bakong_id };
    if (l.payment_status === 'PAID') return { ...base, paid: true, method: l.payment_method, ref: l.payment_ref, paid_at: l.paid_at };
    if (!l.bakong_id) return { ...base, error: 'NO_ID' };
    if (!(Number(l.net_salary) > 0)) return { ...base, error: 'NO_AMOUNT' };
    let qr;
    try {
      qr = buildKhqr({ bakongId: l.bakong_id, name: l.name_en, amount: Number(l.net_salary), currency: l.currency === 'KHR' ? 'KHR' : 'USD',
        bill: l.payslip_no || `${l.emp_code}-${l.period_month}`, purpose: `Salary ${l.period_month}` });
    } catch { return { ...base, error: 'BAD_ID' }; }
    const md5 = createHash('md5').update(qr).digest('hex');
    await db.exec('UPDATE payrolls SET khqr_md5 = :m, khqr_issued = SYSTIMESTAMP WHERE id = :id', { m: md5, id: l.id });
    return { ...base, qr, md5 };
  });
  res.json({ ...out, autoCheck: !!(ff.bakong_auto_check && process.env.BAKONG_API_TOKEN) });
}));

/** Ask Bakong (NBC open API) whether the KHQR with this md5 was paid. Needs BAKONG_API_TOKEN in server/.env. null = could not ask. */
async function bakongPaid(md5) {
  const token = process.env.BAKONG_API_TOKEN;
  if (!token || !md5) return null;
  try {
    const rsp = await fetch(`${process.env.BAKONG_API_URL || 'https://api-bakong.nbc.gov.kh'}/v1/check_transaction_by_md5`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ md5 }), signal: AbortSignal.timeout(8000) });
    const j = await rsp.json().catch(() => null);
    if (j?.responseCode === 0 && j.data) return { ref: String(j.data.hash || j.data.externalRef || md5).slice(0, 64) };
    return false;
  } catch { return null; }
}

// Polled by the KHQR window: when Bakong says the money arrived, the line marks itself paid.
r.get('/lines/:id/khqr-status', canPay, ah(async (req, res) => {
  const ff = await features();
  const l = await lineForPay({ one }, req.params.id);
  if (l.payment_status === 'PAID') return res.json({ paid: true, method: l.payment_method, ref: l.payment_ref });
  if (!(ff.bakong_auto_check && process.env.BAKONG_API_TOKEN)) return res.json({ paid: false, autoCheck: false });
  const hit = await bakongPaid(l.khqr_md5);
  if (!hit) return res.json({ paid: false, autoCheck: true, reachable: hit !== null });
  const done = await tx(async (db) => {
    const p = await lockPeriod(db, l.period_id);
    await markLinePaid(db, l.id, req, { method: 'KHQR', ref: hit.ref });
    await audit(req, 'PAYROLL_LINE_PAID', 'payrolls', l.id, null, { method: 'KHQR', ref: hit.ref, auto: true }, db);
    return p.status === 'LOCKED' ? finishPeriod(db, p, req) : false;
  });
  res.json({ paid: true, method: 'KHQR', ref: hit.ref, auto: true, periodPaid: done });
}));

// "I have paid this person" (after scanning their KHQR, or in cash).
r.post('/lines/:id/pay', canPay, ah(async (req, res) => {
  const d = parse(z.object({ method: z.enum(['KHQR', 'CASH', 'BANK', 'ABA', 'ACLEDA', 'WING']),
    ref: z.string().trim().max(64).regex(/^[\w\-./# ]*$/, 'Letters, numbers and - . / # only').optional().nullable() }), req.body);
  const out = await tx(async (db) => {
    const l = await lineForPay(db, req.params.id);
    const p = await lockPeriod(db, l.period_id);
    if (p.status !== 'LOCKED') throw bad(p.status === 'PAID' ? 'This payroll is already fully paid' : 'Lock the payroll before paying');
    const cur = await db.one('SELECT payment_status FROM payrolls WHERE id = :id FOR UPDATE', { id: l.id });
    if (cur.payment_status === 'PAID') throw conflict(`${l.emp_code} has already been paid`);
    if (d.method === 'KHQR' && !(await features()).payroll_khqr) throw bad('Salary KHQR is switched off in Settings');
    if (d.method === 'KHQR' && !l.bakong_id) throw bad(`${l.emp_code} has no Bakong account`);
    await markLinePaid(db, l.id, req, { method: d.method, ref: d.ref || null });
    await audit(req, 'PAYROLL_LINE_PAID', 'payrolls', l.id, null, { method: d.method, ref: d.ref || null, emp: l.emp_code, net: l.net_salary }, db);
    return { periodPaid: await finishPeriod(db, p, req) };
  });
  res.json({ ok: true, ...out });
}));

transition('cancel', ['cancel'], async (db, p, req) => {
  const { reason } = parse(z.object({ reason: z.string().trim().min(5).max(500) }), req.body);
  if (['LOCKED', 'PAID', 'CANCELLED'].includes(p.status)) throw bad('Locked or paid payroll cannot be cancelled; create an adjustment instead');
  await db.exec(`UPDATE payroll_periods SET status = 'CANCELLED', cancelled_by = :u, cancel_reason = :r WHERE id = :id`, { u: req.user.id, r: reason, id: p.id });
  return { status: 'CANCELLED', reason };
});

export default r;
export { generateLines };
