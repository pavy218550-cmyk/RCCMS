// Every report runs on the server and checks the caller's role, so exports (built from this data) respect permissions.
import { Router } from 'express';
import { query } from '../db.js';
import { D } from '../lib/money.js';
import { can } from '../lib/permissions.js';
import { allow } from '../auth.js';
import { ah, forbidden, notFound, todayKH, audit, myProjects } from '../lib/util.js';
const MINE = myProjects('pm');

const r = Router();
const c = (key, label, type = 'text') => ({ key, label, type });

const REPORTS = {
  // ---- Employees ----
  employee_list: { group: 'employees', title: 'Employee List', params: ['status'],
    columns: [c('emp_code', 'ID'), c('name_en', 'Name'), c('name_km', 'ឈ្មោះ'), c('gender', 'Gender'), c('position', 'Position'), c('department', 'Department'), c('phone', 'Phone'), c('join_date', 'Joined', 'date'), c('status', 'Status', 'badge')],
    sql: `SELECT e.emp_code, e.name_en, e.name_km, e.gender, p.name_en position, NVL(e.department,p.department) department, e.phone, e.join_date, e.status
            FROM employees e LEFT JOIN positions p ON p.id = e.position_id WHERE (:status IS NULL OR e.status = :status) ORDER BY e.emp_code` },
  employment_history: { group: 'employees', title: 'Employment History (salary changes)',
    columns: [c('emp_code', 'ID'), c('name_en', 'Name'), c('effective_from', 'Effective', 'date'), c('basic_salary', 'Basic', 'money'), c('allowance', 'Allowance', 'money'), c('currency', 'Cur'), c('reason', 'Reason')],
    sql: `SELECT e.emp_code, e.name_en, s.effective_from, s.basic_salary, s.allowance, s.currency, s.reason FROM salary_settings s JOIN employees e ON e.id = s.employee_id ORDER BY e.emp_code, s.effective_from` },
  document_expiry: { group: 'employees', title: 'Document Expiration',
    columns: [c('emp_code', 'ID'), c('name_en', 'Employee'), c('doc_type', 'Document', 'badge'), c('doc_number', 'Number'), c('expiry_date', 'Expires', 'date'), c('days_left', 'Days left', 'number')],
    sql: `SELECT e.emp_code, e.name_en, d.doc_type, d.doc_number, d.expiry_date, d.expiry_date - TRUNC(SYSDATE) days_left
            FROM employee_documents d LEFT JOIN employees e ON e.id = d.employee_id
           WHERE d.expiry_date IS NOT NULL AND d.privacy = 'STAFF' ORDER BY d.expiry_date` }, // restricted / private documents never appear in reports
  // ---- Attendance ----
  daily_attendance: { group: 'attendance', title: 'Daily Attendance', params: ['date'],
    columns: [c('emp_code', 'ID'), c('name_en', 'Name'), c('project', 'Project'), c('status', 'Status', 'badge'), c('check_in', 'In', 'time'), c('check_out', 'Out', 'time'), c('work_hours', 'Hours', 'number'), c('is_late', 'Late', 'flag'), c('method', 'Method')],
    sql: `SELECT e.emp_code, e.name_en, p.name project, NVL(a.status,'NOT RECORDED') status, a.check_in, a.check_out, a.work_hours, a.is_late, a.method
            FROM employees e LEFT JOIN attendance a ON a.employee_id = e.id AND a.work_date = TO_DATE(:dt,'YYYY-MM-DD')
            LEFT JOIN projects p ON p.id = a.project_id WHERE e.status IN ('ACTIVE','ON_LEAVE') ORDER BY e.emp_code` },
  monthly_attendance: { group: 'attendance', title: 'Monthly Attendance', params: ['month'],
    columns: [c('emp_code', 'ID'), c('name_en', 'Name'), c('present', 'Present', 'number'), c('absent', 'Absent', 'number'), c('leave', 'Leave', 'number'), c('late', 'Late', 'number'), c('early', 'Early leave', 'number'), c('hours', 'Hours', 'number')],
    sql: `SELECT e.emp_code, e.name_en, COUNT(CASE WHEN a.status='PRESENT' THEN 1 END) present, COUNT(CASE WHEN a.status='ABSENT' THEN 1 END) absent,
                 COUNT(CASE WHEN a.status='LEAVE' THEN 1 END) leave, COUNT(CASE WHEN a.is_late='Y' THEN 1 END) late,
                 COUNT(CASE WHEN a.is_early_leave='Y' THEN 1 END) early, NVL(SUM(a.work_hours),0) hours
            FROM employees e LEFT JOIN attendance a ON a.employee_id = e.id AND TO_CHAR(a.work_date,'YYYY-MM') = :mo
           WHERE e.status IN ('ACTIVE','ON_LEAVE') GROUP BY e.emp_code, e.name_en ORDER BY e.emp_code`, totals: ['present', 'absent', 'leave', 'late', 'hours'] },
  absence_report: { group: 'attendance', title: 'Absence Report', params: ['month'],
    columns: [c('work_date', 'Date', 'date'), c('emp_code', 'ID'), c('name_en', 'Name'), c('status', 'Status', 'badge'), c('notes', 'Notes')],
    sql: `SELECT a.work_date, e.emp_code, e.name_en, a.status, a.notes FROM attendance a JOIN employees e ON e.id = a.employee_id
           WHERE a.status IN ('ABSENT','LEAVE') AND TO_CHAR(a.work_date,'YYYY-MM') = :mo ORDER BY a.work_date, e.emp_code` },
  overtime_report: { group: 'attendance', title: 'Overtime Report', params: ['month'],
    columns: [c('work_date', 'Date', 'date'), c('emp_code', 'ID'), c('name_en', 'Name'), c('project', 'Project'), c('hours', 'Hours', 'number'), c('multiplier', '×', 'number'), c('amount', 'Amount', 'money'), c('currency', 'Cur'), c('status', 'Status', 'badge')],
    sql: `SELECT o.work_date, e.emp_code, e.name_en, p.name project, o.hours, o.multiplier, o.amount, o.currency, o.status
            FROM overtime_records o JOIN employees e ON e.id = o.employee_id LEFT JOIN projects p ON p.id = o.project_id
           WHERE TO_CHAR(o.work_date,'YYYY-MM') = :mo ORDER BY o.work_date`, totals: ['hours', 'amount'] },
  // ---- Payroll ----
  payroll_summary: { group: 'payroll', title: 'Monthly Payroll Summary', params: ['month'],
    columns: [c('emp_code', 'ID'), c('name_en', 'Name'), c('basic_salary', 'Basic', 'money'), c('overtime_amount', 'OT', 'money'), c('allowances', 'Allow.', 'money'), c('bonuses', 'Bonus', 'money'), c('gross_salary', 'Gross', 'money'), c('loan_deduction', 'Loan', 'money'), c('other_deductions', 'Other ded.', 'money'), c('net_salary', 'Net', 'money'), c('currency', 'Cur'), c('payment_status', 'Paid', 'badge')],
    sql: `SELECT e.emp_code, e.name_en, x.basic_salary, x.overtime_amount, x.allowances, x.bonuses, x.gross_salary, x.loan_deduction, x.other_deductions, x.net_salary, x.currency, x.payment_status
            FROM payrolls x JOIN payroll_periods pp ON pp.id = x.period_id JOIN employees e ON e.id = x.employee_id
           WHERE pp.period_month = :mo AND pp.status <> 'CANCELLED' ORDER BY e.emp_code`,
    totals: ['basic_salary', 'overtime_amount', 'allowances', 'bonuses', 'gross_salary', 'loan_deduction', 'other_deductions', 'net_salary'] },
  salary_expenses: { group: 'payroll', title: 'Salary Expenses by Month', params: ['year'],
    columns: [c('period_month', 'Month'), c('status', 'Status', 'badge'), c('employees', 'Staff', 'number'), c('gross_usd', 'Gross (USD)', 'money'), c('loan_usd', 'Loan ded. (USD)', 'money'), c('net_usd', 'Net (USD)', 'money')],
    sql: `SELECT pp.period_month, pp.status, COUNT(*) employees,
                 ROUND(SUM(CASE WHEN x.currency='KHR' THEN x.gross_salary/pp.exchange_rate ELSE x.gross_salary END),2) gross_usd,
                 ROUND(SUM(CASE WHEN x.currency='KHR' THEN x.loan_deduction/pp.exchange_rate ELSE x.loan_deduction END),2) loan_usd,
                 ROUND(SUM(CASE WHEN x.currency='KHR' THEN x.net_salary/pp.exchange_rate ELSE x.net_salary END),2) net_usd
            FROM payroll_periods pp JOIN payrolls x ON x.period_id = pp.id WHERE pp.status <> 'CANCELLED' AND SUBSTR(pp.period_month,1,4) = :yr
           GROUP BY pp.period_month, pp.status ORDER BY pp.period_month`, totals: ['gross_usd', 'loan_usd', 'net_usd'] },
  loan_deductions: { group: 'payroll', title: 'Loan Deduction Report', params: ['month'],
    columns: [c('repay_date', 'Date', 'date'), c('loan_no', 'Loan'), c('emp_code', 'ID'), c('name_en', 'Name'), c('method', 'Method', 'badge'), c('amount', 'Amount', 'money'), c('currency', 'Cur')],
    sql: `SELECT r.repay_date, l.loan_no, e.emp_code, e.name_en, r.method, r.amount, l.currency FROM loan_repayments r
            JOIN employee_loans l ON l.id = r.loan_id JOIN employees e ON e.id = l.employee_id
           WHERE TO_CHAR(r.repay_date,'YYYY-MM') = :mo ORDER BY r.repay_date, e.emp_code`, totals: ['amount'] },
  outstanding_loans: { group: 'payroll', title: 'Outstanding Loan Balances',
    columns: [c('loan_no', 'Loan'), c('emp_code', 'ID'), c('name_en', 'Name'), c('loan_date', 'Date', 'date'), c('principal', 'Principal', 'money'), c('repaid_amount', 'Repaid', 'money'), c('remaining', 'Remaining', 'money'), c('monthly_deduction', 'Monthly', 'money'), c('currency', 'Cur')],
    sql: `SELECT l.loan_no, e.emp_code, e.name_en, l.loan_date, l.principal, l.repaid_amount, l.principal - l.repaid_amount remaining, l.monthly_deduction, l.currency
            FROM employee_loans l JOIN employees e ON e.id = l.employee_id WHERE l.status = 'ACTIVE' ORDER BY e.emp_code`, totals: ['principal', 'repaid_amount', 'remaining'] },
  // ---- Equipment ----
  equipment_list: { group: 'equipment', title: 'Equipment List',
    columns: [c('code', 'Code'), c('name', 'Name'), c('vehicle_type', 'Type', 'badge'), c('brand', 'Brand'), c('model', 'Model'), c('plate_no', 'Plate'), c('manufacture_year', 'Year'), c('driver', 'Driver'), c('project', 'Project'), c('engine_hours', 'Hours', 'number'), c('status', 'Status', 'badge')],
    sql: `SELECT v.code, v.name, v.vehicle_type, v.brand, v.model, v.plate_no, v.manufacture_year, d.name_en driver, p.name project, v.engine_hours, v.status
            FROM vehicles v LEFT JOIN employees d ON d.id = v.driver_id LEFT JOIN projects p ON p.id = v.project_id ORDER BY v.code` },
  driver_assignments: { group: 'equipment', title: 'Driver Assignments',
    columns: [c('code', 'Equipment'), c('name', 'Name'), c('driver', 'Driver'), c('project', 'Project'), c('start_date', 'From', 'date'), c('end_date', 'To', 'date')],
    sql: `SELECT v.code, v.name, d.name_en driver, p.name project, a.start_date, a.end_date FROM vehicle_assignments a JOIN vehicles v ON v.id = a.vehicle_id
            LEFT JOIN employees d ON d.id = a.driver_id LEFT JOIN projects p ON p.id = a.project_id ORDER BY v.code, a.start_date DESC` },
  fuel_consumption: { group: 'equipment', title: 'Fuel Consumption by Equipment', params: ['year'],
    columns: [c('code', 'Code'), c('name', 'Equipment'), c('vehicle_type', 'Type', 'badge'), c('fills', 'Fills', 'number'), c('liters', 'Liters', 'number'), c('cost_usd', 'Cost (USD)', 'money'), c('avg_price', 'Avg $/L', 'number'), c('flags', 'Flags', 'number')],
    sql: `SELECT v.code, v.name, v.vehicle_type, COUNT(f.id) fills, NVL(SUM(f.liters),0) liters,
                 ROUND(NVL(SUM(CASE WHEN f.currency='KHR' THEN f.total_amount/f.exchange_rate ELSE f.total_amount END),0),2) cost_usd,
                 ROUND(SUM(CASE WHEN f.currency='KHR' THEN f.total_amount/f.exchange_rate ELSE f.total_amount END)/NULLIF(SUM(f.liters),0),3) avg_price,
                 COUNT(CASE WHEN f.anomaly_flag='Y' THEN 1 END) flags
            FROM vehicles v LEFT JOIN fuel_records f ON f.vehicle_id = v.id AND TO_CHAR(f.fuel_date,'YYYY') = :yr
           GROUP BY v.code, v.name, v.vehicle_type ORDER BY cost_usd DESC`, totals: ['fills', 'liters', 'cost_usd'] },
  fuel_by_project: { group: 'equipment', title: 'Fuel by Project & Month', params: ['year'],
    columns: [c('month', 'Month'), c('project', 'Project'), c('liters', 'Liters', 'number'), c('cost_usd', 'Cost (USD)', 'money')],
    sql: `SELECT TO_CHAR(f.fuel_date,'YYYY-MM') month, NVL(p.name,'(No project)') project, SUM(f.liters) liters,
                 ROUND(SUM(CASE WHEN f.currency='KHR' THEN f.total_amount/f.exchange_rate ELSE f.total_amount END),2) cost_usd
            FROM fuel_records f LEFT JOIN projects p ON p.id = f.project_id WHERE TO_CHAR(f.fuel_date,'YYYY') = :yr
           GROUP BY TO_CHAR(f.fuel_date,'YYYY-MM'), p.name ORDER BY 1, 2`, totals: ['liters', 'cost_usd'] },
  maintenance_history: { group: 'equipment', title: 'Maintenance History', params: ['year'],
    columns: [c('maint_date', 'Date', 'date'), c('maint_no', 'No.'), c('code', 'Equip.'), c('name', 'Name'), c('maint_type', 'Type', 'badge'), c('provider', 'Provider'), c('total_cost', 'Cost', 'money'), c('currency', 'Cur'), c('downtime_days', 'Downtime (d)', 'number'), c('status', 'Status', 'badge')],
    sql: `SELECT m.maint_date, m.maint_no, v.code, v.name, m.maint_type, m.provider, m.total_cost, m.currency, m.downtime_days, m.status
            FROM maintenance_records m JOIN vehicles v ON v.id = m.vehicle_id WHERE TO_CHAR(m.maint_date,'YYYY') = :yr ORDER BY m.maint_date DESC`, totals: ['total_cost', 'downtime_days'] },
  equipment_costs: { group: 'equipment', title: 'Equipment Operating Costs', params: ['year'],
    columns: [c('code', 'Code'), c('name', 'Equipment'), c('fuel_usd', 'Fuel', 'money'), c('maint_usd', 'Maintenance', 'money'), c('other_usd', 'Other', 'money'), c('total_usd', 'Total (USD)', 'money')],
    sql: `SELECT code, name, fuel_usd, maint_usd, other_usd, fuel_usd + maint_usd + other_usd total_usd FROM (
            SELECT v.code, v.name,
              NVL((SELECT SUM(amount_usd) FROM v_expenses_usd e WHERE e.vehicle_id = v.id AND e.source='FUEL' AND e.status='APPROVED' AND TO_CHAR(e.txn_date,'YYYY') = :yr),0) fuel_usd,
              NVL((SELECT SUM(amount_usd) FROM v_expenses_usd e WHERE e.vehicle_id = v.id AND e.source='MAINTENANCE' AND e.status='APPROVED' AND TO_CHAR(e.txn_date,'YYYY') = :yr),0) maint_usd,
              NVL((SELECT SUM(amount_usd) FROM v_expenses_usd e WHERE e.vehicle_id = v.id AND e.source='MANUAL' AND e.status='APPROVED' AND TO_CHAR(e.txn_date,'YYYY') = :yr),0) other_usd
            FROM vehicles v) ORDER BY total_usd DESC`, totals: ['fuel_usd', 'maint_usd', 'other_usd', 'total_usd'] },
  // ---- Finance ----
  daily_expenses: { group: 'finance', title: 'Daily Expenses', params: ['from', 'to'],
    columns: [c('txn_date', 'Date', 'date'), c('txn_no', 'No.'), c('category', 'Category', 'badge'), c('description', 'Description'), c('vendor', 'Vendor'), c('amount', 'Amount', 'money'), c('currency', 'Cur'), c('amount_usd', 'USD', 'money'), c('status', 'Status', 'badge')],
    sql: `SELECT e.txn_date, e.txn_no, c.name_en category, e.description, e.vendor, e.amount, e.currency, e.amount_usd, e.status
            FROM v_expenses_usd e JOIN expense_categories c ON c.id = e.category_id
           WHERE e.txn_date BETWEEN TO_DATE(:fr,'YYYY-MM-DD') AND TO_DATE(:to_,'YYYY-MM-DD') ORDER BY e.txn_date, e.txn_no`, totals: ['amount_usd'] },
  monthly_expenses: { group: 'finance', title: 'Monthly Expenses by Category', params: ['year'],
    columns: [c('month', 'Month'), c('category', 'Category'), c('count', 'Txns', 'number'), c('usd', 'USD part', 'money'), c('khr', 'KHR part', 'khr'), c('total_usd', 'Total (USD)', 'money')],
    sql: `SELECT TO_CHAR(e.txn_date,'YYYY-MM') month, c.name_en category, COUNT(*) count,
                 NVL(SUM(CASE WHEN e.currency='USD' THEN e.amount END),0) usd, NVL(SUM(CASE WHEN e.currency='KHR' THEN e.amount END),0) khr,
                 ROUND(SUM(e.amount_usd),2) total_usd
            FROM v_expenses_usd e JOIN expense_categories c ON c.id = e.category_id
           WHERE e.status='APPROVED' AND TO_CHAR(e.txn_date,'YYYY') = :yr GROUP BY TO_CHAR(e.txn_date,'YYYY-MM'), c.name_en ORDER BY 1, total_usd DESC`, totals: ['count', 'usd', 'khr', 'total_usd'] },
  annual_expenses: { group: 'finance', title: 'Annual Expenses',
    columns: [c('year', 'Year'), c('category', 'Category'), c('total_usd', 'Total (USD)', 'money')],
    sql: `SELECT TO_CHAR(e.txn_date,'YYYY') year, c.name_en category, ROUND(SUM(e.amount_usd),2) total_usd FROM v_expenses_usd e
            JOIN expense_categories c ON c.id = e.category_id WHERE e.status='APPROVED' GROUP BY TO_CHAR(e.txn_date,'YYYY'), c.name_en ORDER BY 1 DESC, 3 DESC`, totals: ['total_usd'] },
  income_report: { group: 'finance', title: 'Income Report', params: ['year'],
    columns: [c('income_date', 'Date', 'date'), c('income_no', 'No.'), c('project', 'Project'), c('client', 'Client'), c('description', 'Description'), c('amount', 'Amount', 'money'), c('currency', 'Cur'), c('amount_usd', 'USD', 'money'), c('status', 'Status', 'badge')],
    sql: `SELECT i.income_date, i.income_no, p.name project, i.client, i.description, i.amount, i.currency, i.amount_usd, i.status
            FROM v_income_usd i LEFT JOIN projects p ON p.id = i.project_id WHERE TO_CHAR(i.income_date,'YYYY') = :yr ORDER BY i.income_date`, totals: ['amount_usd'] },
  cashbook: { group: 'finance', title: 'Cashbook (approved)', params: ['month'],
    columns: [c('dt', 'Date', 'date'), c('no', 'No.'), c('description', 'Description'), c('cash_in', 'In (USD)', 'money'), c('cash_out', 'Out (USD)', 'money'), c('balance', 'Running (USD)', 'money')],
    sql: `SELECT dt, no, description, cash_in, cash_out, SUM(cash_in - cash_out) OVER (ORDER BY dt, no ROWS UNBOUNDED PRECEDING) balance FROM (
            SELECT income_date dt, income_no no, description, amount_usd cash_in, 0 cash_out FROM v_income_usd WHERE status='APPROVED' AND TO_CHAR(income_date,'YYYY-MM') = :mo
            UNION ALL
            SELECT txn_date, txn_no, description, 0, amount_usd FROM v_expenses_usd WHERE status='APPROVED' AND TO_CHAR(txn_date,'YYYY-MM') = :mo) ORDER BY dt, no`,
    totals: ['cash_in', 'cash_out'] },
  income_expense_summary: { group: 'finance', title: 'Income & Expense Summary', params: ['year'],
    columns: [c('month', 'Month'), c('income', 'Income (USD)', 'money'), c('expense', 'Expenses (USD)', 'money'), c('net', 'Net (USD)', 'money')],
    sql: `SELECT m.month, NVL(i.v,0) income, NVL(e.v,0) expense, NVL(i.v,0) - NVL(e.v,0) net FROM
            (SELECT TO_CHAR(ADD_MONTHS(TO_DATE(:yr||'-01','YYYY-MM'), LEVEL-1),'YYYY-MM') month FROM dual CONNECT BY LEVEL <= 12) m
            LEFT JOIN (SELECT TO_CHAR(income_date,'YYYY-MM') mo, ROUND(SUM(amount_usd),2) v FROM v_income_usd WHERE status='APPROVED' GROUP BY TO_CHAR(income_date,'YYYY-MM')) i ON i.mo = m.month
            LEFT JOIN (SELECT TO_CHAR(txn_date,'YYYY-MM') mo, ROUND(SUM(amount_usd),2) v FROM v_expenses_usd WHERE status='APPROVED' GROUP BY TO_CHAR(txn_date,'YYYY-MM')) e ON e.mo = m.month
           ORDER BY m.month`, totals: ['income', 'expense', 'net'] },
  currency_report: { group: 'finance', title: 'USD & KHR Transactions', params: ['year'],
    columns: [c('kind', 'Type', 'badge'), c('currency', 'Currency'), c('count', 'Txns', 'number'), c('original', 'Original amount', 'number'), c('usd', 'USD equivalent', 'money')],
    sql: `SELECT 'EXPENSE' kind, currency, COUNT(*) count, SUM(amount) original, ROUND(SUM(amount_usd),2) usd FROM v_expenses_usd WHERE status='APPROVED' AND TO_CHAR(txn_date,'YYYY') = :yr GROUP BY currency
          UNION ALL
          SELECT 'INCOME', currency, COUNT(*), SUM(amount), ROUND(SUM(amount_usd),2) FROM v_income_usd WHERE status='APPROVED' AND TO_CHAR(income_date,'YYYY') = :yr GROUP BY currency` },
  // ---- Projects ----
  project_progress: { group: 'projects', title: 'Project Progress',
    columns: [c('code', 'Code'), c('name', 'Project'), c('province', 'Province'), c('manager', 'Manager'), c('status', 'Status', 'badge'), c('planned_progress', 'Plan %', 'number'), c('progress', 'Actual %', 'number'), c('start_date', 'Start', 'date'), c('expected_end_date', 'Expected end', 'date')],
    sql: `SELECT p.code, p.name, p.province, m.name_en manager, p.status, p.planned_progress, p.progress, p.start_date, p.expected_end_date
            FROM projects p LEFT JOIN employees m ON m.id = p.manager_id WHERE (:pm IS NULL OR p.id IN ${MINE}) ORDER BY p.code` },
  project_budget: { group: 'projects', title: 'Project Budget Comparison',
    columns: [c('code', 'Code'), c('name', 'Project'), c('budget', 'Budget', 'money'), c('spent', 'Spent (approved)', 'money'), c('remaining', 'Remaining', 'money'), c('used_pct', 'Used %', 'number'), c('income', 'Income', 'money')],
    sql: `SELECT code, name, budget, spent, budget - spent remaining, ROUND(spent / NULLIF(budget,0) * 100, 1) used_pct, income FROM (
            SELECT p.code, p.name, p.budget,
              NVL((SELECT SUM(amount_usd) FROM v_expenses_usd e WHERE e.project_id = p.id AND e.status='APPROVED'),0) spent,
              NVL((SELECT SUM(amount_usd) FROM v_income_usd i WHERE i.project_id = p.id AND i.status='APPROVED'),0) income
            FROM projects p WHERE (:pm IS NULL OR p.id IN ${MINE})) ORDER BY code`, totals: ['budget', 'spent', 'remaining', 'income'] },
  project_expenses: { group: 'projects', title: 'Project Expenses by Category',
    columns: [c('code', 'Code'), c('project', 'Project'), c('category', 'Category'), c('count', 'Txns', 'number'), c('total_usd', 'Total (USD)', 'money')],
    sql: `SELECT p.code, p.name project, c.name_en category, COUNT(*) count, ROUND(SUM(e.amount_usd),2) total_usd
            FROM v_expenses_usd e JOIN projects p ON p.id = e.project_id JOIN expense_categories c ON c.id = e.category_id
           WHERE e.status='APPROVED' AND (:pm IS NULL OR p.id IN ${MINE}) GROUP BY p.code, p.name, c.name_en ORDER BY p.code, total_usd DESC`, totals: ['count', 'total_usd'] },
  project_income: { group: 'projects', title: 'Project Income',
    columns: [c('code', 'Code'), c('project', 'Project'), c('client', 'Client'), c('count', 'Receipts', 'number'), c('total_usd', 'Total (USD)', 'money')],
    sql: `SELECT p.code, p.name project, p.client, COUNT(i.id) count, ROUND(NVL(SUM(i.amount_usd),0),2) total_usd FROM projects p
            LEFT JOIN v_income_usd i ON i.project_id = p.id AND i.status='APPROVED' GROUP BY p.code, p.name, p.client ORDER BY p.code`, totals: ['count', 'total_usd'] },
  project_assignments: { group: 'projects', title: 'Employee & Equipment Assignments',
    columns: [c('code', 'Project'), c('kind', 'Type', 'badge'), c('item', 'Employee / Equipment'), c('role', 'Role / Type'), c('since', 'Since', 'date')],
    sql: `SELECT p.code, 'EMPLOYEE' kind, e.emp_code || ' ' || e.name_en item, a.site_role role, a.start_date since FROM project_assignments a
            JOIN projects p ON p.id = a.project_id JOIN employees e ON e.id = a.employee_id WHERE a.end_date IS NULL AND (:pm IS NULL OR p.id IN ${MINE})
          UNION ALL
          SELECT p.code, 'EQUIPMENT', v.code || ' ' || v.name, TO_NCHAR(v.vehicle_type), NULL FROM vehicles v JOIN projects p ON p.id = v.project_id
           WHERE (:pm IS NULL OR p.id IN ${MINE}) ORDER BY 1, 2, 3` },
  // ---- Crews & site ----
  crew_payouts: { group: 'crews', title: 'Crew Payouts (money handed out by foremen)', params: ['from', 'to'],
    columns: [c('pay_no', 'No.'), c('crew', 'Crew'), c('foreman', 'Foreman'), c('purpose', 'Purpose'), c('status', 'Status', 'badge'), c('currency', 'Cur'), c('total_amount', 'Total', 'money'),
      c('people', 'People', 'number'), c('handed', 'Handed', 'number'), c('approved_by', 'Approved by'), c('created_at', 'Asked', 'date')],
    sql: `SELECT x.pay_no, c.code || ' ' || c.name crew, f.name_en foreman, x.purpose, x.status, x.currency, x.total_amount,
                 (SELECT COUNT(*) FROM crew_payout_lines l WHERE l.payout_id = x.id) people, (SELECT COUNT(*) FROM crew_payout_lines l WHERE l.payout_id = x.id AND l.handed_at IS NOT NULL) handed,
                 du.full_name approved_by, CAST(x.created_at AS DATE) created_at
            FROM crew_payouts x JOIN crews c ON c.id = x.crew_id JOIN employees f ON f.id = x.foreman_id LEFT JOIN users du ON du.id = x.decided_by
           WHERE TRUNC(CAST(x.created_at AS DATE)) BETWEEN TO_DATE(:fr,'YYYY-MM-DD') AND TO_DATE(:to_,'YYYY-MM-DD') AND (:pm IS NULL OR c.project_id IN ${MINE})
           ORDER BY x.created_at DESC` },
  crew_attendance: { group: 'crews', title: 'Crew Attendance (month)', params: ['month'],
    columns: [c('crew', 'Crew'), c('emp_code', 'ID'), c('name_en', 'Name'), c('present', 'Days present', 'number'), c('half_days', 'Half days', 'number'), c('late', 'Late', 'number'),
      c('leave', 'Leave', 'number'), c('absent', 'Absent', 'number'), c('by_foreman', 'Recorded by foreman', 'number')],
    sql: `SELECT c.code || ' ' || c.name crew, e.emp_code, e.name_en,
                 COUNT(CASE WHEN a.status = 'PRESENT' THEN 1 END) present,
                 COUNT(CASE WHEN a.status = 'PRESENT' AND ((a.am_in IS NULL AND a.pm_in IS NOT NULL) OR (a.am_in IS NOT NULL AND a.pm_in IS NULL)) THEN 1 END) half_days,
                 COUNT(CASE WHEN a.is_late = 'Y' THEN 1 END) late, COUNT(CASE WHEN a.status = 'LEAVE' THEN 1 END) leave, COUNT(CASE WHEN a.status = 'ABSENT' THEN 1 END) absent,
                 COUNT(CASE WHEN a.method = 'CREW' THEN 1 END) by_foreman
            FROM crew_members m JOIN crews c ON c.id = m.crew_id JOIN employees e ON e.id = m.employee_id
            LEFT JOIN attendance a ON a.employee_id = e.id AND TO_CHAR(a.work_date,'YYYY-MM') = :mo
           WHERE c.status = 'ACTIVE' AND m.left_on IS NULL AND (:pm IS NULL OR c.project_id IN ${MINE})
           GROUP BY c.code, c.name, e.emp_code, e.name_en ORDER BY c.code, e.emp_code` },
  work_orders: { group: 'crews', title: 'Work Orders', params: ['from', 'to'],
    columns: [c('wo_no', 'No.'), c('crew', 'Crew'), c('project', 'Project'), c('title', 'Work'), c('location', 'Location'), c('priority', 'Priority', 'badge'), c('status', 'Status', 'badge'),
      c('progress', 'Progress %', 'number'), c('due_date', 'Due', 'date'), c('done_at', 'Done', 'date'), c('late', 'Late', 'flag')],
    sql: `SELECT w.wo_no, c.code || ' ' || c.name crew, p.code project, w.title, w.location, w.priority, w.status, w.progress, w.due_date, CAST(w.done_at AS DATE) done_at,
                 CASE WHEN w.due_date IS NOT NULL AND ((w.done_at IS NULL AND w.status NOT IN ('DONE','CANCELLED') AND w.due_date < TRUNC(SYSDATE)) OR CAST(w.done_at AS DATE) > w.due_date + 1) THEN 'Y' ELSE 'N' END late
            FROM work_orders w JOIN crews c ON c.id = w.crew_id LEFT JOIN projects p ON p.id = w.project_id
           WHERE TRUNC(CAST(w.created_at AS DATE)) BETWEEN TO_DATE(:fr,'YYYY-MM-DD') AND TO_DATE(:to_,'YYYY-MM-DD') AND (:pm IS NULL OR w.project_id IN ${MINE})
           ORDER BY w.created_at DESC` },
  safety_incidents: { group: 'crews', title: 'Safety Incidents', params: ['year'],
    columns: [c('inc_no', 'No.'), c('incident_date', 'Date', 'date'), c('project', 'Project'), c('crew', 'Crew'), c('inc_type', 'Type', 'badge'), c('severity', 'Severity', 'badge'),
      c('lost_days', 'Lost days', 'number'), c('status', 'Status', 'badge'), c('description', 'What happened')],
    totals: ['lost_days'],
    sql: `SELECT i.inc_no, i.incident_date, p.code project, c.code crew, i.inc_type, i.severity, i.lost_days, i.status, i.description
            FROM safety_incidents i LEFT JOIN projects p ON p.id = i.project_id LEFT JOIN crews c ON c.id = i.crew_id
           WHERE TO_CHAR(i.incident_date,'YYYY') = :yr AND (:pm IS NULL OR i.project_id IN ${MINE}) ORDER BY i.incident_date DESC` },
};

