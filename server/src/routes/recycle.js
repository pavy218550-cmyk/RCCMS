// Recycle bin (ធុងសំរាម): see what was deleted, ask for it back, and (Super Admin only) restore or refuse.
// Who sees what: the Super Admin and anyone with "audit.view" see every item; everyone else sees what they deleted
// or asked for. Snapshots never leave the server (only labels and sizes are listed).
import { Router } from 'express';
import { z } from 'zod';
import { query, one, tx } from '../db.js';
import { ah, parse, bad, forbidden, notFound, audit, notify } from '../lib/util.js';
import { can } from '../lib/permissions.js';
import { restoreSnapshot, clearConflicts } from '../lib/trash.js';

const r = Router();
const isSA = (req) => req.user.role === 'SUPER_ADMIN';
const seesAll = (req) => isSA(req) || can(req.user.role, 'audit', 'view');

const LIST = `
  SELECT b.id, b.table_name, b.record_id, b.label, b.bytes, b.deleted_at, b.delete_reason, b.status,
         b.requested_at, b.request_reason, b.decided_at, b.decision_note,
         b.deleted_by, du.full_name AS deleted_by_name, b.requested_by, ru.full_name AS requested_by_name, cu.full_name AS decided_by_name
    FROM recycle_bin b LEFT JOIN users du ON du.id = b.deleted_by LEFT JOIN users ru ON ru.id = b.requested_by LEFT JOIN users cu ON cu.id = b.decided_by`;

/** WHERE for the list: what the caller may see, then the filters (status, who deleted it, what kind, dates, text). */
function filters(req) {
  const where = [];
  const binds = {};
  if (!seesAll(req)) { where.push('(b.deleted_by = :me OR b.requested_by = :me)'); binds.me = req.user.id; }
  const q = req.query;
  if (q.status) { where.push('b.status = :s'); binds.s = String(q.status).toUpperCase().slice(0, 10); }
  if (q.user) { where.push(q.user === 'none' ? 'b.deleted_by IS NULL' : 'b.deleted_by = :du'); if (q.user !== 'none') binds.du = String(q.user).slice(0, 32); }
  if (q.type) { where.push('b.table_name = :tt'); binds.tt = String(q.type).toLowerCase().slice(0, 60); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(q.from || '')) { where.push("b.deleted_at >= TO_TIMESTAMP_TZ(:df || ' +07:00','YYYY-MM-DD TZH:TZM')"); binds.df = q.from; }
  if (/^\d{4}-\d{2}-\d{2}$/.test(q.to || '')) { where.push("b.deleted_at < TO_TIMESTAMP_TZ(:dt || ' +07:00','YYYY-MM-DD TZH:TZM') + INTERVAL '1' DAY"); binds.dt = q.to; }
  if (q.q) { where.push('UPPER(b.label) LIKE :lq'); binds.lq = `%${String(q.q).toUpperCase().slice(0, 60)}%`; }
  return { sql: where.length ? `WHERE ${where.join(' AND ')}` : '', binds };
}

r.get('/', ah(async (req, res) => {
  const f = filters(req);
  const rows = await query(`${LIST} ${f.sql} ORDER BY CASE b.status WHEN 'REQUESTED' THEN 0 ELSE 1 END, b.deleted_at DESC FETCH FIRST 500 ROWS ONLY`, f.binds);
  // Facets for the filters: who deleted things and which kinds, with counts (within what the caller may see).
  const own = seesAll(req) ? { sql: '', binds: {} } : { sql: 'WHERE (b.deleted_by = :me OR b.requested_by = :me)', binds: { me: req.user.id } };
  const [users, types] = await Promise.all([
    query(`SELECT b.deleted_by AS id, MAX(u.full_name) AS name, MAX(u.email) AS email, COUNT(*) AS n,
                  SUM(CASE WHEN b.status <> 'RESTORED' THEN 1 ELSE 0 END) AS open
             FROM recycle_bin b LEFT JOIN users u ON u.id = b.deleted_by ${own.sql} GROUP BY b.deleted_by ORDER BY n DESC`, own.binds),
    query(`SELECT b.table_name AS type, COUNT(*) AS n, SUM(CASE WHEN b.status <> 'RESTORED' THEN 1 ELSE 0 END) AS open
             FROM recycle_bin b ${own.sql} GROUP BY b.table_name ORDER BY n DESC`, own.binds),
  ]);
  res.json({ rows, canRestore: isSA(req), users, types });
}));

const reason = z.object({ reason: z.string().trim().min(3, 'Say why (at least 3 characters)').max(500) });

// Ask the Super Admin to bring an item back.
r.post('/:id/request', ah(async (req, res) => {
  const d = parse(reason, req.body);
  await tx(async (db) => {
    const b = await db.one('SELECT id, label, status, deleted_by FROM recycle_bin WHERE id = :id FOR UPDATE', { id: req.params.id });
    if (!b) throw notFound();
    if (!seesAll(req) && b.deleted_by !== req.user.id) throw forbidden();
    if (!['DELETED', 'REFUSED'].includes(b.status)) throw bad(b.status === 'REQUESTED' ? 'A restore was already requested' : 'This item was already restored');
    await db.exec(`UPDATE recycle_bin SET status = 'REQUESTED', requested_by = :u, requested_at = SYSTIMESTAMP, request_reason = :r,
                   decided_by = NULL, decided_at = NULL, decision_note = NULL WHERE id = :id`, { u: req.user.id, r: d.reason, id: b.id });
    await notify(db, { role: 'SUPER_ADMIN', title: `Restore requested: ${b.label}`.slice(0, 200), message: `${req.user.email}: ${d.reason}`, link: '/recycle-bin', severity: 'WARN' });
    await audit(req, 'RESTORE_REQUEST', 'recycle_bin', b.id, null, { label: b.label, reason: d.reason }, db);
  });
  res.json({ ok: true });
}));

