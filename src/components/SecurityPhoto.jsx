// "Sign-in protection": the owner's own switch for their account. When on, anyone who signs in (even with the right
// password) is quietly checked — a face photo and/or the place — and it is sent to the owner's Telegram with
// "Yes, it's me" / "Not me" buttons. The person signing in only sees a neutral "verifying" screen.
// compact = a one-tap on/off shortcut (user menu, phone menu); full = the card with the mode and options.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldCheck, Camera, MapPin, Images } from 'lucide-react';
import { api } from '../lib/api.js';
import { useI18n } from '../lib/i18n.jsx';
import { cx, useAsync, useToast } from './ui.jsx';

function Toggle({ on, onClick, disabled, small }) {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={onClick}
      className={cx('relative inline-flex shrink-0 items-center rounded-full transition', small ? 'h-5 w-9' : 'h-7 w-12', on ? 'bg-emerald-500' : 'bg-slate-300', disabled && 'opacity-50')}>
      <span className={cx('inline-block rounded-full bg-white shadow transition', small ? 'size-3.5' : 'size-5', on ? (small ? 'translate-x-[18px]' : 'translate-x-6') : 'translate-x-1')} />
    </button>
  );
}

const MODES = [
  { key: 'both', icon: Images, en: 'Photo + place', km: 'រូប + ទីតាំង' },
  { key: 'photo', icon: Camera, en: 'Photo only', km: 'រូបតែប៉ុណ្ណោះ' },
  { key: 'location', icon: MapPin, en: 'Place only', km: 'ទីតាំងតែប៉ុណ្ណោះ' },
];

export default function SecurityPhoto({ compact = false, onNavigate, onNeedTelegram }) {
  const { lang } = useI18n();
  const km = lang === 'km';
  const toast = useToast();
  const navigate = useNavigate();
  const q = useAsync(() => api.get('/auth/security-photo'), []);
  const [busy, setBusy] = useState(false);
  const d = q.data;
  if (!d || !d.available) return null;

  const save = async (patch) => {
    const next = { on: d.on, required: d.required, mode: d.mode, ...patch };
    if (next.on && !d.telegram) {
      if (onNeedTelegram) { toast.error(km ? 'សូមភ្ជាប់ Telegram ជាមុនសិន — ព័ត៌មាននឹងផ្ញើទៅទីនោះ' : 'Link your Telegram first — the alerts go there'); onNeedTelegram(); return; }
      toast.error(km ? 'សូមភ្ជាប់ Telegram ជាមុនសិន (ទំព័ររបស់ខ្ញុំ → Telegram) — ព័ត៌មាននឹងផ្ញើទៅទីនោះ' : 'Link your Telegram first (My page → Telegram) — the alerts go there');
      onNavigate?.(); navigate('/my'); return;
    }
    setBusy(true);
    try {
      await api.put('/auth/security-photo', next);
      if (patch.on === true) toast.success(km ? '🛡 បានបើកការការពារពេលចូល' : '🛡 Sign-in protection is on');
      else if (patch.on === false) toast.success(km ? 'បានបិទ' : 'Turned off');
      else toast.success(km ? 'បានរក្សាទុក' : 'Saved');
      q.reload();
    } catch (e) { toast.error(e); } finally { setBusy(false); }
  };

  if (compact) {
    return (
      <div className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-700">
        <ShieldCheck className={cx('size-4', d.on ? 'text-emerald-600' : 'text-slate-400')} />
        <span className="flex-1">{km ? 'ការការពារពេលចូល' : 'Sign-in protection'}</span>
        <Toggle small on={d.on} disabled={busy} onClick={() => save({ on: !d.on })} />
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <p className="text-xs text-slate-500">{km
        ? 'ពេលបើក រាល់ពេលមានអ្នកចូលគណនីរបស់អ្នក (ទោះវាយពាក្យសម្ងាត់ត្រូវ) ប្រព័ន្ធនឹងថតរូបមុខ និង/ឬ យកទីតាំង ដោយស្ងាត់ៗ (អ្នកចូលឃើញតែអេក្រង់ «កំពុងផ្ទៀងផ្ទាត់») ហើយផ្ញើទៅ Telegram របស់អ្នក ជាមួយប៊ូតុង «បាទ! ពិតមែន» និង «មិនមែនជាខ្ញុំ»។'
        : 'When on, whoever signs in to your account (even with the right password) is quietly checked — a face photo and/or the place — while they see only a "verifying" screen, and it goes to your Telegram with "Yes, it\'s me" / "Not me" buttons.'}</p>
      <div className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-2 text-sm font-semibold text-slate-700"><ShieldCheck className="size-4 text-slate-400" />{km ? 'ការការពារពេលចូល' : 'Sign-in protection'}</span>
        <Toggle on={d.on} disabled={busy} onClick={() => save({ on: !d.on })} />
      </div>
      {d.on && (
        <>
          <div>
            <div className="mb-1.5 text-xs font-semibold text-slate-600">{km ? 'ផ្ញើអ្វីខ្លះ' : 'What to send'}</div>
            <div className="grid grid-cols-3 gap-2">
              {MODES.map((m) => (
                <button key={m.key} type="button" disabled={busy} onClick={() => save({ mode: m.key })}
                  className={cx('flex flex-col items-center gap-1 rounded-xl border-2 px-2 py-2.5 text-center transition', d.mode === m.key ? 'border-brand bg-amber-50' : 'border-slate-200 hover:border-slate-300')}>
                  <m.icon className={cx('size-5', d.mode === m.key ? 'text-amber-600' : 'text-slate-400')} />
                  <span className="text-[11px] font-semibold leading-snug text-navy-800">{km ? m.km : m.en}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm text-slate-600">{km
              ? (d.mode === 'location' ? 'មិនអនុញ្ញាតឲ្យចូល បើមិនចែករំលែកទីតាំង' : 'មិនអនុញ្ញាតឲ្យចូល បើកាមេរ៉ាមិនដំណើរការ')
              : (d.mode === 'location' ? 'Block sign-in without the location' : 'Block sign-in if the camera does not run')}</span>
            <Toggle on={d.required} disabled={busy} onClick={() => save({ required: !d.required })} />
          </div>
          <p className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-500">{km
            ? 'ចំណាំ៖ browser នៅតែសួរសិទ្ធិកាមេរ៉ា/ទីតាំងម្តង ហើយបង្ហាញសញ្ញាកាមេរ៉ាកំពុងដំណើរការមួយភ្លែត — វាជាច្បាប់របស់ browser មិនអាចបិទបាន។ រូបមិនរក្សាទុកក្នុងប្រព័ន្ធទេ។'
            : 'Note: the browser still asks for camera/location permission once and briefly shows a camera-active indicator — a browser rule that cannot be hidden. The photo is never stored in the system.'}</p>
        </>
      )}
      {!d.telegram && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">{km ? 'ត្រូវភ្ជាប់ Telegram ជាមុនសិន (ទំព័ររបស់ខ្ញុំ → Telegram)។' : 'Link your Telegram first (My page → Telegram).'}</p>}
    </div>
  );
}
