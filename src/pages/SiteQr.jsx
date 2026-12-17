import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowLeft, Maximize2, ShieldCheck, Sunrise, Sunset, Moon, Clock, Settings2, Users } from 'lucide-react';
import { api } from '../lib/api.js';
import { useI18n } from '../lib/i18n.jsx';
import { RoadAnimation, BrandQR } from '../components/brand.jsx';
import { cx } from '../components/ui.jsx';

const toMin = (t) => { const [h, m] = String(t || '0:0').split(':').map(Number); return h * 60 + m; };
const addMin = (t, n) => { const m = Math.max(0, toMin(t) + n); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };

/**
 * Full-screen rotating worksite QR for a tablet at the site entrance.
 * With ?session=<id> (opened from Attendance → "Open attendance QR") it shows today's morning / afternoon times,
 * which half is open now, and live scan counts.
 */
export default function SiteQr() {
  const { projectId } = useParams();
  const [params] = useSearchParams();
  const sessionId = params.get('session');
  const navigate = useNavigate();
  const { lang } = useI18n();
  const km = lang === 'km';
  const [tok, setTok] = useState(null);
  const busyRef = useRef(false);
  const [left, setLeft] = useState(0);
  const [error, setError] = useState(null);
  const [now, setNow] = useState(new Date());
  const [live, setLive] = useState(null);

  const fetchToken = useCallback(async () => {
    try { const r = await api.post('/attendance/qr-token', { project_id: projectId, session_id: sessionId || null }); setTok(r); setError(null); }
    catch (e) { setError(e.message); }
  }, [projectId, sessionId]);
  const fetchLive = useCallback(async () => {
    if (!sessionId) return;
    try { setLive(await api.get(`/attendance/sessions/${sessionId}/live`)); } catch { /* the QR keeps working; counts refresh on the next tick */ }
  }, [sessionId]);

  useEffect(() => { fetchToken(); fetchLive(); }, [fetchToken, fetchLive]);
  useEffect(() => { const h = setInterval(fetchLive, 8000); return () => clearInterval(h); }, [fetchLive]);
  useEffect(() => {
    const h = setInterval(() => {
      setNow(new Date());
      if (!tok) return;
      // A new code exactly every N seconds (Settings → Site QR rotation); the old one still works for its grace seconds.
      const s = Math.max(0, Math.ceil((new Date(tok.expires_at) - Date.now()) / 1000) - (tok.grace || 0));
      setLeft(s);
      if (s <= (tok.grace ? 0 : 3) && !busyRef.current) { busyRef.current = true; fetchToken().finally(() => { busyRef.current = false; }); }
    }, 1000);
    return () => clearInterval(h);
  }, [tok, fetchToken]);

  const sess = live?.session || tok?.session;
  const cur = live?.current;
  const closed = cur?.error === 'CLOSED' || cur?.error === 'OTHER_DAY';
  const early = cur?.error === 'EARLY';
  const pct = tok ? (left / tok.ttl) * 100 : 0;
  const clock = now.toLocaleTimeString('en-GB', { timeZone: 'Asia/Phnom_Penh', hour: '2-digit', minute: '2-digit', second: '2-digit' });

  return (
    <div className="nav-dark flex min-h-screen flex-col bg-gradient-to-br from-navy-900 via-navy-800 to-navy-950 text-white">
      <div className="flex items-center justify-between p-4">
        <button onClick={() => navigate('/attendance')} className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-300 hover:bg-white/10"><ArrowLeft className="size-4" />{km ? 'ត្រឡប់' : 'Back'}</button>
        <div className="flex items-center gap-1">
          {sessionId && <button onClick={() => navigate('/attendance?openqr=' + projectId)} className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-300 hover:bg-white/10"><Settings2 className="size-4" />{km ? 'ប្តូរម៉ោង' : 'Change times'}</button>}
          <button onClick={() => document.documentElement.requestFullscreen?.()} className="rounded-lg p-2 text-slate-300 hover:bg-white/10" aria-label="Full screen"><Maximize2 className="size-5" /></button>
        </div>
      </div>

      <div className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-8 p-4 sm:p-6 lg:grid-cols-[1fr_360px]">
        <div className="flex flex-col items-center gap-5 text-center">
          <div className="flex flex-col items-center gap-1"><img src="/brand/logo-full.png" alt="RCCMS" className="h-14 w-auto drop-shadow-xl sm:h-16" /><div className="text-sm font-semibold tracking-wide text-slate-300">{km ? 'វត្តមានការដ្ឋាន' : 'Site attendance'}</div></div>
          {error ? <p className="rounded-xl bg-red-500/20 px-4 py-3 text-red-200">{error}</p> : tok && (
            <>
              <div>
                <div className="font-display text-2xl font-bold text-brand">{tok.project.name}</div>
                <div className="text-slate-400">{tok.project.code}</div>
              </div>
              <div className="relative">
                <motion.div key={tok.payload} initial={{ scale: 0.92, opacity: 0, rotateY: 90 }} animate={{ scale: 1, opacity: 1, rotateY: 0 }} transition={{ duration: 0.5 }}
                  className={cx('rounded-3xl bg-white p-5 shadow-2xl shadow-black/40 transition', closed && 'opacity-20 blur-sm')}>
                  <BrandQR value={tok.payload} size={Math.min(340, window.innerWidth - 110)} />
                </motion.div>
                {closed && (
                  <div className="absolute inset-0 grid place-items-center">
                    <div className="rounded-2xl bg-navy-950/90 px-6 py-4 ring-1 ring-white/15"><Moon className="mx-auto mb-1 size-8 text-brand" />
                      <div className="font-bold">{km ? 'ការស្កេនថ្ងៃនេះបានបិទ' : 'Scanning is closed for today'}</div>
                      {sess && <div className="text-sm text-slate-400">{km ? `បានបិទម៉ោង ${sess.pm_end}` : `Closed at ${sess.pm_end}`}</div>}</div>
                  </div>
                )}
              </div>
              <div className="w-72">
                <div className="h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-brand transition-all duration-1000 ease-linear" style={{ width: `${pct}%` }} /></div>
                <div className="mt-2 text-sm text-slate-400">{km ? `ប្តូរថ្មីក្នុង ${left} វិនាទី` : `New code in ${left}s`}</div>
              </div>
              <div className="font-display text-5xl font-black tabular-nums">{clock}</div>
              <p className="max-w-md text-base text-slate-200">{sessionId
                ? (km ? 'បើកកម្មវិធី RCCMS → ស្កេន QR។ ស្កេនម្តងពេលព្រឹក និងម្តងពេលរសៀល។' : 'Open RCCMS → QR Scanner. Scan once in the morning and once in the afternoon.')
                : (km ? 'បើកកម្មវិធី RCCMS → ស្កេន QR ដើម្បីចូល ឬចេញពីការងារ' : 'Open RCCMS → QR Scanner to check in or out')}</p>
              <div className="flex items-center gap-2 text-xs text-slate-400"><ShieldCheck className="size-4 text-green-400" />{km ? 'កូដសុវត្ថិភាព ផុតកំណត់ស្វ័យប្រវត្តិ ម៉ោងយកពី server' : 'Auto-expiring code, timed by the server'}</div>
            </>
          )}
        </div>

        {sess && (
          <div className="space-y-3">
            {[['AM', Sunrise, km ? 'វេនព្រឹក' : 'Morning', sess.am_start, sess.am_end, live?.counts.am, live?.counts.am_late],
              ['PM', Sunset, km ? 'វេនរសៀល' : 'Afternoon', sess.pm_start, sess.pm_end, live?.counts.pm, live?.counts.pm_late]].map(([k, I, title, a, b, n, late]) => {
              const on = cur?.half === k;
              return (
                <div key={k} className={cx('rounded-2xl p-4 ring-1 transition', on ? 'half-active bg-white/10 ring-brand' : 'bg-white/5 ring-white/10')}>
                  <div className="flex items-center gap-3">
                    <span className={cx('grid size-11 place-items-center rounded-xl', on ? 'bg-brand text-navy-900' : 'bg-white/10 text-slate-300')}><I className="size-6" /></span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 font-bold">{title}{on && <span className="rounded-full bg-green-500 px-2 py-0.5 text-[10px] font-bold uppercase text-white">{km ? 'កំពុងបើក' : 'Open now'}</span>}</div>
                      <div className="text-sm tabular-nums text-slate-300">{a} – {b}</div>
                    </div>
                    <div className="text-right"><div className="font-display text-3xl font-black tabular-nums">{n ?? '–'}</div><div className="text-[11px] text-slate-400">{km ? 'បានស្កេន' : 'scanned'}</div></div>
                  </div>
                  <div className="mt-2 flex items-center justify-between text-xs text-slate-400">
                    <span className="flex items-center gap-1"><Clock className="size-3.5" />{km ? `យឺតក្រោយ ${addMin(a, Number(sess.grace_minutes))}` : `Late after ${addMin(a, Number(sess.grace_minutes))}`}</span>
                    {late > 0 && <span className="font-semibold text-amber-300">{late} {km ? 'នាក់យឺត' : 'late'}</span>}
                  </div>
                </div>
              );
            })}
            {early && <div className="rounded-xl bg-white/5 px-4 py-3 text-sm text-slate-300 ring-1 ring-white/10">{km ? `ការស្កេននឹងបើកម៉ោង ${addMin(sess.am_start, -120)}` : `Scanning opens at ${addMin(sess.am_start, -120)}`}</div>}
            <div className="rounded-2xl bg-white/5 p-4 ring-1 ring-white/10">
              <div className="mb-2 flex items-center gap-2 text-sm font-bold"><Users className="size-4 text-brand" />{km ? 'ស្កេនចុងក្រោយ' : 'Latest scans'}</div>
              <ul className="space-y-1.5">
                <AnimatePresence initial={false}>
                  {(live?.recent || []).map((x) => (
                    <motion.li key={`${x.emp_code}-${x.half}`} layout initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} className="flex items-center gap-2 text-sm">
                      <span className={cx('rounded px-1.5 text-[10px] font-bold', x.half === 'AM' ? 'bg-brand text-navy-900' : 'bg-white/20 text-white')}>{x.half === 'AM' ? (km ? 'ព្រឹក' : 'AM') : (km ? 'រសៀល' : 'PM')}</span>
                      <span className="min-w-0 flex-1 truncate">{km ? x.name_km || x.name_en : x.name_en}</span>
                      <span className={cx('tabular-nums', x.is_late === 'Y' ? 'text-amber-300' : 'text-slate-400')}>{x.at}</span>
                    </motion.li>
                  ))}
                </AnimatePresence>
                {live && !live.recent.length && <li className="text-sm text-slate-500">{km ? 'មិនទាន់មាននរណាស្កេន' : 'No scans yet'}</li>}
              </ul>
            </div>
          </div>
        )}
      </div>
      <RoadAnimation />
    </div>
  );
}
