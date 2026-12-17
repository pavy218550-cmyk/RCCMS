import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { ScanText, Camera, Upload, RotateCw, Crop, Wand2, Sparkles, Save, ShieldCheck, Receipt, Fuel, UserCog, FileText, AlertTriangle, RefreshCw, X, Move, IdCard, Maximize, Check, Car, Wrench, FileSignature, File as FileIcon, ImagePlus, ScanLine, Lightbulb } from 'lucide-react';
import CameraCapture from '../components/CameraCapture.jsx';
import { feedback } from '../lib/feedback.js';
import { api } from '../lib/api.js';
import { parseMRZ } from '../lib/mrz.js';
import { CARD_FIELDS, CARD_TYPES, FULL, mergeCard, parseCard, region, renderEdited, rotated, scanCard } from '../lib/cardscan.js';
import CropBox from '../components/CropBox.jsx';
import { useAuth } from '../lib/auth.jsx';
import { useI18n, useEnum } from '../lib/i18n.jsx';
import { dateTime, todayKH } from '../lib/format.js';
import { empOpts, enumOpts } from '../lib/options.js';
import { SimpleTable } from '../components/DataTable.jsx';
import { Badge, Button, Card, ConfirmDialog, ErrorBox, Field, Input, Modal, PageHeader, Progress, Select, Tabs, Textarea, cx, useAsync, useToast } from '../components/ui.jsx';

const DOC_TYPES = ['NATIONAL_ID', 'DRIVING_LICENSE', 'FUEL_RECEIPT', 'EXPENSE_RECEIPT', 'MAINTENANCE_INVOICE', 'CONTRACT', 'OTHER'];
// Tile look of each type and the camera guide that fits it.
const TYPE_UI = {
  NATIONAL_ID: { icon: IdCard, tone: 'from-navy-600 to-navy-900 !text-brand', guide: 'card' },
  DRIVING_LICENSE: { icon: Car, tone: 'from-navy-600 to-navy-900 !text-brand', guide: 'card' },
  FUEL_RECEIPT: { icon: Fuel, tone: 'from-navy-600 to-navy-900 !text-brand', guide: 'receipt' },
  EXPENSE_RECEIPT: { icon: Receipt, tone: 'from-navy-600 to-navy-900 !text-brand', guide: 'receipt' },
  MAINTENANCE_INVOICE: { icon: Wrench, tone: 'from-amber-300 to-brand !text-navy-900', guide: 'doc' },
  CONTRACT: { icon: FileSignature, tone: 'from-navy-600 to-navy-900 !text-brand', guide: 'doc' },
  OTHER: { icon: FileIcon, tone: 'from-navy-600 to-navy-900 !text-brand', guide: 'doc' },
};

// Fields shown for each document type: [key, English, Khmer, input type]. Every value stays editable; nothing is saved until a person confirms.
const FIELDS = {
  NATIONAL_ID: CARD_FIELDS.NATIONAL_ID,
  DRIVING_LICENSE: CARD_FIELDS.DRIVING_LICENSE,
  FUEL_RECEIPT: [['vendor', 'Fuel station', 'ស្ថានីយប្រេង'], ['date', 'Date', 'កាលបរិច្ឆេទ', 'date'], ['liters', 'Liters', 'ចំនួនលីត្រ', 'number'], ['unit_price', 'Unit price', 'តម្លៃក្នុងមួយលីត្រ', 'number'], ['total', 'Total', 'សរុប', 'number'], ['currency', 'Currency', 'រូបិយប័ណ្ណ'], ['receipt_no', 'Receipt no.', 'លេខវិក្កយបត្រ']],
  EXPENSE_RECEIPT: [['vendor', 'Vendor', 'អ្នកលក់'], ['date', 'Date', 'កាលបរិច្ឆេទ', 'date'], ['total', 'Total', 'សរុប', 'number'], ['currency', 'Currency', 'រូបិយប័ណ្ណ'], ['receipt_no', 'Receipt no.', 'លេខវិក្កយបត្រ'], ['description', 'Description', 'ការពិពណ៌នា']],
  MAINTENANCE_INVOICE: [['vendor', 'Garage / provider', 'យានដ្ឋាន / អ្នកផ្តល់សេវា'], ['date', 'Date', 'កាលបរិច្ឆេទ', 'date'], ['total', 'Total', 'សរុប', 'number'], ['currency', 'Currency', 'រូបិយប័ណ្ណ'], ['receipt_no', 'Invoice no.', 'លេខវិក្កយបត្រ'], ['description', 'Work done', 'ការងារដែលបានធ្វើ']],
  CONTRACT: [['title', 'Title', 'ចំណងជើង'], ['date', 'Date', 'កាលបរិច្ឆេទ', 'date'], ['party', 'Party', 'ភាគីកិច្ចសន្យា']],
  OTHER: [['title', 'Title', 'ចំណងជើង'], ['date', 'Date', 'កាលបរិច្ឆេទ', 'date'], ['reference', 'Reference', 'លេខយោង']],
};

