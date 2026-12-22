import { Router } from 'express';
import { query, one } from '../db.js';
import { can } from '../lib/permissions.js';
import { ah, todayKH, myProjects, forbidden } from '../lib/util.js';
import { visibleSql } from './documents.js';

const r = Router();

r.get('/', ah(async (req, res) => {
  const role = req.user.role;
  if (!can(role, 'dashboard', 'view')) throw forbidden('The company dashboard is for managers');
  const fin = can(role, 'expenses', 'view');
  const hr = can(role, 'employees', 'view');
  const today = todayKH();
  const month = today.slice(0, 7);
  const out = { today, month };
  const showFin = fin || can(role, 'payroll', 'view');
  const showAudit = ['SUPER_ADMIN', 'ADMIN'].includes(role);
  const vdoc = hr ? visibleSql(req.user) : null;

  // Every independent query runs at once (one network round of ~300ms instead of ~16 in a row).
  const T = {};
  T.emp = one(`SELECT COUNT(*) total, COUNT(CASE WHEN status='ACTIVE' THEN 1 END) active,
                COUNT(CASE WHEN status='ACTIVE' AND join_date >= TRUNC(SYSDATE,'MM') THEN 1 END) new_this_month FROM employees`);
  T.veh = one(`SELECT COUNT(CASE WHEN status <> 'RETIRED' THEN 1 END) total, COUNT(CASE WHEN status='AVAILABLE' THEN 1 END) available,
                COUNT(CASE WHEN status='IN_USE' THEN 1 END) in_use, COUNT(CASE WHEN status='MAINTENANCE' THEN 1 END) maintenance,
                COUNT(CASE WHEN status='OUT_OF_SERVICE' THEN 1 END) out_of_service,
                COUNT(CASE WHEN status <> 'RETIRED' AND engine_hours - last_service_hours >= service_interval_hours * 0.9 THEN 1 END) service_due FROM vehicles`);
  T.prj = one(`SELECT COUNT(CASE WHEN status='ACTIVE' THEN 1 END) active, COUNT(*) total,
                COUNT(CASE WHEN status='ACTIVE' AND start_date >= TRUNC(SYSDATE,'MM') THEN 1 END) new_this_month FROM projects`);
  T.attendanceToday = one(`
    SELECT q.present, q.absent, q.leave, q.late, (SELECT COUNT(*) FROM employees WHERE status='ACTIVE') - q.recorded AS not_recorded
      FROM (SELECT COUNT(CASE WHEN status='PRESENT' THEN 1 END) present, COUNT(CASE WHEN status='ABSENT' THEN 1 END) absent,
                   COUNT(CASE WHEN status='LEAVE' THEN 1 END) leave, COUNT(CASE WHEN is_late='Y' THEN 1 END) late, COUNT(*) recorded
              FROM attendance WHERE work_date = TO_DATE(:d,'YYYY-MM-DD')) q`, { d: today });
  T.attendanceLatest = one(`
    SELECT TO_CHAR(work_date,'YYYY-MM-DD') work_date, COUNT(CASE WHEN status='PRESENT' THEN 1 END) present,
           COUNT(CASE WHEN status='ABSENT' THEN 1 END) absent, COUNT(CASE WHEN status='LEAVE' THEN 1 END) leave,
           COUNT(CASE WHEN is_late='Y' THEN 1 END) late
      FROM attendance WHERE work_date = (SELECT MAX(work_date) FROM attendance) GROUP BY work_date`);
  T.equipmentByType = query(`SELECT vehicle_type, COUNT(*) n FROM vehicles WHERE status <> 'RETIRED' GROUP BY vehicle_type ORDER BY n DESC`);
  T.projectProgress = query(`
    SELECT id, code, name, name_km, progress, planned_progress, status, budget, photo_url, province,
           (SELECT NVL(SUM(e.amount_usd),0) FROM v_expenses_usd e WHERE e.project_id = p.id AND e.status='APPROVED') spent_usd
      FROM projects p WHERE status IN ('ACTIVE','ON_HOLD') ${req.user.ownOnly ? `AND id IN ${myProjects()}` : ''} ORDER BY code`,
  req.user.ownOnly ? { me: req.user.employeeId || '-' } : {});
  T.maintenanceAlerts = query(`
    SELECT v.id, v.code, v.name, v.vehicle_type, v.photo_url, v.status, v.engine_hours, v.last_service_hours, v.service_interval_hours,
           v.engine_hours - v.last_service_hours AS hours_since,
           (SELECT MIN(m.next_service_date) FROM maintenance_records m WHERE m.vehicle_id = v.id AND m.next_service_date >= TRUNC(SYSDATE)) next_date
      FROM vehicles v
     WHERE v.status <> 'RETIRED' AND (v.engine_hours - v.last_service_hours >= v.service_interval_hours * 0.9 OR v.status = 'MAINTENANCE'
           OR EXISTS (SELECT 1 FROM maintenance_records m WHERE m.vehicle_id = v.id AND m.next_service_date BETWEEN TRUNC(SYSDATE) AND TRUNC(SYSDATE)+14))
     ORDER BY v.engine_hours - v.last_service_hours - v.service_interval_hours DESC FETCH FIRST 6 ROWS ONLY`);
  if (hr) {
    T.expiringDocuments = query(`
      SELECT d.id, d.doc_type, d.title, d.doc_number, d.expiry_date, e.name_en, e.name_km, e.emp_code,
             d.expiry_date - TRUNC(SYSDATE) AS days_left
        FROM employee_documents d LEFT JOIN employees e ON e.id = d.employee_id
       WHERE d.expiry_date IS NOT NULL AND d.expiry_date <= TRUNC(SYSDATE) + 90 AND ${vdoc.sql} ORDER BY d.expiry_date FETCH FIRST 6 ROWS ONLY`, vdoc.binds);
  }
  if (showFin) {
    T.finM = one(`
      SELECT NVL(SUM(CASE WHEN c.code <> 'SALARY' THEN e.amount_usd END),0) operating,
             NVL(SUM(CASE WHEN c.code = 'FUEL' THEN e.amount_usd END),0) fuel,
             NVL(SUM(CASE WHEN c.code IN ('VEHICLE_REPAIR','SPARE_PARTS') THEN e.amount_usd END),0) maintenance,
             NVL(SUM(e.amount_usd),0) total
        FROM v_expenses_usd e JOIN expense_categories c ON c.id = e.category_id
       WHERE e.status = 'APPROVED' AND TO_CHAR(e.txn_date,'YYYY-MM') = :m`, { m: month });
    T.finPay = one(`
      SELECT pp.period_month, pp.status, NVL(SUM(CASE WHEN x.currency='KHR' THEN ROUND(x.gross_salary/pp.exchange_rate,2) ELSE x.gross_salary END),0) gross_usd
        FROM payroll_periods pp JOIN payrolls x ON x.period_id = pp.id WHERE pp.status <> 'CANCELLED'
       GROUP BY pp.period_month, pp.status ORDER BY pp.period_month DESC FETCH FIRST 1 ROWS ONLY`);
    T.finYtd = one(`
      SELECT (SELECT NVL(SUM(amount_usd),0) FROM v_income_usd WHERE status='APPROVED' AND income_date >= TRUNC(SYSDATE,'YYYY')) income,
             (SELECT NVL(SUM(amount_usd),0) FROM v_expenses_usd WHERE status='APPROVED' AND txn_date >= TRUNC(SYSDATE,'YYYY')) expenses,
             (SELECT COUNT(*) FROM expenses WHERE status='PENDING') pending_expenses
        FROM dual`);
    T.finLoans = one(`SELECT NVL(SUM(CASE WHEN currency='USD' THEN principal - repaid_amount END),0) usd,
                                    NVL(SUM(CASE WHEN currency='KHR' THEN principal - repaid_amount END),0) khr, COUNT(*) n
                               FROM employee_loans WHERE status = 'ACTIVE'`);
    T.monthlyExpenses = query(`
      SELECT TO_CHAR(e.txn_date,'YYYY-MM') AS month,
             ROUND(NVL(SUM(CASE WHEN c.code='SALARY' THEN e.amount_usd END),0),2) salary,
             ROUND(NVL(SUM(CASE WHEN c.code='FUEL' THEN e.amount_usd END),0),2) fuel,
             ROUND(NVL(SUM(CASE WHEN c.code IN ('VEHICLE_REPAIR','SPARE_PARTS') THEN e.amount_usd END),0),2) maintenance,
             ROUND(NVL(SUM(CASE WHEN c.code NOT IN ('SALARY','FUEL','VEHICLE_REPAIR','SPARE_PARTS') THEN e.amount_usd END),0),2) other
        FROM v_expenses_usd e JOIN expense_categories c ON c.id = e.category_id
       WHERE e.status='APPROVED' AND e.txn_date >= ADD_MONTHS(TRUNC(SYSDATE,'MM'), -5)
       GROUP BY TO_CHAR(e.txn_date,'YYYY-MM') ORDER BY 1`);
    T.monthlyIncome = query(`
      SELECT TO_CHAR(income_date,'YYYY-MM') AS month, ROUND(SUM(amount_usd),2) income FROM v_income_usd
       WHERE status='APPROVED' AND income_date >= ADD_MONTHS(TRUNC(SYSDATE,'MM'), -5) GROUP BY TO_CHAR(income_date,'YYYY-MM') ORDER BY 1`);
    T.payrollTrend = query(`
      SELECT pp.period_month AS month,
             ROUND(SUM(CASE WHEN x.currency='KHR' THEN x.gross_salary/pp.exchange_rate ELSE x.gross_salary END),2) gross,
             ROUND(SUM(CASE WHEN x.currency='KHR' THEN x.net_salary/pp.exchange_rate ELSE x.net_salary END),2) net,
             ROUND(SUM(CASE WHEN x.currency='KHR' THEN x.overtime_amount/pp.exchange_rate ELSE x.overtime_amount END),2) overtime
        FROM payroll_periods pp JOIN payrolls x ON x.period_id = pp.id WHERE pp.status <> 'CANCELLED'
       GROUP BY pp.period_month ORDER BY pp.period_month DESC FETCH FIRST 6 ROWS ONLY`);
    T.recentTransactions = query(`
      SELECT * FROM (
        SELECT 'EXPENSE' kind, e.txn_no no, e.txn_date dt, e.description, e.amount, e.currency, e.status, c.code category, e.created_at
          FROM expenses e JOIN expense_categories c ON c.id = e.category_id
        UNION ALL
        SELECT 'INCOME', i.income_no, i.income_date, i.description, i.amount, i.currency, i.status, 'INCOME', i.created_at FROM income_records i)
       ORDER BY dt DESC, created_at DESC FETCH FIRST 7 ROWS ONLY`);
  }
  if (showAudit) {
    T.recentActivities = query(`SELECT action, table_name, user_email, created_at FROM audit_logs
                                 WHERE action NOT LIKE 'VIEW%' ORDER BY created_at DESC FETCH FIRST 8 ROWS ONLY`);
  }

  const keys = Object.keys(T);
  const vals = await Promise.all(keys.map((k) => T[k]));
  const R = {};
  keys.forEach((k, i) => { R[k] = vals[i]; });

  out.kpi = { employees: R.emp, vehicles: R.veh, projects: R.prj };
  out.attendanceToday = R.attendanceToday;
  out.attendanceLatest = R.attendanceLatest;
  out.equipmentByType = R.equipmentByType;
  out.projectProgress = R.projectProgress;
  out.maintenanceAlerts = R.maintenanceAlerts;
  if (hr) out.expiringDocuments = R.expiringDocuments;
  if (showFin) {
    out.finance = { month: R.finM, payroll: R.finPay, ytd: R.finYtd, loans: R.finLoans };
    out.monthlyExpenses = R.monthlyExpenses;
    out.monthlyIncome = R.monthlyIncome;
    out.payrollTrend = (R.payrollTrend || []).reverse();
    out.recentTransactions = R.recentTransactions;
  }
  if (showAudit) out.recentActivities = R.recentActivities;
  res.json(out);
}));