const GROUP_NEED = { employees: [['employees', 'view']], attendance: [['attendance', 'view']], payroll: [['payroll', 'view']],
  equipment: [['vehicles', 'view']], finance: [['expenses', 'view']], projects: [['projects', 'view']], crews: [['crews', 'view']] };
const NEED = {
  work_orders: [['workorders', 'view']], safety_incidents: [['safety', 'view']],
  employment_history: [['employees', 'salary']], document_expiry: [['documents', 'view']],
  loan_deductions: [['loans', 'view']], outstanding_loans: [['loans', 'view']], fuel_consumption: [['fuel', 'view']], fuel_by_project: [['fuel', 'view']],
  maintenance_history: [['maintenance', 'view']], equipment_costs: [['fuel', 'view'], ['maintenance', 'view']],
  income_report: [['income', 'view']], project_income: [['income', 'view']], cashbook: [['expenses', 'view'], ['income', 'view']],
  income_expense_summary: [['expenses', 'view'], ['income', 'view']], currency_report: [['expenses', 'view'], ['income', 'view']],
  project_expenses: [['projects', 'view'], ['expenses', 'view']], project_budget: [['projects', 'view'], ['expenses', 'view']],
};
const allowed = (key, def, role) => (NEED[key] || GROUP_NEED[def.group]).every(([m, a]) => can(role, m, a));

