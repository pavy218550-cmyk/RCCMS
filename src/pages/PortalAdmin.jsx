import { useEffect, useRef, useState } from 'react';
import { MessagesSquare, LayoutGrid, Tags, Send, Plus, Pencil, Trash2, Building2, Lock, Unlock, UserRound, Newspaper, Star, Handshake, Paperclip, ImagePlus, MapPin } from 'lucide-react';
import MessageBubble, { ComposerBanner } from '../components/MessageBubble.jsx';
import AiWrite, { chatContext } from '../components/AiWrite.jsx';
import BookingPanel from '../components/BookingPanel.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useAuth } from '../lib/auth.jsx';
import { api } from '../lib/api.js';
import { PageHeader, Tabs, Card, Button, Field, Input, Textarea, Loading, Empty, Modal, ConfirmDialog, useToast, useAsync, cx } from '../components/ui.jsx';

const time = (s) => (s ? s.replace('T', ' ').slice(0, 16) : '');
const money = (v) => (v == null ? '' : '$' + Number(v).toLocaleString('en-US'));

export default function PortalAdmin() {
  const { lang } = useI18n();
  const { can } = useAuth();
  const km = lang === 'km';
  const T = (en, k) => (km ? k : en);
  const [tab, setTab] = useState('threads');
  const editable = can('portal', 'edit');
  const tabs = [
    { value: 'threads', label: T('Messages', 'សារ'), icon: MessagesSquare },
    { value: 'showcase', label: T('Showcase', 'ស្នាដៃ'), icon: LayoutGrid },
    { value: 'services', label: T('Services', 'សេវា'), icon: Tags },
    { value: 'news', label: T('News', 'ព័ត៌មាន'), icon: Newspaper },
    { value: 'partners', label: T('Partners', 'ដៃគូ'), icon: Handshake },
    { value: 'testimonials', label: T('Reviews', 'មតិយោបល់'), icon: Star },
  ];
  return (
    <div className="space-y-5">
      <PageHeader icon={MessagesSquare} title={T('Customer portal', 'វិបផតថលអតិថិជន')} subtitle={T('Finished-work showcase, service prices, and customer negotiations.', 'ស្នាដៃ តម្លៃសេវា និងការចរចាជាមួយអតិថិជន។')} />
      <Tabs tabs={tabs} value={tab} onChange={setTab} />
      {tab === 'threads' && <Threads km={km} T={T} editable={editable} />}
      {tab === 'showcase' && <Showcase km={km} T={T} editable={editable} />}
      {tab === 'services' && <Services km={km} T={T} editable={editable} />}
      {tab === 'news' && <News km={km} T={T} editable={editable} />}
      {tab === 'partners' && <Partners km={km} T={T} editable={editable} />}
      {tab === 'testimonials' && <Testimonials km={km} T={T} editable={editable} />}
    </div>
  );
}

