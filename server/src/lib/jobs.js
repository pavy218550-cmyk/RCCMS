// Job applications: one place that validates and stores an application, used by the web form and the Telegram bot.
import { z } from 'zod';
import { tx, oracledb } from '../db.js';
import { sealField } from './fieldcrypt.js';
import { seal, open } from './vault.js';
import { sniffMime } from '../routes/documents.js';
import { SKILL_CODES } from '../../../shared/skills.js';
import { parse, bad, randomToken, sha256, getSettings } from './util.js';
import { issueVerification, revokeVerification, verificationFor } from './docverify.js';
import { features } from './features.js';

const PHONE = /^\+?[0-9 ()-]{8,20}$/;

export const applicationSchema = z.object({
  full_name: z.string().trim().min(2).max(200),
  name_en: z.string().trim().max(120).optional().nullable().transform((v) => v || null),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER']),
  dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal('')).transform((v) => v || null),
  phone: z.string().trim().regex(PHONE, 'Phone number looks wrong'),
  address: z.string().trim().max(400).optional().nullable().transform((v) => v || null),
  skills: z.array(z.enum(SKILL_CODES)).min(1, 'Choose at least one skill').max(20),
  experience_years: z.coerce.number().int().min(0).max(60).optional().nullable(),
  id_doc_type: z.enum(['NATIONAL_ID', 'DRIVING_LICENSE']),
  id_number: z.string().trim().max(60).optional().nullable().transform((v) => v || null),
  licence_class: z.string().trim().max(20).optional().nullable().transform((v) => v || null),
  licence_expiry: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal('')).transform((v) => v || null),
  note: z.string().trim().max(1000).optional().nullable().transform((v) => v || null),
});

const IMAGE = ['image/jpeg', 'image/png', 'image/webp'];

/**
 * Store an application. files: { PHOTO: Buffer, ID_CARD | LICENCE: Buffer }. Both a photo and a card are required.
 * Returns { id, app_no }.
 */
export async function createApplication(input, files, { source = 'WEB', telegramChatId = null, telegramUser = null, ip = null } = {}) {
  const d = parse(applicationSchema, input);
  const cardKind = d.id_doc_type === 'DRIVING_LICENSE' ? 'LICENCE' : 'ID_CARD';
  const required = [['PHOTO', files.PHOTO], [cardKind, files[cardKind] || files.ID_CARD || files.LICENCE]];
  for (const [kind, buf] of required) {
    if (!buf) throw bad(kind === 'PHOTO' ? 'Take a photo of yourself' : 'Take a photo of your ID card or driving licence');
    if (!IMAGE.includes(sniffMime(buf))) throw bad('Photos must be JPG, PNG or WebP');
  }
  // An optional CV: a PDF or an image. Stored encrypted like the other files.
  const cv = files.CV;
  if (cv && !IMAGE.includes(sniffMime(cv)) && sniffMime(cv) !== 'application/pdf') throw bad('The CV must be a PDF or an image (JPG, PNG, WebP)');
  const list = cv ? [...required, ['CV', cv]] : required;
  const track = randomToken(24); // private tracking code: only its hash is stored
  return tx(async (db) => {
    const n = (await db.one('SELECT seq_job_app.NEXTVAL n FROM dual')).n;
    const appNo = `JOB-${new Date().getFullYear()}-${String(n).padStart(4, '0')}`;
    const out = await db.exec(`
      INSERT INTO job_applications (app_no, source, full_name, name_en, gender, dob, phone, address, skills, experience_years,
                                    id_doc_type, id_number, licence_class, licence_expiry, note, telegram_chat_id, telegram_user, ip_address, track_hash)
      VALUES (:no, :src, :fn, :ne, :g, TO_DATE(:dob,'YYYY-MM-DD'), :ph, :ad, :sk, :ex, :dt, :idn, :lc, TO_DATE(:le,'YYYY-MM-DD'), :note, :tc, :tu, :ip, :th)
      RETURNING id INTO :id`,
    { no: appNo, src: source, fn: d.full_name, ne: d.name_en, g: d.gender, dob: d.dob, ph: d.phone, ad: sealField(d.address), sk: d.skills.join(','),
      ex: d.experience_years ?? null, dt: d.id_doc_type, idn: sealField(d.id_number), lc: d.licence_class, le: d.licence_expiry, note: d.note,
      tc: telegramChatId ? String(telegramChatId) : null, tu: telegramUser, ip: ip?.slice(0, 60) || null, th: sha256(track),
      id: { dir: oracledb.BIND_OUT, type: oracledb.STRING, maxSize: 32 } });
    const id = out.outBinds.id[0];
    for (const [kind, buf] of list) {
      const s = seal(buf);
      await db.exec(`INSERT INTO job_application_files (application_id, kind, mime_type, content, enc_alg) VALUES (:a, :k, :m, :c, :alg)`,
        { a: id, k: kind, m: sniffMime(buf), c: { val: s.content, type: oracledb.BLOB }, alg: s.alg });
    }
    await addAppEvent(db, id, 'NEW');
    return { id, app_no: appNo, track };
  });
}

