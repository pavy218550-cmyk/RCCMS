import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Camera, ImagePlus, RotateCw, ScanLine, CheckCircle2, Circle, Loader2, ShieldCheck, ArrowLeft, Sparkles, Lightbulb, IdCard, Car } from 'lucide-react';
import { useI18n } from '../lib/i18n.jsx';
import { CARD_FIELDS, FULL, rotated, renderEdited, scanCard } from '../lib/cardscan.js';
import CropBox from './CropBox.jsx';
import CameraCapture from './CameraCapture.jsx';
import { feedback } from '../lib/feedback.js';
import { Button, Modal, cx, useToast } from './ui.jsx';

const CARD_RATIO = 1.585; // 85.6 × 54 mm
const titleCase = (s = '') => s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());

/** Which employee-form field each scanned value fills. Licence-only values are kept with the attached document. */
const TO_EMPLOYEE = { name_km: 'name_km', name_en: 'name_en', dob: 'dob', gender: 'gender', id_number: 'national_id', address: 'address' };

function MiniCard({ type }) {
  const id = type === 'NATIONAL_ID';
  return (
    <div className={cx('relative aspect-[1.585] w-full overflow-hidden rounded-xl p-2.5 shadow-lg ring-1 ring-black/10',
      id ? 'bg-gradient-to-br from-sky-100 via-white to-rose-100' : 'bg-gradient-to-br from-pink-100 via-white to-amber-100')}>
      <div className="flex h-full gap-2">
        <div className={cx('h-[70%] w-[30%] rounded-md', id ? 'bg-sky-300/70' : 'bg-pink-300/70')} />
        <div className="flex flex-1 flex-col gap-1 pt-1">
          {[90, 70, 80, 55, 65].map((w, i) => <span key={i} className="h-1.5 rounded-full bg-slate-400/60" style={{ width: `${w}%` }} />)}
        </div>
      </div>
      {id && <div className="absolute inset-x-2 bottom-1.5 space-y-0.5">{[0, 1, 2].map((i) => <span key={i} className="block h-1 rounded bg-slate-500/50" />)}</div>}
      <span className={cx('absolute right-2 top-2 rounded px-1 text-[8px] font-black', id ? 'bg-sky-600 text-white' : 'bg-pink-600 text-white')}>{id ? 'ID' : 'DL'}</span>
    </div>
  );
}

const confTone = (c) => (c >= 85 ? 'bg-green-100 text-green-800 ring-green-600/25' : c >= 60 ? 'bg-amber-100 text-amber-800 ring-amber-600/30' : 'bg-red-100 text-red-800 ring-red-600/25');

/**
 * Scan a Cambodian ID card or driving licence and hand the values back.
 * Nothing is saved here: the person ticks which values to use, and they still review the whole form before saving.
 * onApply({ values, document }) — `values` for the employee form, `document` = the cropped photo + all scanned fields.
 */
