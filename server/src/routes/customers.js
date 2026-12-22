// Customers (project owners / clients) and the "Types & categories" lists that classify them.
// Every list in TYPE_LISTS whose applies_to = 'customers' becomes a drop-down on the customer form and a count
// on the customer page by itself, so a new way of grouping customers needs no code — only a new list in the app.
import { Router } from 'express';
import { z } from 'zod';
import { crud } from '../lib/crud.js';
import { allow } from '../auth.js';
import { can } from '../lib/permissions.js';
import { query, one, tx } from '../db.js';
import { ah, parse, bad, forbidden, notFound, audit, nextNumber } from '../lib/util.js';
import { optText } from '../lib/schemas.js';
import { TYPE_TARGETS } from '../../../shared/modules.js';

const ENTITY = 'customers';

/** Lists (with their active items) that classify one kind of record. */
async function listsFor(db, entity) {
  const lists = await db.query(`SELECT list_key, name_en, name_km, required, is_system FROM type_lists WHERE applies_to = :e ORDER BY sort_order, name_en`, { e: entity });
  const items = await db.query(`SELECT i.id, i.list_key, i.code, i.name_en, i.name_km, i.color, i.active FROM type_items i
                                  JOIN type_lists l ON l.list_key = i.list_key WHERE l.applies_to = :e ORDER BY i.sort_order, i.name_en`, { e: entity });
  return lists.map((l) => ({ ...l, items: items.filter((i) => i.list_key === l.list_key) }));
}

/** Take the t_<list> fields out of a form, check them against the lists, and remember them for after the save. */
async function takeTypes(db, entity, data, { creating }) {
  const picked = {};
  for (const k of Object.keys(data)) if (k.startsWith('t_')) { picked[k.slice(2)] = data[k] || null; delete data[k]; }
  const lists = await listsFor(db, entity);
  for (const [key, itemId] of Object.entries(picked)) {
    const l = lists.find((x) => x.list_key === key);
    if (!l) throw bad(`Unknown list: ${key}`);
    if (itemId && !l.items.some((i) => i.id === itemId && i.active === 'Y')) throw bad(`Choose a valid ${l.name_en}`);
  }
  for (const l of lists) {
    if (l.required !== 'Y') continue;
    if ((creating && !picked[l.list_key]) || (l.list_key in picked && !picked[l.list_key])) throw bad(`${l.name_en} is required`);
  }
  return picked;
}
async function saveTypes(db, entity, recordId, picked) {
  for (const [key, itemId] of Object.entries(picked || {})) {
    await db.exec(`DELETE FROM record_types WHERE entity = :e AND record_id = :r AND list_key = :k`, { e: entity, r: recordId, k: key });
    if (itemId) await db.exec(`INSERT INTO record_types (entity, record_id, list_key, item_id) VALUES (:e, :r, :k, :i)`, { e: entity, r: recordId, k: key, i: itemId });
  }
}

// ---------- Customers ----------
const base = {
  name: z.string().trim().min(2).max(200),
  name_km: optText(200),
  contact_person: optText(120),
  phone: optText(40),
  email: z.string().trim().email().max(120).optional().nullable().or(z.literal('')),
  address: optText(300),
  province: optText(80),
  tax_id: optText(40),
  note: optText(1000),
  status: z.enum(['ACTIVE', 'INACTIVE']).default('ACTIVE'),
};
const schema = z.object(base).passthrough();
const updateSchema = z.object(base).partial().passthrough();

const SELECT = `
  SELECT c.*,
         (SELECT LISTAGG(rt.list_key || ':' || rt.item_id, ',') WITHIN GROUP (ORDER BY rt.list_key)
            FROM record_types rt WHERE rt.entity = 'customers' AND rt.record_id = c.id) AS types_csv,
         (SELECT COUNT(*) FROM projects p WHERE p.customer_id = c.id) AS project_count,
         (SELECT COUNT(*) FROM projects p WHERE p.customer_id = c.id AND p.status = 'ACTIVE') AS active_projects,
         (SELECT NVL(SUM(CASE WHEN p.currency = 'KHR' THEN 0 ELSE p.budget END), 0) FROM projects p WHERE p.customer_id = c.id) AS budget_usd,
         (SELECT NVL(SUM(CASE WHEN i.currency = 'KHR' THEN i.amount / i.exchange_rate ELSE i.amount END), 0)
            FROM income_records i JOIN projects p ON p.id = i.project_id WHERE p.customer_id = c.id) AS income_usd
    FROM customers c`;