// ------------------- Text parsing -------------------
const KM = '០១២៣៤៥៦៧៨៩';
const normalize = (s) => s.replace(/[០-៩]/g, (d) => String(KM.indexOf(d))).replace(/\r/g, '');
const toISO = (d, m, y) => {
  let yy = Number(y); if (yy < 100) yy += yy > 50 ? 1900 : 2000;
  const mm = Number(m), dd = Number(d);
  if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return '';
  return `${yy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
};
const allDates = (t) => [...t.matchAll(/\b(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})\b/g)].map((m) => toISO(m[1], m[2], m[3])).filter(Boolean);
const yymmdd = (s, future) => { const y = Number(s.slice(0, 2)); const full = future ? 2000 + y : (y > 40 ? 1900 + y : 2000 + y); return `${full}-${s.slice(2, 4)}-${s.slice(4, 6)}`; };
const amount = (s) => { const n = s.replace(/[,\s]/g, ''); return /^\d+(\.\d+)?$/.test(n) ? n : ''; };

export function parseText(raw, type) {
  if (CARD_TYPES.includes(type)) return parseCard(raw, type);
  const text = normalize(raw);
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const f = {};
  const dates = allDates(text);
  if (type === 'NATIONAL_ID') {
    const mrz1 = lines.find((l) => /^ID ?KHM/i.test(l.replace(/\s/g, '')));
    if (mrz1) f.id_number = (mrz1.replace(/\s/g, '').match(/^IDKHM(\d{9})/i) || [])[1];
    const mrz2 = lines.map((l) => l.replace(/\s/g, '')).find((l) => /^\d{6}\d[MF<]\d{6}/.test(l));
    if (mrz2) { f.dob = yymmdd(mrz2.slice(0, 6)); f.gender = mrz2[7] === 'M' ? 'MALE' : mrz2[7] === 'F' ? 'FEMALE' : ''; f.expiry_date = yymmdd(mrz2.slice(8, 14), true); }
    const mrz3 = lines.find((l) => /^[A-Z]+<<[A-Z<]+$/.test(l.replace(/\s/g, '')));
    if (mrz3) f.name_en = mrz3.replace(/\s/g, '').split('<<').map((p) => p.replace(/</g, ' ').trim()).filter(Boolean).join(' ');
    f.id_number ||= (text.match(/\b(\d{9})\b/) || [])[1] || '';
    const afterLabel = (l, re) => (/[:៖]/.test(l) ? l.split(/[:៖]/).slice(1).join(' ') : l.replace(re, '')).trim();
    const kmName = lines.find((l) => /(គោ\S*នាម|នាម\s*[:៖])/.test(l));
    if (kmName) f.name_km = afterLabel(kmName, /.*នាម/).replace(/[A-Za-z0-9|_~`'"\\/<>{}\[\]()=+*#@$%^&.,;!?-]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!f.gender) f.gender = /ស្រី/.test(text) ? 'FEMALE' : /ប្រុស/.test(text) ? 'MALE' : '';
    if (!f.dob && dates.length) f.dob = dates[0];
    if (!f.expiry_date && dates.length > 1) f.expiry_date = dates[dates.length - 1];
    // OCR often garbles the label (អាសឃដ្ធាន…): accept anything that starts with អាស…ន. The card prints the address on two lines.
    const ai = lines.findIndex((l) => /(អាស\S{0,6}ន|ទីលំនៅ)/.test(l));
    if (ai >= 0) {
      const next = lines[ai + 1] || '';
      const extra = /(ឃុំ|សង្កាត់|ស្រុក|ខណ្ឌ|ខេត្ត|ក្រុង)/.test(next) && !/(សុពល|ថ្ងៃ|IDKHM)/.test(next) ? ' ' + next : '';
      f.address = (afterLabel(lines[ai], /.*(អាស\S{0,6}ន|ទីលំនៅ)/) + extra).replace(/[|\\\/_~]+/g, ' ').replace(/\s+/g, ' ').trim();
    }
  } else if (type === 'DRIVING_LICENSE') {
    f.license_number = (text.match(/\b(?:No\.?|N°|លេខ)\s*[:៖]?\s*([A-Z0-9-]{6,15})/i) || text.match(/\b([A-Z]{0,2}\d{7,12})\b/) || [])[1] || '';
    f.license_class = (text.match(/\b(?:Class|Category|ប្រភេទ)\s*[:៖]?\s*([A-E]1?(?:\s*,\s*[A-E]1?)*)/i) || [])[1] || '';
    const nameLine = lines.find((l) => /^name\b/i.test(l)); if (nameLine) f.name_en = nameLine.replace(/^name\s*[:.]?\s*/i, '');
    [f.dob, f.issue_date, f.expiry_date] = [dates[0] || '', dates[1] || '', dates[2] || dates[1] || ''];
  } else if (['FUEL_RECEIPT', 'EXPENSE_RECEIPT', 'MAINTENANCE_INVOICE'].includes(type)) {
    f.vendor = lines.find((l) => /[A-Za-zក-៿]{3,}/.test(l) && !/receipt|invoice|វិក្កយបត្រ|បង្កាន់ដៃ/i.test(l)) || '';
    f.date = dates[0] || '';
    f.currency = /(៛|KHR|riel|រៀល)/i.test(text) && !/(\$|USD)/i.test(text) ? 'KHR' : 'USD';
    const totalLine = [...lines].reverse().find((l) => /(grand\s*total|total|amount\s*due|សរុប|ទឹកប្រាក់)/i.test(l));
    const nums = (s) => [...(s || '').matchAll(/(\d{1,3}(?:[,\s]\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/g)].map((m) => amount(m[1])).filter(Boolean);
    const tl = nums(totalLine);
    f.total = tl.length ? tl[tl.length - 1] : (nums(text).sort((a, b) => Number(b) - Number(a))[0] || '');
    f.receipt_no = (text.match(/(?:No|N°|Receipt|Invoice|លេខ)\s*[.#:៖]?\s*([A-Z0-9-]{3,20})/i) || [])[1] || '';
    if (type === 'FUEL_RECEIPT') {
      f.liters = amount((text.match(/(\d+(?:[.,]\d+)?)\s*(?:L\b|Ltr|Lit|liters?|litres?|លីត្រ)/i) || [])[1]?.replace(',', '.') || '');
      f.unit_price = amount((text.match(/(?:price|unit|តម្លៃ)[^\d]{0,15}(\d+(?:[.,]\d+)?)/i) || [])[1]?.replace(',', '.') || '');
    } else f.description = lines.slice(1, 4).join(' / ').slice(0, 200);
  } else {
    f.title = lines[0] || ''; f.date = dates[0] || '';
  }
  return f;
}

/** Combine the passes: whole-page text, the Khmer-only pass (name, address) and the MRZ (number, dates, Latin name). */
export function extract(result, type) {
  if (CARD_TYPES.includes(type)) {
    return mergeCard(type, [{ text: result.text, lines: result.lines || [] }, { text: result.khText || '' }, null, { text: result.mrzText || '' }]).fields;
  }
  const f = parseText(result.text, type);
  if (type === 'NATIONAL_ID') {
    if (result.khText) {
      const k = parseText(result.khText, type);
      for (const key of ['name_km', 'address']) if (k[key]) f[key] = k[key];
      if (!f.gender && k.gender) f.gender = k.gender;
    }
    for (const [key, v] of Object.entries(result.mrz?.fields || {})) if (v) f[key] = v;
  }
  return f;
}

/** Confidence for one value: the OCR confidence of the line it was read from. */
function fieldConfidence(value, lines) {
  if (!value) return 0;
  const v = normalize(String(value)).replace(/\s/g, '').slice(0, 8);
  const hit = lines.find((l) => normalize(l.text).replace(/\s/g, '').includes(v));
  return hit ? Math.round(hit.confidence) : 55;
}

export default function Scanner() {
  const { can, lookups } = useAuth();
  const { t, lang } = useI18n();
  const km = lang === 'km';
  const label = useEnum();
  const toast = useToast();
  const navigate = useNavigate();
  const [tab, setTab] = useState('scan');
  const providers = useAsync(() => api.get('/ocr/providers'), []);
  const [docType, setDocType] = useState('FUEL_RECEIPT');
  const [employeeId, setEmployeeId] = useState('');
  const [src, setSrc] = useState(null);
  const [file, setFile] = useState(null);
  const [edit, setEdit] = useState({ rotate: 0, crop: FULL, enhance: true });
  const [showCrop, setShowCrop] = useState(false);
  const [draftCrop, setDraftCrop] = useState(FULL);
  const [preview, setPreview] = useState(null);
  const [rotSrc, setRotSrc] = useState(null);  // rotated, uncropped photo shown while cropping
  const [img, setImg] = useState(null);
  const [provider, setProvider] = useState('tesseract-browser');
  const [ocr, setOcr] = useState(null);        // { text, confidence, lines, mrz }
  const [progress, setProgress] = useState(null);
  const [fields, setFields] = useState({});
  const [saved, setSaved] = useState(null);    // { documentId, resultId, verified }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [empUpdate, setEmpUpdate] = useState(null);
  const imgRef = useRef(null);
  const camRef = useRef(null);
  const fileRef = useRef(null);
  const [camOpen, setCamOpen] = useState(false);
  const [dragging, setDragging] = useState(false);

  // Load the photo once per file.
  useEffect(() => {
    if (!src) { setImg(null); return; }
    const i = new Image();
    i.onload = () => { imgRef.current = i; setImg(i); };
    i.src = src;
  }, [src]);
  // Re-render the edited preview whenever edits change.
  useEffect(() => { if (img) setPreview(renderEdited(img, edit, { maxSide: 1600 }).toDataURL('image/jpeg', 0.9)); }, [img, edit]);
  useEffect(() => { if (img) setRotSrc(rotated(img, edit.rotate, 1600).toDataURL('image/jpeg', 0.88)); }, [img, edit.rotate]);

  const pick = (f) => {
    if (!f) return;
    if (!/^image\/(jpeg|png|webp)$/.test(f.type)) { toast.error(km ? 'សូមជ្រើសរូបភាព JPG/PNG/WEBP' : 'Please choose a JPG, PNG or WEBP image'); return; }
    if (f.size > 8 * 1024 * 1024) { toast.error(km ? 'ទំហំអតិបរមា 8 MB' : 'Max 8 MB'); return; }
    setFile(f); setSrc(URL.createObjectURL(f)); setOcr(null); setFields({}); setSaved(null); setError(null);
    setEdit({ rotate: 0, crop: FULL, enhance: true }); setShowCrop(false);
  };
  // Photo from the guided camera: start with the guide area as the crop.
  const captured = (f, crop) => { setCamOpen(false); pick(f); if (crop) setEdit({ rotate: 0, crop, enhance: true }); };
  const rotate = () => { setEdit((s) => ({ ...s, rotate: s.rotate + 90, crop: FULL })); setDraftCrop(FULL); };
  const openCrop = () => { setDraftCrop(edit.crop); setShowCrop(true); };
  const applyCrop = () => { setEdit((s) => ({ ...s, crop: draftCrop })); setShowCrop(false); };
  // Centred box with the shape of an ID card (85.6 × 54 mm) on the rotated photo.
  const idShape = () => {
    if (!img) return;
    const r = edit.rotate % 180 ? img.naturalHeight / img.naturalWidth : img.naturalWidth / img.naturalHeight; // width / height
    let w = 0.9, h = (w * r) / 1.585;
    if (h > 0.9) { h = 0.9; w = (h * 1.585) / r; }
    setDraftCrop({ x: (1 - w) / 2, y: (1 - h) / 2, w, h });
  };

  const STATUS_KM = { 'loading tesseract core': 'កំពុងផ្ទុកម៉ាស៊ីន OCR', 'initializing tesseract': 'កំពុងរៀបចំ', 'loading language traineddata': 'កំពុងផ្ទុកទិន្នន័យភាសា', 'initializing api': 'កំពុងរៀបចំ', 'recognizing text': 'កំពុងអានអត្ថបទ', starting: 'កំពុងចាប់ផ្តើម', 'sending to server': 'កំពុងផ្ញើទៅម៉ាស៊ីនមេ' };
  const runOcr = async () => {
    if (!imgRef.current) return;
    setError(null); setProgress({ status: 'starting', p: 0, step: '' });
    const isId = docType === 'NATIONAL_ID';
    const canvas = renderEdited(imgRef.current, edit, { minWidth: isId ? 2000 : 1600 });
    try {
      let result;
      if (provider === 'tesseract-browser' && CARD_TYPES.includes(docType)) {
        const r = await scanCard(imgRef.current, docType, edit, (p) => setProgress({ status: p.status, p: p.p, step: `${p.step}/${p.steps}` }));
        setOcr({ text: r.passes.A, khText: `${r.passes.B}\n----- B/W -----\n${r.passes.C}`, mrzText: r.passes.D, confidence: r.confidence, lines: [], cardConf: r.conf,
          mrz: docType === 'NATIONAL_ID' ? parseMRZ(`${r.passes.D}\n${r.passes.A}`) : null });
        setFields(r.fields);
        feedback('ok');
        return;
      } else if (provider === 'tesseract-browser') {
        const { createWorker } = await import('tesseract.js');
        const steps = isId ? 3 : 1;
        const log = (n) => (m) => setProgress({ status: m.status, p: m.progress || 0, step: steps > 1 ? `${n}/${steps}` : '' });
        const worker = await createWorker(['khm', 'eng'], 1, { logger: log(1) });
        const { data } = await worker.recognize(canvas, {}, { text: true, blocks: true });
        await worker.terminate();
        const lines = (data.blocks || []).flatMap((b) => b.paragraphs || []).flatMap((p) => p.lines || []).map((l) => ({ text: l.text, confidence: l.confidence }));
        result = { text: data.text, confidence: Math.round(data.confidence), lines };
        if (isId) {
          // 2) Khmer only, on the text area right of the photo: cleaner Khmer name and address.
          const kw = await createWorker('khm', 1, { logger: log(2) });
          await kw.setParameters({ tessedit_pageseg_mode: '6' });
          const k = await kw.recognize(region(canvas, 0.2, 0, 0.8, 0.62));
          await kw.terminate();
          result.khText = k.data.text;
          // 3) The machine-readable zone: Latin capitals, digits and '<' only.
          const mw = await createWorker('eng', 1, { logger: log(3) });
          await mw.setParameters({ tessedit_pageseg_mode: '6' });
          const m = await mw.recognize(region(canvas, 0, 0.55, 1, 0.45));
          await mw.terminate();
          result.mrzText = m.data.text;
        }
      } else {
        setProgress({ status: 'sending to server', p: 0.5 });
        const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.92));
        const fd = new FormData(); fd.append('file', blob, 'scan.jpg'); fd.append('provider', provider);
        const r = await api.post('/ocr/extract', fd);
        result = { text: r.text, confidence: r.confidence, lines: r.text.split('\n').map((l) => ({ text: l, confidence: r.confidence ?? 70 })) };
      }
      result.mrz = isId ? parseMRZ(`${result.mrzText || ''}\n${result.text}`) : null;
      setOcr(result);
      setFields(extract(result, docType));
      feedback('ok');
    } catch (e) { setError(e); feedback('error'); } finally { setProgress(null); }
  };

  const conf = useMemo(() => (ocr?.cardConf ? ocr.cardConf : Object.fromEntries((FIELDS[docType] || []).map(([k]) => {
    if (ocr?.mrz?.fields[k] && ocr.mrz.fields[k] === fields[k]) return [k, ocr.mrz.checks[k] ? 99 : 60];
    return [k, fieldConfidence(fields[k], ocr?.lines || [])];
  }))), [fields, ocr, docType]);

  const save = async () => {
    setBusy(true); setError(null);
    try {
      const canvas = renderEdited(imgRef.current, edit);
      const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.9));
      const fd = new FormData();
      fd.append('file', blob, `${docType.toLowerCase()}_${todayKH()}.jpg`);
      fd.append('doc_type', docType);
      if (employeeId) fd.append('employee_id', employeeId);
      const number = fields.id_number || fields.license_number || fields.receipt_no;
      if (number) fd.append('doc_number', number);
      if (fields.issue_date) fd.append('issue_date', fields.issue_date);
      if (fields.expiry_date) fd.append('expiry_date', fields.expiry_date);
      fd.append('title', `${label(docType)}${fields.vendor ? ' – ' + fields.vendor : fields.name_en ? ' – ' + fields.name_en : ''}`.slice(0, 200));
      const doc = await api.post('/documents', fd);
      const res = await api.post('/ocr/results', { document_id: doc.id, doc_type: docType, provider, raw_text: ocr?.text || '', fields, confidence: ocr?.confidence ?? null });
      setSaved({ documentId: doc.id, resultId: res.id, verified: false });
      toast.success(km ? 'បានរក្សាទុក — រង់ចាំការផ្ទៀងផ្ទាត់' : 'Saved as PENDING — awaiting human verification');
    } catch (e) { setError(e); } finally { setBusy(false); }
  };

  const verify = async (decision) => {
    try {
      await api.post(`/ocr/results/${saved.resultId}/verify`, { fields, decision });
      setSaved((s) => ({ ...s, verified: decision === 'VERIFIED', rejected: decision === 'REJECTED' }));
      toast.success(decision === 'VERIFIED' ? (km ? 'បានផ្ទៀងផ្ទាត់' : 'Verified') : (km ? 'បានបដិសេធ' : 'Rejected'));
    } catch (e) { toast.error(e); }
  };

  const prefillExpense = () => navigate('/expenses?new=1', { state: { prefill: { txn_date: fields.date || todayKH(), amount: fields.total || '', currency: fields.currency || 'USD', vendor: fields.vendor || '', description: fields.description || `${label(docType)} ${fields.receipt_no || ''}`.trim() } } });
  const prefillFuel = () => navigate('/fuel?new=1', { state: { prefill: { fuel_date: fields.date || todayKH(), liters: fields.liters || '', unit_price: fields.unit_price || '', currency: fields.currency || 'USD', supplier: fields.vendor || '', fuel_type: 'DIESEL' } } });

  const openEmpUpdate = async () => {
    try {
      const e = await api.get(`/employees/${employeeId}`);
      const map = docType === 'NATIONAL_ID' ? { national_id: fields.id_number, dob: fields.dob, gender: fields.gender, name_km: fields.name_km } : {};
      const changes = Object.entries(map).filter(([k, v]) => v && String(e[k] ?? '') !== String(v)).map(([k, v]) => ({ key: k, from: e[k], to: v, apply: true }));
      setEmpUpdate({ employee: e, changes });
    } catch (err) { toast.error(err); }
  };

  const available = providers.data?.server || [];
  const fieldList = FIELDS[docType] || FIELDS.OTHER;
  const lowConf = Object.entries(conf).filter(([k, c]) => fields[k] && c < 70).length;

  return (
    <>
      <PageHeader icon={ScanText} title={t('scanner')} subtitle={km ? 'ស្កេនអត្តសញ្ញាណប័ណ្ណ ប័ណ្ណបើកបរ និងវិក្កយបត្រ (ខ្មែរ + អង់គ្លេស)' : 'Scan ID cards, licenses and receipts (Khmer + English). Every result is checked by a person.'} />
      {tab === 'scan' && <ScanSteps km={km} step={saved ? 4 : ocr ? 3 : progress ? 2 : src ? 2 : 1} />}
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'scan', label: km ? 'ស្កេនថ្មី' : 'New scan', icon: Camera }, { value: 'history', label: km ? 'លទ្ធផលកន្លងមក' : 'Recent results', icon: FileText }]} />
      {tab === 'history' ? <History /> : (
        <div className="grid gap-5 xl:grid-cols-2">
          {/* -------- Left: image -------- */}
          <Card title={km ? '១. រូបភាពឯកសារ' : '1. Document image'} icon={Camera}>
            <div className="mb-1 text-xs font-semibold text-slate-600">{km ? 'ប្រភេទឯកសារ' : 'Document type'}</div>
            <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {DOC_TYPES.map((d) => {
                const { icon: I, tone } = TYPE_UI[d];
                const on = docType === d;
                return (
                  <motion.button key={d} type="button" whileTap={{ scale: 0.96 }} onClick={() => { setDocType(d); if (ocr) setFields(extract(ocr, d)); }}
                    className={cx('relative flex items-center gap-2 rounded-xl border p-2 text-left text-xs font-semibold transition', on ? 'border-transparent bg-navy-800 text-white shadow-lg ring-2 ring-brand' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300')}>
                    <span className={`grid size-8 shrink-0 place-items-center rounded-lg bg-gradient-to-br text-white ${tone}`}><I className="size-4" /></span>
                    <span className="line-clamp-2 leading-snug">{label(d)}</span>
                    {on && <Check className="absolute right-1.5 top-1.5 size-3.5 text-brand" />}
                  </motion.button>
                );
              })}
            </div>
            <Field label={`${t('employee')} (${km ? 'ស្រេចចិត្ត' : 'optional'})`} className="mb-4"><Select value={employeeId} placeholder="—" onChange={(e) => setEmployeeId(e.target.value)} options={empOpts(lookups || {})} /></Field>
            {!src ? (
              <div onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={(e) => { e.preventDefault(); setDragging(false); pick(e.dataTransfer.files[0]); }}
                className={cx('drop-zone relative flex flex-col items-center justify-center gap-4 overflow-hidden rounded-[22px] px-6 py-12 text-center transition', dragging ? 'scale-[1.01] bg-amber-50' : 'bg-gradient-to-b from-amber-50/60 to-white')}>
                <div className="relative">
                  <motion.div animate={{ y: [0, -6, 0] }} transition={{ repeat: Infinity, duration: 2.4 }} className="relative grid size-20 place-items-center rounded-3xl bg-navy-800 text-brand shadow-xl">
                    {(() => { const I = TYPE_UI[docType].icon; return <I className="size-9" />; })()}
                    <span className="absolute inset-x-3 top-1/2 h-0.5 rounded bg-brand shadow-[0_0_12px_#ffc400] [animation:cam-sweep_2.4s_ease-in-out_infinite]" style={{ position: 'absolute' }} />
                  </motion.div>
                </div>
                <div>
                  <p className="font-display text-base font-bold text-navy-800">{dragging ? (km ? 'ដាក់រូបនៅទីនេះ' : 'Drop it here') : (km ? `ថតរូប${label(docType)}` : `Photograph the ${label(docType).toLowerCase()}`)}</p>
                  <p className="text-xs text-slate-500">{km ? 'ឬអូសរូបភាពមកដាក់ទីនេះ' : 'or drag an image here'}</p>
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  <Button size="lg" icon={ScanLine} onClick={() => setCamOpen(true)}>{km ? 'ថតជាមួយស៊ុមណែនាំ' : 'Camera with guide'}</Button>
                  <Button size="lg" variant="outline" icon={ImagePlus} onClick={() => fileRef.current.click()}>{km ? 'ជ្រើសរូប' : 'Choose image'}</Button>
                </div>
                <button type="button" onClick={() => camRef.current.click()} className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 underline-offset-2 hover:underline"><Camera className="size-3.5" />{km ? 'ប្រើកម្មវិធីកាមេរ៉ាទូរស័ព្ទ' : 'Use the phone camera app'}</button>
                <p className="text-[11px] text-slate-400">JPG · PNG · WEBP · max 8 MB</p>
              </div>
            ) : (
              <>
                <div className={cx('relative overflow-hidden rounded-2xl bg-slate-900 bg-[radial-gradient(circle_at_30%_20%,#203b64,transparent_60%)]', showCrop && 'p-5')}>
                  {showCrop ? (rotSrc && <CropBox src={rotSrc} value={draftCrop} onChange={setDraftCrop} />)
                    : preview && <img src={preview} alt="" className="mx-auto max-h-[460px] object-contain" />}
                  {progress && <div className="scanline pointer-events-none absolute inset-x-0 h-1 bg-brand shadow-[0_0_20px_#f59e0b]" />}
                  {!showCrop && <button onClick={() => { setSrc(null); setFile(null); setOcr(null); setSaved(null); }} className="absolute right-2 top-2 rounded-full bg-white/90 p-1.5 shadow" aria-label="Remove"><X className="size-4" /></button>}
                </div>
                {showCrop ? (
                  <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} className="mt-3 rounded-2xl bg-amber-50 p-3 ring-1 ring-amber-200">
                    <p className="mb-2 flex items-center gap-2 text-xs text-amber-900"><Move className="size-4 shrink-0" />{km ? 'អូសជ្រុង ឬគែមស ដើម្បីកាត់តាមចិត្ត · អូសកណ្តាលដើម្បីផ្លាស់ទី' : 'Drag the corners or edges to crop freely · drag inside to move'}</p>
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="outline" icon={IdCard} onClick={idShape}>{km ? 'រាងអត្តសញ្ញាណប័ណ្ណ' : 'ID card shape'}</Button>
                      <Button size="sm" variant="outline" icon={Maximize} onClick={() => setDraftCrop(FULL)}>{km ? 'រូបពេញ' : 'Whole photo'}</Button>
                      <div className="ml-auto flex gap-2">
                        <Button size="sm" variant="ghost" onClick={() => setShowCrop(false)}>{t('cancel')}</Button>
                        <Button size="sm" icon={Check} onClick={applyCrop}>{km ? 'កាត់' : 'Apply crop'}</Button>
                      </div>
                    </div>
                  </motion.div>
                ) : (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" icon={RotateCw} onClick={rotate}>{km ? 'បង្វិល' : 'Rotate'}</Button>
                    <Button size="sm" variant={edit.crop !== FULL ? 'soft' : 'outline'} icon={Crop} onClick={openCrop}>{km ? 'កាត់រូប' : 'Crop'}</Button>
                    <Button size="sm" variant={edit.enhance ? 'soft' : 'outline'} icon={Wand2} onClick={() => setEdit((s) => ({ ...s, enhance: !s.enhance }))}>{km ? 'ធ្វើឲ្យច្បាស់' : 'Enhance'}</Button>
                    <span className="ml-auto self-center truncate text-xs text-slate-400">{file?.name}</span>
                  </div>
                )}
                {docType === 'NATIONAL_ID' && !showCrop && (
                  <p className="mt-3 flex items-start gap-2 rounded-xl bg-blue-50 p-3 text-xs leading-relaxed text-blue-900">
                    <IdCard className="mt-0.5 size-4 shrink-0" />
                    {km ? 'គន្លឹះ៖ ថតត្រង់ៗ មានពន្លឺល្អ គ្មានចាំងពន្លឺ ហើយកាត់ឲ្យសល់តែកាត។ ជួរអក្សរ «IDKHM…» ខាងក្រោម (MRZ) ត្រូវបានអានដាច់ដោយឡែក ហើយផ្ទៀងផ្ទាត់ដោយលេខត្រួតពិនិត្យ។'
                      : 'Tip: shoot straight on, in good light, without glare, and crop to the card. The «IDKHM…» lines at the bottom (MRZ) are read separately and verified with their check digits.'}
                  </p>
                )}
                <div className="mt-4 flex flex-wrap items-end gap-2 border-t border-slate-100 pt-4">
                  <Field label={km ? 'ម៉ាស៊ីន OCR' : 'OCR engine'} className="flex-1">
                    <Select value={provider} onChange={(e) => setProvider(e.target.value)} options={[
                      { value: 'tesseract-browser', label: km ? 'ក្នុងកម្មវិធីរុករក (Tesseract ខ្មែរ+អង់គ្លេស)' : 'In browser – Tesseract (Khmer + English)' },
                      ...available.map((p) => ({ value: p, label: p === 'google-vision' ? 'Google Cloud Vision (server)' : p }))]} />
                  </Field>
                  <Button icon={Sparkles} loading={!!progress} onClick={runOcr}>{km ? 'អានអត្ថបទ' : 'Read text'}</Button>
                </div>
                {!available.includes('google-vision') && <p className="mt-2 text-[11px] text-slate-400">{km ? 'Google Vision មិនទាន់កំណត់ (GOOGLE_VISION_API_KEY)' : 'Google Cloud Vision is not configured (set GOOGLE_VISION_API_KEY on the server to enable it).'}</p>}
                {progress && <div className="mt-3"><div className="mb-1 flex justify-between text-xs text-slate-500"><span className="capitalize">{progress.step && <b className="mr-1 text-navy-800">{progress.step}</b>}{km ? (STATUS_KM[progress.status] || progress.status) : progress.status}</span><span>{Math.round(progress.p * 100)}%</span></div><Progress value={progress.p * 100} /></div>}
              </>
            )}
            <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { pick(e.target.files[0]); e.target.value = ''; }} />
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => { pick(e.target.files[0]); e.target.value = ''; }} />
          </Card>

          {/* -------- Right: fields -------- */}
          <Card title={km ? '២. ពិនិត្យ និងកែតម្រូវ' : '2. Review and correct'} icon={ShieldCheck}
            action={ocr && <Badge tone={ocr.confidence >= 80 ? 'green' : ocr.confidence >= 60 ? 'amber' : 'red'}>{km ? 'ទំនុកចិត្ត' : 'Confidence'} {ocr.confidence ?? '—'}%</Badge>}>
            {error && <div className="mb-3"><ErrorBox error={error} /></div>}
            {!ocr ? (
              <div className="py-4">
                <div className="space-y-3">
                  {[[Camera, km ? 'ថតរូប ឬជ្រើសរូប' : 'Take or choose a photo', km ? 'ស៊ុមណែនាំជួយឱ្យឯកសារពេញរូប' : 'The guide frame keeps the document filling the photo'],
                    [Crop, km ? 'កាត់ និងបង្វិល' : 'Crop and rotate', km ? 'ឱ្យសល់តែឯកសារ — អានបានត្រឹមត្រូវជាង' : 'Keep only the document — more accurate reading'],
                    [Sparkles, km ? 'ចុច «អានអត្ថបទ»' : 'Press “Read text”', km ? 'អានទាំងខ្មែរ និងអង់គ្លេស ក្នុងឧបករណ៍របស់អ្នក' : 'Khmer and English, read on your device'],
                    [ShieldCheck, km ? 'ពិនិត្យ ហើយរក្សាទុក' : 'Check, then save', km ? 'គ្មានអ្វីរក្សាទុកដោយស្វ័យប្រវត្តិទេ' : 'Nothing is saved automatically']].map(([I, t1, t2], i) => (
                    <motion.div key={t1} initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.07 * i }} className="flex items-center gap-3 rounded-2xl bg-slate-50 p-3">
                      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white font-display text-sm font-extrabold text-navy-800 shadow-sm ring-1 ring-slate-200">{i + 1}</span>
                      <I className="size-5 shrink-0 text-amber-500" />
                      <div className="min-w-0"><div className="text-sm font-semibold text-navy-800">{t1}</div><div className="text-xs text-slate-500">{t2}</div></div>
                    </motion.div>
                  ))}
                </div>
                <p className="mt-4 flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs leading-relaxed text-amber-900"><Lightbulb className="mt-0.5 size-4 shrink-0" />
                  {km ? 'គន្លឹះ៖ ដាក់ឯកសារលើផ្ទៃងងឹត ថតត្រង់ពីលើ ពន្លឺធម្មជាតិ គ្មានស្រមោល គ្មានចាំងពន្លឺ។' : 'Tip: lay the document on a dark surface, shoot straight from above in daylight, no shadow or glare.'}</p>
              </div>
            ) : (
              <div className="space-y-4">
                {lowConf > 0 && <div className="flex items-center gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-800"><AlertTriangle className="size-4 shrink-0" />{km ? `មាន ${lowConf} វាលដែលទំនុកចិត្តទាប — សូមពិនិត្យជាមួយរូបភាព` : `${lowConf} field(s) have low confidence — compare with the image before saving.`}</div>}
                <div className="grid gap-3 sm:grid-cols-2">
                  {fieldList.map(([k, en, kmLabel, type]) => {
                    const l = km ? kmLabel : en;
                    const mrzOk = ocr.mrz?.checks?.[k] && ocr.mrz.fields[k] === fields[k];
                    const c = conf[k];
                    const tone = !fields[k] ? 'ring-slate-200' : c >= 80 ? 'ring-green-300 bg-green-50/40' : c >= 60 ? 'ring-amber-300 bg-amber-50/40' : 'ring-red-300 bg-red-50/40';
                    return (
                      <Field key={k} label={<span className="flex justify-between">{l}{mrzOk ? <span className="inline-flex items-center gap-1 font-semibold text-green-600"><ShieldCheck className="size-3.5" />MRZ ✓</span> : fields[k] ? <span className="font-normal text-slate-400">{c}%</span> : null}</span>} className={k === 'address' || k === 'description' ? 'sm:col-span-2' : ''}>
                        {k === 'gender' ? <Select className={cx('ring-1', tone)} value={fields[k] || ''} placeholder="—" onChange={(e) => setFields((s) => ({ ...s, [k]: e.target.value }))} options={enumOpts(['MALE', 'FEMALE', 'OTHER'], label)} />
                          : k === 'currency' ? <Select className={cx('ring-1', tone)} value={fields[k] || 'USD'} onChange={(e) => setFields((s) => ({ ...s, [k]: e.target.value }))} options={[{ value: 'USD', label: 'USD' }, { value: 'KHR', label: 'KHR' }]} />
                            : <Input className={cx('ring-1', tone)} type={type === 'date' ? 'date' : type === 'number' ? 'number' : 'text'} step="any" disabled={!!saved?.verified}
                              value={fields[k] || ''} onChange={(e) => setFields((s) => ({ ...s, [k]: e.target.value }))} />}
                      </Field>
                    );
                  })}
                </div>
                <details className="rounded-xl bg-slate-50 p-3 text-xs">
                  <summary className="cursor-pointer font-semibold text-slate-600">{km ? 'អត្ថបទដើម' : 'Raw text'} ({ocr.text.length} {km ? 'តួអក្សរ' : 'chars'})</summary>
                  <Textarea className="mt-2 font-mono text-[11px]" rows={10} readOnly value={[ocr.text, ocr.khText && `--- ${km ? 'អត្ថបទខ្មែរ' : 'Khmer pass'} ---\n${ocr.khText}`, ocr.mrzText && `--- MRZ ---\n${ocr.mrzText}`].filter(Boolean).join('\n')} />
                  <Button size="sm" variant="ghost" icon={RefreshCw} className="mt-1" onClick={() => setFields(extract(ocr, docType))}>{km ? 'ញែកម្តងទៀត' : 'Re-parse'}</Button>
                </details>

                <div className="space-y-3 border-t border-slate-100 pt-4">
                  {!saved ? (
                    <Button className="w-full" size="lg" icon={Save} loading={busy} disabled={!can('documents', 'edit')} onClick={save}>{km ? 'រក្សាទុកឯកសារ + លទ្ធផល OCR' : 'Save document + OCR result'}</Button>
                  ) : (
                    <>
                      <div className={cx('flex items-center gap-2 rounded-xl p-3 text-sm', saved.verified ? 'bg-green-50 text-green-800' : saved.rejected ? 'bg-red-50 text-red-700' : 'bg-blue-50 text-blue-800')}>
                        <ShieldCheck className="size-4" />{saved.verified ? (km ? 'បានផ្ទៀងផ្ទាត់ដោយមនុស្ស' : 'Verified by a person') : saved.rejected ? (km ? 'បានបដិសេធ' : 'Rejected') : (km ? 'បានរក្សាទុក — ស្ថានភាព PENDING' : 'Saved — status PENDING until verified')}
                      </div>
                      {!saved.verified && !saved.rejected && can('documents', 'approve') && (
                        <div className="flex gap-2"><Button className="flex-1" variant="success" icon={ShieldCheck} onClick={() => verify('VERIFIED')}>{km ? 'ខ្ញុំបានពិនិត្យ — ត្រឹមត្រូវ' : 'I checked it — values are correct'}</Button>
                          <Button variant="outline" className="text-red-600" onClick={() => verify('REJECTED')}>{t('reject')}</Button></div>
                      )}
                      {saved.verified && (
                        <div className="grid gap-2 sm:grid-cols-2">
                          {['EXPENSE_RECEIPT', 'MAINTENANCE_INVOICE'].includes(docType) && can('expenses', 'edit') && <Button variant="outline" icon={Receipt} onClick={prefillExpense}>{km ? 'បង្កើតចំណាយ (ព្រាង)' : 'Start an expense from this'}</Button>}
                          {docType === 'FUEL_RECEIPT' && can('fuel', 'edit') && <Button variant="outline" icon={Fuel} onClick={prefillFuel}>{km ? 'បង្កើតកំណត់ត្រាប្រេង' : 'Start a fuel record from this'}</Button>}
                          {docType === 'NATIONAL_ID' && employeeId && can('employees', 'edit') && <Button variant="outline" icon={UserCog} onClick={openEmpUpdate}>{km ? 'ធ្វើបច្ចុប្បន្នភាពបុគ្គលិក' : 'Update employee record…'}</Button>}
                        </div>
                      )}
                      <p className="text-[11px] text-slate-400">{km ? 'OCR មិនដែលអនុម័តប្រតិបត្តិការហិរញ្ញវត្ថុដោយស្វ័យប្រវត្តិទេ។' : 'OCR never approves transactions or overwrites employee data on its own: you review each form before saving, and expenses still need approval.'}</p>
                    </>
                  )}
                </div>
              </div>
            )}
          </Card>
        </div>
      )}
      <EmployeeUpdate value={empUpdate} setValue={setEmpUpdate} />
      <CameraCapture open={camOpen} onClose={() => setCamOpen(false)} onCapture={captured} shape={TYPE_UI[docType].guide}
        title={km ? `ថត${label(docType)}` : label(docType)} />
    </>
  );
}

