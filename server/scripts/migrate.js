// Runs SQL files against Oracle without needing SQL*Plus.
// Usage: node scripts/migrate.js [--reset]
process.env.TZ = 'Asia/Phnom_Penh';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import oracledb from 'oracledb';
import 'dotenv/config';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'sql');

export function splitSql(text) {
  const stmts = [];
  let buf = [];
  let plsql = false;
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim();
    if (!buf.length && (t === '' || t.startsWith('--') || /^(SET|WHENEVER|EXIT|PROMPT)\b/i.test(t))) continue;
    if (!buf.length && /^(CREATE\s+(OR\s+REPLACE\s+)?(TRIGGER|PROCEDURE|FUNCTION|PACKAGE)|BEGIN|DECLARE)\b/i.test(t)) plsql = true;
    if (plsql) {
      if (t === '/') { stmts.push(buf.join('\n')); buf = []; plsql = false; }
      else buf.push(line);
    } else {
      buf.push(line);
      if (t.endsWith(';')) {
        stmts.push(buf.join('\n').replace(/;\s*$/, ''));
        buf = [];
      }
    }
  }
  return stmts.filter((s) => s.trim());
}

/**
 * String literals with non-ASCII text (Khmer) cannot be sent as SQL text when the database character set is
 * single-byte (e.g. WE8MSWIN1252): they would become "¿". Turn them into NVARCHAR binds instead.
 */
export function literalsToBinds(sql) {
  const binds = {};
  let n = 0;
  const text = sql.replace(/N?'((?:[^']|'')*)'/g, (m, body) => {
    if (!/[^\x00-\x7F]/.test(body)) return m;
    const k = `kh${n++}`;
    binds[k] = { val: body.replace(/''/g, "'"), type: oracledb.DB_TYPE_NVARCHAR };
    return `:${k}`;
  });
  return { text, binds };
}

async function runFile(conn, file) {
  const stmts = splitSql(fs.readFileSync(path.join(dir, file), 'utf8'));
  for (const s of stmts) {
    const { text, binds } = /^\s*(BEGIN|DECLARE|CREATE)/i.test(s) ? { text: s, binds: {} } : literalsToBinds(s);
    try { await conn.execute(text, binds); }
    catch (e) { console.error(`\n✗ ${file}:\n${s.slice(0, 200)}\n→ ${e.message}`); throw e; }
  }
  console.log(`✓ ${file} (${stmts.length} statements)`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
const conn = await oracledb.getConnection({
  user: process.env.DB_USER, password: process.env.DB_PASSWORD, connectString: process.env.DB_CONNECT,
});
try {
  if (process.argv.includes('--reset')) await runFile(conn, '00_drop_all.sql');
  // Track applied files so `npm run db:migrate` can be re-run safely to upgrade an existing database.
  try { await conn.execute(`CREATE TABLE schema_migrations (file_name VARCHAR2(100) PRIMARY KEY, applied_at TIMESTAMP DEFAULT SYSTIMESTAMP)`); }
  catch (e) { if (e.errorNum !== 955) throw e; }
  const applied = new Set((await conn.execute('SELECT file_name FROM schema_migrations')).rows.map((r) => r[0]));
  if (!applied.size) {
    // Databases created before tracking existed already contain 01_schema.sql.
    const v1 = await conn.execute(`SELECT COUNT(*) FROM user_tables WHERE table_name = 'EMPLOYEES'`);
    if (v1.rows[0][0] > 0) { await conn.execute(`INSERT INTO schema_migrations (file_name) VALUES ('01_schema.sql')`); applied.add('01_schema.sql'); }
  }
  const files = fs.readdirSync(dir).filter((f) => /^\d+_.*\.sql$/.test(f) && !f.startsWith('00_')).sort();
  for (const f of files) {
    if (applied.has(f)) { console.log(`· ${f} already applied`); continue; }
    await runFile(conn, f);
    await conn.execute('INSERT INTO schema_migrations (file_name) VALUES (:f)', { f });
    await conn.commit();
  }
} finally {
  await conn.close();
}
}