export const customers = crud({
  module: 'customers',
  table: 'customers',
  select: SELECT,
  search: ['customer_no', 'name', 'name_km', 'contact_person', 'phone', 'email', 'province'],
  filters: {
    status: 'status', province: 'province',
    // ?type=<item id>: customers that have this type in any list.
    type: (k) => `EXISTS (SELECT 1 FROM record_types rt WHERE rt.entity = 'customers' AND rt.record_id = q.id AND rt.item_id = :${k})`,
  },
  orderBy: 'name',
  schema,
  updateSchema,
  transform: (row, req) => {
    const out = { ...row };
    for (const pair of String(row.types_csv || '').split(',').filter(Boolean)) { const [k, v] = pair.split(':'); out[`t_${k}`] = v; }
    delete out.types_csv;
    if (!can(req.user.role, 'income', 'view')) delete out.income_usd; // money totals only for those who see income
    return out;
  },
  async beforeCreate(db, data, req) {
    req.pickedTypes = await takeTypes(db, ENTITY, data, { creating: true });
    return { ...data, email: data.email || null, customer_no: await nextNumber(db, 'customers', 'customer_no', 'CUS-', 4), created_by: req.user.id };
  },
  async afterCreate(db, cid, data, req) { await saveTypes(db, ENTITY, cid, req.pickedTypes); },
  async beforeUpdate(db, data, old, req) {
    req.pickedTypes = await takeTypes(db, ENTITY, data, { creating: false });
    if ('email' in data) data.email = data.email || null;
    // Only the type fields changed: keep one harmless column so the update has something to write.
    if (!Object.keys(data).length) data.status = old.status;
    return data;
  },
  async afterUpdate(db, cid, data, old, req) {
    await saveTypes(db, ENTITY, cid, req.pickedTypes);
    if (data.name && data.name !== old.name) await db.exec('UPDATE projects SET client = :n WHERE customer_id = :c', { n: String(data.name).slice(0, 200), c: cid });
  },
});

/** Counts for the customer page: how many customers of each type, in every list. */
export const customerSummary = Router();
customerSummary.get('/', allow('customers'), ah(async (req, res) => {
  // All four reads run at once (one network round instead of four in a row — much faster on a remote DB).
  const [listRows, itemRows, counts, tot] = await Promise.all([
    query(`SELECT list_key, name_en, name_km, required, is_system FROM type_lists WHERE applies_to = :e ORDER BY sort_order, name_en`, { e: ENTITY }),
    query(`SELECT i.id, i.list_key, i.code, i.name_en, i.name_km, i.color, i.active FROM type_items i
             JOIN type_lists l ON l.list_key = i.list_key WHERE l.applies_to = :e ORDER BY i.sort_order, i.name_en`, { e: ENTITY }),
    query(`SELECT rt.item_id, COUNT(*) n, SUM(CASE WHEN c.status = 'ACTIVE' THEN 1 ELSE 0 END) active
             FROM record_types rt JOIN customers c ON c.id = rt.record_id
            WHERE rt.entity = 'customers' GROUP BY rt.item_id`),
    one(`SELECT (SELECT COUNT(*) FROM customers) n, (SELECT COUNT(*) FROM customers WHERE status = 'ACTIVE') active,
                (SELECT COUNT(*) FROM projects WHERE customer_id IS NOT NULL) linked_projects,
                (SELECT COUNT(*) FROM projects WHERE customer_id IS NULL) unlinked_projects
           FROM dual`),
  ]);
  const lists = listRows.map((l) => ({ ...l, items: itemRows.filter((i) => i.list_key === l.list_key) }));
  const by = Object.fromEntries(counts.map((c) => [c.item_id, c]));
  res.json({
    total: Number(tot.n), active: Number(tot.active || 0),
    linked_projects: Number(tot.linked_projects), unlinked_projects: Number(tot.unlinked_projects),
    lists: lists.map((l) => {
      const items = l.items.map((i) => ({ ...i, count: Number(by[i.id]?.n || 0), active_count: Number(by[i.id]?.active || 0) }));
      return { ...l, items, unset: Number(tot.n) - items.reduce((s, i) => s + i.count, 0) };
    }),
  });
}));

