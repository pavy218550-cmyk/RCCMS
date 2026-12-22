// Build the PostgreSQL (Supabase) schema from the Oracle migration files, translating each statement on the fly.
// Usage: node scripts/pg_migrate.js
// PL/SQL blocks (triggers, constraint swaps, data back-fills) are skipped here and re-created in PostgreSQL form
// by sql_pg/supplement.sql, which runs last.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import 'dotenv/config';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'sql');
const pgDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'sql_pg');
const SKIP_FILES = new Set(['00_drop_all.sql', '03_unicode.sql', '15_field_encryption.sql']);

// ---- split a file into statements, tagging Oracle PL/SQL blocks (which end on a line that is just "/") ----
export function splitStatements(text) {
  const out = [];
  let buf = [];
  let plsql = false;
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim();
    if (!buf.length && (t === '' || t.startsWith('--') || /^(SET|WHENEVER|EXIT|PROMPT)\b/i.test(t))) continue;
    if (!buf.length && /^(CREATE\s+(OR\s+REPLACE\s+)?(TRIGGER|PROCEDURE|FUNCTION|PACKAGE)|BEGIN|DECLARE)\b/i.test(t)) plsql = true;
    if (plsql) {
      if (t === '/') { out.push({ sql: buf.join('\n'), plsql: true }); buf = []; plsql = false; } else buf.push(line);
    } else {
      buf.push(line);
      if (t.endsWith(';')) { out.push({ sql: buf.join('\n').replace(/;\s*$/, ''), plsql: false }); buf = []; }
    }
  }
  if (buf.length) out.push({ sql: buf.join('\n').replace(/;\s*$/, ''), plsql });
  return out.filter((s) => s.sql.trim());
}

// decode Oracle UNISTR('...\XXXX...') to a plain UTF-8 single-quoted literal
function decodeUnistr(sql) {
  return sql.replace(/UNISTR\(\s*'((?:[^']|'')*)'\s*\)/gi, (_m, body) => {
    const decoded = body.replace(/\\([0-9A-Fa-f]{4})/g, (_x, h) => String.fromCharCode(parseInt(h, 16)));
    return "'" + decoded + "'";
  });
}

// split a parenthesised, comma-separated list at top level (for ALTER ... ADD ( a, b, c ))
function splitTopLevel(s) {
  const parts = [];
  let depth = 0; let cur = ''; let inStr = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inStr) { cur += c; if (c === "'") { if (s[i + 1] === "'") { cur += s[++i]; } else inStr = false; } continue; }
    if (c === "'") { inStr = true; cur += c; continue; }
    if (c === '(') depth++;
    if (c === ')') depth--;
    if (c === ',' && depth === 0) { parts.push(cur); cur = ''; continue; }
    cur += c;
  }
  if (cur.trim()) parts.push(cur);
  return parts;
}

function mapTypes(s) {
  return s
    .replace(/\bVARCHAR2\s*\(\s*(\d+)\s*(CHAR|BYTE)?\s*\)/gi, 'varchar($1)')
    .replace(/\bNVARCHAR2\s*\(\s*(\d+)\s*\)/gi, 'varchar($1)')
    .replace(/\bNUMBER\s*\(\s*(\d+)\s*,\s*(\d+)\s*\)/gi, 'numeric($1,$2)')
    .replace(/\bNUMBER\s*\(\s*(\d+)\s*\)/gi, 'numeric($1)')
    .replace(/\bNUMBER\b/gi, 'numeric')
    .replace(/\bNCLOB\b/gi, 'text')
    .replace(/\bCLOB\b/gi, 'text')
    .replace(/\bBLOB\b/gi, 'bytea')
    .replace(/\bTIMESTAMP\s+WITH\s+TIME\s+ZONE\b/gi, 'timestamptz');
}

