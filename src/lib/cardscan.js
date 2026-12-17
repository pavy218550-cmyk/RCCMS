// Reading Cambodian ID cards and driving licences in the browser (tesseract.js, Khmer + English).
// Several passes are made over the same photo and the best reading of each field is kept:
//   1. the whole card, Khmer + English            2. the text area, Khmer + English, one text block
//   3. the same area in pure black & white        4. English only (numbers, dates, Latin name; the MRZ on ID cards)
// Nothing is saved here: the caller shows every value for a person to check and confirm.
import { parseMRZ } from './mrz.js';

export const CARD_TYPES = ['NATIONAL_ID', 'DRIVING_LICENSE'];

/** [key, English label, Khmer label, input type] */
export const CARD_FIELDS = {
  NATIONAL_ID: [['id_number', 'ID number', 'លេខអត្តសញ្ញាណប័ណ្ណ'], ['name_km', 'Name (Khmer)', 'គោត្តនាម និងនាម (ខ្មែរ)'], ['name_en', 'Name (Latin)', 'ឈ្មោះ (ឡាតាំង)'],
    ['dob', 'Date of birth', 'ថ្ងៃខែឆ្នាំកំណើត', 'date'], ['gender', 'Gender', 'ភេទ'], ['expiry_date', 'Expiry date', 'ថ្ងៃផុតសុពលភាព', 'date'], ['address', 'Address', 'អាសយដ្ឋាន']],
  DRIVING_LICENSE: [['license_number', 'Licence number', 'លេខប័ណ្ណបើកបរ'], ['name_km', 'Name (Khmer)', 'ឈ្មោះ (ខ្មែរ)'], ['name_en', 'Name (Latin)', 'ឈ្មោះ (ឡាតាំង)'],
    ['dob', 'Date of birth', 'ថ្ងៃខែឆ្នាំកំណើត', 'date'], ['gender', 'Gender', 'ភេទ'], ['license_class', 'Category', 'ប្រភេទប័ណ្ណ'],
    ['issue_date', 'Issue date', 'ថ្ងៃចេញប័ណ្ណ', 'date'], ['expiry_date', 'Expiry date', 'ថ្ងៃផុតសុពលភាព', 'date'], ['address', 'Address', 'អាសយដ្ឋាន']],
};

// ------------------- text helpers -------------------
const KM_DIGITS = '០១២៣៤៥៦៧៨៩';
export const normalize = (s = '') => s.replace(/[០-៩]/g, (d) => String(KM_DIGITS.indexOf(d))).replace(/\r/g, '');
const KHMER = /[ក-៿]/g;
const khmerCount = (s = '') => (s.match(KHMER) || []).length;
const MONTHS = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 };

