// Customer portal: a read-only showcase + service/price list that any signed-in user can browse, and
// negotiation threads between a customer and the office. Customers reach the "/threads" side by their
// CUSTOMER role; staff manage the content and reply with the 'portal' module permission.
import { Router } from 'express';
import { z } from 'zod';
import crypto from 'node:crypto';
import multer from 'multer';
import { query, one, exec, tx, oracledb } from '../db.js';
import { can } from '../lib/permissions.js';
import { ah, parse, bad, forbidden, notFound, audit, notify } from '../lib/util.js';
import { sniffMime } from './documents.js';
import { buildKhqr } from '../../../shared/khqr.js';
import { trash } from '../lib/trash.js';

// Portal content deletes go to the recycle bin (Super Admin can restore them), like the rest of the app.
async function trashPortal(req, table, kind) {
  await tx(async (db) => {
    const row = await db.one(`SELECT * FROM ${table} WHERE id = :id`, { id: req.params.id });
    if (!row) throw notFound();
    const name = row.title_km || row.title_en || row.title || row.name_km || row.name || row.author_name || row.id;
    await trash(db, req, { table, where: 'id = :id', binds: { id: req.params.id } }, { label: `Portal ${kind}: ${String(name).slice(0, 120)}` });
  });
}

const r = Router();
// Chat attachments are held in memory then written to the message row (max 8 MB, one file per message).
const msgUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024, files: 1 } });

// The newest booking for a thread (there is at most one live booking per negotiation), shaped for the client.
async function threadBooking(threadId) {
  const b = await one(
    `SELECT b.id, b.status, b.deposit_paid, b.currency, b.agreed_amount, b.deposit_amount, b.title,
            TO_CHAR(b.work_date,'YYYY-MM-DD') work_date, b.project_id, b.crew_id,
            p.name project_name, p.name_km project_name_km, c.name crew_name, c.code crew_code
       FROM portal_bookings b LEFT JOIN projects p ON p.id = b.project_id LEFT JOIN crews c ON c.id = b.crew_id
      WHERE b.thread_id = :t AND b.status <> 'CANCELLED' ORDER BY b.created_at DESC FETCH FIRST 1 ROWS ONLY`, { t: threadId });
  if (!b) return null;
  return {
    id: b.id, status: b.status, deposit_paid: b.deposit_paid === 'Y', currency: b.currency,
    agreed_amount: Number(b.agreed_amount), deposit_amount: Number(b.deposit_amount), title: b.title,
    work_date: b.work_date, project_id: b.project_id, crew_id: b.crew_id,
    project_name: b.project_name_km || b.project_name || null, crew_name: b.crew_name, crew_code: b.crew_code,
  };
}
const YN = (v) => (v ? 'Y' : 'N');
const idOut = { dir: oracledb.BIND_OUT, type: oracledb.STRING, maxSize: 32 };
const isStaff = (u) => can(u.role, 'portal', 'view');
const canEdit = (u) => can(u.role, 'portal', 'edit');

// ---------------------------------------------------------------- public (any signed-in user) reads
r.get('/showcase', ah(async (req, res) => {
  const all = isStaff(req.user) && req.query.all === '1';
  res.json(await query(
    `SELECT id, title_en, title_km, summary_en, summary_km, body_en, body_km, cover_url, location,
            value_usd, TO_CHAR(completed_on,'YYYY-MM-DD') completed_on, published, sort_order
       FROM portal_showcase ${all ? '' : "WHERE published = 'Y'"}
      ORDER BY sort_order, completed_on DESC NULLS LAST`));
}));

r.get('/services', ah(async (req, res) => {
  const all = isStaff(req.user) && req.query.all === '1';
  res.json(await query(
    `SELECT id, name_en, name_km, desc_en, desc_km, image_url, unit_en, unit_km,
            price_from, price_to, published, sort_order
       FROM portal_services ${all ? '' : "WHERE published = 'Y'"}
      ORDER BY sort_order, name_km`));
}));

// Real company figures for the portal hero (computed live from the projects the office keeps).
r.get('/stats', ah(async (req, res) => {
  const s = await one(`SELECT
      (SELECT COUNT(*) FROM projects WHERE status = 'COMPLETED') AS completed,
      (SELECT COUNT(*) FROM projects WHERE status = 'ACTIVE') AS active,
      (SELECT NVL(SUM(road_length_km),0) FROM projects WHERE status = 'COMPLETED') AS km,
      (SELECT NVL(SUM(budget),0) FROM projects WHERE status IN ('COMPLETED','ACTIVE')) AS value,
      (SELECT COUNT(DISTINCT province) FROM projects WHERE province IS NOT NULL) AS provinces
    FROM dual`);
  res.json({
    completed: Number(s?.completed || 0), active: Number(s?.active || 0),
    km: Number(s?.km || 0), value: Number(s?.value || 0), provinces: Number(s?.provinces || 0),
  });
}));

