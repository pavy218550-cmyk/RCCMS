import { z } from 'zod';
import { crud } from '../lib/crud.js';
import { allow } from '../auth.js';
import { query, one, tx } from '../db.js';
import { ah, parse, bad, forbidden, notFound, audit, nextNumber, todayKH, getSettings, notify } from '../lib/util.js';
import { date, id, currency, positiveMoney, optText } from '../lib/schemas.js';
import { applyRepayment, n2, D } from '../lib/money.js';

const schema = z.object({
  employee_id: id,
  loan_date: date,
  principal: positiveMoney,
  currency: currency.default('USD'),
  monthly_deduction: positiveMoney,
  reason: optText(500),
});

const SELECT = `
  SELECT l.id, l.loan_no, l.employee_id, e.emp_code, e.name_en, e.name_km, e.photo_url, l.loan_date, l.principal, l.currency,
         l.monthly_deduction, l.repaid_amount, l.principal - l.repaid_amount AS remaining, l.reason, l.status,
         l.approved_at, a.full_name AS approved_by_name, l.created_by, c.full_name AS created_by_name, l.created_at,
         l.disbursed_at, l.disburse_method, l.disburse_ref, d.full_name AS disbursed_by_name,
         (SELECT COUNT(*) FROM loan_repayments r WHERE r.loan_id = l.id) AS repayment_count
    FROM employee_loans l JOIN employees e ON e.id = l.employee_id
    LEFT JOIN users a ON a.id = l.approved_by LEFT JOIN users c ON c.id = l.created_by
    LEFT JOIN users d ON d.id = l.disbursed_by`;

/** Projected schedule: month by month until the balance reaches zero. */
export function schedule(principal, repaid, monthly, startMonth) {
  const rows = [];
  let remaining = D(principal).minus(repaid);
  let [y, m] = startMonth.split('-').map(Number);
  let i = 0;
  while (remaining.gt(0) && i < 120) {
    const amt = D(monthly).gt(remaining) ? remaining : D(monthly);
    remaining = remaining.minus(amt);
    rows.push({ month: `${y}-${String(m).padStart(2, '0')}`, amount: n2(amt), balance: n2(remaining) });
    m += 1; if (m > 12) { m = 1; y += 1; }
    i += 1;
  }
  return rows;
}

