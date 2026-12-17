import { Router } from 'express';
import { query, one, tx, oracledb } from '../db.js';
import { allow } from '../auth.js';
import { can } from './permissions.js';
import { ah, parse, notFound, audit, bad, forbidden } from './util.js';
import { sealRow } from './fieldcrypt.js';

const IDENT = /^[a-z_][a-z0-9_]*$/;

/**
 * Build a REST router for one table.
 * cfg: { module, table, select, search[], filters{}, orderBy, schema, dateCols[], scope(req),
 *        beforeCreate(db,data,req), afterCreate(db,id,data,req), beforeUpdate(db,data,old,req),
 *        afterUpdate(db,id,data,old,req), canEdit(old,req), extra(router) }
 */
export function crud(cfg) {
  const r = Router();
  const dateCols = new Set(cfg.dateCols || []);

  function buildWhere(req) {
    const where = [];
    const binds = {};
    if (cfg.scope) {
      const s = cfg.scope(req);
      if (s) { where.push(s.sql); Object.assign(binds, s.binds || {}); }
    }
    const q = (req.query.q || '').toString().trim().toLowerCase();
    if (q && cfg.search?.length) {
      binds.q = `%${q}%`;
      where.push('(' + cfg.search.map((c) => `LOWER(${c}) LIKE :q`).join(' OR ') + ')');
    }
    for (const [param, col] of Object.entries(cfg.filters || {})) {
      const v = req.query[param];
      if (v == null || v === '') continue;
      const key = `f_${param}`;
      // A function builds its own condition (e.g. "has this type"): (bindName) => sql using :bindName.
      if (typeof col === 'function') { binds[key] = String(v); where.push(col(key)); continue; }
      if (col.endsWith('>=') || col.endsWith('<=')) {
        binds[key] = String(v);
        where.push(`${col.slice(0, -2)} ${col.slice(-2)} TO_DATE(:${key}, 'YYYY-MM-DD')`);
      } else if (col.startsWith('month:')) {
        binds[key] = String(v);
        where.push(`TO_CHAR(${col.slice(6)}, 'YYYY-MM') = :${key}`);
      } else {
        binds[key] = String(v);
        where.push(`${col} = :${key}`);
      }
    }
    return { sql: where.length ? 'WHERE ' + where.join(' AND ') : '', binds };
  }

  r.get('/', allow(cfg.module, 'view'), ah(async (req, res) => {
    const { sql, binds } = buildWhere(req);
    if (req.query.export) {
      // Downloading a whole list is a separate permission and is always audited.
      if (!can(req.user.role, cfg.module, 'export')) throw forbidden('You are not allowed to export this list');
      await audit(req, `EXPORT_${String(req.query.export).toUpperCase().slice(0, 6)}`, cfg.table, null, null, { q: req.query.q || null });
    }
    const all = req.query.all === '1';
    const limit = all ? 5000 : Math.min(Math.max(parseInt(req.query.limit) || 15, 1), 200);
    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const base = `SELECT * FROM (${cfg.select}) q ${sql}`;
    const total = (await one(`SELECT COUNT(*) AS n FROM (${base})`, binds)).n;
    const sort = req.query.sort && IDENT.test(req.query.sort)
      ? `${req.query.sort} ${req.query.dir === 'asc' ? 'ASC' : 'DESC'} NULLS LAST` : cfg.orderBy;
    const rows = await query(`${base} ORDER BY ${sort} OFFSET :off ROWS FETCH NEXT :lim ROWS ONLY`,
      { ...binds, off: (page - 1) * limit, lim: limit });
    res.json({ rows: cfg.transform ? rows.map((x) => cfg.transform(x, req)) : rows, total: Number(total), page, limit });
  }));

  r.get('/:id', allow(cfg.module, 'view'), ah(async (req, res) => {
    const { sql, binds } = buildWhere({ ...req, query: {} });
    const row = await one(`SELECT * FROM (${cfg.select}) q ${sql ? sql + ' AND' : 'WHERE'} q.id = :id`, { ...binds, id: req.params.id });
    if (!row) throw notFound();
    res.json(cfg.transform ? cfg.transform(row, req) : row);
  }));

  if (cfg.extra) cfg.extra(r);

  if (cfg.schema) {
    r.post('/', allow(cfg.module, 'edit'), ah(async (req, res) => {
      let data = parse(cfg.schema, req.body);
      const id = await tx(async (db) => {
        if (cfg.beforeCreate) data = await cfg.beforeCreate(db, data, req);
        const cols = Object.keys(data).filter((k) => data[k] !== undefined);
        cols.forEach((c) => { if (!IDENT.test(c)) throw bad(`Bad column ${c}`); });
        const vals = cols.map((c) => (dateCols.has(c) ? `TO_DATE(:${c}, 'YYYY-MM-DD')` : `:${c}`));
        const binds = sealRow(cfg.table, Object.fromEntries(cols.map((c) => [c, data[c] === '' ? null : data[c]])));
        binds.out_id = { dir: oracledb.BIND_OUT, type: oracledb.STRING, maxSize: 32 };
        const result = await db.exec(
          `INSERT INTO ${cfg.table} (${cols.join(',')}) VALUES (${vals.join(',')}) RETURNING id INTO :out_id`, binds);
        const newId = result.outBinds.out_id[0];
        if (cfg.afterCreate) await cfg.afterCreate(db, newId, data, req);
        await audit(req, 'CREATE', cfg.table, newId, null, data, db);
        return newId;
      });
      const created = await one(`SELECT * FROM (${cfg.select}) q WHERE q.id = :id`, { id });
      res.status(201).json(created && cfg.transform ? cfg.transform(created, req) : created);
    }));

    r.put('/:id', allow(cfg.module, 'edit'), ah(async (req, res) => {
      let data = parse(cfg.updateSchema || cfg.schema.partial(), req.body);
      // A partial update changes only the fields that were sent: schema defaults (status ACTIVE, allowance 0…) must not
      // overwrite what is stored.
      if (!cfg.updateSchema) { const sent = new Set(Object.keys(req.body || {})); data = Object.fromEntries(Object.entries(data).filter(([k]) => sent.has(k))); }
      await tx(async (db) => {
        const old = await db.one(`SELECT * FROM ${cfg.table} WHERE id = :id FOR UPDATE`, { id: req.params.id });
        if (!old) throw notFound();
        if (cfg.scope) {
          const s = cfg.scope(req);
          if (s) {
            const ok = await db.one(`SELECT 1 AS ok FROM (${cfg.select}) q WHERE ${s.sql} AND q.id = :id`, { ...s.binds, id: req.params.id });
            if (!ok) throw forbidden();
          }
        }
        if (cfg.canEdit && !cfg.canEdit(old, req)) throw forbidden('This record can no longer be edited');
        if (cfg.beforeUpdate) data = await cfg.beforeUpdate(db, data, old, req);
        const cols = Object.keys(data).filter((k) => data[k] !== undefined);
        if (!cols.length) return;
        cols.forEach((c) => { if (!IDENT.test(c)) throw bad(`Bad column ${c}`); });
        const sets = cols.map((c) => (dateCols.has(c) ? `${c} = TO_DATE(:${c}, 'YYYY-MM-DD')` : `${c} = :${c}`));
        const binds = sealRow(cfg.table, Object.fromEntries(cols.map((c) => [c, data[c] === '' ? null : data[c]])));
        await db.exec(`UPDATE ${cfg.table} SET ${sets.join(', ')} WHERE id = :id`, { ...binds, id: req.params.id });
        if (cfg.afterUpdate) await cfg.afterUpdate(db, req.params.id, data, old, req);
        await audit(req, 'UPDATE', cfg.table, req.params.id, old, data, db);
      });
      const updated = await one(`SELECT * FROM (${cfg.select}) q WHERE q.id = :id`, { id: req.params.id });
      res.json(updated && cfg.transform ? cfg.transform(updated, req) : updated);
    }));
  }

  return r;
}