// ---------- Types & categories ----------
export const types = Router();
const canManageList = (req, appliesTo) => can(req.user.role, 'settings', 'edit') || can(req.user.role, TYPE_TARGETS[appliesTo]?.module || 'settings', 'edit');
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Colour must look like #2563eb');
const slug = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 28);

// Everyone signed in may read the lists (they label records); counts of use come with them.
types.get('/', ah(async (req, res) => {
  const where = req.query.applies_to ? 'WHERE l.applies_to = :a' : '';
  const lists = await query(`SELECT l.* FROM type_lists l ${where} ORDER BY l.applies_to, l.sort_order, l.name_en`, req.query.applies_to ? { a: String(req.query.applies_to) } : {});
  const items = await query(`SELECT i.*, (SELECT COUNT(*) FROM record_types rt WHERE rt.item_id = i.id) used FROM type_items i ORDER BY i.sort_order, i.name_en`);
  res.json({
    targets: TYPE_TARGETS,
    lists: lists.map((l) => ({ ...l, can_manage: canManageList(req, l.applies_to), items: items.filter((i) => i.list_key === l.list_key).map((i) => ({ ...i, used: Number(i.used) })) })),
    can_create: can(req.user.role, 'settings', 'edit'),
  });
}));

// A new list: only those who may change settings (Super Admin by default).
types.post('/', allow('settings', 'edit'), ah(async (req, res) => {
  const d = parse(z.object({ name_en: z.string().trim().min(2).max(100), name_km: optText(100), applies_to: z.string(), required: z.boolean().default(false) }), req.body);
  if (!TYPE_TARGETS[d.applies_to]) throw bad('Unknown kind of record');
  const key = slug(d.name_en);
  if (key.length < 2) throw bad('Give the list an English name made of letters');
  await tx(async (db) => {
    if (await db.one('SELECT 1 ok FROM type_lists WHERE list_key = :k', { k: key })) throw bad('A list with this name already exists');
    const n = (await db.one('SELECT NVL(MAX(sort_order), 0) + 1 n FROM type_lists WHERE applies_to = :a', { a: d.applies_to })).n;
    await db.exec(`INSERT INTO type_lists (list_key, applies_to, name_en, name_km, required, sort_order) VALUES (:k, :a, :en, :km, :r, :n)`,
      { k: key, a: d.applies_to, en: d.name_en, km: d.name_km || null, r: d.required ? 'Y' : 'N', n });
    await audit(req, 'TYPE_LIST_CREATE', 'type_lists', key, null, d, db);
  });
  res.status(201).json({ ok: true, list_key: key });
}));

types.put('/:key', ah(async (req, res) => {
  const d = parse(z.object({ name_en: z.string().trim().min(2).max(100).optional(), name_km: optText(100), required: z.boolean().optional() }), req.body);
  await tx(async (db) => {
    const l = await db.one('SELECT * FROM type_lists WHERE list_key = :k FOR UPDATE', { k: req.params.key });
    if (!l) throw notFound();
    if (!canManageList(req, l.applies_to)) throw forbidden('You cannot change this list');
    await db.exec(`UPDATE type_lists SET name_en = NVL(:en, name_en), name_km = CASE WHEN :setkm = 1 THEN :km ELSE name_km END,
                   required = NVL(:r, required) WHERE list_key = :k`,
    { en: d.name_en || null, setkm: 'name_km' in d ? 1 : 0, km: d.name_km || null, r: d.required == null ? null : (d.required ? 'Y' : 'N'), k: l.list_key });
    await audit(req, 'TYPE_LIST_UPDATE', 'type_lists', l.list_key, { name_en: l.name_en, required: l.required }, d, db);
  });
  res.json({ ok: true });
}));

types.delete('/:key', allow('settings', 'edit'), ah(async (req, res) => {
  await tx(async (db) => {
    const l = await db.one('SELECT * FROM type_lists WHERE list_key = :k FOR UPDATE', { k: req.params.key });
    if (!l) throw notFound();
    if (l.is_system === 'Y') throw bad('This list is built in; rename it or hide its items instead');
    const used = (await db.one('SELECT COUNT(*) n FROM record_types WHERE list_key = :k', { k: l.list_key })).n;
    if (Number(used)) throw bad(`${used} record(s) use this list; clear them first or keep the list`);
    await db.exec('DELETE FROM type_lists WHERE list_key = :k', { k: l.list_key });
    await audit(req, 'TYPE_LIST_DELETE', 'type_lists', l.list_key, l, null, db);
  });
  res.json({ ok: true });
}));

