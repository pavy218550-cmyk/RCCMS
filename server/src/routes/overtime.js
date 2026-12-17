import { z } from 'zod';
import { crud } from '../lib/crud.js';
import { allow } from '../auth.js';
import { tx } from '../db.js';
import { ah, parse, bad, forbidden, notFound, audit, getSettings, myProjects } from '../lib/util.js';
import { date, time, id, optId, optText } from '../lib/schemas.js';
import { hoursBetween, overtimeAmount, hourlyRate, n2, D } from '../lib/money.js';

const schema = z.object({
  employee_id: id,
  project_id: optId,
  work_date: date,
  start_time: time,
  end_time: time,
  multiplier: z.coerce.number().min(1).max(3).optional(),
  reason: optText(500),
});

const SELECT = `
  SELECT o.id, o.employee_id, e.emp_code, e.name_en, e.name_km, o.project_id, p.name AS project_name, o.work_date,
         o.start_time, o.end_time, o.hours, o.hourly_rate, o.multiplier, o.amount, o.currency, o.reason, o.status,
         o.approved_at, a.full_name AS approved_by_name, o.created_by, c.full_name AS created_by_name, o.payroll_id, o.created_at
    FROM overtime_records o JOIN employees e ON e.id = o.employee_id
    LEFT JOIN projects p ON p.id = o.project_id LEFT JOIN users a ON a.id = o.approved_by LEFT JOIN users c ON c.id = o.created_by`;

async function compute(db, data) {
  const emp = await db.one('SELECT basic_salary, salary_currency, status FROM employees WHERE id = :id', { id: data.employee_id });
  if (!emp) throw bad('Employee not found');
  const s = await getSettings();
  const hours = hoursBetween(data.start_time, data.end_time);
  if (hours.gt(16)) throw bad('Overtime cannot exceed 16 hours');
  const rate = hourlyRate(emp.basic_salary, Number(s.working_days_per_month || 26), Number(s.standard_hours_per_day || 8));
  const mult = data.multiplier ?? Number(s.overtime_multiplier || 1.5);
  return { ...data, hours: n2(hours), hourly_rate: Number(rate.toFixed(4)), multiplier: mult,
    amount: n2(overtimeAmount(hours, rate, mult)), currency: emp.salary_currency };
}

export default crud({
  module: 'overtime',
  table: 'overtime_records',
  select: SELECT,
  search: ['name_en', 'emp_code', 'project_name', 'reason'],
  filters: { status: 'status', employee_id: 'employee_id', project_id: 'project_id', month: 'month:work_date' },
  orderBy: 'work_date DESC, created_at DESC',
  schema,
  dateCols: ['work_date'],
  scope: (req) => (req.user.ownOnly
    ? { sql: `(project_id IN ${myProjects()} OR created_by = :me_uid)`, binds: { me: req.user.employeeId || '-', me_uid: req.user.id } }
    : null),
  async beforeCreate(db, data, req) { return { ...(await compute(db, data)), created_by: req.user.id, status: 'PENDING' }; },
  canEdit: (old) => old.status === 'PENDING',
  async beforeUpdate(db, data, old) {
    return compute(db, { employee_id: old.employee_id, start_time: old.start_time, end_time: old.end_time,
      multiplier: Number(old.multiplier), ...data });
  },
  extra(r) {
    r.post('/:id/:decision', allow('overtime', 'approve'), ah(async (req, res, next) => {
      if (!["approve","reject"].includes(req.params.decision)) return next();
      const decision = req.params.decision === 'approve' ? 'APPROVED' : 'REJECTED';
      const s = await getSettings();
      await tx(async (db) => {
        const o = await db.one('SELECT * FROM overtime_records WHERE id = :id FOR UPDATE', { id: req.params.id });
        if (!o) throw notFound();
        if (o.status !== 'PENDING') throw bad(`Already ${o.status}`);
        if (o.created_by === req.user.id && s.allow_self_approval !== 'true') throw forbidden('You cannot approve overtime you entered yourself');
        await db.exec('UPDATE overtime_records SET status = :s, approved_by = :u, approved_at = SYSTIMESTAMP WHERE id = :id',
          { s: decision, u: req.user.id, id: req.params.id });
        await audit(req, `OVERTIME_${decision}`, 'overtime_records', req.params.id, { status: o.status }, { status: decision }, db);
      });
      res.json({ ok: true });
    }));
  },
});

export { compute as computeOvertime };