export const toISO = (d, m, y) => {
  let yy = Number(y); if (yy < 100) yy += yy > 50 ? 1900 : 2000;
  const mm = Number(m), dd = Number(d);
  if (!(mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31 && yy >= 1900 && yy <= 2100)) return '';
  return `${yy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
};
/** Dates written 01.08.2004, 01/08/04, 01-08-2004 or 01 AUG 2004, in reading order. */
export const allDates = (t = '') => {
  const out = [];
  const re = /\b(\d{1,2})\s*[./-]\s*(\d{1,2})\s*[./-]\s*(\d{2,4})\b|\b(\d{1,2})\s*[ -]?\s*(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)[A-Z]*\.?\s*[ -]?\s*(\d{4})\b/gi;
  for (const m of t.matchAll(re)) {
    const v = m[1] ? toISO(m[1], m[2], m[3]) : toISO(m[4], MONTHS[m[5].slice(0, 3).toUpperCase()], m[6]);
    if (v) out.push(v);
  }
  return out;
};
/** The first date on a line matching `label`, or on the line after it. */
const dateNear = (lines, label) => {
  for (let i = 0; i < lines.length; i++) {
    if (!label.test(lines[i])) continue;
    const d = [...allDates(lines[i]), ...allDates(lines[i + 1] || '')];
    if (d.length) return d[0];
  }
  return '';
};
const afterLabel = (l, re) => (/[:៖]/.test(l) ? l.split(/[:៖]/).slice(1).join(' ') : l.replace(re, '')).trim();
const cleanKhmer = (s = '') => s.replace(/[A-Za-z0-9|_~`'"\\/<>{}[\]()=+*#@$%^&.,;!?:៖-]+/g, ' ').replace(/\s+/g, ' ').trim();
const cleanLatin = (s = '') => s.toUpperCase().replace(/[^A-Z' -]/g, ' ').replace(/\s+/g, ' ').trim();
const LATIN_STOP = /KINGDOM|CAMBODIA|DRIVING|LICEN[CS]E|MINISTRY|PUBLIC|TRANSPORT|WORKS|NATION|RELIGION|KING|CATEGORY|CLASS|DATE|BIRTH|EXPIR|ISSUE|ADDRESS|NAME|SEX|IDKHM|VALID|PERMIS|CONDUIRE|PLACE/;
const yymmdd = (s, future) => { const y = Number(s.slice(0, 2)); const full = future ? 2000 + y : (y > 40 ? 1900 + y : 2000 + y); return `${full}-${s.slice(2, 4)}-${s.slice(4, 6)}`; };
const genderOf = (text) => (/(ស្រី|\bSEX\s*[:.]?\s*F\b|\bFEMALE\b)/i.test(text) ? 'FEMALE' : /(ប្រុស|\bSEX\s*[:.]?\s*M\b|\bMALE\b)/i.test(text) ? 'MALE' : '');
const addressOf = (lines) => {
  const ai = lines.findIndex((l) => /(អាស\S{0,6}ន|ទីលំនៅ|address)/i.test(l));
  if (ai < 0) return '';
  const next = lines[ai + 1] || '';
  const extra = /(ឃុំ|សង្កាត់|ស្រុក|ខណ្ឌ|ខេត្ត|ក្រុង|ភូមិ)/.test(next) && !/(សុពល|ថ្ងៃ|IDKHM|ផុត)/.test(next) ? ' ' + next : '';
  return (afterLabel(lines[ai], /.*(អាស\S{0,6}ន|ទីលំនៅ|address)/i) + extra).replace(/[|\\/_~]+/g, ' ').replace(/\s+/g, ' ').trim();
};

/** Read the fields of one card from one OCR text. */
export function parseCard(raw, type) {
  const text = normalize(raw);
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const dates = allDates(text);
  const f = {};
  if (type === 'NATIONAL_ID') {
    const flat = lines.map((l) => l.replace(/\s/g, ''));
    const mrz1 = flat.find((l) => /^IDKHM/i.test(l));
    if (mrz1) f.id_number = (mrz1.match(/^IDKHM(\d{9})/i) || [])[1];
    const mrz2 = flat.find((l) => /^\d{6}\d[MF<]\d{6}/.test(l));
    if (mrz2) { f.dob = yymmdd(mrz2.slice(0, 6)); f.gender = mrz2[7] === 'M' ? 'MALE' : mrz2[7] === 'F' ? 'FEMALE' : ''; f.expiry_date = yymmdd(mrz2.slice(8, 14), true); }
    const mrz3 = flat.find((l) => /^[A-Z]+<<[A-Z<]+$/.test(l));
    if (mrz3) f.name_en = mrz3.split('<<').map((p) => p.replace(/</g, ' ').trim()).filter(Boolean).join(' ');
    f.id_number ||= (text.match(/\b(\d{9})\b/) || [])[1] || '';
    const kmName = lines.find((l) => /(គោ\S*នាម|នាម\s*[:៖])/.test(l));
    if (kmName) f.name_km = cleanKhmer(afterLabel(kmName, /.*នាម/));
    f.gender ||= genderOf(text);
    f.dob ||= dateNear(lines, /(កំណើត|birth)/i) || dates[0] || '';
    f.expiry_date ||= dateNear(lines, /(ដល់ថ្ងៃ|ផុត|expir)/i) || (dates.length > 1 ? dates[dates.length - 1] : '');
    f.address = addressOf(lines);
  } else {
    // Driving licence (Ministry of Public Works and Transport, Khmer + English labels).
    const noLine = lines.find((l) => /(លេខ\S*|\bNo\b\.?|N°|Licen[cs]e\s*No)/i.test(l) && /\d{5,}/.test(l));
    const digits = (s) => (s.match(/[A-Z]{0,3}\s?-?\d[\d -]{5,14}\d/i) || [''])[0].replace(/\s+/g, '');
    f.license_number = noLine ? digits(afterLabel(noLine, /.*(No\.?|N°|លេខ\S*)/i)) || digits(noLine) : '';
    if (!f.license_number) {
      const dateish = new Set(dates.map((d) => d.replace(/-/g, '')));
      f.license_number = ([...text.matchAll(/\b\d{8,12}\b/g)].map((m) => m[0]).find((n) => !dateish.has(n)) || '');
    }
    const CLS = '(?:A1|A|B1|B|C1|C|D1|D|E)(?![A-Za-z])';
    const cls = text.match(new RegExp(`(?:ប្រភេទ(?:ប័ណ្ណ)?|Category|Class|Cat\\.)(?:\\s*(?:Category|Class))?\\s*[:៖.]?\\s*(${CLS}(?:\\s*[,/ ]\\s*${CLS})*)`, 'i'));
    f.license_class = cls ? cls[1].replace(/\s+/g, '').toUpperCase().replace(/[/]/g, ',') : '';
    const kmIdx = lines.findIndex((l) => /(ឈ្មោះ|នាម)/.test(l));
    if (kmIdx >= 0) {
      const same = cleanKhmer(afterLabel(lines[kmIdx], /.*(ឈ្មោះ|នាម)/));
      f.name_km = khmerCount(same) >= 2 ? same : cleanKhmer(lines[kmIdx + 1] || '');
    }
    const enIdx = lines.findIndex((l) => /\bname\b/i.test(l));
    let en = enIdx >= 0 ? cleanLatin(afterLabel(lines[enIdx], /.*\bname\b/i)) : '';
    if (!en || en.split(' ').length < 2) {
      en = lines.map(cleanLatin).find((l) => /^[A-Z']{2,}( [A-Z']{2,}){1,3}$/.test(l) && !LATIN_STOP.test(l)) || en;
    }
    f.name_en = en;
    f.gender = genderOf(text);
    const sorted = [...dates].sort();
    f.dob = dateNear(lines, /(កំណើត|birth|\bDOB\b)/i) || sorted[0] || '';
    f.issue_date = dateNear(lines, /(ចេញ|issue|délivr)/i) || (sorted.length > 2 ? sorted[1] : '');
    f.expiry_date = dateNear(lines, /(ផុត|expir|valid|សុពល)/i) || (sorted.length > 1 ? sorted[sorted.length - 1] : '');
    f.address = addressOf(lines);
  }
  for (const k of Object.keys(f)) if (!f[k]) delete f[k];
  return f;
}

/** Pick the best Khmer reading: most Khmer letters, few stray symbols, a sensible length. */
const bestKhmer = (cands) => cands.filter(Boolean)
  .map((s) => ({ s, score: khmerCount(s) - 3 * (s.match(/[^ក-៿\s]/g) || []).length - (s.length > 60 ? 20 : 0) }))
  .sort((a, b) => b.score - a.score)[0]?.s || '';

/**
 * Read the MRZ from every pass separately and keep, field by field, a value whose check digit
 * matched. One pass often reads line 2 right while another reads the name line right.
 */
export function bestMRZ(texts) {
  const reads = texts.filter(Boolean).map((t) => parseMRZ(t));
  const all = texts.filter(Boolean).join('\n');
  if (all) reads.push(parseMRZ(all));
  const fields = {}, checks = {};
  for (const r of reads) {
    for (const [k, v] of Object.entries(r.fields)) {
      if (!v) continue;
      if (!fields[k] || (!checks[k] && r.checks[k])) { fields[k] = v; checks[k] = !!r.checks[k]; }
    }
  }
  return { fields, checks };
}

/** Combine the passes into one set of fields plus a confidence (0–100) for each. */
export function mergeCard(type, passes) {
  const [A, B, C, D, E] = [0, 1, 2, 3, 4].map((i) => passes[i] || { text: '', lines: [] });
  const main = parseCard(A.text, type);
  const kh = [B, C].map((p) => parseCard(p.text, type));
  const en = parseCard(D.text, type);
  const f = { ...main };
  // Latin letters, numbers and dates: the English-only pass reads them best.
  for (const k of ['name_en', 'id_number', 'license_number', 'license_class', 'dob', 'issue_date', 'expiry_date', 'gender']) if (en[k] && (!f[k] || k !== 'gender')) f[k] = en[k];
  f.name_km = bestKhmer([main.name_km, ...kh.map((k) => k.name_km)]);
  f.address = bestKhmer([main.address, ...kh.map((k) => k.address)]) || main.address || '';
  // OCR noise before the first Khmer letter ("ៈ Bap …") is not part of the name or address.
  for (const k of ['name_km', 'address']) if (f[k]) f[k] = f[k].replace(/^[^ក-ឳ]+/, '').trim();
  if (!f.gender) f.gender = kh.map((k) => k.gender).find(Boolean) || '';

  let mrz = null;
  if (type === 'NATIONAL_ID') {
    mrz = bestMRZ([E, D, A, C, B].map((p) => p.text));
    for (const [k, v] of Object.entries(mrz?.fields || {})) if (v) f[k] = v;
  }
  const allLines = passes.flatMap((p) => p?.lines || []);
  const conf = {};
  for (const [k] of CARD_FIELDS[type]) {
    const v = f[k];
    if (!v) { conf[k] = 0; continue; }
    if (mrz?.fields?.[k] && mrz.fields[k] === v) { conf[k] = mrz.checks[k] ? 99 : 60; continue; }
    const needle = normalize(String(v)).replace(/[\s-]/g, '').slice(0, 8);
    const hit = allLines.filter((l) => normalize(l.text).replace(/[\s-]/g, '').includes(needle)).sort((a, b) => b.confidence - a.confidence)[0];
    conf[k] = hit ? Math.round(hit.confidence) : (/date|dob/.test(k) ? 70 : 55);
  }
  for (const k of Object.keys(f)) if (!f[k]) delete f[k];
  return { fields: f, conf, mrzVerified: !!mrz?.checks?.id_number };
}

// ------------------- image helpers -------------------
export const FULL = { x: 0, y: 0, w: 1, h: 1 };

/** The photo turned by `rotate` degrees (no crop), at most `max` px on its long side. */
export function rotated(img, rotate, max = 2600) {
  const rot = ((rotate % 360) + 360) % 360;
  const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const w = img.naturalWidth * s, h = img.naturalHeight * s;
  const c = document.createElement('canvas');
  c.width = Math.round(rot % 180 ? h : w); c.height = Math.round(rot % 180 ? w : h);
  const ctx = c.getContext('2d');
  ctx.translate(c.width / 2, c.height / 2); ctx.rotate((rot * Math.PI) / 180);
  ctx.drawImage(img, -w / 2, -h / 2, w, h);
  return c;
}

/** Rotate, then crop (fractions of the rotated photo), then optionally enhance. `minWidth` upscales small crops for OCR. */
export function renderEdited(img, { rotate = 0, crop = FULL, enhance }, { minWidth = 0, maxSide = 2400 } = {}) {
  const r = rotated(img, rotate);
  const sx = crop.x * r.width, sy = crop.y * r.height, sw = crop.w * r.width, sh = crop.h * r.height;
  let scale = Math.min(maxSide / Math.max(sw, sh), Math.max(1, minWidth / sw));
  if (!minWidth) scale = Math.min(1, scale);
  const c = document.createElement('canvas');
  c.width = Math.round(sw * scale); c.height = Math.round(sh * scale);
  const ctx = c.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  if (enhance) ctx.filter = 'grayscale(1) contrast(1.5) brightness(1.06)';
  ctx.drawImage(r, sx, sy, sw, sh, 0, 0, c.width, c.height);
  if (enhance) sharpen(c);
  return c;
}

/** Light unsharp mask: makes thin Khmer strokes and MRZ characters crisper for OCR. */
export function sharpen(c, amount = 0.55) {
  const ctx = c.getContext('2d');
  const { width: w, height: h } = c;
  const src = ctx.getImageData(0, 0, w, h); const d = src.data; const o = new Uint8ClampedArray(d);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = (y * w + x) * 4;
      for (let k = 0; k < 3; k++) {
        const blur = (d[i - 4 + k] + d[i + 4 + k] + d[i - w * 4 + k] + d[i + w * 4 + k]) / 4;
        o[i + k] = d[i + k] + amount * (d[i + k] - blur);
      }
    }
  }
  ctx.putImageData(new ImageData(o, w, h), 0, 0);
}

