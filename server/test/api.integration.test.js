// End-to-end API tests against a real Oracle schema that has been seeded (npm run db:reset && npm run db:seed).
// They CREATE records (employees, payroll for the current month, loans...). Run them on a dev/test schema, then reseed.
//   RCCMS_INTEGRATION=1 npm test
process.env.TZ = 'Asia/Phnom_Penh';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import 'dotenv/config';
import crypto from 'node:crypto';

const enabled = process.env.RCCMS_INTEGRATION === '1';
const PASSWORD = process.env.SEED_PASSWORD || 'Rccms@2026';
// Accounts created by the tests must pass the password policy (the demo password does not).
const NEW_PASSWORD = 'Kp#7vLm2qT9w';
let server, base, db, T = {};

const req = async (token, method, url, body, raw = false) => {
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  let payload;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  const r = await fetch(base + url, { method, headers, body: payload });
  if (raw) return r;
  return { status: r.status, body: await r.json().catch(() => ({})) };
};
const login = async (email, password = PASSWORD) => {
  const r = await req(null, 'POST', '/auth/login', { email, password });
  assert.equal(r.status, 200, `login ${email}: ${JSON.stringify(r.body)}`);
  return r.body.token;
};

const PNG = Buffer.from('89504E470D0A1A0A0000000D49484452000000010000000108060000001F15C4890000000D4944415478DA63F80F04000901FF03FE3D6B2E0000000049454E44AE426082', 'hex');
/** A new employee needs a scanned ID card / driving licence uploaded first. Random trailing bytes keep the duplicate-file check quiet. */
const scanCard = async (token, type = 'NATIONAL_ID', extra = {}) => {
  const f = new FormData();
  f.append('file', new Blob([Buffer.concat([PNG, crypto.randomBytes(8)])], { type: 'image/png' }), 'card.png');
  f.append('doc_type', type);
  for (const [k, v] of Object.entries(extra)) f.append(k, v);
  const r = await req(token, 'POST', '/documents', f);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.id;
};
const todayKH = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Phnom_Penh' }).format(new Date());

