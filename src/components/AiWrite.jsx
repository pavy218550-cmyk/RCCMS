// ✨ AI writing help next to a chat box: polish the draft, translate it (Khmer ⇄ English), or suggest a
// reply to the last message. Calls POST /api/ai/assist; hidden when AI is not set up on the server.
import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Sparkles, Wand2, Languages, MessageSquareReply, Loader2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { useToast } from './ui.jsx';

let statusPromise = null;
const aiEnabled = () => (statusPromise ||= api.get('/ai/status').then((s) => !!s.enabled).catch(() => { statusPromise = null; return false; }));

/**
 * text / setText: the composer's draft. context: recent messages as "CUSTOMER: …" / "STAFF: …" strings.
 */
export default function AiWrite({ text, setText, context = [], T, disabled }) {
  const toast = useToast();
  const [on, setOn] = useState(false);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(null);
  const box = useRef(null);

  useEffect(() => { let live = true; aiEnabled().then((v) => live && setOn(v)); return () => { live = false; }; }, []);
  useEffect(() => {
    if (!open) return undefined;
    const off = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('pointerdown', off);
    return () => document.removeEventListener('pointerdown', off);
  }, [open]);

  if (!on) return null;

  const run = async (task) => {
    setBusy(task);
    try {
      const r = await api.post('/ai/assist', { task, text, context: context.slice(-8) });
      setText(r.text);
      setOpen(false);
    } catch (e) { toast.error(e.message || 'AI error'); } finally { setBusy(null); }
  };

  const items = [
    { task: 'polish', icon: Wand2, label: T('Make it clearer & polite', 'កែឲ្យច្បាស់ និងគួរសម'), need: true },
    { task: 'translate', icon: Languages, label: T('Translate Khmer ⇄ English', 'បកប្រែ ខ្មែរ ⇄ អង់គ្លេស'), need: true },
    { task: 'reply', icon: MessageSquareReply, label: T('Suggest a reply', 'ណែនាំចម្លើយ'), need: false },
  ];

  return (
    <div ref={box} className="relative shrink-0">
      <button type="button" onClick={() => setOpen((o) => !o)} disabled={disabled || !!busy} title={T('AI writing help', 'AI ជួយសរសេរ')}
        className="grid size-10 place-items-center rounded-full text-amber-500 transition hover:bg-amber-50 hover:text-amber-600 disabled:opacity-40">
        {busy ? <Loader2 className="size-5 animate-spin" /> : <Sparkles className="size-5" />}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: 8, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8, scale: 0.96 }} transition={{ duration: 0.15 }}
            className="absolute bottom-12 left-0 z-30 w-60 overflow-hidden rounded-2xl border border-slate-200 bg-white p-1.5 shadow-2xl">
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-600"><Sparkles className="size-3.5" />AI · Claude</div>
            {items.map((it) => {
              const dis = !!busy || (it.need ? !text.trim() : !context.length);
              return (
                <button key={it.task} type="button" disabled={dis} onClick={() => run(it.task)}
                  className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm font-semibold text-navy-800 transition hover:bg-amber-50 disabled:opacity-40">
                  {busy === it.task ? <Loader2 className="size-4 animate-spin text-amber-600" /> : <it.icon className="size-4 text-amber-600" />}{it.label}
                </button>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Turn thread messages into short context lines for AiWrite. */
export const chatContext = (messages = []) => messages
  .filter((m) => m.kind === 'TEXT' && m.body && !m.deleted)
  .slice(-8)
  .map((m) => `${m.from_side}: ${String(m.body).slice(0, 500)}`);