function EmployeeUpdate({ value, setValue }) {
  const toast = useToast();
  const { lang } = useI18n();
  const km = lang === 'km';
  const [confirm, setConfirm] = useState(false);
  if (!value) return null;
  const chosen = value.changes.filter((c) => c.apply);
  return (
    <>
      <Modal open onClose={() => setValue(null)} size="sm" title={km ? 'ប្រៀបធៀបព័ត៌មានបុគ្គលិក' : 'Compare with employee record'}
        footer={<><Button variant="outline" onClick={() => setValue(null)}>{km ? 'បោះបង់' : 'Cancel'}</Button><Button disabled={!chosen.length} onClick={() => setConfirm(true)}>{km ? 'អនុវត្តការផ្លាស់ប្តូរ' : `Apply ${chosen.length} change(s)`}</Button></>}>
        <p className="mb-3 text-sm text-slate-600">{value.employee.emp_code} · {value.employee.name_en}</p>
        {!value.changes.length ? <p className="text-sm text-green-700">{km ? 'ព័ត៌មានដូចគ្នា' : 'The record already matches the document.'}</p> : (
          <div className="space-y-2">{value.changes.map((c, i) => (
            <label key={c.key} className="flex items-start gap-3 rounded-xl border border-slate-200 p-3 text-sm">
              <input type="checkbox" checked={c.apply} className="mt-1 accent-amber-500" onChange={(e) => setValue((s) => ({ ...s, changes: s.changes.map((x, j) => (j === i ? { ...x, apply: e.target.checked } : x)) }))} />
              <div><div className="font-semibold">{c.key}</div><div className="text-xs"><span className="text-red-600 line-through">{c.from || '—'}</span> → <span className="font-semibold text-green-700">{c.to}</span></div></div>
            </label>
          ))}</div>
        )}
      </Modal>
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} title={km ? 'បញ្ជាក់' : 'Confirm update'}
        message={km ? 'ការផ្លាស់ប្តូរនឹងត្រូវកត់ក្នុងកំណត់ត្រាសវនកម្ម។' : 'The selected fields will be written to the employee record and logged in the audit trail.'}
        onConfirm={async () => {
          try { await api.put(`/employees/${value.employee.id}`, Object.fromEntries(chosen.map((c) => [c.key, c.to]))); toast.success(km ? 'បានធ្វើបច្ចុប្បន្នភាពបុគ្គលិក' : 'Employee updated'); setValue(null); }
          catch (e) { toast.error(e); throw e; }
        }} />
    </>
  );
}