before(async () => {
  if (!enabled) return;
  db = await import('../src/db.js');
  await db.initPool();
  await (await import('../src/lib/permissions.js')).initPermissions();
  const { app } = await import('../src/server.js');
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}/api`;
  for (const [k, e] of Object.entries({ sa: 'admin@rccms.local', admin: 'sreymom@rccms.local', hr: 'sophea@rccms.local', acct: 'chantha@rccms.local',
    pm: 'vannak@rccms.local', pm2: 'sovann@rccms.local', emp: 'rathana@rccms.local' })) T[k] = await login(e);
});
after(async () => { if (server) server.close(); if (db) await db.closePool(); });

const t = (name, fn) => test(name, { skip: !enabled && 'set RCCMS_INTEGRATION=1' }, fn);

t('authentication: wrong password rejected, /me returns role', async () => {
  const bad = await req(null, 'POST', '/auth/login', { email: 'admin@rccms.local', password: 'wrong-password-1' });
  assert.equal(bad.status, 401);
  const me = await req(T.hr, 'GET', '/auth/me');
  assert.equal(me.body.user.role, 'HR');
  assert.equal(me.body.permissions.payroll.view, true);
  assert.equal((await req(null, 'GET', '/employees')).status, 401);
});

t('role permissions are enforced by the API (not just hidden buttons)', async () => {
  assert.equal((await req(T.emp, 'GET', '/employees')).status, 403);
  assert.equal((await req(T.emp, 'GET', '/payroll/periods')).status, 403);
  assert.equal((await req(T.pm, 'GET', '/income')).status, 403);
  assert.equal((await req(T.hr, 'GET', '/audit-logs')).status, 403);
  assert.equal((await req(T.acct, 'POST', '/users', { email: 'x@y.z', full_name: 'X Y', role_code: 'SUPER_ADMIN' })).status, 403);
  // PM sees salary-free employee rows
  const list = await req(T.pm, 'GET', '/employees?limit=1');
  assert.equal(list.status, 200);
  assert.equal(list.body.rows[0].basic_salary, undefined);
});

t('employee self-service sees only own data; cannot open another payslip', async () => {
  const me = await req(T.emp, 'GET', '/me');
  assert.equal(me.body.employee.name_en, 'Pov Rathana');
  const mine = await req(T.emp, 'GET', '/payroll/my');
  assert.ok(mine.body.rows.length >= 1);
  assert.equal((await req(T.emp, 'GET', `/payroll/payslips/${mine.body.rows[0].id}`)).status, 200);
  const other = await db.one(`SELECT py.id FROM payrolls py JOIN employees e ON e.id = py.employee_id WHERE e.name_en = 'Sok Dara' FETCH FIRST 1 ROWS ONLY`);
  assert.equal((await req(T.emp, 'GET', `/payroll/payslips/${other.id}`)).status, 403);
});

t('employee CRUD: auto code, validation, salary history', async () => {
  const lk = await req(T.hr, 'GET', '/lookups');
  const position = lk.body.positions.find((p) => p.name_en === 'Laborer');
  const invalid = await req(T.hr, 'POST', '/employees', { name_en: 'X' });
  assert.equal(invalid.status, 400);
  const base = { name_km: 'តេស្ត សាកល្បង', name_en: 'Test Worker', gender: 'MALE', join_date: '2026-12-01', position_id: position.id, basic_salary: 400, salary_currency: 'USD' };
  // No scanned ID card / licence → refused by the server, not only by the form.
  const noScan = await req(T.hr, 'POST', '/employees', base);
  assert.equal(noScan.status, 400);
  assert.match(noScan.body.error, /Scan the employee/);
  const r = await req(T.hr, 'POST', '/employees', { ...base, id_document_id: await scanCard(T.hr) });
  assert.equal(r.status, 201);
  assert.match(r.body.emp_code, /^EMP-\d{4}$/);
  T.newEmp = r.body;
  const u = await req(T.hr, 'PUT', `/employees/${r.body.id}`, { basic_salary: 420 });
  assert.equal(u.status, 200);
  const prof = await req(T.hr, 'GET', `/employees/${r.body.id}/profile`);
  assert.equal(prof.body.salaryHistory.length, 2);
});

t('document upload: type check, duplicate detection, private access', async () => {
  const png = Buffer.from('89504E470D0A1A0A0000000D49484452000000010000000108060000001F15C4890000000D4944415478DA63F80F04000901FF03FE3D6B2E0000000049454E44AE426082', 'hex');
  const form = () => { const f = new FormData(); f.append('file', new Blob([png], { type: 'image/png' }), 'id.png'); f.append('doc_type', 'NATIONAL_ID'); f.append('employee_id', T.newEmp.id); return f; };
  const up = await req(T.hr, 'POST', '/documents', form());
  assert.equal(up.status, 201);
  assert.equal((await req(T.hr, 'POST', '/documents', form())).status, 409);
  const txt = new FormData(); txt.append('file', new Blob(['hello'], { type: 'image/png' }), 'fake.png'); txt.append('doc_type', 'OTHER');
  assert.equal((await req(T.hr, 'POST', '/documents', txt)).status, 400);
  assert.equal((await req(T.emp, 'GET', `/documents/${up.body.id}/file`, undefined, true)).status, 403);
  const link = await req(T.hr, 'GET', `/documents/${up.body.id}/link`);
  assert.equal((await fetch(base.replace('/api', '') + link.body.url)).status, 200);
  assert.equal((await fetch(base.replace('/api', '') + link.body.url.replace(/sig=[^&]+/, 'sig=forged'))).status, 403);
  // OCR result must be verified by a human
  const o = await req(T.hr, 'POST', '/ocr/results', { document_id: up.body.id, doc_type: 'NATIONAL_ID', provider: 'tesseract-browser', raw_text: 'TEST', fields: { name_en: 'Test Worker' }, confidence: 61 });
  assert.equal(o.status, 201);
  assert.equal((await req(T.hr, 'POST', `/ocr/results/${o.body.id}/verify`, { decision: 'VERIFIED', fields: { name_en: 'Test Worker' } })).status, 200);
  assert.equal((await req(T.hr, 'POST', `/ocr/results/${o.body.id}/verify`, { decision: 'VERIFIED', fields: {} })).status, 400);
});

t('QR attendance: check-in, duplicate prevention, check-out rules, token validation', async () => {
  const user = await req(T.sa, 'POST', '/users', { email: 'qr.test@rccms.local', full_name: 'Test Worker', role_code: 'EMPLOYEE', employee_id: T.newEmp.id, password: NEW_PASSWORD });
  assert.equal(user.status, 201);
  const tw = await login('qr.test@rccms.local', NEW_PASSWORD);
  const prj = await db.one(`SELECT id FROM projects WHERE code = 'PRJ-2025-001'`);
  assert.equal((await req(T.pm2, 'POST', '/attendance/qr-token', { project_id: prj.id })).status, 403, 'PM of another project');
  const q = await req(T.pm, 'POST', '/attendance/qr-token', { project_id: prj.id });
  assert.equal(q.status, 200);
  assert.match(q.body.payload, /^RCCMS:ATT:/);
  assert.equal((await req(tw, 'POST', '/attendance/scan', { payload: 'hello' })).status, 400);
  assert.equal((await req(tw, 'POST', '/attendance/scan', { payload: 'RCCMS:ATT:' + 'A'.repeat(32) })).status, 400);
  const inn = await req(tw, 'POST', '/attendance/scan', { payload: q.body.payload });
  assert.equal(inn.status, 200);
  assert.equal(inn.body.action, 'CHECK_IN');
  const again = await req(tw, 'POST', '/attendance/scan', { payload: q.body.payload });
  assert.equal(again.status, 409, 'check-out right after check-in is refused');
  // expired token
  const q2 = await req(T.pm, 'POST', '/attendance/qr-token', { project_id: prj.id });
  await db.exec(`UPDATE attendance_qr_tokens SET expires_at = SYSTIMESTAMP - INTERVAL '1' MINUTE WHERE created_at = (SELECT MAX(created_at) FROM attendance_qr_tokens)`);
  assert.equal((await req(tw, 'POST', '/attendance/scan', { payload: q2.body.payload })).status, 400);
});

t('QR attendance sessions: manager sets times, one scan in the morning and one in the afternoon', async () => {
  const nowKH = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Phnom_Penh', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());
  const [hh, mm] = nowKH.split(':').map(Number); const n = hh * 60 + mm;
  if (n < 125 || n > 23 * 60 + 50) return; // the windows below need room around the current time
  const T2 = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const prj = await db.one(`SELECT id FROM projects WHERE code = 'PRJ-2025-001'`);
  const tw = await login('qr.test@rccms.local', NEW_PASSWORD);
  const emp = (await db.one(`SELECT employee_id FROM users WHERE email = 'qr.test@rccms.local'`)).employee_id;
  await db.exec(`DELETE FROM attendance_half_scans WHERE employee_id = :e`, { e: emp });
  // morning window contains now, started an hour ago → late
  const morning = { project_id: prj.id, am_start: T2(n - 60), am_end: T2(n + 2), pm_start: T2(n + 3), pm_end: T2(n + 5), grace_minutes: 10 };
  assert.equal((await req(T.pm2, 'POST', '/attendance/sessions', morning)).status, 403, 'PM of another project');
  assert.equal((await req(T.pm, 'POST', '/attendance/sessions', { ...morning, am_end: morning.am_start })).status, 400, 'times out of order');
  assert.equal((await req(tw, 'POST', '/attendance/sessions', morning)).status, 403, 'workers cannot open a session');
  const ses = await req(T.pm, 'POST', '/attendance/sessions', morning);
  assert.equal(ses.status, 201);
  const pre = await req(T.pm, 'GET', `/attendance/sessions/today?project_id=${prj.id}`);
  assert.equal(pre.body.session.id, ses.body.id);
  const q = await req(T.pm, 'POST', '/attendance/qr-token', { project_id: prj.id, session_id: ses.body.id });
  assert.equal(q.status, 200);
  const am = await req(tw, 'POST', '/attendance/scan', { payload: q.body.payload });
  assert.equal(am.status, 200, JSON.stringify(am.body));
  assert.equal(am.body.action, 'AM_IN');
  assert.equal(am.body.late, true);
  assert.equal((await req(tw, 'POST', '/attendance/scan', { payload: q.body.payload })).status, 409, 'second morning scan refused');
  // manager re-times the day so now is in the afternoon (grace 0, started 30 min ago → late)
  const after = { project_id: prj.id, am_start: T2(n - 120), am_end: T2(n - 60), pm_start: T2(n - 30), pm_end: T2(n + 30), grace_minutes: 0 };
  assert.equal((await req(T.pm, 'POST', '/attendance/sessions', after)).status, 201);
  const pm = await req(tw, 'POST', '/attendance/scan', { payload: q.body.payload });
  assert.equal(pm.status, 200, JSON.stringify(pm.body));
  assert.equal(pm.body.action, 'PM_IN');
  assert.equal(pm.body.morning && pm.body.afternoon, true);
  assert.equal(Number(pm.body.hours), 2, 'each half credits its scheduled length (60 + 60 min)');
  assert.equal((await req(tw, 'POST', '/attendance/scan', { payload: q.body.payload })).status, 409, 'second afternoon scan refused');
  const live = await req(T.pm, 'GET', `/attendance/sessions/${ses.body.id}/live`);
  assert.equal(live.status, 200);
  assert.equal(live.body.counts.am >= 1 && live.body.counts.pm >= 1, true);
  const row = await db.one(`SELECT am_in, pm_in, am_late, pm_late, status, method FROM attendance WHERE employee_id = :e AND work_date = TO_DATE(:d,'YYYY-MM-DD')`, { e: emp, d: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Phnom_Penh' }).format(new Date()) });
  assert.ok(row.am_in && row.pm_in);
  assert.equal(row.status, 'PRESENT');
  // closed after the evening end
  await req(T.pm, 'POST', '/attendance/sessions', { ...after, am_start: T2(n - 120), am_end: T2(n - 90), pm_start: T2(n - 60), pm_end: T2(n - 1) });
  const late = await req(tw, 'POST', '/attendance/scan', { payload: q.body.payload });
  assert.equal(late.status, 400);
});

t('overtime: computed amount and no self-approval', async () => {
  const r = await req(T.hr, 'POST', '/overtime', { employee_id: T.newEmp.id, work_date: '2026-12-02', start_time: '17:30', end_time: '19:30', multiplier: 1.5 });
  assert.equal(r.status, 201);
  assert.equal(Number(r.body.hours), 2);
  // 420 / (26*8) = 2.0192 → 2 × 2.0192 × 1.5 = 6.06
  assert.equal(Number(r.body.amount), 6.06);
  assert.equal((await req(T.hr, 'POST', `/overtime/${r.body.id}/approve`)).status, 403);
  assert.equal((await req(T.sa, 'POST', `/overtime/${r.body.id}/approve`)).status, 200);
  T.ot = r.body.id;
});

t('loan: approval separation and repayment cannot exceed balance', async () => {
  const l = await req(T.acct, 'POST', '/loans', { employee_id: T.newEmp.id, loan_date: '2026-12-03', principal: 100, monthly_deduction: 30, currency: 'USD' });
  assert.equal(l.status, 201);
  assert.equal((await req(T.acct, 'POST', `/loans/${l.body.id}/approve`)).status, 403);
  assert.equal((await req(T.admin, 'POST', `/loans/${l.body.id}/approve`)).status, 200);
  assert.equal((await req(T.acct, 'POST', `/loans/${l.body.id}/repay`, { amount: 120, repay_date: '2026-12-04' })).status, 400);
  T.loan = l.body.id;
});

t('expenses: creator cannot approve; approved records are locked', async () => {
  const lk = await req(T.acct, 'GET', '/lookups');
  const r = await req(T.acct, 'POST', '/expenses', { txn_date: '2026-12-05', category_id: lk.body.categories.find((c) => c.code === 'OFFICE').id,
    description: 'Integration test stationery', amount: 12.5, currency: 'USD' });
  assert.equal(r.status, 201);
  assert.equal((await req(T.acct, 'POST', `/expenses/${r.body.id}/approve`)).status, 403);
  assert.equal((await req(T.admin, 'POST', `/expenses/${r.body.id}/reject`, {})).status, 400, 'reason required');
  assert.equal((await req(T.admin, 'POST', `/expenses/${r.body.id}/approve`)).status, 200);
  assert.equal((await req(T.acct, 'PUT', `/expenses/${r.body.id}`, { amount: 99 })).status, 403);
});

t('project assignment rules', async () => {
  const prj = await db.one(`SELECT id FROM projects WHERE code = 'PRJ-2026-001'`);
  assert.equal((await req(T.pm, 'POST', `/projects/${prj.id}/assign`, { employee_id: T.newEmp.id, start_date: '2026-12-01' })).status, 403, 'not their project');
  assert.equal((await req(T.pm2, 'POST', `/projects/${prj.id}/assign`, { employee_id: T.newEmp.id, site_role: 'Laborer', start_date: '2026-12-01' })).status, 201);
  assert.equal((await req(T.pm2, 'POST', `/projects/${prj.id}/assign`, { employee_id: T.newEmp.id, start_date: '2026-12-01' })).status, 400);
});

t('payroll workflow: generate → review → approve → lock; no double deduction; verify QR', async () => {
  const month = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Phnom_Penh' }).format(new Date()).slice(0, 7);
  const p = await req(T.hr, 'POST', '/payroll/periods', { period_month: month });
  assert.equal(p.status, 201, JSON.stringify(p.body));
  assert.equal((await req(T.hr, 'POST', '/payroll/periods', { period_month: month })).status, 409);
  const d = await req(T.hr, 'GET', `/payroll/periods/${p.body.id}`);
  const line = d.body.lines.find((x) => x.employee_id === T.newEmp.id);
  assert.ok(line, 'new employee included');
  // 420 basic + 6.06 OT = 426.06 gross; loan 30 → net 396.06
  assert.equal(Number(line.gross_salary), 426.06);
  assert.equal(Number(line.loan_deduction), 30);
  assert.equal(Number(line.net_salary), 396.06);
  for (const x of d.body.lines) assert.equal(Number(x.net_salary).toFixed(2), (Number(x.gross_salary) - Number(x.loan_deduction) - Number(x.other_deductions)).toFixed(2));
  assert.equal((await req(T.hr, 'PUT', `/payroll/lines/${line.id}`, { other_deductions: 1000 })).status, 400, 'negative net refused');
  assert.equal((await req(T.hr, 'POST', `/payroll/periods/${p.body.id}/approve`)).status, 403);
  assert.equal((await req(T.hr, 'POST', `/payroll/periods/${p.body.id}/submit`)).status, 200);
  assert.equal((await req(T.admin, 'POST', `/payroll/periods/${p.body.id}/approve`)).status, 400, 'needs accountant review');
  assert.equal((await req(T.acct, 'POST', `/payroll/periods/${p.body.id}/account-review`)).status, 200);
  assert.equal((await req(T.admin, 'POST', `/payroll/periods/${p.body.id}/approve`)).status, 200);
  const lock = await req(T.admin, 'POST', `/payroll/periods/${p.body.id}/lock`);
  assert.equal(lock.status, 200, JSON.stringify(lock.body));
  assert.equal((await req(T.admin, 'POST', `/payroll/periods/${p.body.id}/lock`)).status, 400, 'cannot lock twice');
  const loan = await db.one('SELECT repaid_amount, (SELECT COUNT(*) FROM loan_repayments WHERE loan_id = :id) n FROM employee_loans WHERE id = :id', { id: T.loan });
  assert.equal(Number(loan.repaid_amount), 30);
  assert.equal(Number(loan.n), 1);
  await assert.rejects(db.exec(`UPDATE payrolls SET bonuses = 1, gross_salary = gross_salary + 1, net_salary = net_salary + 1 WHERE id = :id`, { id: line.id }), /locked/);
  // public verification hides salary
  const slip = await db.one('SELECT verify_token FROM payslips WHERE payroll_id = :id', { id: line.id });
  const v = await req(null, 'GET', `/public/verify/payslip/${slip.verify_token}`);
  assert.equal(v.body.valid, true);
  assert.equal(v.body.net_salary, undefined);
  assert.equal(JSON.stringify(v.body).includes('396'), false);
  assert.equal((await req(null, 'GET', '/public/verify/payslip/notarealtokenatall123')).status, 404);
});

t('audit logs are append-only at database level', async () => {
  await assert.rejects(db.exec('DELETE FROM audit_logs WHERE ROWNUM = 1'), /append-only/);
  const logs = await req(T.sa, 'GET', '/audit-logs?action=PAYROLL');
  assert.ok(logs.body.total > 0);
});

t('custom role: admin-defined permissions and "own projects" data scope are enforced', async () => {
  // Only users.roles may manage roles
  assert.equal((await req(T.acct, 'POST', '/users/roles', { code: 'X_TEST', name_en: 'X', name_km: 'X' })).status, 403);
  const code = `SITE_ENG_${Date.now() % 100000}`;
  const created = await req(T.sa, 'POST', '/users/roles', { code, name_en: 'Site Engineer', name_km: 'វិស្វករការដ្ឋាន', data_scope: 'OWN_PROJECTS' });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const set = await req(T.sa, 'PUT', `/users/roles/${code}/permissions`, { keys: ['projects.map', 'dashboard.view'] });
  assert.equal(set.status, 200);
  assert.ok(set.body.keys.includes('projects.view'), 'an action implies view');
  // Give Rathana (assigned to NR1 only) this role
  const users = (await req(T.sa, 'GET', '/users')).body.rows;
  const u = users.find((x) => x.email === 'rathana@rccms.local');
  assert.equal((await req(T.sa, 'PUT', `/users/${u.id}`, { role_code: code })).status, 200);
  const tok = await login('rathana@rccms.local');
  const prj = await req(tok, 'GET', '/projects?all=1');
  assert.equal(prj.status, 200);
  assert.deepEqual(prj.body.rows.map((p) => p.code), ['PRJ-2025-001'], 'sees only assigned project');
  const nr1 = prj.body.rows[0];
  // may add a work site on own project, but not on others, and may not edit budgets
  const site = await req(tok, 'POST', `/projects/${nr1.id}/sites`, { name: 'Test culvert', site_type: 'CULVERT', latitude: 11.5, longitude: 105.0 });
  assert.equal(site.status, 201, JSON.stringify(site.body));
  const all = (await req(T.sa, 'GET', '/projects?all=1')).body.rows;
  const other = all.find((p) => p.code === 'PRJ-2026-001');
  assert.equal((await req(tok, 'POST', `/projects/${other.id}/sites`, { name: 'Nope', site_type: 'CULVERT', latitude: 11.3, longitude: 104.7 })).status, 403);
  assert.equal((await req(tok, 'PUT', `/projects/${nr1.id}`, { budget: 1 })).status, 403);
  assert.equal((await req(tok, 'GET', '/payroll/periods')).status, 403);
  // location outside Cambodia rejected
  assert.equal((await req(tok, 'POST', `/projects/${nr1.id}/sites`, { name: 'Far', site_type: 'CULVERT', latitude: 48.8, longitude: 2.3 })).status, 400);
  // export is its own permission
  assert.equal((await req(tok, 'GET', '/projects?all=1&export=xlsx')).status, 403);
  // a role in use cannot be deleted; restore and delete
  assert.equal((await req(T.sa, 'DELETE', `/users/roles/${code}`)).status, 400);
  assert.equal((await req(T.sa, 'PUT', `/users/${u.id}`, { role_code: 'EMPLOYEE' })).status, 200);
  assert.equal((await req(T.sa, 'DELETE', `/users/roles/${code}`)).status, 200);
});

t('permission safety: Super Admin cannot be restricted, admins cannot escalate', async () => {
  assert.equal((await req(T.sa, 'PUT', '/users/roles/SUPER_ADMIN/permissions', { keys: [] })).status, 400);
  assert.equal((await req(T.sa, 'PUT', '/users/roles/HR/permissions', { keys: ['payroll.fly'] })).status, 400);
  const users = (await req(T.sa, 'GET', '/users')).body.rows;
  const sa = users.find((x) => x.email === 'admin@rccms.local');
  // ADMIN has users.view only by default → cannot edit; even with users.edit could not touch a Super Admin
  assert.equal((await req(T.admin, 'PUT', `/users/${sa.id}`, { status: 'DISABLED' })).status, 403);
  // Revoking a permission takes effect immediately
  const before = (await req(T.sa, 'GET', '/users/roles')).body.matrix.HR;
  assert.equal((await req(T.sa, 'PUT', '/users/roles/HR/permissions', { keys: before.filter((k) => !k.startsWith('overtime.')) })).status, 200);
  assert.equal((await req(T.hr, 'GET', '/overtime')).status, 403);
  assert.equal((await req(T.sa, 'PUT', '/users/roles/HR/permissions', { keys: before })).status, 200);
  assert.equal((await req(T.hr, 'GET', '/overtime')).status, 200);
});

t('project map: route saved as GeoJSON and returned on the overview', async () => {
  const p = (await req(T.pm, 'GET', '/projects?all=1')).body.rows.find((x) => x.code === 'PRJ-2025-001');
  assert.ok(Array.isArray(p.route) && p.route.length > 2, 'seeded route present');
  const route = [[104.94, 11.54], [104.96, 11.52], [104.98, 11.50]];
  assert.equal((await req(T.pm, 'PUT', `/projects/${p.id}/map`, { route, latitude: 11.52, longitude: 104.96, road_length_km: 5.1 })).status, 200);
  const ov = await req(T.pm, 'GET', '/projects/map/overview');
  const again = ov.body.projects.find((x) => x.id === p.id);
  assert.deepEqual(again.route, route);
  assert.equal(Number(again.road_length_km), 5.1);
  assert.ok(ov.body.sites.length > 0);
  assert.equal((await req(T.acct, 'PUT', `/projects/${p.id}/map`, { route })).status, 403);
});

t('project map: saving only the location keeps the drawn route', async () => {
  const p = (await req(T.pm, 'GET', '/projects?all=1')).body.rows.find((x) => x.code === 'PRJ-2025-001');
  const route = p.route;
  assert.equal((await req(T.pm, 'PUT', `/projects/${p.id}/map`, { latitude: 11.53, longitude: 104.95 })).status, 200);
  const again = (await req(T.pm, 'GET', `/projects/${p.id}`)).body;
  assert.deepEqual(again.route, route);
  assert.equal(Number(again.latitude), 11.53);
});

t('salary permission: without it salaries are hidden, never written, and new employees cannot be created', async () => {
  const before = (await req(T.sa, 'GET', '/users/roles')).body.matrix.HR;
  assert.equal((await req(T.sa, 'PUT', '/users/roles/HR/permissions', { keys: before.filter((k) => k !== 'employees.salary' && k !== 'attendance.export') })).status, 200);
  try {
    const emp = (await req(T.hr, 'GET', '/employees?all=1')).body.rows[0];
    assert.equal(emp.basic_salary, undefined, 'salary hidden in list');
    const full = (await req(T.sa, 'GET', `/employees/${emp.id}`)).body;
    const upd = await req(T.hr, 'PUT', `/employees/${emp.id}`, { phone: full.phone || '012 000 000', basic_salary: 99999 });
    assert.equal(upd.status, 200, JSON.stringify(upd.body));
    assert.equal(upd.body.basic_salary, undefined, 'salary hidden in update response');
    const after = (await req(T.sa, 'GET', `/employees/${emp.id}`)).body;
    assert.equal(Number(after.basic_salary), Number(full.basic_salary), 'salary unchanged');
    const created = await req(T.hr, 'POST', '/employees', { name_en: 'No Salary', name_km: 'សាកល្បង', gender: 'MALE', join_date: '2026-01-05', basic_salary: 300 });
    assert.equal(created.status, 403);
    // export needs its own permission (attendance, audit log)
    assert.equal((await req(T.hr, 'GET', '/attendance?all=1')).status, 200);
    assert.equal((await req(T.hr, 'GET', '/attendance?all=1&export=xlsx')).status, 403);
    assert.equal((await req(T.sa, 'GET', '/audit-logs?export=xlsx')).status, 200);
  } finally {
    assert.equal((await req(T.sa, 'PUT', '/users/roles/HR/permissions', { keys: before })).status, 200);
  }
});

t('dashboard loads for every role that can see it (all-data and own-projects scope)', async () => {
  for (const k of ['sa', 'admin', 'hr', 'acct', 'pm']) {
    const r = await req(T[k], 'GET', '/dashboard');
    assert.equal(r.status, 200, `${k}: ${JSON.stringify(r.body)}`);
    assert.ok(r.body.kpi && r.body.attendanceToday, k);
  }
});

t('Khmer text is stored and returned unchanged (works on single-byte database character sets)', async () => {
  const km = 'វិស្វករ សុខ ចាន់ថា — ស្ពានព្រែកឯង';
  const created = await req(T.hr, 'POST', '/employees', { name_en: 'Khmer Test', name_km: km, gender: 'FEMALE', join_date: '2026-01-05', basic_salary: 300, address: 'ភូមិ១ សង្កាត់ព្រែកឯង', id_document_id: await scanCard(T.hr) });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const back = (await req(T.hr, 'GET', `/employees/${created.body.id}`)).body;
  assert.equal(back.name_km, km);
  assert.equal(back.address, 'ភូមិ១ សង្កាត់ព្រែកឯង');
  const found = (await req(T.hr, 'GET', `/employees?q=${encodeURIComponent('សុខ ចាន់ថា')}`)).body.rows;
  assert.ok(found.some((e) => e.id === created.body.id), 'search by Khmer name');
  const logs = (await req(T.sa, 'GET', '/audit-logs?table=employees')).body.rows;
  assert.ok(logs.some((l) => (l.new_values || '').includes(km)), 'audit JSON keeps Khmer');
});

t('leave: self-service request, no self-approval, approve writes attendance, cancel removes it', async () => {
  T.emp = await login('rathana@rccms.local'); T.hr = await login('sophea@rccms.local'); T.admin = await login('sreymom@rccms.local');
  // Future working days (Mon–Wed) in February next year, so they never clash with seeded data.
  const y = Number(new Date().toISOString().slice(0, 4)) + 1;
  const feb = (d) => `${y}-02-${String(d).padStart(2, '0')}`;
  let mon = 1; while (new Date(`${feb(mon)}T00:00:00Z`).getUTCDay() !== 1) mon++;
  const [s, e] = [feb(mon), feb(mon + 2)];

  // Reason is required for self-service requests.
  assert.equal((await req(T.emp, 'POST', '/me/leave', { leave_type: 'ANNUAL', start_date: s, end_date: e })).status, 400);
  const mine = await req(T.emp, 'POST', '/me/leave', { leave_type: 'ANNUAL', start_date: s, end_date: e, reason: 'ទៅលេងស្រុក' });
  assert.equal(mine.status, 201, JSON.stringify(mine.body));
  assert.equal(mine.body.days, 3);
  // Overlapping request rejected; half day must be a single date.
  assert.equal((await req(T.emp, 'POST', '/me/leave', { leave_type: 'SICK', start_date: e, end_date: e, reason: 'x' })).status, 409);
  assert.equal((await req(T.emp, 'POST', '/me/leave', { leave_type: 'SICK', start_date: s, end_date: e, half_day: 'AM', reason: 'x' })).status, 400);
  // Employees cannot approve anything.
  assert.equal((await req(T.emp, 'POST', `/leave/${mine.body.id}/approve`, {})).status, 403);

  // HR files their own leave; HR may not approve it, the Admin can.
  const own = await req(T.hr, 'POST', '/me/leave', { leave_type: 'SPECIAL', start_date: feb(mon + 7), end_date: feb(mon + 7), reason: 'ពិធីមង្គលការ' });
  assert.equal(own.status, 201, JSON.stringify(own.body));
  assert.equal((await req(T.hr, 'POST', `/leave/${own.body.id}/approve`, {})).status, 403);
  assert.equal((await req(T.admin, 'POST', `/leave/${own.body.id}/reject`, {})).status, 400, 'reject needs a reason');
  assert.equal((await req(T.admin, 'POST', `/leave/${own.body.id}/reject`, { reason: 'Busy week on site' })).status, 200);

  const ok = await req(T.hr, 'POST', `/leave/${mine.body.id}/approve`, { note: 'OK' });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.attendance_days, 3);
  const att = await db.query(`SELECT status FROM attendance WHERE leave_id = :id`, { id: mine.body.id });
  assert.equal(att.length, 3);
  assert.ok(att.every((a) => a.status === 'LEAVE'));
  // An approved request can no longer be withdrawn by the employee, only cancelled by HR.
  assert.equal((await req(T.emp, 'POST', `/me/leave/${mine.body.id}/cancel`)).status, 400);
  assert.equal((await req(T.hr, 'POST', `/leave/${mine.body.id}/cancel`)).status, 200);
  assert.equal((await db.query(`SELECT 1 x FROM attendance WHERE leave_id = :id`, { id: mine.body.id })).length, 0);

  const me = await req(T.emp, 'GET', '/me');
  assert.ok(Array.isArray(me.body.leaves) && me.body.leaves.some((l) => l.id === mine.body.id && l.status === 'CANCELLED'));
  assert.ok(me.body.leaveBalance);
});

t('roles: Admin edits roles by ticking permissions, but cannot escalate', async () => {
  T.emp = await login('rathana@rccms.local'); T.pm = await login('vannak@rccms.local'); T.admin = await login('sreymom@rccms.local');
  const roles = (await req(T.admin, 'GET', '/users/roles')).body;
  const adminKeys = roles.matrix.ADMIN;
  const all = Object.entries(roles.modules).flatMap(([m, acts]) => acts.map((a) => `${m}.${a}`));
  const notHeld = all.find((k) => !adminKeys.includes(k));
  const pmKeys = roles.matrix.PM;
  // Admin grants a permission they hold → allowed, and the API enforces it immediately.
  const extra = adminKeys.find((k) => !pmKeys.includes(k) && k.startsWith('income.'));
  assert.ok(extra, 'admin holds an income permission PM lacks');
  assert.equal((await req(T.pm, 'GET', '/income')).status, 403);
  const put = await req(T.admin, 'PUT', '/users/roles/PM/permissions', { keys: [...pmKeys, extra] });
  assert.equal(put.status, 200, JSON.stringify(put.body));
  assert.equal((await req(T.pm, 'GET', '/income')).status, 200);
  // Cannot grant something they don't hold, edit their own role, or touch Super Admin.
  if (notHeld) assert.equal((await req(T.admin, 'PUT', '/users/roles/PM/permissions', { keys: [...pmKeys, notHeld] })).status, 403);
  assert.equal((await req(T.admin, 'PUT', '/users/roles/ADMIN/permissions', { keys: all })).status, 400);
  assert.equal((await req(T.admin, 'PUT', '/users/roles/SUPER_ADMIN', { name_en: 'Hacked' })).status, 403);
  // Employees cannot edit roles at all.
  assert.equal((await req(T.emp, 'PUT', '/users/roles/PM/permissions', { keys: all })).status, 403);
  // Restore.
  assert.equal((await req(T.admin, 'PUT', '/users/roles/PM/permissions', { keys: pmKeys })).status, 200);
  assert.equal((await req(T.pm, 'GET', '/income')).status, 403);
});

t('profile: edit own name/phone, upload photo (images only), Khmer name kept as Unicode', async () => {
  const tok = await login('samnang@rccms.local');
  assert.equal((await req(tok, 'PUT', '/auth/profile', { full_name: 'ពៅ' })).status, 400, 'Khmer is refused in the Latin-name field');
  const ok = await req(tok, 'PUT', '/auth/profile', { full_name: 'Yorn Samnang', name_km: 'យ៉ន សំណាង', phone: '012 345 678' });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  const me = (await req(tok, 'GET', '/auth/me')).body.user;
  assert.equal(me.nameKm, 'យ៉ន សំណាង');
  assert.equal(me.phone, '012 345 678');
  // A tiny valid PNG
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const fake = new FormData(); fake.append('file', new Blob(['not an image'], { type: 'image/png' }), 'x.png');
  assert.equal((await req(tok, 'POST', '/auth/avatar', fake)).status, 400);
  const fd = new FormData(); fd.append('file', new Blob([png], { type: 'image/png' }), 'a.png');
  const up = await req(tok, 'POST', '/auth/avatar', fd);
  assert.equal(up.status, 200, JSON.stringify(up.body));
  const img = await fetch(base.replace(/\/api$/, '') + up.body.photo);
  assert.equal(img.status, 200);
  assert.equal(img.headers.get('content-type'), 'image/png');
  assert.equal((await fetch(`${base}/public/avatar/notarealtokenatall12345`)).status, 404);
  assert.equal((await req(tok, 'DELETE', '/auth/avatar')).status, 200);
  assert.equal((await fetch(base.replace(/\/api$/, '') + up.body.photo)).status, 404, 'old photo link stops working');
});

t('ID card: HR sets the card photo, the public card check shows no personal or salary data', async () => {
  const emp = (await req(T.hr, 'GET', '/employees?limit=5')).body.rows[4];
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const form = () => { const fd = new FormData(); fd.append('file', new Blob([png], { type: 'image/png' }), 'c.png'); return fd; };
  assert.equal((await req(T.emp, 'POST', `/employees/${emp.id}/photo`, form())).status, 403, 'an ordinary employee cannot change card photos');
  const bad = new FormData(); bad.append('file', new Blob(['<svg/>'], { type: 'image/png' }), 'x.png');
  assert.equal((await req(T.hr, 'POST', `/employees/${emp.id}/photo`, bad)).status, 400);
  const up = await req(T.hr, 'POST', `/employees/${emp.id}/photo`, form());
  assert.equal(up.status, 200, JSON.stringify(up.body));
  const again = (await req(T.hr, 'GET', `/employees/${emp.id}`)).body;
  assert.equal(again.card_photo, up.body.card_photo);
  assert.equal(again.has_card_photo, true);
  assert.equal(again.card_photo_token, undefined, 'raw token columns are not exposed');
  assert.equal((await fetch(base.replace(/\/api$/, '') + up.body.card_photo)).status, 200);

  const v = await req(null, 'GET', `/public/verify/employee/${emp.qr_token}`);
  assert.equal(v.status, 200);
  assert.equal(v.body.valid, true);
  assert.equal(v.body.employee_code, emp.emp_code);
  assert.notEqual(v.body.employee_name, emp.name_en, 'name is masked');
  for (const k of ['basic_salary', 'allowance', 'phone', 'national_id', 'address', 'dob', 'bank_account']) assert.equal(v.body[k], undefined, `${k} must not be public`);
  assert.equal((await req(null, 'GET', '/public/verify/employee/AAAAAAAAAAAAAAAAAAAAAAAA')).status, 404);

  assert.equal((await req(T.hr, 'DELETE', `/employees/${emp.id}/photo`)).status, 200);
  assert.equal((await fetch(base.replace(/\/api$/, '') + up.body.card_photo)).status, 404, 'old card photo link stops working');
});

t('new employee from a scan: the card must be a fresh ID / licence of your own; a licence makes them a driver', async () => {
  const base = { name_km: 'អ្នកបើក ថ្មី', name_en: 'New Driver', gender: 'MALE', join_date: '2026-12-01', basic_salary: 350, salary_currency: 'USD' };
  const photo = await scanCard(T.hr, 'PHOTO');
  assert.equal((await req(T.hr, 'POST', '/employees', { ...base, id_document_id: photo })).status, 400, 'a plain photo is not an ID scan');
  const others = await scanCard(T.sa, 'NATIONAL_ID');
  assert.equal((await req(T.hr, 'POST', '/employees', { ...base, id_document_id: others })).status, 400, 'scan uploaded by someone else');
  const lic = await scanCard(T.hr, 'DRIVING_LICENSE', { doc_number: '990011223', expiry_date: '2030-06-30' });
  const r = await req(T.hr, 'POST', '/employees', { ...base, id_document_id: lic });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const e = (await req(T.hr, 'GET', `/employees/${r.body.id}`)).body;
  assert.equal(e.is_driver, 'Y');
  assert.equal(e.licence_no, '990011223');
  assert.equal(e.licence_expiry, '2030-06-30');
  const doc = await db.one('SELECT employee_id FROM employee_documents WHERE id = :id', { id: lic });
  assert.equal(doc.employee_id, r.body.id, 'the scan is linked to the new employee');
  assert.equal((await req(T.hr, 'POST', '/employees', { ...base, name_en: 'Second', id_document_id: lic })).status, 400, 'one scan, one employee');
});

t('drivers & vehicles: one driver per vehicle, one vehicle per driver, substitutes, DRIVER self-service', async () => {
  const today = todayKH();
  const plus = (n) => { const d = new Date(`${today}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  assert.equal((await req(T.emp, 'GET', '/fleet/board')).status, 403, 'plain employees do not manage the fleet');
  const board = (await req(T.admin, 'GET', '/fleet/board')).body;
  const byCode = Object.fromEntries(board.vehicles.map((v) => [v.code, v]));
  assert.ok(board.alerts.some((a) => a.code === 'EQ-005' && a.problem === 'ON_LEAVE'), 'driver on approved leave is flagged');
  assert.ok(board.alerts.some((a) => a.code === 'EQ-011' && a.problem === 'LICENCE_EXPIRED'), 'expired licence is flagged');

  // The DRIVER role: sees only their own vehicle and can not take a second one.
  const pov = await login('pov@rccms.local');
  assert.equal((await req(pov, 'GET', '/auth/me')).body.user.role, 'DRIVER');
  assert.equal((await req(pov, 'GET', '/fleet/board')).status, 403);
  const mine = (await req(pov, 'GET', '/fleet/me')).body;
  assert.equal(mine.driver, true);
  assert.equal(mine.vehicle.code, 'EQ-008');
  const free = board.vehicles.find((v) => !v.holder && !v.paused && ['AVAILABLE', 'IN_USE'].includes(v.status));
  assert.ok(free, 'seed has a free vehicle');
  assert.equal((await req(pov, 'POST', '/fleet/me/take', { vehicle_id: free.id })).status, 409, 'already holds a vehicle');

  // Managers: a driver who holds another vehicle, and a non-driver, cannot be assigned.
  const holder = board.vehicles.find((v) => v.holder && v.code !== 'EQ-008' && v.code !== 'EQ-005' && v.code !== 'EQ-011');
  const busy = await req(T.admin, 'POST', `/fleet/vehicles/${free.id}/assign`, { employee_id: holder.holder.driver_id });
  assert.equal(busy.status, 409);
  assert.match(busy.body.error, /already (holds|drives)/i);
  const office = await db.one(`SELECT id FROM employees WHERE is_driver = 'N' AND status = 'ACTIVE' FETCH FIRST 1 ROWS ONLY`);
  const notDriver = await req(T.admin, 'POST', `/fleet/vehicles/${free.id}/assign`, { employee_id: office.id });
  assert.equal(notDriver.status, 409);
  assert.match(notDriver.body.error, /not registered as a driver/i);
  // A held vehicle needs an explicit replace.
  const povId = (await db.one(`SELECT e.id FROM employees e JOIN users u ON u.employee_id = e.id WHERE u.email = 'pov@rccms.local'`)).id;
  assert.equal((await req(pov, 'POST', '/fleet/me/release')).status, 200);
  const clash = await req(T.admin, 'POST', `/fleet/vehicles/${holder.id}/assign`, { employee_id: povId });
  assert.equal(clash.status, 409);
  assert.equal(clash.body.details.holder.driver_id, holder.holder.driver_id);

  // The database itself refuses a second active holder (even if the API had a bug).
  await assert.rejects(db.tx((c) => c.exec(`INSERT INTO vehicle_assignments (vehicle_id, driver_id, start_date, holder_role, status) VALUES (:v, :e, SYSDATE, 'PRIMARY', 'ACTIVE')`,
    { v: holder.id, e: povId })), /ORA-00001/);

  // Substitute while the regular driver is on leave; the regular driver is paused, not removed.
  const eq5 = byCode['EQ-005'];
  assert.equal((await req(T.admin, 'POST', `/fleet/vehicles/${eq5.id}/substitute`, { employee_id: povId, until: plus(-1), reason: 'ឈឺ' })).status, 400, 'end date in the past');
  const sub = await req(T.admin, 'POST', `/fleet/vehicles/${eq5.id}/substitute`, { employee_id: povId, until: plus(2), reason: 'ឈឺ — សម្រាក ៣ ថ្ងៃ' });
  assert.equal(sub.status, 200, JSON.stringify(sub.body));
  const card = (await req(T.admin, 'GET', `/fleet/vehicles/${eq5.id}`)).body;
  assert.equal(card.holder.driver_id, povId);
  assert.equal(card.holder.holder_role, 'SUBSTITUTE');
  assert.equal(card.holder.reason, 'ឈឺ — សម្រាក ៣ ថ្ងៃ');
  assert.equal(card.paused.driver_id, eq5.holder.driver_id);
  assert.equal((await req(pov, 'GET', '/fleet/me')).body.vehicle.code, 'EQ-005');
  assert.equal((await req(T.admin, 'POST', `/fleet/vehicles/${free.id}/assign`, { employee_id: povId })).status, 409, 'substitute cannot hold a second vehicle');
  // Back early: the regular driver is still on leave, so the vehicle becomes free instead.
  const back = await req(T.admin, 'POST', `/fleet/vehicles/${eq5.id}/return`);
  assert.equal(back.status, 200);
  assert.equal(back.body.resumed, false);
  const after = (await req(T.admin, 'GET', `/fleet/vehicles/${eq5.id}`)).body;
  assert.equal(after.holder, null);
  assert.equal(after.paused, null);

  // The vehicle form can no longer change the driver behind the fleet rules' back.
  const eq8 = byCode['EQ-008'];
  assert.equal((await req(T.admin, 'PUT', `/vehicles/${eq8.id}`, { driver_id: holder.holder.driver_id })).status, 200);
  assert.equal((await db.one('SELECT driver_id FROM vehicles WHERE id = :id', { id: eq8.id })).driver_id, null);
  // Self-service: the driver takes a free vehicle by plate.
  assert.equal((await req(pov, 'POST', '/fleet/me/take', { vehicle_id: eq8.id })).status, 200);
  assert.equal((await req(pov, 'GET', '/fleet/me')).body.vehicle.code, 'EQ-008');
});

