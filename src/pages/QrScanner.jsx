import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Camera, CameraOff, CheckCircle2, LogIn, LogOut, QrCode, XCircle, Keyboard, UserRound, ImageUp, Flashlight, FlashlightOff, RefreshCcw,
  CalendarCheck, IdCard, ReceiptText, Volume2, VolumeX, History, ChevronRight, Trash2, Sunrise, Sunset, Clock, MapPin, MapPinOff } from 'lucide-react';
import { getPosition, watchPosition } from '../lib/geo.js';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { feedback, setSound, soundOn } from '../lib/feedback.js';
import { Avatar, Badge, Button, Card, Input, PageHeader, cx } from '../components/ui.jsx';

const HKEY = 'rccms.qrHistory';
const loadHistory = () => { try { return JSON.parse(localStorage.getItem(HKEY)) || []; } catch { return []; } };

/** Title of an attendance scan result: morning / afternoon session scans, or the older in / out scans. */
function attTitle(r, km) {
  if (r.half === 'AM') return km ? 'ស្កេនវេនព្រឹកបានជោគជ័យ' : 'Morning scan recorded';
  if (r.half === 'PM') return km ? 'ស្កេនវេនរសៀលបានជោគជ័យ' : 'Afternoon scan recorded';
  return r.action === 'CHECK_IN' ? (km ? 'ចូលធ្វើការបានជោគជ័យ' : 'Checked in') : (km ? 'ចេញពីការងារបានជោគជ័យ' : 'Checked out');
}