const itemSchema = z.object({ name_en: z.string().trim().min(1).max(100), name_km: optText(100), color: color.default('#64748b') });
types.post('/:key/items', ah(async (req, res) => {
  const d = parse(itemSchema, req.body);
  let created;
  await tx(async (db) => {
    const l = await db.one('SELECT * FROM type_lists WHERE list_key = :k', { k: req.params.key });
    if (!l) throw notFound();
    if (!canManageList(req, l.applies_to)) throw forbidden('You cannot change this list');
    const code = (slug(d.name_en).toUpperCase() || 'ITEM').slice(0, 24);
    const taken = (await db.query('SELECT code FROM type_items WHERE list_key = :k', { k: l.list_key })).map((x) => x.code);
    let c = code; for (let i = 2; taken.includes(c); i += 1) c = `${code.slice(0, 22)}_${i}`;
    const n = (await db.one('SELECT NVL(MAX(sort_order), 0) + 1 n FROM type_items WHERE list_key = :k', { k: l.list_key })).n;
    await db.exec(`INSERT INTO type_items (list_key, code, name_en, name_km, color, sort_order) VALUES (:k, :c, :en, :km, :col, :n)`,
      { k: l.list_key, c, en: d.name_en, km: d.name_km || null, col: d.color, n });
    created = c;
    await audit(req, 'TYPE_ITEM_CREATE', 'type_items', `${l.list_key}:${c}`, null, d, db);
  });
  res.status(201).json({ ok: true, code: created });
}));

types.put('/items/:id', ah(async (req, res) => {
  const d = parse(itemSchema.partial().extend({ active: z.boolean().optional(), sort_order: z.coerce.number().int().min(0).max(9999).optional() }), req.body);
  await tx(async (db) => {
    const it = await db.one('SELECT i.*, l.applies_to FROM type_items i JOIN type_lists l ON l.list_key = i.list_key WHERE i.id = :id', { id: req.params.id });
    if (!it) throw notFound();
    if (!canManageList(req, it.applies_to)) throw forbidden('You cannot change this list');
    await db.exec(`UPDATE type_items SET name_en = NVL(:en, name_en), name_km = CASE WHEN :setkm = 1 THEN :km ELSE name_km END,
                   color = NVL(:col, color), active = NVL(:act, active), sort_order = NVL(:so, sort_order) WHERE id = :id`,
    { en: d.name_en || null, setkm: 'name_km' in d ? 1 : 0, km: d.name_km || null, col: d.color || null,
      act: d.active == null ? null : (d.active ? 'Y' : 'N'), so: d.sort_order ?? null, id: it.id });
    await audit(req, 'TYPE_ITEM_UPDATE', 'type_items', it.id, { name_en: it.name_en, color: it.color, active: it.active }, d, db);
  });
  res.json({ ok: true });
}));

// Remove an item nobody uses; one in use is only hidden (records keep it).
types.delete('/items/:id', ah(async (req, res) => {
  let hidden = false;
  await tx(async (db) => {
    const it = await db.one('SELECT i.*, l.applies_to FROM type_items i JOIN type_lists l ON l.list_key = i.list_key WHERE i.id = :id', { id: req.params.id });
    if (!it) throw notFound();
    if (!canManageList(req, it.applies_to)) throw forbidden('You cannot change this list');
    const used = Number((await db.one('SELECT COUNT(*) n FROM record_types WHERE item_id = :id', { id: it.id })).n);
    if (used) { await db.exec(`UPDATE type_items SET active = 'N' WHERE id = :id`, { id: it.id }); hidden = true; }
    else await db.exec('DELETE FROM type_items WHERE id = :id', { id: it.id });
    await audit(req, hidden ? 'TYPE_ITEM_HIDE' : 'TYPE_ITEM_DELETE', 'type_items', it.id, it, null, db);
  });
  res.json({ ok: true, hidden });
}));
