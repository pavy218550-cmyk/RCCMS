// Recycle bin (ធុងសំរាម): everything deleted in the app can be brought back.
// Staff ask for it (with a reason); only the Super Admin restores or refuses.
import { useMemo, useState } from 'react';
import { Trash2, Undo2, Send, XCircle, ShieldCheck, Search, Lock, CheckSquare, Square } from 'lucide-react';
import { api } from '../lib/api.js';
import { useI18n } from '../lib/i18n.jsx';
import { dateTime } from '../lib/format.js';
import { Button, Card, Empty, ErrorBox, Field, Input, Loading, Modal, PageHeader, Select, Tabs, Textarea, cx, useAsync, useToast } from '../components/ui.jsx';

const TABLES = {
  employee_documents: ['Document', 'ឯកសារ'], employee_photos: ['ID-card photo', 'រូបកាត'], project_sites: ['Project site', 'ទីតាំងការដ្ឋាន'],
  roles: ['Role', 'តួនាទី'], user_avatars: ['Profile photo', 'រូបប្រវត្តិរូប'], payrolls: ['Payroll lines', 'បញ្ជីប្រាក់ខែ'], payroll_items: ['Payroll items', 'ធាតុប្រាក់ខែ'],
  role_permissions: ['Role permissions', 'សិទ្ធិតួនាទី'], employee_skills: ['Employee skills', 'ជំនាញបុគ្គលិក'],
  employee_signatures: ['Signature', 'ហត្ថលេខា'], portal_showcase: ['Showcase', 'ស្នាដៃ'], portal_services: ['Service', 'សេវាកម្ម'], portal_news: ['News', 'ព័ត៌មាន'],
  portal_partners: ['Partner', 'ដៃគូ'], portal_testimonials: ['Testimonial', 'មតិអតិថិជន'],
};
const typeName = (t, km) => (TABLES[t] || [t, t])[km ? 1 : 0];
const STATUS = {
  DELETED: ['Deleted', 'បានលុប', 'bg-slate-100 text-slate-700'], REQUESTED: ['Restore requested', 'កំពុងស្នើយកមកវិញ', 'bg-amber-100 text-amber-800'],
  RESTORED: ['Restored', 'បានយកមកវិញ', 'bg-green-100 text-green-800'], REFUSED: ['Refused', 'បានបដិសេធ', 'bg-red-100 text-red-700'],
};
const size = (b) => (b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);

