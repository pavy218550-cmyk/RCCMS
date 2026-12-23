import { z } from 'zod';
import { crud } from '../lib/crud.js';
import { allow } from '../auth.js';
import crypto from 'node:crypto';
import multer from 'multer';
import { query, one, exec, tx, oracledb } from '../db.js';
import { ah, randomToken, notFound, forbidden, bad, HttpError, audit, getSettings } from '../lib/util.js';
import { sniffMime, shapeRows } from './documents.js';
import { date, optDate, money, currency, optId, text, optText } from '../lib/schemas.js';
import { can } from '../lib/permissions.js';
import { SKILL_CODES, roleForSkills, skillByCode } from '../../../shared/skills.js';
import { BAKONG_ID } from '../../../shared/khqr.js';
import { trash } from '../lib/trash.js';
import { seal } from '../lib/vault.js';
import { features } from '../lib/features.js';
import { letterFor, signLetter } from '../lib/regletter.js';
import { applicationFiles, addAppEvent } from '../lib/jobs.js';
import bcrypt from 'bcryptjs';
import { generatePassword } from '../../../shared/password.js';

/**
 * Give an employee a sign-in account: e-mail from their own address or their employee code, a one-time password
 * they must change at first sign-in. Skipped if that e-mail already has an account. The password is shown once to
 * HR (see hideSalary → new_login) and, when the hire came from a Telegram application, sent to them on Telegram.
 * Returns the new user id, or null if one already existed. Used by both "Hire" and adding an employee directly.
 */
async function createEmployeeLogin(db, employeeId, req, { app = null } = {}) {
  const emp = await db.one('SELECT emp_code, name_en, email FROM employees WHERE id = :e', { e: employeeId });
  const s = await getSettings();
  const domain = (String(s.company_email || '').split('@')[1] || 'rccms.local').toLowerCase();
  const email = (emp.email || `${emp.emp_code.toLowerCase().replace(/[^a-z0-9]/g, '')}@${domain}`).toLowerCase();
  if (await db.one('SELECT id FROM users WHERE LOWER(email) = :e', { e: email })) return null;
  const password = generatePassword(12);
  // Drivers / machine operators sign in with the DRIVER role, everyone else EMPLOYEE (switch: role_from_skills).
  const skills = (await db.query('SELECT skill_code FROM employee_skills WHERE employee_id = :e', { e: employeeId })).map((x) => x.skill_code);
  const role = (await features()).role_from_skills ? roleForSkills(skills) : 'EMPLOYEE';
  const out = await db.exec(`INSERT INTO users (email, full_name, role_code, employee_id, status, password_hash, must_change_password)
                             VALUES (:e, :n, :r, :emp, 'ACTIVE', :h, 'Y') RETURNING id INTO :id`,
  { e: email, n: emp.name_en, r: role, emp: employeeId, h: await bcrypt.hash(password, 12), id: { dir: oracledb.BIND_OUT, type: oracledb.STRING, maxSize: 32 } });
  await audit(req, 'USER_CREATE', 'users', email, null, { email, role_code: role, employee_id: employeeId, from_application: app?.app_no || null }, db);
  req.newLogin = { email, password, url: s.public_url || process.env.APP_URL || null, appId: app?.id || null,
    telegram: !!app?.telegram_chat_id && !!process.env.TELEGRAM_BOT_TOKEN };
  return out.outBinds.id[0];
}