function mapFns(s) {
  return s
    .replace(/\bRAWTOHEX\s*\(\s*SYS_GUID\s*\(\s*\)\s*\)/gi, "replace(gen_random_uuid()::text,'-','')")
    .replace(/\bTRUNC\s*\(\s*([^,()]+?)\s*,\s*'MM'\s*\)/gi, "date_trunc('month', $1)::date")
    .replace(/\bTRUNC\s*\(\s*([^,()]+?)\s*,\s*'YYYY'\s*\)/gi, "date_trunc('year', $1)::date")
    .replace(/\bTRUNC\s*\(\s*([^,()]+?)\s*,\s*'[^']*'\s*\)/gi, "date_trunc('day', $1)::date")
    .replace(/\bTRUNC\s*\(\s*([^,()]+?)\s*\)/gi, "date_trunc('day', $1)::date")
    .replace(/\bSYSTIMESTAMP\b/gi, 'now()')
    .replace(/\bSYSDATE\b/gi, 'now()')
    .replace(/\bNVL\s*\(/gi, 'COALESCE(')
    .replace(/\bTO_NUMBER\s*\(\s*([^,()]+?)\s*\)/gi, '($1)::numeric')
    .replace(/\bTO_DATE\s*\(\s*([^,()]+?)\s*,\s*'[^']*'\s*\)/gi, '($1)::date')
    .replace(/\bCHECK\s*\(\s*\w+\s+IS\s+JSON\s*\)/gi, 'CHECK (true)')
    .replace(/\bCREATE\s+SEQUENCE\s+(\w+)\s+START\s+WITH\s+(\d+)(\s+NOCACHE)?/gi, 'CREATE SEQUENCE $1 START $2')
    .replace(/\b(\w+)\.NEXTVAL\b/gi, "nextval('$1')")
    .replace(/\b(\w+)\.CURRVAL\b/gi, "currval('$1')")
    // expression indexes need an extra pair of parentheses in PostgreSQL
    .replace(/(CREATE\s+(?:UNIQUE\s+)?INDEX\s+\w+\s+ON\s+\w+)\s*\(\s*(CASE[\s\S]+?END)\s*\)/gi, '$1 (($2))')
    // DROP TABLE t CASCADE CONSTRAINTS PURGE  ->  DROP TABLE IF EXISTS t CASCADE
    .replace(/\bDROP\s+TABLE\s+(\w+)\s+CASCADE\s+CONSTRAINTS(\s+PURGE)?/gi, 'DROP TABLE IF EXISTS $1 CASCADE')
    .replace(/\bDROP\s+TABLE\s+(?!IF\s+EXISTS)(\w+)/gi, 'DROP TABLE IF EXISTS $1')
    .replace(/\bCASCADE\s+CONSTRAINTS\b/gi, 'CASCADE');
}

function translateAlterAdd(sql) {
  const m = sql.match(/^(\s*ALTER\s+TABLE\s+\w+)\s+ADD\s*\(([\s\S]+)\)\s*$/i);
  if (!m) return null;
  const items = splitTopLevel(m[2]).map((it) => {
    const t = it.trim();
    return /^CONSTRAINT\b/i.test(t) ? `ADD ${t}` : `ADD COLUMN ${t}`;
  });
  return `${m[1]} ${items.join(', ')}`;
}

function translateModify(sql) {
  const m = sql.match(/^(\s*ALTER\s+TABLE\s+\w+)\s+MODIFY\s*\(([\s\S]+)\)\s*$/i);
  if (!m) return null;
  const head = m[1];
  const spec = m[2].trim();
  const col = spec.match(/^(\w+)/)[1];
  const rest = spec.slice(col.length).trim();
  const acts = [];
  let r = rest;
  const def = r.match(/DEFAULT\s+(.+?)(\s+NOT\s+NULL|\s+NULL|$)/i);
  if (def) { acts.push(`ALTER COLUMN ${col} SET DEFAULT ${def[1].trim()}`); r = r.replace(def[1], ''); }
  const typeMatch = r.match(/^\s*(varchar\(\d+\)|numeric(\(\d+(,\d+)?\))?|text|bytea|date|timestamptz|char\(\d+\))/i);
  if (typeMatch) acts.push(`ALTER COLUMN ${col} TYPE ${typeMatch[1]}`);
  if (/\bNOT\s+NULL\b/i.test(r)) acts.push(`ALTER COLUMN ${col} SET NOT NULL`);
  else if (/\bNULL\b/i.test(r)) acts.push(`ALTER COLUMN ${col} DROP NOT NULL`);
  return `${head} ${acts.join(', ')}`;
}

// MERGE INTO t a USING (SELECT <lit> <alias>, ...) x ON (t.col = x.alias)
//   [WHEN MATCHED THEN UPDATE SET col = val, ...] WHEN NOT MATCHED THEN INSERT (cols) VALUES (vals)
function translateMerge(sql) {
  const m = sql.match(/^\s*MERGE\s+INTO\s+(\w+)\s+(\w+)\s+USING\s*\(\s*SELECT\s+([\s\S]+?)\)\s*(\w+)\s+ON\s*\(([\s\S]+?)\)\s*([\s\S]*)$/i);
  if (!m) return null;
  const [, table, , selectListRaw, usingAlias, onCond, rest] = m;
  const selectList = selectListRaw.replace(/\bFROM\s+dual\b/gi, '').trim();
  const aliasVals = {}; // x.alias -> literal
  for (const col of splitTopLevel(selectList)) {
    const cm = col.trim().match(/^('(?:[^']|'')*'|\S+)\s+(?:AS\s+)?(\w+)$/i);
    if (cm) aliasVals[cm[2].toLowerCase()] = cm[1];
  }
  const sub = (expr) => expr.replace(new RegExp(`\\b${usingAlias}\\.(\\w+)`, 'gi'), (_x, a) => aliasVals[a.toLowerCase()] ?? `${usingAlias}.${a}`);
  const onm = onCond.match(/\w+\.(\w+)\s*=/);
  const conflictCol = onm ? onm[1] : null;
  const ins = rest.match(/WHEN\s+NOT\s+MATCHED\s+THEN\s+INSERT\s*\(([\s\S]+?)\)\s*VALUES\s*\(([\s\S]+?)\)/i);
  if (!ins || !conflictCol) return null;
  const cols = ins[1].trim();
  const vals = sub(ins[2].trim());
  const matched = rest.match(/WHEN\s+MATCHED\s+THEN\s+UPDATE\s+SET\s+([\s\S]+?)\s*WHEN\s+NOT\s+MATCHED/i);
  let conflict = 'DO NOTHING';
  if (matched) {
    const sets = sub(matched[1]).replace(/\b\w+\.(\w+)\s*=/g, '$1 =');
    conflict = `DO UPDATE SET ${sets.trim()}`;
  }
  return `INSERT INTO ${table} (${cols}) VALUES (${vals}) ON CONFLICT (${conflictCol}) ${conflict}`;
}

export function translate(sql) {
  let s = decodeUnistr(sql);
  const merged = translateMerge(s);
  if (merged) return mapFns(mapTypes(merged));
  s = mapTypes(s);
  s = mapFns(s);
  const add = translateAlterAdd(s);
  if (add) return add;
  const mod = translateModify(s);
  if (mod) return mod;
  s = s.replace(/\bFROM\s+dual\b/gi, '');
  // a named constraint may be re-added by a later migration (the Oracle drop lived in a skipped PL/SQL block)
  const addc = s.match(/^\s*ALTER\s+TABLE\s+(\w+)\s+ADD\s+CONSTRAINT\s+(\w+)/i);
  if (addc) s = `ALTER TABLE ${addc[1]} DROP CONSTRAINT IF EXISTS ${addc[2]};\n${s}`;
  return s;
}

async function run() {
  const client = new pg.Client(process.env.DATABASE_URL
    ? { connectionString: process.env.DATABASE_URL, ssl: /supabase|sslmode=require/i.test(process.env.DATABASE_URL) ? { rejectUnauthorized: false } : false }
    : { host: process.env.PGHOST || '127.0.0.1', port: Number(process.env.PGPORT) || 5432, user: process.env.PGUSER || 'postgres', password: process.env.PGPASSWORD, database: process.env.PGDATABASE || 'rccms' });
  await client.connect();
  if (process.argv.includes('--reset')) { await client.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;'); console.log('· reset public schema'); }
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort((a, b) => parseInt(a) - parseInt(b));
  for (const f of files) {
    if (SKIP_FILES.has(f)) { console.log(`· ${f} skipped`); continue; }
    const stmts = splitStatements(fs.readFileSync(path.join(dir, f), 'utf8'));
    let ok = 0; let skipped = 0;
    for (const st of stmts) {
      if (st.plsql) { skipped++; continue; }
      const text = translate(st.sql);
      try { await client.query(text); ok++; }
      catch (e) { console.error(`\n✗ ${f}:\n${text.slice(0, 300)}\n→ ${e.message}`); await client.end(); process.exit(1); }
    }
    console.log(`✓ ${f} (${ok} ok, ${skipped} plsql skipped)`);
  }
  // PostgreSQL versions of the skipped PL/SQL (triggers + constraint swaps) + anything else
  const supp = path.join(pgDir, 'supplement.sql');
  if (fs.existsSync(supp)) {
    await client.query(fs.readFileSync(supp, 'utf8'));
    console.log('✓ sql_pg/supplement.sql');
  }
  await client.end();
  console.log('\nDone.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  run().catch((e) => { console.error(e); process.exit(1); });
}
