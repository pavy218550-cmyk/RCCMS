// Job applications.
//  publicApply (no login): GET /api/apply/info, POST /api/apply — rate limited, photos checked by content.
//  default (HR, "employees" permission): list, open with photos, change status, prepare hiring.
import { Router } from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { query, one, tx, oracledb } from '../db.js';
import { allow } from '../auth.js';
import { ah, parse, bad, conflict, notFound, audit, getSettings, HttpError } from '../lib/util.js';
import { seal } from '../lib/vault.js';
import { sealField } from '../lib/fieldcrypt.js';
import { createApplication, applicationFiles, APP_SELECT, shapeApp, addAppEvent, applicationTimeline, onApplicationDecision } from '../lib/jobs.js';
import { verificationFor } from '../lib/docverify.js';
import { features } from '../lib/features.js';
import { MACHINE_SKILLS } from '../../../shared/skills.js';
import { BAKONG_ID } from '../../../shared/khqr.js';
import { sha256 } from '../lib/util.js';
import { announce, tellApplicant, botInfo } from '../telegram/bot.js';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 6 * 1024 * 1024, files: 3 } });

// ---------- public ----------
export const publicApply = Router();

publicApply.get('/info', ah(async (req, res) => {
  const c = await getSettings();
  let bot = null;
  try { bot = await botInfo(); } catch { /* Telegram unreachable: the web form still works */ }
  res.json({ company_en: c.company_name_en, company_km: c.company_name_km, phone: c.company_phone, bot: bot?.username || null, open: (await features()).job_applications_open });
}));

publicApply.post('/', rateLimit({ windowMs: 60 * 60_000, limit: 5, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many applications from this connection — try again later' } }),
  upload.fields([{ name: 'photo', maxCount: 1 }, { name: 'card', maxCount: 1 }]), ah(async (req, res) => {
    if (!(await features()).job_applications_open) throw new HttpError(403, 'We are not accepting job applications at the moment');
    let body;
    try { body = JSON.parse(req.body.data || '{}'); } catch { throw bad('Invalid form'); }
    const card = req.files?.card?.[0]?.buffer;
    const app = await createApplication(body, { PHOTO: req.files?.photo?.[0]?.buffer, ID_CARD: card, LICENCE: card }, { source: 'WEB', ip: req.ip });
    announce(app.id).catch((e) => console.warn('[telegram] announce failed:', e.message));
    res.status(201).json(app);
  }));

// Track an application with the private code given after sending it (web page and Telegram deep link).
publicApply.get('/track/:code', rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: true, legacyHeaders: false }), ah(async (req, res) => {
  const code = req.params.code;
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(code)) throw notFound('Unknown tracking code');
  const t = await tx((db) => applicationTimeline(db, 'track_hash = :h', { h: sha256(code) }));
  if (!t) throw notFound('Unknown tracking code');
  let bot = null;
  try { bot = (await botInfo())?.username || null; } catch { /* offline */ }
  const { id, ...pub } = t;
  const ff = await features();
  res.json({ ...pub, events: pub.events.map(({ note, ...e }) => e), bot, // HR notes stay internal
    bakong: { asked: ff.ask_bakong_on_pass && ['ACCEPTED', 'HIRED'].includes(t.status), set: t.bakong_set, hint: t.bakong_hint } });
}));

