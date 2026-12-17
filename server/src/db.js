import oracledb from 'oracledb';
import 'dotenv/config';
import { openField } from './lib/fieldcrypt.js';

oracledb.outFormat = oracledb.OUT_FORMAT_OBJECT;
oracledb.fetchAsString = [oracledb.CLOB, oracledb.NCLOB];

// Khmer needs Unicode. Text columns are NVARCHAR2 (see sql/03_unicode.sql) because the database character set
// may be a single-byte one such as WE8MSWIN1252. Strings bound as plain VARCHAR are converted to that character set
// and Khmer turns into "¿", so every non-ASCII string is bound as NVARCHAR instead.
const NON_ASCII = /[^\x00-\x7F]/;
const nv = (v) => (typeof v === 'string' && NON_ASCII.test(v) ? { val: v, type: oracledb.DB_TYPE_NVARCHAR } : v);
export function unicodeBinds(binds) {
  if (Array.isArray(binds)) return binds.map(nv);
  if (!binds || typeof binds !== 'object') return binds;
  const out = {};
  for (const k of Object.keys(binds)) out[k] = nv(binds[k]);
  return out;
}
/** JSON for CLOB columns: non-ASCII escaped as \uXXXX so it survives any database character set. */
export const asciiJson = (v) => JSON.stringify(v).replace(/[\u007f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
oracledb.fetchAsBuffer = [oracledb.BLOB];

const pad = (n) => String(n).padStart(2, '0');

// DATE -> 'YYYY-MM-DD', TIMESTAMP(TZ) -> ISO string, column names -> lower case
oracledb.fetchTypeHandler = (meta) => {
  const out = { converter: undefined };
  if (meta.dbType === oracledb.DB_TYPE_DATE) {
    out.converter = (v) => (v == null ? v : `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}`);
  } else if (meta.dbType === oracledb.DB_TYPE_TIMESTAMP_TZ || meta.dbType === oracledb.DB_TYPE_TIMESTAMP ||
             meta.dbType === oracledb.DB_TYPE_TIMESTAMP_LTZ) {
    out.converter = (v) => (v == null ? v : v.toISOString());
  }
  return out;
};

let pool;
export async function initPool() {
  pool = await oracledb.createPool({
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    connectString: process.env.DB_CONNECT,
    poolMin: 1,
    poolMax: 10,
  });
  return pool;
}
export async function closePool() { if (pool) await pool.close(5); }

const lowerKeys = (rows) => rows.map((r) => {
  const o = {};
  for (const k of Object.keys(r)) o[k.toLowerCase()] = openField(r[k]); // encrypted fields → plain text (lib/fieldcrypt.js)
  return o;
});

/** Run fn(conn) inside a transaction: commit on success, roll back on error. */
export async function tx(fn) {
  const conn = await pool.getConnection();
  try {
    const result = await fn(wrap(conn));
    await conn.commit();
    return result;
  } catch (e) {
    try { await conn.rollback(); } catch { /* ignore */ }
    throw e;
  } finally {
    await conn.close();
  }
}

function wrap(conn) {
  return {
    raw: conn,
    async query(sql, binds = {}) {
      const r = await conn.execute(sql, unicodeBinds(binds));
      return lowerKeys(r.rows || []);
    },
    async one(sql, binds = {}) {
      const rows = await this.query(sql, binds);
      return rows[0] || null;
    },
    async exec(sql, binds = {}, opts = {}) {
      return conn.execute(sql, unicodeBinds(binds), opts);
    },
  };
}

/** Auto-commit helpers for single statements. */
export async function query(sql, binds = {}) {
  const conn = await pool.getConnection();
  try { return lowerKeys((await conn.execute(sql, unicodeBinds(binds))).rows || []); }
  finally { await conn.close(); }
}
export async function one(sql, binds = {}) { return (await query(sql, binds))[0] || null; }
export async function exec(sql, binds = {}) {
  const conn = await pool.getConnection();
  try { return await conn.execute(sql, unicodeBinds(binds), { autoCommit: true }); }
  finally { await conn.close(); }
}

export { oracledb };