// Real finished projects (COMPLETED) — the office's own data, shown to visitors as a portfolio.
r.get('/projects', ah(async (req, res) => {
  res.json(await query(
    `SELECT id, code, name, name_km, location, province, road_length_km, budget, currency,
            TO_CHAR(actual_end_date,'YYYY-MM-DD') completed_on, photo_url, progress,
            SUBSTR(description, 1, 400) description
       FROM projects WHERE status = 'COMPLETED'
      ORDER BY actual_end_date DESC NULLS LAST, created_at DESC
      FETCH FIRST 30 ROWS ONLY`));
}));

// ---------------------------------------------------------------- negotiation threads
// A customer sees their own; a staff member with portal.view sees everyone's.
r.get('/threads', ah(async (req, res) => {
  const u = req.user;
  if (u.role === 'CUSTOMER') {
    return res.json(await query(
      `SELECT t.id, t.subject, t.status, t.unread_cust unread, s.name_km service_km, s.name_en service_en,
              TO_CHAR(t.last_at,'YYYY-MM-DD"T"HH24:MI:SS') last_at
         FROM portal_threads t LEFT JOIN portal_services s ON s.id = t.service_id
        WHERE t.customer_id = :u ORDER BY t.last_at DESC`, { u: u.id }));
  }
  if (!isStaff(u)) throw forbidden();
  res.json(await query(
    `SELECT t.id, t.subject, t.status, t.unread_staff unread, usr.full_name customer_name, usr.email customer_email,
            s.name_km service_km, s.name_en service_en, TO_CHAR(t.last_at,'YYYY-MM-DD"T"HH24:MI:SS') last_at
       FROM portal_threads t JOIN users usr ON usr.id = t.customer_id
       LEFT JOIN portal_services s ON s.id = t.service_id
      ORDER BY (CASE WHEN t.status='OPEN' THEN 0 ELSE 1 END), t.last_at DESC`));
}));

// How many threads still need a staff reply (for the menu badge).
r.get('/threads/unread', ah(async (req, res) => {
  if (!isStaff(req.user)) return res.json({ count: 0 });
  const row = await one(`SELECT COUNT(*) n FROM portal_threads WHERE unread_staff > 0 AND status = 'OPEN'`);
  res.json({ count: Number(row?.n || 0) });
}));

async function loadThread(id, u) {
  const t = await one(
    `SELECT t.*, usr.full_name customer_name, usr.email customer_email
       FROM portal_threads t JOIN users usr ON usr.id = t.customer_id WHERE t.id = :id`, { id });
  if (!t) throw notFound('Thread not found');
  const mine = u.role === 'CUSTOMER';
  if (mine && t.customer_id !== u.id) throw forbidden();
  if (!mine && !isStaff(u)) throw forbidden();
  return { t, mine };
}

r.get('/threads/:id', ah(async (req, res) => {
  const { t, mine } = await loadThread(req.params.id, req.user);
  const rows = await query(
    `SELECT id, sender_id, from_side, body, kind, attach_token, attach_name, attach_mime, attach_size, lat, lng, reply_to_id,
            TO_CHAR(created_at,'YYYY-MM-DD"T"HH24:MI:SS') created_at,
            TO_CHAR(edited_at,'YYYY-MM-DD"T"HH24:MI:SS') edited_at, TO_CHAR(deleted_at,'YYYY-MM-DD"T"HH24:MI:SS') deleted_at
       FROM portal_messages WHERE thread_id = :id ORDER BY created_at`, { id: t.id });
  const messages = rows.map((m) => {
    const deleted = !!m.deleted_at;
    return {
      id: m.id, from_side: m.from_side, created_at: m.created_at,
      own: !!m.sender_id && m.sender_id === req.user.id,
      deleted, edited: !deleted && !!m.edited_at, reply_to: m.reply_to_id || null,
      body: deleted ? null : m.body,
      kind: deleted ? 'DELETED' : (m.kind || 'TEXT'),
      attach_url: !deleted && m.attach_token ? `/api/public/msg-file/${m.attach_token}` : null,
      attach_name: deleted ? null : m.attach_name, attach_mime: deleted ? null : m.attach_mime,
      attach_size: !deleted && m.attach_size != null ? Number(m.attach_size) : null,
      lat: !deleted && m.lat != null ? Number(m.lat) : null, lng: !deleted && m.lng != null ? Number(m.lng) : null,
    };
  });
  // Opening the thread clears the reader's unread counter for it.
  await exec(`UPDATE portal_threads SET ${mine ? 'unread_cust' : 'unread_staff'} = 0 WHERE id = :id`, { id: t.id });
  const booking = await threadBooking(t.id);
  res.json({ thread: { id: t.id, subject: t.subject, status: t.status, customer_name: t.customer_name, customer_email: t.customer_email }, messages, booking });
}));