/** The application becomes HIRED and the applicant's selfie becomes the ID-card photo. */
async function hireFromApplication(db, appId, employeeId, req) {
  const a = await db.one(`SELECT id, app_no, status, telegram_chat_id, telegram_user FROM job_applications WHERE id = :id FOR UPDATE`, { id: appId });
  if (!a) throw bad('Job application not found');
  if (a.status === 'HIRED') throw bad(`Application ${a.app_no} was already hired`);
  await db.exec(`UPDATE job_applications SET status = 'HIRED', employee_id = :e, decided_by = :u, decided_at = SYSTIMESTAMP WHERE id = :id`, { e: employeeId, u: req.user.id, id: a.id });
  await addAppEvent(db, a.id, 'HIRED');
  // The Telegram chat they applied from becomes their employee chat (salary, attendance, leave, message HR).
  if (a.telegram_chat_id) {
    await db.exec('DELETE FROM telegram_links WHERE employee_id = :e OR chat_id = :c', { e: employeeId, c: a.telegram_chat_id });
    await db.exec('INSERT INTO telegram_links (employee_id, chat_id, tg_username) VALUES (:e, :c, :u)', { e: employeeId, c: a.telegram_chat_id, u: a.telegram_user ? String(a.telegram_user).slice(0, 80) : null });
  }
  // A login for the new employee, with the applicant's Telegram so the password can reach them there.
  if ((await features()).auto_login_on_hire) {
    const userId = await createEmployeeLogin(db, employeeId, req, { app: a });
    if (userId) await db.exec('UPDATE job_applications SET user_id = :u WHERE id = :id', { u: userId, id: a.id });
  }
  const files = await applicationFiles(db, a.id);
  const photo = files.find((f) => f.kind === 'PHOTO');
  if (photo) {
    await db.exec(`INSERT INTO employee_photos (employee_id, token, mime_type, content, updated_by) VALUES (:e, :t, :m, :c, :u)`,
      { e: employeeId, t: randomToken(24), m: photo.mime_type, c: { val: photo.buffer, type: oracledb.BLOB }, u: req.user.id });
  }
  // Every file the applicant sent goes into the employee's document vault (the card is already there from "prepare hire").
  for (const f of files) {
    const hash = crypto.createHash('sha256').update(f.buffer).digest('hex');
    if (await db.one('SELECT id FROM employee_documents WHERE sha256 = :h', { h: hash })) continue;
    const s = seal(f.buffer);
    const type = f.kind === 'PHOTO' ? 'PHOTO' : f.kind === 'LICENCE' ? 'DRIVING_LICENSE' : 'NATIONAL_ID';
    const what = { PHOTO: 'Applicant photo', LICENCE: 'Driving licence', ID_CARD: 'National ID' }[f.kind] || f.kind;
    await db.exec(`INSERT INTO employee_documents (employee_id, doc_type, title, file_name, mime_type, file_size, content, enc_alg, sha256, uploaded_by, privacy, notes)
                   VALUES (:e, :t, :title, :fn, :m, :sz, :c, :alg, :h, :u, 'STAFF', :n)`,
    { e: employeeId, t: type, title: `${what} – ${emp.name_en}`.slice(0, 200), fn: `${a.app_no}-${f.kind.toLowerCase()}.jpg`, m: f.mime_type, sz: f.buffer.length,
      c: { val: s.content, type: oracledb.BLOB }, alg: s.alg, h: hash, u: req.user.id, n: `From job application ${a.app_no}` });
  }
}

/**
 * A field job needs its skill: "Excavator Operator" only for someone who can operate an excavator.
 * Hiring from an application must use a field job matching the applicant's skills. Office jobs (no skill) are free otherwise.
 */
async function checkPositionSkills(db, positionId, skills, { fromApplication = false } = {}) {
  if (!(await features()).position_from_skills) return;
  if (!positionId) { if (fromApplication) throw bad('Choose the position that matches the applicant\'s skills', { field: 'position_id' }); return; }
  const p = await db.one('SELECT name_en, skill_code FROM positions WHERE id = :id', { id: positionId });
  if (!p) throw bad('Unknown position', { field: 'position_id' });
  if (p.skill_code && !(skills || []).includes(p.skill_code)) {
    throw bad(`"${p.name_en}" needs the skill "${skillByCode[p.skill_code]?.en || p.skill_code}" — tick it under Skills, or choose another position`, { field: 'position_id' });
  }
  if (!p.skill_code && fromApplication) throw bad('An applicant is hired into a field job matching the skills they applied with', { field: 'position_id' });
}

/** Replace an employee's skills with this list. */
export async function saveSkills(db, employeeId, skills, req = null) {
  const old = (await db.query('SELECT skill_code FROM employee_skills WHERE employee_id = :e ORDER BY skill_code', { e: employeeId })).map((x) => x.skill_code);
  const changed = old.join() !== [...new Set(skills)].sort().join();
  if (req && old.length && changed) {
    const e = await db.one('SELECT emp_code FROM employees WHERE id = :e', { e: employeeId });
    await trash(db, req, { table: 'employee_skills', where: 'employee_id = :e', binds: { e: employeeId } }, { label: `Skills of ${e?.emp_code || employeeId} before change`, recordId: employeeId, reason: 'Skills changed' });
  } else await db.exec('DELETE FROM employee_skills WHERE employee_id = :e', { e: employeeId });
  for (const s of new Set(skills)) await db.exec('INSERT INTO employee_skills (employee_id, skill_code) VALUES (:e, :s)', { e: employeeId, s });
}