function History() {
  const { lang } = useI18n();
  const km = lang === 'km';
  const label = useEnum();
  const { data, loading, error } = useAsync(() => api.get('/ocr/results'), []);
  if (error) return <ErrorBox error={error} />;
  return (
    <Card padded={false}>
      {loading ? <div className="p-5"><Progress value={30} /></div> : (
        <SimpleTable rows={data.rows} columns={[
          { key: 'created_at', label: km ? 'ពេលស្កេន' : 'Scanned', render: (r) => <span className="text-xs">{dateTime(r.created_at, lang)}</span> },
          { key: 'doc_type', label: km ? 'ប្រភេទ' : 'Type', render: (r) => label(r.doc_type) },
          { key: 'title', label: km ? 'ឯកសារ' : 'Document', render: (r) => <span className="line-clamp-1 max-w-xs text-xs">{r.title}</span> },
          { key: 'provider', label: km ? 'ម៉ាស៊ីន' : 'Engine', render: (r) => <span className="text-xs text-slate-500">{r.provider}</span> },
          { key: 'confidence', label: km ? 'ទំនុកចិត្ត' : 'Conf.', align: 'right', render: (r) => r.confidence != null ? `${Math.round(r.confidence)}%` : '—' },
          { key: 'fields', label: km ? 'តម្លៃសំខាន់' : 'Key values', render: (r) => <span className="text-xs text-slate-600">{Object.entries(r.fields).filter(([, v]) => v).slice(0, 3).map(([k, v]) => `${k}: ${v}`).join(' · ')}</span> },
          { key: 'status', label: km ? 'ស្ថានភាព' : 'Status', render: (r) => <Badge status={r.status} /> },
          { key: 'verified_by_name', label: km ? 'ពិនិត្យដោយ' : 'Checked by', render: (r) => <span className="text-xs">{r.verified_by_name || r.created_by_name}</span> },
        ]} />
      )}
    </Card>
  );
}

