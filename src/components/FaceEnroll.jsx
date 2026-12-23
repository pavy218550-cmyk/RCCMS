// Face Login enrollment, shown in My settings → Security. Like a phone, Face Login sits behind a short
// NUMERIC passcode (PIN). The first time, you create a 4–6 digit passcode; after that you just enter it to
// turn Face Login on, re-scan, or make changes. Then it captures a few samples of your face (embeddings only
// — never a photo), stores them encrypted, and lets you turn it on/off or remove it. A password always works.
import { useState } from 'react';
import { ScanFace, Trash2, RefreshCw, Lock } from 'lucide-react';
import { api } from '../lib/api.js';
import { useI18n } from '../lib/i18n.jsx';
import { cx, useAsync, useToast } from './ui.jsx';
import { Button, ErrorBox, Modal } from './ui.jsx';
import FaceScanner from './FaceScanner.jsx';
import { markFaceUsed } from '../lib/face.js';

const NEED = 2;

function Toggle({ on, onClick, disabled }) {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={onClick}
      className={cx('relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition', on ? 'bg-emerald-500' : 'bg-slate-300', disabled && 'opacity-50')}>
      <span className={cx('inline-block size-5 rounded-full bg-white shadow transition', on ? 'translate-x-6' : 'translate-x-1')} />
    </button>
  );
}

const onlyDigits = (s) => s.replace(/\D/g, '').slice(0, 6);