export default crud({
  module: 'loans',
  table: 'employee_loans',
  select: SELECT,
  search: ['loan_no', 'name_en', 'emp_code', 'reason'],
  filters: { status: 'status', employee_id: 'employee_id' },
  orderBy: 'loan_date DESC, loan_no DESC',
  schema,
  dateCols: ['loan_date'],
  async beforeCreate(db, data, req) {
    if (D(data.monthly_deduction).gt(data.principal)) throw bad('Monthly deduction cannot exceed the loan amount');
    const emp = await db.one('SELECT status FROM employees WHERE id = :id', { id: data.employee_id });
    if (!emp || !['ACTIVE', 'ON_LEAVE'].includes(emp.status)) throw bad('Loans can only be given to active employees');
    return { ...data, loan_no: await nextNumber(db, 'employee_loans', 'loan_no', `LN-${data.loan_date.slice(0, 4)}-`, 4),
      created_by: req.user.id, status: 'PENDING' };
  },
  async afterCreate(db, id, data) {
    await notify(db, { role: 'ACCOUNTANT', title: 'Loan request awaiting approval', message: `Amount ${data.principal} ${data.currency}`, link: '/loans', severity: 'WARN' });
  },
  canEdit: (old) => old.status === 'PENDING',
  extra(r) {
    r.get('/:id/detail', allow('loans'), ah(async (req, res) => {
      const [loan] = await query(`SELECT * FROM (${SELECT}) q WHERE q.id = :id`, { id: req.params.id });
      if (!loan) throw notFound();
      const repayments = await query(`SELECT r.id, r.amount, r.repay_date, r.method, r.note, r.payroll_id, pp.period_month, u.full_name AS created_by_name
                                        FROM loan_repayments r LEFT JOIN payrolls p ON p.id = r.payroll_id
                                        LEFT JOIN payroll_periods pp ON pp.id = p.period_id LEFT JOIN users u ON u.id = r.created_by
                                       WHERE r.loan_id = :id ORDER BY r.repay_date, r.created_at`, { id: req.params.id });
      const next = new Date(); next.setMonth(next.getMonth() + 1);
      const startMonth = todayKH(next).slice(0, 7);
      res.json({ loan, repayments, schedule: ['ACTIVE', 'PENDING'].includes(loan.status) ? schedule(loan.principal, loan.repaid_amount, loan.monthly_deduction, startMonth) : [] });
    }));

    r.post('/:id/:decision', allow('loans', 'approve'), ah(async (req, res, next) => {
      if (!["approve","reject","cancel"].includes(req.params.decision)) return next();
      const { reason } = parse(z.object({ reason: optText(300) }), req.body || {});
      const s = await getSettings();
      await tx(async (db) => {
        const l = await db.one('SELECT * FROM employee_loans WHERE id = :id FOR UPDATE', { id: req.params.id });
        if (!l) throw notFound();
        let status;
        if (req.params.decision === 'cancel') {
          if (!['PENDING', 'ACTIVE'].includes(l.status)) throw bad(`Cannot cancel a ${l.status} loan`);
          if (D(l.repaid_amount).gt(0)) throw bad('Loan has repayments; record an adjustment instead of cancelling');
          if (!reason) throw bad('A reason is required to cancel a loan');
          status = 'CANCELLED';
        } else {
          if (l.status !== 'PENDING') throw bad(`Loan is already ${l.status}`);
          if (l.created_by === req.user.id && s.allow_self_approval !== 'true') throw forbidden('You cannot approve a loan you created');
          status = req.params.decision === 'approve' ? 'ACTIVE' : 'REJECTED';
        }
        await db.exec('UPDATE employee_loans SET status = :s, approved_by = :u, approved_at = SYSTIMESTAMP WHERE id = :id',
          { s: status, u: req.user.id, id: l.id });
        await audit(req, `LOAN_${status}`, 'employee_loans', l.id, { status: l.status }, { status, reason }, db);
      });
      res.json({ ok: true });
    }));

    // Early / cash repayment outside payroll. Locked row + check constraint stop over-repayment.
    r.post('/:id/repay', allow('loans', 'edit'), ah(async (req, res) => {
      const d = parse(z.object({ amount: positiveMoney, repay_date: date, note: optText(300) }), req.body);
      const out = await tx(async (db) => {
        const l = await db.one('SELECT * FROM employee_loans WHERE id = :id FOR UPDATE', { id: req.params.id });
        if (!l) throw notFound();
        if (l.status !== 'ACTIVE') throw bad('Only ACTIVE loans can be repaid');
        let res2;
        try { res2 = applyRepayment(l.principal, l.repaid_amount, d.amount); } catch (e) { throw bad(e.message); }
        await db.exec(`INSERT INTO loan_repayments (loan_id, amount, repay_date, method, note, created_by)
                       VALUES (:l, :a, TO_DATE(:d,'YYYY-MM-DD'), 'CASH', :n, :u)`, { l: l.id, a: d.amount, d: d.repay_date, n: d.note, u: req.user.id });
        await db.exec(`UPDATE employee_loans SET repaid_amount = :r, status = CASE WHEN :r = principal THEN 'PAID' ELSE status END WHERE id = :id`,
          { r: n2(res2.repaid), id: l.id });
        await audit(req, 'LOAN_REPAY_CASH', 'employee_loans', l.id, { repaid: l.repaid_amount }, { repaid: n2(res2.repaid), amount: d.amount }, db);
        return res2;
      });
      res.json({ remaining: n2(out.remaining), paidOff: out.paidOff });
    }));

    // Scan a worker's ID card ("យកកាតការងារទៅស្គែន"): turn the card's QR token into the employee and the
    // approved loans still waiting to be paid out, with how much was borrowed and how much is still owed.
    r.get('/scan/:token', allow('loans', 'edit'), ah(async (req, res) => {
      const [e] = await query(
        `SELECT id, emp_code, name_en, name_km, photo_url, bakong_id, bank_account, salary_currency, status
           FROM employees WHERE qr_token = :t`, { t: req.params.token });
      if (!e) throw notFound('No employee matches that card');
      const loans = await query(`SELECT * FROM (${SELECT}) q WHERE q.employee_id = :id ORDER BY q.loan_date DESC, q.loan_no DESC`, { id: e.id });
      const awaiting = loans.filter((l) => l.status === 'ACTIVE' && !l.disbursed_at);
      const borrowed = loans.filter((l) => ['ACTIVE', 'PAID'].includes(l.status)).reduce((s, l) => s + Number(l.principal), 0);
      const owed = loans.filter((l) => l.status === 'ACTIVE').reduce((s, l) => s + Number(l.remaining), 0);
      res.json({ employee: e, loans, awaiting, totals: { borrowed: n2(borrowed), owed: n2(owed), awaiting: awaiting.length } });
    }));

    // Who receives the money of one loan (for the Pay-out QR on the list): name and Bakong account.
    r.get('/:id/payee', allow('loans', 'edit'), ah(async (req, res) => {
      const p = await one(`SELECT e.name_en, e.name_km, e.emp_code, e.bakong_id, e.photo_url FROM employee_loans l JOIN employees e ON e.id = l.employee_id WHERE l.id = :id`, { id: req.params.id });
      if (!p) throw notFound();
      res.json(p);
    }));

    // Pay out one approved loan. The card scanned at the counter must belong to this loan's employee, so money
    // is never released to the wrong person. We record how it was sent (cash or Bakong KHQR) and the bank ref.
    r.post('/:id/disburse', allow('loans', 'edit'), ah(async (req, res) => {
      const d = parse(z.object({
        qr_token: optText(200), // required for cash (the worker must be at the counter); optional for Bakong KHQR
        method: z.enum(['CASH', 'KHQR']),
        pay_ref: optText(64),
      }), req.body);
      await tx(async (db) => {
        const l = await db.one('SELECT * FROM employee_loans WHERE id = :id FOR UPDATE', { id: req.params.id });
        if (!l) throw notFound();
        if (l.status !== 'ACTIVE') throw bad('Only approved (ACTIVE) loans can be paid out');
        if (l.disbursed_at) throw bad('This loan has already been paid out');
        const emp = await db.one('SELECT qr_token, bakong_id FROM employees WHERE id = :id', { id: l.employee_id });
        if (!emp) throw notFound();
        // Cash is handed over in person, so the worker's card must be scanned. A KHQR transfer goes straight into the
        // worker's own Bakong account, so it is safe without the card (if a card was scanned it must still match).
        if (d.method === 'CASH' && !d.qr_token) throw bad('Scan the worker ID card to pay cash');
        if (d.qr_token && emp.qr_token !== d.qr_token) throw forbidden('The scanned card does not belong to this loan');
        if (d.method === 'KHQR' && !emp.bakong_id) throw bad('This employee has no Bakong account on file');
        await db.exec(`UPDATE employee_loans SET disbursed_at = SYSTIMESTAMP, disbursed_by = :u, disburse_method = :m, disburse_ref = :r WHERE id = :id`,
          { u: req.user.id, m: d.method, r: d.pay_ref, id: l.id });
        await audit(req, 'LOAN_DISBURSED', 'employee_loans', l.id, null, { method: d.method, pay_ref: d.pay_ref, amount: l.principal }, db);
        // Tell the worker the money is on its way (in the app, and on Telegram if linked).
        const u = await db.one('SELECT id FROM users WHERE employee_id = :e FETCH FIRST 1 ROWS ONLY', { e: l.employee_id });
        if (u) await notify(db, { userId: u.id, title: `💸 ${l.loan_no}: ${l.principal} ${l.currency}`, link: '/my', severity: 'INFO',
          message: d.method === 'KHQR' ? 'Your loan was sent to your Bakong account. / ប្រាក់ខ្ចីត្រូវបានផ្ញើចូលគណនី Bakong របស់អ្នក។' : 'Your loan was paid in cash. / ប្រាក់ខ្ចីត្រូវបានបើកជាសាច់ប្រាក់។' });
      });
      res.json({ ok: true });
    }));
  },
});
