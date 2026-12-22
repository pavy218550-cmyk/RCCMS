// Public job application (no login): 1 what can you do → 2 scan ID card / licence → 3 your details → 4 selfie → 5 send.
// The application goes to HR in the app and, when the Telegram bot is set up, to the HR Telegram chat.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, ArrowRight, Camera, CheckCircle2, IdCard, Send, UserRound, Wrench, ScanLine, Car, ImagePlus, ShieldCheck, Clock3, KeyRound, Copy, Search, BellRing, FileText, Upload } from 'lucide-react';
import { api } from '../lib/api.js';
import { useI18n } from '../lib/i18n.jsx';
import { skillByCode } from '../../shared/skills.js';
import { BrandMark } from '../components/brand.jsx';
import LangSwitch from '../components/LangSwitch.jsx';
import InstallButton from '../components/InstallButton.jsx';
import TelegramQr from '../components/TelegramQr.jsx';
import CardScanDialog from '../components/CardScanDialog.jsx';
import CameraCapture from '../components/CameraCapture.jsx';
import { SkillPicker, SkillChips } from '../components/SkillPicker.jsx';
import { Button, Field, Input, Select, Textarea, cx, useToast } from '../components/ui.jsx';

/** Make a photo small enough to send quickly (longest side 1600 px, JPEG). */
async function shrink(blob, max = 1600) {
  const bmp = await createImageBitmap(blob);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.88));
}
const useObjectUrl = (blob) => {
  const [u, setU] = useState(null);
  useEffect(() => { if (!blob) { setU(null); return undefined; } const x = URL.createObjectURL(blob); setU(x); return () => URL.revokeObjectURL(x); }, [blob]);
  return u;
};

const EXP = [[0, 'មិនទាន់មាន', 'None yet'], [1, '១-៣ ឆ្នាំ', '1-3 years'], [3, '៣-៥ ឆ្នាំ', '3-5 years'], [5, 'លើស ៥ ឆ្នាំ', 'More than 5']];

// The form is saved as a draft on this device while it is filled in: if the page reloads (phone camera, weak
// connection, switching apps) the applicant continues where they were instead of starting again.
const DRAFT = 'rccms.applyDraft';
const toDataUrl = (b) => new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => ok(null); r.readAsDataURL(b); });
const saveDraft = (k, v) => { try { if (v == null) localStorage.removeItem(`${DRAFT}.${k}`); else localStorage.setItem(`${DRAFT}.${k}`, typeof v === 'string' ? v : JSON.stringify(v)); } catch { /* storage full: keep going */ } };
const readDraft = (k) => { try { return localStorage.getItem(`${DRAFT}.${k}`); } catch { return null; } };
const clearDraft = () => ['form', 'card', 'photo'].forEach((k) => saveDraft(k, null));

