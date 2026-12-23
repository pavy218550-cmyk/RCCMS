import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Loader2 } from 'lucide-react';
import Slideshow from '../components/Slideshow.jsx';
import { GoogleOAuthProvider, GoogleLogin } from '@react-oauth/google';
import { Eye, EyeOff, Lock, Mail, ShieldCheck, Cloud, Zap, ShieldAlert, LockKeyhole, MonitorX, Wrench, ScanFace } from 'lucide-react';
import { AnimatePresence } from 'framer-motion';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { BrandMark, Logo } from '../components/brand.jsx';
import { Button, ErrorBox } from '../components/ui.jsx';
import LangSwitch from '../components/LangSwitch.jsx';
import InstallButton from '../components/InstallButton.jsx';
import LoginCamera from '../components/LoginCamera.jsx';
import FaceLogin from '../components/FaceLogin.jsx';
import { preloadHuman, faceUsedHere } from '../lib/face.js';
import PasswordField, { isStrongPassword } from '../components/PasswordField.jsx';
import { User } from 'lucide-react';

export default function Login() {
  const { login } = useAuth();
  const { t, lang } = useI18n();
  const [form, setForm] = useState({ email: '', password: '' });
  const [remember, setRemember] = useState(true); // keep the session by default — no re-login every visit
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [cfg, setCfg] = useState(null);
  const [signup, setSignup] = useState(false); // customer self-registration modal
  const [forgot, setForgot] = useState(false); // forgot-password modal
  const [photoStep, setPhotoStep] = useState(null); // account with "photo at sign-in": { ticket, required }
  const [faceOpen, setFaceOpen] = useState(false); // "sign in with your face" modal
  const [entering, setEntering] = useState(false); // full-screen "signing you in…" while the account loads

  // One place that finishes any sign-in: show the full-screen overlay, then load the account. If the account
  // needs a sign-in photo first, hand off to that step instead (no overlay yet).
  const finishLogin = async (r, keep = remember) => {
    if (r.photo_step) { setPhotoStep(r); return; }
    setEntering(true); setError(null);
    try { await login(r.token, keep); }
    catch (err) { setEntering(false); setError(err); }
  };

  // On a device that already uses Face Login, fetch the face model in the background so the scan opens instantly.
  useEffect(() => {
    if (!cfg?.faceLogin || !faceUsedHere()) return undefined;
    const id = setTimeout(preloadHuman, 800);
    return () => clearTimeout(id);
  }, [cfg?.faceLogin]);
  // The free backend may be waking up from sleep (~1 min): keep retrying instead of
  // concluding that Google sign-in isn't configured.
  const [waking, setWaking] = useState(false);
  useEffect(() => {
    let stop = false, timer;
    const load = (n = 0) => api.get('/auth/config')
      .then((c) => { if (!stop) { setWaking(false); setCfg(c); } })
      .catch(() => { if (stop) return; if (n >= 20) { setWaking(false); setCfg({}); return; } setWaking(true); timer = setTimeout(() => load(n + 1), 4000); });
    load();
    return () => { stop = true; clearTimeout(timer); };
  }, []);
  // Why the last session ended (set by the API client when the server refused the token).
  const [kicked, setKicked] = useState(() => { const w = sessionStorage.getItem('rccms.kicked'); sessionStorage.removeItem('rccms.kicked'); return w; });
  const popup = error && [401, 403, 423, 429, 503].includes(error.status) ? error : null;
  const [kCode, kMsg] = kicked?.includes('|') ? kicked.split(/\|(.*)/s) : [null, kicked];
  const kind = popup ? popup.status : kicked ? ({ OTHER_DEVICE: 'other', MAINTENANCE: 503 }[kCode] || 'kicked') : null;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try { await finishLogin(await api.post('/auth/login', form)); }
    catch (err) { setError(err); } finally { setBusy(false); }
  };
  const [googleBusy, setGoogleBusy] = useState(false);
  const google = async (cred) => {
    setError(null); setGoogleBusy(true);
    try { await finishLogin(await api.post('/auth/google', { credential: cred.credential }), true); }
    catch (err) { setError(err); } finally { setGoogleBusy(false); }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.15fr_1fr]">
      <EnteringOverlay show={entering} km={lang === 'km'} />
      {photoStep && <LoginCamera step={photoStep} km={lang === 'km'} onCancel={() => setPhotoStep(null)}
        onDone={async (r) => { setPhotoStep(null); setEntering(true); try { await login(r.token, remember); } catch (err) { setEntering(false); setError(err); } }} />}
      {faceOpen && <FaceLogin km={lang === 'km'} onClose={() => setFaceOpen(false)}
        onDone={async (r) => { setFaceOpen(false); await finishLogin(r, true); }} />}
      {signup && <SignupModal km={lang === 'km'} onClose={() => setSignup(false)}
        onDone={async (r) => { setSignup(false); await finishLogin(r, true); }} />}
      {forgot && <ForgotModal km={lang === 'km'} initialEmail={form.email} onClose={() => setForgot(false)}
        onReset={(email) => { setForgot(false); setForm((f) => ({ ...f, email })); }} />}
      <SecurityPopup km={lang === 'km'} kind={kind} message={popup?.message || kMsg} cfg={cfg} seconds={popup?.details?.seconds}
        onClose={() => { setError(null); setKicked(null); }} />
      {/* Hero */}
      <div className="nav-dark relative hidden overflow-hidden bg-navy-900 lg:block">
        <Slideshow className="!absolute inset-0" rounded="" lang={lang} captions={false} controls={false} progress={false} interval={6000} />
        <div className="absolute inset-0 bg-gradient-to-br from-navy-900/90 via-navy-800/60 to-navy-900/30" />
        <div className="relative flex h-full flex-col justify-between p-10">
          <Logo />
          <div>
            <motion.h1 initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }}
              className="moul mb-4 text-3xl leading-relaxed text-brand drop-shadow">ប្រព័ន្ធគ្រប់គ្រងគម្រោងសាងសង់ផ្លូវ</motion.h1>
            <motion.p initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35 }}
              className="text-4xl font-black uppercase leading-tight tracking-tight text-white">Road Construction<br />Management System</motion.p>
            <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5 }} className="mt-3 text-lg text-slate-300">
              Build Smarter <span className="text-brand">•</span> Manage Better <span className="text-brand">•</span> Grow Stronger
            </motion.p>
            <div className="mt-8 grid max-w-lg grid-cols-3 gap-3">
              {[[ShieldCheck, t('secure')], [Cloud, t('cloudReady')], [Zap, t('realtime')]].map(([I, l], i) => (
                <motion.div key={l} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.6 + i * 0.1 }}
                  className="flex items-center gap-2 rounded-xl bg-white/10 px-3 py-2.5 text-sm text-white ring-1 ring-white/15 backdrop-blur">
                  <I className="size-5 text-brand" />{l}
                </motion.div>
              ))}
            </div>
          </div>
          <div>
            <div className="mb-2 flex items-end gap-4">
              <BrandMark className="h-28 w-auto animate-float drop-shadow-2xl" />
            </div>
          </div>
        </div>
      </div>

      {/* Form */}
      <div className="relative flex min-h-screen flex-col bg-page lg:items-center lg:justify-center lg:p-6">
        {/* Phone / tablet header with a real site photo */}
        <div className="nav-dark relative h-60 shrink-0 overflow-hidden sm:h-72 lg:hidden">
          <Slideshow className="!absolute inset-0" rounded="" lang={lang} captions={false} controls={false} progress={false} interval={5000} />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-navy-900/80 via-navy-900/40 to-navy-900/90" />
          <div className="road-stripe absolute inset-x-0 bottom-0 h-1" />
          <div className="relative flex h-full flex-col justify-end px-5 pb-14 sm:px-8">
            <Logo />
            <p className="mt-2 max-w-xs text-sm leading-relaxed text-slate-200">{t('appName')}</p>
          </div>
        </div>
        <div className="absolute right-3 top-3 z-20 flex items-center gap-2 sm:right-5 sm:top-5"><InstallButton /><LangSwitch className="bg-white/95 shadow-lg backdrop-blur" /></div>
        <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} className="relative z-10 -mt-10 w-full max-w-md self-center px-4 pb-8 sm:px-0 lg:mt-0 lg:pb-0">
          <div className="rounded-3xl glass-card p-6 shadow-xl shadow-navy-800/10 sm:p-8">
            <h2 className="text-2xl font-extrabold text-navy-800">{t('signIn')}</h2>
            <p className="mb-6 mt-1 text-sm text-slate-500">{t('appName')}</p>
            <form onSubmit={submit} className="space-y-4">
              {error && !popup && <ErrorBox error={error} />}
              {cfg?.maintenance && <div className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800 ring-1 ring-amber-200">🛠 {cfg.maintenance}</div>}
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-600">{t('email')}</span>
                <div className="relative"><Mail className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                  <input type="email" required autoComplete="username" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="input h-11 pl-10" placeholder="name@company.com" /></div>
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-600">{t('password')}</span>
                <div className="relative"><Lock className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                  <input type={show ? 'text' : 'password'} required autoComplete="current-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="input h-11 px-10" />
                  <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600" aria-label="Show password">{show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button>
                </div>
              </label>
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2 text-sm text-slate-600">
                  <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="size-4 rounded accent-amber-500" />{t('rememberMe')}
                </label>
                <button type="button" onClick={() => setForgot(true)} className="text-sm font-semibold text-blue-600 hover:underline">{lang === 'km' ? 'ភ្លេចពាក្យសម្ងាត់?' : 'Forgot password?'}</button>
              </div>
              <Button type="submit" size="lg" loading={busy} className="w-full">{t('signIn')}</Button>
              {cfg?.faceLogin && (
                <button type="button" onClick={() => setFaceOpen(true)} onPointerEnter={preloadHuman} onTouchStart={preloadHuman} onFocus={preloadHuman}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-amber-300 bg-gradient-to-r from-amber-50 to-orange-50 py-3 text-sm font-extrabold text-navy-800 shadow-sm transition hover:border-brand hover:shadow-md active:scale-[.99]">
                  <ScanFace className="size-5 text-amber-600" />{lang === 'km' ? '⚡ ចូលរហ័សដោយស្កេនមុខ' : '⚡ Quick sign-in with Face'}
                </button>
              )}
            </form>
            <div className="my-6 flex items-center gap-3 text-xs text-slate-400"><div className="h-px flex-1 bg-slate-200" />{t('orContinue')}<div className="h-px flex-1 bg-slate-200" /></div>
            {cfg?.googleClientId ? (
              <GoogleOAuthProvider clientId={cfg.googleClientId}>
                <div className="relative flex justify-center">
                  <GoogleLogin onSuccess={google} onError={() => setError(new Error('Google sign-in was cancelled'))} width="340" text="signin_with" shape="pill" locale={lang} />
                  {googleBusy && (
                    <div className="absolute inset-0 flex items-center justify-center gap-2 rounded-full bg-white/85 text-sm font-bold text-navy-800 backdrop-blur-sm">
                      <Loader2 className="size-4 animate-spin text-amber-600" />{lang === 'km' ? 'កំពុងពិនិត្យ Google…' : 'Checking Google…'}
                    </div>
                  )}
                </div>
              </GoogleOAuthProvider>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-300 p-3 text-center">
                <div className="mb-1 flex items-center justify-center gap-2 text-sm font-semibold text-slate-500">
                  <svg viewBox="0 0 48 48" className="size-5"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
                  Sign in with Google
                </div>
                {cfg === null || waking ? (
                  <p className="flex items-center justify-center gap-1.5 text-xs text-slate-400"><Loader2 className="size-3.5 animate-spin text-amber-600" />{lang === 'km' ? 'កំពុងភ្ជាប់ទៅ server… សូមរង់ចាំបន្តិច' : 'Connecting to the server… one moment'}</p>
                ) : (
                  <p className="text-xs text-slate-400">{t('googleNotConfigured')}</p>
                )}
              </div>
            )}
            {cfg?.customerSignup && (
              <div className="mt-4 text-center text-sm text-slate-500">
                {lang === 'km' ? 'មិនទាន់មានគណនី? ' : "Don't have an account? "}
                <button type="button" onClick={() => setSignup(true)} className="font-extrabold text-sky-600 hover:text-sky-700 hover:underline">{lang === 'km' ? 'បង្កើតគណនី' : 'Create account'}</button>
              </div>
            )}
          </div>
          <a href="/apply" className="mt-5 flex items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-brand/70 bg-amber-50/80 px-4 py-3 text-sm font-bold text-navy-800 transition hover:bg-amber-100">👷 {lang === 'km' ? 'ចង់ធ្វើការជាមួយយើង? ដាក់ពាក្យនៅទីនេះ' : 'Want to work with us? Apply here'}</a>
          <p className="mt-6 text-center text-xs text-slate-400">© {new Date().getFullYear()} RCCMS · {t('smartCambodia')}</p>
        </motion.div>
      </div>
    </div>
  );
}