export default function FaceEnroll() {
  const { lang } = useI18n();
  const km = lang === 'km';
  const toast = useToast();
  const q = useAsync(() => api.get('/auth/face'), []);
  const [busy, setBusy] = useState(false);
  const [scan, setScan] = useState(false);
  const [samples, setSamples] = useState([]);
  const [verdict, setVerdict] = useState(null);
  // Passcode screen
  const [gate, setGate] = useState(false);
  const [mode, setMode] = useState('enter'); // 'enter' | 'create'
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [pinBusy, setPinBusy] = useState(false);
  const [pinErr, setPinErr] = useState(null);
  const d = q.data;
  if (!d || !d.available) return null;

  const closeScan = () => { setScan(false); setSamples([]); setVerdict(null); setBusy(false); setPin(''); setPin2(''); };
  const openGate = async () => {
    setPin(''); setPin2(''); setPinErr(null); setPinBusy(true); setGate(true);
    try { const r = await api.get('/auth/pin'); setMode(r.hasPin ? 'enter' : 'create'); }
    catch { setMode('create'); } finally { setPinBusy(false); }
  };

  const submitPin = async (e) => {
    e?.preventDefault();
    if (!/^\d{4,6}$/.test(pin)) { setPinErr(new Error(km ? 'លេខសម្ងាត់ត្រូវមាន ៤–៦ ខ្ទង់' : 'The passcode must be 4–6 digits')); return; }
    if (mode === 'create' && pin !== pin2) { setPinErr(new Error(km ? 'លេខសម្ងាត់ទាំងពីរមិនដូចគ្នា' : 'The two passcodes do not match')); return; }
    setPinBusy(true); setPinErr(null);
    try {
      if (mode === 'create') await api.post('/auth/pin', { pin });
      else await api.post('/auth/pin/verify', { pin });
      setGate(false); setSamples([]); setVerdict(null); setBusy(false); setScan(true);
    } catch (e2) { setPinErr(e2); } finally { setPinBusy(false); }
  };

  const onCapture = async (reading) => {
    if (busy || verdict) return;
    const next = [...samples, reading.embedding];
    setSamples(next);
    if (next.length < NEED) return;
    setBusy(true);
    try {
      await api.post('/auth/face/register', { embeddings: next, pin }); markFaceUsed();
      setVerdict('ok');
      setTimeout(() => { closeScan(); q.reload(); toast.success(km ? '🙂 បានរៀបចំ ចូលដោយមុខ រួចរាល់' : '🙂 Face Login is set up'); }, 1100);
    } catch (e) { toast.error(e); setSamples([]); setBusy(false); }
  };

  const setEnabled = async (on) => {
    setBusy(true);
    try { await api.put('/auth/face', { enabled: on }); toast.success(on ? (km ? 'បានបើក' : 'Turned on') : (km ? 'បានបិទ' : 'Turned off')); q.reload(); }
    catch (e) { toast.error(e); } finally { setBusy(false); }
  };
  const remove = async () => {
    setBusy(true);
    try { await api.del('/auth/face'); toast.success(km ? 'បានលុបមុខចេញ' : 'Face removed'); q.reload(); }
    catch (e) { toast.error(e); } finally { setBusy(false); }
  };

  const pinInput = (val, setVal, ph) => (
    <input type="password" inputMode="numeric" autoComplete="one-time-code" pattern="\d*" maxLength={6} required
      value={val} onChange={(ev) => setVal(onlyDigits(ev.target.value))}
      className="input h-14 text-center text-3xl font-black tracking-[0.5em]" placeholder={ph} />
  );

  return (
    <div className="space-y-3">
      <p className="text-xs text-slate-500">{km
        ? 'បើកវាដើម្បីចូលដោយស្កេនមុខ ជំនួសការវាយពាក្យសម្ងាត់។ លើកដំបូងត្រូវបង្កើតលេខសម្ងាត់ ៤–៦ ខ្ទង់ (ដូចទូរស័ព្ទ)។ មុខត្រូវបានអានក្នុង browser ហើយរក្សាទុកដោយអ៊ិនគ្រីប — គ្មានការរក្សាទុករូបថតទេ។'
        : 'Turn it on to sign in by scanning your face. The first time you create a 4–6 digit passcode (like a phone). Your face is read in the browser and stored encrypted — no photo is kept.'}</p>

      {!d.enrolled ? (
        <Button icon={ScanFace} onClick={openGate} disabled={busy} className="w-full">{km ? 'រៀបចំ ចូលដោយមុខ' : 'Set up Face Login'}</Button>
      ) : (
        <>
          <div className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2 text-sm font-semibold text-slate-700"><ScanFace className="size-4 text-emerald-600" />{km ? 'ចូលដោយមុខ' : 'Face Login'}</span>
            <Toggle on={d.enabled} disabled={busy} onClick={() => setEnabled(!d.enabled)} />
          </div>
          {d.last_used_at && <p className="text-[11px] text-slate-400">{km ? 'ប្រើចុងក្រោយ៖ ' : 'Last used: '}{new Date(d.last_used_at).toLocaleString(km ? 'km-KH' : 'en-GB')}</p>}
          <div className="flex gap-2">
            <Button size="sm" variant="outline" icon={RefreshCw} onClick={openGate} disabled={busy} className="flex-1">{km ? 'ស្កេនមុខឡើងវិញ' : 'Re-scan face'}</Button>
            <Button size="sm" variant="danger" icon={Trash2} onClick={remove} disabled={busy} className="flex-1">{km ? 'លុបចេញ' : 'Remove'}</Button>
          </div>
        </>
      )}

      {/* Passcode screen */}
      {gate && (
        <Modal open onClose={() => setGate(false)} size="sm" title={mode === 'create' ? (km ? 'បង្កើតលេខសម្ងាត់' : 'Create a passcode') : (km ? 'បញ្ចូលលេខសម្ងាត់' : 'Enter your passcode')}>
          <form onSubmit={submitPin} className="space-y-4">
            <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-navy-800 text-brand"><Lock className="size-7" /></div>
            <p className="text-center text-sm text-slate-600">{mode === 'create'
              ? (km ? 'បង្កើតលេខសម្ងាត់ ៤–៦ ខ្ទង់ (លេខសុទ្ធ ដូចទូរស័ព្ទ) ដើម្បីការពារ ចូលដោយមុខ។' : 'Create a 4–6 digit passcode (numbers only, like a phone) to protect Face Login.')
              : (km ? 'បញ្ចូលលេខសម្ងាត់របស់អ្នក ដើម្បីបន្ត។' : 'Enter your passcode to continue.')}</p>
            {pinErr && <ErrorBox error={pinErr} />}
            <div>
              <span className="mb-1 block text-center text-xs font-semibold text-slate-600">{mode === 'create' ? (km ? 'លេខសម្ងាត់ថ្មី' : 'New passcode') : (km ? 'លេខសម្ងាត់' : 'Passcode')}</span>
              {pinInput(pin, setPin, '••••')}
            </div>
            {mode === 'create' && (
              <div>
                <span className="mb-1 block text-center text-xs font-semibold text-slate-600">{km ? 'បញ្ជាក់ម្តងទៀត' : 'Confirm passcode'}</span>
                {pinInput(pin2, setPin2, '••••')}
              </div>
            )}
            <div className="flex gap-2">
              <Button type="button" variant="ghost" className="flex-1" onClick={() => setGate(false)} disabled={pinBusy}>{km ? 'បោះបង់' : 'Cancel'}</Button>
              <Button type="submit" className="flex-1" loading={pinBusy}>{mode === 'create' ? (km ? 'បង្កើត & បន្ត' : 'Create & continue') : (km ? 'បន្ត' : 'Continue')}</Button>
            </div>
          </form>
        </Modal>
      )}

      {scan && (
        <FaceScanner open km={km} needed={NEED} progress={samples.length} busy={busy} verdict={verdict}
          verdictText={verdict === 'ok' ? (km ? 'បានរៀបចំរួចរាល់!' : 'All set!') : ''}
          title={km ? 'រៀបចំ ចូលដោយមុខ' : 'Set up Face Login'}
          subtitle={km ? 'មើលចំកាមេរ៉ា ក្នុងពន្លឺល្អ — វានឹងថតដោយខ្លួនឯង។' : 'Look at the camera in good light — it captures by itself.'}
          onCapture={onCapture} onClose={closeScan} />
      )}
    </div>
  );
}
