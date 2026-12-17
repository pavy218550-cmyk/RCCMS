// OCR provider abstraction.
//  - "tesseract-browser": OCR runs in the user's browser (tesseract.js, khm+eng); the server stores results.
//  - "google-vision":     server-side Google Cloud Vision DOCUMENT_TEXT_DETECTION (needs GOOGLE_VISION_API_KEY).
// Results are always saved as PENDING and require a human to verify them. Nothing is auto-approved.
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { query, one, tx, oracledb, asciiJson } from '../db.js';
import { allow } from '../auth.js';
import { ah, parse, bad, notFound, forbidden, audit, HttpError } from '../lib/util.js';
import { canOpen, visibleSql } from './documents.js';
import { id as idSchema } from '../lib/schemas.js';

const r = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024 } });

export const providers = {
  'google-vision': {
    available: () => !!process.env.GOOGLE_VISION_API_KEY,
    async extract(buffer) {
      const resp = await fetch(`https://vision.googleapis.com/v1/images:annotate?key=${process.env.GOOGLE_VISION_API_KEY}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requests: [{ image: { content: buffer.toString('base64') },
          features: [{ type: 'DOCUMENT_TEXT_DETECTION' }], imageContext: { languageHints: ['km', 'en'] } }] }),
      });
      if (!resp.ok) throw new HttpError(502, `Google Vision error ${resp.status}`);
      const j = await resp.json();
      const a = j.responses?.[0];
      if (a?.error) throw new HttpError(502, a.error.message);
      const pages = a?.fullTextAnnotation?.pages || [];
      const confs = pages.flatMap((p) => p.blocks || []).map((b) => b.confidence).filter((c) => c != null);
      const confidence = confs.length ? Math.round((confs.reduce((s, c) => s + c, 0) / confs.length) * 10000) / 100 : null;
      return { text: a?.fullTextAnnotation?.text || '', confidence };
    },
  },
};

r.get('/providers', allow('scanner'), (req, res) => {
  res.json({ server: Object.entries(providers).filter(([, p]) => p.available()).map(([k]) => k), browser: ['tesseract-browser'] });
});

r.post('/extract', allow('scanner', 'edit'), upload.single('file'), ah(async (req, res) => {
  const name = req.body.provider || 'google-vision';
  const p = providers[name];
  if (!p || !p.available()) throw new HttpError(501, `OCR provider ${name} is not configured; use in-browser OCR`);
  if (!req.file) throw bad('No image');
  res.json({ provider: name, ...(await p.extract(req.file.buffer)) });
}));

const saveSchema = z.object({
  document_id: idSchema,
  doc_type: z.string().max(30),
  provider: z.string().max(40),
  raw_text: z.string().max(20000).optional().default(''),
  fields: z.record(z.any()).default({}),
  confidence: z.coerce.number().min(0).max(100).nullable().optional(),
});

r.post('/results', allow('scanner', 'edit'), ah(async (req, res) => {
  const d = parse(saveSchema, req.body);
  const out = await tx(async (db) => {
    const doc = await db.one('SELECT id, employee_id, privacy FROM employee_documents WHERE id = :id', { id: d.document_id });
    if (!doc) throw notFound('Document not found');
    if (!canOpen(doc, req.user)) throw forbidden('This document is private');
    const ins = await db.exec(`INSERT INTO ocr_results (document_id, doc_type, provider, raw_text, fields_json, confidence, created_by)
                               VALUES (:d, :t, :p, :rawtxt, :f, :c, :u) RETURNING id INTO :id`,
    { d: d.document_id, t: d.doc_type, p: d.provider, rawtxt: { val: d.raw_text, type: oracledb.DB_TYPE_NCLOB }, f: asciiJson(d.fields),
      c: d.confidence ?? null, u: req.user.id, id: { dir: oracledb.BIND_OUT, type: oracledb.STRING, maxSize: 32 } });
    return ins.outBinds.id[0];
  });
  res.status(201).json({ id: out, status: 'PENDING' });
}));

// Human confirmation step: records who verified the (possibly corrected) values.
r.post('/results/:id/verify', allow('documents', 'approve'), ah(async (req, res) => {
  const { fields, decision } = parse(z.object({ fields: z.record(z.any()), decision: z.enum(['VERIFIED', 'REJECTED']) }), req.body);
  await tx(async (db) => {
    const old = await db.one(`SELECT o.id, o.status, o.fields_json, d.employee_id, d.privacy FROM ocr_results o JOIN employee_documents d ON d.id = o.document_id
                               WHERE o.id = :id FOR UPDATE OF o.status`, { id: req.params.id });
    if (!old) throw notFound();
    if (!canOpen(old, req.user)) throw forbidden('This document is private');
    if (old.status !== 'PENDING') throw bad(`Already ${old.status}`);
    await db.exec(`UPDATE ocr_results SET status = :s, fields_json = :f, verified_by = :u, verified_at = SYSTIMESTAMP WHERE id = :id`,
      { s: decision, f: asciiJson(fields), u: req.user.id, id: req.params.id });
    await audit(req, `OCR_${decision}`, 'ocr_results', req.params.id, { fields: JSON.parse(old.fields_json || '{}') }, { fields }, db);
  });
  res.json({ ok: true });
}));

r.get('/results', allow('documents'), ah(async (req, res) => {
  // OCR text of a private / restricted card is as sensitive as the card itself.
  const v = visibleSql(req.user);
  const rows = await query(`
    SELECT o.id, o.document_id, o.doc_type, o.provider, o.confidence, o.status, o.fields_json, o.created_at, o.verified_at,
           u.full_name AS verified_by_name, c.full_name AS created_by_name, d.title, d.file_name
      FROM ocr_results o JOIN employee_documents d ON d.id = o.document_id
      LEFT JOIN users u ON u.id = o.verified_by LEFT JOIN users c ON c.id = o.created_by
     WHERE ${v.sql}
     ORDER BY o.created_at DESC FETCH FIRST 100 ROWS ONLY`, v.binds);
  res.json({ rows: rows.map((x) => ({ ...x, fields: JSON.parse(x.fields_json || '{}') })) });
}));

export default r;