/** Put one item's rows back exactly as they were (own transaction). Returns the number of rows. */
async function restoreOne(req, id, note, replace = false) {
  return tx(async (db) => {
    const b = await db.one('SELECT id, label, status, snapshot, requested_by, deleted_by FROM recycle_bin WHERE id = :id FOR UPDATE', { id });
    if (!b) throw notFound();
    if (b.status === 'RESTORED') throw bad('Already restored');
    let rows;
    const snap = JSON.parse(b.snapshot);
    try {
      if (replace) await clearConflicts(db, req, snap, b.label);
      rows = await restoreSnapshot(db, snap);
    }
    catch (e) {
      if (e.errorNum === 1) throw Object.assign(bad('A newer copy of this item exists now (it was made again after the delete). Restore it and move the newer copy to the recycle bin?'), { code: 'RESTORE_CONFLICT' });
      if (e.errorNum === 2291) throw bad('It cannot be restored: the record it belonged to no longer exists');
      throw e;
    }
    await db.exec(`UPDATE recycle_bin SET status = 'RESTORED', decided_by = :u, decided_at = SYSTIMESTAMP, decision_note = :n WHERE id = :id`, { u: req.user.id, n: note, id: b.id });
    const who = b.requested_by || b.deleted_by;
    if (who && who !== req.user.id) await notify(db, { userId: who, title: `Restored: ${b.label}`.slice(0, 200), message: note || 'The Super Admin restored it.', link: '/recycle-bin', severity: 'SUCCESS' });
    await audit(req, 'RESTORE', 'recycle_bin', b.id, null, { label: b.label, rows, note }, db);
    return rows;
  });
}

// Super Admin: put the rows back exactly as they were.
r.post('/:id/restore', ah(async (req, res) => {
  if (!isSA(req)) throw forbidden('Only the Super Admin can restore deleted data');
  const d = parse(z.object({ note: z.string().trim().max(500).optional(), replace: z.boolean().optional() }), req.body || {});
  res.json({ ok: true, rows: await restoreOne(req, req.params.id, d.note || null, !!d.replace) });
}));

// Super Admin: restore several items at once (e.g. everything one user deleted, or every deleted document).
// Oldest first, each in its own transaction, so one that cannot come back does not stop the others.
r.post('/restore-batch', ah(async (req, res) => {
  if (!isSA(req)) throw forbidden('Only the Super Admin can restore deleted data');
  const d = parse(z.object({ ids: z.array(z.string().regex(/^[A-F0-9]{32}$/i)).min(1).max(200), note: z.string().trim().max(500).optional(), replace: z.boolean().optional() }), req.body);
  const items = await query(`SELECT id FROM recycle_bin WHERE id IN (${d.ids.map((_, i) => `:i${i}`).join(',')}) AND status <> 'RESTORED' ORDER BY deleted_at`,
    Object.fromEntries(d.ids.map((x, i) => [`i${i}`, x])));
  const results = [];
  for (const it of items) {
    try { results.push({ id: it.id, ok: true, rows: await restoreOne(req, it.id, d.note || null, !!d.replace) }); }
    catch (e) { results.push({ id: it.id, ok: false, error: e.message }); }
  }
  res.json({ restored: results.filter((x) => x.ok).length, failed: results.filter((x) => !x.ok), skipped: d.ids.length - items.length });
}));

// Super Admin: refuse a request (the item stays in the bin and can be asked for again).
r.post('/:id/refuse', ah(async (req, res) => {
  if (!isSA(req)) throw forbidden('Only the Super Admin can decide restore requests');
  const d = parse(z.object({ note: z.string().trim().min(3, 'Say why').max(500) }), req.body);
  await tx(async (db) => {
    const b = await db.one('SELECT id, label, status, requested_by FROM recycle_bin WHERE id = :id FOR UPDATE', { id: req.params.id });
    if (!b) throw notFound();
    if (b.status !== 'REQUESTED') throw bad('There is no open request for this item');
    await db.exec(`UPDATE recycle_bin SET status = 'REFUSED', decided_by = :u, decided_at = SYSTIMESTAMP, decision_note = :n WHERE id = :id`, { u: req.user.id, n: d.note, id: b.id });
    if (b.requested_by) await notify(db, { userId: b.requested_by, title: `Restore refused: ${b.label}`.slice(0, 200), message: d.note, link: '/recycle-bin', severity: 'WARN' });
    await audit(req, 'RESTORE_REFUSE', 'recycle_bin', b.id, null, { label: b.label, note: d.note }, db);
  });
  res.json({ ok: true });
}));

export default r;