// ------------------------------------------------------------------ Messages (staff side)
function Threads({ km, T, editable }) {
  const { data: threads, loading, reload } = useAsync(() => api.get('/portal/threads'), []);
  // A link from the dashboard opens that conversation directly (/portal?thread=<id>).
  const [active, setActive] = useState(() => new URLSearchParams(window.location.search).get('thread'));
  return (
    <div className="grid gap-5 lg:grid-cols-[340px_1fr]">
      <div className="space-y-2">
        {loading ? <Loading rows={4} /> : (threads || []).length === 0 ? <Empty icon={MessagesSquare} title={T('No customer messages yet', 'មិនទាន់មានសារពីអតិថិជន')} /> : (
          (threads || []).map((t) => (
            <button key={t.id} type="button" onClick={() => setActive(t.id)}
              className={cx('flex w-full flex-col gap-1 rounded-xl border p-3 text-left transition', t.id === active ? 'border-sky-300 bg-sky-50' : 'border-slate-200 bg-white hover:bg-slate-50')}>
              <div className="flex items-center gap-2">
                <span className="truncate text-sm font-bold text-navy-800">{t.subject}</span>
                {Number(t.unread) > 0 && <span className="grid size-5 shrink-0 place-items-center rounded-full bg-rose-500 text-[10px] font-extrabold text-white">{t.unread}</span>}
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <UserRound className="size-3.5 text-slate-400" /><span className="truncate">{t.customer_name || t.customer_email}</span>
              </div>
              <div className="flex items-center gap-2 text-[11px] text-slate-400">
                <span className={cx('rounded px-1.5 py-0.5 font-bold', t.status === 'OPEN' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500')}>{t.status === 'OPEN' ? T('Open', 'បើក') : T('Closed', 'បិទ')}</span>
                <span>{time(t.last_at)}</span>
              </div>
            </button>
          ))
        )}
      </div>
      <div>
        {active ? <StaffConversation key={active} id={active} km={km} T={T} editable={editable} onChanged={reload} />
          : <div className="flex h-72 items-center justify-center rounded-2xl border border-dashed border-slate-200 text-sm text-slate-400">{T('Select a message', 'ជ្រើសសារមួយ')}</div>}
      </div>
    </div>
  );
}

function StaffConversation({ id, km, T, editable, onChanged }) {
  const toast = useToast();
  const [state, setState] = useState({ loading: true, thread: null, messages: [], booking: null });
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState(null);
  const [editing, setEditing] = useState(null);
  const [delTarget, setDelTarget] = useState(null);
  const endRef = useRef(null);
  const fileRef = useRef(null);
  const imgRef = useRef(null);
  const load = async () => {
    try { const r = await api.get(`/portal/threads/${id}`); setState({ loading: false, thread: r.thread, messages: r.messages, booking: r.booking }); }
    catch (e) { setState({ loading: false, thread: null, messages: [], booking: null }); toast.error(e.message || 'Error'); }
  };
  useEffect(() => { setState({ loading: true, thread: null, messages: [] }); load(); const t = setInterval(load, 15000); return () => clearInterval(t); /* eslint-disable-next-line */ }, [id]);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [state.messages.length]);
  const send = async () => {
    const body = text.trim(); if (!body) return;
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
  const shareLocation = () => {
    if (!navigator.geolocation) { toast.error(T('Location is not supported here', 'មិនស្គាល់ទីតាំងនៅទីនេះ')); return; }
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => { const fd = new FormData(); fd.append('lat', pos.coords.latitude); fd.append('lng', pos.coords.longitude); postForm(fd); },
      () => { setBusy(false); toast.error(T('Could not get your location', 'មិនអាចទទួលទីតាំងបានទេ')); },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };
  const setStatus = async (status) => {
    try { await api.put(`/portal/threads/${id}`, { status }); await load(); onChanged?.(); toast.success(T('Updated', 'បានធ្វើបច្ចុប្បន្នភាព')); }
    catch (e) { toast.error(e.message || 'Error'); }
  };
  if (state.loading) return <Loading rows={5} />;
  if (!state.thread) return <Empty title={T('Not found', 'រកមិនឃើញ')} />;
  const closed = state.thread.status === 'CLOSED';
  const byId = Object.fromEntries(state.messages.map((x) => [x.id, x]));
  return (
    <div className="flex h-[70vh] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50/80 px-4 py-3">
        <div className="min-w-0 flex-1">
          <div className="truncate font-extrabold text-navy-800">{state.thread.subject}</div>
          <div className="truncate text-xs font-semibold text-slate-400">{state.thread.customer_name} · {state.thread.customer_email}</div>
        </div>
        {editable && (closed
          ? <Button size="sm" variant="ghost" icon={Unlock} onClick={() => setStatus('OPEN')}>{T('Reopen', 'បើកវិញ')}</Button>
          : <Button size="sm" variant="ghost" icon={Lock} onClick={() => setStatus('CLOSED')}>{T('Close', 'បិទ')}</Button>)}
      </div>
      <BookingPanel booking={state.booking} threadId={id} canEdit={editable} km={km} onChanged={load} />
      <div className="no-scrollbar flex-1 space-y-3 overflow-y-auto bg-gradient-to-b from-slate-50/50 to-white px-4 py-4">
        {state.messages.map((m) => {
          const staff = m.from_side === 'STAFF';
          return (
            <MessageBubble key={m.id} m={m} mine={staff} T={T} accent="sky" byId={byId}
              leftLabel={<div className="mb-0.5 flex items-center gap-1 text-[11px] font-bold text-slate-500"><UserRound className="size-3" />{state.thread.customer_name}</div>}
              onReply={editable && !closed ? startReply : undefined}
              onEdit={editable && !closed && m.own && m.kind === 'TEXT' ? startEdit : undefined}
              onDelete={editable && !closed ? setDelTarget : undefined} />
          );
        })}
        <div ref={endRef} />
      </div>
      {!editable ? <div className="border-t border-slate-100 px-4 py-3 text-center text-xs text-slate-400">{T('You can read these but not reply.', 'អ្នកអាចអានប៉ុណ្ណោះ មិនអាចឆ្លើយតបទេ។')}</div>
        : closed ? <div className="border-t border-slate-100 px-4 py-3 text-center text-sm text-slate-400">{T('Closed — reopen to reply.', 'បានបិទ — បើកវិញដើម្បីឆ្លើយ។')}</div>
          : (
            <>
            <ComposerBanner mode={editing ? 'edit' : reply ? 'reply' : null} target={editing || reply} T={T} onCancel={cancelCompose} />
            <div className="flex items-end gap-1 border-t border-slate-100 p-3">
              <input ref={imgRef} type="file" accept="image/*" hidden onChange={onPick} />
              <input ref={fileRef} type="file" hidden onChange={onPick} />
              <button type="button" onClick={() => imgRef.current?.click()} disabled={busy} title={T('Send a photo', 'ផ្ញើរូបភាព')}
                className="grid size-10 shrink-0 place-items-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-sky-600 disabled:opacity-40"><ImagePlus className="size-5" /></button>
              <button type="button" onClick={() => fileRef.current?.click()} disabled={busy} title={T('Attach a file', 'ភ្ជាប់ឯកសារ')}
                className="grid size-10 shrink-0 place-items-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-sky-600 disabled:opacity-40"><Paperclip className="size-5" /></button>
              <button type="button" onClick={shareLocation} disabled={busy} title={T('Share location', 'ចែករំលែកទីតាំង')}
                className="grid size-10 shrink-0 place-items-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-sky-600 disabled:opacity-40"><MapPin className="size-5" /></button>
              <AiWrite text={text} setText={setText} context={chatContext(state.messages)} T={T} disabled={busy} />
              <Textarea rows={1} value={text} onChange={(e) => setText(e.target.value)} placeholder={T('Reply to the customer…', 'ឆ្លើយតបអតិថិជន…')}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} className="max-h-32 min-h-11 flex-1 resize-none" maxLength={2000} />
              <Button icon={Send} loading={busy} onClick={send} disabled={!text.trim()}>{T('Send', 'ផ្ញើ')}</Button>
            </div>
            </>
          )}
      <ConfirmDialog open={!!delTarget} onClose={() => setDelTarget(null)} title={T('Delete message?', 'លុបសារ?')}
        message={T('This message will be removed for everyone.', 'សារនេះនឹងត្រូវលុបចេញសម្រាប់គ្រប់គ្នា។')} confirmLabel={T('Delete', 'លុប')} onConfirm={doDelete} />
    </div>
  );
}

// ------------------------------------------------------------------ Showcase CRUD
const BLANK_SHOW = { title_km: '', title_en: '', summary_km: '', summary_en: '', location: '', value_usd: '', completed_on: '', cover_url: '', published: true, sort_order: 0 };
function Showcase({ km, T, editable }) {
  const toast = useToast();
  const { data, loading, reload } = useAsync(() => api.get('/portal/manage/showcase'), []);
  const [edit, setEdit] = useState(null);
  const [del, setDel] = useState(null);
  const items = data || [];
  const save = async (f) => {
    const body = { ...f, value_usd: f.value_usd === '' ? null : Number(f.value_usd), completed_on: f.completed_on || null, sort_order: Number(f.sort_order) || 0 };
    if (f.id) await api.put(`/portal/manage/showcase/${f.id}`, body); else await api.post('/portal/manage/showcase', body);
    setEdit(null); reload(); toast.success(T('Saved', 'បានរក្សាទុក'));
  };
  const remove = async () => { await api.del(`/portal/manage/showcase/${del.id}`); setDel(null); reload(); toast.success(T('Deleted', 'បានលុប')); };
  return (
    <Card title={T('Finished-work showcase', 'ស្នាដៃដែលសម្រេចរួច')} icon={LayoutGrid}
      action={editable && <Button size="sm" icon={Plus} onClick={() => setEdit({ ...BLANK_SHOW })}>{T('Add', 'បន្ថែម')}</Button>}>
      {loading ? <Loading rows={4} /> : items.length === 0 ? <Empty title={T('Nothing yet', 'មិនទាន់មាន')} /> : (
        <div className="divide-y divide-slate-100">
          {items.map((p) => (
            <div key={p.id} className="flex items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2"><span className="truncate font-bold text-navy-800">{km ? p.title_km : (p.title_en || p.title_km)}</span>
                  {p.published !== 'Y' && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500">{T('Hidden', 'លាក់')}</span>}</div>
                <div className="truncate text-xs text-slate-500">{p.location} {p.value_usd ? `· ${money(p.value_usd)}` : ''} {p.completed_on ? `· ${p.completed_on}` : ''}</div>
              </div>
              {editable && <>
                <button type="button" onClick={() => setEdit({ ...BLANK_SHOW, ...p, published: p.published === 'Y', title_en: p.title_en || '', summary_en: p.summary_en || '', summary_km: p.summary_km || '', location: p.location || '', cover_url: p.cover_url || '', value_usd: p.value_usd ?? '', completed_on: p.completed_on || '', sort_order: p.sort_order ?? 0 })} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-sky-600"><Pencil className="size-4" /></button>
                <button type="button" onClick={() => setDel(p)} className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 className="size-4" /></button>
              </>}
            </div>
          ))}
        </div>
      )}
      {edit && <ShowForm km={km} T={T} value={edit} onClose={() => setEdit(null)} onSave={save} />}
      <ConfirmDialog open={!!del} title={T('Delete this item?', 'លុបធាតុនេះ?')} tone="danger" onClose={() => setDel(null)} onConfirm={remove} confirmLabel={T('Delete', 'លុប')} />
    </Card>
  );
}
function ShowForm({ km, T, value, onClose, onSave }) {
  const [f, setF] = useState(value);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e?.target ? e.target.value : e });
  const submit = async () => { if (f.title_km.trim().length < 1) return; setBusy(true); try { await onSave(f); } finally { setBusy(false); } };
  return (
    <Modal open onClose={() => !busy && onClose()} title={f.id ? T('Edit project', 'កែគម្រោង') : T('Add project', 'បន្ថែមគម្រោង')}
      footer={<><Button variant="ghost" onClick={onClose} disabled={busy}>{T('Cancel', 'បោះបង់')}</Button><Button onClick={submit} loading={busy}>{T('Save', 'រក្សាទុក')}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={T('Title (Khmer)', 'ចំណងជើង (ខ្មែរ)')} required className="sm:col-span-2"><Input value={f.title_km} onChange={set('title_km')} maxLength={320} /></Field>
        <Field label={T('Title (English)', 'ចំណងជើង (អង់គ្លេស)')} className="sm:col-span-2"><Input value={f.title_en} onChange={set('title_en')} maxLength={160} /></Field>
        <Field label={T('Summary (Khmer)', 'សេចក្តីសង្ខេប (ខ្មែរ)')} className="sm:col-span-2"><Textarea rows={2} value={f.summary_km} onChange={set('summary_km')} maxLength={600} /></Field>
        <Field label={T('Location', 'ទីតាំង')}><Input value={f.location} onChange={set('location')} maxLength={200} /></Field>
        <Field label={T('Value (USD)', 'តម្លៃ (ដុល្លារ)')}><Input type="number" value={f.value_usd} onChange={set('value_usd')} /></Field>
        <Field label={T('Completed on', 'បញ្ចប់នៅ')}><Input type="date" value={f.completed_on} onChange={set('completed_on')} /></Field>
        <Field label={T('Order', 'លំដាប់')}><Input type="number" value={f.sort_order} onChange={set('sort_order')} /></Field>
        <Field label={T('Cover image URL', 'URL រូបភាព')} className="sm:col-span-2"><Input value={f.cover_url} onChange={set('cover_url')} maxLength={500} placeholder="https://…" /></Field>
        <label className="flex items-center gap-2 text-sm font-semibold text-slate-600 sm:col-span-2"><input type="checkbox" className="size-4 rounded accent-sky-600" checked={f.published} onChange={(e) => setF({ ...f, published: e.target.checked })} />{T('Published (visible to customers)', 'បានផ្សាយ (អតិថិជនឃើញ)')}</label>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------ Services CRUD
const BLANK_SVC = { name_km: '', name_en: '', desc_km: '', desc_en: '', unit_km: '', unit_en: '', price_from: '', price_to: '', image_url: '', published: true, sort_order: 0 };
function Services({ km, T, editable }) {
  const toast = useToast();
  const { data, loading, reload } = useAsync(() => api.get('/portal/manage/services'), []);
  const [edit, setEdit] = useState(null);
  const [del, setDel] = useState(null);
  const items = data || [];
  const save = async (f) => {
    const body = { ...f, price_from: f.price_from === '' ? null : Number(f.price_from), price_to: f.price_to === '' ? null : Number(f.price_to), sort_order: Number(f.sort_order) || 0 };
    if (f.id) await api.put(`/portal/manage/services/${f.id}`, body); else await api.post('/portal/manage/services', body);
    setEdit(null); reload(); toast.success(T('Saved', 'បានរក្សាទុក'));
  };
  const remove = async () => { await api.del(`/portal/manage/services/${del.id}`); setDel(null); reload(); toast.success(T('Deleted', 'បានលុប')); };
  return (
    <Card title={T('Services & prices', 'សេវា និងតម្លៃ')} icon={Tags}
      action={editable && <Button size="sm" icon={Plus} onClick={() => setEdit({ ...BLANK_SVC })}>{T('Add', 'បន្ថែម')}</Button>}>
      {loading ? <Loading rows={4} /> : items.length === 0 ? <Empty title={T('Nothing yet', 'មិនទាន់មាន')} /> : (
        <div className="divide-y divide-slate-100">
          {items.map((s) => (
            <div key={s.id} className="flex items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2"><span className="truncate font-bold text-navy-800">{km ? s.name_km : (s.name_en || s.name_km)}</span>
                  {s.published !== 'Y' && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500">{T('Hidden', 'លាក់')}</span>}</div>
                <div className="truncate text-xs text-slate-500">{s.price_from != null ? money(s.price_from) : ''}{s.price_to != null ? ` – ${money(s.price_to)}` : ''} {km ? s.unit_km : s.unit_en}</div>
              </div>
              {editable && <>
                <button type="button" onClick={() => setEdit({ ...BLANK_SVC, ...s, published: s.published === 'Y', name_en: s.name_en || '', desc_km: s.desc_km || '', desc_en: s.desc_en || '', unit_km: s.unit_km || '', unit_en: s.unit_en || '', image_url: s.image_url || '', price_from: s.price_from ?? '', price_to: s.price_to ?? '', sort_order: s.sort_order ?? 0 })} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-sky-600"><Pencil className="size-4" /></button>
                <button type="button" onClick={() => setDel(s)} className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 className="size-4" /></button>
              </>}
            </div>
          ))}
        </div>
      )}
      {edit && <SvcForm km={km} T={T} value={edit} onClose={() => setEdit(null)} onSave={save} />}
      <ConfirmDialog open={!!del} title={T('Delete this service?', 'លុបសេវានេះ?')} tone="danger" onClose={() => setDel(null)} onConfirm={remove} confirmLabel={T('Delete', 'លុប')} />
    </Card>
  );
}
function SvcForm({ km, T, value, onClose, onSave }) {
  const [f, setF] = useState(value);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e?.target ? e.target.value : e });
  const submit = async () => { if (f.name_km.trim().length < 1) return; setBusy(true); try { await onSave(f); } finally { setBusy(false); } };
  return (
    <Modal open onClose={() => !busy && onClose()} title={f.id ? T('Edit service', 'កែសេវា') : T('Add service', 'បន្ថែមសេវា')}
      footer={<><Button variant="ghost" onClick={onClose} disabled={busy}>{T('Cancel', 'បោះបង់')}</Button><Button onClick={submit} loading={busy}>{T('Save', 'រក្សាទុក')}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={T('Name (Khmer)', 'ឈ្មោះ (ខ្មែរ)')} required className="sm:col-span-2"><Input value={f.name_km} onChange={set('name_km')} maxLength={320} /></Field>
        <Field label={T('Name (English)', 'ឈ្មោះ (អង់គ្លេស)')} className="sm:col-span-2"><Input value={f.name_en} onChange={set('name_en')} maxLength={160} /></Field>
        <Field label={T('Description (Khmer)', 'ការពិពណ៌នា (ខ្មែរ)')} className="sm:col-span-2"><Textarea rows={2} value={f.desc_km} onChange={set('desc_km')} maxLength={1000} /></Field>
        <Field label={T('Price from (USD)', 'តម្លៃចាប់ពី')}><Input type="number" value={f.price_from} onChange={set('price_from')} /></Field>
        <Field label={T('Price to (USD)', 'តម្លៃដល់')}><Input type="number" value={f.price_to} onChange={set('price_to')} /></Field>
        <Field label={T('Unit (Khmer)', 'ឯកតា (ខ្មែរ)')}><Input value={f.unit_km} onChange={set('unit_km')} maxLength={120} placeholder={T('e.g. per km', 'ឧ. ក្នុង ១ គម')} /></Field>
        <Field label={T('Order', 'លំដាប់')}><Input type="number" value={f.sort_order} onChange={set('sort_order')} /></Field>
        <Field label={T('Image URL', 'URL រូបភាព')} className="sm:col-span-2"><Input value={f.image_url} onChange={set('image_url')} maxLength={500} placeholder="https://…" /></Field>
        <label className="flex items-center gap-2 text-sm font-semibold text-slate-600 sm:col-span-2"><input type="checkbox" className="size-4 rounded accent-sky-600" checked={f.published} onChange={(e) => setF({ ...f, published: e.target.checked })} />{T('Published (visible to customers)', 'បានផ្សាយ (អតិថិជនឃើញ)')}</label>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------ News CRUD
const BLANK_NEWS = { title_km: '', title_en: '', excerpt_km: '', excerpt_en: '', body_km: '', body_en: '', image_url: '', published_on: '', published: true, sort_order: 0 };
function News({ km, T, editable }) {
  const toast = useToast();
  const { data, loading, reload } = useAsync(() => api.get('/portal/manage/news'), []);
  const [edit, setEdit] = useState(null);
  const [del, setDel] = useState(null);
  const items = data || [];
  const save = async (f) => {
    const body = { ...f, published_on: f.published_on || null, sort_order: Number(f.sort_order) || 0 };
    if (f.id) await api.put(`/portal/manage/news/${f.id}`, body); else await api.post('/portal/manage/news', body);
    setEdit(null); reload(); toast.success(T('Saved', 'បានរក្សាទុក'));
  };
  const remove = async () => { await api.del(`/portal/manage/news/${del.id}`); setDel(null); reload(); toast.success(T('Deleted', 'បានលុប')); };
  return (
    <Card title={T('News & updates', 'ព័ត៌មាន និងបច្ចុប្បន្នភាព')} icon={Newspaper}
      action={editable && <Button size="sm" icon={Plus} onClick={() => setEdit({ ...BLANK_NEWS })}>{T('Add', 'បន្ថែម')}</Button>}>
      {loading ? <Loading rows={4} /> : items.length === 0 ? <Empty title={T('Nothing yet', 'មិនទាន់មាន')} /> : (
        <div className="divide-y divide-slate-100">
          {items.map((n) => (
            <div key={n.id} className="flex items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2"><span className="truncate font-bold text-navy-800">{km ? n.title_km : (n.title_en || n.title_km)}</span>
                  {n.published !== 'Y' && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500">{T('Hidden', 'លាក់')}</span>}</div>
                <div className="truncate text-xs text-slate-500">{n.published_on || ''}</div>
              </div>
              {editable && <>
                <button type="button" onClick={() => setEdit({ ...BLANK_NEWS, ...n, published: n.published === 'Y', title_en: n.title_en || '', excerpt_km: n.excerpt_km || '', excerpt_en: n.excerpt_en || '', body_km: n.body_km || '', body_en: n.body_en || '', image_url: n.image_url || '', published_on: n.published_on || '', sort_order: n.sort_order ?? 0 })} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-sky-600"><Pencil className="size-4" /></button>
                <button type="button" onClick={() => setDel(n)} className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 className="size-4" /></button>
              </>}
            </div>
          ))}
        </div>
      )}
      {edit && <NewsForm km={km} T={T} value={edit} onClose={() => setEdit(null)} onSave={save} />}
      <ConfirmDialog open={!!del} title={T('Delete this post?', 'លុបព័ត៌មាននេះ?')} tone="danger" onClose={() => setDel(null)} onConfirm={remove} confirmLabel={T('Delete', 'លុប')} />
    </Card>
  );
}
function NewsForm({ km, T, value, onClose, onSave }) {
  const [f, setF] = useState(value);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e?.target ? e.target.value : e });
  const submit = async () => { if (f.title_km.trim().length < 1) return; setBusy(true); try { await onSave(f); } finally { setBusy(false); } };
  return (
    <Modal open onClose={() => !busy && onClose()} title={f.id ? T('Edit post', 'កែព័ត៌មាន') : T('Add post', 'បន្ថែមព័ត៌មាន')}
      footer={<><Button variant="ghost" onClick={onClose} disabled={busy}>{T('Cancel', 'បោះបង់')}</Button><Button onClick={submit} loading={busy}>{T('Save', 'រក្សាទុក')}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={T('Title (Khmer)', 'ចំណងជើង (ខ្មែរ)')} required className="sm:col-span-2"><Input value={f.title_km} onChange={set('title_km')} maxLength={400} /></Field>
        <Field label={T('Title (English)', 'ចំណងជើង (អង់គ្លេស)')} className="sm:col-span-2"><Input value={f.title_en} onChange={set('title_en')} maxLength={200} /></Field>
        <Field label={T('Summary (Khmer)', 'សេចក្តីសង្ខេប (ខ្មែរ)')} className="sm:col-span-2"><Textarea rows={2} value={f.excerpt_km} onChange={set('excerpt_km')} maxLength={600} /></Field>
        <Field label={T('Body (Khmer)', 'ខ្លឹមសារ (ខ្មែរ)')} className="sm:col-span-2"><Textarea rows={4} value={f.body_km} onChange={set('body_km')} maxLength={8000} /></Field>
        <Field label={T('Date', 'កាលបរិច្ឆេទ')}><Input type="date" value={f.published_on} onChange={set('published_on')} /></Field>
        <Field label={T('Order', 'លំដាប់')}><Input type="number" value={f.sort_order} onChange={set('sort_order')} /></Field>
        <Field label={T('Image URL', 'URL រូបភាព')} className="sm:col-span-2"><Input value={f.image_url} onChange={set('image_url')} maxLength={500} placeholder="https://…" /></Field>
        <label className="flex items-center gap-2 text-sm font-semibold text-slate-600 sm:col-span-2"><input type="checkbox" className="size-4 rounded accent-sky-600" checked={f.published} onChange={(e) => setF({ ...f, published: e.target.checked })} />{T('Published (visible to customers)', 'បានផ្សាយ (អតិថិជនឃើញ)')}</label>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------ Partners CRUD
const BLANK_PARTNER = { name: '', logo_url: '', website: '', published: true, sort_order: 0 };
function Partners({ km, T, editable }) {
  const toast = useToast();
  const { data, loading, reload } = useAsync(() => api.get('/portal/manage/partners'), []);
  const [edit, setEdit] = useState(null);
  const [del, setDel] = useState(null);
  const items = data || [];
  const save = async (f) => {
    const body = { ...f, sort_order: Number(f.sort_order) || 0 };
    if (f.id) await api.put(`/portal/manage/partners/${f.id}`, body); else await api.post('/portal/manage/partners', body);
    setEdit(null); reload(); toast.success(T('Saved', 'បានរក្សាទុក'));
  };
  const remove = async () => { await api.del(`/portal/manage/partners/${del.id}`); setDel(null); reload(); toast.success(T('Deleted', 'បានលុប')); };
  return (
    <Card title={T('Partners & brands', 'ដៃគូ និងម៉ាក')} icon={Handshake}
      action={editable && <Button size="sm" icon={Plus} onClick={() => setEdit({ ...BLANK_PARTNER })}>{T('Add', 'បន្ថែម')}</Button>}>
      {loading ? <Loading rows={3} /> : items.length === 0 ? <Empty title={T('Nothing yet', 'មិនទាន់មាន')} /> : (
        <div className="divide-y divide-slate-100">
          {items.map((p) => (
            <div key={p.id} className="flex items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2"><span className="truncate font-bold text-navy-800">{p.name}</span>
                  {p.published !== 'Y' && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500">{T('Hidden', 'លាក់')}</span>}</div>
                {p.website && <div className="truncate text-xs text-slate-500">{p.website}</div>}
              </div>
              {editable && <>
                <button type="button" onClick={() => setEdit({ ...BLANK_PARTNER, ...p, published: p.published === 'Y', logo_url: p.logo_url || '', website: p.website || '', sort_order: p.sort_order ?? 0 })} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-sky-600"><Pencil className="size-4" /></button>
                <button type="button" onClick={() => setDel(p)} className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 className="size-4" /></button>
              </>}
            </div>
          ))}
        </div>
      )}
      {edit && <PartnerForm km={km} T={T} value={edit} onClose={() => setEdit(null)} onSave={save} />}
      <ConfirmDialog open={!!del} title={T('Delete this partner?', 'លុបដៃគូនេះ?')} tone="danger" onClose={() => setDel(null)} onConfirm={remove} confirmLabel={T('Delete', 'លុប')} />
    </Card>
  );
}
function PartnerForm({ km, T, value, onClose, onSave }) {
  const [f, setF] = useState(value);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e?.target ? e.target.value : e });
  const submit = async () => { if (f.name.trim().length < 1) return; setBusy(true); try { await onSave(f); } finally { setBusy(false); } };
  return (
    <Modal open onClose={() => !busy && onClose()} title={f.id ? T('Edit partner', 'កែដៃគូ') : T('Add partner', 'បន្ថែមដៃគូ')}
      footer={<><Button variant="ghost" onClick={onClose} disabled={busy}>{T('Cancel', 'បោះបង់')}</Button><Button onClick={submit} loading={busy}>{T('Save', 'រក្សាទុក')}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={T('Name', 'ឈ្មោះ')} required className="sm:col-span-2"><Input value={f.name} onChange={set('name')} maxLength={120} placeholder="e.g. CAT" /></Field>
        <Field label={T('Logo image URL', 'URL និមិត្តសញ្ញា')} className="sm:col-span-2"><Input value={f.logo_url} onChange={set('logo_url')} maxLength={500} placeholder="https://… (optional)" /></Field>
        <Field label={T('Website', 'គេហទំព័រ')}><Input value={f.website} onChange={set('website')} maxLength={300} placeholder="https://…" /></Field>
        <Field label={T('Order', 'លំដាប់')}><Input type="number" value={f.sort_order} onChange={set('sort_order')} /></Field>
        <label className="flex items-center gap-2 text-sm font-semibold text-slate-600 sm:col-span-2"><input type="checkbox" className="size-4 rounded accent-sky-600" checked={f.published} onChange={(e) => setF({ ...f, published: e.target.checked })} />{T('Published (visible to customers)', 'បានផ្សាយ (អតិថិជនឃើញ)')}</label>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------ Testimonials CRUD
const BLANK_TESTI = { author: '', role_km: '', role_en: '', quote_km: '', quote_en: '', photo_url: '', rating: 5, published: true, sort_order: 0 };
function Testimonials({ km, T, editable }) {
  const toast = useToast();
  const { data, loading, reload } = useAsync(() => api.get('/portal/manage/testimonials'), []);
  const [edit, setEdit] = useState(null);
  const [del, setDel] = useState(null);
  const items = data || [];
  const save = async (f) => {
    const body = { ...f, rating: Number(f.rating) || 5, sort_order: Number(f.sort_order) || 0 };
    if (f.id) await api.put(`/portal/manage/testimonials/${f.id}`, body); else await api.post('/portal/manage/testimonials', body);
    setEdit(null); reload(); toast.success(T('Saved', 'បានរក្សាទុក'));
  };
  const remove = async () => { await api.del(`/portal/manage/testimonials/${del.id}`); setDel(null); reload(); toast.success(T('Deleted', 'បានលុប')); };
  return (
    <Card title={T('Client reviews', 'មតិយោបល់អតិថិជន')} icon={Star}
      action={editable && <Button size="sm" icon={Plus} onClick={() => setEdit({ ...BLANK_TESTI })}>{T('Add', 'បន្ថែម')}</Button>}>
      {loading ? <Loading rows={3} /> : items.length === 0 ? <Empty title={T('Nothing yet', 'មិនទាន់មាន')} /> : (
        <div className="divide-y divide-slate-100">
          {items.map((t) => (
            <div key={t.id} className="flex items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2"><span className="truncate font-bold text-navy-800">{t.author}</span>
                  {t.published !== 'Y' && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500">{T('Hidden', 'លាក់')}</span>}</div>
                <div className="truncate text-xs text-slate-500">{km ? (t.quote_km || t.quote_en) : (t.quote_en || t.quote_km)}</div>
              </div>
              {editable && <>
                <button type="button" onClick={() => setEdit({ ...BLANK_TESTI, ...t, published: t.published === 'Y', role_km: t.role_km || '', role_en: t.role_en || '', quote_km: t.quote_km || '', quote_en: t.quote_en || '', photo_url: t.photo_url || '', rating: t.rating ?? 5, sort_order: t.sort_order ?? 0 })} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-sky-600"><Pencil className="size-4" /></button>
                <button type="button" onClick={() => setDel(t)} className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 className="size-4" /></button>
              </>}
            </div>
          ))}
        </div>
      )}
      {edit && <TestiForm km={km} T={T} value={edit} onClose={() => setEdit(null)} onSave={save} />}
      <ConfirmDialog open={!!del} title={T('Delete this review?', 'លុបមតិនេះ?')} tone="danger" onClose={() => setDel(null)} onConfirm={remove} confirmLabel={T('Delete', 'លុប')} />
    </Card>
  );
}
function TestiForm({ km, T, value, onClose, onSave }) {
  const [f, setF] = useState(value);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e?.target ? e.target.value : e });
  const submit = async () => { if (f.author.trim().length < 1) return; setBusy(true); try { await onSave(f); } finally { setBusy(false); } };
  return (
    <Modal open onClose={() => !busy && onClose()} title={f.id ? T('Edit review', 'កែមតិ') : T('Add review', 'បន្ថែមមតិ')}
      footer={<><Button variant="ghost" onClick={onClose} disabled={busy}>{T('Cancel', 'បោះបង់')}</Button><Button onClick={submit} loading={busy}>{T('Save', 'រក្សាទុក')}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={T('Author', 'ឈ្មោះអ្នកផ្តល់មតិ')} required><Input value={f.author} onChange={set('author')} maxLength={200} /></Field>
        <Field label={T('Role (Khmer)', 'តួនាទី (ខ្មែរ)')}><Input value={f.role_km} onChange={set('role_km')} maxLength={320} /></Field>
        <Field label={T('Quote (Khmer)', 'មតិ (ខ្មែរ)')} className="sm:col-span-2"><Textarea rows={3} value={f.quote_km} onChange={set('quote_km')} maxLength={1000} /></Field>
        <Field label={T('Quote (English)', 'មតិ (អង់គ្លេស)')} className="sm:col-span-2"><Textarea rows={3} value={f.quote_en} onChange={set('quote_en')} maxLength={1000} /></Field>
        <Field label={T('Rating (1-5)', 'ពិន្ទុ (1-5)')}><Input type="number" min="1" max="5" value={f.rating} onChange={set('rating')} /></Field>
        <Field label={T('Order', 'លំដាប់')}><Input type="number" value={f.sort_order} onChange={set('sort_order')} /></Field>
        <Field label={T('Photo URL', 'URL រូបថត')} className="sm:col-span-2"><Input value={f.photo_url} onChange={set('photo_url')} maxLength={500} placeholder="https://…" /></Field>
        <label className="flex items-center gap-2 text-sm font-semibold text-slate-600 sm:col-span-2"><input type="checkbox" className="size-4 rounded accent-sky-600" checked={f.published} onChange={(e) => setF({ ...f, published: e.target.checked })} />{T('Published (visible to customers)', 'បានផ្សាយ (អតិថិជនឃើញ)')}</label>
      </div>
    </Modal>
  );
}