/** Copy part of a canvas (fractions) into a new canvas — used to read regions of a card separately. */
export function region(c, x, y, w, h) {
  const o = document.createElement('canvas');
  o.width = Math.round(c.width * w); o.height = Math.round(c.height * h);
  o.getContext('2d').drawImage(c, c.width * x, c.height * y, o.width, o.height, 0, 0, o.width, o.height);
  return o;
}

/** Pure black & white (Otsu threshold): removes the coloured guilloche background printed behind the text. */
export function binarize(c) {
  const o = document.createElement('canvas');
  o.width = c.width; o.height = c.height;
  const ctx = o.getContext('2d');
  ctx.drawImage(c, 0, 0);
  const img = ctx.getImageData(0, 0, o.width, o.height); const d = img.data;
  const hist = new Array(256).fill(0);
  for (let i = 0; i < d.length; i += 4) { const g = (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) | 0; d[i] = g; hist[g]++; }
  const total = d.length / 4; let sum = 0; for (let t = 0; t < 256; t++) sum += t * hist[t];
  let sumB = 0, wB = 0, best = 0, thr = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t]; if (!wB) continue; const wF = total - wB; if (!wF) break;
    sumB += t * hist[t]; const mB = sumB / wB, mF = (sum - sumB) / wF; const between = wB * wF * (mB - mF) ** 2;
    if (between > best) { best = between; thr = t; }
  }
  for (let i = 0; i < d.length; i += 4) { const v = d[i] > thr ? 255 : 0; d[i] = d[i + 1] = d[i + 2] = v; }
  ctx.putImageData(img, 0, 0);
  return o;
}

