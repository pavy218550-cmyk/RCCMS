// Relationships between records ("connections"): for one employee / project / machine / customer, how many
// rows in other tables point at it, read from the database's own foreign keys — so a new table that links to
// projects shows up here by itself. Counts only, never the rows. Plus a read-only data-health check for the
// Super Admin: relationships, orphan links, and what the recycle bin is holding.
import { Router } from 'express';
import { query, one } from '../db.js';
import { ah, forbidden, notFound } from '../lib/util.js';
import { can } from '../lib/permissions.js';

const r = Router();

// Which records can be inspected, and the permission needed to see them.
const ENTITIES = { employees: 'employees', projects: 'projects', vehicles: 'vehicles', customers: 'customers' };
// Technical tables that would only be noise in a "connections" list.
const SKIP = new Set(['audit_logs', 'recycle_bin', 'notifications', 'sign_in_events', 'telegram_link_codes', 'user_telegram_codes', 'password_reset_codes', 'record_types']);

let fkCache = null; let fkAt = 0;
async function foreignKeys() {
  if (fkCache && Date.now() - fkAt < 10 * 60 * 1000) return fkCache;
  fkCache = await query(`
    SELECT cl.relname AS child, a.attname AS col, pc.relname AS parent, con.confdeltype AS rule
      FROM pg_constraint con
      JOIN pg_class cl ON cl.oid = con.conrelid
      JOIN pg_class pc ON pc.oid = con.confrelid
      JOIN pg_namespace n ON n.oid = cl.relnamespace AND n.nspname = 'public'
      JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = con.conkey[1]
     WHERE con.contype = 'f' AND array_length(con.conkey, 1) = 1
     ORDER BY cl.relname`);
  fkAt = Date.now();
  return fkCache;
}
const RULE = { a: 'keep', r: 'keep', c: 'cascade', n: 'set-null', d: 'default' };
const IDENT = /^[a-z_][a-z0-9_]*$/;

r.get('/health', ah(async (req, res) => {
  if (req.user.role !== 'SUPER_ADMIN' && !can(req.user.role, 'audit', 'view')) throw forbidden();
  const fks = await foreignKeys();
  const [tables, bin, guards] = await Promise.all([
    one(`SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`),
    query(`SELECT status, COUNT(*) AS n FROM recycle_bin GROUP BY status`),
    query(`SELECT DISTINCT event_object_table AS t FROM information_schema.triggers WHERE trigger_name IN ('trg_keep_core_record','trg_recycle_bin_keep','trg_no_delete_finance') ORDER BY 1`),
  ]);
  // Links stored without a database foreign key: check none point at a missing user.
  const orphanChecks = [
    ['job_applications', 'user_id', 'users'], ['employee_signatures', 'signer_user_id', 'users'], ['audit_logs', 'user_id', 'users'],
  ];
  const orphans = [];
  for (const [t, c, p] of orphanChecks) {
    const x = await one(`SELECT COUNT(*) AS n FROM ${t} x WHERE x.${c} IS NOT NULL AND NOT EXISTS (SELECT 1 FROM ${p} y WHERE y.id = x.${c})`).catch(() => null);
    if (x) orphans.push({ table: t, column: c, parent: p, count: Number(x.n) });
  }
  const rules = fks.reduce((a, f) => { const k = RULE[f.rule] || f.rule; a[k] = (a[k] || 0) + 1; return a; }, {});
  res.json({
    tables: Number(tables.n),
    relationships: fks.length,
    rules,
    cascades: fks.filter((f) => f.rule === 'c').map((f) => `${f.child}.${f.col} → ${f.parent}`),
    orphans,
    recycleBin: Object.fromEntries(bin.map((b) => [b.status, Number(b.n)])),
    guarded: guards.map((g) => g.t),
  });
}));

r.get('/:table/:id', ah(async (req, res) => {
  const { table, id } = req.params;
  const mod = ENTITIES[table];
  if (!mod) throw notFound();
  if (!can(req.user.role, mod, 'view')) throw forbidden();
  if (!(await one(`SELECT 1 AS ok FROM ${table} WHERE id = :id`, { id }))) throw notFound();
  const links = (await foreignKeys()).filter((f) => f.parent === table && !SKIP.has(f.child) && IDENT.test(f.child) && IDENT.test(f.col));
  const counts = await Promise.all(links.map(async (f) => {
    const x = await one(`SELECT COUNT(*) AS n FROM ${f.child} WHERE ${f.col} = :id`, { id }).catch(() => ({ n: 0 }));
    return { table: f.child, column: f.col, count: Number(x.n), rule: RULE[f.rule] || f.rule };
  }));
  // One table may link twice (e.g. two columns); merge by table.
  const merged = {};
  for (const c of counts) {
    if (!c.count) continue;
    merged[c.table] ||= { table: c.table, count: 0, rule: c.rule };
    merged[c.table].count += c.count;
  }
  res.json({ table, id, links: Object.values(merged).sort((a, b) => b.count - a.count) });
}));

export default r;
