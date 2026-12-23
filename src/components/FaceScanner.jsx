// Live face camera, styled like an iPhone Face ID scan: a round preview with a ring that fills as the capture
// progresses, hands-free auto-capture, and a clear "recognized / not recognized" verdict overlay.
// Used by both Face Login (one capture) and Face enrollment (a few captures while you slowly turn your head).
// The parent owns the samples; this component only reads faces and reports them through onCapture.
import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ScanFace, CameraOff, Loader2, CheckCircle2, XCircle } from 'lucide-react';
import { readFace, faceUsable, getHuman, isHumanReady } from '../lib/face.js';
import { Button, Modal } from './ui.jsx';

const COOLDOWN = 350;   // ms between auto-captures — just look at the camera, no turning needed

export default function FaceScanner({ open, km, title, subtitle, needed = 1, progress = 0, busy, verdict, verdictText, onCapture, onClose }) {
  const video = useRef(null);
  const stream = useRef(null);
  const loop = useRef(null);
  const latest = useRef(null);
  const lastShot = useRef(0);
  const busyRef = useRef(false), verdictRef = useRef(null), progRef = useRef(0);
  const captureRef = useRef(onCapture);
  const [phase, setPhase] = useState('loading'); // loading | ready | nocam
  const [hint, setHint] = useState('start');
  const [ok, setOk] = useState(false);
  useEffect(() => { busyRef.current = !!busy; }, [busy]);
  useEffect(() => { verdictRef.current = verdict || null; }, [verdict]);
  useEffect(() => { progRef.current = progress; }, [progress]);
  // Always call the latest onCapture: the scan loop is started once (effect [open]) and would otherwise keep
  // calling the first render's onCapture, whose `samples` is always [] — that froze enrollment at 1/3.
  useEffect(() => { captureRef.current = onCapture; }, [onCapture]);

  const stop = () => {
    if (loop.current) { clearTimeout(loop.current); loop.current = null; }
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  };

  useEffect(() => {
    if (!open) return undefined;
    let dead = false;
    (async () => {
      // Start downloading/warming the face model at the same time as the camera prompt,
      // instead of only after the camera is open.
      const engine = getHuman();
      engine.catch(() => {});
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('no camera');
        stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
        if (dead) { stop(); return; }
        const v = video.current;
        if (v) { v.srcObject = stream.current; await v.play().catch(() => {}); }
        await engine;
        if (dead) { stop(); return; }
        setPhase('ready');
        lastShot.current = Date.now();
        // A self-scheduling loop (not setInterval) so face reads never overlap — overlapping reads were
        // stalling the capture at 1/3. Each read is awaited, then the next is scheduled after a short gap.
        const tick = async () => {
          if (dead) return;
          const vid = video.current;
          if (vid && vid.videoWidth && !busyRef.current && !verdictRef.current && progRef.current < needed) {
            try {
              const r = await readFace(vid);
              if (r.error === 'many-faces') { setHint('many'); setOk(false); latest.current = null; }
              else if (r.error) { setHint('noface'); setOk(false); latest.current = null; }
              else if (!faceUsable(r)) { setHint('weak'); setOk(false); latest.current = null; }
              else {
                latest.current = r; setHint('ok'); setOk(true);
                const now = Date.now();
                if (now - lastShot.current > COOLDOWN) { lastShot.current = now; captureRef.current(r); }
              }
            } catch { /* keep trying */ }
          } else if (progRef.current >= needed) { setHint('done'); setOk(true); }
          if (!dead) loop.current = setTimeout(tick, 100);
        };
        tick();
      } catch { setPhase('nocam'); }
    })();
    return () => { dead = true; stop(); };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => stop, []);

  const pct = Math.max(0, Math.min(1, needed ? progress / needed : 0));
  const scanning = phase === 'ready' && !verdict && progress < needed;
  const HINTS = {
    start: km ? 'កំពុងរៀបចំ…' : 'Getting ready…',
    noface: km ? 'តម្រង់មុខឲ្យចំ' : 'Center your face',
    many: km ? 'ឲ្យមានតែមុខមួយ' : 'Only one face',
    weak: km ? 'ចូលមកជិត + បន្ថែមពន្លឺ' : 'Come closer + more light',
    ok: needed > 1 ? (km ? 'កុំកម្រើក កំពុងថត…' : 'Hold still — capturing…') : (km ? 'កំពុងអានមុខ…' : 'Reading your face…'),
    done: km ? 'បានហើយ!' : 'Done!',
  };

  return (
    <Modal open={open} onClose={() => { stop(); onClose(); }} size="sm" title={title || (km ? 'ចូលដោយមុខ' : 'Face Login')}>
      <div className="space-y-4">
        {subtitle && <p className="text-center text-sm text-slate-600">{subtitle}</p>}
        <div className="relative mx-auto size-60 sm:size-64">
          {/* track ring */}
          <div className="absolute inset-0 rounded-full" style={{ background: 'conic-gradient(rgba(148,163,184,0.25) 0deg 360deg)' }} />
          {/* progress fill */}
          <div className="absolute inset-0 rounded-full transition-all duration-500" style={{ background: `conic-gradient(#34d399 ${pct * 360}deg, transparent 0deg)` }} />
          {/* scanning sweep */}
          {scanning && <div className="absolute inset-0 animate-spin rounded-full" style={{ animationDuration: '1.5s', background: 'conic-gradient(transparent 280deg, #f59e0b 355deg, transparent 360deg)' }} />}
          {/* inner circle: the camera + overlays (7px ring gap) */}
          <div className="absolute inset-[7px] overflow-hidden rounded-full bg-navy-900 ring-1 ring-white/10">
            <video ref={video} muted playsInline className="size-full -scale-x-100 object-cover" />
            {phase === 'loading' && (
              <div className="absolute inset-0 grid place-items-center bg-navy-900/85 px-4 text-center text-white">
                <div><Loader2 className="mx-auto mb-2 size-7 animate-spin text-brand" /><p className="text-xs">{km ? 'កំពុងផ្ទុក…' : 'Loading…'}</p>{!isHumanReady() && <p className="mt-1 text-[10px] text-white/60">{km ? 'លើកដំបូងយឺតបន្តិច បន្ទាប់មកលឿន' : 'First time is slower, then it is quick'}</p>}</div>
              </div>
            )}
            {phase === 'nocam' && (
              <div className="absolute inset-0 grid place-items-center bg-navy-900/90 px-4 text-center text-white">
                <div><CameraOff className="mx-auto mb-2 size-7 text-red-400" /><p className="text-xs">{km ? 'បើកកាមេរ៉ាមិនបាន។ សូមប្រើពាក្យសម្ងាត់។' : 'No camera. Use your password.'}</p></div>
              </div>
            )}
            <AnimatePresence>
              {verdict && (
                <motion.div key={verdict} initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}
                  className={`absolute inset-0 grid place-items-center px-4 text-center text-white ${verdict === 'ok' ? 'bg-emerald-600/85' : 'bg-red-600/85'}`}>
                  <div>
                    {verdict === 'ok'
                      ? <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 14 }}><CheckCircle2 className="mx-auto mb-2 size-14" /></motion.div>
                      : <XCircle className="mx-auto mb-2 size-14" />}
                    <p className="text-sm font-bold">{verdictText || (verdict === 'ok' ? (km ? 'ស្គាល់មុខហើយ!' : 'Recognized!') : (km ? 'មិនស្គាល់មុខ' : 'Not recognized'))}</p>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
        {/* status line */}
        {!verdict && (
          <div className="flex items-center justify-center gap-1.5 text-center text-sm font-semibold text-navy-800">
            {ok ? <CheckCircle2 className="size-4 text-emerald-500" /> : <ScanFace className="size-4 text-amber-500" />}
            {needed > 1 && <span className="text-slate-400">{Math.min(progress, needed)}/{needed} ·</span>}
            <span>{HINTS[hint]}</span>
          </div>
        )}
        <Button type="button" variant="ghost" className="w-full" onClick={() => { stop(); onClose(); }} disabled={busy && verdict === 'ok'}>{km ? 'បោះបង់' : 'Cancel'}</Button>
      </div>
    </Modal>
  );
}