/**
 * Scan a card photo. `edit` = { rotate, crop }. `onProgress({ step, steps, p, status })`.
 * Returns { fields, conf, mrzVerified, passes } — `passes` keeps the raw text of every pass for checking.
 */
export async function scanCard(img, type, edit = {}, onProgress = () => {}) {
  const canvas = renderEdited(img, { ...edit, enhance: true }, { minWidth: 2200 });
  const { createWorker } = await import('tesseract.js');
  const isId = type === 'NATIONAL_ID';
  const steps = 4; let step = 1;
  const logger = (m) => onProgress({ step, steps, p: m.progress || 0, status: m.status });
  const lineList = (data) => (data.blocks || []).flatMap((b) => b.paragraphs || []).flatMap((p) => p.lines || []).map((l) => ({ text: l.text, confidence: l.confidence }));
  const read = async (w, image) => { const { data } = await w.recognize(image, {}, { text: true, blocks: true }); return { text: data.text, confidence: data.confidence, lines: lineList(data) }; };

  const kw = await createWorker(['khm', 'eng'], 1, { logger });
  const A = await read(kw, canvas);
  step = 2; await kw.setParameters({ tessedit_pageseg_mode: '6' });
  // Text area: right of the photo on the ID card (top 62%); most of the licence.
  const area = isId ? region(canvas, 0.2, 0, 0.8, 0.62) : region(canvas, 0.22, 0.08, 0.78, 0.84);
  const B = await read(kw, area);
  step = 3; const C = await read(kw, binarize(area));
  await kw.terminate();
  step = 4;
  const ew = await createWorker('eng', 1, { logger });
  await ew.setParameters({ tessedit_pageseg_mode: '6' });
  const D = await read(ew, isId ? region(canvas, 0, 0.55, 1, 0.45) : canvas);
  // ID card: one more read of the MRZ in black & white, limited to the MRZ alphabet (A–Z, 0–9, <).
  // That stops '<' being read as L/K/C and keeps the check-digit fields clean.
  let E = null;
  if (isId) {
    await ew.setParameters({ tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<' });
    const mrzArea = region(canvas, 0, 0.6, 1, 0.4); sharpen(mrzArea);
    E = await read(ew, binarize(mrzArea));
  }
  await ew.terminate();
  onProgress({ step: steps, steps, p: 1, status: 'done' });
  return { ...mergeCard(type, [A, B, C, D, E]), passes: { A: A.text, B: B.text, C: C.text, D: D.text, E: E?.text || '' }, confidence: Math.round(A.confidence) };
}
