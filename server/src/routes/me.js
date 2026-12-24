// Employee self-service: only ever returns the signed-in employee's own data.
import { Router } from 'express';
import { z } from 'zod';
import { query, one, tx } from '../db.js';
import { ah, parse, bad, audit, nextNumber, todayKH, notify } from '../lib/util.js';
import { positiveMoney, optText } from '../lib/schemas.js';
import { D } from '../lib/money.js';
import { balanceFor, submitLeave, cancelLeave } from './leave.js';
import { date } from '../lib/schemas.js';
import { randomToken, sha256 } from '../lib/util.js';
import { botInfo, sayToEmployee } from '../telegram/bot.js';
import { notifyBotInfo } from '../telegram/notifybot.js';
import { letterFor, signLetter } from '../lib/regletter.js';

const r = Router();

r.get('/', ah(async (req, res) => {
  const me = req.user.employeeId;
  if (!me) return res.json({ employee: null });
  const today = todayKH();
  const [employee, todayAtt, month, loans, lastPay, project, recent, leaves, leaveBalance] = await Promise.all([
    one(`SELECT e.id, e.emp_code, e.name_en, e.name_km, e.gender, e.dob, e.phone, e.email, e.address, e.join_date, e.status, e.photo_url,
                e.qr_token, e.salary_currency, e.skin_tone, p.name_en AS position_name,
                (SELECT LISTAGG(s.skill_code, ',') WITHIN GROUP (ORDER BY s.skill_code) FROM employee_skills s WHERE s.employee_id = e.id) AS skills_csv,
                (SELECT v.vehicle_type FROM vehicle_assignments va JOIN vehicles v ON v.id = va.vehicle_id
                  WHERE va.driver_id = e.id AND va.status = 'ACTIVE' FETCH FIRST 1 ROWS ONLY) AS holds_type,
                (SELECT v.code FROM vehicle_assignments va JOIN vehicles v ON v.id = va.vehicle_id
                  WHERE va.driver_id = e.id AND va.status = 'ACTIVE' FETCH FIRST 1 ROWS ONLY) AS holds_code, p.name_km AS position_name_km, NVL(e.department, p.department) department
           FROM employees e LEFT JOIN positions p ON p.id = e.position_id WHERE e.id = :me`, { me }),
    one(`SELECT status, check_in, check_out, work_hours, is_late, method, am_in, pm_in, am_late, pm_late FROM attendance WHERE employee_id = :me AND work_date = TO_DATE(:d,'YYYY-MM-DD')`, { me, d: today }),
    one(`SELECT COUNT(CASE WHEN status='PRESENT' THEN 1 END) present, COUNT(CASE WHEN status='ABSENT' THEN 1 END) absent,
                COUNT(CASE WHEN is_late='Y' THEN 1 END) late, NVL(SUM(work_hours),0) hours
           FROM attendance WHERE employee_id = :me AND TO_CHAR(work_date,'YYYY-MM') = :m`, { me, m: today.slice(0, 7) }),
    query(`SELECT loan_no, loan_date, principal, repaid_amount, principal - repaid_amount remaining, monthly_deduction, currency, status, disbursed_at, disburse_method
             FROM employee_loans WHERE employee_id = :me ORDER BY loan_date DESC`, { me }),
    one(`SELECT py.id, pp.period_month, py.net_salary, py.gross_salary, py.currency, py.payment_status FROM payrolls py JOIN payroll_periods pp ON pp.id = py.period_id
          WHERE py.employee_id = :me AND pp.status IN ('LOCKED','PAID') ORDER BY pp.period_month DESC FETCH FIRST 1 ROWS ONLY`, { me }),
    one(`SELECT p.id, p.code, p.name, p.name_km, p.progress, p.status, p.location, p.photo_url, a.site_role FROM project_assignments a JOIN projects p ON p.id = a.project_id
          WHERE a.employee_id = :me AND a.end_date IS NULL ORDER BY a.start_date DESC FETCH FIRST 1 ROWS ONLY`, { me }),
    query(`SELECT a.work_date, a.status, a.check_in, a.check_out, a.work_hours, a.is_late, a.method, p.name project_name FROM attendance a
             LEFT JOIN projects p ON p.id = a.project_id WHERE a.employee_id = :me ORDER BY a.work_date DESC FETCH FIRST 31 ROWS ONLY`, { me }),
    query(`SELECT l.id, l.leave_no, l.leave_type, t.name_en type_en, t.name_km type_km, t.color type_color, l.start_date, l.end_date, l.half_day, l.days,
                  l.reason, l.status, l.decision_note, l.decided_at, l.created_at
             FROM leave_requests l JOIN leave_types t ON t.code = l.leave_type WHERE l.employee_id = :me ORDER BY l.start_date DESC FETCH FIRST 20 ROWS ONLY`, { me }),
    balanceFor({ query, one }, me, Number(today.slice(0, 4))),
  ]);
  if (employee) { employee.skills = employee.skills_csv ? employee.skills_csv.split(',') : []; delete employee.skills_csv; }
  res.json({ employee, today: todayAtt, month, loans, lastPay, project, recent, leaves, leaveBalance });
}));