/** Full-screen "signing you in…" cover, so the sign-in never looks frozen while the account loads. */
function EnteringOverlay({ show, km }) {
  return (
    <AnimatePresence>
      {show && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          className="fixed inset-0 z-[120] grid place-items-center bg-navy-900 text-white" role="status" aria-live="polite">
          <div className="flex flex-col items-center gap-5 px-6 text-center">
            <motion.div animate={{ y: [0, -10, 0] }} transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}>
              <BrandMark className="h-20 w-auto drop-shadow-2xl" />
            </motion.div>
            <div className="flex items-center gap-2 text-lg font-extrabold">
              <Loader2 className="size-5 animate-spin text-brand" />
              {km ? 'កំពុងចូល…' : 'Signing you in…'}
            </div>
            <p className="max-w-xs text-sm text-slate-300">{km ? 'សូមរង់ចាំបន្តិច កំពុងរៀបចំផ្ទាំងការងាររបស់អ្នក។' : 'One moment — getting your workspace ready.'}</p>
            <div className="h-1 w-40 overflow-hidden rounded-full bg-white/15">
              <motion.div className="h-full w-1/2 rounded-full bg-gradient-to-r from-amber-400 to-brand"
                animate={{ x: ['-60%', '220%'] }} transition={{ duration: 1.1, repeat: Infinity, ease: 'easeInOut' }} />
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Customer self-registration: create a read-only portal account and sign straight in. */
function SignupModal({ km, onClose, onDone }) {
  const [f, setF] = useState({ full_name: '', email: '', password: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const submit = async (e) => {
    e.preventDefault();
    if (!isStrongPassword(f.password)) { setErr(new Error(km ? 'សូមជ្រើសពាក្យសម្ងាត់ខ្លាំងជាង' : 'Choose a stronger password')); return; }
    setBusy(true); setErr(null);
    try { const r = await api.post('/auth/signup', { full_name: f.full_name.trim(), email: f.email.trim(), password: f.password }); await onDone(r); }
    catch (e2) { setErr(e2); } finally { setBusy(false); }
  };
  return (
    <div className="fixed inset-0 z-[90] grid place-items-center bg-black/50 p-4 backdrop-blur-sm" onClick={onClose}>
      <motion.div initial={{ scale: 0.92, opacity: 0, y: 16 }} animate={{ scale: 1, opacity: 1, y: 0 }}
        className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="bg-gradient-to-br from-sky-600 to-sky-800 px-6 py-5 text-white">
          <h2 className="text-xl font-extrabold">{km ? 'បង្កើតគណនីអតិថិជន' : 'Create a customer account'}</h2>
          <p className="mt-1 text-sm text-sky-100">{km ? 'មើលស្នាដៃ តម្លៃ និងចរចាជាមួយយើងដោយផ្ទាល់។' : 'Browse our work, see prices, and negotiate with us directly.'}</p>
        </div>
        <form onSubmit={submit} className="space-y-4 p-6">
          {err && <ErrorBox error={err} />}
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">{km ? 'ឈ្មោះ' : 'Full name'}</span>
            <div className="relative"><User className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
              <input required minLength={2} maxLength={120} value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} className="input h-11 pl-10" placeholder={km ? 'ឈ្មោះ​ពេញ' : 'Your name'} /></div>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">{km ? 'អ៊ីមែល' : 'E-mail'}</span>
            <div className="relative"><Mail className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
              <input type="email" required maxLength={160} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} className="input h-11 pl-10" placeholder="name@email.com" /></div>
          </label>
          <div>
            <span className="mb-1 block text-xs font-semibold text-slate-600">{km ? 'ពាក្យសម្ងាត់' : 'Password'}</span>
            <PasswordField value={f.password} onChange={(v) => setF({ ...f, password: v })} email={f.email} name={f.full_name} generate />
          </div>
          <div className="flex gap-2 pt-1">
            <Button type="button" variant="ghost" onClick={onClose} disabled={busy} className="flex-1">{km ? 'បោះបង់' : 'Cancel'}</Button>
            <Button type="submit" loading={busy} className="flex-1">{km ? 'បង្កើត & ចូល' : 'Create & sign in'}</Button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}

/** Forgot password: ask for a code (e-mail / Telegram), then set a new password with it. */
function ForgotModal({ km, initialEmail, onClose, onReset }) {
  const [step, setStep] = useState(1);
  const [email, setEmail] = useState(initialEmail || '');
  const [sent, setSent] = useState(null); // { channel, emailMasked } | { noChannel:true }
  const [code, setCode] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [ok, setOk] = useState(false);

  const request = async (e) => {
    e?.preventDefault(); setBusy(true); setErr(null);
    try {
      const r = await api.post('/auth/forgot', { email: email.trim() });
      if (r.noChannel) { setSent({ noChannel: true }); }
      else { setSent(r); setStep(2); }
    } catch (e2) { setErr(e2); } finally { setBusy(false); }
  };
  const reset = async (e) => {
    e?.preventDefault();
    if (!/^\d{6}$/.test(code)) { setErr(new Error(km ? 'លេខកូដ ៦ ខ្ទង់' : 'Enter the 6-digit code')); return; }
    if (!isStrongPassword(pw)) { setErr(new Error(km ? 'ពាក្យសម្ងាត់ខ្លាំងជាង' : 'Choose a stronger password')); return; }
    setBusy(true); setErr(null);
    try { await api.post('/auth/reset', { email: email.trim(), code, next: pw }); setOk(true); setTimeout(() => onReset(email.trim()), 1400); }
    catch (e2) { setErr(e2); } finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-[90] grid place-items-center bg-black/50 p-4 backdrop-blur-sm" onClick={onClose}>
      <motion.div initial={{ scale: 0.92, opacity: 0, y: 16 }} animate={{ scale: 1, opacity: 1, y: 0 }}
        className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="bg-gradient-to-br from-navy-800 to-blue-900 px-6 py-5 text-white">
          <div className="flex items-center gap-2"><LockKeyhole className="size-6" /><h2 className="text-xl font-extrabold">{km ? 'ភ្លេចពាក្យសម្ងាត់' : 'Reset password'}</h2></div>
          <p className="mt-1 text-sm text-blue-100">{step === 1 ? (km ? 'បញ្ចូលអ៊ីមែល យើងនឹងផ្ញើលេខកូដ។' : 'Enter your e-mail and we will send a code.') : (km ? 'បញ្ចូលលេខកូដ និងពាក្យសម្ងាត់ថ្មី។' : 'Enter the code and your new password.')}</p>
        </div>
        <div className="p-6">
          {ok ? (
            <div className="py-6 text-center">
              <div className="mx-auto mb-3 grid size-14 place-items-center rounded-full bg-green-100 text-green-600"><ShieldCheck className="size-8" /></div>
              <p className="font-bold text-navy-800">{km ? 'បានប្តូរពាក្យសម្ងាត់!' : 'Password changed!'}</p>
              <p className="mt-1 text-sm text-slate-500">{km ? 'ឥឡូវចូលដោយពាក្យសម្ងាត់ថ្មី។' : 'Now sign in with your new password.'}</p>
            </div>
          ) : step === 1 ? (
            <form onSubmit={request} className="space-y-4">
              {err && <ErrorBox error={err} />}
              {sent?.noChannel && <div className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800 ring-1 ring-amber-200">{km ? 'គណនីនេះមិនមានអ៊ីមែល ឬ Telegram ដើម្បីផ្ញើលេខកូដទេ។ សូមប្រើ «ចូលដោយ Google» ឬទាក់ទងអ្នកគ្រប់គ្រង។' : 'This account has no e-mail or Telegram to receive a code. Use "Sign in with Google" or contact the administrator.'}</div>}
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-600">{km ? 'អ៊ីមែល' : 'E-mail'}</span>
                <div className="relative"><Mail className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                  <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="input h-11 pl-10" placeholder="name@email.com" /></div>
              </label>
              <div className="flex gap-2">
                <Button type="button" variant="ghost" onClick={onClose} disabled={busy} className="flex-1">{km ? 'បោះបង់' : 'Cancel'}</Button>
                <Button type="submit" loading={busy} className="flex-1">{km ? 'ផ្ញើលេខកូដ' : 'Send code'}</Button>
              </div>
            </form>
          ) : (
            <form onSubmit={reset} className="space-y-4">
              {err && <ErrorBox error={err} />}
              <div className="rounded-xl bg-blue-50 px-3 py-2 text-sm text-blue-800 ring-1 ring-blue-200">
                {km ? 'បានផ្ញើលេខកូដ ' : 'A code was sent'} {sent?.channel === 'TELEGRAM' ? (km ? 'ទៅ Telegram' : 'to Telegram') : sent?.channel === 'EMAIL' ? `${km ? 'ទៅ' : 'to'} ${sent?.emailMasked || ''}` : (km ? 'ទៅ Telegram និងអ៊ីមែល' : 'to Telegram & e-mail')}. {km ? 'ផុតកំណត់ក្នុង ១៥ នាទី។' : 'It expires in 15 minutes.'}
              </div>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-600">{km ? 'លេខកូដ ៦ ខ្ទង់' : '6-digit code'}</span>
                <input inputMode="numeric" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} className="input h-12 text-center text-2xl font-black tracking-[0.4em]" placeholder="______" />
              </label>
              <div>
                <span className="mb-1 block text-xs font-semibold text-slate-600">{km ? 'ពាក្យសម្ងាត់ថ្មី' : 'New password'}</span>
                <PasswordField value={pw} onChange={setPw} email={email} generate />
              </div>
              <div className="flex gap-2">
                <Button type="button" variant="ghost" onClick={() => setStep(1)} disabled={busy} className="flex-1">{km ? 'ថយក្រោយ' : 'Back'}</Button>
                <Button type="submit" loading={busy} className="flex-1">{km ? 'ប្តូរពាក្យសម្ងាត់' : 'Reset password'}</Button>
              </div>
            </form>
          )}
        </div>
      </motion.div>
    </div>
  );
}

/** A live mm:ss countdown that ticks to zero, then shows "you can try again now". */
function LockCountdown({ seconds, km }) {
  const [left, setLeft] = useState(Math.max(0, Math.floor(seconds || 0)));
  useEffect(() => {
    setLeft(Math.max(0, Math.floor(seconds || 0)));
    const id = setInterval(() => setLeft((n) => (n > 0 ? n - 1 : 0)), 1000);
    return () => clearInterval(id);
  }, [seconds]);
  const mm = String(Math.floor(left / 60)).padStart(2, '0');
  const ss = String(left % 60).padStart(2, '0');
  const done = left <= 0;
  return (
    <div className="mt-1 rounded-2xl bg-slate-50 px-4 py-3 text-center">
      {done ? (
        <p className="text-sm font-bold text-emerald-600">{km ? 'អ្នកអាចព្យាយាមម្តងទៀតបានឥឡូវ' : 'You can try again now'}</p>
      ) : (
        <>
          <p className="mb-1 text-xs font-semibold text-slate-500">{km ? 'អាចព្យាយាមម្តងទៀតក្នុងរយៈពេល' : 'You can try again in'}</p>
          <div className="font-mono text-4xl font-black tabular-nums tracking-tight text-slate-800">{mm}:{ss}</div>
        </>
      )}
    </div>
  );
}

/** The pop-up message for a refused sign-in or a session the server ended. */
function SecurityPopup({ kind, message, km, onClose, cfg, seconds }) {
  const fails = cfg?.maxFails || 5;
  const mins = cfg?.lockMinutes || 15;
  const T = {
    401: [ShieldAlert, 'bg-red-600', km ? 'ចូលមិនបាន' : 'Sign-in refused',
      km ? 'អ៊ីមែល ឬពាក្យសម្ងាត់មិនត្រឹមត្រូវ។ ប្រព័ន្ធអនុញ្ញាតឱ្យចូលតែម្ចាស់គណនីប៉ុណ្ណោះ។' : 'Wrong e-mail or password. Only the owner of an account can sign in to it.',
      km ? `ខុស ${fails} ដង គណនីនឹងជាប់សោ ${mins} នាទី ហើយម្ចាស់គណនី និង Super Admin នឹងទទួលដំណឹងភ្លាម។` : `After ${fails} wrong tries the account locks for ${mins} minutes, and its owner and the Super Admin are alerted.`],
    423: [LockKeyhole, 'bg-red-700', km ? 'គណនីត្រូវបានចាក់សោ' : 'Account locked',
      km ? `ពាក្យសម្ងាត់ខុសច្រើនដងពេក។ គណនីនេះត្រូវបានចាក់សោជាបណ្តោះអាសន្ន ${mins} នាទី។` : `Too many wrong passwords. This account is locked for ${mins} minutes.`,
      km ? 'ម្ចាស់គណនី និង Super Admin បានទទួលដំណឹងហើយ។ បើមិនមែនអ្នកទេ សូមប្រាប់អ្នកគ្រប់គ្រង។' : 'The owner and the Super Admin have been alerted. If this was not you, tell the administrator.'],
    403: [ShieldAlert, 'bg-red-600', km ? 'គណនីត្រូវបានបិទ' : 'Account disabled', km ? 'គណនីនេះមិនអាចចូលបានទេ។' : 'This account cannot sign in.', km ? 'សូមទាក់ទងអ្នកគ្រប់គ្រង។' : 'Contact the administrator.'],
    429: [LockKeyhole, 'bg-amber-600', km ? 'ព្យាយាមច្រើនដងពេក' : 'Too many attempts', km ? 'ការចូលពីឧបករណ៍នេះត្រូវបានផ្អាក ១៥ នាទី។' : 'Sign-in from this connection is paused for 15 minutes.', ''],
    other: [MonitorX, 'bg-red-600', km ? 'គណនីរបស់អ្នកបានចូលពីឧបករណ៍ផ្សេង' : 'Signed in on another device',
      km ? 'គណនីមួយប្រើបានតែលើឧបករណ៍មួយប៉ុណ្ណោះ។ មាននរណាម្នាក់ (ឬអ្នកផ្ទាល់) បានចូលពីឧបករណ៍ផ្សេង ដូច្នេះឧបករណ៍នេះត្រូវបានចាកចេញ។' : 'One account works on one device only. Someone (or you) signed in on another device, so this one was signed out.',
      km ? 'បើមិនមែនអ្នកទេ សូមចូលវិញ ហើយប្តូរពាក្យសម្ងាត់ភ្លាម។' : 'If that was not you, sign in again and change your password at once.'],
    503: [Wrench, 'bg-amber-600', km ? 'ប្រព័ន្ធកំពុងថែទាំ' : 'Under maintenance', message || '', km ? 'សូមព្យាយាមម្តងទៀតបន្តិចក្រោយ។' : 'Please try again a little later.'],
    kicked: [MonitorX, 'bg-navy-800', km ? 'ការចូលរបស់អ្នកត្រូវបានបញ្ចប់' : 'Your session ended',
      /another device/i.test(message || '') ? (km ? 'សម័យនេះជារបស់ឧបករណ៍ផ្សេង — គេមិនអាចយកវាទៅប្រើលើឧបករណ៍ផ្សេងបានទេ។ សូមចូលម្តងទៀត។' : 'This session belongs to another device — it cannot be used anywhere else. Please sign in again.')
        : (km ? 'សម័យផុតកំណត់ ឬពាក្យសម្ងាត់ត្រូវបានប្តូរ។ សូមចូលម្តងទៀត។' : 'The session expired or the password was changed. Please sign in again.'),
      km ? 'ការប៉ុនប៉ងនេះត្រូវបានកត់ត្រាក្នុងកំណត់ត្រាសវនកម្ម។' : 'This was recorded in the audit log.'],
  };
  const t = kind ? T[kind] : null;
  const Icon = t?.[0];
  return (
    <AnimatePresence>
      {t && (
        <motion.div className="fixed inset-0 z-[100] grid place-items-center bg-black/50 p-4 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} role="alertdialog" aria-modal="true">
          <motion.div initial={{ scale: 0.85, y: 20 }} animate={{ scale: 1, y: 0, x: [0, -10, 10, -6, 6, 0] }} transition={{ x: { duration: 0.4 } }} exit={{ scale: 0.9 }}
            className="w-full max-w-sm overflow-hidden rounded-3xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className={`${t[1]} flex items-center gap-3 px-5 py-4 text-white`}><Icon className="size-9 shrink-0" /><div className="text-lg font-extrabold">{t[2]}</div></div>
            <div className="space-y-2 p-5 text-sm text-slate-700">
              <p className="font-semibold">{t[3]}</p>
              {(kind === 423 || kind === 429) && seconds > 0 && <LockCountdown seconds={seconds} km={km} />}
              {t[4] && <p className="text-slate-500">{t[4]}</p>}
              {message && ![401, 503, 423, 429, 'other'].includes(kind) && <p className="rounded-lg bg-slate-50 px-3 py-2 font-mono text-xs text-slate-500">{message}</p>}
              <Button className="mt-2 w-full" onClick={onClose} autoFocus>{km ? 'យល់ព្រម' : 'OK'}</Button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
