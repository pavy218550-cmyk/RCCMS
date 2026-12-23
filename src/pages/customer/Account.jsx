import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, UserRound, KeyRound, ShieldCheck, ScanFace, Volume2 } from 'lucide-react';
import { clickSoundOn, rememberClickSound } from '../../lib/uifx.js';
import { savePrefs } from '../../lib/prefs.jsx';
import FaceEnroll from '../../components/FaceEnroll.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useAuth } from '../../lib/auth.jsx';
import { api } from '../../lib/api.js';
import { Card, Button, Field, useToast } from '../../components/ui.jsx';
import PasswordField, { isStrongPassword } from '../../components/PasswordField.jsx';
import GoogleLink from '../../components/GoogleLink.jsx';
import UserTelegramLink from '../../components/UserTelegramLink.jsx';
import SecurityPhoto from '../../components/SecurityPhoto.jsx';
import AvatarUpload from '../../components/AvatarUpload.jsx';

export default function Account() {
  const { lang } = useI18n();
  const km = lang === 'km';
  const T = (en, k) => (km ? k : en);
  const { user, login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [pw, setPw] = useState({ current: '', next: '' });
  const [busy, setBusy] = useState(false);
  const [tgTick, setTgTick] = useState(0); // bump to re-read Telegram-linked state in the security card
  const tgRef = useRef(null);

  const save = async () => {
    if (!isStrongPassword(pw.next)) { toast.error(T('Choose a stronger password', 'សូមជ្រើសពាក្យសម្ងាត់ខ្លាំងជាង')); return; }
    setBusy(true);
    try {
      const r = await api.post('/auth/change-password', { current: pw.current, next: pw.next });
      await login(r.token, true);
      setPw({ current: '', next: '' });
      toast.success(T('Password changed', 'បានប្តូរពាក្យសម្ងាត់'));
    } catch (e) { toast.error(e.message || 'Error'); } finally { setBusy(false); }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <button type="button" onClick={() => navigate(-1)} className="inline-flex items-center gap-1 text-sm font-semibold text-slate-500 hover:text-navy-800"><ChevronLeft className="size-4" />{T('Back', 'ត្រឡប់')}</button>
      <h1 className="text-xl font-extrabold text-navy-800">{T('Account & security', 'គណនី និងសុវត្ថិភាព')}</h1>

      <Card title={T('Profile', 'ប្រវត្តិរូប')} icon={UserRound}>
        <AvatarUpload />
        <div className="my-4 h-px bg-slate-100" />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={T('Name', 'ឈ្មោះ')}><div className="input flex items-center bg-slate-50 text-slate-600">{user?.name || '—'}</div></Field>
          <Field label={T('E-mail', 'អ៊ីមែល')}><div className="input flex items-center bg-slate-50 text-slate-600">{user?.email || '—'}</div></Field>
        </div>
      </Card>

      <Card title={T('Change password', 'ប្តូរពាក្យសម្ងាត់')} icon={KeyRound}>
        <div className="space-y-3">
          <Field label={T('Current password', 'ពាក្យសម្ងាត់បច្ចុប្បន្ន')}>
            <input type="password" className="input" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} autoComplete="current-password" />
          </Field>
          <Field label={T('New password', 'ពាក្យសម្ងាត់ថ្មី')}>
            <PasswordField value={pw.next} onChange={(v) => setPw({ ...pw, next: v })} name={user?.name} email={user?.email} />
          </Field>
          <div className="flex justify-end"><Button onClick={save} loading={busy} icon={KeyRound}>{T('Save', 'រក្សាទុក')}</Button></div>
        </div>
      </Card>

      {/* Sign-in protection — same feature staff have; needs Telegram linked (customers have no employee record,
          so they link through the user-keyed endpoints). Each block hides itself when not applicable. */}
      <div ref={tgRef}><UserTelegramLink onChange={() => setTgTick((t) => t + 1)} /></div>

      <Card title={T('Sign-in protection', 'ការការពារពេលចូល')} icon={ShieldCheck}>
        <SecurityPhoto key={tgTick} onNeedTelegram={() => tgRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })} />
      </Card>

      <Card title={T('Sound', 'សំឡេង')} icon={Volume2}>
        <SoundToggle T={T} />
      </Card>

      <Card title={T('Face Login', 'ចូលដោយមុខ')} icon={ScanFace}>
        <FaceEnroll />
      </Card>

      {/* Google linking — self-contained, shows only when Google is configured. */}
      <GoogleLink />
    </div>
  );
}

function SoundToggle({ T }) {
  const [on, setOn] = useState(clickSoundOn);
  const flip = () => { const v = !on; setOn(v); rememberClickSound(v); savePrefs({ click_sound: v }).catch(() => {}); };
  return (
    <div className="flex items-center justify-between gap-3">
      <div>
        <div className="text-sm font-bold text-navy-800">{T('Sound when I tap a button', 'សំឡេងពេលចុចប៊ូតុង')}</div>
        <div className="text-xs text-slate-500">{T('A soft click when you tap buttons and menus.', 'សំឡេងស្រាលៗពេលចុចប៊ូតុង និងម៉ឺនុយ។')}</div>
      </div>
      <button type="button" role="switch" aria-checked={on} onClick={flip}
        className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition ${on ? 'bg-emerald-500' : 'bg-slate-300'}`}>
        <span className={`inline-block size-5 rounded-full bg-white shadow transition ${on ? 'translate-x-6' : 'translate-x-1'}`} />
      </button>
    </div>
  );
}
