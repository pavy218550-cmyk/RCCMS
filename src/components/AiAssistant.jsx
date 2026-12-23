// Floating "Ask RCCMS AI" chat: Claude answers questions about the company in Khmer or English.
// The reply streams in over Server-Sent Events from POST /api/ai/chat; the server decides which
// read-only data the assistant may look at, from the signed-in user's role.
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth.jsx';
import { AnimatePresence, motion } from 'framer-motion';
import { Sparkles, X, Send, Loader2, RotateCcw, Database, ArrowRight } from 'lucide-react';
import { api, apiUrl, getToken } from '../lib/api.js';
import { useI18n } from '../lib/i18n.jsx';
import { cx } from './ui.jsx';

const TOOL_LABEL = {
  company_overview: ['Checking company figures…', 'កំពុងពិនិត្យតួលេខក្រុមហ៊ុន…'],
  list_projects: ['Looking up projects…', 'កំពុងមើលគម្រោង…'],
  fleet_status: ['Checking machines…', 'កំពុងពិនិត្យគ្រឿងចក្រ…'],
  my_summary: ['Reading your profile…', 'កំពុងអានព័ត៌មានរបស់អ្នក…'],
  open_page: ['Finding the page…', 'កំពុងរកទំព័រ…'],
};

export default function AiAssistant({ side = 'right' }) {
  const L = side === 'left';
  const { lang } = useI18n();
  const km = lang === 'km';
  const navigate = useNavigate();
  const { user } = useAuth();
  const customer = user?.role === 'CUSTOMER';
  const [enabled, setEnabled] = useState(false);
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState([]); // { role: 'user'|'assistant', content }
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(null); // tool label while it runs
  const [error, setError] = useState(null);
  const abortRef = useRef(null);
  const endRef = useRef(null);

  useEffect(() => { api.get('/ai/status').then((s) => setEnabled(!!s.enabled)).catch(() => setEnabled(false)); }, []);
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [msgs, status, open]);
  useEffect(() => () => abortRef.current?.abort(), []);

  const suggestions = customer
    ? (km ? ['តើក្រុមហ៊ុនមានសេវាកម្មអ្វីខ្លះ?', 'ខ្ញុំចង់សុំតម្លៃសាងសង់ផ្លូវ', 'តើធ្វើដូចម្តេចដើម្បីចូលដោយមុខ?', 'ផ្ញើសារទៅក្រុមហ៊ុនយ៉ាងដូចម្តេច?']
          : ['What services do you offer?', 'I want a quote for a road', 'How do I sign in with my face?', 'How do I message the company?'])
    : km
    ? ['ថ្ងៃនេះមានបុគ្គលិកមកធ្វើការប៉ុន្មាននាក់?', 'គម្រោងណាខ្លះកំពុងដំណើរការ?', 'វត្តមានរបស់ខ្ញុំខែនេះ', 'ស្នើសុំច្បាប់ឈប់សម្រាកនៅឯណា?']
    : ['How many staff are present today?', 'Which projects are active?', 'My attendance this month', 'Where do I request leave?'];

  const ask = async (text) => {
    const q = (text ?? input).trim();
    if (!q || busy) return;
    setInput(''); setError(null); setBusy(true); setStatus(null);
    const history = [...msgs, { role: 'user', content: q }];
    setMsgs([...history, { role: 'assistant', content: '' }]);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const appendText = (t) => setMsgs((m) => {
      const copy = m.slice();
      const last = copy[copy.length - 1];
      copy[copy.length - 1] = { ...last, content: last.content + t };
      return copy;
    });
    try {
      const res = await fetch(apiUrl('/api/ai/chat'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
        body: JSON.stringify({ messages: history.slice(-20).map(({ role, content }) => ({ role, content })) }),
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `Request failed (${res.status})`);
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const line = buf.slice(0, i).trim();
          buf = buf.slice(i + 2);
          if (!line.startsWith('data:')) continue;
          let ev;
          try { ev = JSON.parse(line.slice(5)); } catch { continue; }
          if (ev.type === 'text') { setStatus(null); appendText(ev.text); }
          else if (ev.type === 'tool') setStatus(TOOL_LABEL[ev.name]?.[km ? 1 : 0] || (km ? 'កំពុងរកទិន្នន័យ…' : 'Looking up data…'));
          else if (ev.type === 'link') setMsgs((m) => { const c = m.slice(); const last = c[c.length - 1]; c[c.length - 1] = { ...last, links: [...(last.links || []), { path: ev.path, label: ev.label }] }; return c; });
          else if (ev.type === 'error') setError(ev.message);
        }
      }
    } catch (e) {
      if (e.name !== 'AbortError') setError(e.message);
    } finally {
      setBusy(false); setStatus(null); abortRef.current = null;
      // Drop an empty assistant bubble left by an error so the history stays user/assistant pairs.
      setMsgs((m) => { if (!m.length) return m; const last = m[m.length - 1]; if (last.role !== 'assistant' || last.content) return m; if (last.links?.length) { const c = m.slice(); c[c.length - 1] = { ...last, content: '👇' }; return c; } return m.slice(0, -1); });
    }
  };

  const reset = () => { abortRef.current?.abort(); setMsgs([]); setError(null); setStatus(null); };

  return (
    <>
      <motion.button type="button" onClick={() => setOpen((o) => !o)} whileTap={{ scale: 0.94 }}
        aria-label={km ? 'សួរ AI' : 'Ask AI'}
        className={`no-print fixed bottom-24 z-40 flex ${L ? 'left-4 lg:left-6' : 'right-4 lg:right-6'} items-center gap-2 rounded-full bg-gradient-to-br from-navy-700 to-navy-900 px-4 py-3 text-sm font-extrabold text-brand shadow-xl shadow-navy-900/30 ring-2 ring-brand/60 lg:bottom-6`}>
        {open ? <X className="size-5" /> : <Sparkles className="size-5" />}
        <span className="hidden sm:inline">{km ? 'សួរ AI' : 'Ask AI'}</span>
      </motion.button>

      <AnimatePresence>
        {open && (
          <motion.section initial={{ opacity: 0, y: 24, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 24, scale: 0.97 }}
            transition={{ duration: 0.18 }} role="dialog" aria-label="RCCMS AI"
            className={`no-print fixed inset-x-3 bottom-40 top-20 z-40 flex flex-col overflow-hidden rounded-3xl bg-white shadow-2xl ring-1 ring-slate-200 sm:inset-x-auto sm:w-[400px] lg:bottom-24 lg:top-auto lg:h-[600px] dark:bg-[#141414] dark:ring-white/10 ${L ? 'sm:left-4 lg:left-6' : 'sm:right-4 lg:right-6'}`}>
            <header className="flex items-center gap-3 bg-gradient-to-r from-navy-800 to-navy-900 px-4 py-3 text-white">
              <span className="grid size-9 place-items-center rounded-xl bg-brand text-navy-900"><Sparkles className="size-5" /></span>
              <div className="min-w-0 flex-1">
                <div className="font-extrabold leading-tight">RCCMS AI</div>
                <div className="text-[11px] text-white/70">Claude Opus 5.5 · {km ? 'អានទិន្នន័យតែប៉ុណ្ណោះ' : 'read-only'}</div>
              </div>
              {msgs.length > 0 && <button type="button" onClick={reset} className="rounded-lg p-1.5 hover:bg-white/10" aria-label={km ? 'ចាប់ផ្តើមថ្មី' : 'New chat'}><RotateCcw className="size-4" /></button>}
              <button type="button" onClick={() => setOpen(false)} className="rounded-lg p-1.5 hover:bg-white/10" aria-label="Close"><X className="size-5" /></button>
            </header>

            <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
              {!enabled && (
                <div className="space-y-2 rounded-2xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200">
                  <p className="font-bold">{km ? 'AI មិនទាន់បើកនៅលើ server នៅឡើយ' : 'AI is not switched on yet'}</p>
                  {user?.role === 'SUPER_ADMIN' ? (
                    <ol className="list-decimal space-y-1 pl-5 text-[13px]">
                      <li>{km ? 'ចូល console.anthropic.com → API Keys → Create Key' : 'Go to console.anthropic.com → API Keys → Create Key'}</li>
                      <li>{km ? 'Render → Environment → បន្ថែម ANTHROPIC_API_KEY' : 'Render → Environment → add ANTHROPIC_API_KEY'}</li>
                      <li>{km ? 'Save ហើយរង់ចាំ ២ នាទី បន្ទាប់មក refresh ទំព័រនេះ' : 'Save, wait 2 minutes, then refresh this page'}</li>
                    </ol>
                  ) : <p className="text-[13px]">{km ? 'សូមប្រាប់អ្នកគ្រប់គ្រងប្រព័ន្ធឲ្យបើក AI។' : 'Ask your system administrator to switch it on.'}</p>}
                </div>
              )}
              {enabled && msgs.length === 0 && (
                <div className="space-y-3">
                  <p className="text-sm text-slate-600 dark:text-slate-300">{km ? (customer ? 'សួរខ្ញុំអំពីសេវាកម្ម គម្រោង ឬរបៀបប្រើគេហទំព័រនេះ — ជាភាសាខ្មែរ ឬអង់គ្លេស។' : 'សួរខ្ញុំអំពីបុគ្គលិក វត្តមាន គម្រោង គ្រឿងចក្រ ឬរបៀបធ្វើអ្វីមួយក្នុងប្រព័ន្ធ — ជាភាសាខ្មែរ ឬអង់គ្លេស។') : (customer ? 'Ask me about our services, projects, or how to use this site — in Khmer or English.' : 'Ask me about staff, attendance, projects or machines, or how to do something in the app — in Khmer or English.')}</p>
                  <div className="grid gap-2">
                    {suggestions.map((s) => (
                      <button key={s} type="button" onClick={() => ask(s)}
                        className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-left text-sm font-semibold text-navy-800 transition hover:border-brand hover:bg-amber-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-100">{s}</button>
                    ))}
                  </div>
                </div>
              )}
              {msgs.map((m, i) => (
                <div key={i} className={cx('flex', m.role === 'user' ? 'justify-end' : 'justify-start')}>
                  <div className={cx('max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed',
                    m.role === 'user' ? 'rounded-br-md bg-navy-800 text-white' : 'rounded-bl-md bg-slate-100 text-slate-800 dark:bg-white/10 dark:text-slate-100')}>
                    {m.content || (busy && i === msgs.length - 1 ? <Loader2 className="size-4 animate-spin text-amber-600" /> : '')}
                    {m.links?.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {m.links.map((l) => (
                          <button key={l.path} type="button" onClick={() => { navigate(l.path); if (window.innerWidth < 640) setOpen(false); }}
                            className="inline-flex items-center gap-1 rounded-full bg-brand px-3 py-1.5 text-xs font-extrabold text-navy-900 shadow-sm transition hover:brightness-95">
                            {l.label}<ArrowRight className="size-3.5" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))}
              {status && <div className="flex items-center gap-2 text-xs font-semibold text-amber-700"><Database className="size-3.5" />{status}</div>}
              {error && <div className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-red-200">{error}</div>}
              <div ref={endRef} />
            </div>

            <form onSubmit={(e) => { e.preventDefault(); ask(); }} className="flex items-end gap-2 border-t border-slate-100 p-3 dark:border-white/10">
              <textarea disabled={!enabled} value={input} onChange={(e) => setInput(e.target.value)} rows={1} maxLength={4000}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask(); } }}
                placeholder={km ? 'សរសេរសំណួរ…' : 'Type a question…'}
                className="input max-h-32 min-h-[44px] flex-1 resize-none py-2.5" />
              <button type="submit" disabled={busy || !input.trim()} aria-label={km ? 'ផ្ញើ' : 'Send'}
                className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand text-navy-900 shadow transition disabled:opacity-40">
                {busy ? <Loader2 className="size-5 animate-spin" /> : <Send className="size-5" />}
              </button>
            </form>
          </motion.section>
        )}
      </AnimatePresence>
    </>
  );
}
