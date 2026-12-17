// Public application tracking (no login): /apply/track/<private code from the success screen>.
// Shows the four steps, the dated history and a button to get the same updates on Telegram.
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { BellRing, CheckCircle2, Clock3, Eye, Handshake, PartyPopper, RefreshCw, XCircle, KeyRound } from 'lucide-react';
import { api } from '../lib/api.js';
import { useI18n } from '../lib/i18n.jsx';
import { BrandMark } from '../components/brand.jsx';
import LangSwitch from '../components/LangSwitch.jsx';
import { SkillChips } from '../components/SkillPicker.jsx';
import { Button, cx } from '../components/ui.jsx';
import { VerifyBox } from './VerifyDoc.jsx';
import TelegramQr from '../components/TelegramQr.jsx';
import { BAKONG_ID } from '../../shared/khqr.js';
import { Printer, Award, Wallet } from 'lucide-react';

const STEPS = [
  { s: 'NEW', icon: Clock3, km: 'ដាក់ពាក្យ', en: 'Applied' },
  { s: 'REVIEWING', icon: Eye, km: 'HR ពិនិត្យ', en: 'HR review' },
  { s: 'ACCEPTED', icon: Handshake, km: 'ទទួលយក', en: 'Accepted' },
  { s: 'HIRED', icon: PartyPopper, km: 'ចូលធ្វើការ', en: 'Hired' },
];
const LABEL = {
  NEW: ['🕐 បានទទួលពាក្យ — កំពុងរង់ចាំ', '🕐 Received — waiting'],
  REVIEWING: ['👀 HR កំពុងពិនិត្យពាក្យរបស់អ្នក', '👀 HR is reviewing your application'],
  ACCEPTED: ['✅ ទទួលយក — HR នឹងទូរស័ព្ទទៅអ្នក', '✅ Accepted — HR will call you'],
  REJECTED: ['❌ មិនត្រូវបានជ្រើសរើសលើកនេះ', '❌ Not selected this time'],
  HIRED: ['🎉 បានចូលធ្វើការ', '🎉 Hired'],
};
const MSG = {
  NEW: ['ពាក្យរបស់អ្នកបានមកដល់ HR ហើយ។ ជាធម្មតា HR ពិនិត្យក្នុងរយៈពេល ១-៣ ថ្ងៃធ្វើការ។', 'Your application reached HR. They usually look at it within 1-3 working days.'],
  REVIEWING: ['HR កំពុងមើលជំនាញ និងឯកសាររបស់អ្នក។ សូមបើកទូរស័ព្ទ ក្រែងលោ HR ហៅ។', 'HR is looking at your skills and documents. Keep your phone on in case they call.'],
  ACCEPTED: ['អបអរសាទរ! HR នឹងទូរស័ព្ទទៅអ្នកដើម្បីណាត់ថ្ងៃចូលធ្វើការ។ សូមយកអត្តសញ្ញាណប័ណ្ណដើមមកជាមួយ។', 'Congratulations! HR will call you to set your first day. Bring your original ID card.'],
  REJECTED: ['សូមអរគុណដែលចាប់អារម្មណ៍។ អ្នកអាចដាក់ពាក្យម្តងទៀតនៅពេលក្រោយ។', 'Thank you for your interest. You are welcome to apply again later.'],
  HIRED: ['សូមស្វាគមន៍មកកាន់ក្រុមការងារ! អ៊ីមែល និងពាក្យសម្ងាត់សម្រាប់ចូលប្រព័ន្ធ ត្រូវបានផ្ញើតាម Telegram ឬ HR នឹងប្រគល់ជូនផ្ទាល់។ ពេលចូលលើកដំបូង អ្នកត្រូវប្តូរពាក្យសម្ងាត់។', 'Welcome to the team! Your sign-in e-mail and password were sent on Telegram, or HR will give them to you. You will choose a new password at first sign-in.'],
};
const fmt = (d, km) => new Date(d).toLocaleString(km ? 'km-KH' : 'en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export default function ApplyTrack() {
  const { code } = useParams();
  const { lang } = useI18n();
  const km = lang === 'km';
  const [a, setA] = useState(null);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = () => { setBusy(true); api.get(`/apply/track/${encodeURIComponent(code)}`).then((x) => { setA(x); setErr(null); }).catch((e) => setErr(e.message)).finally(() => setBusy(false)); };
  useEffect(load, [code]);
  const [bk, setBk] = useState({ v: '', busy: false, err: null });
  const saveBakong = async () => {
    setBk((s) => ({ ...s, busy: true, err: null }));
    try { await api.post(`/apply/track/${encodeURIComponent(code)}/bakong`, { bakong_id: bk.v.trim() }); setBk({ v: '', busy: false, err: null }); load(); }
    catch (e) { setBk((s) => ({ ...s, busy: false, err: e.message })); }
  };

  const rejected = a?.status === 'REJECTED';
  const at = a ? (a.status === 'HIRED' ? 4 : STEPS.findIndex((x) => x.s === a.status)) : 0;
  const reached = (s) => a?.events?.find((e) => e.status === s);
  const i = km ? 0 : 1;

  return (
    <div className="app-bg min-h-screen pb-10">
      <header className="flex items-center gap-3 px-4 py-4 sm:px-8">
        <Link to="/apply"><BrandMark className="h-10 w-auto" /></Link>
        <div className="min-w-0 flex-1 font-extrabold text-navy-800">{km ? 'តាមដានពាក្យ' : 'Application tracking'}</div>
        <LangSwitch />
      </header>
      <main className="mx-auto max-w-2xl px-4">
        {err ? (
          <div className="glass-card mt-6 rounded-3xl p-8 text-center">
            <XCircle className="mx-auto size-14 text-red-500" />
            <h1 className="mt-3 text-lg font-extrabold text-navy-800">{km ? 'រកមិនឃើញពាក្យនេះទេ' : 'Application not found'}</h1>
            <p className="mt-1 text-sm text-slate-500">{km ? 'សូមពិនិត្យតំណដែលអ្នកបានទទួលបន្ទាប់ពីផ្ញើពាក្យ។' : 'Please check the link you were given after sending your application.'}</p>
            <Link to="/apply" className="mt-4 inline-block font-bold text-blue-600">{km ? 'ដាក់ពាក្យថ្មី →' : 'New application →'}</Link>
          </div>
        ) : !a ? (
          <div className="glass-card mt-6 h-72 animate-pulse rounded-3xl" />
        ) : (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
            <section className="hero-grad overflow-hidden rounded-3xl p-6 text-white shadow-xl">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold uppercase tracking-widest text-amber-300">{km ? 'លេខពាក្យ' : 'Application'} · <span className="font-mono">{a.app_no}</span></div>
                  <h1 className="mt-1 text-2xl font-extrabold">{km ? `សួស្តី ${a.first_name}` : `Hello ${a.first_name}`} 👋</h1>
                  <div className="mt-1 text-sm text-white/80">{km ? 'ដាក់ពាក្យនៅ' : 'Applied'} {fmt(a.created_at, km)}</div>
                </div>
                <Button variant="outline" icon={RefreshCw} loading={busy} onClick={load} className="!bg-white/10 !text-white !ring-white/30">{km ? 'ផ្ទុកឡើងវិញ' : 'Refresh'}</Button>
              </div>
              <div className="mt-4 rounded-2xl bg-white/15 px-4 py-3 text-lg font-extrabold backdrop-blur">{LABEL[a.status]?.[i]}</div>
            </section>

            <section className="glass-card rounded-3xl p-5">
              <ol className="relative grid grid-cols-4">
                <div className="absolute left-[12.5%] right-[12.5%] top-5 h-1 rounded-full bg-slate-200" />
                <motion.div className={cx('absolute left-[12.5%] top-5 h-1 rounded-full', rejected ? 'bg-red-400' : 'bg-gradient-to-r from-amber-400 to-green-500')}
                  initial={{ width: 0 }} animate={{ width: `${Math.min(Math.max(at, rejected ? 1 : 0), 3) * 25}%` }} transition={{ duration: 0.8 }} />
                {STEPS.map((s, k) => {
                  const done = !rejected && (k < at || a.status === 'HIRED');
                  const cur = !rejected && k === at;
                  const bad = rejected && k === Math.max(1, reached('REVIEWING') ? 2 : 1);
                  const ev = reached(s.s);
                  const Icon = bad ? XCircle : done ? CheckCircle2 : s.icon;
                  return (
                    <li key={s.s} className="relative flex flex-col items-center text-center">
                      <span className={cx('grid size-10 place-items-center rounded-2xl transition', bad ? 'bg-red-500 text-white' : done ? 'bg-green-500 text-white' : cur ? 'bg-brand text-navy-900 shadow-lg shadow-amber-500/30 ring-4 ring-amber-200' : 'bg-white text-slate-300 ring-1 ring-slate-200')}>
                        <Icon className="size-5" />
                      </span>
                      <span className={cx('mt-1.5 text-xs font-bold', done || cur ? 'text-navy-800' : bad ? 'text-red-600' : 'text-slate-400')}>{bad ? (km ? 'មិនជ្រើសរើស' : 'Not selected') : km ? s.km : s.en}</span>
                      {ev && !bad && <span className="text-[10px] text-slate-400">{new Date(ev.created_at).toLocaleDateString(km ? 'km-KH' : 'en-GB', { day: '2-digit', month: 'short' })}</span>}
                    </li>
                  );
                })}
              </ol>
              <p className={cx('mt-5 rounded-2xl p-4 text-sm', rejected ? 'bg-red-50 text-red-800' : a.status === 'HIRED' ? 'bg-green-50 text-green-800' : 'bg-blue-50 text-blue-900')}>
                {a.status === 'HIRED' && <KeyRound className="mr-1 inline size-4" />}{MSG[a.status]?.[i]}
              </p>
              {a.status === 'HIRED' && <Link to="/" className="mt-3 inline-flex items-center gap-2 rounded-xl bg-navy-800 px-4 py-2.5 text-sm font-bold text-white">{km ? 'ចូលប្រព័ន្ធ →' : 'Sign in →'}</Link>}
            </section>

            {a.bakong?.asked && !a.bakong.set && (
              <section className="no-print rounded-3xl bg-gradient-to-br from-[#E1232E] to-[#b3121b] p-5 text-white shadow-xl">
                <h2 className="flex items-center gap-2 font-extrabold"><Wallet className="size-5" />{km ? 'បញ្ចូលគណនី Bakong សម្រាប់ទទួលប្រាក់ខែ' : 'Add your Bakong account for your salary'}</h2>
                <p className="mt-1 text-sm text-white/85">{km ? 'ប្រាក់ខែរបស់អ្នកនឹងផ្ទេរតាម Bakong KHQR ដោយផ្ទាល់។ សរសេរគណនី Bakong ដូចជា sok_dara@aclb ឬ sokdara@wing។' : 'Your salary will be sent straight to you by Bakong KHQR. Type your Bakong account, e.g. sok_dara@aclb or sokdara@wing.'}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <input value={bk.v} onChange={(e) => setBk((s) => ({ ...s, v: e.target.value }))} maxLength={53} placeholder="name@bank"
                    className="h-11 min-w-0 flex-1 rounded-xl border-0 bg-white px-3 font-mono text-sm text-slate-800 outline-none ring-2 ring-white/40 focus:ring-white" />
                  <Button loading={bk.busy} disabled={!BAKONG_ID.test(bk.v.trim())} onClick={saveBakong} className="!bg-white !bg-none !text-[#b3121b]">{km ? 'រក្សាទុក' : 'Save'}</Button>
                </div>
                {bk.err && <p className="mt-2 rounded-lg bg-white/15 px-3 py-1.5 text-sm">{bk.err}</p>}
              </section>
            )}
            {a.bakong?.set && (
              <p className="no-print flex items-center gap-2 rounded-2xl bg-green-50 px-4 py-3 text-sm text-green-800 ring-1 ring-green-200"><Wallet className="size-4" />
                {km ? 'គណនី Bakong សម្រាប់ប្រាក់ខែ៖' : 'Bakong account for salary:'} <b className="font-mono">{a.bakong.hint}</b> ✔</p>
            )}

            {a.verification && (
              <section className="print-area glass-card rounded-3xl p-5">
                <div className="flex items-start gap-3">
                  <Award className="size-10 shrink-0 text-amber-500" />
                  <div className="min-w-0 flex-1">
                    <h2 className="font-extrabold text-navy-800">{km ? 'លិខិតបញ្ជាក់ការជាប់សម្ភាសន៍' : 'Interview pass certificate'}</h2>
                    <p className="text-sm text-slate-600">{km ? `បញ្ជាក់ថា ${a.full_name} បានជាប់ការសម្ភាសន៍ការងារ (ពាក្យ ${a.app_no})។ លេខកូដខាងក្រោមចេញដោយស្វ័យប្រវត្តិ — HR ឬនរណាក៏អាចផ្ទៀងផ្ទាត់បាន។` : `This confirms that ${a.full_name} passed the job interview (application ${a.app_no}). The code below was issued automatically — HR or anyone can check it.`}</p>
                  </div>
                  <Button variant="outline" icon={Printer} className="no-print shrink-0" onClick={() => window.print()}>{km ? 'ព្រីន' : 'Print'}</Button>
                </div>
                <VerifyBox docNo={a.verification.doc_no} code={a.verification.code} expires={a.verification.expires_at} km={km} className="mt-4 max-w-sm" />
              </section>
            )}

            <section className="glass-card rounded-3xl p-5">
              <h2 className="mb-3 font-extrabold text-navy-800">{km ? 'ប្រវត្តិ' : 'History'}</h2>
              <ul className="space-y-3 border-l-2 border-slate-200 pl-4">
                {[...a.events].reverse().map((e, k) => (
                  <li key={k} className="relative">
                    <span className={cx('absolute -left-[23px] top-1 size-3 rounded-full ring-4 ring-white', k === 0 ? 'bg-brand' : 'bg-slate-300')} />
                    <div className="text-sm font-semibold text-slate-700">{LABEL[e.status]?.[i] || e.status}</div>
                    <div className="text-xs text-slate-400">{fmt(e.created_at, km)}</div>
                  </li>
                ))}
              </ul>
              {a.skills?.length > 0 && <div className="mt-4 border-t border-slate-100 pt-3"><div className="mb-1 text-xs font-semibold text-slate-500">{km ? 'ជំនាញដែលអ្នកបានជ្រើស' : 'Skills you chose'}</div><SkillChips value={a.skills} /></div>}
            </section>

            <TelegramQr bot={a.bot} start={`t_${code}`} km={km} linked={a.telegram_linked} className="no-print" />
          </motion.div>
        )}
      </main>
    </div>
  );
}
