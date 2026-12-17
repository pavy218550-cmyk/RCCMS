// Writes docs/DATABASE.md: the database design (ER diagrams per module + data dictionary), read from the live
// Oracle schema so it always matches. Usage: npm run db:doc
process.env.TZ = 'Asia/Phnom_Penh';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import 'dotenv/config';
import { initPool, closePool, query } from '../src/db.js';
import { SENSITIVE } from '../src/lib/fieldcrypt.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// Modules (the order and grouping of the document). Tables not listed land in "Other".
const MODULES = [
  ['Users, roles & security', 'អ្នកប្រើ តួនាទី និងសុវត្ថិភាព', ['users', 'roles', 'permissions', 'role_permissions', 'perm_catalog', 'user_avatars', 'user_devices', 'audit_logs', 'notifications', 'recycle_bin', 'doc_verifications', 'telegram_links', 'telegram_link_codes', 'company_settings', 'exchange_rates']],
  ['Employees & HR', 'បុគ្គលិក និងធនធានមនុស្ស', ['employees', 'positions', 'employee_skills', 'employee_photos', 'employee_signatures', 'employee_documents', 'ocr_results', 'salary_settings', 'job_applications', 'job_application_files', 'job_application_events', 'leave_types', 'leave_requests']],
  ['Attendance & payroll', 'វត្តមាន និងប្រាក់ខែ', ['attendance', 'attendance_periods', 'attendance_sessions', 'attendance_half_scans', 'attendance_qr_tokens', 'attendance_qr_uses', 'overtime_records', 'payroll_periods', 'payrolls', 'payroll_items', 'payslips', 'qr_verifications', 'employee_loans', 'loan_repayments']],
  ['Crews & site work', 'ក្រុមការងារ និងការដ្ឋាន', ['crews', 'crew_members', 'crew_payouts', 'crew_payout_lines', 'crew_diaries', 'work_orders', 'safety_incidents', 'announcements', 'projects', 'project_sites', 'project_assignments', 'project_progress']],
  ['Machines & finance', 'គ្រឿងចក្រ និងហិរញ្ញវត្ថុ', ['vehicles', 'vehicle_assignments', 'fuel_records', 'maintenance_records', 'expense_categories', 'expenses', 'expense_attachments', 'income_records']],
];
const SKIP = new Set(['schema_migrations']);

const type = (c) => {
  const t = c.data_type;
  if (/CHAR/.test(t)) return `${t.toLowerCase()}(${c.char_length})`;
  if (t === 'NUMBER') return c.data_precision ? `number(${c.data_precision}${c.data_scale ? `,${c.data_scale}` : ''})` : 'number';
  return t.toLowerCase().replace(/\(\d+\) with time zone/, ' tz').replace(/\(\d+\)/, '');
};
const mer = (t) => t.replace(/[^a-z0-9_]/gi, '_').replace(/\(.*\)/, '');

await initPool();
const tables = (await query(`SELECT LOWER(table_name) t FROM user_tables ORDER BY table_name`)).map((r) => r.t).filter((t) => !SKIP.has(t));
const cols = await query(`SELECT LOWER(table_name) t, LOWER(column_name) c, data_type, char_length, data_precision, data_scale, nullable, column_id
                            FROM user_tab_columns WHERE table_name IN (SELECT table_name FROM user_tables) ORDER BY table_name, column_id`);
const pk = await query(`SELECT LOWER(cc.table_name) t, LOWER(cc.column_name) c FROM user_constraints k JOIN user_cons_columns cc ON cc.constraint_name = k.constraint_name WHERE k.constraint_type = 'P'`);
const uq = await query(`SELECT LOWER(cc.table_name) t, LOWER(cc.column_name) c FROM user_constraints k JOIN user_cons_columns cc ON cc.constraint_name = k.constraint_name WHERE k.constraint_type = 'U'`);
const fk = await query(`SELECT LOWER(a.table_name) t, LOWER(a.column_name) c, LOWER(r.table_name) rt, k.delete_rule
                          FROM user_constraints k JOIN user_cons_columns a ON a.constraint_name = k.constraint_name
                          JOIN user_constraints r ON r.constraint_name = k.r_constraint_name WHERE k.constraint_type = 'R'`);
const trg = await query(`SELECT LOWER(trigger_name) n, LOWER(table_name) t, triggering_event e FROM user_triggers ORDER BY table_name`);
const rows = Object.fromEntries((await query(`SELECT LOWER(table_name) t, num_rows n FROM user_tables`)).map((r) => [r.t, r.n]));
await closePool();

const isPk = new Set(pk.map((r) => `${r.t}.${r.c}`));
const isUq = new Set(uq.map((r) => `${r.t}.${r.c}`));
const fkOf = Object.fromEntries(fk.map((r) => [`${r.t}.${r.c}`, r]));
const colsOf = (t) => cols.filter((c) => c.t === t);
const enc = (t, c) => SENSITIVE[t]?.includes(c);

const placed = new Set(MODULES.flatMap((m) => m[2]));
const modules = [...MODULES.map(([en, km, ts]) => [en, km, ts.filter((t) => tables.includes(t))]), ['Other', 'ផ្សេងៗ', tables.filter((t) => !placed.has(t))]].filter((m) => m[2].length);

