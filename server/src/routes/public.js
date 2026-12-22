// Public, unauthenticated endpoints. Reveal only what is needed to confirm authenticity — never salary amounts.
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { one, exec, tx } from '../db.js';
import { checkVerification } from '../lib/docverify.js';
import { ah, bad } from '../lib/util.js';

const r = Router();

// Profile photo by its random token (changes on every upload; never by user id).
r.get('/avatar/:token', ah(async (req, res) => {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(req.params.token)) return res.status(404).end();
  const a = await one('SELECT mime_type, content FROM user_avatars WHERE token = :t', { t: req.params.token });
  if (!a) return res.status(404).end();
  res.set({ 'Content-Type': a.mime_type, 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'" });
  res.send(a.content);
}));

// Employee ID-card photo, same rules as profile photos.
r.get('/emp-photo/:token', ah(async (req, res) => {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(req.params.token)) return res.status(404).end();
  const a = await one('SELECT mime_type, content FROM employee_photos WHERE token = :t', { t: req.params.token });
  if (!a) return res.status(404).end();
  res.set({ 'Content-Type': a.mime_type, 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'" });
  res.send(a.content);
}));

// Brand logo uploaded by a super admin, by its random token (changes on every upload).
r.get('/brand-asset/:token', ah(async (req, res) => {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(req.params.token)) return res.status(404).end();
  const a = await one('SELECT mime_type, content FROM brand_assets WHERE token = :t', { t: req.params.token });
  if (!a) return res.status(404).end();
  res.set({ 'Content-Type': a.mime_type, 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff' });
  res.send(a.content);
}));

// Portal chat attachment (image or file) by its random token. Unguessable token gates access,
// the same pattern as profile photos — only someone sent the link in a thread can see it.
r.get('/msg-file/:token', ah(async (req, res) => {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(req.params.token)) return res.status(404).end();
  const a = await one('SELECT kind, attach_name, attach_mime, attach_data FROM portal_messages WHERE attach_token = :t', { t: req.params.token });
  if (!a || !a.attach_data) return res.status(404).end();
  const name = a.attach_name || 'file';
  const disp = (a.kind === 'IMAGE' || a.kind === 'VOICE') ? 'inline' : 'attachment';
  res.set({
    'Content-Type': a.attach_mime || 'application/octet-stream',
    'Content-Disposition': `${disp}; filename*=UTF-8''${encodeURIComponent(name)}`,
    'Cache-Control': 'public, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'",
  });
  res.send(a.attach_data);
}));

r.use(rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: true, legacyHeaders: false }));

// Document verification (number + 6-digit code, typed or from the QR). Few tries per connection: 6 digits are guessable.
const verifyLimit = rateLimit({ windowMs: 10 * 60_000, limit: 15, standardHeaders: true, legacyHeaders: false,
  message: { error: 'Too many checks from this connection — try again in 10 minutes' } });
r.get('/verify-doc', verifyLimit, ah(async (req, res) => {
  const v = await tx((db) => checkVerification(db, req.query.no, req.query.code));
  if (!v) return res.status(404).json({ error: 'No document matches this number and code' });
  res.json(v);
}));

r.get('/verify/payslip/:token', ah(async (req, res) => {
  const token = req.params.token;
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) throw bad('Invalid code');
  const p = await one(`
    SELECT ps.payslip_no, ps.issued_at, pp.period_month, pp.status AS period_status, py.payment_status, e.emp_code, e.name_en, e.name_km
      FROM payslips ps JOIN payrolls py ON py.id = ps.payroll_id JOIN payroll_periods pp ON pp.id = py.period_id
      JOIN employees e ON e.id = py.employee_id WHERE ps.verify_token = :t`, { t: token });
  await exec(`INSERT INTO qr_verifications (qr_kind, token_hint, result, ip_address) VALUES ('PAYSLIP', :h, :r, :ip)`,
    { h: token.slice(0, 6), r: p ? 'VALID' : 'NOT_FOUND', ip: req.ip?.slice(0, 60) });
  if (!p) return res.status(404).json({ valid: false });
  const company = await one(`SELECT setting_value v FROM company_settings WHERE setting_key = 'company_name_en'`);
  // Mask the name partially: enough to match the holder, not enough to harvest.
  const mask = (s) => (s || '').split(' ').map((w) => (w.length <= 2 ? w : w[0] + '•'.repeat(Math.min(w.length - 2, 4)) + w.slice(-1))).join(' ');
  res.json({ valid: true, company: company?.v, payslip_no: p.payslip_no, period: p.period_month, issued_at: p.issued_at,
    status: p.payment_status === 'PAID' ? 'PAID' : p.period_status, employee_code: p.emp_code, employee_name: mask(p.name_en) });
}));

// QR on the printed ID card. Confirms the card is genuine and whether the person still works here, and shows
// who they are at work: name, position, department, crew (and whether they lead it) and skills (shared/skills.js).
// Never salary, phone, ID number, address or bank details.
r.get('/verify/employee/:token', ah(async (req, res) => {
  const token = req.params.token;
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) throw bad('Invalid code');
  const e = await one(`
    SELECT e.id, e.emp_code, e.name_en, e.name_km, e.status, p.name_en AS position_en, p.name_km AS position_km,
           NVL(e.department, p.department) AS department, ep.token AS photo_token,
           (SELECT LISTAGG(s.skill_code, ',') WITHIN GROUP (ORDER BY s.skill_code) FROM employee_skills s WHERE s.employee_id = e.id) AS skills_csv
      FROM employees e LEFT JOIN positions p ON p.id = e.position_id LEFT JOIN employee_photos ep ON ep.employee_id = e.id
     WHERE e.qr_token = :t`, { t: token });
  await exec(`INSERT INTO qr_verifications (qr_kind, token_hint, result, ip_address) VALUES ('EMPLOYEE', :h, :r, :ip)`,
    { h: token.slice(0, 6), r: e ? (e.status === 'ACTIVE' ? 'VALID' : 'INACTIVE') : 'NOT_FOUND', ip: req.ip?.slice(0, 60) });
  if (!e) return res.status(404).json({ valid: false });
  // The crew they lead, else the crew they are a member of now.
  const crew = await one(`
    SELECT * FROM (
      SELECT c.code, c.name, 'FOREMAN' AS crew_role, pr.name AS project, 1 AS o FROM crews c LEFT JOIN projects pr ON pr.id = c.project_id
       WHERE c.foreman_id = :id AND c.status = 'ACTIVE'
      UNION ALL
      SELECT c.code, c.name, 'MEMBER', pr.name, 2 FROM crew_members m JOIN crews c ON c.id = m.crew_id LEFT JOIN projects pr ON pr.id = c.project_id
       WHERE m.employee_id = :id AND m.left_on IS NULL AND c.status = 'ACTIVE'
    ) ORDER BY o FETCH FIRST 1 ROWS ONLY`, { id: e.id });
  const company = await one(`SELECT setting_value v FROM company_settings WHERE setting_key = 'company_name_en'`);
  res.json({
    valid: true, active: e.status === 'ACTIVE', status: e.status, company: company?.v, employee_code: e.emp_code,
    employee_name: e.name_en, employee_name_km: e.name_km, position_en: e.position_en, position_km: e.position_km,
    department: e.department, skills: e.skills_csv ? e.skills_csv.split(',') : [],
    crew: crew ? { code: crew.code, name: crew.name, role: crew.crew_role, project: crew.project } : null,
    photo: e.photo_token ? `/api/public/emp-photo/${e.photo_token}` : null,
  });
}));

export default r;
