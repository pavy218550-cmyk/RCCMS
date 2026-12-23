// "Sign in with your face" — no e-mail needed. Gets a one-time challenge, opens the live camera, and sends
// the captured embedding to /auth/face/identify, which finds the matching enrolled person and signs them in
// (Sign-in protection still runs if that owner turned it on). The scan is hands-free and shows a clear
// recognized / not-recognized result. A password always still works.
import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { api } from '../lib/api.js';
import { ErrorBox } from './ui.jsx';
import FaceScanner from './FaceScanner.jsx';
import { markFaceUsed } from '../lib/face.js';

export default function FaceLogin({ km, onClose, onDone }) {
  const [challenge, setChallenge] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);           // infrastructure errors (banner)
  const [verdict, setVerdict] = useState(null);   // 'ok' | 'err' — the face result
  const [verdictText, setVerdictText] = useState('');

  const getChallenge = async () => { const r = await api.post('/auth/face/challenge', {}); setChallenge(r.challenge); return r.challenge; };
  useEffect(() => { getChallenge().catch(setErr); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const onCapture = async (reading) => {
    if (busy || verdict) return;
    setErr(null); setBusy(true);
    try {
      let ch = challenge || (await getChallenge());
      let r;
      try { r = await api.post('/auth/face/identify', { challenge: ch, embedding: reading.embedding }); }
      catch (e1) {
        if (e1.status === 400) { ch = await getChallenge(); r = await api.post('/auth/face/identify', { challenge: ch, embedding: reading.embedding }); }
        else throw e1;
      }
      markFaceUsed();
      setVerdict('ok'); setVerdictText(km ? 'ស្គាល់មុខហើយ! កំពុងចូល…' : 'Recognized! Signing you in…');
      setTimeout(() => onDone(r), 950);
    } catch (e) {
      setChallenge(null);
      if (e.status === 401) {
        setVerdict('err'); setVerdictText(km ? 'មិនស្គាល់មុខ សាកម្តងទៀត ឬប្រើពាក្យសម្ងាត់' : 'Not recognized — try again, or use your password');
        setTimeout(() => { setVerdict(null); setBusy(false); }, 1700);
      } else { setErr(e); setBusy(false); }
    }
  };

  return (
    <>
      {err && (
        <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}
          className="fixed inset-x-0 top-4 z-[120] mx-auto w-[min(92%,24rem)]"><ErrorBox error={err} /></motion.div>
      )}
      <FaceScanner open km={km} needed={1} progress={busy && verdict !== 'err' ? 1 : 0} busy={busy} verdict={verdict} verdictText={verdictText}
        title={km ? 'ចូលដោយមុខ' : 'Sign in with your face'}
        subtitle={km ? 'សូមមើលចំកាមេរ៉ា — យើងនឹងស្គាល់អ្នកដោយខ្លួនឯង។' : 'Look at the camera — we will recognize you automatically.'}
        onCapture={onCapture} onClose={onClose} />
    </>
  );
}