// Customer starts a new negotiation.
const threadSchema = z.object({
  subject: z.string().trim().min(2).max(240),
  service_id: z.string().max(32).optional().nullable(),
  body: z.string().trim().min(2).max(2000),
});
r.post('/threads', ah(async (req, res) => {
  if (req.user.role !== 'CUSTOMER') throw forbidden('Only customers can start a negotiation');
  const b = parse(threadSchema, req.body);
  const svc = b.service_id ? await one(`SELECT id FROM portal_services WHERE id = :id`, { id: b.service_id }) : null;
  const id = await tx(async (db) => {
    const ins = await db.exec(
      `INSERT INTO portal_threads (customer_id, subject, service_id, unread_staff)
       VALUES (:c, :s, :svc, 1) RETURNING id INTO :id`,
      { c: req.user.id, s: b.subject, svc: svc?.id || null, id: idOut });
    const tid = ins.outBinds.id[0];
    await db.exec(`INSERT INTO portal_messages (thread_id, sender_id, from_side, body) VALUES (:t, :u, 'CUSTOMER', :b)`,
      { t: tid, u: req.user.id, b: b.body });
    await audit(req, 'PORTAL_THREAD_OPEN', 'portal_threads', tid, null, { subject: b.subject }, db);
    await notify(db, { role: 'ADMIN', title: 'New customer message', message: `${req.user.name || req.user.email}: ${b.subject}`, link: '/portal' });
    return tid;
  });
  res.status(201).json({ id });
}));

