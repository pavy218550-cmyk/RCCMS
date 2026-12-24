// Recycle bin (ធុងសំរាម): every delete in the app goes through trash(), which copies the rows into RECYCLE_BIN
// before removing them. The Super Admin can put them back exactly as they were (same ids, dates, files) with restore().
//
// A snapshot is { parts: [{ table, types: {col: ORACLE_TYPE}, rows: [...] }] } in restore order (parent first).
// Personal fields stay encrypted inside it (fieldcrypt.sealRow); BLOBs (already vault-encrypted files) are base64.
import { oracledb, asciiJson } from '../db.js';
import { sealRow } from './fieldcrypt.js';

const IDENT = /^[a-z][a-z0-9_]{0,59}$/;
const typeCache = new Map();

async function columnTypes(db, table) {
  if (!IDENT.test(table)) throw new Error(`Bad table ${table}`);
  if (!typeCache.has(table)) {
    const rows = await db.query(`SELECT LOWER(column_name) AS c, data_type AS t FROM information_schema.columns WHERE table_schema = 'public' AND table_name = LOWER(:t)`, { t: table });
    if (!rows.length) throw new Error(`Unknown table ${table}`);
    typeCache.set(table, Object.fromEntries(rows.map((r) => [r.c, r.t])));
  }
  return typeCache.get(table);
}

async function snapshot(db, { table, where, binds }) {
  const types = await columnTypes(db, table);
  const rows = (await db.query(`SELECT * FROM ${table} WHERE ${where}`, binds)).map((r) => {
    const o = sealRow(table, r); // values arrive decrypted: encrypt the personal fields again
    for (const [k, v] of Object.entries(o)) if (Buffer.isBuffer(v)) o[k] = { $b64: v.toString('base64') };
    return o;
  });
  return { table, types, rows };
}

/**
 * Move rows to the recycle bin and delete them, inside the caller's transaction.
 * @param db      transaction handle (tx)
 * @param req     request (for who deleted it)
 * @param main    { table, where, binds } — the item itself
 * @param o.children  [{ table, where, binds }] rows that belong to it (deleted first, restored after)
 * @param o.label     what people see in the bin, e.g. "Document: National ID – Sok Dara"
 * @returns the recycle bin id, or null when there was nothing to delete
 */
export async function trash(db, req, main, { children = [], label, reason = null, recordId = null } = {}) {
  const parts = [await snapshot(db, main)];
  if (!parts[0].rows.length) return null;
  for (const c of children) parts.push(await snapshot(db, c));
  const json = asciiJson({ v: 1, parts });
  const out = await db.exec(
    `INSERT INTO recycle_bin (table_name, record_id, label, snapshot, bytes, deleted_by, delete_reason)
     VALUES (:t, :r, :l, :s, :b, :u, :why) RETURNING id INTO :id`,
    { t: main.table, r: recordId ?? parts[0].rows[0].id ?? null, l: String(label || main.table).slice(0, 300), s: { val: json, type: oracledb.CLOB },
      b: json.length, u: req.user?.id || null, why: reason ? String(reason).slice(0, 500) : null, id: { dir: oracledb.BIND_OUT, type: oracledb.STRING, maxSize: 32 } });
  for (const c of [...children].reverse()) await db.exec(`DELETE FROM ${c.table} WHERE ${c.where}`, c.binds);
  await db.exec(`DELETE FROM ${main.table} WHERE ${main.where}`, main.binds);
  return out.outBinds.id[0];
}

/** Unique keys (primary key + unique indexes) of a table, as arrays of column names. */
async function uniqueKeys(db, table) {
  const rows = await db.query(
    `SELECT string_agg(a.attname, ',' ORDER BY k.ord) AS cols
       FROM pg_index i
       CROSS JOIN LATERAL unnest(i.indkey::int2[]) WITH ORDINALITY AS k(attnum, ord)
       JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.attnum
      WHERE i.indrelid = to_regclass('public.' || :t) AND i.indisunique AND i.indpred IS NULL AND i.indexprs IS NULL
      GROUP BY i.indexrelid`, { t: table });
  return rows.map((r) => String(r.cols).split(','));
}

/**
 * Before restoring "replacing the current one": move every row that now holds the same key (it was re-created
 * after the delete) to the recycle bin, so the old copy can come back and nothing is lost. Returns how many moved.
 */
export async function clearConflicts(db, req, snap, label) {
  let moved = 0;
  for (const p of snap.parts) {
    if (!IDENT.test(p.table)) throw new Error(`Bad table ${p.table}`);
    const keys = await uniqueKeys(db, p.table);
    for (const row of p.rows) {
      for (const cols of keys) {
        if (!cols.every((c) => IDENT.test(c) && row[c] != null && typeof row[c] !== 'object')) continue;
        const where = cols.map((c, i) => `${c} = :k${i}`).join(' AND ');
        const binds = Object.fromEntries(cols.map((c, i) => [`k${i}`, row[c]]));
        const id = await trash(db, req, { table: p.table, where, binds }, { label: `Replaced by restore: ${label}`, reason: 'Replaced when an older copy was restored from the recycle bin' });
        if (id) moved++;
      }
    }
  }
  return moved;
}

/** Put a snapshot's rows back (same ids). Throws if something with the same key exists again. */
export async function restoreSnapshot(db, snap) {
  let n = 0;
  for (const p of snap.parts) {
    if (!IDENT.test(p.table)) throw new Error(`Bad table ${p.table}`);
    for (const row of p.rows) {
      const cols = Object.keys(row).filter((c) => row[c] != null && IDENT.test(c) && p.types[c]);
      const binds = {};
      const vals = cols.map((c, i) => {
        const k = `v${i}`, t = String(p.types[c]).toLowerCase(), v = row[c];
        if (t === 'date') { binds[k] = v; return `TO_DATE(:${k},'YYYY-MM-DD')`; }                 // parser gives 'YYYY-MM-DD'
        if (t.startsWith('timestamp')) { binds[k] = String(v); return `:${k}::timestamptz`; }      // parser gives an ISO string
        if (t === 'bytea') { binds[k] = Buffer.from(v.$b64, 'base64'); return `:${k}`; }
        binds[k] = v; return `:${k}`;
      });
      await db.exec(`INSERT INTO ${p.table} (${cols.join(',')}) VALUES (${vals.join(',')})`, binds);
      n++;
    }
  }
  return n;
}