// After passing the interview the applicant gives their Bakong account (for salaries by KHQR). Kept encrypted;
// copied to the employee record on hire (or straight into it when already hired and the employee has none).
publicApply.post('/track/:code/bakong', rateLimit({ windowMs: 60_000, limit: 10, standardHeaders: true, legacyHeaders: false }), ah(async (req, res) => {
  const code = req.params.code;
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(code)) throw notFound('Unknown tracking code');
  if (!(await features()).ask_bakong_on_pass) throw new HttpError(403, 'Not available');
  const { bakong_id: bid } = parse(z.object({ bakong_id: z.string().trim().toLowerCase().regex(BAKONG_ID, 'A Bakong account looks like name@bank (e.g. sok_dara@aclb)') }), req.body);
  await tx(async (db) => {
    const a = await db.one('SELECT id, app_no, status, employee_id FROM job_applications WHERE track_hash = :h FOR UPDATE', { h: sha256(code) });
    if (!a) throw notFound('Unknown tracking code');
    if (!['ACCEPTED', 'HIRED'].includes(a.status)) throw bad('You can add it after passing the interview');
    await db.exec('UPDATE job_applications SET bakong_id = :b WHERE id = :id', { b: sealField(bid), id: a.id });
    if (a.employee_id) await db.exec('UPDATE employees SET bakong_id = :b WHERE id = :e AND bakong_id IS NULL', { b: sealField(bid), e: a.employee_id });
    await audit(req, 'APPLICANT_BAKONG_SET', 'job_applications', a.app_no, null, { bakong_id: '[encrypted]' }, db);
  });
  res.json({ ok: true });
}));

// ---------- HR ----------
// HR sees that an applicant gave a Bakong account (and its bank), not the account itself; it is copied on hire.
const maskBakong = ({ bakong_id: b, ...a }) => ({ ...a, has_bakong: !!b, bakong_hint: b ? String(b).replace(/^(.{2}).*(@.*)$/, '$1•••$2') : null });
const r = Router();

r.get('/', allow('recruitment', 'view'), ah(async (req, res) => {
  const status = String(req.query.status || '');
  const rows = await query(`${APP_SELECT} ${status ? 'WHERE a.status = :s' : ''} ORDER BY a.created_at DESC FETCH FIRST 200 ROWS ONLY`, status ? { s: status } : {});
  const counts = await query(`SELECT status, COUNT(*) n FROM job_applications GROUP BY status`);
  res.json({ rows: rows.map(shapeApp).map(maskBakong), counts: Object.fromEntries(counts.map((c) => [c.status, Number(c.n)])) });
}));

r.get('/:id', allow('recruitment', 'view'), ah(async (req, res) => {
  const a = shapeApp(await one(`${APP_SELECT} WHERE a.id = :id`, { id: req.params.id }));
  if (!a) throw notFound();
  const files = await tx((db) => applicationFiles(db, a.id));
  await audit(req, 'VIEW', 'job_applications', a.app_no, null, null);
  const verification = await tx((db) => verificationFor(db, 'INTERVIEW_PASS', a.id));
  res.json({ ...maskBakong(a), verification, files: files.map((f) => ({ kind: f.kind, url: `data:${f.mime_type};base64,${f.buffer.toString('base64')}` })) });
}));

const statusSchema = z.object({ status: z.enum(['NEW', 'REVIEWING', 'ACCEPTED', 'REJECTED']), note: z.string().trim().max(500).optional().nullable() });
r.post('/:id/status', allow('recruitment', 'edit'), ah(async (req, res) => {
  const d = parse(statusSchema, req.body);
  const a = await one('SELECT id, app_no, status FROM job_applications WHERE id = :id', { id: req.params.id });
  if (!a) throw notFound();
  if (a.status === 'HIRED') throw conflict('Already hired');
  await tx(async (db) => {
    await db.exec(`UPDATE job_applications SET status = :s, decision_note = :n, decided_by = :u, decided_at = SYSTIMESTAMP WHERE id = :id`,
      { s: d.status, n: d.note || null, u: req.user.id, id: a.id });
    if (d.status !== a.status) { await addAppEvent(db, a.id, d.status, d.note); await onApplicationDecision(db, a.id, d.status, req.user.id); }
    await audit(req, `JOB_APP_${d.status}`, 'job_applications', a.app_no, { status: a.status }, d, db);
  });
  tellApplicant(a.id).catch(() => {});
  res.json({ ok: true });
}));

/**
 * Hire: copy the applicant's card photo into the document vault (as the current user's fresh scan, which the
 * new-employee form requires) and return the values to pre-fill the form. The employee is created by the normal form.
 */
