// Scan employee ID cards one after another (crew attendance, handing out cash).
// The camera keeps running; each card is sent to onScan(text) which returns { ok, title, message, photo }.
// The same card is ignored for a few seconds so one card in front of the camera is not counted twice.
import { useEffect, useId, useRef, useState } from 'react';
import { Camera, CheckCircle2, ImageUp, XCircle } from 'lucide-react';
import { useI18n } from '../lib/i18n.jsx';
import { feedback } from '../lib/feedback.js';
import { Avatar, Button, Modal, cx } from './ui.jsx';

export default function CardQrScanner({ open, onClose, onScan, title, hint }) {
  const { lang } = useI18n();
  const km = lang === 'km';
  const rid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const readerId = `card-reader-${rid}`;
  const fileId = `card-file-${rid}`;
  const scannerRef = useRef(null);
  const lastRef = useRef({ text: '', at: 0 });
  const busyRef = useRef(false);
  const [state, setState] = useState('idle'); // idle | starting | running | error
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [count, setCount] = useState(0);

  const handle = async (text) => {
    const now = Date.now();
    if (busyRef.current || (text === lastRef.current.text && now - lastRef.current.at < 4000)) return;
    lastRef.current = { text, at: now };
    busyRef.current = true;
    try {
      const r = await onScan(text);
      setResult(r);
      if (r.ok) setCount((c) => c + 1);
      feedback(r.ok ? 'ok' : 'error');
    } catch (e) {
      setResult({ ok: false, title: km ? 'មិនបានទេ' : 'Not recorded', message: e.message });
      feedback('error');
    } finally { busyRef.current = false; }
  };

  const stop = async () => {
    try { await scannerRef.current?.stop(); scannerRef.current?.clear(); } catch { /* already stopped */ }
    scannerRef.current = null;
  };

  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    setResult(null); setCount(0); setError(''); setState('starting');
    (async () => {
      const { Html5Qrcode } = await import('html5-qrcode');
      if (cancelled) return;
      const s = new Html5Qrcode(readerId, { verbose: false });
      scannerRef.current = s;
      try {
        await s.start({ facingMode: 'environment' }, { fps: 10, aspectRatio: 1 }, (text) => handle(text), () => {});
        if (!cancelled) setState('running');
      } catch (e) {
        if (cancelled) return;
        setState('error');
        setError((km ? 'មិនអាចបើកកាមេរ៉ា: ' : 'Cannot open the camera: ') + (e?.message || e)
          + (location.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(location.hostname) ? (km ? ' — កាមេរ៉ាត្រូវការ HTTPS; សូមប្រើ «ស្កេនពីរូបភាព»' : ' — the camera needs HTTPS; use “Scan from image”') : ''));
      }
    })();
    return () => { cancelled = true; stop(); };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const scanImage = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    const { Html5Qrcode } = await import('html5-qrcode');
    const reader = new Html5Qrcode(fileId, { verbose: false });
    try {
      const text = await reader.scanFile(f, false);
      lastRef.current = { text: '', at: 0 };
      await handle(text);
    } catch {
      setResult({ ok: false, title: km ? 'រកមិនឃើញ QR' : 'No QR code found', message: km ? 'សូមថតកាតឱ្យច្បាស់ និងជិតជាងនេះ' : 'Take a sharper, closer photo of the card' });
    } finally { try { reader.clear(); } catch { /* nothing */ } }
  };

  return (
    <Modal open={open} onClose={onClose} title={title || (km ? 'ស្កេនកាតបុគ្គលិក' : 'Scan employee cards')} size="md"
      footer={<>
        <label className="focus-ring inline-flex h-9 cursor-pointer items-center gap-2 rounded-xl px-4 text-sm font-semibold text-slate-600 hover:bg-slate-100"><ImageUp className="size-4" />{km ? 'ស្កេនពីរូបភាព' : 'Scan from image'}
          <input type="file" accept="image/*" className="hidden" onChange={scanImage} /></label>
        <Button onClick={onClose}>{km ? 'រួចរាល់' : 'Done'}{count > 0 && ` (${count})`}</Button>
      </>}>
      {hint && <p className="mb-3 text-sm text-slate-500">{hint}</p>}
      <div className="relative mx-auto aspect-square w-full max-w-sm overflow-hidden rounded-2xl bg-navy-950">
        <div id={readerId} className="size-full [&_video]:!h-full [&_video]:!w-full [&_video]:object-cover" />
        {state !== 'running' && (
          <div className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-white/80">
            {state === 'error' ? <span>{error}</span> : <span className="flex items-center gap-2"><Camera className="size-5 animate-pulse" />{km ? 'កំពុងបើកកាមេរ៉ា…' : 'Starting camera…'}</span>}
          </div>
        )}
        {state === 'running' && <div className="pointer-events-none absolute inset-[18%] rounded-2xl border-2 border-brand/80 shadow-[0_0_0_999px_rgba(0,0,0,0.25)]" />}
      </div>
      <div id={fileId} className="hidden" />
      {result && (
        <div className={cx('mt-3 flex items-center gap-3 rounded-2xl p-3 ring-1', result.ok ? 'bg-green-50 text-green-800 ring-green-200' : 'bg-red-50 text-red-700 ring-red-200')} role="status">
          {result.person ? <Avatar name={result.person.name_en} src={result.person.photo_url} size={40} /> : result.ok ? <CheckCircle2 className="size-6 shrink-0" /> : <XCircle className="size-6 shrink-0" />}
          <div className="min-w-0">
            <div className="font-bold">{result.title}</div>
            {result.message && <div className="text-sm opacity-90">{result.message}</div>}
          </div>
        </div>
      )}
    </Modal>
  );
}
