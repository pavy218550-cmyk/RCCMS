import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useOutletContext } from 'react-router-dom';
import { MessagesSquare, Send, ChevronLeft, Plus, Building2, CircleCheck, Phone, Headset, Paperclip, ImagePlus, MapPin, Mic, Trash2 } from 'lucide-react';
import { useI18n } from '../../lib/i18n.jsx';
import { api } from '../../lib/api.js';
import { useAsync, Loading, Empty, Modal, ConfirmDialog, Button, Field, Input, Textarea, useToast, cx, Avatar } from '../../components/ui.jsx';
import { useAuth } from '../../lib/auth.jsx';
import MessageBubble, { ComposerBanner } from '../../components/MessageBubble.jsx';
import AiWrite, { chatContext } from '../../components/AiWrite.jsx';
import BookingPanel from '../../components/BookingPanel.jsx';

const time = (s) => (s ? s.replace('T', ' ').slice(11, 16) : '');
const day = (s) => (s ? s.slice(0, 10) : '');
const AV = ['from-blue-500 to-indigo-600', 'from-emerald-500 to-teal-600', 'from-amber-500 to-orange-600', 'from-rose-500 to-pink-600', 'from-violet-500 to-purple-600', 'from-sky-500 to-cyan-600'];
const avTone = (seed = '') => AV[[...seed].reduce((a, c) => a + c.charCodeAt(0), 0) % AV.length];

export default function Inbox() {
  const { lang } = useI18n();
  const km = lang === 'km';
  const T = (en, k) => (km ? k : en);
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const ctx = useOutletContext();
  const { data: threads, loading, reload } = useAsync(() => api.get('/portal/threads'), []);

  return (
    <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
      <div className="grid md:grid-cols-[340px_1fr]">
        <ThreadList threads={threads || []} loading={loading} activeId={id} km={km} T={T} onReload={reload} ctx={ctx} />
        <div className={cx('min-h-[64vh] border-l border-slate-100', id ? 'block' : 'hidden md:block')}>
          {id
            ? <Conversation key={id} id={id} km={km} T={T} toast={toast} onChanged={() => { reload(); ctx?.refreshUnread?.(); }} onBack={() => navigate('/inbox')} />
            : <div className="hidden h-full items-center justify-center text-center md:flex">
                <div><div className="mx-auto grid size-16 place-items-center rounded-full bg-blue-50 text-blue-500"><MessagesSquare className="size-8" /></div><p className="mt-3 text-sm font-semibold text-slate-400">{T('Select a conversation', 'ជ្រើសការសន្ទនាមួយ')}</p></div>
              </div>}
        </div>
      </div>
    </div>
  );
}