t('password policy: weak passwords are refused by the server for new users, resets and changes', async () => {
  const email = `pwtest${Date.now()}@rccms.local`;
  const base = { email, full_name: 'Policy Tester', role_code: 'EMPLOYEE', status: 'ACTIVE' };
  for (const weak of ['short1A!', 'alllowercase12!', 'Password#2026', 'Rccms@2026', 'Abc12345!xyz', 'Tester#9Lm2vK', 'Kp#7 vLm2qT9w']) {
    const r = await req(T.sa, 'POST', '/users', { ...base, password: weak });
    assert.equal(r.status, 400, `${weak} should be refused`);
    assert.ok(r.body.details.every((d) => d.field === 'password'));
  }
  const strong = 'Kp#7vLm2qT9w';
  assert.equal((await req(T.sa, 'POST', '/users', { ...base, password: strong })).status, 201);
  const id = (await db.one('SELECT id FROM users WHERE email = :e', { e: email })).id;
  assert.equal((await req(T.sa, 'PUT', `/users/${id}`, { password: 'weakpass1' })).status, 400, 'admin reset is checked too');
  const tok = (await req(null, 'POST', '/auth/login', { email, password: strong })).body.token;
  assert.ok(tok);
  assert.equal((await req(tok, 'POST', '/auth/change-password', { current: strong, next: 'Policy#Tester9' })).status, 400, 'own name');
  assert.equal((await req(tok, 'POST', '/auth/change-password', { current: strong, next: strong })).status, 400, 'same as before');
  assert.equal((await req(tok, 'POST', '/auth/change-password', { current: strong, next: 'Zm8$wQ2r#Hv5' })).status, 200);
});

