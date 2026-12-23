// Document store: ID cards, licences, contracts, certificates... per employee, private by default.
//
// Who can OPEN a document (privacy):
//   STAFF      roles with documents.view            + the employee it belongs to
//   RESTRICTED roles with documents.restricted      + the employee
//   PRIVATE    only the employee (no role, not even Super Admin). Others see a locked row without any details.
// Files are encrypted at rest (lib/vault.js) and every opening is written to the audit log, which the
// employee can read ("who opened my documents").
import { Router } from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import { z } from 'zod';
import { query, one, tx, oracledb } from '../db.js';
import { requireAuth, allow } from '../auth.js';
import { can } from '../lib/permissions.js';
import { ah, parse, bad, conflict, notFound, forbidden, audit, HttpError } from '../lib/util.js';
import { optDate, optId, optText } from '../lib/schemas.js';
import { seal, open as unseal } from '../lib/vault.js';
import { sealField } from '../lib/fieldcrypt.js';
import { trash } from '../lib/trash.js';

const r = Router();
const MAX = 8 * 1024 * 1024;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX, files: 1 } });

const MAGIC = [
  { mime: 'image/jpeg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: 'image/png', test: (b) => b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { mime: 'image/webp', test: (b) => b.slice(0, 4).toString() === 'RIFF' && b.slice(8, 12).toString() === 'WEBP' },
  { mime: 'application/pdf', test: (b) => b.slice(0, 5).toString() === '%PDF-' },
];
export const sniffMime = (buf) => MAGIC.find((m) => m.test(buf))?.mime || null;

// Personal / employment documents (what an employee may upload for themselves) and company paperwork.
export const PERSONAL_TYPES = ['NATIONAL_ID', 'FOREIGN_ID', 'PASSPORT', 'DRIVING_LICENSE', 'FAMILY_BOOK', 'BIRTH_CERTIFICATE', 'CV',
  'CERTIFICATE', 'MEDICAL', 'CONTRACT', 'BANK_BOOK', 'POLICE_RECORD', 'PHOTO', 'OTHER'];
const DOC_TYPES = [...PERSONAL_TYPES, 'FUEL_RECEIPT', 'MAINTENANCE_INVOICE', 'EXPENSE_RECEIPT'];
const PRIVACY = ['STAFF', 'RESTRICTED', 'PRIVATE'];

const meta = z.object({
  employee_id: optId,
  doc_type: z.enum(DOC_TYPES),
  title: optText(200),
  doc_number: optText(60),
  issue_date: optDate,
  expiry_date: optDate,
  notes: optText(500),
  privacy: z.enum(PRIVACY).optional(),
});

// ---------- Access rules (used here and by employees / OCR / dashboard / reports) ----------
const isOwner = (d, user) => !!(d.employee_id && user.employeeId && d.employee_id === user.employeeId);
/** Can this user open / read the details of this document? */
export function canOpen(d, user) {
  if (isOwner(d, user)) return true;
  if (d.privacy === 'PRIVATE') return false;
  if (d.privacy === 'RESTRICTED') return can(user.role, 'documents', 'restricted');
  return can(user.role, 'documents', 'view');
}
/** SQL condition: documents (alias d) this user can open. Use with the returned binds. */
export function visibleSql(user, alias = 'd') {
  const parts = [`${alias}.employee_id = :vis_me`];
  if (can(user.role, 'documents', 'view')) parts.push(`${alias}.privacy = 'STAFF'`);
  if (can(user.role, 'documents', 'restricted')) parts.push(`${alias}.privacy = 'RESTRICTED'`);
  return { sql: `(${parts.join(' OR ')})`, binds: { vis_me: user.employeeId || '-' } };
}
/** A row someone may know exists but may not read: keep only who it belongs to and that it is locked. */
export const lockRow = (d) => ({ id: d.id, employee_id: d.employee_id, emp_code: d.emp_code, employee_name: d.employee_name,
  employee_name_km: d.employee_name_km, privacy: d.privacy, locked: true, created_at: d.created_at });

// ---------- Files ----------
const sign = (id, exp, uid) => crypto.createHmac('sha256', process.env.JWT_SECRET).update(`${id}.${exp}.${uid}`).digest('base64url');

/** Short-lived signed link (5 min, tied to the user who asked) so <img>/<iframe> can show private files. */
r.get('/:id/file', ah(async (req, res, next) => {
  const { sig, exp, u } = req.query;
  if (sig && exp && u) {
    const a = Buffer.from(String(sig));
    const b = Buffer.from(sign(req.params.id, String(exp), String(u)));
    const valid = Number(exp) > Date.now() / 1000 && a.length === b.length && crypto.timingSafeEqual(a, b);
    if (!valid) throw new HttpError(403, 'Link expired or invalid');
    const x = await one(`SELECT id, email, role_code, employee_id FROM users WHERE id = :id AND status = 'ACTIVE'`, { id: String(u) });
    if (!x) throw new HttpError(403, 'Link expired or invalid');
    req.user = { id: x.id, email: x.email, role: x.role_code, employeeId: x.employee_id };
    return sendFile(req, res, req.params.id);
  }
  return requireAuth(req, res, async (err) => {
    if (err) return next(err);
    try { await sendFile(req, res, req.params.id); } catch (e) { next(e); }
  });
}));

async function sendFile(req, res, id) {
  const d = await one('SELECT id, employee_id, privacy, file_name, mime_type, content, enc_alg FROM employee_documents WHERE id = :id', { id });
  if (!d) throw notFound();
  if (!canOpen(d, req.user)) throw forbidden('This document is private');
  if (!d.content) throw notFound('No file was uploaded for this document');
  let body;
  try { body = unseal(d.content, d.enc_alg); }
  catch (e) { throw new HttpError(e.status || 500, e.status ? e.message : 'The file could not be decrypted (wrong DOCS_ENC_KEY?)'); }
  await audit(req, 'DOC_VIEW', 'employee_documents', id, null, { file: d.file_name, privacy: d.privacy });
  res.set({
    'Content-Type': d.mime_type, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
    'Content-Disposition': `inline; filename="${encodeURIComponent(d.file_name || 'document')}"`,
    'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'",
  });
  res.send(body);
}

async function loadDoc(id) {
  const d = await one(`SELECT id, employee_id, privacy, uploaded_by, doc_type FROM employee_documents WHERE id = :id`, { id });
  if (!d) throw notFound();
  return d;
}

r.use(requireAuth);

r.get('/:id/link', ah(async (req, res) => {
  const d = await loadDoc(req.params.id);
  if (!canOpen(d, req.user)) throw forbidden('This document is private');
  const exp = Math.floor(Date.now() / 1000) + 300;
  res.json({ url: `/api/documents/${d.id}/file?exp=${exp}&u=${req.user.id}&sig=${sign(d.id, exp, req.user.id)}`, expiresAt: exp });
}));

const LIST_SELECT = `
  SELECT d.id, d.employee_id, e.emp_code, e.name_en AS employee_name, e.name_km AS employee_name_km, d.doc_type, d.title,
         d.doc_number, d.issue_date, d.expiry_date, d.file_name, d.mime_type, d.file_size, d.created_at, d.privacy, d.notes,
         d.uploaded_by, ub.full_name AS uploaded_by_name, CASE WHEN d.content IS NULL THEN 'N' ELSE 'Y' END AS has_file,
         CASE WHEN d.enc_alg IS NULL THEN 'N' ELSE 'Y' END AS encrypted,
         (SELECT o.status FROM ocr_results o WHERE o.document_id = d.id ORDER BY o.created_at DESC FETCH FIRST 1 ROWS ONLY) AS ocr_status
    FROM employee_documents d LEFT JOIN employees e ON e.id = d.employee_id LEFT JOIN users ub ON ub.id = d.uploaded_by`;
export const shapeRows = (rows, user) => rows.map((d) => (canOpen(d, user) ? { ...d, mine: isOwner(d, user) } : lockRow(d)));

r.get('/', ah(async (req, res) => {
  const binds = {};
  const where = [];
  // Without documents.view a user only lists their own documents.
  if (!can(req.user.role, 'documents', 'view') || req.query.mine === '1') { where.push('d.employee_id = :me'); binds.me = req.user.employeeId || '-'; }
  if (req.query.employee_id) { where.push('d.employee_id = :emp'); binds.emp = req.query.employee_id; }
  if (req.query.unlinked === '1') where.push('d.employee_id IS NULL');
  if (req.query.doc_type) { where.push('d.doc_type = :t'); binds.t = req.query.doc_type; }
  if (req.query.expiring === '1') where.push('d.expiry_date <= TRUNC(SYSDATE) + 60');
  if (req.query.q) {
    // Search only inside documents the user can read, so a search cannot reveal what a private document says.
    const v = visibleSql(req.user);
    where.push(`(${v.sql} AND (LOWER(d.title) LIKE :q OR LOWER(e.name_en) LIKE :q))`);
    Object.assign(binds, v.binds, { q: `%${String(req.query.q).toLowerCase()}%` });
  }
  const rows = await query(`${LIST_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY d.created_at DESC FETCH FIRST 300 ROWS ONLY`, binds);
  res.json({ rows: shapeRows(rows, req.user), total: rows.length });
}));

// Official papers of one person, shown at the top of their shelf: the employment registration letter with its
// digital signatures, and the interview-pass certificate from their job application. Staff, or the person themself.
r.get('/papers', ah(async (req, res) => {
  const empId = req.query.employee_id || req.user.employeeId;
  if (!empId) return res.json({ letter: null, application: null });
  if (empId !== req.user.employeeId && !can(req.user.role, 'documents', 'view')) throw forbidden();
  const e = await one('SELECT id, emp_code, reg_letter_no, join_date FROM employees WHERE id = :id', { id: empId });
  if (!e) throw notFound();
  const sigs = await query('SELECT party, signer_name, signed_at FROM employee_signatures WHERE employee_id = :id', { id: empId });
  const by = Object.fromEntries(sigs.map((x) => [x.party, { name: x.signer_name, at: x.signed_at }]));
  const app = await one(`SELECT id, app_no, source, created_at, decided_at FROM job_applications WHERE employee_id = :id ORDER BY created_at DESC FETCH FIRST 1 ROWS ONLY`, { id: empId });
  const pass = app ? await one(`SELECT doc_no, code, status, issued_at, expires_at FROM doc_verifications WHERE doc_kind = 'INTERVIEW_PASS' AND ref_id = :r ORDER BY issued_at DESC FETCH FIRST 1 ROWS ONLY`, { r: app.id }) : null;
  const self = empId === req.user.employeeId;
  res.json({
    letter: { no: e.reg_letter_no, employee: by.EMPLOYEE || null, employer: by.EMPLOYER || null, complete: !!(by.EMPLOYEE && by.EMPLOYER),
      link: self ? '/my/letter' : `/employees/${empId}/letter` },
    application: app ? { app_no: app.app_no, source: app.source, applied_at: app.created_at, hired_at: app.decided_at,
      pass: pass ? { doc_no: pass.doc_no, code: pass.code, status: pass.status, issued_at: pass.issued_at, expires_at: pass.expires_at } : null } : null,
  });
}));

// People with documents (left column of the document store). Staff only.
r.get('/people', allow('documents'), ah(async (req, res) => {
  const rows = await query(`
    SELECT e.id, e.emp_code, e.name_en, e.name_km, e.status, e.photo_url, p.name_en AS position_name, p.name_km AS position_name_km,
           COUNT(d.id) AS total,
           SUM(CASE WHEN d.privacy = 'PRIVATE' THEN 1 ELSE 0 END) AS private_count,
           SUM(CASE WHEN d.privacy = 'RESTRICTED' THEN 1 ELSE 0 END) AS restricted_count,
           SUM(CASE WHEN d.privacy <> 'PRIVATE' AND d.expiry_date <= TRUNC(SYSDATE) + 60 THEN 1 ELSE 0 END) AS expiring,
           SUM(CASE WHEN d.doc_type IN ('NATIONAL_ID','FOREIGN_ID','PASSPORT') THEN 1 ELSE 0 END) AS has_id
      FROM employees e LEFT JOIN positions p ON p.id = e.position_id LEFT JOIN employee_documents d ON d.employee_id = e.id
     WHERE e.status NOT IN ('RESIGNED','TERMINATED') OR d.id IS NOT NULL
     GROUP BY e.id, e.emp_code, e.name_en, e.name_km, e.status, e.photo_url, p.name_en, p.name_km
     ORDER BY e.emp_code`);
  const unlinked = await one(`SELECT COUNT(*) n FROM employee_documents WHERE employee_id IS NULL`);
  res.json({ rows, unlinked: Number(unlinked.n) });
}));

/** Who opened, changed or uploaded a document. For its owner, and for staff who can open it. */
const ACCESS_ACTIONS = `('DOC_VIEW','UPLOAD','UPDATE','DOC_PRIVACY','DOC_DELETE')`;
/** Everyone who opened any of my documents (the owner's view). */
r.get('/mine/access-log', ah(async (req, res) => {
  if (!req.user.employeeId) return res.json({ rows: [] });
  const rows = await query(`SELECT a.action, a.created_at, u.full_name, u.role_code, d.id AS document_id, d.doc_type, d.title,
                                   CASE WHEN a.user_id = :me_user THEN 'Y' ELSE 'N' END AS by_me
                              FROM audit_logs a JOIN employee_documents d ON d.id = a.record_id LEFT JOIN users u ON u.id = a.user_id
                             WHERE a.table_name = 'employee_documents' AND d.employee_id = :me AND a.action IN ${ACCESS_ACTIONS}
                             ORDER BY a.created_at DESC FETCH FIRST 100 ROWS ONLY`, { me: req.user.employeeId, me_user: req.user.id });
  res.json({ rows });
}));

r.get('/:id/access-log', ah(async (req, res) => {
  const d = await loadDoc(req.params.id);
  if (!canOpen(d, req.user)) throw forbidden();
  const rows = await query(`SELECT a.action, a.created_at, a.ip_address, u.full_name, u.email, u.role_code FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id
                             WHERE a.table_name = 'employee_documents' AND a.record_id = :id AND a.action IN ${ACCESS_ACTIONS}
                             ORDER BY a.created_at DESC FETCH FIRST 100 ROWS ONLY`, { id: d.id });
  res.json({ rows });
}));

// ---------- Upload ----------
async function store(req, data) {
  if (!req.file) throw bad('No file uploaded');
  const mime = sniffMime(req.file.buffer);
  if (!mime) throw bad('Only JPG, PNG, WEBP or PDF files are allowed');
  const hash = crypto.createHash('sha256').update(req.file.buffer).digest('hex');
  const dup = await one(`SELECT d.id, d.doc_type, d.privacy, d.employee_id, e.name_en FROM employee_documents d
                          LEFT JOIN employees e ON e.id = d.employee_id WHERE sha256 = :h`, { h: hash });
  // Do not reveal whose private document it is.
  if (dup) throw conflict(canOpen(dup, req.user) ? `Duplicate document: this exact file was already uploaded (${dup.doc_type}${dup.name_en ? ' – ' + dup.name_en : ''})` : 'Duplicate document: this exact file was already uploaded');
  const sealed = seal(req.file.buffer);
  return tx(async (db) => {
    const out = await db.exec(
      `INSERT INTO employee_documents (employee_id, doc_type, title, doc_number, issue_date, expiry_date, file_name, mime_type, file_size, content, enc_alg, sha256, uploaded_by, privacy, notes)
       VALUES (:emp, :t, :title, :num, TO_DATE(:iss,'YYYY-MM-DD'), TO_DATE(:exp,'YYYY-MM-DD'), :fn, :mime, :sz, :c, :alg, :h, :u, :pv, :notes) RETURNING id INTO :id`,
      { emp: data.employee_id, t: data.doc_type, title: data.title || req.file.originalname.slice(0, 200), num: sealField(data.doc_number),
        iss: data.issue_date, exp: data.expiry_date, fn: req.file.originalname.slice(0, 200), mime, sz: req.file.size,
        c: { val: sealed.content, type: oracledb.BLOB }, alg: sealed.alg, h: hash, u: req.user.id, pv: data.privacy || 'STAFF', notes: data.notes || null,
        id: { dir: oracledb.BIND_OUT, type: oracledb.STRING, maxSize: 32 } });
    const newId = out.outBinds.id[0];
    await audit(req, 'UPLOAD', 'employee_documents', newId, null, { ...data, file: req.file.originalname, sha256: hash, encrypted: !!sealed.alg }, db);
    return { id: newId, sha256: hash, mime_type: mime };
  });
}

/** Privacy a staff member may give a document that is not theirs. */
function staffPrivacy(user, privacy, employeeId) {
  if (!privacy || privacy === 'STAFF') return;
  if (privacy === 'PRIVATE' && !(employeeId && employeeId === user.employeeId)) throw forbidden('Only the employee can make their own document private');
  if (privacy === 'RESTRICTED' && !can(user.role, 'documents', 'restricted')) throw forbidden('You may not create restricted documents');
}

// HR / accounting upload (any employee, or unlinked receipts).
r.post('/', allow('documents', 'edit'), upload.single('file'), ah(async (req, res) => {
  const data = parse(meta, req.body);
  staffPrivacy(req.user, data.privacy, data.employee_id);
  res.status(201).json(await store(req, data));
}));

// Anyone with an employee record uploads their own employment documents, and chooses who may open them.
r.post('/mine', upload.single('file'), ah(async (req, res) => {
  if (!req.user.employeeId) throw forbidden('Your login is not linked to an employee');
  const data = parse(meta.extend({ doc_type: z.enum(PERSONAL_TYPES) }), req.body);
  res.status(201).json(await store(req, { ...data, employee_id: req.user.employeeId, privacy: data.privacy || 'PRIVATE' }));
}));

// ---------- Change ----------
r.put('/:id', ah(async (req, res) => {
  const data = parse(meta.partial(), req.body);
  await tx(async (db) => {
    const old = await db.one(`SELECT employee_id, doc_type, title, doc_number, issue_date, expiry_date, privacy, notes FROM employee_documents WHERE id = :id FOR UPDATE`, { id: req.params.id });
    if (!old) throw notFound();
    const owner = isOwner(old, req.user);
    const staff = can(req.user.role, 'documents', 'edit') && canOpen(old, req.user);
    if (!owner && !staff) throw forbidden();
    if (!owner) {
      staffPrivacy(req.user, data.privacy, old.employee_id);
      if (data.employee_id && data.employee_id !== old.employee_id && old.privacy === 'PRIVATE') throw forbidden();
    } else if (!staff) {
      // The employee may describe their document and choose who sees it, not move it to someone else.
      delete data.employee_id;
      if (data.doc_type && !PERSONAL_TYPES.includes(data.doc_type)) throw bad('Not a personal document type');
    }
    if (data.privacy === 'PRIVATE' && !(data.employee_id || old.employee_id)) throw bad('A private document must belong to an employee');
    await db.exec(`UPDATE employee_documents SET employee_id = NVL(:emp, employee_id), doc_type = NVL(:t, doc_type), title = NVL(:title, title),
                   doc_number = NVL(:num, doc_number), issue_date = NVL(TO_DATE(:iss,'YYYY-MM-DD'), issue_date),
                   expiry_date = NVL(TO_DATE(:exp,'YYYY-MM-DD'), expiry_date), privacy = NVL(:pv, privacy), notes = NVL(:notes, notes),
                   updated_at = SYSTIMESTAMP WHERE id = :id`,
    { emp: data.employee_id || null, t: data.doc_type || null, title: data.title || null, num: sealField(data.doc_number) || null,
      iss: data.issue_date || null, exp: data.expiry_date || null, pv: data.privacy || null, notes: data.notes || null, id: req.params.id });
    await audit(req, data.privacy && data.privacy !== old.privacy ? 'DOC_PRIVACY' : 'UPDATE', 'employee_documents', req.params.id, old, data, db);
  });
  res.json({ ok: true });
}));

// The employee may delete a document they uploaded themselves (not one HR filed for them). Logged.
r.delete('/:id', ah(async (req, res) => {
  await tx(async (db) => {
    const d = await db.one(`SELECT id, employee_id, uploaded_by, doc_type, title, privacy FROM employee_documents WHERE id = :id FOR UPDATE`, { id: req.params.id });
    if (!d) throw notFound();
    if (!isOwner(d, req.user) || d.uploaded_by !== req.user.id) throw forbidden('You can delete only documents you uploaded yourself');
    // Receipts and invoices are financial records: never deleted.
    if (!PERSONAL_TYPES.includes(d.doc_type)) throw forbidden('Financial documents cannot be deleted');
    await trash(db, req, { table: 'employee_documents', where: 'id = :id', binds: { id: d.id } },
      { children: [{ table: 'ocr_results', where: 'document_id = :id', binds: { id: d.id } }], label: `Document: ${d.title}` });
    await audit(req, 'DOC_DELETE', 'employee_documents', d.id, { doc_type: d.doc_type, title: d.title, privacy: d.privacy }, null, db);
  });
  res.json({ ok: true });
}));

export default r;
