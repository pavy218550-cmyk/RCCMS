// Full-screen live camera with a guide frame (card, document or receipt shape).
// The photo is taken at the camera's full resolution; the guide area is returned as a crop so the
// scanner starts with the document already framed — better OCR than a loose photo.
// Without camera access (HTTP on a phone, no permission) it falls back to the phone's own camera app.
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Camera, FlashlightOff, Flashlight, RefreshCcw, X, ImagePlus } from 'lucide-react';
import { useI18n } from '../lib/i18n.jsx';
import { feedback } from '../lib/feedback.js';

// width / height of each guide
export const GUIDE = { card: 1.585, doc: 0.707, receipt: 0.5 };

export default function CameraCapture({ open, onClose, onCapture, shape = 'card', title, hint }) {
  const { lang } = useI18n();
  const km = lang === 'km';
  const videoRef = useRef(null);
  const boxRef = useRef(null);
  const guideRef = useRef(null);
  const fallbackRef = useRef(null);
  const streamRef = useRef(null);
  const [facing, setFacing] = useState('environment');
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(null);
  const [torch, setTorch] = useState(null); // null = not supported
  const [flash, setFlash] = useState(false);

  const stopStream = useCallback(() => { streamRef.current?.getTracks().forEach((t) => t.stop()); streamRef.current = null; setReady(false); }, []);

  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    setFailed(null); setReady(false); setTorch(null);
    if (!navigator.mediaDevices?.getUserMedia) { setFailed('insecure'); return undefined; }
    navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: facing }, width: { ideal: 2560 }, height: { ideal: 1440 } } })
      .then((s) => {
        if (cancelled) { s.getTracks().forEach((t) => t.stop()); return; }
        streamRef.current = s;
        const v = videoRef.current;
        v.srcObject = s;
        v.play().catch(() => {});
        const caps = s.getVideoTracks()[0]?.getCapabilities?.() || {};
        if (caps.torch) setTorch(false);
      })
      .catch((e) => { console.warn('camera', e?.name, e?.message); if (!cancelled) setFailed(e?.name || 'error'); });
    return () => { cancelled = true; stopStream(); };
  }, [open, facing, stopStream]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    try { await track.applyConstraints({ advanced: [{ torch: !torch }] }); setTorch(!torch); } catch { setTorch(null); }
  };

  const shoot = () => {
    const v = videoRef.current, box = boxRef.current?.getBoundingClientRect(), g = guideRef.current?.getBoundingClientRect();
    if (!v?.videoWidth || !box || !g) return;
    const vw = v.videoWidth, vh = v.videoHeight;
    const c = document.createElement('canvas');
    c.width = vw; c.height = vh;
    c.getContext('2d').drawImage(v, 0, 0, vw, vh);
    // Map the on-screen guide (video shown with object-fit: cover) back to video pixels, with a small margin.
    const scale = Math.max(box.width / vw, box.height / vh);
    const ox = (box.width - vw * scale) / 2, oy = (box.height - vh * scale) / 2;
    const m = 0.04;
    const gx = g.left - box.left - g.width * m, gy = g.top - box.top - g.height * m;
    const x = Math.max(0, (gx - ox) / scale / vw), y = Math.max(0, (gy - oy) / scale / vh);
    const w = Math.min(1 - x, (g.width * (1 + 2 * m)) / scale / vw), h = Math.min(1 - y, (g.height * (1 + 2 * m)) / scale / vh);
    feedback('shutter');
    setFlash(true); setTimeout(() => setFlash(false), 180);
    c.toBlob((blob) => {
      const file = new File([blob], `scan_${Date.now()}.jpg`, { type: 'image/jpeg' });
      stopStream();
      onCapture(file, { x, y, w, h });
    }, 'image/jpeg', 0.95);
  };

  const pickFallback = (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) { onCapture(f, null); } };
  const ratio = GUIDE[shape] || GUIDE.card;
  const guideStyle = ratio >= 1
    ? { width: `min(86vw, calc((100dvh - 250px) * ${ratio}), 760px)`, aspectRatio: String(ratio) }
    : { height: `min(calc(100dvh - 250px), calc(86vw / ${ratio}), 680px)`, aspectRatio: String(ratio) };

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[80] flex flex-col bg-black text-white" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <div className="min-w-0"><div className="font-display truncate text-lg font-bold">{title || (km ? 'ថតរូប' : 'Take a photo')}</div>
              <div className="truncate text-xs text-white/60">{hint || (km ? 'ដាក់ឯកសារឱ្យពេញស៊ុម ពន្លឺល្អ គ្មានចាំងពន្លឺ' : 'Fill the frame, good light, no glare')}</div></div>
            <button onClick={() => { stopStream(); onClose(); }} className="grid size-11 place-items-center rounded-full bg-white/10 hover:bg-white/20" aria-label="Close"><X className="size-5" /></button>
          </div>

          <div ref={boxRef} className="relative flex-1 overflow-hidden">
            <video ref={videoRef} playsInline muted onLoadedMetadata={() => setReady(true)} className={`absolute inset-0 h-full w-full object-cover ${facing === 'user' ? '-scale-x-100' : ''}`} />
            {/* guide: everything outside is darkened */}
            <div className="absolute inset-0 grid place-items-center">
              <div ref={guideRef} className="cam-guide relative rounded-2xl" style={guideStyle}>
                {['tl', 'tr', 'bl', 'br'].map((c) => <span key={c} className={`cam-corner ${c}`} />)}
                {ready && <div className="cam-laser" />}
              </div>
            </div>
            {!ready && !failed && <div className="absolute inset-0 grid place-items-center"><div className="size-10 animate-spin rounded-full border-4 border-white/20 border-t-brand" /></div>}
            {failed && (
              <div className="absolute inset-0 grid place-items-center bg-black/80 p-6 text-center">
                <div className="max-w-sm">
                  <Camera className="mx-auto mb-3 size-12 text-brand" />
                  <p className="mb-1 font-semibold">{km ? 'មិនអាចបើកកាមេរ៉ាក្នុងទំព័រនេះ' : 'The live camera is not available here'}</p>
                  <p className="mb-4 text-sm text-white/60">{failed === 'insecure' || location.protocol === 'http:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1'
                    ? (km ? 'កាមេរ៉ាផ្ទាល់ត្រូវការ HTTPS។ ប្រើកម្មវិធីកាមេរ៉ារបស់ទូរស័ព្ទជំនួស។' : 'A live camera needs HTTPS. Use the phone camera app instead.')
                    : (km ? 'សូមអនុញ្ញាតកាមេរ៉ា ឬប្រើកម្មវិធីកាមេរ៉ារបស់ទូរស័ព្ទ។' : 'Allow camera access, or use the phone camera app.')}</p>
                  <button onClick={() => fallbackRef.current?.click()} className="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-3 font-bold text-navy-900"><ImagePlus className="size-5" />{km ? 'បើកកាមេរ៉ាទូរស័ព្ទ / ជ្រើសរូប' : 'Phone camera / choose photo'}</button>
                </div>
              </div>
            )}
            <AnimatePresence>{flash && <motion.div className="absolute inset-0 bg-white" initial={{ opacity: 0.9 }} animate={{ opacity: 0 }} exit={{ opacity: 0 }} />}</AnimatePresence>
          </div>

          <div className="flex items-center justify-around px-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4">
            <button onClick={toggleTorch} disabled={torch === null} className="grid size-12 place-items-center rounded-full bg-white/10 disabled:opacity-30" aria-label="Torch">
              {torch ? <Flashlight className="size-5 text-brand" /> : <FlashlightOff className="size-5" />}
            </button>
            <button onClick={shoot} disabled={!ready} aria-label={km ? 'ថត' : 'Capture'}
              className="grid size-20 place-items-center rounded-full border-4 border-white/80 transition active:scale-90 disabled:opacity-40">
              <span className="size-[60px] rounded-full bg-gradient-to-br from-yellow-300 to-amber-500 shadow-[0_0_30px_rgba(255,196,0,.6)]" />
            </button>
            <button onClick={() => setFacing(facing === 'environment' ? 'user' : 'environment')} className="grid size-12 place-items-center rounded-full bg-white/10" aria-label="Switch camera"><RefreshCcw className="size-5" /></button>
          </div>
          <input ref={fallbackRef} type="file" accept="image/*" capture="environment" hidden onChange={pickFallback} />
        </motion.div>
      )}
    </AnimatePresence>, document.body);
}