/**
 * After a decision: passing the interview (ACCEPTED) issues the interview-pass verification code automatically;
 * a later rejection revokes it. Call inside the transaction that changes the status.
 */
export async function onApplicationDecision(db, appId, status, userId = null) {
  if (status === 'ACCEPTED' && (await features()).interview_pass_code) {
    const a = await db.one('SELECT id, app_no, full_name, name_en, skills, created_at FROM job_applications WHERE id = :id', { id: appId });
    const s = await getSettings();
    return issueVerification(db, { kind: 'INTERVIEW_PASS', docNo: a.app_no.replace(/^[A-Z]+/, 'IVP'), refId: a.id, userId,
      facts: { company_km: s.company_name_km, company_en: s.company_name_en, app_no: a.app_no, name: a.full_name, name_en: a.name_en || null,
        skills: (a.skills || '').split(',').filter(Boolean), result: 'PASSED', applied_at: a.created_at, passed_at: new Date().toISOString() } });
  }
  if (status === 'REJECTED') await revokeVerification(db, 'INTERVIEW_PASS', appId);
  return null;
}

/** One step on the applicant's timeline (NEW, REVIEWING, ACCEPTED, REJECTED, HIRED). */
export async function addAppEvent(db, appId, status, note = null) {
  await db.exec('INSERT INTO job_application_events (application_id, status, note) VALUES (:a, :s, :n)', { a: appId, s: status, n: note ? String(note).slice(0, 500) : null });
}

/** What the applicant may see: number, status, timeline. Never photos, ID numbers or HR notes beyond the decision note. */
export async function applicationTimeline(db, where, binds) {
  const a = await db.one(`SELECT id, app_no, full_name, status, skills, created_at, telegram_chat_id, bakong_id FROM job_applications WHERE ${where}`, binds);
  if (!a) return null;
  const events = await db.query('SELECT status, note, created_at FROM job_application_events WHERE application_id = :a ORDER BY created_at, id', { a: a.id });
  const v = ['ACCEPTED', 'HIRED'].includes(a.status) ? await verificationFor(db, 'INTERVIEW_PASS', a.id) : null;
  return { id: a.id, app_no: a.app_no, first_name: String(a.full_name || '').split(' ').slice(-1)[0], full_name: a.full_name, status: a.status, skills: (a.skills || '').split(',').filter(Boolean),
    created_at: a.created_at, telegram_linked: !!a.telegram_chat_id, events, verification: v?.status === 'VALID' ? v : null,
    bakong_set: !!a.bakong_id, bakong_hint: a.bakong_id ? String(a.bakong_id).replace(/^(.{2}).*(@.*)$/, '$1•••$2') : null };
}

/** Decrypted files of an application: [{ kind, mime_type, buffer }]. */
export async function applicationFiles(db, appId) {
  const rows = await db.query('SELECT kind, mime_type, content, enc_alg FROM job_application_files WHERE application_id = :a ORDER BY kind', { a: appId });
  return rows.map((r) => ({ kind: r.kind, mime_type: r.mime_type, buffer: open(r.content, r.enc_alg) }));
}

export const APP_SELECT = `
  SELECT a.id, a.app_no, a.bakong_id, a.source, a.full_name, a.name_en, a.gender, TO_CHAR(a.dob,'YYYY-MM-DD') AS dob, a.phone, a.address, a.skills,
         a.experience_years, a.id_doc_type, a.id_number, a.licence_class, TO_CHAR(a.licence_expiry,'YYYY-MM-DD') AS licence_expiry, a.note,
         a.telegram_chat_id, a.telegram_user, a.status, a.decided_at, a.decision_note, a.employee_id, a.created_at,
         u.full_name AS decided_by_name, e.emp_code
    FROM job_applications a LEFT JOIN users u ON u.id = a.decided_by LEFT JOIN employees e ON e.id = a.employee_id`;

export const shapeApp = (r) => (r ? { ...r, skills: r.skills ? r.skills.split(',') : [] } : r);