t('document store: private / restricted documents, encryption at rest, access log', async () => {
  const root = base.replace(/\/api$/, '');
  const fetchLink = async (tok, id) => {
    const l = await req(tok, 'GET', `/documents/${id}/link`);
    if (l.status !== 200) return l.status;
    return (await fetch(root + l.body.url)).status;
  };
  const rathana = (await db.one(`SELECT employee_id FROM users WHERE email = 'rathana@rccms.local'`)).employee_id;
  const bytes = Buffer.concat([PNG, crypto.randomBytes(8)]);
  const f = new FormData();
  f.append('file', new Blob([bytes], { type: 'image/png' }), 'medical.png');
  f.append('doc_type', 'MEDICAL'); f.append('title', 'Hospital letter'); f.append('privacy', 'PRIVATE');
  const up = await req(T.emp, 'POST', '/documents/mine', f);
  assert.equal(up.status, 201, JSON.stringify(up.body));
  const id = up.body.id;

  // Stored encrypted: the database holds no readable image.
  const row = await db.one('SELECT content, enc_alg, employee_id FROM employee_documents WHERE id = :id', { id });
  assert.equal(row.employee_id, rathana);
  if (process.env.DOCS_ENC_KEY) {
    assert.equal(row.enc_alg, 'AES-256-GCM');
    assert.equal(row.content.subarray(0, 4).toString(), 'RCV1');
    assert.ok(!row.content.includes(bytes.subarray(0, 16)), 'ciphertext does not contain the file');
  }
  // The owner opens it and gets the original bytes back.
  const l = await req(T.emp, 'GET', `/documents/${id}/link`);
  const back = Buffer.from(await (await fetch(root + l.body.url)).arrayBuffer());
  assert.ok(back.equals(bytes), 'decrypted file matches');
  // A signed link cannot be re-used for another user.
  assert.equal((await fetch(root + l.body.url.replace(/u=[^&]+/, 'u=FFFFFFFF'))).status, 403);

  // PRIVATE: nobody else, not even Super Admin, can open it or read its details.
  for (const k of ['hr', 'admin', 'sa']) assert.equal(await fetchLink(T[k], id), 403, `${k} must not open a private document`);
  const hrList = (await req(T.hr, 'GET', `/documents?employee_id=${rathana}`)).body.rows.find((d) => d.id === id);
  assert.equal(hrList.locked, true);
  assert.equal(hrList.title, undefined);
  assert.equal(hrList.doc_number, undefined);
  assert.ok(!(await req(T.hr, 'GET', '/documents?q=hospital')).body.rows.some((d) => d.id === id), 'search does not reveal it');
  assert.equal((await req(T.hr, 'GET', `/employees/${rathana}/profile`)).body.documents.find((d) => d.id === id).locked, true);
  assert.equal((await req(T.hr, 'POST', '/ocr/results', { document_id: id, doc_type: 'OTHER', provider: 'tesseract-browser', raw_text: 'x', fields: {} })).status, 403);
  assert.equal((await req(T.hr, 'PUT', `/documents/${id}`, { privacy: 'STAFF' })).status, 403, 'staff cannot unlock it');

  // RESTRICTED: HR (documents.restricted) can open, a plain admin cannot.
  assert.equal((await req(T.emp, 'PUT', `/documents/${id}`, { privacy: 'RESTRICTED' })).status, 200);
  assert.equal(await fetchLink(T.hr, id), 200);
  assert.equal(await fetchLink(T.admin, id), 403);
  const contract = (await req(T.admin, 'GET', '/documents?q=')).body; // seeded restricted contract is locked for admin
  assert.ok(contract.rows.some((d) => d.locked && d.privacy === 'RESTRICTED'));

  // The owner sees who opened it.
  const seen = (await req(T.emp, 'GET', '/documents/mine/access-log')).body.rows;
  assert.ok(seen.some((a) => a.action === 'DOC_VIEW' && a.by_me === 'N' && a.document_id === id), 'HR opening is in the owner log');

  // Staff may not make someone else's document private; the owner may delete only what they uploaded.
  const filed = (await req(T.hr, 'GET', `/documents?employee_id=${rathana}`)).body.rows.find((d) => d.doc_type === 'NATIONAL_ID');
  assert.equal((await req(T.hr, 'PUT', `/documents/${filed.id}`, { privacy: 'PRIVATE' })).status, 403);
  assert.equal((await req(T.emp, 'DELETE', `/documents/${filed.id}`)).status, 403);
  assert.equal((await req(T.emp, 'DELETE', `/documents/${id}`)).status, 200);
});