const schema = z.object({
  name_km: text(200).min(1),
  name_en: text(120).min(1),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER']),
  dob: optDate,
  phone: optText(30),
  email: z.union([z.string().email().max(160), z.literal(''), z.null()]).optional().transform((v) => v || null),
  address: optText(400),
  emergency_contact: optText(200),
  national_id: optText(40),
  position_id: optId,
  department: optText(60),
  join_date: date,
  status: z.enum(['ACTIVE', 'INACTIVE', 'ON_LEAVE', 'RESIGNED', 'TERMINATED']).default('ACTIVE'),
  basic_salary: money,
  allowance: money.default(0),
  salary_currency: currency.default('USD'),
  bank_account: optText(60),
  // Bakong account (name@bank) for paying the salary by KHQR (shared/khqr.js).
  bakong_id: z.union([z.string().trim().toLowerCase().regex(BAKONG_ID, 'Bakong ID looks like name@bank (e.g. sok_dara@aclb)'), z.literal(''), z.null()]).optional().transform((v) => v || null),
  photo_url: optText(400),
  notes: optText(1000),
  // Driver / machine operator: only drivers with a licence on file can be handed a vehicle.
  is_driver: z.enum(['Y', 'N']).default('N'),
  licence_no: optText(40),
  licence_class: optText(20),
  licence_expiry: optDate,
  // New employees: the scanned ID card or driving licence (uploaded first as a document). Required on create.
  id_document_id: optId,
  // What the person can do (shared/skills.js) and the skin colour of their 3D figure.
  // The edit form may send the list back as 'A,B' text.
  skills: z.preprocess((v) => (typeof v === 'string' ? v.split(',').filter(Boolean) : v),
    z.array(z.enum(SKILL_CODES)).max(20).nullable().optional()).transform((v) => v ?? undefined),
  // Hired from a job application (Applications page → Hire).
  application_id: optId,
  skin_tone: z.union([z.string().regex(/^#[0-9a-fA-F]{6}$/), z.literal(''), z.null()]).optional().transform((v) => v || null),
});

const SELECT = `
  SELECT e.id, e.emp_code, e.name_km, e.name_en, e.gender, e.dob, e.phone, e.email, e.address, e.emergency_contact,
         e.national_id, e.position_id, p.name_en AS position_name, p.name_km AS position_name_km,
         NVL(e.department, p.department) AS department, e.join_date, e.status, e.basic_salary, e.allowance,
         e.salary_currency, e.bank_account, e.bakong_id, e.photo_url, e.notes, e.qr_token, e.created_at,
         e.is_driver, e.licence_no, e.licence_class, e.licence_expiry, e.skin_tone,
         (SELECT LISTAGG(s.skill_code, ',') WITHIN GROUP (ORDER BY s.skill_code) FROM employee_skills s WHERE s.employee_id = e.id) AS skills_csv,
         (SELECT v.vehicle_type FROM vehicle_assignments va JOIN vehicles v ON v.id = va.vehicle_id
           WHERE va.driver_id = e.id AND va.status = 'ACTIVE' FETCH FIRST 1 ROWS ONLY) AS holds_type,
         (SELECT v.code FROM vehicle_assignments va JOIN vehicles v ON v.id = va.vehicle_id
           WHERE va.driver_id = e.id AND va.status = 'ACTIVE' FETCH FIRST 1 ROWS ONLY) AS holds_code,
         (SELECT pr.name FROM project_assignments pa JOIN projects pr ON pr.id = pa.project_id
           WHERE pa.employee_id = e.id AND pa.end_date IS NULL FETCH FIRST 1 ROWS ONLY) AS current_project,
         ep.token AS card_photo_token,
         (SELECT av.token FROM users u JOIN user_avatars av ON av.user_id = u.id
           WHERE u.employee_id = e.id FETCH FIRST 1 ROWS ONLY) AS avatar_token
    FROM employees e LEFT JOIN positions p ON p.id = e.position_id
    LEFT JOIN employee_photos ep ON ep.employee_id = e.id`;

// Photo shown on the ID card: the HR-uploaded card photo, else the person's own profile photo, else the photo URL field.
const withPhoto = (row) => {
  if (!row) return row;
  const { card_photo_token: c, avatar_token: a, skills_csv: sk, ...rest } = row;
  return { ...rest, skills: sk ? sk.split(',') : [], has_card_photo: !!c, card_photo: c ? `/api/public/emp-photo/${c}` : a ? `/api/public/avatar/${a}` : row.photo_url || null };
};

const hideSalary = (row, req) => {
  row = withPhoto(row);
  // Just hired from an application (the transaction has committed): show the new login once and send it on Telegram.
  if (req.newLogin && !req.newLoginShown) {
    req.newLoginShown = true;
    const { appId, ...login } = req.newLogin;
    row = { ...row, new_login: login };
    if (login.telegram) import('../telegram/bot.js').then((b) => b.sendLoginToApplicant(appId, login)).catch(() => {});
  }
  if (can(req.user.role, 'employees', 'salary')) return row;
  const { basic_salary, allowance, bank_account, bakong_id, ...rest } = row;
  return rest;
};

export default crud({
  module: 'employees',
  table: 'employees',
  select: SELECT,
  search: ['emp_code', 'name_en', 'name_km', 'phone', 'position_name'], // national_id is encrypted (lib/fieldcrypt.js)
  filters: { status: 'status', department: 'department', position_id: 'position_id' },
  orderBy: 'emp_code ASC',
  schema,
  dateCols: ['dob', 'join_date', 'licence_expiry'],
  transform: hideSalary,
  async beforeCreate(db, data, req) {
    // Setting the starting salary is part of creating an employee, so it needs the salary permission.
    if (!can(req.user.role, 'employees', 'salary')) throw forbidden('Creating an employee sets their salary: the "See salaries" permission is required');
    // Every new employee is created from a scanned ID card or driving licence (checked here, not only in the form).
    const { id_document_id: docId, skills, application_id: appId, ...rest } = data;
    req.skills = skills;
    req.applicationId = appId;
    if (appId && !rest.bakong_id && (await features()).require_bakong_on_hire) throw bad('A Bakong account is required to hire (Settings → Features)', { field: 'bakong_id' });
    // The ID-card scan is optional: when one is given it is checked and linked; otherwise the employee is created without it.
    const doc = !docId ? null : await db.one(`SELECT id, doc_type, employee_id, uploaded_by, doc_number, TO_CHAR(expiry_date,'YYYY-MM-DD') AS expiry,
                                     CASE WHEN created_at > SYSTIMESTAMP - INTERVAL '1' DAY THEN 'Y' ELSE 'N' END AS fresh
                                FROM employee_documents WHERE id = :id FOR UPDATE`, { id: docId });
    if (docId) {
      if (!doc || !['NATIONAL_ID', 'DRIVING_LICENSE'].includes(doc.doc_type)) throw bad('The scan must be an ID card or a driving licence');
      if (doc.employee_id) throw bad('This scanned card already belongs to another employee');
      if (doc.uploaded_by !== req.user.id || doc.fresh !== 'Y') throw bad('Scan the card again (the scan must be yours and from the last 24 hours)');
      req.idScan = doc;
    }
    data = rest;
    await checkPositionSkills(db, data.position_id, skills, { fromApplication: !!appId });
    // A scanned driving licence fills the licence fields when they were left empty.
    if (doc?.doc_type === 'DRIVING_LICENSE') {
      data = { ...data, is_driver: data.is_driver === 'N' && !data.licence_no ? 'Y' : data.is_driver,
        licence_no: data.licence_no || doc.doc_number || null, licence_expiry: data.licence_expiry || doc.expiry || null };
    }
    const seq = await db.one('SELECT seq_emp_code.NEXTVAL AS n FROM dual');
    return { ...data, emp_code: `EMP-${String(seq.n).padStart(4, '0')}`, qr_token: randomToken(24) };
  },
  async afterCreate(db, id, data, req) {
    if (req.skills?.length) await saveSkills(db, id, req.skills);
    if (req.applicationId) await hireFromApplication(db, req.applicationId, id, req);
    // Added directly (not from an application): still give them a sign-in account + password, shown once to HR.
    else if ((await features()).auto_login_on_hire) await createEmployeeLogin(db, id, req);
    if (req.idScan) await db.exec('UPDATE employee_documents SET employee_id = :e WHERE id = :d', { e: id, d: req.idScan.id });
    await db.exec(`INSERT INTO salary_settings (employee_id, basic_salary, allowance, currency, effective_from, reason, created_by)
                   VALUES (:e, :b, :a, :c, TO_DATE(:d,'YYYY-MM-DD'), 'Initial salary', :u)`,
    { e: id, b: data.basic_salary, a: data.allowance || 0, c: data.salary_currency, d: data.join_date, u: req.user.id });
  },
  async beforeUpdate(db, data, old, req) {
    delete data.id_document_id;
    delete data.application_id;
    // Saved here: a request that only changes skills has no employee column left to update.
    if (data.position_id !== undefined || data.skills !== undefined) {
      const skills = data.skills ?? (await db.query('SELECT skill_code FROM employee_skills WHERE employee_id = :e', { e: old.id })).map((x) => x.skill_code);
      const pos = data.position_id !== undefined ? data.position_id : old.position_id;
      if (pos !== old.position_id || data.skills !== undefined) await checkPositionSkills(db, pos, skills);
    }
    if (data.skills !== undefined) { await saveSkills(db, old.id, data.skills, req); delete data.skills; }
    // Without the salary permission, salary/bank fields are never written (the user cannot even see them).
    if (can(req.user.role, 'employees', 'salary')) return data;
    const { basic_salary, allowance, salary_currency, bank_account, bakong_id, ...rest } = data;
    return rest;
  },
  async afterUpdate(db, id, data, old, req) {
    await db.exec('UPDATE employees SET updated_at = SYSTIMESTAMP WHERE id = :id', { id });
    const changed = ['basic_salary', 'allowance', 'salary_currency']
      .some((k) => data[k] !== undefined && String(data[k]) !== String(old[k]));
    if (changed) {
      await db.exec(`INSERT INTO salary_settings (employee_id, basic_salary, allowance, currency, effective_from, reason, created_by)
                     SELECT id, basic_salary, allowance, salary_currency, TRUNC(SYSDATE), 'Salary change', :u FROM employees WHERE id = :id`,
      { id, u: req.user.id });
    }
  },
  extra(r) {
    // ID-card photo (HR). Checked by file content, max 2 MB, stored in Oracle.
    const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024, files: 1 } });
    r.post('/:id/photo', allow('employees', 'edit'), upload.single('file'), ah(async (req, res) => {
      if (!req.file) throw new HttpError(400, 'Choose a photo');
      const mime = sniffMime(req.file.buffer);
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime)) throw new HttpError(400, 'Use a JPG, PNG or WebP photo');
      const emp = await one('SELECT id FROM employees WHERE id = :id', { id: req.params.id });
      if (!emp) throw notFound();
      const token = crypto.randomBytes(24).toString('base64url');
      await exec(`MERGE INTO employee_photos a USING (SELECT :e emp_id FROM dual) x ON (a.employee_id = x.emp_id)
                   WHEN MATCHED THEN UPDATE SET a.token = :t, a.mime_type = :m, a.content = :c, a.updated_by = :u, a.updated_at = SYSTIMESTAMP
                   WHEN NOT MATCHED THEN INSERT (employee_id, token, mime_type, content, updated_by) VALUES (x.emp_id, :t, :m, :c, :u)`,
      { e: emp.id, t: token, m: mime, c: { val: req.file.buffer, type: oracledb.BLOB }, u: req.user.id });
      await audit(req, 'EMPLOYEE_PHOTO_UPDATE', 'employees', emp.id, null, { bytes: req.file.size, mime });
      res.json({ ok: true, card_photo: `/api/public/emp-photo/${token}` });
    }));
    r.delete('/:id/photo', allow('employees', 'edit'), ah(async (req, res) => {
      await tx(async (db) => {
        const e = await db.one('SELECT emp_code, name_en FROM employees WHERE id = :id', { id: req.params.id });
        await trash(db, req, { table: 'employee_photos', where: 'employee_id = :id', binds: { id: req.params.id } }, { label: `ID-card photo: ${e?.emp_code || ''} ${e?.name_en || ''}`, recordId: req.params.id });
        await audit(req, 'EMPLOYEE_PHOTO_REMOVE', 'employees', req.params.id, null, null, db);
      });
      res.json({ ok: true });
    }));

    // Identify an employee from their QR (payload contains only a random token)
    r.get('/by-qr/:token', allow('employees', 'view'), ah(async (req, res) => {
      const emp = await one(`SELECT * FROM (${SELECT}) q WHERE q.qr_token = :t`, { t: req.params.token });
      if (!emp) throw notFound('No employee matches this QR code');
      res.json(hideSalary(emp, req));
    }));

    // Employment registration letter (printable) and its two digital signatures.
    r.get('/:id/registration-letter', allow('employees', 'view'), ah(async (req, res) => {
      res.json(await letterFor(req.params.id, { withSalary: can(req.user.role, 'employees', 'salary') }));
    }));
    // HR signs for the company, and the new employee signs on the HR device in person.
    r.post('/:id/registration-letter/sign', allow('employees', 'edit'), ah(async (req, res) => {
      await tx((db) => signLetter(db, req, req.params.id, req.body));
      res.json(await letterFor(req.params.id, { withSalary: can(req.user.role, 'employees', 'salary') }));
    }));

    // Full profile with history tabs (salary, attendance, loans, payslips, documents)
    r.get('/:id/profile', allow('employees', 'view'), ah(async (req, res) => {
      const emp = await one(`SELECT * FROM (${SELECT}) q WHERE q.id = :id`, { id: req.params.id });
      if (!emp) throw notFound();
      const id = req.params.id;
      const seePay = can(req.user.role, 'employees', 'salary');
      const [attendance, documents, assignments] = await Promise.all([
        query(`SELECT a.work_date, a.status, a.check_in, a.check_out, a.work_hours, a.is_late, a.method, p.name AS project_name
                 FROM attendance a LEFT JOIN projects p ON p.id = a.project_id
                WHERE a.employee_id = :id ORDER BY a.work_date DESC FETCH FIRST 60 ROWS ONLY`, { id }),
        query(`SELECT id, employee_id, doc_type, title, doc_number, expiry_date, file_name, mime_type, created_at, privacy,
                       CASE WHEN content IS NULL THEN 'N' ELSE 'Y' END AS has_file
                 FROM employee_documents WHERE employee_id = :id ORDER BY created_at DESC`, { id }).then((rows) => shapeRows(rows, req.user)),
        query(`SELECT pa.site_role, pa.start_date, pa.end_date, p.code, p.name FROM project_assignments pa
                 JOIN projects p ON p.id = pa.project_id WHERE pa.employee_id = :id ORDER BY pa.start_date DESC`, { id }),
      ]);
      const out = { employee: hideSalary(emp, req), attendance, documents, assignments };
      if (seePay) {
        Object.assign(out, {
          salaryHistory: await query(`SELECT basic_salary, allowance, currency, effective_from, reason, created_at
                                        FROM salary_settings WHERE employee_id = :id ORDER BY effective_from DESC, created_at DESC`, { id }),
          loans: await query(`SELECT id, loan_no, loan_date, principal, currency, monthly_deduction, repaid_amount,
                                     principal - repaid_amount AS remaining, status FROM employee_loans
                               WHERE employee_id = :id ORDER BY loan_date DESC`, { id }),
          payslips: await query(`SELECT py.id, pp.period_month, pp.status AS period_status, py.gross_salary, py.net_salary, py.currency,
                                        py.payment_status, ps.payslip_no
                                   FROM payrolls py JOIN payroll_periods pp ON pp.id = py.period_id
                                   LEFT JOIN payslips ps ON ps.payroll_id = py.id
                                  WHERE py.employee_id = :id AND pp.status <> 'CANCELLED' ORDER BY pp.period_month DESC`, { id }),
        });
      }
      res.json(out);
    }));
  },
});