export default function Apply() {
  const { lang } = useI18n();
  const km = lang === 'km';
  const toast = useToast();
  const [info, setInfo] = useState(null);
  const [step, setStep] = useState(0);
  const [f, setF] = useState({ skills: [], gender: 'MALE', id_doc_type: 'NATIONAL_ID', experience_years: 0 });
  const [card, setCard] = useState(null);   // Blob
  const [photo, setPhoto] = useState(null); // Blob
  const [cv, setCv] = useState(null);       // { blob, name } — optional CV (PDF or image)
  const [scanOpen, setScanOpen] = useState(false);
  const [camOpen, setCamOpen] = useState(null); // 'photo' | 'card'
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const cardUrl = useObjectUrl(card);
  const photoUrl = useObjectUrl(photo);
  useEffect(() => { api.get('/apply/info').then(setInfo).catch(() => setInfo({})); }, []);
  // Restore a draft (kept 3 days), then keep saving it.
  const [restored, setRestored] = useState(false);
  const [resumed, setResumed] = useState(false);
  useEffect(() => {
    (async () => {
      try {
        const d = JSON.parse(readDraft('form') || 'null');
        if (d && Date.now() - d.at < 3 * 864e5) {
          setF((x) => ({ ...x, ...d.f })); setStep(d.step || 0); setResumed(d.step > 0 || (d.f?.skills || []).length > 0);
          const c = readDraft('card'); if (c) setCard(await (await fetch(c)).blob());
          const p = readDraft('photo'); if (p) setPhoto(await (await fetch(p)).blob());
        } else clearDraft();
      } catch { clearDraft(); }
      setRestored(true);
    })();
  }, []);
  useEffect(() => { if (restored && !done) saveDraft('form', { f, step, at: Date.now() }); }, [f, step, restored, done]);
  useEffect(() => { if (restored) (card ? shrink(card, 1800).then(toDataUrl) : Promise.resolve(null)).then((u) => saveDraft('card', u)); }, [card, restored]);
  useEffect(() => { if (restored) (photo ? shrink(photo).then(toDataUrl) : Promise.resolve(null)).then((u) => saveDraft('photo', u)); }, [photo, restored]);
  const startOver = () => { clearDraft(); setF({ skills: [], gender: 'MALE', id_doc_type: 'NATIONAL_ID', experience_years: 0 }); setCard(null); setPhoto(null); setCv(null); setStep(0); setResumed(false); };
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e?.target ? e.target.value : e }));
  const pickCv = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.type !== 'application/pdf' && !file.type.startsWith('image/')) { toast.error(km ? 'CV ត្រូវជា PDF ឬរូបភាព' : 'The CV must be a PDF or an image'); return; }
    if (file.size > 6 * 1024 * 1024) { toast.error(km ? 'ឯកសារធំពេក (អតិបរមា ៦MB)' : 'File too large (max 6MB)'); return; }
    setCv({ blob: file, name: file.name });
  };

  const steps = useMemo(() => [
    { icon: Wrench, km: 'ជំនាញ', en: 'Skills', ok: f.skills.length > 0 },
    { icon: IdCard, km: 'ប័ណ្ណ', en: 'Card', ok: !!card },
    { icon: UserRound, km: 'ព័ត៌មាន', en: 'Details', ok: (f.full_name || '').trim().length >= 2 && /^\+?[0-9 ()-]{8,20}$/.test(f.phone || '') },
    { icon: Camera, km: 'រូបថត', en: 'Photo', ok: !!photo },
    { icon: Send, km: 'ផ្ញើ', en: 'Send', ok: true },
  ], [f, card, photo]);

  const submit = async () => {
    setBusy(true);
    try {
      const form = new FormData();
      form.append('data', JSON.stringify({ ...f, experience_years: Number(f.experience_years) }));
      form.append('photo', await shrink(photo), 'photo.jpg');
      form.append('card', await shrink(card, 1800), 'card.jpg');
      if (cv?.blob) form.append('cv', cv.blob, cv.name || 'cv');
      setDone(await api.post('/apply', form));
      clearDraft();
    } catch (e) {
      toast.error(e.details?.map?.((x) => x.message).join(', ') || e.message);
    } finally { setBusy(false); }
  };

  const company = km ? info?.company_km : info?.company_en;
  const hiring = info?.hiring || []; // [{ code, count }] positions HR is recruiting for (empty = general hiring)
  const hiringCodes = hiring.map((h) => h.code);
  const trackUrl = done ? `${window.location.origin}/apply/track/${done.track}` : '';
  return (
    <div className="app-bg min-h-screen pb-10">
      <header className="flex items-center gap-3 px-4 py-4 sm:px-8">
        <Link to="/" className="contents">
        <BrandMark className="h-10 w-auto" />
        </Link>
        <div className="min-w-0 flex-1">
          <div className="truncate font-extrabold text-navy-800">{km ? 'ដាក់ពាក្យធ្វើការ' : 'Apply for a job'}</div>
          <div className="truncate text-xs text-slate-500">{company || 'RCCMS'}</div>
        </div>
        <InstallButton />
        <LangSwitch />
      </header>

      <main className="mx-auto max-w-2xl px-4">
        {done ? (
          <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="glass-card mt-6 overflow-hidden rounded-3xl">
            <div className="bg-gradient-to-br from-green-500 to-emerald-600 px-6 py-8 text-center text-white">
              <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', delay: 0.15 }}><CheckCircle2 className="mx-auto size-16" /></motion.div>
              <h1 className="mt-3 text-2xl font-extrabold">{km ? 'បានផ្ញើពាក្យរបស់អ្នក!' : 'Application sent!'}</h1>
              <p className="mt-1 text-white/85">{km ? 'លេខពាក្យ' : 'Application no.'} <b className="rounded-lg bg-white/20 px-2 py-0.5 font-mono">{done.app_no}</b></p>
            </div>
            <div className="space-y-4 p-6">
              <ol className="grid grid-cols-4 gap-1 text-center text-[11px] font-semibold text-slate-500">
                {[['✅', 'ដាក់ពាក្យ', 'Applied'], ['👀', 'HR ពិនិត្យ', 'HR review'], ['🤝', 'ទទួលយក', 'Accepted'], ['🎉', 'ចូលធ្វើការ', 'Hired']].map(([e, k, en], i) => (
                  <li key={i} className={cx('rounded-xl px-1 py-2', i === 0 ? 'bg-green-50 text-green-700 ring-1 ring-green-200' : 'bg-slate-50')}><div className="text-lg">{e}</div>{km ? k : en}</li>
                ))}
              </ol>
              <div>
                <div className="mb-1 text-sm font-bold text-navy-800">{km ? 'តំណតាមដានពាក្យរបស់អ្នក' : 'Your tracking link'}</div>
                <div className="flex gap-2">
                  <input readOnly value={trackUrl} className="h-10 min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-xs text-slate-600" onFocus={(e) => e.target.select()} />
                  <Button variant="outline" icon={Copy} onClick={() => { navigator.clipboard?.writeText(trackUrl); toast.success(km ? 'បានចម្លង' : 'Copied'); }}>{km ? 'ចម្លង' : 'Copy'}</Button>
                </div>
                <p className="mt-1 text-xs text-slate-500">{km ? 'រក្សាតំណនេះទុក (ឬថតអេក្រង់) — វាជាសោតែមួយសម្រាប់មើលស្ថានភាពពាក្យ។' : 'Keep this link (or take a screenshot) — it is the only key to your application status.'}</p>
              </div>
              <Link to={`/apply/track/${done.track}`} className="flex items-center justify-center gap-2 rounded-xl bg-navy-800 px-4 py-3 font-bold text-white shadow"><Search className="size-4" />{km ? 'មើលស្ថានភាព' : 'View status'}</Link>
              <TelegramQr bot={info?.bot} start={`t_${done.track}`} km={km} />
              <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800 ring-1 ring-amber-200"><KeyRound className="mr-1 inline size-4" />{km ? 'ពេលអ្នកត្រូវបានទទួលចូលធ្វើការ អ្នកនឹងទទួលបានអ៊ីមែល និងពាក្យសម្ងាត់សម្រាប់ចូលប្រព័ន្ធ តាម Telegram ឬពី HR ផ្ទាល់។' : 'When you are hired you will get an e-mail and password to sign in — by Telegram, or from HR in person.'}</p>
            </div>
          </motion.div>
        ) : info?.open === false ? (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="glass-card rounded-3xl p-8 text-center">
            <div className="text-5xl">🚧</div>
            <h1 className="mt-3 text-xl font-extrabold text-navy-800">{km ? 'បច្ចុប្បន្នមិនទាន់ទទួលពាក្យស្នើសុំការងារទេ' : 'We are not accepting applications right now'}</h1>
            <p className="mt-2 text-sm text-slate-500">{km ? 'សូមត្រឡប់មកពិនិត្យម្តងទៀតពេលក្រោយ។ អ្នកដែលបានដាក់ពាក្យរួច នៅតែអាចតាមដានពាក្យរបស់ខ្លួនបាន។' : 'Please check back later. If you already applied, you can still track your application.'}</p>
          </motion.div>
        ) : (
          <>
            {step === 0 && (
              <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="relative mb-5 overflow-hidden rounded-3xl shadow-xl">
                <img src="/equipment/roadwork.jpg" alt="" className="absolute inset-0 size-full object-cover" />
                <div className="absolute inset-0 bg-gradient-to-r from-navy-900/90 via-navy-900/70 to-navy-900/30" />
                <div className="relative p-6 text-white">
                  <div className="text-xs font-bold uppercase tracking-widest text-amber-300">{km ? 'យើងកំពុងជ្រើសរើស' : 'We are hiring'}</div>
                  <h1 className="mt-1 text-2xl font-extrabold leading-tight">{km ? 'ចូលរួមសាងសង់ផ្លូវជាមួយយើង' : 'Build roads with us'}</h1>
                  {hiring.length > 0 ? (
                    <>
                      <p className="mt-1 text-sm text-white/80">{km ? 'បច្ចុប្បន្នយើងកំពុងត្រូវការផ្នែក៖' : 'Positions open right now:'}</p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {hiring.map(({ code, count }) => (
                          <span key={code} className="inline-flex items-center gap-1 rounded-full bg-amber-400/90 px-2.5 py-1 text-xs font-bold text-navy-900">
                            <span>{skillByCode[code]?.emoji}</span>{km ? skillByCode[code]?.km : skillByCode[code]?.en}
                            <span className="rounded-full bg-navy-900/15 px-1.5">{count} {km ? 'នាក់' : 'needed'}</span>
                          </span>
                        ))}
                      </div>
                    </>
                  ) : (
                    <p className="mt-1 max-w-md text-sm text-white/80">{km ? 'អ្នកបើកបរ ប្រតិបត្តិករគ្រឿងចក្រ ជាងជួសជុល និងកម្មករ — ដាក់ពាក្យក្នុង ៣ នាទី។' : 'Drivers, machine operators, mechanics and labourers — apply in 3 minutes.'}</p>
                  )}
                  <div className="mt-4 flex flex-wrap gap-2 text-xs font-semibold">
                    {[[Clock3, 'ប្រហែល ៣ នាទី', 'About 3 minutes'], [ShieldCheck, 'ទិន្នន័យអ៊ិនគ្រីប', 'Encrypted data'], [BellRing, 'តាមដានតាម Telegram', 'Track on Telegram']].map(([I, k, e]) => (
                      <span key={e} className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 backdrop-blur"><I className="size-3.5" />{km ? k : e}</span>
                    ))}
                  </div>
                </div>
              </motion.div>
            )}
            {resumed && (
              <div className="mb-4 flex items-center gap-2 rounded-2xl bg-green-50 px-4 py-2.5 text-sm text-green-800 ring-1 ring-green-200">
                <span className="flex-1">💾 {km ? 'បានបន្តពីកន្លែងដែលអ្នកឈប់ — ព័ត៌មានរបស់អ្នកត្រូវបានរក្សាទុកនៅលើឧបករណ៍នេះ។' : 'Continued where you left off — your answers are kept on this device.'}</span>
                <button type="button" onClick={startOver} className="shrink-0 text-xs font-bold text-green-900 underline">{km ? 'ចាប់ផ្ដើមថ្មី' : 'Start over'}</button>
              </div>
            )}
            {/* progress */}
            <div className="relative mx-5 mb-[-28px] mt-2 h-1 rounded-full bg-slate-200">
              <motion.div className="h-1 rounded-full bg-gradient-to-r from-amber-400 to-green-500" animate={{ width: `${(step / (steps.length - 1)) * 100}%` }} />
            </div>
            <ol className="relative mb-5 mt-2 flex items-center justify-between gap-1">
              {steps.map((s, i) => (
                <li key={i} className="flex flex-1 flex-col items-center gap-1">
                  <button type="button" disabled={i > step && !steps.slice(0, i).every((x) => x.ok)} onClick={() => setStep(i)}
                    className={cx('grid size-10 place-items-center rounded-2xl transition', i === step ? 'bg-brand text-navy-900 shadow-lg shadow-amber-500/30' : s.ok && i < step ? 'bg-green-500 text-white' : 'bg-white/80 text-slate-400 ring-1 ring-slate-200')}>
                    {s.ok && i < step ? <CheckCircle2 className="size-5" /> : <s.icon className="size-5" />}
                  </button>
                  <span className={cx('text-[11px] font-semibold', i === step ? 'text-navy-800' : 'text-slate-400')}>{km ? s.km : s.en}</span>
                </li>
              ))}
            </ol>

            <AnimatePresence mode="wait">
              <motion.section key={step} initial={{ x: 30, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: -30, opacity: 0 }} transition={{ duration: 0.2 }}
                className="glass-card rounded-3xl p-5 sm:p-6">
                {step === 0 && (
                  <>
                    <h2 className="text-lg font-extrabold text-navy-800">{km ? 'តើអ្នកចេះធ្វើអ្វីខ្លះ?' : 'What can you do?'}</h2>
                    <p className="mb-4 text-sm text-slate-500">{hiring.length > 0
                      ? (km ? 'ជ្រើសផ្នែកដែលអ្នកចង់ដាក់ពាក្យ (បង្ហាញតែផ្នែកដែលកំពុងត្រូវការ)។' : 'Pick the position(s) you are applying for — only the positions we are hiring for are shown.')
                      : (km ? 'ជ្រើសបានច្រើន — ឧ. បើកឡាន និងអេស្កាវ៉ាទ័រ។ វាជួយ HR ជ្រើសការងារត្រូវនឹងអ្នក ហើយអាចឱ្យអ្នកជួយជំនួសពេលអ្នកផ្សេងឈប់។' : 'Pick all that apply — e.g. driving and excavator. It helps HR place you, and lets you cover for others.')}</p>
                    <SkillPicker value={f.skills} onChange={set('skills')} only={hiringCodes} />
                  </>
                )}
                {step === 1 && (
                  <>
                    <h2 className="text-lg font-extrabold text-navy-800">{km ? 'ស្កេនអត្តសញ្ញាណប័ណ្ណ ឬប័ណ្ណបើកបរ' : 'Scan your ID card or driving licence'}</h2>
                    <p className="mb-4 text-sm text-slate-500">{km ? 'ប្រព័ន្ធអានឈ្មោះ ថ្ងៃកំណើត និងលេខប័ណ្ណ ដោយស្វ័យប្រវត្តិ' : 'Your name, date of birth and card number are read automatically'}</p>
                    <div className="mb-3 grid grid-cols-2 gap-2">
                      {[['NATIONAL_ID', IdCard, 'អត្តសញ្ញាណប័ណ្ណ', 'National ID'], ['DRIVING_LICENSE', Car, 'ប័ណ្ណបើកបរ', 'Driving licence']].map(([v, Icon, k, e]) => (
                        <button type="button" key={v} onClick={() => setF((s) => ({ ...s, id_doc_type: v }))}
                          className={cx('flex items-center gap-2 rounded-2xl p-3 text-sm font-bold ring-1', f.id_doc_type === v ? 'bg-brand text-navy-900 ring-brand' : 'bg-white/70 text-slate-600 ring-slate-200')}>
                          <Icon className="size-5" />{km ? k : e}
                        </button>
                      ))}
                    </div>
                    {cardUrl && <img src={cardUrl} alt="" className="mb-3 w-full rounded-2xl shadow ring-1 ring-black/10" />}
                    <div className="flex flex-wrap gap-2">
                      <Button icon={ScanLine} onClick={() => setScanOpen(true)}>{card ? (km ? 'ស្កេនម្តងទៀត' : 'Scan again') : (km ? 'ស្កេនប័ណ្ណ' : 'Scan the card')}</Button>
                      <Button variant="outline" icon={ImagePlus} onClick={() => setCamOpen('card')}>{km ? 'ថតរូបធម្មតា' : 'Plain photo'}</Button>
                    </div>
                  </>
                )}
                {step === 2 && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <h2 className="text-lg font-extrabold text-navy-800 sm:col-span-2">{km ? 'ព័ត៌មានរបស់អ្នក' : 'Your details'}</h2>
                    <Field label={km ? 'ឈ្មោះពេញ' : 'Full name'} required><Input value={f.full_name || ''} onChange={set('full_name')} maxLength={200} /></Field>
                    <Field label={km ? 'ឈ្មោះជាអក្សរឡាតាំង' : 'Name in Latin letters'}><Input value={f.name_en || ''} onChange={set('name_en')} maxLength={120} /></Field>
                    <Field label={km ? 'ភេទ' : 'Gender'} required>
                      <Select value={f.gender} onChange={set('gender')} options={[{ value: 'MALE', label: km ? 'ប្រុស' : 'Male' }, { value: 'FEMALE', label: km ? 'ស្រី' : 'Female' }]} />
                    </Field>
                    <Field label={km ? 'ថ្ងៃខែឆ្នាំកំណើត' : 'Date of birth'}><Input type="date" value={f.dob || ''} onChange={set('dob')} /></Field>
                    <Field label={km ? 'លេខទូរស័ព្ទ' : 'Phone number'} required><Input type="tel" inputMode="tel" value={f.phone || ''} onChange={set('phone')} placeholder="012 345 678" /></Field>
                    <Field label={km ? 'បទពិសោធន៍' : 'Experience'}>
                      <Select value={String(f.experience_years)} onChange={set('experience_years')} options={EXP.map(([v, k, e]) => ({ value: String(v), label: km ? k : e }))} />
                    </Field>
                    <Field label={km ? 'លេខប័ណ្ណ' : 'Card number'}><Input value={f.id_number || ''} onChange={set('id_number')} maxLength={60} /></Field>
                    {f.id_doc_type === 'DRIVING_LICENSE' && <Field label={km ? 'ប្រភេទប័ណ្ណបើកបរ' : 'Licence category'}><Input value={f.licence_class || ''} onChange={set('licence_class')} placeholder="B, C, C1…" maxLength={20} /></Field>}
                    <Field label={km ? 'អាសយដ្ឋាន' : 'Address'} className="sm:col-span-2"><Input value={f.address || ''} onChange={set('address')} maxLength={400} /></Field>
                    <Field label={km ? 'ចង់ប្រាប់ HR បន្ថែម' : 'Anything else for HR'} className="sm:col-span-2"><Textarea value={f.note || ''} onChange={set('note')} maxLength={1000} /></Field>
                    <Field label={km ? 'CV (ស្រេចចិត្ត)' : 'CV (optional)'} className="sm:col-span-2">
                      {cv ? (
                        <div className="flex items-center gap-3 rounded-xl bg-green-50 px-3 py-2.5 ring-1 ring-green-200">
                          <FileText className="size-5 shrink-0 text-green-600" />
                          <span className="min-w-0 flex-1 truncate text-sm font-semibold text-green-800">{cv.name}</span>
                          <button type="button" onClick={() => setCv(null)} className="shrink-0 text-xs font-bold text-red-600 hover:underline">{km ? 'លុប' : 'Remove'}</button>
                        </div>
                      ) : (
                        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 bg-white/60 px-3 py-3 text-sm font-semibold text-slate-500 transition hover:border-brand hover:text-navy-800">
                          <Upload className="size-4" />{km ? 'ភ្ជាប់ CV (PDF ឬរូបភាព · អតិបរមា ៦MB)' : 'Attach a CV (PDF or image · max 6MB)'}
                          <input type="file" accept="application/pdf,image/*" hidden onChange={pickCv} />
                        </label>
                      )}
                    </Field>
                  </div>
                )}
                {step === 3 && (
                  <div className="text-center">
                    <h2 className="text-lg font-extrabold text-navy-800">{km ? 'ថតរូបខ្លួនឯង' : 'Take a photo of yourself'}</h2>
                    <p className="mb-4 text-sm text-slate-500">{km ? 'មុខច្បាស់ ពន្លឺល្អ — រូបនេះនឹងប្រើលើកាតបុគ្គលិក បើអ្នកត្រូវបានជ្រើសរើស' : 'Face clearly visible, good light — used on your staff card if you are hired'}</p>
                    {photoUrl ? <img src={photoUrl} alt="" className="mx-auto mb-3 h-60 rounded-2xl object-cover shadow ring-1 ring-black/10" />
                      : <div className="mx-auto mb-3 grid h-60 w-48 place-items-center rounded-2xl bg-slate-100 text-slate-400"><UserRound className="size-16" /></div>}
                    <Button icon={Camera} onClick={() => setCamOpen('photo')}>{photo ? (km ? 'ថតម្តងទៀត' : 'Retake') : (km ? 'បើកកាមេរ៉ា' : 'Open the camera')}</Button>
                  </div>
                )}
                {step === 4 && (
                  <div className="space-y-3">
                    <h2 className="text-lg font-extrabold text-navy-800">{km ? 'ពិនិត្យ ហើយផ្ញើ' : 'Check and send'}</h2>
                    <div className="flex gap-3">
                      {photoUrl && <img src={photoUrl} alt="" className="h-28 w-24 rounded-xl object-cover ring-1 ring-black/10" />}
                      {cardUrl && <img src={cardUrl} alt="" className="h-28 flex-1 rounded-xl object-cover ring-1 ring-black/10" />}
                    </div>
                    <dl className="grid grid-cols-[auto,1fr] gap-x-3 gap-y-1 text-sm">
                      <dt className="text-slate-500">{km ? 'ឈ្មោះ' : 'Name'}</dt><dd className="font-semibold">{f.full_name} {f.name_en ? `/ ${f.name_en}` : ''}</dd>
                      <dt className="text-slate-500">{km ? 'ទូរស័ព្ទ' : 'Phone'}</dt><dd className="font-semibold">{f.phone}</dd>
                      <dt className="text-slate-500">{km ? 'ជំនាញ' : 'Skills'}</dt><dd><SkillChips value={f.skills} /></dd>
                    </dl>
                    <p className="rounded-xl bg-navy-50 p-3 text-xs text-slate-600">{km ? 'រូបថតរបស់អ្នកត្រូវបានអ៊ិនគ្រីប ហើយមានតែ HR ប៉ុណ្ណោះដែលអាចមើលបាន។' : 'Your photos are stored encrypted and only HR can see them.'}</p>
                  </div>
                )}
              </motion.section>
            </AnimatePresence>

            <div className="mt-4 flex items-center gap-2">
              {step > 0 ? <Button variant="outline" icon={ArrowLeft} onClick={() => setStep((s) => s - 1)}>{km ? 'ថយក្រោយ' : 'Back'}</Button>
                : <Link to="/" className="text-sm font-semibold text-slate-500 hover:text-navy-800">{km ? '← ចូលប្រព័ន្ធ' : '← Sign in'}</Link>}
              <span className="flex-1" />
              {step < 4
                ? <Button icon={ArrowRight} disabled={!steps[step].ok} onClick={() => setStep((s) => s + 1)}>{km ? 'បន្ទាប់' : 'Next'}</Button>
                : <Button icon={Send} loading={busy} disabled={!steps.slice(0, 4).every((s) => s.ok)} onClick={submit}>{km ? 'ផ្ញើពាក្យ' : 'Send application'}</Button>}
            </div>
            {info?.bot && step === 0 && (
              <p className="mt-6 text-center text-sm text-slate-500">{km ? 'ឬដាក់ពាក្យតាម' : 'Or apply on'} <a className="font-bold text-[#229ED9]" href={`https://t.me/${info.bot}?start=apply`} target="_blank" rel="noreferrer">Telegram @{info.bot}</a></p>
            )}
          </>
        )}
      </main>

      <CardScanDialog open={scanOpen} onClose={() => setScanOpen(false)}
        onApply={({ values, document }) => {
          setCard(document.blob);
          setF((s) => ({ ...s, id_doc_type: document.type === 'DRIVING_LICENSE' ? 'DRIVING_LICENSE' : 'NATIONAL_ID',
            full_name: s.full_name || values.name_km || values.name_en || '', name_en: s.name_en || values.name_en || '', dob: s.dob || values.dob || '',
            gender: values.gender || s.gender, address: s.address || values.address || '', id_number: document.number || s.id_number || '',
            licence_class: document.fields?.license_class || s.licence_class || '', licence_expiry: document.expiry_date || s.licence_expiry || '' }));
          toast.success(km ? 'បានអានប័ណ្ណ — សូមពិនិត្យព័ត៌មាន' : 'Card read — please check the details');
        }} />
      <CameraCapture open={!!camOpen} onClose={() => setCamOpen(null)} shape={camOpen === 'photo' ? 'doc' : 'card'}
        title={camOpen === 'photo' ? (km ? 'រូបថតខ្លួនឯង' : 'Your photo') : (km ? 'ប័ណ្ណ' : 'Card')}
        hint={camOpen === 'photo' ? (km ? 'ដាក់មុខនៅកណ្តាលស៊ុម' : 'Keep your face inside the frame') : ''}
        onCapture={(file) => { if (camOpen === 'photo') setPhoto(file); else setCard(file); setCamOpen(null); }} />
    </div>
  );
}

export const skillLabel = (c, km) => (skillByCode[c] ? (km ? skillByCode[c].km : skillByCode[c].en) : c);