// Birthdays (day and month only — never the year or age) and work anniversaries in the next 30 days.
r.get('/people-events', ah(async (req, res) => {
  if (!can(req.user.role, 'employees', 'view')) return res.json({ birthdays: [], anniversaries: [] });
  const rows = await query(`SELECT e.id, e.emp_code, e.name_en, e.name_km, e.photo_url, ps.name_en AS position_name, ps.name_km AS position_name_km,
                                   TO_CHAR(e.dob,'MM-DD') AS dob_md, TO_CHAR(e.join_date,'YYYY-MM-DD') AS join_date
                              FROM employees e LEFT JOIN positions ps ON ps.id = e.position_id WHERE e.status IN ('ACTIVE','ON_LEAVE')`);
  const today = todayKH();
  const t0 = Date.parse(`${today}T00:00:00Z`);
  const next = (md) => {
    // next date (this year or next) with this month-day; 29 Feb falls on 28 Feb in other years
    for (const y of [Number(today.slice(0, 4)), Number(today.slice(0, 4)) + 1]) {
      let d = `${y}-${md}`;
      if (md === '02-29' && new Date(Date.UTC(y, 1, 29)).getUTCMonth() !== 1) d = `${y}-02-28`;
      const days = Math.round((Date.parse(`${d}T00:00:00Z`) - t0) / 864e5);
      if (days >= 0) return { date: d, days };
    }
    return null;
  };
  const pick = ({ id, emp_code, name_en, name_km, photo_url, position_name, position_name_km }) => ({ id, emp_code, name_en, name_km, photo_url, position_name, position_name_km });
  const birthdays = rows.filter((e) => e.dob_md).map((e) => ({ ...pick(e), ...next(e.dob_md) })).filter((e) => e.days <= 30).sort((a, b) => a.days - b.days);
  const anniversaries = rows.filter((e) => e.join_date).map((e) => {
    const n = next(e.join_date.slice(5));
    return { ...pick(e), ...n, years: n ? Number(n.date.slice(0, 4)) - Number(e.join_date.slice(0, 4)) : 0 };
  }).filter((e) => e.years >= 1 && e.days <= 30).sort((a, b) => a.days - b.days);
  res.json({ birthdays, anniversaries });
}));

export default r;
