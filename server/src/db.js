// PostgreSQL data layer (Supabase-compatible). The rest of the app was written for Oracle, so this module
// keeps the same tiny API (query / one / exec / tx + db.exec returning .outBinds/.rowsAffected) and translates
// each statement from the Oracle dialect to PostgreSQL on the way out:
//   • named binds  :name            -> positional  $1,$2…        (strings and ::casts are left alone)
//   • RETURNING col INTO :out       -> RETURNING col             (the value is handed back as result.outBinds.out[0])
//   • SYSTIMESTAMP / SYSDATE        -> now()
//   • NVL(a,b)                      -> COALESCE(a,b)
//   • TO_DATE(x,'…')                -> (x)::date
//   • TO_NUMBER(x)                  -> (x)::numeric
//   • TRUNC(d[, 'MM'|'YYYY'])       -> date_trunc('day'|'month'|'year', d)::date
//   • FROM dual                     -> removed
// A few statements with shapes that have no mechanical equivalent (MERGE, LISTAGG, ADD_MONTHS, LAST_DAY, NVL2,
// CONNECT BY, nested TRUNC, TO_TIMESTAMP) are written in PostgreSQL directly in the routes.
import pg from 'pg';
import 'dotenv/config';
import { openField } from './lib/fieldcrypt.js';

const { Pool, types } = pg;

// Match Oracle's old fetch handling: numbers come back as JS numbers, DATE as 'YYYY-MM-DD', TIMESTAMP(TZ) as ISO.
types.setTypeParser(1700, (v) => (v == null ? v : Number(v)));            // numeric
types.setTypeParser(20, (v) => (v == null ? v : Number(v)));             // int8 / bigint
types.setTypeParser(1082, (v) => v);                                      // date -> 'YYYY-MM-DD' string as-is
types.setTypeParser(1114, (v) => (v == null ? v : new Date(v.replace(' ', 'T') + 'Z').toISOString())); // timestamp
types.setTypeParser(1184, (v) => (v == null ? v : new Date(v).toISOString()));                          // timestamptz

// Kept for callers that still import these (no-ops now that Postgres speaks UTF-8 natively).
export function unicodeBinds(binds) { return binds; }
/** JSON for text columns: non-ASCII escaped as \uXXXX (harmless, kept for parity with the old CLOB handling). */
export const asciiJson = (v) => JSON.stringify(v).replace(/[\u007f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

// ---- Oracle -> PostgreSQL statement translation -------------------------------------------------------------
// Split a function's argument list on top-level commas (ignoring commas inside nested parens or strings).
function splitArgs(s) {
  const args = []; let depth = 0; let cur = ''; let q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "'") { q = !q; cur += c; continue; }
    if (!q) {
      if (c === '(') depth++;
      else if (c === ')') depth--;
      else if (c === ',' && depth === 0) { args.push(cur); cur = ''; continue; }
    }
    cur += c;
  }
  args.push(cur);
  return args.map((a) => a.trim());
}

// Rewrite every call to FN(…) via maker(args), matching balanced parens a regex cannot (e.g. nested calls).
function callBalanced(sql, fnName, maker) {
  const low = sql.toLowerCase();
  const tok = fnName.toLowerCase() + '(';
  let out = '';
  for (let i = 0; i < sql.length;) {
    if (low.startsWith(tok, i) && !/[a-z0-9_]/i.test(sql[i - 1] || '')) {
      let depth = 0; let k = i + fnName.length;
      for (; k < sql.length; k++) { if (sql[k] === '(') depth++; else if (sql[k] === ')' && --depth === 0) break; }
      const inner = sql.slice(i + fnName.length + 1, k);
      out += maker(splitArgs(inner).map((a) => callBalanced(a, fnName, maker))); // recurse for nested same-fn
      i = k + 1;
    } else { out += sql[i]; i++; }
  }
  return out;
}
const TRUNC_UNIT = { MM: 'month', YYYY: 'year' };