r.use(allow('reports', 'view'));
r.get('/', (req, res) => {
  res.json(Object.entries(REPORTS).filter(([key, d]) => allowed(key, d, req.user.role))
    .map(([key, d]) => ({ key, group: d.group, title: d.title, params: d.params || [] })));
});

r.get('/:key', ah(async (req, res) => {
  const def = REPORTS[req.params.key];
  if (!def) throw notFound('Unknown report');
  if (!allowed(req.params.key, def, req.user.role)) throw forbidden();
  if (req.query.export && !can(req.user.role, 'reports', 'export')) throw forbidden('You are not allowed to export reports');
  const today = todayKH();
  const binds = {};
  const sql = def.sql;
  const has = (n) => new RegExp(`:${n}\\b`).test(sql);
  if (has('mo')) binds.mo = /^\d{4}-\d{2}$/.test(req.query.month) ? req.query.month : today.slice(0, 7);
  if (has('yr')) binds.yr = /^\d{4}$/.test(req.query.year) ? req.query.year : today.slice(0, 4);
  if (has('dt')) binds.dt = /^\d{4}-\d{2}-\d{2}$/.test(req.query.date) ? req.query.date : today;
  if (has('fr')) binds.fr = /^\d{4}-\d{2}-\d{2}$/.test(req.query.from) ? req.query.from : `${today.slice(0, 7)}-01`;
  if (has('to_')) binds.to_ = /^\d{4}-\d{2}-\d{2}$/.test(req.query.to) ? req.query.to : today;
  if (has('status')) binds.status = req.query.status || null;
  if (has('pm')) binds.pm = req.user.ownOnly ? (req.user.employeeId || '-') : null;
  const rows = await query(sql, binds);
  const totals = def.totals ? Object.fromEntries(def.totals.map((k) => [k, Number(rows.reduce((s, x) => s.plus(x[k] || 0), D(0)).toFixed(2))])) : null;
  if (req.query.export) await audit(req, `EXPORT_${String(req.query.export).toUpperCase().slice(0, 6)}`, 'reports', req.params.key);
  res.json({ key: req.params.key, title: def.title, group: def.group, columns: def.columns, rows, totals, params: binds });
}));

export default r;