export default function RecycleBin() {
  const { lang } = useI18n();
  const km = lang === 'km';
  const toast = useToast();
  const [tab, setTab] = useState('');
  const [f, setF] = useState({ user: '', type: '', q: '', from: '', to: '' });
  const qs = useMemo(() => new URLSearchParams(Object.entries({ status: tab, ...f }).filter(([, v]) => v)).toString(), [tab, f]);
  const q = useAsync(() => api.get(`/recycle${qs ? `?${qs}` : ''}`), [qs]);
  const [picked, setPicked] = useState(() => new Set());
  const [batch, setBatch] = useState(null); // { ids, text, busy }
  const setFilter = (k) => (e) => { setPicked(new Set()); setF((x) => ({ ...x, [k]: e?.target ? e.target.value : e })); };
  const open = (q.data?.rows || []).filter((b) => b.status !== 'RESTORED');
  const toggle = (id) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const runBatch = async () => {
    setBatch((b) => ({ ...b, busy: true }));
    try {
      const r = await api.post('/recycle/restore-batch', { ids: batch.ids, note: batch.text || undefined, replace: !!batch.replace });
      if (r.failed.length) toast.error(`${L('Restored', 'បានយកមកវិញ')} ${r.restored} · ${L('could not restore', 'មិនអាចយកមកវិញ')} ${r.failed.length}: ${r.failed[0].error}`);
      else toast.success(`${L('Restored', 'បានយកមកវិញ')} ${r.restored}`);
      setBatch(null); setPicked(new Set()); q.reload();
    } catch (e) { toast.error(e); setBatch((b) => ({ ...b, busy: false })); }
  };
  const [dlg, setDlg] = useState(null); // { kind: 'request'|'restore'|'refuse', item, text }
  const L = (en, kh) => (km ? kh : en);
  const sa = q.data?.canRestore;

  const submit = async () => {
    const { kind, item, text } = dlg;
    try {
      if (kind === 'request') await api.post(`/recycle/${item.id}/request`, { reason: text });
      if (kind === 'restore') await api.post(`/recycle/${item.id}/restore`, { note: text || undefined, replace: !!dlg.conflict });
      if (kind === 'refuse') await api.post(`/recycle/${item.id}/refuse`, { note: text });
      toast.success({ request: L('Request sent to the Super Admin', 'បានផ្ញើសំណើទៅ Super Admin'), restore: L('Restored', 'បានយកមកវិញ'), refuse: L('Refused', 'បានបដិសេធ') }[kind]);
      setDlg(null); q.reload();
    } catch (e) {
      // A newer copy exists: ask once whether to swap it (the newer copy goes to the bin, nothing is lost).
      if (kind === 'restore' && e.code === 'RESTORE_CONFLICT' && !dlg.conflict) setDlg((x) => ({ ...x, conflict: true }));
      else toast.error(e);
    }
  };

  return (
    <>
      <PageHeader icon={Trash2} title={L('Recycle bin', 'ធុងសំរាម')}
        subtitle={sa
          ? L('Everything deleted in the system. Restore puts it back exactly as it was.', 'ទិន្នន័យទាំងអស់ដែលបានលុប។ «យកមកវិញ» ដាក់វាត្រឡប់ដូចដើមវិញទាំងស្រុង។')
          : L('What you deleted. Ask the Super Admin to bring something back.', 'អ្វីដែលអ្នកបានលុប។ ស្នើទៅ Super Admin ដើម្បីយកមកវិញ។')} />
      <div className="mb-3 flex items-center gap-2 rounded-xl bg-blue-50 px-3 py-2 text-xs text-blue-900 ring-1 ring-blue-200">
        <Lock className="size-4 shrink-0" />{L('Every deleted item is kept here for good: it cannot be removed from the bin, even by the database.', 'ទិន្នន័យដែលបានលុបទាំងអស់ត្រូវបានរក្សាទុកនៅទីនេះជារៀងរហូត — គ្មាននរណាអាចលុបវាចេញពីធុងសំរាមបានទេ សូម្បីតែក្នុង Database។')}
      </div>
      {sa && <DataHealth L={L} />}
      <Card className="mb-3 !p-3">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          <Select value={f.user} onChange={setFilter('user')} placeholder={`👤 ${L('Deleted by: everyone', 'លុបដោយ៖ គ្រប់គ្នា')}`}
              options={(q.data?.users || []).map((u) => ({ value: u.id || 'none', label: `${u.name || u.email || L('System', 'ប្រព័ន្ធ')} (${u.open}/${u.n})` }))} />
          <Select value={f.type} onChange={setFilter('type')} placeholder={`🗂 ${L('Type: all', 'ប្រភេទ៖ ទាំងអស់')}`}
              options={(q.data?.types || []).map((t) => ({ value: t.type, label: `${typeName(t.type, km)} (${t.open}/${t.n})` }))} />
          <label className="relative block"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <Input className="!pl-9" value={f.q} onChange={setFilter('q')} placeholder={L('Search name…', 'ស្វែងរកឈ្មោះ…')} /></label>
          <Input type="date" value={f.from} onChange={setFilter('from')} title={L('Deleted from', 'លុបចាប់ពី')} />
          <Input type="date" value={f.to} onChange={setFilter('to')} title={L('Deleted until', 'លុបរហូតដល់')} />
        </div>
        {sa && open.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2 text-sm">
            <button type="button" className="inline-flex items-center gap-1.5 font-semibold text-slate-600" onClick={() => setPicked(picked.size === open.length ? new Set() : new Set(open.map((b) => b.id)))}>
              {picked.size === open.length ? <CheckSquare className="size-4 text-blue-600" /> : <Square className="size-4" />}{L('Select all shown', 'ជ្រើសទាំងអស់ដែលបង្ហាញ')} ({open.length})
            </button>
            <span className="flex-1" />
            <Button size="sm" variant="success" icon={Undo2} disabled={!picked.size} onClick={() => setBatch({ ids: [...picked], text: '' })}>
              {L('Restore selected', 'យកមកវិញដែលបានជ្រើស')} ({picked.size})
            </Button>
          </div>
        )}
      </Card>
      <Tabs value={tab} onChange={(v) => { setPicked(new Set()); setTab(v); }} tabs={[{ value: '', label: L('All', 'ទាំងអស់') }, { value: 'REQUESTED', label: L('Requests', 'សំណើ') },
          { value: 'DELETED', label: L('Deleted', 'បានលុប') }, { value: 'RESTORED', label: L('Restored', 'បានយកមកវិញ') }]} />
      {q.error ? <ErrorBox error={q.error} onRetry={q.reload} /> : !q.data ? <Loading rows={5} /> : !q.data.rows.length ? (
        <Card><Empty icon={Trash2} title={L('Nothing here', 'គ្មានអ្វីទេ')} hint={L('Deleted items will appear here.', 'ទិន្នន័យដែលបានលុបនឹងបង្ហាញនៅទីនេះ។')} /></Card>
      ) : (
        <div className="space-y-3">
          {q.data.rows.map((b) => {
            const [sen, skm, tone] = STATUS[b.status];
            return (
              <Card key={b.id} className={cx('!p-4', b.status === 'REQUESTED' && 'ring-2 ring-amber-300')}>
                <div className="flex flex-wrap items-start gap-3">
                  {sa && b.status !== 'RESTORED' && <input type="checkbox" className="mt-3 size-4 accent-blue-600" checked={picked.has(b.id)} onChange={() => toggle(b.id)} aria-label="select" />}
                  <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-500"><Trash2 className="size-5" /></div>
                  <div className="min-w-[14rem] flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">{b.label}</span>
                      <span className={cx('rounded-full px-2 py-0.5 text-[11px] font-bold', tone)}>{km ? skm : sen}</span>
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500">
                      <button type="button" className="font-semibold text-blue-700 hover:underline" onClick={() => setFilter('type')(b.table_name)}>{typeName(b.table_name, km)}</button> · {size(b.bytes)} · {L('deleted by', 'លុបដោយ')} <button type="button" className="font-semibold text-blue-700 hover:underline" onClick={() => setFilter('user')(b.deleted_by || 'none')}>{b.deleted_by_name || '—'}</button> · {dateTime(b.deleted_at, lang)}{b.delete_reason ? ` · ${b.delete_reason}` : ''}
                    </div>
                    {b.request_reason && <div className="mt-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-sm text-amber-900">🙋 {b.requested_by_name}: {b.request_reason}</div>}
                    {b.decision_note && <div className="mt-1.5 rounded-lg bg-slate-50 px-2.5 py-1.5 text-sm text-slate-700"><ShieldCheck className="mr-1 inline size-4" />{b.decided_by_name}: {b.decision_note}</div>}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {!sa && ['DELETED', 'REFUSED'].includes(b.status) && <Button size="sm" variant="outline" icon={Send} onClick={() => setDlg({ kind: 'request', item: b, text: '' })}>{L('Ask to restore', 'ស្នើយកមកវិញ')}</Button>}
                    {sa && b.status !== 'RESTORED' && <Button size="sm" variant="success" icon={Undo2} onClick={() => setDlg({ kind: 'restore', item: b, text: '' })}>{L('Restore', 'យកមកវិញ')}</Button>}
                    {sa && b.status === 'REQUESTED' && <Button size="sm" variant="outline" icon={XCircle} onClick={() => setDlg({ kind: 'refuse', item: b, text: '' })}>{L('Refuse', 'បដិសេធ')}</Button>}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal open={!!batch} onClose={() => setBatch(null)} size="sm" title={L('Restore several items?', 'យកមកវិញច្រើន?')}
        footer={<><Button variant="outline" onClick={() => setBatch(null)}>{L('Cancel', 'បោះបង់')}</Button><Button variant="success" icon={Undo2} loading={batch?.busy} onClick={runBatch}>{L('Restore', 'យកមកវិញ')} ({batch?.ids.length})</Button></>}>
        {batch && (
          <div className="space-y-3 text-sm">
            <p className="text-slate-600">{L('Oldest first. An item that cannot come back (something with the same key exists again) is skipped and reported; the others are restored.', 'ចាប់ពីចាស់បំផុត។ ធាតុណាដែលមិនអាចយកមកវិញបាន (មានទិន្នន័យដូចគ្នាបង្កើតថ្មីរួចហើយ) នឹងរំលង ហើយរាយការណ៍ប្រាប់ ធាតុផ្សេងទៀតនៅតែយកមកវិញ។')}</p>
            {(f.user || f.type) && <p className="rounded-lg bg-slate-50 px-3 py-2">{f.user && <>{L('Deleted by', 'លុបដោយ')}: <b>{(q.data?.users || []).find((u) => (u.id || 'none') === f.user)?.name || '—'}</b> </>}{f.type && <>{L('Type', 'ប្រភេទ')}: <b>{typeName(f.type, km)}</b></>}</p>}
            <label className="flex items-start gap-2 rounded-lg border border-slate-200 px-3 py-2">
              <input type="checkbox" className="mt-1" checked={!!batch.replace} onChange={(e) => setBatch((x) => ({ ...x, replace: e.target.checked }))} />
              <span>{L('If a newer copy exists, replace it (the newer copy goes to the recycle bin)', 'បើមានរបស់ថ្មីជាន់គ្នា ជំនួសវា (របស់ថ្មីចូលធុងសំរាម)')}</span>
            </label>
            <Field label={L('Note (optional)', 'កំណត់សម្គាល់ (ស្រេចចិត្ត)')}><Textarea value={batch.text} onChange={(e) => setBatch((x) => ({ ...x, text: e.target.value }))} /></Field>
          </div>
        )}
      </Modal>

      <Modal open={!!dlg} onClose={() => setDlg(null)} size="sm"
        title={dlg && { request: L('Ask the Super Admin to restore', 'ស្នើទៅ Super Admin ឲ្យយកមកវិញ'), restore: L('Restore this item?', 'យកមកវិញ?'), refuse: L('Refuse the request', 'បដិសេធសំណើ') }[dlg.kind]}
        footer={<><Button variant="outline" onClick={() => setDlg(null)}>{L('Cancel', 'បោះបង់')}</Button>
          <Button variant={dlg?.kind === 'refuse' ? 'danger' : dlg?.conflict ? 'success' : 'primary'} icon={dlg?.kind === 'restore' ? Undo2 : undefined} onClick={submit} disabled={dlg?.kind !== 'restore' && (dlg?.text || '').trim().length < 3}>{dlg?.conflict ? L('Replace & restore', 'ជំនួស ហើយយកមកវិញ') : L('Confirm', 'បញ្ជាក់')}</Button></>}>
        {dlg && (
          <div className="space-y-3">
            <div className="rounded-lg bg-slate-50 px-3 py-2 text-sm font-medium">{dlg.item.label}</div>
            {dlg.conflict && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                {L('A newer copy of this was made after it was deleted. Restoring will put the newer copy in the recycle bin (you can bring it back later), so nothing is lost.',
                  'មានរបស់ថ្មីដែលបានបង្កើតក្រោយពេលលុប។ ពេលយកមកវិញ របស់ថ្មីនោះនឹងចូលធុងសំរាមជំនួស (អាចយកមកវិញបានពេលក្រោយ) — មិនបាត់អ្វីទេ។')}
              </div>
            )}
            <Field label={dlg.kind === 'request' ? L('Why do you need it back?', 'ហេតុអ្វីត្រូវការយកមកវិញ?') : dlg.kind === 'refuse' ? L('Reason', 'មូលហេតុ') : L('Note (optional)', 'កំណត់សម្គាល់ (ស្រេចចិត្ត)')}
              required={dlg.kind !== 'restore'}>
              <Textarea value={dlg.text} onChange={(e) => setDlg((x) => ({ ...x, text: e.target.value }))} />
            </Field>
          </div>
        )}
      </Modal>
    </>
  );
}

// Super Admin: a quick check that the data is connected and protected.
function DataHealth({ L }) {
  const q = useAsync(() => api.get('/relations/health'), []);
  const h = q.data;
  if (!h) return null;
  const orphans = h.orphans.reduce((n, o) => n + o.count, 0);
  const tiles = [
    [L('Tables', 'តារាង'), h.tables],
    [L('Relationships', 'ទំនាក់ទំនង'), h.relationships],
    [L('Broken links', 'តំណខូច'), orphans],
    [L('Protected from delete', 'ការពារមិនឲ្យលុប'), h.guarded.length],
  ];
  return (
    <Card className="mb-3 !p-4">
      <div className="mb-3 flex items-center gap-2 text-sm font-extrabold text-navy-800">
        <span className={cx('size-2.5 rounded-full', orphans ? 'bg-red-500' : 'bg-emerald-500')} />
        {orphans ? L('Data check: some links need attention', 'ពិនិត្យទិន្នន័យ៖ មានតំណខ្លះត្រូវពិនិត្យ') : L('Data check: everything is connected', 'ពិនិត្យទិន្នន័យ៖ ទិន្នន័យភ្ជាប់គ្នាត្រឹមត្រូវ')}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {tiles.map(([k, v]) => (
          <div key={k} className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-100">
            <div className="text-[11px] font-semibold text-slate-500">{k}</div>
            <div className="text-xl font-black text-navy-800">{v}</div>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[11px] text-slate-500">{L('Protected tables', 'តារាងដែលការពារ')}: {h.guarded.join(', ') || '—'}</p>
    </Card>
  );
}