export default function QrScanner() {
  const { can, user } = useAuth();
  const { lang } = useI18n();
  const km = lang === 'km';
  const navigate = useNavigate();
  const [running, setRunning] = useState(false);
  const [starting, setStarting] = useState(false);
  const [result, setResult] = useState(null);
  const [manual, setManual] = useState('');
  const [busy, setBusy] = useState(false);
  const [torch, setTorch] = useState(null);   // null = not supported
  const [cams, setCams] = useState([]);
  const [camIdx, setCamIdx] = useState(-1);
  const [hit, setHit] = useState(null);       // 'ok' | 'error' flash on the viewfinder
  const [sound, setSoundState] = useState(soundOn());
  const [history, setHistory] = useState(loadHistory);
  const scannerRef = useRef(null);
  const torchRef = useRef(null);
  const fileRef = useRef(null);
  const lastRef = useRef({ text: '', at: 0 });
  // Attendance needs the phone's location: it is turned on before the camera opens and sent with every scan.
  const needGeo = !!user?.employeeId;
  const posRef = useRef(null);
  const [geo, setGeo] = useState({ state: 'idle', pos: null }); // idle | asking | ok | denied | error
  const geoMsg = (code) => code === 'DENIED'
    ? (km ? 'ទីតាំងត្រូវបានបិទ។ សូមបើក Location/GPS ក្នុងទូរស័ព្ទ ហើយអនុញ្ញាតឲ្យ browser ប្រើទីតាំង (ចុចរូបសោរ 🔒 ក្បែរអាសយដ្ឋាន → Location → Allow) រួចសាកម្តងទៀត។'
      : 'Location is blocked. Turn on Location/GPS on the phone and allow this site to use it (tap the 🔒 next to the address → Location → Allow), then try again.')
    : (km ? 'រកទីតាំងមិនឃើញ — សូមបើក GPS ហើយនៅទីវាល រួចសាកម្តងទៀត។' : 'Could not get your location — turn on GPS, step outside and try again.');
  const ensureGeo = async () => {
    setGeo((g) => ({ ...g, state: 'asking' }));
    try { const p = await getPosition({ timeout: 15000 }); posRef.current = { ...p, at: Date.now() }; setGeo({ state: 'ok', pos: p }); return p; }
    catch (e) { setGeo({ state: e.code === 'DENIED' ? 'denied' : 'error', pos: null }); throw Object.assign(new Error(geoMsg(e.code)), { geo: true }); }
  };
  useEffect(() => {
    if (!running || !needGeo) return undefined;
    return watchPosition((p) => { posRef.current = p; setGeo({ state: 'ok', pos: p }); }, () => {});
  }, [running, needGeo]); // eslint-disable-line react-hooks/exhaustive-deps

  const remember = (item) => setHistory((h) => {
    const next = [{ ...item, at: Date.now() }, ...h].slice(0, 8);
    localStorage.setItem(HKEY, JSON.stringify(next));
    return next;
  });
  const flash = (kind) => { setHit(kind); feedback(kind); setTimeout(() => setHit(null), 900); };

  const handle = async (text) => {
    const now = Date.now();
    if (busy || (text === lastRef.current.text && now - lastRef.current.at < 4000)) return;
    lastRef.current = { text, at: now };
    setBusy(true);
    try {
      const cardToken = (/\/verify-card\/([A-Za-z0-9_-]{16,})/.exec(text) || [])[1];
      if (text.startsWith('RCCMS:ATT:')) {
        let p = posRef.current;
        if (!p || Date.now() - (p.at || 0) > 60000) p = await ensureGeo().then((x) => ({ ...x, at: Date.now() })).catch(() => null);
        const r = await api.post('/attendance/scan', { payload: text, ...(p ? { lat: p.lat, lng: p.lng, accuracy: p.acc } : {}) });
        setResult({ ok: true, kind: 'att', ...r });
        flash('ok');
        remember({ kind: 'att', title: attTitle(r, km), sub: `${r.project || ''} · ${r.time || ''}` });
      } else if (cardToken && !can('employees')) {
        // Printed ID card scanned by someone without employee access: show the public check.
        await stop();
        navigate(`/verify-card/${cardToken}`);
        return;
      } else if (text.startsWith('RCCMS:EMP:') || cardToken) {
        if (!can('employees')) throw new Error(km ? 'អ្នកមិនមានសិទ្ធិមើលព័ត៌មានបុគ្គលិក' : 'You are not allowed to look up employees');
        const token = cardToken || text.slice(10);
        const e = await api.get(`/employees/by-qr/${encodeURIComponent(token)}`);
        setResult({ ok: true, kind: 'emp', employee: e });
        flash('ok');
        remember({ kind: 'emp', title: e.name_km || e.name_en, sub: `${e.emp_code} · ${e.position_name || ''}`, id: e.id });
      } else if (/\/verify\/[A-Za-z0-9_-]{20,}/.test(text)) {
        await stop();
        feedback('ok');
        navigate(`/verify/${text.split('/verify/')[1].split(/[?#]/)[0]}`);
        return;
      } else {
        throw new Error(km ? 'នេះមិនមែនជា QR របស់ RCCMS ទេ' : 'This is not an RCCMS QR code');
      }
    } catch (e) {
      if (e.code === 'LOCATION_REQUIRED') { setResult({ ok: false, geo: true, message: geoMsg('DENIED') }); flash('error'); return; }
      if (e.code === 'TOO_FAR' && km) { const m = /about ([\d.]+ k?m)/.exec(e.message); e.message = `អ្នកនៅឆ្ងាយពីការដ្ឋានប្រហែល ${m ? m[1] : ''} — ស្កេនវត្តមានបានតែនៅការដ្ឋានប៉ុណ្ណោះ`; }
      setResult({ ok: false, message: e.message });
      flash('error');
    } finally { setBusy(false); }
  };

  const startWith = async (cameraConfig) => {
    setResult(null); setStarting(true);
    const { Html5Qrcode } = await import('html5-qrcode');
    const s = new Html5Qrcode('qr-reader', { verbose: false });
    scannerRef.current = s;
    try {
      await s.start(cameraConfig, { fps: 12, aspectRatio: 1 }, (text) => handle(text), () => {});
      setRunning(true);
      try {
        const t = s.getRunningTrackCameraCapabilities().torchFeature();
        torchRef.current = t;
        setTorch(t.isSupported() ? false : null);
      } catch { setTorch(null); }
      if (!cams.length) Html5Qrcode.getCameras().then(setCams).catch(() => {});
    } catch (e) {
      setResult({ ok: false, message: (km ? 'មិនអាចបើកកាមេរ៉ា: ' : 'Cannot open camera: ') + (e?.message || e) + (location.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(location.hostname) ? (km ? ' (កាមេរ៉ាត្រូវការ HTTPS — សូមប្រើ «ស្កេនពីរូបភាព»)' : ' (the camera needs HTTPS — use “Scan from image”)') : '') });
      feedback('error');
    } finally { setStarting(false); }
  };
  const start = async () => {
    if (needGeo) {
      setResult(null); setStarting(true);
      try { await ensureGeo(); } catch (e) { setStarting(false); setResult({ ok: false, geo: true, message: e.message }); feedback('error'); return; }
    }
    return startWith({ facingMode: 'environment' });
  };
  const stop = async () => { try { await scannerRef.current?.stop(); scannerRef.current?.clear(); } catch { /* already stopped */ } setRunning(false); setTorch(null); };
  const switchCam = async () => {
    if (cams.length < 2) return;
    const next = (camIdx + 1) % cams.length;
    setCamIdx(next);
    await stop();
    startWith({ deviceId: { exact: cams[next].id } });
  };
  const toggleTorch = async () => { try { await torchRef.current.apply(!torch); setTorch(!torch); } catch { setTorch(null); } };
  useEffect(() => () => { stop(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const scanImage = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    const { Html5Qrcode } = await import('html5-qrcode');
    const reader = new Html5Qrcode('qr-file-reader', { verbose: false });
    try {
      const text = await reader.scanFile(f, false);
      lastRef.current = { text: '', at: 0 };
      await handle(text);
    } catch {
      setResult({ ok: false, message: km ? 'រកមិនឃើញ QR ក្នុងរូបនេះទេ — សូមថតឱ្យច្បាស់ និងជិតជាងនេះ' : 'No QR code found in this image — try a sharper, closer photo' });
      flash('error');
    } finally { try { reader.clear(); } catch { /* nothing to clear */ } }
  };

  const KINDS = [
    { icon: CalendarCheck, tone: 'from-navy-600 to-navy-900 !text-brand', t: km ? 'វត្តមាន' : 'Attendance', d: km ? 'QR នៅការដ្ឋាន → ស្កេនម្តងពេលព្រឹក ម្តងពេលរសៀល' : 'Site QR → one scan in the morning, one in the afternoon' },
    { icon: IdCard, tone: 'from-amber-300 to-brand !text-navy-900', t: km ? 'កាតបុគ្គលិក' : 'Employee card', d: km ? 'ស្គាល់បុគ្គលិក និងពិនិត្យកាតពិត' : 'Identify staff, check the card is genuine' },
    { icon: ReceiptText, tone: 'from-navy-600 to-navy-900 !text-brand', t: km ? 'បង្កាន់ដៃប្រាក់ខែ' : 'Payslip', d: km ? 'ផ្ទៀងផ្ទាត់ថាបង្កាន់ដៃពិត' : 'Verify a printed payslip' },
  ];
  const H_ICON = { att: CalendarCheck, emp: UserRound };

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader icon={QrCode} title={km ? 'ស្កេន QR' : 'QR Scanner'} subtitle={km ? 'វត្តមាន • កាតបុគ្គលិក • ផ្ទៀងផ្ទាត់បង្កាន់ដៃប្រាក់ខែ' : 'Attendance • Employee card • Payslip verification'}
        actions={<button onClick={() => { setSound(!sound); setSoundState(!sound); }} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-600 shadow-sm" aria-label="Sound">
          {sound ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}{sound ? (km ? 'សំឡេងបើក' : 'Sound on') : (km ? 'សំឡេងបិទ' : 'Sound off')}</button>} />

      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <Card className="!p-4 sm:!p-5">
          {/* viewfinder */}
          <div className="qr-stage relative mx-auto aspect-square w-full max-w-md overflow-hidden rounded-[28px] shadow-2xl ring-1 ring-black/10">
            <div id="qr-reader" className="absolute inset-0 [&_video]:!h-full [&_video]:!w-full [&_video]:object-cover [&_img]:hidden" />
            {needGeo && geo.state !== 'idle' && (
              <div className={cx('absolute left-3 top-3 z-10 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold shadow-lg backdrop-blur-md',
                geo.state === 'ok' ? 'bg-emerald-500/85 text-white' : geo.state === 'asking' ? 'bg-white/80 text-slate-700' : 'bg-red-500/90 text-white')}>
                {geo.state === 'ok' || geo.state === 'asking' ? <MapPin className="size-3.5" /> : <MapPinOff className="size-3.5" />}
                {geo.state === 'ok' ? `${km ? 'ទីតាំងបើក' : 'Location on'} · ±${geo.pos?.acc ?? '?'} m` : geo.state === 'asking' ? (km ? 'កំពុងរកទីតាំង…' : 'Finding location…') : (km ? 'ទីតាំងបិទ' : 'Location off')}
              </div>
            )}
            {!running && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-6 p-6 text-center text-white">
                <div className="relative grid size-28 place-items-center">
                  <span className="qr-ring" /><span className="qr-ring [animation-delay:1.1s]" />
                  <motion.div animate={{ rotate: [0, -4, 4, 0] }} transition={{ repeat: Infinity, duration: 4 }} className="grid size-24 place-items-center rounded-[26px] bg-gradient-to-br from-yellow-300 to-amber-500 text-navy-900 shadow-[0_10px_40px_rgba(255,196,0,.45)]">
                    <QrCode className="size-12" />
                  </motion.div>
                </div>
                <div>
                  <div className="font-display text-xl font-bold">{km ? 'រួចរាល់សម្រាប់ស្កេន' : 'Ready to scan'}</div>
                  <p className="mt-1 text-sm text-white/65">{km ? 'ដាក់ QR ឱ្យនៅកណ្តាលស៊ុម ចម្ងាយប្រហែល ២០ សង់ទីម៉ែត្រ' : 'Hold the QR in the middle, about 20 cm away'}</p>
                  {needGeo && <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs text-amber-200"><MapPin className="size-3.5" />{km ? 'ត្រូវបើកទីតាំង (GPS) មុនពេលស្កេនវត្តមាន' : 'Location (GPS) must be on to scan attendance'}</p>}
                </div>
                <Button size="lg" icon={Camera} loading={starting} onClick={start} className="shadow-[0_8px_30px_rgba(255,196,0,.35)]">{needGeo ? (km ? 'បើកទីតាំង និងកាមេរ៉ា' : 'Turn on location & camera') : (km ? 'បើកកាមេរ៉ា' : 'Start scanning')}</Button>
              </div>
            )}
            {running && (
              <>
                <div className="pointer-events-none absolute inset-[14%] rounded-3xl shadow-[0_0_0_200vmax_rgba(0,0,0,.45)]">
                  {['tl', 'tr', 'bl', 'br'].map((c) => <span key={c} className={`cam-corner ${c}`} />)}
                  <div className="cam-laser" />
                </div>
                <div className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-3 bg-gradient-to-t from-black/70 to-transparent p-4 pt-10">
                  <RoundBtn onClick={toggleTorch} disabled={torch === null} label="Torch">{torch ? <Flashlight className="size-5 text-brand" /> : <FlashlightOff className="size-5" />}</RoundBtn>
                  <button onClick={stop} className="inline-flex items-center gap-2 rounded-full bg-white/15 px-5 py-3 text-sm font-bold text-white ring-1 ring-white/25 backdrop-blur-md hover:bg-white/25"><CameraOff className="size-4" />{km ? 'បិទ' : 'Stop'}</button>
                  <RoundBtn onClick={switchCam} disabled={cams.length < 2} label="Switch camera"><RefreshCcw className="size-5" /></RoundBtn>
                </div>
              </>
            )}
            <AnimatePresence>
              {hit && (
                <motion.div className={cx('pointer-events-none absolute inset-0 grid place-items-center', hit === 'ok' ? 'bg-green-500/35' : 'bg-red-500/35')} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                  <motion.div initial={{ scale: 0.3 }} animate={{ scale: [0.3, 1.15, 1] }} className={cx('grid size-24 place-items-center rounded-full text-white shadow-2xl', hit === 'ok' ? 'bg-green-500' : 'bg-red-500')}>
                    {hit === 'ok' ? <CheckCircle2 className="size-14" /> : <XCircle className="size-14" />}
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          <div id="qr-file-reader" className="hidden" />

          <div className="mx-auto mt-4 grid max-w-md grid-cols-2 gap-2">
            <Button variant="outline" icon={ImageUp} onClick={() => fileRef.current?.click()}>{km ? 'ស្កេនពីរូបភាព' : 'Scan from image'}</Button>
            <Button variant="outline" icon={Keyboard} onClick={() => document.getElementById('qr-manual')?.focus()}>{km ? 'វាយកូដ' : 'Type the code'}</Button>
          </div>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={scanImage} />

          <AnimatePresence mode="wait">
            {result && (
              <motion.div key={JSON.stringify(result).slice(0, 200)} initial={{ opacity: 0, y: 12, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0 }}
                className={cx('mx-auto mt-5 max-w-md overflow-hidden rounded-2xl ring-1', result.ok ? 'bg-green-50 ring-green-200' : 'bg-red-50 ring-red-200')}>
                <div className={cx('h-1.5', result.ok ? 'bg-gradient-to-r from-green-400 to-emerald-600' : 'bg-gradient-to-r from-red-400 to-rose-600')} />
                <div className="p-5">
                  {!result.ok && <div className="flex items-start gap-3 text-red-700"><XCircle className="size-6 shrink-0" /><p className="font-semibold">{result.message}</p></div>}
                  {result.ok && result.kind === 'att' && (
                    <div className="flex items-center gap-4">
                      <motion.div initial={{ scale: 0 }} animate={{ scale: 1, rotate: [0, -10, 10, 0] }} className="grid size-14 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-green-400 to-emerald-600 text-white shadow-lg">
                        {result.half === 'PM' ? <Sunset className="size-7" /> : result.half === 'AM' ? <Sunrise className="size-7" /> : result.action === 'CHECK_IN' ? <LogIn className="size-7" /> : <LogOut className="size-7" />}
                      </motion.div>
                      <div className="min-w-0">
                        <div className="font-display text-lg font-extrabold text-green-800">{attTitle(result, km)} · {result.time}</div>
                        <div className="text-sm text-green-700">{result.project}{result.hours != null && ` · ${result.hours} h`}</div>
                        {result.half && (
                          <div className="mt-2 flex gap-1.5">
                            {[['AM', result.morning, km ? 'ព្រឹក' : 'Morning'], ['PM', result.afternoon, km ? 'រសៀល' : 'Afternoon']].map(([k, done, l]) => (
                              <span key={k} className={cx('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold', done ? 'bg-green-600 text-white' : 'bg-white text-slate-400 ring-1 ring-slate-200')}>
                                {done ? <CheckCircle2 className="size-3.5" /> : <Clock className="size-3.5" />}{l}
                              </span>
                            ))}
                          </div>
                        )}
                        {result.late && <Badge tone="amber" className="mt-1">{km ? 'មកយឺត' : 'Late arrival'}</Badge>}
                        {result.early && <Badge tone="amber" className="mt-1">{km ? 'ចេញមុនម៉ោង' : 'Early departure'}</Badge>}
                      </div>
                    </div>
                  )}
                  {result.ok && result.kind === 'emp' && (
                    <button onClick={() => navigate(`/employees/${result.employee.id}`)} className="flex w-full items-center gap-4 text-left">
                      <Avatar name={result.employee.name_en} src={result.employee.card_photo} size={60} />
                      <div className="min-w-0 flex-1"><div className="font-display flex items-center gap-2 text-lg font-extrabold text-navy-800"><CheckCircle2 className="size-5 shrink-0 text-green-600" /><span className="truncate">{result.employee.name_km}</span></div>
                        <div className="truncate text-sm text-slate-600">{result.employee.name_en} · {result.employee.emp_code}</div>
                        <div className="flex items-center gap-2 text-xs text-slate-500">{result.employee.position_name}<Badge status={result.employee.status} /></div></div>
                      <ChevronRight className="size-5 text-slate-400" />
                    </button>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <form className="mx-auto mt-5 flex max-w-md gap-2 border-t border-slate-100 pt-4" onSubmit={(e) => { e.preventDefault(); if (manual.trim()) { lastRef.current = { text: '', at: 0 }; handle(manual.trim()); } }}>
            <div className="relative flex-1"><Keyboard className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
              <Input id="qr-manual" className="pl-9" placeholder={km ? 'ឬបិទភ្ជាប់កូដ QR នៅទីនេះ' : 'Or paste a QR code value'} value={manual} onChange={(e) => setManual(e.target.value)} /></div>
            <Button type="submit" variant="navy" loading={busy}>OK</Button>
          </form>
        </Card>

        <div className="space-y-5">
          <Card title={km ? 'អាចស្កេនអ្វីខ្លះ?' : 'What can I scan?'} icon={QrCode}>
            <div className="space-y-2.5">
              {KINDS.map(({ icon: I, tone, t, d }, i) => (
                <motion.div key={t} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.08 * i }} className="flex items-center gap-3 rounded-2xl bg-slate-50 p-3">
                  <div className={`grid size-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-white shadow ${tone}`}><I className="size-5" /></div>
                  <div className="min-w-0"><div className="font-semibold text-navy-800">{t}</div><div className="text-xs text-slate-500">{d}</div></div>
                </motion.div>
              ))}
            </div>
          </Card>
          <Card title={km ? 'ស្កេនថ្មីៗ' : 'Recent scans'} icon={History}
            action={history.length > 0 && <button onClick={() => { setHistory([]); localStorage.removeItem(HKEY); }} className="text-slate-400 hover:text-red-600" aria-label="Clear"><Trash2 className="size-4" /></button>}>
            {!history.length ? <p className="py-6 text-center text-sm text-slate-400">{km ? 'មិនទាន់មានការស្កេននៅលើឧបករណ៍នេះ' : 'No scans on this device yet'}</p> : (
              <ul className="space-y-1">
                {history.map((h) => {
                  const I = H_ICON[h.kind] || QrCode;
                  return (
                    <li key={h.at}>
                      <button disabled={!h.id} onClick={() => navigate(`/employees/${h.id}`)} className="flex w-full items-center gap-3 rounded-xl p-2 text-left enabled:hover:bg-slate-50">
                        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-green-50 text-green-600"><I className="size-4" /></span>
                        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-navy-800">{h.title}</span><span className="block truncate text-[11px] text-slate-500">{h.sub}</span></span>
                        <span className="shrink-0 text-[11px] text-slate-400">{new Date(h.at).toLocaleTimeString(km ? 'km-KH' : 'en-GB', { hour: '2-digit', minute: '2-digit' })}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

function RoundBtn({ children, onClick, disabled, label }) {
  return (
    <button onClick={onClick} disabled={disabled} aria-label={label}
      className="grid size-12 place-items-center rounded-full bg-white/15 text-white ring-1 ring-white/25 backdrop-blur-md transition hover:bg-white/25 disabled:opacity-30">{children}</button>
  );
}