function ThreadList({ threads, loading, activeId, km, T, onReload, ctx }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ subject: '', body: '' });
  const [busy, setBusy] = useState(false);
  const create = async () => {
    if (form.subject.trim().length < 2 || form.body.trim().length < 2) { toast.error(T('Please fill in both fields', 'សូមបំពេញទាំងពីរ')); return; }
    setBusy(true);
    try {
      const r = await api.post('/portal/threads', { subject: form.subject.trim(), body: form.body.trim() });
      setOpen(false); setForm({ subject: '', body: '' });
      await onReload(); ctx?.refreshUnread?.();
      navigate(`/inbox/${r.id}`);
    } catch (e) { toast.error(e.message || 'Error'); } finally { setBusy(false); }
  };
  return (
    <div className={cx(activeId && 'hidden md:block')}>
      <div className="flex items-center justify-between px-4 py-4">
        <h1 className="text-lg font-extrabold text-navy-800">{T('Messages', 'សារ')}</h1>
        <Button size="sm" icon={Plus} onClick={() => setOpen(true)}>{T('New', 'ថ្មី')}</Button>
      </div>
      <div className="px-3 pb-3">
        {loading ? <Loading rows={4} /> : threads.length === 0 ? (
          <Empty icon={MessagesSquare} title={T('No messages yet', 'មិនទាន់មានសារ')} hint={T('Start a conversation to negotiate.', 'ចាប់ផ្តើមសន្ទនាដើម្បីចរចា។')} />
        ) : (
          <div className="space-y-1">
            {threads.map((t) => (
              <button key={t.id} type="button" onClick={() => navigate(`/inbox/${t.id}`)}
                className={cx('flex w-full items-center gap-3 rounded-2xl p-2.5 text-left transition', t.id === activeId ? 'bg-blue-50 ring-1 ring-blue-200' : 'hover:bg-slate-50')}>
                <div className={cx('grid size-11 shrink-0 place-items-center rounded-full bg-gradient-to-br text-sm font-extrabold text-white', avTone(t.subject))}>{(t.subject || '?').slice(0, 1).toUpperCase()}</div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-bold text-navy-800">{t.subject}</span>
                    <span className="ml-auto shrink-0 text-[11px] text-slate-400">{day(t.last_at)?.slice(5)}</span>
                  </div>
                  <div className="mt-0.5 flex items-center gap-2">
                    <span className={cx('rounded px-1.5 py-0.5 text-[10px] font-bold', t.status === 'OPEN' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500')}>{t.status === 'OPEN' ? T('Open', 'បើក') : T('Closed', 'បិទ')}</span>
                    {Number(t.unread) > 0 && <span className="ml-auto grid size-5 shrink-0 place-items-center rounded-full bg-rose-500 text-[10px] font-extrabold text-white">{t.unread}</span>}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
      <Modal open={open} onClose={() => !busy && setOpen(false)} title={T('New message', 'សារថ្មី')}
        footer={<><Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>{T('Cancel', 'បោះបង់')}</Button><Button onClick={create} loading={busy} icon={Send}>{T('Send', 'ផ្ញើ')}</Button></>}>
        <div className="space-y-3">
          <Field label={T('Subject', 'ប្រធានបទ')} required><Input value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} maxLength={240} /></Field>
          <Field label={T('Your message', 'សាររបស់អ្នក')} required><Textarea rows={5} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} maxLength={2000} /></Field>
        </div>
      </Modal>
    </div>
  );
}

function Conversation({ id, km, T, toast, onChanged, onBack }) {
  const { user } = useAuth();
  const [state, setState] = useState({ loading: true, thread: null, messages: [], booking: null });
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState(null);     // message being replied to
  const [editing, setEditing] = useState(null); // message being edited
  const [delTarget, setDelTarget] = useState(null);
  const endRef = useRef(null);
  const fileRef = useRef(null);
  const imgRef = useRef(null);
  const [rec, setRec] = useState(null); // active recording: { mr, stream, cancelled }
  const [elapsed, setElapsed] = useState(0);
  const recTimer = useRef(null);

  const load = async () => {
    try { const r = await api.get(`/portal/threads/${id}`); setState({ loading: false, thread: r.thread, messages: r.messages, booking: r.booking }); }
    catch (e) { setState({ loading: false, thread: null, messages: [], booking: null }); toast.error(e.message || 'Error'); }
  };
  useEffect(() => { setState({ loading: true, thread: null, messages: [], booking: null }); load(); const t = setInterval(load, 12000); return () => clearInterval(t); /* eslint-disable-next-line */ }, [id]);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [state.messages.length]);

  const send = async () => {
    const body = text.trim();
    if (!body) return;
    setBusy(true);
    try {
      if (editing) await api.patch(`/portal/threads/${id}/messages/${editing.id}`, { body });
      else await api.post(`/portal/threads/${id}/messages`, { body, reply_to: reply?.id });
      setText(''); setReply(null); setEditing(null); await load(); onChanged?.();
    } catch (e) { toast.error(e.message || 'Error'); } finally { setBusy(false); }
  };
  const postForm = async (fd) => {
    if (reply?.id) fd.append('reply_to', reply.id);
    setBusy(true);
    try { await api.post(`/portal/threads/${id}/messages`, fd); setReply(null); await load(); onChanged?.(); }
    catch (e) { toast.error(e.message || 'Error'); } finally { setBusy(false); }
  };
  const startEdit = (m) => { setEditing(m); setReply(null); setText(m.body || ''); };
  const startReply = (m) => { setEditing(null); setReply(m); };
  const cancelCompose = () => { if (editing) setText(''); setEditing(null); setReply(null); };
  const doDelete = async () => {
    if (!delTarget) return;
    try { await api.del(`/portal/threads/${id}/messages/${delTarget.id}`); setDelTarget(null); await load(); onChanged?.(); }
    catch (e) { toast.error(e.message || 'Error'); }
  };
  const onPick = (e) => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    if (f.size > 8 * 1024 * 1024) { toast.error(T('File is too large (max 8 MB)', 'ឯកសារធំពេក (អតិបរមា ៨MB)')); return; }
    const fd = new FormData(); fd.append('file', f);
    if (text.trim()) { fd.append('body', text.trim()); setText(''); }
    postForm(fd);
  };
  const startRec = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      toast.error(T('Voice recording is not supported here', 'ការថតសំឡេងមិនគាំទ្រនៅទីនេះ')); return;
    }
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch { toast.error(T('Microphone permission denied', 'គ្មានការអនុញ្ញាតមីក្រូហ្វូន')); return; }
    const mr = new MediaRecorder(stream);
    const chunks = [];
    const st = { mr, stream, cancelled: false };
    mr.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    mr.onstop = () => {
      stream.getTracks().forEach((tk) => tk.stop());
      clearInterval(recTimer.current);
      setRec(null); setElapsed(0);
      if (st.cancelled || !chunks.length) return;
      const blob = new Blob(chunks, { type: mr.mimeType || 'audio/webm' });
      if (blob.size < 1200) { toast.error(T('Too short', 'ខ្លីពេក')); return; }
      const ext = blob.type.includes('ogg') ? 'ogg' : blob.type.includes('mp4') ? 'm4a' : 'webm';
      const fd = new FormData();
      fd.append('file', new File([blob], `voice-${Date.now()}.${ext}`, { type: blob.type }));
      fd.append('voice', '1');
      if (text.trim()) { fd.append('body', text.trim()); setText(''); }
      postForm(fd);
    };
    mr.start();
    setRec(st); setElapsed(0);
    recTimer.current = setInterval(() => setElapsed((s) => { if (s >= 120) { st.mr.stop(); return s; } return s + 1; }), 1000);
  };
  const stopRec = (keep) => { if (!rec) return; rec.cancelled = !keep; rec.mr.stop(); };
  useEffect(() => () => { if (rec) { rec.cancelled = true; try { rec.mr.stop(); } catch { /* done */ } } clearInterval(recTimer.current); }, [rec]);
  const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

  const shareLocation = () => {
    if (!navigator.geolocation) { toast.error(T('Location is not supported here', 'មិនស្គាល់ទីតាំងនៅទីនេះ')); return; }
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => { const fd = new FormData(); fd.append('lat', pos.coords.latitude); fd.append('lng', pos.coords.longitude); postForm(fd); },
      () => { setBusy(false); toast.error(T('Could not get your location', 'មិនអាចទទួលទីតាំងបានទេ')); },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  if (state.loading) return <div className="p-5"><Loading rows={5} /></div>;
  if (!state.thread) return <Empty title={T('Conversation not found', 'រកមិនឃើញការសន្ទនា')} />;
  const closed = state.thread.status === 'CLOSED';
  const byId = Object.fromEntries(state.messages.map((x) => [x.id, x]));
  let lastDay = null;

  return (
    <div className="flex h-[64vh] flex-col">
      <div className="flex items-center gap-3 border-b border-slate-100 bg-white px-4 py-3">
        <button type="button" onClick={onBack} className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 md:hidden"><ChevronLeft className="size-5" /></button>
        <div className="grid size-10 shrink-0 place-items-center rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 text-white"><Building2 className="size-5" /></div>
        <div className="min-w-0 flex-1">
          <div className="truncate font-extrabold text-navy-800">{state.thread.subject}</div>
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-400">
            {closed ? T('Closed', 'បានបិទ') : <><span className="size-2 rounded-full bg-emerald-500" />{T('Company · usually replies within a day', 'ក្រុមហ៊ុន · ឆ្លើយក្នុងមួយថ្ងៃ')}</>}
          </div>
        </div>
        <a href={`tel:`} onClick={(e) => e.preventDefault()} className="grid size-9 place-items-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-blue-600" title={T('Call', 'ហៅ')}><Phone className="size-[18px]" /></a>
        <span className="grid size-9 place-items-center rounded-full text-slate-400" title={T('Support', 'ជំនួយ')}><Headset className="size-[18px]" /></span>
      </div>

      <BookingPanel booking={state.booking} threadId={id} canEdit={false} km={km} onChanged={load} />

      <div className="no-scrollbar flex-1 space-y-2 overflow-y-auto bg-gradient-to-b from-slate-50/80 to-blue-50/30 px-4 py-4">
        {state.messages.map((m) => {
          const mine = m.from_side === 'CUSTOMER';
          const d = day(m.created_at);
          const showDay = d !== lastDay; lastDay = d;
          return (
            <div key={m.id}>
              {showDay && <div className="my-3 flex justify-center"><span className="rounded-full bg-white px-3 py-1 text-[11px] font-semibold text-slate-400 shadow-sm">{d}</span></div>}
              <MessageBubble m={m} mine={mine} T={T} accent="blue" byId={byId}
                leftLabel={<div className="mb-0.5 flex items-center gap-1 text-[11px] font-bold text-blue-700">{T('Company', 'ក្រុមហ៊ុន')}</div>}
                leftAvatar={<span className="mb-5 grid size-7 shrink-0 place-items-center rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 text-white shadow-sm"><Building2 className="size-3.5" /></span>}
                rightAvatar={<Avatar name={user?.name || 'C'} src={user?.photo} size={28} className="mb-5 !ring-0" />}
                onReply={!closed ? startReply : undefined}
                onEdit={!closed && m.own && m.kind === 'TEXT' ? startEdit : undefined}
                onDelete={!closed && m.own ? setDelTarget : undefined} />
            </div>
          );
        })}
        <div ref={endRef} />
      </div>

      {closed ? (
        <div className="flex items-center justify-center gap-2 border-t border-slate-100 px-4 py-3 text-sm text-slate-400"><CircleCheck className="size-4" />{T('This negotiation is closed.', 'ការចរចានេះត្រូវបានបិទ។')}</div>
      ) : (
        <>
        <ComposerBanner mode={editing ? 'edit' : reply ? 'reply' : null} target={editing || reply} T={T} onCancel={cancelCompose} />
        {rec ? (
          <div className="flex items-center gap-3 border-t border-slate-100 bg-white p-3">
            <button type="button" onClick={() => stopRec(false)} title={T('Cancel', 'បោះបង់')}
              className="grid size-10 shrink-0 place-items-center rounded-full text-rose-500 transition hover:bg-rose-50"><Trash2 className="size-5" /></button>
            <div className="flex flex-1 items-center gap-2 text-sm font-bold text-rose-500">
              <span className="size-2.5 animate-pulse rounded-full bg-rose-500" />{T('Recording', 'កំពុងថតសំឡេង')} · {mmss(elapsed)}
            </div>
            <button type="button" onClick={() => stopRec(true)} disabled={busy} title={T('Send', 'ផ្ញើ')}
              className="grid size-11 shrink-0 place-items-center rounded-full bg-blue-600 text-white transition hover:bg-blue-700 disabled:opacity-50"><Send className="size-5" /></button>
          </div>
        ) : (
        <div className="flex items-end gap-1 border-t border-slate-100 bg-white p-3">
          <input ref={imgRef} type="file" accept="image/*" hidden onChange={onPick} />
          <input ref={fileRef} type="file" hidden onChange={onPick} />
          <button type="button" onClick={() => imgRef.current?.click()} disabled={busy} title={T('Send a photo', 'ផ្ញើរូបភាព')}
            className="grid size-10 shrink-0 place-items-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-blue-600 disabled:opacity-40"><ImagePlus className="size-5" /></button>
          <button type="button" onClick={() => fileRef.current?.click()} disabled={busy} title={T('Attach a file', 'ភ្ជាប់ឯកសារ')}
            className="grid size-10 shrink-0 place-items-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-blue-600 disabled:opacity-40"><Paperclip className="size-5" /></button>
          <button type="button" onClick={shareLocation} disabled={busy} title={T('Share location', 'ចែករំលែកទីតាំង')}
            className="grid size-10 shrink-0 place-items-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-blue-600 disabled:opacity-40"><MapPin className="size-5" /></button>
          <button type="button" onClick={startRec} disabled={busy} title={T('Record a voice message', 'ថតសារសំឡេង')}
            className="grid size-10 shrink-0 place-items-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-blue-600 disabled:opacity-40"><Mic className="size-5" /></button>
          <AiWrite text={text} setText={setText} context={chatContext(state.messages)} T={T} disabled={busy} />
          <Textarea rows={1} value={text} onChange={(e) => setText(e.target.value)} placeholder={T('Write a message…', 'សរសេរសារ…')}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
            className="max-h-32 min-h-11 flex-1 resize-none rounded-2xl" maxLength={2000} />
          <button type="button" onClick={send} disabled={!text.trim() || busy}
            className={cx('grid size-11 shrink-0 place-items-center rounded-full text-white transition', text.trim() && !busy ? 'bg-blue-600 hover:bg-blue-700' : 'bg-slate-300')}>
            <Send className="size-5" />
          </button>
        </div>
        )}
        </>
      )}
      <ConfirmDialog open={!!delTarget} onClose={() => setDelTarget(null)} title={T('Delete message?', 'លុបសារ?')}
        message={T('This message will be removed for everyone.', 'សារនេះនឹងត្រូវលុបចេញសម្រាប់គ្រប់គ្នា។')} confirmLabel={T('Delete', 'លុប')} onConfirm={doDelete} />
    </div>
  );
}