function rewrite(sql) {
  // Oracle functions whose argument list can itself hold parens/commas — handled before the regex pass.
  sql = callBalanced(sql, 'TO_NUMBER', (a) => `(${a[0]})::numeric`);
  sql = callBalanced(sql, 'TRUNC', (a) => `date_trunc('${(a[1] ? TRUNC_UNIT[a[1].replace(/'/g, '')] : null) || 'day'}', ${a[0]})::date`);
  sql = callBalanced(sql, 'LAST_DAY', (a) => `(date_trunc('month', ${a[0]}) + interval '1 month' - interval '1 day')::date`);
  sql = callBalanced(sql, 'ADD_MONTHS', (a) => `(${a[0]} + (${a[1]}) * interval '1 month')::date`);
  sql = callBalanced(sql, 'TO_NCHAR', (a) => `(${a[0]})::text`);
  sql = callBalanced(sql, 'NUMTODSINTERVAL', (a) => `((${a[0]})::numeric * interval '1 ${String(a[1] || 'SECOND').replace(/'/g, '').trim().toLowerCase()}')`);
  sql = callBalanced(sql, 'TO_TIMESTAMP_TZ', (a) => `to_timestamp(${a.join(', ')})`);
  sql = callBalanced(sql, 'NVL2', (a) => `(CASE WHEN (${a[0]}) IS NOT NULL THEN ${a[1]} ELSE ${a[2]} END)`);
  return sql
    // An interval-unit word (month, year, …) cannot be a bare column alias in PostgreSQL — insert AS.
    .replace(/\)\s+(year|month|day|hour|minute|second)\b/gi, ') AS $1')
    // FROM_TZ(TO_TIMESTAMP(x,'fmt'),'+07:00') -> to_timestamp(x,'fmt') (the session runs in Asia/Phnom_Penh)
    .replace(/\bFROM_TZ\s*\(\s*TO_TIMESTAMP\s*\(\s*([^,]+?)\s*,\s*('[^']*')\s*\)\s*,\s*'[^']*'\s*\)/gi, 'to_timestamp($1,$2)')
    .replace(/\bINTERVAL\s+'(\d+)'\s+(DAY|HOUR|MINUTE|SECOND|MONTH|YEAR)S?\b/gi, (_m, n, u) => `INTERVAL '${n} ${u.toLowerCase()}'`)
    // LISTAGG(expr, 'delim') WITHIN GROUP (ORDER BY key) -> string_agg(expr::text, 'delim' ORDER BY key)
    .replace(/\bLISTAGG\s*\(\s*(.+?)\s*,\s*('[^']*')\s*\)\s*WITHIN\s+GROUP\s*\(\s*ORDER\s+BY\s+([^)]+?)\s*\)/gi,
      'string_agg(($1)::text, $2 ORDER BY $3)')
    .replace(/\bSYSTIMESTAMP\b/gi, 'now()')
    .replace(/\bSYSDATE\b/gi, 'now()')
    .replace(/\bNVL\s*\(/gi, 'COALESCE(')
    .replace(/\bTO_DATE\s*\(\s*([^,()]+?)\s*,\s*('[^']*')\s*\)/gi, 'to_date($1, $2)')
    // Oracle locks by column (FOR UPDATE OF alias.col); PostgreSQL locks by relation (FOR UPDATE OF alias).
    .replace(/\bFOR\s+UPDATE\s+OF\s+(\w+)\.\w+/gi, 'FOR UPDATE OF $1')
    // sequence access: seq_name.NEXTVAL / seq_name.CURRVAL -> nextval('seq_name') / currval('seq_name')
    .replace(/\b(\w+)\s*\.\s*NEXTVAL\b/gi, "nextval('$1')")
    .replace(/\b(\w+)\s*\.\s*CURRVAL\b/gi, "currval('$1')")
    .replace(/\bFROM\s+dual\b/gi, '');
}

/** Unwrap an Oracle-style bind ({ val, type } / BLOB buffer / out-bind placeholder) to a plain value for pg. */
function resolveVal(v) {
  if (v === undefined || v === null) return null;
  if (Buffer.isBuffer(v)) return v;
  if (typeof v === 'object' && !(v instanceof Date)) {
    if ('val' in v) return v.val === undefined ? null : v.val; // { val, type } (NVARCHAR/BLOB/CLOB)
    return null; // { dir: BIND_OUT, … } placeholder — never referenced after RETURNING…INTO is stripped
  }
  return v;
}

// Oracle upsert: MERGE INTO t a USING (SELECT … FROM dual) x ON (a.k = x.k …)
//   WHEN MATCHED THEN UPDATE SET …  WHEN NOT MATCHED THEN INSERT (…) VALUES (…)
// -> INSERT INTO t (…) VALUES (…) ON CONFLICT (k…) DO UPDATE SET …
function mergeToUpsert(sql) {
  const m = sql.match(/^\s*MERGE\s+INTO\s+(\w+)\s+(\w+)\s+USING\s*\(\s*SELECT\s+([\s\S]+?)\s+FROM\s+dual\s*\)\s+(\w+)\s+ON\s*\(([\s\S]+?)\)\s+WHEN\s+MATCHED\s+THEN\s+UPDATE\s+SET\s+([\s\S]+?)\s+WHEN\s+NOT\s+MATCHED\s+THEN\s+INSERT\s*\(([\s\S]+?)\)\s+VALUES\s*\(([\s\S]+?)\)\s*$/i);
  if (!m) return sql;
  const [, table, talias, srcList, xalias, onCond, setList, insCols, insVals] = m;
  const src = {}; // source alias -> its expression, from the USING SELECT list
  for (const item of splitArgs(srcList)) { const p = item.split(/\s+/); const a = p.pop(); src[a] = p.join(' '); }
  const resolveX = (str) => str.replace(new RegExp('\\b' + xalias + '\\.(\\w+)\\b', 'g'), (mm, a) => (a in src ? src[a] : mm));
  const confCols = [];
  for (const part of onCond.split(/\bAND\b/i)) { const mm = part.match(new RegExp('\\b' + talias + '\\.(\\w+)\\s*=')); if (mm) confCols.push(mm[1]); }
  const setResolved = resolveX(setList).replace(new RegExp('\\b' + talias + '\\.', 'g'), '');
  return `INSERT INTO ${table} (${insCols.trim()}) VALUES (${resolveX(insVals)}) ON CONFLICT (${confCols.join(', ')}) DO UPDATE SET ${setResolved}`;
}

function translate(sql, binds = {}) {
  if (/^\s*MERGE\s+INTO/i.test(sql)) sql = mergeToUpsert(sql);
  const positional = Array.isArray(binds);
  let outTargets = null;
  let s = sql.replace(/\bRETURNING\b([\s\S]+?)\bINTO\b\s+((?::\w+\s*,?\s*)+)/i, (_m, cols, into) => {
    outTargets = (into.match(/:(\w+)/g) || []).map((x) => x.slice(1));
    return 'RETURNING' + cols;
  });
  s = rewrite(s);

  const values = [];
  let appearance = 0; // positional: node-oracledb maps array element N to the N-th placeholder in appearance order
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "'") { // copy a string literal verbatim ('' is an escaped quote)
      out += c;
      i++;
      while (i < s.length) {
        out += s[i];
        if (s[i] === "'") { if (s[i + 1] === "'") { out += s[i + 1]; i += 2; continue; } break; }
        i++;
      }
      continue;
    }
    if (c === ':' && s[i + 1] === ':') { out += '::'; i++; continue; } // a cast, not a bind
    if (positional && c === ':' && /[0-9]/.test(s[i + 1] || '')) {
      let j = i + 1;
      while (j < s.length && /[0-9]/.test(s[j])) j++;
      values.push(resolveVal(binds[appearance])); // by order of appearance, not by the :N label
      appearance++;
      out += '$' + values.length;
      i = j - 1;
      continue;
    }
    if (!positional && c === ':' && /[A-Za-z_]/.test(s[i + 1] || '')) {
      let j = i + 1;
      while (j < s.length && /[A-Za-z0-9_]/.test(s[j])) j++;
      const name = s.slice(i + 1, j);
      // Emit a fresh $N for every occurrence (no de-dup): PostgreSQL infers each parameter's type from its own
      // context, so a name used as both a varchar assignment and a text comparison does not clash.
      values.push(resolveVal(binds[name]));
      out += '$' + values.length;
      i = j - 1;
      continue;
    }
    out += c;
  }
  // A bind used only in `:x IS [NOT] NULL` has no type context in PostgreSQL ("could not determine data type");
  // cast it to text (harmless for a NULL test) so the parameter resolves.
  out = out.replace(/\$(\d+)\s+IS\s+(NOT\s+)?NULL\b/gi, '$$$1::text IS $2NULL');
  return { text: out, values, outTargets, positional };
}

function shape(res, outTargets, positional) {
  const o = { rows: res.rows, rowsAffected: res.rowCount };
  if (outTargets) {
    const row = res.rows[0] || {};
    const keys = Object.keys(row);
    o.outBinds = positional ? outTargets.map((_t, idx) => [row[keys[idx]]])
      : Object.fromEntries(outTargets.map((t, idx) => [t, [row[keys[idx]]]]));
  }
  return o;
}

const lowerKeys = (rows) => rows.map((r) => {
  const o = {};
  for (const k of Object.keys(r)) o[k.toLowerCase()] = openField(r[k]); // encrypted fields → plain text (lib/fieldcrypt.js)
  return o;
});

let pool;
export async function initPool() {
  const url = process.env.DATABASE_URL;
  const ssl = url && /supabase|sslmode=require|render\.com|neon\.tech/i.test(url) ? { rejectUnauthorized: false } : false;
  // idleTimeoutMillis: 0 → never drop a pooled connection for being idle. A cold reconnect to Supabase/EU costs
  // ~3 s, which makes the first action after any pause feel frozen; holding the connection keeps requests instant.
  // keepAlive keeps the TCP socket alive so the network doesn't quietly drop it.
  pool = url
    ? new Pool({ connectionString: url, ssl, max: Number(process.env.PG_POOL_MAX) || 8, idleTimeoutMillis: 0, keepAlive: true, allowExitOnIdle: false })
    : new Pool({
      host: process.env.PGHOST || '127.0.0.1',
      port: Number(process.env.PGPORT) || 5432,
      user: process.env.PGUSER || 'postgres',
      password: process.env.PGPASSWORD,
      database: process.env.PGDATABASE || 'rccms',
      max: 10,
      idleTimeoutMillis: 0,
      keepAlive: true,
    });
  // An idle pooled connection can still be closed from the server side; without a handler that error is
  // unhandled and crashes the process. Swallow it — the pool makes a fresh connection on the next query.
  pool.on('error', (e) => console.warn('[db] idle client error:', e.message));
  // Set the session time zone on every new connection. A startup `options` param is dropped by Supabase's
  // connection pooler, but a SET on connect persists for the life of the (session-mode) connection.
  pool.on('connect', (c) => { c.query("SET TIME ZONE 'Asia/Phnom_Penh'").catch(() => {}); });
  await pool.query('SELECT 1');
  // Keep one connection warm: a light ping every minute stops Supabase/the network from closing the idle
  // connection, so the first real request after a quiet spell is fast instead of paying the cold-start cost.
  if (!pool._warmTimer) {
    pool._warmTimer = setInterval(() => { pool?.query('SELECT 1').catch(() => {}); }, 60_000);
    pool._warmTimer.unref?.();
  }
  return pool;
}
export async function closePool() { if (pool) await pool.end(); }

/** Run fn(db) inside a transaction: commit on success, roll back on error. */
export async function tx(fn) {
  const client = await connectRetry();
  try {
    await client.query('BEGIN');
    const result = await fn(wrap(client));
    await client.query('COMMIT');
    return result;
  } catch (e) {
    try { await client.query('ROLLBACK'); } catch { /* ignore */ }
    throw e;
  } finally {
    client.release();
  }
}

// PostgreSQL error codes -> the Oracle numbers the routes still check (e.errorNum === 1 for a duplicate, …),
// so "already exists" / "in use" answers come back as clear 4xx messages instead of "Unexpected server error".
const PG_TO_ORA = { 23505: 1, 23502: 1400, 22001: 12899, 23514: 2290 };
function oraErr(e) {
  if (e && typeof e.code === 'string' && e.errorNum == null) {
    if (e.code === '23503') e.errorNum = /still referenced/i.test(`${e.detail || ''} ${e.message}`) ? 2292 : 2291;
    else if (PG_TO_ORA[e.code]) e.errorNum = PG_TO_ORA[e.code];
    else if (e.code === 'P0001') e.errorNum = 20000; // RAISE EXCEPTION in a trigger: show its own message
  }
  return e;
}
// The Supabase session pooler allows 15 clients in all. While Render swaps instances (old + new both connected)
// a request can briefly find none free: wait a moment and try again instead of failing the page.
const busyDb = (e) => /EMAXCONNSESSION|max clients reached|too many clients|remaining connection slots/i.test(e?.message || '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function run(c, text, values) {
  for (let attempt = 0; ; attempt++) {
    try { return await c.query(text, values); }
    catch (e) {
      if (c === pool && busyDb(e) && attempt < 4) { await sleep(250 * (attempt + 1)); continue; }
      throw oraErr(e);
    }
  }
}
async function connectRetry() {
  for (let attempt = 0; ; attempt++) {
    try { return await pool.connect(); }
    catch (e) { if (busyDb(e) && attempt < 4) { await sleep(250 * (attempt + 1)); continue; } throw e; }
  }
}

function wrap(client) {
  return {
    raw: client,
    async query(sql, binds = {}) {
      const { text, values } = translate(sql, binds);
      const r = await run(client, text, values);
      return lowerKeys(r.rows || []);
    },
    async one(sql, binds = {}) {
      return (await this.query(sql, binds))[0] || null;
    },
    async exec(sql, binds = {}) {
      const { text, values, outTargets, positional } = translate(sql, binds);
      return shape(await run(client, text, values), outTargets, positional);
    },
    // Oracle executeMany shim: run the same statement once per row of binds (object or array).
    async executeMany(sql, rows) {
      for (const row of rows) await this.exec(sql, row);
      return { rowsAffected: rows.length };
    },
  };
}

/** Auto-commit helpers for single statements. */
export async function query(sql, binds = {}) {
  const { text, values } = translate(sql, binds);
  const r = await run(pool, text, values);
  return lowerKeys(r.rows || []);
}
export async function one(sql, binds = {}) { return (await query(sql, binds))[0] || null; }
export async function exec(sql, binds = {}) {
  const { text, values, outTargets, positional } = translate(sql, binds);
  return shape(await run(pool, text, values), outTargets, positional);
}

// Oracle-constant shim: routes still pass these as bind types / out-bind directions; the translator interprets them.
export const oracledb = {
  STRING: 'STRING', NUMBER: 'NUMBER', DATE: 'DATE', BLOB: 'BLOB', CLOB: 'CLOB', NCLOB: 'NCLOB',
  DB_TYPE_NVARCHAR: 'NVARCHAR', DB_TYPE_VARCHAR: 'VARCHAR', BIND_OUT: 'BIND_OUT', BIND_IN: 'BIND_IN',
};