// The skin colour of the employee's own 3D figure (home page / profile).
// My own ID card (Profile): only the fields printed on the card, never salary or ID numbers.
r.get('/card', ah(async (req, res) => {
  if (!req.user.employeeId) return res.json(null);
  const e = await one(`SELECT e.id, e.emp_code, e.name_en, e.name_km, e.join_date, e.photo_url, e.qr_token, e.status,
                             p.name_en position_name, p.name_km position_name_km, NVL(e.department, p.department) department,
                             ep.token card_photo_token,
                             (SELECT av.token FROM users u JOIN user_avatars av ON av.user_id = u.id WHERE u.employee_id = e.id FETCH FIRST 1 ROWS ONLY) avatar_token
                        FROM employees e LEFT JOIN positions p ON p.id = e.position_id LEFT JOIN employee_photos ep ON ep.employee_id = e.id
                       WHERE e.id = :me`, { me: req.user.employeeId });
  if (!e) return res.json(null);
  const { card_photo_token: c, avatar_token: av, ...rest } = e;
  res.json({ ...rest, card_photo: c ? `/api/public/emp-photo/${c}` : av ? `/api/public/avatar/${av}` : e.photo_url || null });
}));

r.put('/skin-tone', ah(async (req, res) => {
  const me = req.user.employeeId;
  if (!me) throw bad('Your login is not linked to an employee record');
  const { skin_tone } = parse(z.object({ skin_tone: z.string().regex(/^#[0-9a-fA-F]{6}$/) }), req.body);
  await tx((db) => db.exec('UPDATE employees SET skin_tone = :s WHERE id = :me', { s: skin_tone, me }));
  res.json({ ok: true, skin_tone });
}));

// Employees may request a salary advance; it is created PENDING for the accountant to approve.
r.post('/loan-request', ah(async (req, res) => {
  const me = req.user.employeeId;
  if (!me) throw bad('Your login is not linked to an employee record');
  const d = parse(z.object({ principal: positiveMoney, monthly_deduction: positiveMoney, reason: optText(500) }), req.body);
  if (D(d.monthly_deduction).gt(d.principal)) throw bad('Monthly deduction cannot exceed the amount');
  await tx(async (db) => {
    const emp = await db.one('SELECT salary_currency, basic_salary FROM employees WHERE id = :me', { me });
    const pending = await db.one(`SELECT COUNT(*) n FROM employee_loans WHERE employee_id = :me AND status = 'PENDING'`, { me });
    if (Number(pending.n) > 0) throw bad('You already have a pending request');
    if (D(d.monthly_deduction).gt(emp.basic_salary)) throw bad('Monthly deduction cannot exceed your basic salary');
    const today = todayKH();
    const no = await nextNumber(db, 'employee_loans', 'loan_no', `LN-${today.slice(0, 4)}-`, 4);
    await db.exec(`INSERT INTO employee_loans (loan_no, employee_id, loan_date, principal, currency, monthly_deduction, reason, status, created_by)
                   VALUES (:no, :me, TO_DATE(:d,'YYYY-MM-DD'), :p, :c, :m, :r, 'PENDING', :u)`,
    { no, me, d: today, p: d.principal, c: emp.salary_currency, m: d.monthly_deduction, r: d.reason, u: req.user.id });
    await notify(db, { role: 'ACCOUNTANT', title: `Salary advance request ${no}`, message: `${req.user.name}: ${d.principal} ${emp.salary_currency}`, link: '/loans', severity: 'WARN' });
    await audit(req, 'LOAN_REQUEST', 'employee_loans', no, null, d, db);
  });
  res.status(201).json({ ok: true });
}));

// Employees ask for leave themselves; HR / Admin decide.
r.post('/leave', ah(async (req, res) => {
  const me = req.user.employeeId;
  if (!me) throw bad('Your login is not linked to an employee record');
  const d = parse(z.object({ leave_type: z.string().trim().toUpperCase().max(20), start_date: date, end_date: date,
    half_day: z.enum(['N', 'AM', 'PM']).default('N'), reason: optText(500), contact_phone: optText(30) }), req.body);
  const minStart = new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10);
  if (d.start_date < minStart) throw bad('Leave more than 14 days in the past must be entered by HR');
  if (!d.reason) throw bad('Please write a short reason');
  res.status(201).json(await tx((db) => submitLeave(db, { ...d, employee_id: me }, req)));
}));
r.post('/leave/:id/cancel', ah(async (req, res) => res.json(await cancelLeave(req, req.params.id, { asOwner: true }))));

// ---------- My employment registration letter ----------
r.get('/registration-letter', ah(async (req, res) => {
  if (!req.user.employeeId) throw bad('Your login is not linked to an employee');
  res.json(await letterFor(req.user.employeeId, { withSalary: true })); // their own salary
}));
r.post('/registration-letter/sign', ah(async (req, res) => {
  if (!req.user.employeeId) throw bad('Your login is not linked to an employee');
  await tx((db) => signLetter(db, req, req.user.employeeId, req.body, { onlyParty: 'EMPLOYEE' }));
  res.json(await letterFor(req.user.employeeId, { withSalary: true }));
}));

// ---------- Telegram: chat with the company bot ----------
// Status: is my Telegram linked, and the bot's name.
r.get('/telegram', ah(async (req, res) => {
  const me = req.user.employeeId;
  if (!me) throw bad('Only employees can link Telegram');
  const [link, bot, nbot] = await Promise.all([
    one(`SELECT l.tg_username, l.linked_at, n.active notify_active FROM telegram_links l
          LEFT JOIN telegram_notify_chats n ON n.chat_id = l.chat_id WHERE l.employee_id = :me`, { me }),
    botInfo().catch(() => null),
    notifyBotInfo().catch(() => null),
  ]);
  res.json({ linked: !!link, tg_username: link?.tg_username || null, linked_at: link?.linked_at || null, bot: bot?.username || null,
    notify_bot: nbot?.username || null, notify_on: link?.notify_active === 'Y' });
}));

// One-time link (15 minutes): open it in Telegram and press Start.
r.post('/telegram/link', ah(async (req, res) => {
  const me = req.user.employeeId;
  if (!me) throw bad('Only employees can link Telegram');
  const bot = await botInfo().catch(() => null);
  if (!bot) throw bad('The Telegram bot is not set up on the server yet (TELEGRAM_BOT_TOKEN)');
  const code = randomToken(18);
  await tx(async (db) => {
    await db.exec('DELETE FROM telegram_link_codes WHERE employee_id = :me OR expires_at < SYSTIMESTAMP', { me });
    await db.exec(`INSERT INTO telegram_link_codes (code_hash, employee_id, expires_at) VALUES (:h, :me, SYSTIMESTAMP + INTERVAL '15' MINUTE)`, { h: sha256(code), me });
  });
  res.json({ url: `https://t.me/${bot.username}?start=${code}`, bot: bot.username, expires_in: 900 });
}));

r.delete('/telegram', ah(async (req, res) => {
  const me = req.user.employeeId;
  const link = await one('SELECT chat_id FROM telegram_links WHERE employee_id = :me', { me });
  await tx(async (db) => {
    await db.exec('DELETE FROM telegram_links WHERE employee_id = :me', { me });
    await audit(req, 'TELEGRAM_UNLINK', 'employees', me, null, null, db);
  });
  if (link) sayToEmployee(link.chat_id, '🔓 Telegram ត្រូវបានផ្ដាច់ពីគណនី RCCMS · Unlinked.').catch(() => {});
  res.json({ ok: true });
}));

export default r;