t('crews: one foreman per crew, foreman records attendance by card, payouts approved by someone else, never deleted', async () => {
  // Signed directly: the suite has already used up the login rate limit for this address.
  const { signToken } = await import('../src/auth.js');
  const tokenFor = async (email) => signToken(await db.one(`SELECT id, token_version FROM users WHERE email = :e`, { e: email }));
  const fm = await tokenFor('borey@rccms.local');
  const mine = (await req(fm, 'GET', '/crews/mine')).body;
  assert.ok(mine.crew, 'Borey holds a crew');
  const crewId = mine.crew.id;
  assert.equal(mine.members.length, 3);
  assert.equal((await req(T.emp, 'GET', '/crews')).status, 403, 'plain employees do not see crews');
  assert.equal((await req(T.emp, 'GET', `/crews/${crewId}`)).status, 403);
  assert.equal((await req(T.emp, 'POST', `/crews/${crewId}/attendance`, { employee_id: mine.members[0].employee_id })).status, 403, 'only the foreman / managers record crew attendance');

  // One crew per foreman; a worker is in one crew at a time.
  const borey = (await db.one(`SELECT foreman_id FROM crews WHERE id = :id`, { id: crewId })).foreman_id;
  assert.equal((await req(T.hr, 'POST', '/crews', { name: 'Second crew', foreman_id: borey })).status, 409);
  const cands = (await req(T.hr, 'GET', '/crews/candidates')).body.rows;
  const free = cands.filter((c) => !c.in_crew_id && !c.leads_crew_id);
  const taken = mine.members[0].employee_id;
  assert.equal((await req(T.hr, 'POST', '/crews', { name: 'Test crew', foreman_id: free[0].id, member_ids: [taken] })).status, 409);
  const nc = await req(T.hr, 'POST', '/crews', { name: 'ក្រុមសាកល្បង', foreman_id: free[0].id, member_ids: [free[1].id] });
  assert.equal(nc.status, 201, JSON.stringify(nc.body));

  // Attendance by scanning a member's ID card; another crew's member is refused.
  const tokOf = async (e) => (await db.one(`SELECT qr_token FROM employees WHERE id = :id`, { id: e })).qr_token;
  const card = `https://example.test/verify-card/${await tokOf(taken)}`;
  const a1 = await req(fm, 'POST', `/crews/${crewId}/attendance`, { payload: card });
  if (a1.status === 200) {
    assert.equal(a1.body.method, 'SCAN');
    assert.equal((await req(fm, 'POST', `/crews/${crewId}/attendance`, { payload: card })).status, 409, 'same half twice');
    const row = await db.one(`SELECT method FROM attendance WHERE employee_id = :e AND work_date = TO_DATE(:d,'YYYY-MM-DD')`, { e: taken, d: todayKH() });
    assert.equal(row.method, 'CREW');
  } else {
    assert.equal(a1.status, 400, JSON.stringify(a1.body)); // outside working hours when the suite runs
    assert.match(a1.body.error, /early|closed/i);
  }
  const other = await req(fm, 'POST', `/crews/${crewId}/attendance`, { payload: `https://example.test/verify-card/${await tokOf(free[1].id)}` });
  assert.ok([403, 400].includes(other.status));
  if (other.status === 403) assert.match(other.body.error, /not in your crew/);

  // Payout: split exactly, KHR must be whole riel, foreman cannot approve, creator cannot approve.
  const split = (await req(fm, 'POST', `/crews/${crewId}/payouts/split`, { total: 100000, currency: 'KHR', mode: 'EQUAL' })).body.lines;
  assert.deepEqual(split.map((l) => l.amount).sort(), ['33333', '33333', '33334']);
  assert.equal((await req(fm, 'POST', `/crews/${crewId}/payouts`, { purpose: 'x test', currency: 'KHR', lines: [{ employee_id: taken, amount: '1000.5' }] })).status, 400);
  assert.equal((await req(fm, 'POST', `/crews/${crewId}/payouts`, { purpose: 'outsider', currency: 'KHR', lines: [{ employee_id: free[1].id, amount: 1000 }] })).status, 403);
  const p = await req(fm, 'POST', `/crews/${crewId}/payouts`, { purpose: 'Test water money', currency: 'KHR', lines: split.map((l) => ({ employee_id: l.employee_id, amount: l.amount })) });
  assert.equal(p.status, 201, JSON.stringify(p.body));
  assert.equal(p.body.total, '100000');
  assert.equal((await req(fm, 'POST', `/crews/payouts/${p.body.id}/approve`)).status, 403, 'foreman cannot approve');
  assert.equal((await req(fm, 'POST', `/crews/payouts/${p.body.id}/hand`, { employee_id: taken })).status, 409, 'not approved yet');
  const p2 = await req(T.sa, 'POST', `/crews/${crewId}/payouts`, { purpose: 'By super admin', currency: 'KHR', lines: [{ employee_id: taken, amount: 5000 }] });
  assert.equal((await req(T.sa, 'POST', `/crews/payouts/${p2.body.id}/approve`)).status, 403, 'creator cannot approve own payout');
  assert.equal((await req(T.acct, 'POST', `/crews/payouts/${p2.body.id}/reject`, {})).status, 400, 'reject needs a reason');
  assert.equal((await req(T.acct, 'POST', `/crews/payouts/${p2.body.id}/reject`, { note: 'Duplicate' })).status, 200);
  assert.equal((await req(T.hr, 'DELETE', `/crews/payouts/${p2.body.id}`)).status, 404, 'payouts cannot be deleted');
  assert.equal((await req(T.hr, 'DELETE', `/crews/${crewId}/members/${taken}`)).status, 409, 'money still waiting for this member');
  assert.equal((await req(T.acct, 'POST', `/crews/payouts/${p.body.id}/approve`)).status, 200);
  assert.equal((await req(T.acct, 'POST', `/crews/payouts/${p.body.id}/approve`)).status, 409);

  // Hand out: card scan, no double payment; PAID when everyone has received.
  assert.equal((await req(T.emp, 'POST', `/crews/payouts/${p.body.id}/hand`, { employee_id: taken })).status, 403);
  const h1 = await req(fm, 'POST', `/crews/payouts/${p.body.id}/hand`, { payload: card });
  assert.equal(h1.status, 200, JSON.stringify(h1.body));
  assert.equal((await req(fm, 'POST', `/crews/payouts/${p.body.id}/hand`, { employee_id: taken })).status, 409);
  let last;
  for (const l of split.filter((x) => x.employee_id !== taken)) last = (await req(fm, 'POST', `/crews/payouts/${p.body.id}/hand`, { employee_id: l.employee_id })).body;
  assert.equal(last.paid, true);
  const done = (await req(T.acct, 'GET', `/crews/payouts/${p.body.id}`)).body;
  assert.equal(done.status, 'PAID');
  assert.equal(done.items.every((l) => l.handed_at), true);
  // The member sees money they received.
  const sam = await db.one(`SELECT u.email FROM users u WHERE u.employee_id = :e`, { e: taken });
  if (sam) assert.ok((await req(await tokenFor(sam.email), 'GET', '/crews/mine')).body.received.some((r) => r.pay_no === done.pay_no));
  // The seeded weekly payout still waits for approval: the foreman cancels it (kept as CANCELLED), then the member can leave.
  for (const x of mine.payouts.filter((x) => x.status === 'SUBMITTED')) {
    assert.equal((await req(fm, 'POST', `/crews/payouts/${x.id}/cancel`, { note: 'Asked twice' })).status, 200);
    assert.equal((await req(fm, 'POST', `/crews/payouts/${x.id}/cancel`, {})).status, 409);
  }
  assert.equal((await req(T.hr, 'DELETE', `/crews/${crewId}/members/${taken}`)).status, 200, 'removal keeps history');
  assert.equal((await db.one(`SELECT COUNT(*) n FROM crew_members WHERE crew_id = :c AND employee_id = :e AND left_on IS NOT NULL`, { c: crewId, e: taken })).n, 1);
});