/** Where the person is in the scan: photo → read → check → saved. */
function ScanSteps({ km, step }) {
  const steps = km ? ['រូបភាព', 'អានអត្ថបទ', 'ពិនិត្យ', 'រក្សាទុក'] : ['Photo', 'Read', 'Check', 'Saved'];
  return (
    <div className="mb-4 flex items-center gap-1 overflow-x-auto rounded-2xl glass-card p-2 shadow-sm">
      {steps.map((s, i) => {
        const n = i + 1, done = n < step, on = n === step;
        return (
          <div key={s} className="flex min-w-0 flex-1 items-center gap-2">
            <span className={cx('grid size-8 shrink-0 place-items-center rounded-full text-sm font-extrabold transition',
              done ? 'bg-green-500 text-white' : on ? 'bg-brand text-navy-900 shadow-[0_0_0_4px_rgba(255,196,0,.25)]' : 'bg-slate-100 text-slate-400')}>{done ? <Check className="size-4" /> : n}</span>
            <span className={cx('truncate text-sm font-semibold', on ? 'text-navy-800' : done ? 'hidden text-green-700 sm:inline' : 'hidden text-slate-400 sm:inline')}>{s}</span>
            {n < steps.length && <span className={cx('mx-1 h-0.5 min-w-4 flex-1 rounded', done ? 'bg-green-400' : 'bg-slate-200')} />}
          </div>
        );
      })}
    </div>
  );
}
