import { z } from 'zod';
import { crud } from '../lib/crud.js';
import { allow } from '../auth.js';
import { tx } from '../db.js';
import { ah, parse, bad, forbidden, notFound, audit, nextNumber, currentRate, getSettings, myProjects } from '../lib/util.js';
import { date, id, optId, optText, positiveMoney, currency } from '../lib/schemas.js';

const METHODS = ['CASH', 'BANK', 'ABA', 'ACLEDA', 'WING', 'CHEQUE', 'OTHER'];

const expenseSchema = z.object({
  txn_date: date,
  category_id: id,
  description: z.string().trim().min(2).max(500),
  amount: positiveMoney,
  currency: currency.default('USD'),
  exchange_rate: z.coerce.number().positive().max(100000).optional(),
  payment_method: z.enum(METHODS).default('CASH'),
  vendor: optText(200),
  project_id: optId,
  vehicle_id: optId,
  crew_id: optId,
  receipt_doc_id: optId,
});

const EXP_SELECT = `
  SELECT e.*, c.code AS category_code, c.name_en AS category_name, c.name_km AS category_name_km, c.color AS category_color,
         p.name AS project_name, v.name AS vehicle_name, v.code AS vehicle_code, cr.code AS crew_code, cr.name AS crew_name,
         cu.full_name AS created_by_name, au.full_name AS approved_by_name,
         CASE WHEN e.currency='KHR' THEN ROUND(e.amount/e.exchange_rate,2) ELSE e.amount END AS amount_usd
    FROM expenses e JOIN expense_categories c ON c.id = e.category_id
    LEFT JOIN projects p ON p.id = e.project_id LEFT JOIN vehicles v ON v.id = e.vehicle_id LEFT JOIN crews cr ON cr.id = e.crew_id
    LEFT JOIN users cu ON cu.id = e.created_by LEFT JOIN users au ON au.id = e.approved_by`;

/** Shared approve/reject with segregation of duties (creator cannot approve unless configured). */
function approvalRoutes(r, { module, table, label }) {
  r.post('/:id/:decision', allow(module, 'approve'), ah(async (req, res, next) => {
    if (!['approve', 'reject'].includes(req.params.decision)) return next();
    const { reason } = parse(z.object({ reason: optText(300) }), req.body || {});
    const status = req.params.decision === 'approve' ? 'APPROVED' : 'REJECTED';
    const s = await getSettings();
    await tx(async (db) => {
      const row = await db.one(`SELECT * FROM ${table} WHERE id = :id FOR UPDATE`, { id: req.params.id });
      if (!row) throw notFound();
      if (row.status !== 'PENDING') throw bad(`Already ${row.status}`);
      if (row.created_by === req.user.id && s.allow_self_approval !== 'true') {
        throw forbidden(`You cannot approve a ${label} you created yourself`);
      }
      if (status === 'REJECTED' && !reason) throw bad('Please give a reason for rejection');
      const extra = table === 'expenses' ? ', reject_reason = :rr' : '';
      const binds = { s: status, u: req.user.id, id: row.id };
      if (extra) binds.rr = reason || null;
      await db.exec(`UPDATE ${table} SET status = :s, approved_by = :u, approved_at = SYSTIMESTAMP${extra} WHERE id = :id`, binds);
      await audit(req, `${label.toUpperCase()}_${status}`, table, row.id, { status: row.status }, { status, reason }, db);
    });
    res.json({ ok: true });
  }));
}

export const expenses = crud({
  module: 'expenses',
  table: 'expenses',
  select: EXP_SELECT,
  search: ['txn_no', 'description', 'vendor', 'project_name', 'category_name'],
  filters: { status: 'status', category_id: 'category_id', project_id: 'project_id', vehicle_id: 'vehicle_id', source: 'source',
    currency: 'currency', month: 'month:txn_date', from: 'txn_date>=', to: 'txn_date<=' },
  orderBy: 'txn_date DESC, txn_no DESC',
  schema: expenseSchema,
  dateCols: ['txn_date'],
  scope: (req) => (req.user.ownOnly
    ? { sql: `(project_id IN ${myProjects()} OR created_by = :me_uid)`, binds: { me: req.user.employeeId || '-', me_uid: req.user.id } }
    : null),
  async beforeCreate(db, data, req) {
    if (req.user.ownOnly && data.project_id) {
      const ok = await db.one(`SELECT 1 ok FROM dual WHERE :p IN ${myProjects()}`, { p: data.project_id, me: req.user.employeeId || '-' });
      if (!ok) throw forbidden('You can only record expenses for your own projects');
    }
    return { ...data, exchange_rate: data.exchange_rate || await currentRate(), source: 'MANUAL', status: 'PENDING',
      txn_no: await nextNumber(db, 'expenses', 'txn_no', `EXP-${data.txn_date.slice(0, 4)}-`), created_by: req.user.id };
  },
  canEdit: (old, req) => old.status === 'PENDING' && old.source === 'MANUAL' && (old.created_by === req.user.id || !req.user.ownOnly),
  extra(r) { approvalRoutes(r, { module: 'expenses', table: 'expenses', label: 'expense' }); },
});

const incomeSchema = z.object({
  income_date: date,
  project_id: optId,
  client: optText(200),
  description: z.string().trim().min(2).max(500),
  amount: positiveMoney,
  currency: currency.default('USD'),
  exchange_rate: z.coerce.number().positive().max(100000).optional(),
  payment_method: z.enum(METHODS).default('BANK'),
  document_id: optId,
});

export const income = crud({
  module: 'income',
  table: 'income_records',
  select: `SELECT i.*, p.name AS project_name, p.code AS project_code, cu.full_name AS created_by_name, au.full_name AS approved_by_name,
                  CASE WHEN i.currency='KHR' THEN ROUND(i.amount/i.exchange_rate,2) ELSE i.amount END AS amount_usd
             FROM income_records i LEFT JOIN projects p ON p.id = i.project_id
             LEFT JOIN users cu ON cu.id = i.created_by LEFT JOIN users au ON au.id = i.approved_by`,
  search: ['income_no', 'description', 'client', 'project_name'],
  filters: { status: 'status', project_id: 'project_id', month: 'month:income_date', from: 'income_date>=', to: 'income_date<=' },
  orderBy: 'income_date DESC, income_no DESC',
  schema: incomeSchema,
  dateCols: ['income_date'],
  async beforeCreate(db, data, req) {
    return { ...data, exchange_rate: data.exchange_rate || await currentRate(), status: 'PENDING',
      income_no: await nextNumber(db, 'income_records', 'income_no', `INC-${data.income_date.slice(0, 4)}-`, 4), created_by: req.user.id };
  },
  canEdit: (old) => old.status === 'PENDING',
  extra(r) { approvalRoutes(r, { module: 'income', table: 'income_records', label: 'income' }); },
});