r.post('/:id/prepare-hire', allow('recruitment', 'edit'), ah(async (req, res) => {
  const a = shapeApp(await one(`${APP_SELECT} WHERE a.id = :id`, { id: req.params.id }));
  if (!a) throw notFound();
  if (a.status === 'HIRED') throw conflict(`Already hired as ${a.emp_code}`);
  const out = await tx(async (db) => {
    const files = await applicationFiles(db, a.id);
    const card = files.find((f) => f.kind === 'ID_CARD' || f.kind === 'LICENCE');
    if (!card) throw bad('This application has no card photo');
    const docType = a.id_doc_type === 'DRIVING_LICENSE' ? 'DRIVING_LICENSE' : 'NATIONAL_ID';
    // The same application prepared twice reuses its earlier copy (the vault refuses identical files).
    const hash = crypto.createHash('sha256').update(card.buffer).digest('hex');
    const prev = await db.one('SELECT id, employee_id FROM employee_documents WHERE sha256 = :h', { h: hash });
    let docId = prev?.id;
    if (prev?.employee_id) throw conflict('This card already belongs to an employee');
    if (prev) await db.exec(`UPDATE employee_documents SET uploaded_by = :u, created_at = SYSTIMESTAMP WHERE id = :id`, { u: req.user.id, id: prev.id });
    else {
      const s = seal(card.buffer);
      const ins = await db.exec(`
        INSERT INTO employee_documents (doc_type, title, doc_number, expiry_date, file_name, mime_type, file_size, content, enc_alg, sha256, uploaded_by, privacy, notes)
        VALUES (:t, :title, :num, TO_DATE(:exp,'YYYY-MM-DD'), :fn, :m, :sz, :c, :alg, :h, :u, 'STAFF', :notes) RETURNING id INTO :id`,
      { t: docType, title: `${docType === 'DRIVING_LICENSE' ? 'Driving licence' : 'National ID'} – ${a.name_en || a.full_name}`.slice(0, 200), num: sealField(a.id_number),
        exp: a.licence_expiry, fn: `${a.app_no}-card.jpg`, m: card.mime_type, sz: card.buffer.length, c: { val: s.content, type: oracledb.BLOB },
        alg: s.alg, h: hash, u: req.user.id, notes: `From job application ${a.app_no}`, id: { dir: oracledb.BIND_OUT, type: oracledb.STRING, maxSize: 32 } });
      docId = ins.outBinds.id[0];
    }
    await audit(req, 'JOB_APP_PREPARE_HIRE', 'job_applications', a.app_no, null, { document_id: docId }, db);
    return docId;
  });
  const driver = a.skills.some((s) => MACHINE_SKILLS.includes(s));
  // The position comes from the skills the applicant chose, the most specific first:
  // foreman → machine operator / driver → trade (mechanic, welder…) → general laborer.
  const posRows = await query('SELECT id, skill_code FROM positions WHERE skill_code IS NOT NULL');
  const bySkill = Object.fromEntries(posRows.map((p) => [p.skill_code, p.id]));
  const rank = (k) => (k === 'FOREMAN' ? 0 : MACHINE_SKILLS.includes(k) ? 1 : k === 'LABORER' ? 3 : 2);
  const order = [...a.skills].sort((x, y) => rank(x) - rank(y));
  const positionId = order.map((k) => bySkill[k]).find(Boolean) || '';
  res.json({ document_id: out, prefill: {
    application_id: a.id, position_id: positionId, bakong_id: a.bakong_id || '', name_km: a.full_name, name_en: a.name_en || '', gender: a.gender, dob: a.dob || '', phone: a.phone, address: a.address || '',
    national_id: a.id_doc_type === 'NATIONAL_ID' ? a.id_number || '' : '', skills: a.skills,
    is_driver: driver ? 'Y' : 'N', licence_no: a.id_doc_type === 'DRIVING_LICENSE' ? a.id_number || '' : '', licence_class: a.licence_class || '', licence_expiry: a.licence_expiry || '',
  } });
}));

export default r;