// Anyone on the thread adds a reply — plain text, an image, a file, or a shared location.
r.post('/threads/:id/messages', msgUpload.single('file'), ah(async (req, res) => {
  const { t, mine } = await loadThread(req.params.id, req.user);
  if (!mine && !canEdit(req.user)) throw forbidden();
  if (t.status === 'CLOSED') throw bad('This negotiation is closed');

  const body = typeof req.body.body === 'string' ? req.body.body.trim().slice(0, 2000) : '';
  const hasLoc = req.body.lat != null && req.body.lat !== '' && req.body.lng != null && req.body.lng !== '';
  let kind = 'TEXT';
  const row = { k: 'TEXT', tok: null, name: null, mime: null, size: null, data: null, lat: null, lng: null };

  if (req.file) {
    const mime = sniffMime(req.file.buffer) || req.file.mimetype || 'application/octet-stream';
    const isAudio = req.body.voice === '1' || (req.file.mimetype || '').startsWith('audio/');
    const okImage = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(mime);
    kind = isAudio ? 'VOICE' : okImage ? 'IMAGE' : 'FILE';
    row.k = kind;
    row.tok = crypto.randomBytes(24).toString('base64url');
    row.name = (req.file.originalname || (isAudio ? 'voice.webm' : 'file')).slice(0, 260);
    row.mime = isAudio ? (req.file.mimetype || 'audio/webm') : mime;
    row.size = req.file.size;
    row.data = { val: req.file.buffer, type: oracledb.BLOB };
  } else if (hasLoc) {
    const lat = Number(req.body.lat); const lng = Number(req.body.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw bad('Invalid location');
    kind = 'LOCATION'; row.k = kind; row.lat = lat; row.lng = lng;
  } else if (!body) {
    throw bad('Write a message or attach something');
  }

  // Optional reply-to: it must be a live message in this same thread.
  let replyTo = typeof req.body.reply_to === 'string' && req.body.reply_to ? req.body.reply_to.slice(0, 32) : null;
  if (replyTo && !(await one('SELECT 1 ok FROM portal_messages WHERE id = :m AND thread_id = :t AND deleted_at IS NULL', { m: replyTo, t: t.id }))) replyTo = null;

  await tx(async (db) => {
    await db.exec(
      `INSERT INTO portal_messages (thread_id, sender_id, from_side, body, kind, attach_token, attach_name, attach_mime, attach_size, attach_data, lat, lng, reply_to_id)
       VALUES (:t, :u, :side, :b, :k, :tok, :nm, :mm, :sz, :dt, :lt, :lg, :rt)`,
      { t: t.id, u: req.user.id, side: mine ? 'CUSTOMER' : 'STAFF', b: body || null,
        k: row.k, tok: row.tok, nm: row.name, mm: row.mime, sz: row.size, dt: row.data, lt: row.lat, lg: row.lng, rt: replyTo });
    await db.exec(`UPDATE portal_threads SET last_at = SYSTIMESTAMP,
                     ${mine ? 'unread_staff = unread_staff + 1' : 'unread_cust = unread_cust + 1'} WHERE id = :id`, { id: t.id });
    const preview = body || (kind === 'IMAGE' ? '📷 Photo' : kind === 'VOICE' ? '🎤 Voice message' : kind === 'FILE' ? `📎 ${row.name}` : kind === 'LOCATION' ? '📍 Location' : '');
    if (mine) await notify(db, { role: 'ADMIN', title: 'Customer replied', message: `${req.user.name || req.user.email}: ${preview.slice(0, 80)}`, link: '/portal' });
    else await notify(db, { userId: t.customer_id, title: 'Reply from the company', message: preview.slice(0, 120), link: '/inbox' });
  });
  res.json({ ok: true });
}));

// Edit the text of one's own message (text messages only; captions on attachments count as text too).
r.patch('/threads/:id/messages/:mid', ah(async (req, res) => {
  const { t } = await loadThread(req.params.id, req.user);
  const body = parse(z.object({ body: z.string().trim().min(1).max(2000) }), req.body).body;
  const m = await one('SELECT sender_id, kind, deleted_at FROM portal_messages WHERE id = :m AND thread_id = :t', { m: req.params.mid, t: t.id });
  if (!m) throw notFound('Message not found');
  if (m.deleted_at) throw bad('This message was deleted');
  if (m.sender_id !== req.user.id) throw forbidden('You can edit only your own messages');
  if ((m.kind || 'TEXT') !== 'TEXT') throw bad('Only text messages can be edited');
  await exec('UPDATE portal_messages SET body = :b, edited_at = SYSTIMESTAMP WHERE id = :m', { b: body, m: req.params.mid });
  await audit(req, 'PORTAL_MESSAGE_EDIT', 'portal_messages', req.params.mid);
  res.json({ ok: true });
}));

// Delete a message: the sender removes their own; staff may remove any (moderation). Soft delete keeps the thread intact.
r.delete('/threads/:id/messages/:mid', ah(async (req, res) => {
  const { t } = await loadThread(req.params.id, req.user);
  const m = await one('SELECT sender_id, deleted_at FROM portal_messages WHERE id = :m AND thread_id = :t', { m: req.params.mid, t: t.id });
  if (!m) throw notFound('Message not found');
  if (m.deleted_at) return res.json({ ok: true });
  if (m.sender_id !== req.user.id && !canEdit(req.user)) throw forbidden('You can delete only your own messages');
  await exec(`UPDATE portal_messages SET deleted_at = SYSTIMESTAMP, body = NULL,
                attach_token = NULL, attach_name = NULL, attach_mime = NULL, attach_size = NULL, attach_data = NULL, lat = NULL, lng = NULL
              WHERE id = :m`, { m: req.params.mid });
  await audit(req, 'PORTAL_MESSAGE_DELETE', 'portal_messages', req.params.mid);
  res.json({ ok: true });
}));

// Staff open/close a negotiation.
r.patch('/threads/:id', ah(async (req, res) => {
  if (!canEdit(req.user)) throw forbidden();
  const { t } = await loadThread(req.params.id, req.user);
  const status = parse(z.object({ status: z.enum(['OPEN', 'CLOSED']) }), req.body).status;
  await exec(`UPDATE portal_threads SET status = :s WHERE id = :id`, { s: status, id: t.id });
  await audit(req, 'PORTAL_THREAD_STATUS', 'portal_threads', t.id, { status: t.status }, { status });
  res.json({ ok: true });
}));

// ---------------------------------------------------------------- bookings (deposit + scheduled work date)
// Lists for the staff booking form: active crews (with their project) and projects to pick from.
r.get('/booking-options', ah(async (req, res) => {
  if (!canEdit(req.user)) throw forbidden();
  const crews = await query(`SELECT id, code, name, project_id FROM crews WHERE status = 'ACTIVE' ORDER BY code`);
  const projects = await query(`SELECT id, code, name, name_km FROM projects WHERE status IN ('ACTIVE','PLANNED','COMPLETED') ORDER BY created_at DESC`);
  res.json({ crews, projects });
}));

const bookingSchema = z.object({
  agreed_amount: z.coerce.number().min(0).max(1e12),
  deposit_amount: z.coerce.number().min(0).max(1e12),
  currency: z.enum(['USD', 'KHR']).default('USD'),
  work_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick a work date'),
  project_id: z.string().max(32).optional().nullable(),
  crew_id: z.string().max(32).optional().nullable(),
  title: z.string().trim().max(240).optional().nullable(),
});

// Staff record a booking on a thread (one live booking per thread — a new one replaces the old).
r.post('/threads/:id/booking', ah(async (req, res) => {
  if (!canEdit(req.user)) throw forbidden();
  const { t } = await loadThread(req.params.id, req.user);
  const b = parse(bookingSchema, req.body);
  if (b.deposit_amount > b.agreed_amount) throw bad('Deposit cannot be more than the agreed amount');
  await tx(async (db) => {
    await db.exec(`UPDATE portal_bookings SET status = 'CANCELLED', updated_at = SYSTIMESTAMP WHERE thread_id = :t AND status IN ('PENDING','PAID')`, { t: t.id });
    await db.exec(
      `INSERT INTO portal_bookings (thread_id, customer_id, project_id, crew_id, title, agreed_amount, deposit_amount, currency, work_date, created_by)
       VALUES (:t, :cu, :pj, :cr, :ti, :ag, :dp, :cc, TO_DATE(:wd,'YYYY-MM-DD'), :by)`,
      { t: t.id, cu: t.customer_id, pj: b.project_id || null, cr: b.crew_id || null, ti: b.title || t.subject,
        ag: b.agreed_amount, dp: b.deposit_amount, cc: b.currency, wd: b.work_date, by: req.user.id });
    await audit(req, 'PORTAL_BOOKING_CREATE', 'portal_threads', t.id, null, { work_date: b.work_date, deposit: b.deposit_amount }, db);
    await notify(db, { userId: t.customer_id, title: '🧾 Booking ready', message: `Deposit ${b.currency} ${b.deposit_amount} · go-date ${b.work_date}. Open the chat to pay by QR.`, link: '/inbox' });
  });
  res.status(201).json({ booking: await threadBooking(t.id) });
}));

async function loadBooking(id, user) {
  const b = await one(`SELECT b.*, t.customer_id t_customer FROM portal_bookings b JOIN portal_threads t ON t.id = b.thread_id WHERE b.id = :id`, { id });
  if (!b) throw notFound('Booking not found');
  const mine = user.role === 'CUSTOMER';
  if (mine && b.customer_id !== user.id) throw forbidden();
  if (!mine && !isStaff(user)) throw forbidden();
  return { b, mine };
}

// The deposit KHQR (built on the server, company account + the deposit amount).
r.get('/bookings/:id/khqr', ah(async (req, res) => {
  const { b } = await loadBooking(req.params.id, req.user);
  const acct = (await one(`SELECT setting_value v FROM company_settings WHERE setting_key = 'company_bakong'`))?.v;
  const name = (await one(`SELECT setting_value v FROM company_settings WHERE setting_key = 'company_name_en'`))?.v || 'RCCMS';
  if (!acct) throw bad('The company has not set a Bakong account yet');
  const amount = Number(b.deposit_amount) || 0;
  const currency = b.currency === 'KHR' ? 'KHR' : 'USD';
  const qr = buildKhqr({ bakongId: acct, name, amount, currency, bill: String(b.id).slice(0, 25), purpose: 'Deposit' });
  res.json({ qr, name, amount, currency, bakong_id: acct, paid: b.deposit_paid === 'Y' });
}));

// Mark the deposit as paid (customer taps after scanning, or staff confirms). No auto-verify in this demo.
r.post('/bookings/:id/paid', ah(async (req, res) => {
  const { b, mine } = await loadBooking(req.params.id, req.user);
  if (b.deposit_paid === 'Y') return res.json({ booking: await threadBooking(b.thread_id) });
  await tx(async (db) => {
    await db.exec(`UPDATE portal_bookings SET deposit_paid = 'Y', status = 'PAID', deposit_paid_at = SYSTIMESTAMP, updated_at = SYSTIMESTAMP WHERE id = :id`, { id: b.id });
    await audit(req, 'PORTAL_BOOKING_PAID', 'portal_bookings', b.id, null, null, db);
    if (mine) await notify(db, { role: 'ADMIN', title: '💰 Deposit paid', message: `${req.user.name || req.user.email} paid the deposit (${b.currency} ${Number(b.deposit_amount)}).`, link: '/portal' });
    else await notify(db, { userId: b.customer_id, title: '💰 Deposit received', message: 'Thank you — your deposit is recorded.', link: '/inbox' });
  });
  res.json({ booking: await threadBooking(b.thread_id) });
}));

// Staff update a booking's status (mark the job done, or cancel it).
r.patch('/bookings/:id', ah(async (req, res) => {
  if (!canEdit(req.user)) throw forbidden();
  const { b } = await loadBooking(req.params.id, req.user);
  const status = parse(z.object({ status: z.enum(['DONE', 'CANCELLED']) }), req.body).status;
  await exec(`UPDATE portal_bookings SET status = :s, updated_at = SYSTIMESTAMP WHERE id = :id`, { s: status, id: b.id });
  await audit(req, 'PORTAL_BOOKING_STATUS', 'portal_bookings', b.id, { status: b.status }, { status });
  res.json({ ok: true });
}));

// ---------------------------------------------------------------- staff content management
const showcaseSchema = z.object({
  title_en: z.string().max(160).optional().nullable(),
  title_km: z.string().trim().min(1).max(320),
  summary_en: z.string().max(600).optional().nullable(),
  summary_km: z.string().max(600).optional().nullable(),
  body_en: z.string().max(4000).optional().nullable(),
  body_km: z.string().max(4000).optional().nullable(),
  cover_url: z.string().max(500).optional().nullable(),
  location: z.string().max(200).optional().nullable(),
  value_usd: z.coerce.number().min(0).max(1e12).optional().nullable(),
  completed_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  published: z.boolean().optional(),
  sort_order: z.coerce.number().int().min(0).max(9999).optional(),
});
const showcaseBinds = (b, u) => ({
  te: b.title_en || null, tk: b.title_km, se: b.summary_en || null, sk: b.summary_km || null,
  be: b.body_en || null, bk: b.body_km || null, cov: b.cover_url || null, loc: b.location || null,
  val: b.value_usd ?? null, don: b.completed_on || null, pub: YN(b.published !== false),
  ord: b.sort_order ?? 0, u: u?.id || null,
});

r.get('/manage/showcase', ah(async (req, res) => {
  if (!isStaff(req.user)) throw forbidden();
  res.json(await query(
    `SELECT id, title_en, title_km, summary_en, summary_km, body_en, body_km, cover_url, location,
            value_usd, TO_CHAR(completed_on,'YYYY-MM-DD') completed_on, published, sort_order
       FROM portal_showcase ORDER BY sort_order, completed_on DESC NULLS LAST`));
}));
r.get('/manage/services', ah(async (req, res) => {
  if (!isStaff(req.user)) throw forbidden();
  res.json(await query(
    `SELECT id, name_en, name_km, desc_en, desc_km, image_url, unit_en, unit_km,
            price_from, price_to, published, sort_order FROM portal_services ORDER BY sort_order, name_km`));
}));
r.post('/manage/showcase', ah(async (req, res) => {
  if (!canEdit(req.user)) throw forbidden();
  const b = parse(showcaseSchema, req.body); const p = showcaseBinds(b, req.user);
  const ins = await exec(
    `INSERT INTO portal_showcase (title_en, title_km, summary_en, summary_km, body_en, body_km, cover_url, location,
       value_usd, completed_on, published, sort_order, created_by)
     VALUES (:te,:tk,:se,:sk,:be,:bk,:cov,:loc,:val,TO_DATE(:don,'YYYY-MM-DD'),:pub,:ord,:u) RETURNING id INTO :id`,
    { ...p, id: idOut });
  const id = ins.outBinds.id[0];
  await audit(req, 'PORTAL_SHOWCASE_ADD', 'portal_showcase', id, null, { title: b.title_km });
  res.status(201).json({ id });
}));
r.put('/manage/showcase/:id', ah(async (req, res) => {
  if (!canEdit(req.user)) throw forbidden();
  const cur = await one(`SELECT id FROM portal_showcase WHERE id = :id`, { id: req.params.id });
  if (!cur) throw notFound();
  const b = parse(showcaseSchema, req.body); const p = showcaseBinds(b, req.user);
  await exec(
    `UPDATE portal_showcase SET title_en=:te, title_km=:tk, summary_en=:se, summary_km=:sk, body_en=:be, body_km=:bk,
       cover_url=:cov, location=:loc, value_usd=:val, completed_on=TO_DATE(:don,'YYYY-MM-DD'), published=:pub, sort_order=:ord
     WHERE id=:id`, { ...p, id: req.params.id });
  await audit(req, 'PORTAL_SHOWCASE_EDIT', 'portal_showcase', req.params.id, null, { title: b.title_km });
  res.json({ ok: true });
}));
r.delete('/manage/showcase/:id', ah(async (req, res) => {
  if (!canEdit(req.user)) throw forbidden();
  await trashPortal(req, 'portal_showcase', 'Showcase');
  await audit(req, 'PORTAL_SHOWCASE_DELETE', 'portal_showcase', req.params.id, null, null);
  res.json({ ok: true });
}));

const serviceSchema = z.object({
  name_en: z.string().max(160).optional().nullable(),
  name_km: z.string().trim().min(1).max(320),
  desc_en: z.string().max(1000).optional().nullable(),
  desc_km: z.string().max(1000).optional().nullable(),
  image_url: z.string().max(500).optional().nullable(),
  unit_en: z.string().max(60).optional().nullable(),
  unit_km: z.string().max(120).optional().nullable(),
  price_from: z.coerce.number().min(0).max(1e12).optional().nullable(),
  price_to: z.coerce.number().min(0).max(1e12).optional().nullable(),
  published: z.boolean().optional(),
  sort_order: z.coerce.number().int().min(0).max(9999).optional(),
});
const serviceBinds = (b) => ({
  ne: b.name_en || null, nk: b.name_km, de: b.desc_en || null, dk: b.desc_km || null, img: b.image_url || null,
  ue: b.unit_en || null, uk: b.unit_km || null, pf: b.price_from ?? null, pt: b.price_to ?? null,
  pub: YN(b.published !== false), ord: b.sort_order ?? 0,
});
r.post('/manage/services', ah(async (req, res) => {
  if (!canEdit(req.user)) throw forbidden();
  const b = parse(serviceSchema, req.body); const p = serviceBinds(b);
  const ins = await exec(
    `INSERT INTO portal_services (name_en, name_km, desc_en, desc_km, image_url, unit_en, unit_km, price_from, price_to, published, sort_order)
     VALUES (:ne,:nk,:de,:dk,:img,:ue,:uk,:pf,:pt,:pub,:ord) RETURNING id INTO :id`, { ...p, id: idOut });
  const id = ins.outBinds.id[0];
  await audit(req, 'PORTAL_SERVICE_ADD', 'portal_services', id, null, { name: b.name_km });
  res.status(201).json({ id });
}));
r.put('/manage/services/:id', ah(async (req, res) => {
  if (!canEdit(req.user)) throw forbidden();
  const cur = await one(`SELECT id FROM portal_services WHERE id = :id`, { id: req.params.id });
  if (!cur) throw notFound();
  const b = parse(serviceSchema, req.body); const p = serviceBinds(b);
  await exec(
    `UPDATE portal_services SET name_en=:ne, name_km=:nk, desc_en=:de, desc_km=:dk, image_url=:img,
       unit_en=:ue, unit_km=:uk, price_from=:pf, price_to=:pt, published=:pub, sort_order=:ord WHERE id=:id`,
    { ...p, id: req.params.id });
  await audit(req, 'PORTAL_SERVICE_EDIT', 'portal_services', req.params.id, null, { name: b.name_km });
  res.json({ ok: true });
}));
r.delete('/manage/services/:id', ah(async (req, res) => {
  if (!canEdit(req.user)) throw forbidden();
  await trashPortal(req, 'portal_services', 'Service');
  await audit(req, 'PORTAL_SERVICE_DELETE', 'portal_services', req.params.id, null, null);
  res.json({ ok: true });
}));

// ================================================================ news / partners / testimonials
// Content that staff/admin post (portal.edit) and any signed-in visitor then sees (published only).

// ---- public reads ----
r.get('/news', ah(async (req, res) => {
  const all = isStaff(req.user) && req.query.all === '1';
  res.json(await query(
    `SELECT id, title_en, title_km, excerpt_en, excerpt_km, body_en, body_km, image_url,
            TO_CHAR(published_on,'YYYY-MM-DD') published_on, published, sort_order
       FROM portal_news ${all ? '' : "WHERE published = 'Y'"}
      ORDER BY published_on DESC NULLS LAST, sort_order`));
}));
r.get('/partners', ah(async (req, res) => {
  const all = isStaff(req.user) && req.query.all === '1';
  res.json(await query(
    `SELECT id, name, logo_url, website, published, sort_order
       FROM portal_partners ${all ? '' : "WHERE published = 'Y'"} ORDER BY sort_order, name`));
}));
r.get('/testimonials', ah(async (req, res) => {
  const all = isStaff(req.user) && req.query.all === '1';
  res.json(await query(
    `SELECT id, author, role_en, role_km, quote_en, quote_km, photo_url, rating, published, sort_order
       FROM portal_testimonials ${all ? '' : "WHERE published = 'Y'"} ORDER BY sort_order, author`));
}));

// ---- news CRUD ----
const newsSchema = z.object({
  title_en: z.string().max(200).optional().nullable(),
  title_km: z.string().trim().min(1).max(400),
  excerpt_en: z.string().max(600).optional().nullable(),
  excerpt_km: z.string().max(600).optional().nullable(),
  body_en: z.string().max(8000).optional().nullable(),
  body_km: z.string().max(8000).optional().nullable(),
  image_url: z.string().max(500).optional().nullable(),
  published_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  published: z.boolean().optional(),
  sort_order: z.coerce.number().int().min(0).max(9999).optional(),
});
const newsBinds = (b, u) => ({
  te: b.title_en || null, tk: b.title_km, xe: b.excerpt_en || null, xk: b.excerpt_km || null,
  be: b.body_en || null, bk: b.body_km || null, img: b.image_url || null,
  don: b.published_on || null, pub: YN(b.published !== false), ord: b.sort_order ?? 0, u: u?.id || null,
});
r.get('/manage/news', ah(async (req, res) => {
  if (!isStaff(req.user)) throw forbidden();
  res.json(await query(
    `SELECT id, title_en, title_km, excerpt_en, excerpt_km, body_en, body_km, image_url,
            TO_CHAR(published_on,'YYYY-MM-DD') published_on, published, sort_order
       FROM portal_news ORDER BY published_on DESC NULLS LAST, sort_order`));
}));
r.post('/manage/news', ah(async (req, res) => {
  if (!canEdit(req.user)) throw forbidden();
  const b = parse(newsSchema, req.body); const p = newsBinds(b, req.user);
  const ins = await exec(
    `INSERT INTO portal_news (title_en, title_km, excerpt_en, excerpt_km, body_en, body_km, image_url, published_on, published, sort_order, created_by)
     VALUES (:te,:tk,:xe,:xk,:be,:bk,:img,NVL(TO_DATE(:don,'YYYY-MM-DD'),SYSDATE),:pub,:ord,:u) RETURNING id INTO :id`, { ...p, id: idOut });
  const id = ins.outBinds.id[0];
  await audit(req, 'PORTAL_NEWS_ADD', 'portal_news', id, null, { title: b.title_km });
  res.status(201).json({ id });
}));
r.put('/manage/news/:id', ah(async (req, res) => {
  if (!canEdit(req.user)) throw forbidden();
  const cur = await one(`SELECT id FROM portal_news WHERE id = :id`, { id: req.params.id });
  if (!cur) throw notFound();
  const b = parse(newsSchema, req.body); const p = newsBinds(b, req.user);
  await exec(
    `UPDATE portal_news SET title_en=:te, title_km=:tk, excerpt_en=:xe, excerpt_km=:xk, body_en=:be, body_km=:bk,
       image_url=:img, published_on=NVL(TO_DATE(:don,'YYYY-MM-DD'),published_on), published=:pub, sort_order=:ord WHERE id=:id`,
    { ...p, id: req.params.id });
  await audit(req, 'PORTAL_NEWS_EDIT', 'portal_news', req.params.id, null, { title: b.title_km });
  res.json({ ok: true });
}));
r.delete('/manage/news/:id', ah(async (req, res) => {
  if (!canEdit(req.user)) throw forbidden();
  await trashPortal(req, 'portal_news', 'News');
  await audit(req, 'PORTAL_NEWS_DELETE', 'portal_news', req.params.id, null, null);
  res.json({ ok: true });
}));

// ---- partners CRUD ----
const partnerSchema = z.object({
  name: z.string().trim().min(1).max(120),
  logo_url: z.string().max(500).optional().nullable(),
  website: z.string().max(300).optional().nullable(),
  published: z.boolean().optional(),
  sort_order: z.coerce.number().int().min(0).max(9999).optional(),
});
const partnerBinds = (b) => ({ nm: b.name, logo: b.logo_url || null, web: b.website || null, pub: YN(b.published !== false), ord: b.sort_order ?? 0 });
r.get('/manage/partners', ah(async (req, res) => {
  if (!isStaff(req.user)) throw forbidden();
  res.json(await query(`SELECT id, name, logo_url, website, published, sort_order FROM portal_partners ORDER BY sort_order, name`));
}));
r.post('/manage/partners', ah(async (req, res) => {
  if (!canEdit(req.user)) throw forbidden();
  const b = parse(partnerSchema, req.body); const p = partnerBinds(b);
  const ins = await exec(`INSERT INTO portal_partners (name, logo_url, website, published, sort_order) VALUES (:nm,:logo,:web,:pub,:ord) RETURNING id INTO :id`, { ...p, id: idOut });
  await audit(req, 'PORTAL_PARTNER_ADD', 'portal_partners', ins.outBinds.id[0], null, { name: b.name });
  res.status(201).json({ id: ins.outBinds.id[0] });
}));
r.put('/manage/partners/:id', ah(async (req, res) => {
  if (!canEdit(req.user)) throw forbidden();
  const cur = await one(`SELECT id FROM portal_partners WHERE id = :id`, { id: req.params.id });
  if (!cur) throw notFound();
  const b = parse(partnerSchema, req.body); const p = partnerBinds(b);
  await exec(`UPDATE portal_partners SET name=:nm, logo_url=:logo, website=:web, published=:pub, sort_order=:ord WHERE id=:id`, { ...p, id: req.params.id });
  await audit(req, 'PORTAL_PARTNER_EDIT', 'portal_partners', req.params.id, null, { name: b.name });
  res.json({ ok: true });
}));
r.delete('/manage/partners/:id', ah(async (req, res) => {
  if (!canEdit(req.user)) throw forbidden();
  await trashPortal(req, 'portal_partners', 'Partner');
  await audit(req, 'PORTAL_PARTNER_DELETE', 'portal_partners', req.params.id, null, null);
  res.json({ ok: true });
}));

// ---- testimonials CRUD ----
const testiSchema = z.object({
  author: z.string().trim().min(1).max(200),
  role_en: z.string().max(160).optional().nullable(),
  role_km: z.string().max(320).optional().nullable(),
  quote_en: z.string().max(1000).optional().nullable(),
  quote_km: z.string().max(1000).optional().nullable(),
  photo_url: z.string().max(500).optional().nullable(),
  rating: z.coerce.number().int().min(1).max(5).optional(),
  published: z.boolean().optional(),
  sort_order: z.coerce.number().int().min(0).max(9999).optional(),
});
const testiBinds = (b) => ({
  au: b.author, re: b.role_en || null, rk: b.role_km || null, qe: b.quote_en || null, qk: b.quote_km || null,
  ph: b.photo_url || null, rt: b.rating ?? 5, pub: YN(b.published !== false), ord: b.sort_order ?? 0,
});
r.get('/manage/testimonials', ah(async (req, res) => {
  if (!isStaff(req.user)) throw forbidden();
  res.json(await query(`SELECT id, author, role_en, role_km, quote_en, quote_km, photo_url, rating, published, sort_order FROM portal_testimonials ORDER BY sort_order, author`));
}));
r.post('/manage/testimonials', ah(async (req, res) => {
  if (!canEdit(req.user)) throw forbidden();
  const b = parse(testiSchema, req.body); const p = testiBinds(b);
  const ins = await exec(`INSERT INTO portal_testimonials (author, role_en, role_km, quote_en, quote_km, photo_url, rating, published, sort_order) VALUES (:au,:re,:rk,:qe,:qk,:ph,:rt,:pub,:ord) RETURNING id INTO :id`, { ...p, id: idOut });
  await audit(req, 'PORTAL_TESTI_ADD', 'portal_testimonials', ins.outBinds.id[0], null, { author: b.author });
  res.status(201).json({ id: ins.outBinds.id[0] });
}));
r.put('/manage/testimonials/:id', ah(async (req, res) => {
  if (!canEdit(req.user)) throw forbidden();
  const cur = await one(`SELECT id FROM portal_testimonials WHERE id = :id`, { id: req.params.id });
  if (!cur) throw notFound();
  const b = parse(testiSchema, req.body); const p = testiBinds(b);
  await exec(`UPDATE portal_testimonials SET author=:au, role_en=:re, role_km=:rk, quote_en=:qe, quote_km=:qk, photo_url=:ph, rating=:rt, published=:pub, sort_order=:ord WHERE id=:id`, { ...p, id: req.params.id });
  await audit(req, 'PORTAL_TESTI_EDIT', 'portal_testimonials', req.params.id, null, { author: b.author });
  res.json({ ok: true });
}));
r.delete('/manage/testimonials/:id', ah(async (req, res) => {
  if (!canEdit(req.user)) throw forbidden();
  await trashPortal(req, 'portal_testimonials', 'Testimonial');
  await audit(req, 'PORTAL_TESTI_DELETE', 'portal_testimonials', req.params.id, null, null);
  res.json({ ok: true });
}));

export default r;
