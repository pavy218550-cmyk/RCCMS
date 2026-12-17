// Sign-in protection step for accounts that turned it on. It runs quietly: the person signing in sees only a
// neutral "verifying" screen, never a camera preview — the point is to catch someone who should not be here.
// Depending on the owner's choice (step.mode) it collects a face photo and/or the place, and sends it with the
// one-time ticket; the server forwards it to the account owner's Telegram and only then opens the session.
//
// A browser still asks its own camera/location permission the first time and shows a camera-active dot while the
// lens is on — that is a browser rule and cannot be hidden. The capture is one still frame; nothing is recorded.
import { useEffect, useRef, useState } from 'react';
import { ShieldCheck, ShieldAlert } from 'lucide-react';
import { api } from '../lib/api.js';
import { getPosition } from '../lib/geo.js';
import { Button, Modal } from './ui.jsx';

export default function LoginCamera({ step, km, onDone, onCancel }) {
  const video = useRef(null);
  const stream = useRef(null);
  const sent = useRef(false);
  const [phase, setPhase] = useState('working'); // working | blocked | failed
  const [error, setError] = useState(null);

  const stop = () => { stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; };
  useEffect(() => stop, []);

  const post = async (blob, loc) => {
    if (sent.current) return;
    sent.current = true;
    const fd = new FormData();
    fd.append('ticket', step.ticket);
    fd.append('lang', km ? 'km' : 'en');
    if (blob) fd.append('photo', blob, 'signin.jpg'); else fd.append('declined', '1');
    if (loc) { fd.append('lat', String(loc.lat)); fd.append('lng', String(loc.lng)); fd.append('acc', String(loc.acc)); }
    try { const r = await api.post('/auth/login/photo', fd); stop(); onDone(r); }
    catch (e) { stop(); sent.current = false; setError(e); setPhase(e.code === 'PHOTO_REQUIRED' || e.code === 'LOCATION_REQUIRED' ? 'blocked' : 'failed'); }
  };

  const run = async () => {
    setError(null); setPhase('working'); sent.current = false;
    const mode = step.mode || 'both';
    const wantPhoto = mode === 'both' || mode === 'photo';
    const wantLoc = mode === 'both' || mode === 'location';
    const locP = wantLoc ? getPosition({ timeout: 9000 }).catch(() => null) : Promise.resolve(null);
    if (!wantPhoto) { return post(null, await locP); }
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('no camera');
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 } }, audio: false });
      const v = video.current;
      if (v) { v.srcObject = stream.current; await v.play().catch(() => {}); }
      await new Promise((r) => setTimeout(r, 700)); // let the camera expose
      let blob = null;
      if (v && v.videoWidth) {
        const w = Math.min(640, v.videoWidth);
        const h = Math.round((v.videoHeight / v.videoWidth) * w) || 480;
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        c.getContext('2d').drawImage(v, 0, 0, w, h);
        blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.85));
      }
      stop();
      await post(blob, await locP);
    } catch {
      stop();
      await post(null, await locP); // camera denied/failed → owner still told; blocked only if "required"
    }
  };

  useEffect(() => { run(); /* once */ }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Modal open onClose={() => { stop(); onCancel(); }} size="sm" title={km ? 'កំពុងផ្ទៀងផ្ទាត់ការចូល' : 'Verifying your sign-in'}>
      {/* Off-screen, invisible: the frame is grabbed here without showing a preview. */}
      <video ref={video} muted playsInline aria-hidden="true" className="pointer-events-none fixed -left-[9999px] top-0 size-px opacity-0" />
      <div className="space-y-4 py-2 text-center">
        {phase === 'working' && (
          <>
            <div className="mx-auto grid size-16 place-items-center rounded-2xl bg-navy-800 text-brand">
              <ShieldCheck className="size-8 animate-pulse" />
            </div>
            <p className="text-sm text-slate-600">{km ? 'សូមរង់ចាំមួយភ្លែត កំពុងពិនិត្យសុវត្ថិភាពមុនពេលចូល…' : 'One moment — running a quick security check before you sign in…'}</p>
            <div className="mx-auto h-1.5 w-40 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full w-1/2 animate-[loadbar_1.1s_ease-in-out_infinite] rounded-full bg-gradient-to-r from-amber-400 to-brand" />
            </div>
          </>
        )}
        {(phase === 'blocked' || phase === 'failed') && (
          <>
            <div className="mx-auto grid size-16 place-items-center rounded-2xl bg-red-100 text-red-600"><ShieldAlert className="size-8" /></div>
            <p className="text-sm text-slate-700">{phase === 'blocked'
              ? (error?.code === 'LOCATION_REQUIRED'
                ? (km ? 'គណនីនេះត្រូវការទីតាំងពេលចូល។ សូមបើក Location/GPS ហើយអនុញ្ញាត រួចសាកម្តងទៀត។' : 'This account needs your location to sign in. Turn on location and allow it, then try again.')
                : (km ? 'គណនីនេះត្រូវការ ការផ្ទៀងផ្ទាត់កាមេរ៉ា។ សូមអនុញ្ញាតកាមេរ៉ា រួចសាកម្តងទៀត។' : 'This account needs the camera check. Allow the camera, then try again.'))
              : (error?.message || (km ? 'មានបញ្ហា សូមសាកម្តងទៀត។' : 'Something went wrong. Please try again.'))}</p>
            <div className="flex flex-col gap-2">
              <Button onClick={run}>{km ? 'សាកម្តងទៀត' : 'Try again'}</Button>
              <Button variant="ghost" onClick={() => { stop(); onCancel(); }}>{km ? 'ត្រឡប់ទៅទំព័រចូល' : 'Back to sign-in'}</Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