t('site ops: crew board, paying chosen members, attendance sheet, diary, work orders, notices, safety, birthdays', async () => {
  const { signToken } = await import('../src/auth.js');
  const tokenFor = async (email) => signToken(await db.one(`SELECT id, token_version FROM users WHERE email = :e`, { e: email }));
  const fm = await tokenFor('borey@rccms.local');
  const mine = (await req(fm, 'GET', '/crews/mine')).body;
  const crewId = mine.crew.id;
  assert.ok(Array.isArray(mine.work_orders));

  // Who works where
  assert.equal((await req(T.emp, 'GET', '/crews/board')).status, 403);
  const board = (await req(T.hr, 'GET', '/crews/board')).body;
  assert.ok(board.crews.length >= 2);
  const inCrews = new Set(board.crews.flatMap((c) => [c.foreman_id, ...c.people.map((p) => p.employee_id)]));
  assert.ok(board.free.every((p) => !inCrews.has(p.employee_id)), 'people in no crew are really in no crew');
  assert.ok(board.crews.find((c) => c.id === crewId).people.length >= 1);

  // Paying one chosen member only
  const one = mine.members[0].employee_id;
  const s1 = await req(fm, 'POST', `/crews/${crewId}/payouts/split`, { total: 20000, currency: 'KHR', mode: 'EQUAL', employee_ids: [one] });
  assert.equal(s1.status, 200, JSON.stringify(s1.body));
  assert.deepEqual(s1.body.lines.map((l) => [l.employee_id, l.amount]), [[one, '20000']]);
  const outsider = board.free[0].employee_id;
  assert.equal((await req(fm, 'POST', `/crews/${crewId}/payouts/split`, { total: 20000, currency: 'KHR', mode: 'EQUAL', employee_ids: [outsider] })).status, 403);

  // Monthly sheet
  assert.equal((await req(T.emp, 'GET', `/crews/${crewId}/sheet`)).status, 403);
  const sheet = (await req(fm, 'GET', `/crews/${crewId}/sheet?month=${todayKH().slice(0, 7)}`)).body;
  assert.ok(sheet.days.length >= 28 && sheet.rows.length >= mine.members.length);

  // Site diary: foreman writes today / yesterday, a manager corrects older days
  const today = todayKH();
  const old = new Date(Date.parse(`${today}T00:00:00Z`) - 10 * 864e5).toISOString().slice(0, 10);
  const future = new Date(Date.parse(`${today}T00:00:00Z`) + 2 * 864e5).toISOString().slice(0, 10);
  const page = { weather: 'SUNNY', work_done: 'ជីកលូ 80 m', location: 'Km 10+600' };
  const w1 = await req(fm, 'PUT', `/crews/${crewId}/diary/${today}`, page);
  assert.equal(w1.status, 200, JSON.stringify(w1.body));
  assert.equal(typeof w1.body.headcount, 'number');
  assert.equal((await req(fm, 'PUT', `/crews/${crewId}/diary/${today}`, { ...page, issues: 'ភ្លៀង' })).body.issues, 'ភ្លៀង');
  assert.equal((await req(fm, 'PUT', `/crews/${crewId}/diary/${old}`, page)).status, 403);
  assert.equal((await req(T.hr, 'PUT', `/crews/${crewId}/diary/${old}`, page)).status, 200);
  assert.equal((await req(fm, 'PUT', `/crews/${crewId}/diary/${future}`, page)).status, 400);
  assert.equal((await req(T.emp, 'PUT', `/crews/${crewId}/diary/${today}`, page)).status, 403);
  assert.ok((await req(fm, 'GET', `/crews/${crewId}/diary?month=${today.slice(0, 7)}`)).body.rows.some((d) => d.work_date === today));

  // Work orders: managers give work, the crew's foreman reports progress
  assert.equal((await req(T.emp, 'POST', '/work-orders', { crew_id: crewId, title: 'Test work' })).status, 403);
  const wo = await req(T.pm, 'POST', '/work-orders', { crew_id: crewId, title: 'បោះបង្គោលសញ្ញា', priority: 'HIGH', due_date: today });
  assert.equal(wo.status, 201, JSON.stringify(wo.body));
  assert.match(wo.body.wo_no, /^WO-\d{4}-\d{4}$/);
  assert.equal((await req(T.emp, 'POST', `/work-orders/${wo.body.id}/progress`, { status: 'IN_PROGRESS', progress: 10 })).status, 403);
  const p1 = await req(fm, 'POST', `/work-orders/${wo.body.id}/progress`, { status: 'IN_PROGRESS', progress: 40, note: 'បាន 4/10' });
  assert.equal(p1.body.progress, 40);
  assert.equal((await req(fm, 'POST', `/work-orders/${wo.body.id}/progress`, { status: 'DONE', progress: 50 })).body.progress, 100);
  assert.equal((await req(fm, 'POST', `/work-orders/${wo.body.id}/progress`, { status: 'IN_PROGRESS', progress: 50 })).status, 409, 'done stays done for the foreman');
  assert.equal((await req(T.pm, 'DELETE', `/work-orders/${wo.body.id}`)).status, 404, 'no deleting');

  // Notices: everyone sees company notices, project notices only on that project
  assert.equal((await req(T.emp, 'POST', '/announcements', { title: 'x x x', body: 'y y y', publish_on: today })).status, 403);
  const ksp = (await db.one(`SELECT id FROM projects WHERE code = 'PRJ-2026-001'`)).id;
  const n = await req(T.hr, 'POST', '/announcements', { title: 'KSP only notice', body: 'For Kampong Speu site', publish_on: today, project_id: ksp });
  assert.equal(n.status, 201, JSON.stringify(n.body));
  const feedEmp = (await req(T.emp, 'GET', '/announcements/feed')).body.rows;
  assert.ok(feedEmp.some((a) => !a.project_id), 'company-wide notices reach employees');
  assert.ok(!feedEmp.some((a) => a.id === n.body.id), 'another project\'s notice does not');
  assert.ok((await req(T.hr, 'GET', '/announcements/feed')).body.rows.some((a) => a.id === n.body.id));

  // Safety: anyone reports, managers investigate and close (with the action taken)
  const rep = await req(T.emp, 'POST', '/safety/report', { incident_date: today, inc_type: 'NEAR_MISS', severity: 'MINOR', description: 'Loose cable across the walkway', crew_id: crewId });
  assert.equal(rep.status, 201, JSON.stringify(rep.body));
  assert.equal((await req(T.emp, 'GET', '/safety')).status, 403);
  assert.ok((await req(T.emp, 'GET', '/safety/mine')).body.rows.some((x) => x.inc_no === rep.body.inc_no));
  const incId = (await db.one(`SELECT id FROM safety_incidents WHERE inc_no = :n`, { n: rep.body.inc_no })).id;
  assert.equal((await req(T.hr, 'PUT', `/safety/${incId}`, { status: 'CLOSED' })).status, 400, 'closing needs the action taken');
  assert.equal((await req(T.hr, 'PUT', `/safety/${incId}`, { status: 'CLOSED', action_taken: 'Cable tied up on poles' })).status, 200);
  assert.equal((await req(T.hr, 'PUT', `/safety/${incId}`, { severity: 'SERIOUS' })).status, 403, 'closed incidents are locked');
  assert.equal((await req(T.emp, 'POST', '/safety/report', { incident_date: future, inc_type: 'OTHER', severity: 'MINOR', description: 'from the future' })).status, 400);
  const st = (await req(T.emp, 'GET', '/safety/stats')).body;
  assert.equal(typeof st.days_since, 'number');

  // Birthdays: day and month only, for people who may see the staff list
  const ev = (await req(T.hr, 'GET', '/dashboard/people-events')).body;
  assert.ok(Array.isArray(ev.birthdays) && Array.isArray(ev.anniversaries));
  assert.ok(ev.birthdays.every((b) => !('dob' in b) && !('dob_md' in b)));
  assert.deepEqual((await req(T.emp, 'GET', '/dashboard/people-events')).body, { birthdays: [], anniversaries: [] });
});