export default function CardScanDialog({ open, onClose, onApply }) {
  const { lang } = useI18n();
  const km = lang === 'km';
  const toast = useToast();
  const [step, setStep] = useState('type');
  const [type, setType] = useState('NATIONAL_ID');
  const [img, setImg] = useState(null);
  const [rotate, setRotate] = useState(0);
  const [rotSrc, setRotSrc] = useState(null);
  const [crop, setCrop] = useState(FULL);
  const [progress, setProgress] = useState(null);
  const [result, setResult] = useState(null);
  const [vals, setVals] = useState({});
  const [use, setUse] = useState({});
  const [thumb, setThumb] = useState(null);
  const fileRef = useRef(null);
  const camRef = useRef(null);
  const [camOpen, setCamOpen] = useState(false);

  useEffect(() => { if (open) { setStep('type'); setImg(null); setResult(null); setProgress(null); } }, [open]);
  useEffect(() => { if (img) setRotSrc(rotated(img, rotate, 1600).toDataURL('image/jpeg', 0.9)); }, [img, rotate]);

  const cardBox = (image, rot) => {
    const r = rot % 180 ? image.naturalHeight / image.naturalWidth : image.naturalWidth / image.naturalHeight;
    let w = 0.92, h = (w * r) / CARD_RATIO;
    if (h > 0.92) { h = 0.92; w = (h * CARD_RATIO) / r; }
    return { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
  };

  const load = (f, guideCrop) => {
    if (!/^image\/(jpeg|png|webp)$/.test(f.type)) { toast.error(km ? 'សូមជ្រើសរូប JPG / PNG / WEBP' : 'Please choose a JPG, PNG or WEBP photo'); return; }
    const i = new Image();
    i.onload = () => { setImg(i); setRotate(0); setCrop(guideCrop || cardBox(i, 0)); setStep('crop'); };
    i.src = URL.createObjectURL(f);
  };
  const pick = (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (f) load(f);
  };
  const turn = () => { const r = rotate + 90; setRotate(r); setCrop(cardBox(img, r)); };

  const scan = async () => {
    setStep('scan'); setProgress({ step: 1, steps: 4, p: 0 });
    setThumb(renderEdited(img, { rotate, crop }, { maxSide: 900 }).toDataURL('image/jpeg', 0.85));
    try {
      const r = await scanCard(img, type, { rotate, crop }, setProgress);
      const v = { ...r.fields };
      if (v.name_en) v.name_en = titleCase(v.name_en);
      setResult(r); setVals(v);
      setUse(Object.fromEntries(Object.keys(v).map((k) => [k, true])));
      setStep('review');
      feedback('ok');
    } catch (err) {
      feedback('error');
      toast.error((km ? 'ស្កេនមិនបាន៖ ' : 'Scan failed: ') + err.message);
      setStep('crop');
    }
  };

  const apply = async () => {
    const values = {};
    for (const [k, target] of Object.entries(TO_EMPLOYEE)) if (use[k] && vals[k]) values[target] = vals[k];
    const canvas = renderEdited(img, { rotate, crop }, { maxSide: 1800 });
    const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.9));
    onApply({
      values,
      document: { type, blob, thumb, fields: vals, passes: result.passes, confidence: result.confidence,
        number: vals.id_number || vals.license_number || '', issue_date: vals.issue_date || '', expiry_date: vals.expiry_date || '' },
    });
    onClose();
  };

  const STEPS_KM = ['អានកាតទាំងមូល', 'អានអក្សរខ្មែរ', 'អានម្តងទៀតជាសខ្មៅ', 'អានលេខ និងអក្សរឡាតាំង'];
  const STEPS_EN = ['Reading the whole card', 'Reading the Khmer text', 'Re-reading in black & white', 'Reading numbers & Latin letters'];
  const fieldsDef = CARD_FIELDS[type];
  const title = { type: km ? 'ស្កេនប័ណ្ណ' : 'Scan a card', crop: km ? 'កាត់ឲ្យសល់តែប័ណ្ណ' : 'Crop to the card', scan: km ? 'កំពុងស្កេន…' : 'Scanning…', review: km ? 'ពិនិត្យព័ត៌មានដែលអានបាន' : 'Check what was read' }[step];

  return (
    <Modal open={open} onClose={onClose} title={title} size="lg"
      footer={step === 'crop' ? (<>
        <Button variant="outline" icon={ArrowLeft} onClick={() => setStep('type')}>{km ? 'ថយក្រោយ' : 'Back'}</Button>
        <Button icon={ScanLine} onClick={scan}>{km ? 'ចាប់ផ្តើមស្កេន' : 'Start scan'}</Button>
      </>) : step === 'review' ? (<>
        <Button variant="outline" icon={RotateCw} onClick={() => setStep('crop')}>{km ? 'ស្កេនម្តងទៀត' : 'Scan again'}</Button>
        <Button icon={CheckCircle2} onClick={apply} disabled={!Object.values(use).some(Boolean)}>{km ? 'ប្រើព័ត៌មានដែលបានគ្រីស' : 'Use the ticked values'}</Button>
      </>) : null}>
      <AnimatePresence mode="wait">
        <motion.div key={step} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.22 }}>
          {step === 'type' && (
            <div className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                {[['NATIONAL_ID', IdCard, km ? 'អត្តសញ្ញាណប័ណ្ណខ្មែរ' : 'Khmer national ID card', km ? 'អានជួរ MRZ ខាងក្រោម ហើយផ្ទៀងផ្ទាត់លេខដោយស្វ័យប្រវត្តិ' : 'Reads the MRZ lines and verifies the number'],
                  ['DRIVING_LICENSE', Car, km ? 'ប័ណ្ណបើកបរ' : 'Driving licence', km ? 'លេខប័ណ្ណ ប្រភេទ ថ្ងៃចេញ និងថ្ងៃផុតកំណត់' : 'Number, category, issue and expiry dates']].map(([v, Icon, name, hint]) => (
                  <button key={v} type="button" onClick={() => setType(v)}
                    className={cx('group rounded-2xl border-2 p-4 text-left transition', type === v ? 'border-brand bg-brand-light shadow-lg shadow-amber-500/10' : 'border-slate-200 hover:border-slate-300')}>
                    <div className="mb-3 transition group-hover:-rotate-2 group-hover:scale-[1.02]"><MiniCard type={v} /></div>
                    <div className="flex items-center gap-2 font-bold text-navy-800"><Icon className="size-5 text-brand-dark" />{name}
                      {type === v && <CheckCircle2 className="ml-auto size-5 text-brand-dark" />}</div>
                    <p className="mt-1 text-xs text-slate-500">{hint}</p>
                  </button>
                ))}
              </div>
              <div className="flex items-start gap-3 rounded-2xl bg-blue-50 p-3 text-sm text-blue-800">
                <Lightbulb className="mt-0.5 size-5 shrink-0" />
                <span>{km ? 'ដាក់ប័ណ្ណលើតុពណ៌ងងឹត ថតត្រង់ៗពីលើ ពន្លឺគ្រប់គ្រាន់ គ្មានចាំងពន្លឺ ហើយឲ្យប័ណ្ណពេញរូប។ រូបច្បាស់ = អានអក្សរខ្មែរបានត្រឹមត្រូវជាង។'
                  : 'Lay the card on a dark table, shoot straight from above in good light without glare, and fill the frame. A sharp photo reads Khmer far better.'}</span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Button size="lg" icon={ScanLine} onClick={() => setCamOpen(true)}>{km ? 'ថតរូបប័ណ្ណ (មានស៊ុម)' : 'Camera with card frame'}</Button>
                <Button size="lg" variant="navy" icon={ImagePlus} onClick={() => fileRef.current?.click()}>{km ? 'ជ្រើសរូបដែលមានស្រាប់' : 'Choose a photo'}</Button>
              </div>
              <button type="button" onClick={() => camRef.current?.click()} className="mx-auto flex items-center gap-1 text-xs font-semibold text-slate-500 hover:underline"><Camera className="size-3.5" />{km ? 'ប្រើកម្មវិធីកាមេរ៉ាទូរស័ព្ទ' : 'Use the phone camera app'}</button>
              <CameraCapture open={camOpen} onClose={() => setCamOpen(false)} shape="card"
                title={type === 'NATIONAL_ID' ? (km ? 'ថតអត្តសញ្ញាណប័ណ្ណ' : 'National ID card') : (km ? 'ថតប័ណ្ណបើកបរ' : 'Driving licence')}
                hint={km ? 'ដាក់ប័ណ្ណឱ្យពេញស៊ុមលឿង · ពន្លឺល្អ · គ្មានចាំងពន្លឺ' : 'Fit the card inside the yellow frame · good light · no glare'}
                onCapture={(f, c) => { setCamOpen(false); load(f, c); }} />
              <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={pick} />
              <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={pick} />
            </div>
          )}

          {step === 'crop' && rotSrc && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-slate-500">{km ? 'អូសជ្រុងទាំង ៤ ឲ្យត្រូវគែមប័ណ្ណ ឬអូសកណ្តាលដើម្បីផ្លាស់ទី' : 'Drag the four corners onto the card edges, or drag the middle to move'}</p>
                <Button size="sm" variant="outline" icon={RotateCw} onClick={turn}>{km ? 'បង្វិល 90°' : 'Rotate 90°'}</Button>
              </div>
              <div className="rounded-2xl bg-slate-900 p-3"><CropBox src={rotSrc} value={crop} aspect={CARD_RATIO} onChange={setCrop} /></div>
            </div>
          )}

          {step === 'scan' && (
            <div className="grid items-center gap-6 sm:grid-cols-2">
              <div className="relative overflow-hidden rounded-2xl shadow-xl ring-1 ring-black/10">
                {thumb && <img src={thumb} alt="" className="block w-full" />}
                <div className="scanline absolute inset-x-0 h-1 bg-gradient-to-r from-transparent via-brand to-transparent shadow-[0_0_24px_6px_rgba(245,158,11,.55)]" />
                <div className="absolute inset-0 bg-gradient-to-b from-brand/5 via-transparent to-brand/10" />
              </div>
              <ol className="space-y-3">
                {(km ? STEPS_KM : STEPS_EN).map((s, i) => {
                  const n = i + 1; const done = (progress?.step || 1) > n; const now = (progress?.step || 1) === n;
                  return (
                    <li key={s} className={cx('flex items-center gap-3 rounded-xl px-3 py-2 transition', now && 'bg-brand-light')}>
                      {done ? <CheckCircle2 className="size-5 text-green-600" /> : now ? <Loader2 className="size-5 animate-spin text-brand-dark" /> : <Circle className="size-5 text-slate-300" />}
                      <span className={cx('text-sm', done ? 'text-slate-500' : now ? 'font-bold text-navy-800' : 'text-slate-400')}>{s}</span>
                      {now && <span className="ml-auto text-xs font-bold text-brand-dark">{Math.round((progress?.p || 0) * 100)}%</span>}
                    </li>
                  );
                })}
                <li className="px-3 text-xs text-slate-400">{km ? 'លើកដំបូងអាចយូរបន្តិច ព្រោះត្រូវទាញយកទិន្នន័យភាសាខ្មែរ (~១៥ MB)' : 'The first scan takes longer: the Khmer language data (~15 MB) downloads once'}</li>
              </ol>
            </div>
          )}

          {step === 'review' && result && (
            <div className="grid gap-5 md:grid-cols-[260px_1fr]">
              <div className="space-y-3">
                {thumb && <img src={thumb} alt="" className="w-full rounded-xl shadow-lg ring-1 ring-black/10" />}
                {result.mrzVerified && (
                  <div className="flex items-center gap-2 rounded-xl bg-green-50 p-3 text-sm font-semibold text-green-800"><ShieldCheck className="size-5" />{km ? 'លេខប័ណ្ណត្រូវនឹងលេខត្រួតពិនិត្យ MRZ' : 'Card number matches the MRZ check digit'}</div>
                )}
                <div className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-800"><Sparkles className="mt-0.5 size-4 shrink-0" />
                  {km ? 'សូមពិនិត្យរាល់ព័ត៌មាន។ ពណ៌បៃតង = ទំនុកចិត្តខ្ពស់ ពណ៌ក្រហម = គួរកែ។ គ្មានអ្វីត្រូវបានរក្សាទុកទេ រហូតដល់អ្នកចុច "រក្សាទុក" លើទម្រង់បុគ្គលិក។'
                    : 'Please check every value. Green = confident, red = likely wrong. Nothing is saved until you press Save on the employee form.'}
                </div>
              </div>
              <div className="space-y-2.5">
                {fieldsDef.map(([k, en, kmL, t]) => {
                  const c = result.conf[k] || 0;
                  const toForm = TO_EMPLOYEE[k];
                  return (
                    <div key={k} className={cx('rounded-xl border p-2.5 transition', use[k] ? 'border-brand/50 bg-brand-light/40' : 'border-slate-200')}>
                      <div className="mb-1.5 flex items-center gap-2">
                        <input type="checkbox" className="size-4 accent-amber-500" checked={!!use[k]} disabled={!vals[k]} onChange={(e) => setUse((u) => ({ ...u, [k]: e.target.checked }))} />
                        <span className="text-sm font-semibold text-slate-700">{km ? kmL : en}</span>
                        {!toForm && <span className="rounded-full bg-slate-100 px-2 text-[11px] text-slate-500">{km ? 'ទុកជាមួយឯកសារ' : 'kept with the document'}</span>}
                        {vals[k] && <span className={cx('ml-auto rounded-full px-2 py-0.5 text-[11px] font-bold ring-1 ring-inset', confTone(c))}>{c >= 99 ? 'MRZ ✓' : `${c}%`}</span>}
                      </div>
                      {k === 'gender' ? (
                        <select className={cx('input', !vals[k] && 'border-dashed')} value={vals[k] || ''} onChange={(e) => { setVals((v) => ({ ...v, [k]: e.target.value })); setUse((u) => ({ ...u, [k]: !!e.target.value })); }}>
                          <option value="">—</option><option value="MALE">{km ? 'ប្រុស' : 'Male'}</option><option value="FEMALE">{km ? 'ស្រី' : 'Female'}</option>
                        </select>
                      ) : (
                        <input className={cx('input', !vals[k] && 'border-dashed', k === 'name_km' || k === 'address' ? 'font-khmer' : '')} type={t === 'date' ? 'date' : 'text'}
                          value={vals[k] || ''} placeholder={km ? 'មិនអាចអានបាន — វាយបញ្ចូលដោយដៃ' : 'Not read — type it in'}
                          onChange={(e) => { setVals((v) => ({ ...v, [k]: e.target.value })); setUse((u) => ({ ...u, [k]: !!e.target.value })); }} />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </motion.div>
      </AnimatePresence>
    </Modal>
  );
}