const out = [];
out.push(`# RCCMS — Database design (ការរចនា Database)

> Generated from the live Oracle schema by \`npm run db:doc\` on ${new Date().toISOString().slice(0, 10)} — ${tables.length} tables.
> Legend: **PK** primary key · **FK** foreign key · **UK** unique · 🔒 encrypted column (AES-256-GCM) · ✱ required (NOT NULL)

## 1. Security design (ការការពារទិន្នន័យ)

| Layer | What protects the data |
|---|---|
| Sign-in | bcrypt (cost 12) password hashes, never the password. 5 wrong passwords → account locked 15 min; the owner gets an alert at the 3rd try and at the lock, the Super Admin at the lock (\`users.failed_logins\`, \`locked_until\`). 20 tries / 15 min per connection. |
| Sessions | Signed token (JWT, 8 h) bound to the device that signed in (\`d\` claim = hash of the browser): a copied token is refused and logged (\`SESSION_DEVICE_MISMATCH\`). Changing the password ends every session (\`users.token_version\`). New devices are remembered in \`user_devices\` and the owner is alerted. |
| Permissions | Every API call re-reads the user and checks the role's permissions (\`role_permissions\`); data scope (own projects / own crew) is applied in SQL. |
| Personal data | 🔒 columns are encrypted field by field (AES-256-GCM, key outside the database). A copy of the database alone does not reveal them. |
| Files | Documents, photos and signatures are stored encrypted (vault) as BLOBs, never as public files. |
| Audit | \`audit_logs\` records every change, sign-in and failed sign-in. A trigger makes it append-only. |
| Nothing is lost | Every delete is copied into \`recycle_bin\` first. A trigger stops anyone (even in SQL) from deleting or changing those copies. Only the Super Admin restores. |
| Money rules | Triggers: payroll rows cannot be deleted after DRAFT nor changed when locked; loan repayments cannot be deleted. |
| Documents | Letters and statements carry a verification number + code (\`doc_verifications\`, only a hash is searched). |

## 2. Modules
`);
modules.forEach(([en, km, ts], i) => out.push(`${i + 1}. [${en} — ${km}](#${(`2${i + 1}-${en}`).toLowerCase().replace(/[^a-z0-9 -]/g, '').replace(/ /g, '-')}) (${ts.length} tables)`));

modules.forEach(([en, km, ts], i) => {
  out.push(`\n### 2.${i + 1} ${en} — ${km}\n`);
  out.push('```mermaid\nerDiagram');
  for (const t of ts) {
    const cs = colsOf(t).filter((c) => isPk.has(`${t}.${c.c}`) || fkOf[`${t}.${c.c}`] || isUq.has(`${t}.${c.c}`) || ['status', 'name', 'name_en', 'code', 'emp_code', 'email', 'amount', 'total_amount'].includes(c.c));
    out.push(`  ${mer(t)} {`);
    for (const c of cs) {
      const k = [isPk.has(`${t}.${c.c}`) && 'PK', fkOf[`${t}.${c.c}`] && 'FK', isUq.has(`${t}.${c.c}`) && 'UK'].filter(Boolean).join(',');
      out.push(`    ${c.data_type.split('(')[0].replace(/ .*/, '').toLowerCase()} ${c.c}${k ? ` ${k}` : ''}${enc(t, c.c) ? ' "encrypted"' : ''}`);
    }
    out.push('  }');
  }
  const inMod = new Set(ts);
  const seen = new Set();
  for (const r of fk.filter((x) => inMod.has(x.t) && inMod.has(x.rt))) {
    const key = `${r.rt}-${r.t}-${r.c}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const nullable = colsOf(r.t).find((c) => c.c === r.c)?.nullable === 'Y';
    out.push(`  ${mer(r.rt)} ||--o{ ${mer(r.t)} : "${r.c}${nullable ? ' (optional)' : ''}"`);
  }
  out.push('```');
  const outside = fk.filter((x) => inMod.has(x.t) && !inMod.has(x.rt));
  if (outside.length) out.push(`\n*Links to other modules:* ${[...new Set(outside.map((x) => `\`${x.t}.${x.c}\` → \`${x.rt}\``))].join(' · ')}`);

  for (const t of ts) {
    out.push(`\n#### \`${t}\`${rows[t] != null ? ` · ~${rows[t]} rows` : ''}\n`);
    out.push('| Column | Type | Key | Notes |\n|---|---|---|---|');
    for (const c of colsOf(t)) {
      const f = fkOf[`${t}.${c.c}`];
      const key = [isPk.has(`${t}.${c.c}`) && 'PK', f && `FK → \`${f.rt}\``, isUq.has(`${t}.${c.c}`) && 'UK'].filter(Boolean).join(' ');
      const notes = [c.nullable === 'N' && '✱', enc(t, c.c) && '🔒 encrypted', f?.delete_rule === 'CASCADE' && 'deleted with parent'].filter(Boolean).join(' ');
      out.push(`| ${c.c} | ${type(c)} | ${key} | ${notes} |`);
    }
  }
});

out.push(`\n## 3. Triggers (rules the database enforces itself)\n\n| Trigger | Table | On |\n|---|---|---|`);
for (const x of trg) out.push(`| ${x.n} | ${x.t} | ${x.e} |`);

fs.mkdirSync(path.join(root, 'docs'), { recursive: true });
fs.writeFileSync(path.join(root, 'docs', 'DATABASE.md'), `${out.join('\n')}\n`);
console.log(`✓ docs/DATABASE.md (${tables.length} tables, ${fk.length} relations)`);
