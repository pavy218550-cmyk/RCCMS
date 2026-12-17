// Work crews for managers: create a crew, choose its foreman (one crew each) and members (one crew each),
// approve crew payouts, and see each crew's attendance and money. Foremen use "My crew" instead.
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { UsersRound, Plus, Pencil, Archive, UserPlus, UserMinus, Search, Construction, Clock, HandCoins, ArrowLeft, History, Crown, Users, ClipboardList } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { date, money } from '../lib/format.js';
import { activePrjOpts } from '../lib/options.js';
import { CrewWorkspace, PayoutDetail } from '../components/crews.jsx';
import { CrewMachines } from '../components/CrewMachines.jsx';
import { Avatar, Badge, Button, Card, ConfirmDialog, Empty, ErrorBox, Field, Input, Loading, Modal, PageHeader, Select, StatCard, Textarea, cx, useAsync, useToast } from '../components/ui.jsx';

/** Pick people: search + checkboxes. Those already in another crew (or leading one) are shown but cannot be picked. */
function PeoplePicker({ rows, value, onChange, exclude = [], km, tr }) {
  const [q, setQ] = useState('');
  const list = rows.filter((p) => !exclude.includes(p.id))
    .filter((p) => !q.trim() || [p.emp_code, p.name_en, p.name_km].some((x) => (x || '').toLowerCase().includes(q.trim().toLowerCase())));
  return (
    <div className="rounded-2xl ring-1 ring-slate-200">
      <div className="relative border-b border-slate-100 p-2"><Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
        <Input className="pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder={km ? 'ស្វែងរកបុគ្គលិក…' : 'Find people…'} /></div>
      <ul className="max-h-64 overflow-y-auto p-1 scroll-thin-light">
        {list.map((p) => {
          const busy = (p.in_crew_id || p.leads_crew_id) && !p.mine;
          const on = value.includes(p.id);
          return (
            <li key={p.id}>
              <label className={cx('flex items-center gap-2.5 rounded-xl p-2', busy ? 'opacity-50' : 'cursor-pointer hover:bg-slate-50', on && 'bg-brand/10')}>
                <input type="checkbox" className="size-4 accent-amber-500" disabled={busy} checked={on}
                  onChange={() => onChange(on ? value.filter((x) => x !== p.id) : [...value, p.id])} />
                <Avatar name={p.name_en} src={p.photo_url} size={30} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-navy-800">{tr(p)}</span>
                  <span className="block truncate text-[11px] text-slate-400">{p.emp_code} · {tr(p, 'position_name') || '—'}</span>
                </span>
                {busy && <Badge tone="slate" dot={false}>{p.leads_crew_code ? (km ? `មេការ ${p.leads_crew_code}` : `leads ${p.leads_crew_code}`) : p.in_crew_code}</Badge>}
              </label>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function CrewForm({ open, onClose, crew, onSaved }) {
  const { lang, tr } = useI18n();
  const km = lang === 'km';
  const toast = useToast();
  const { lookups } = useAuth();
  const cands = useAsync(() => (open ? api.get('/crews/candidates', crew ? { crew_id: crew.id } : undefined) : Promise.resolve(null)), [open, crew?.id]);
  const [f, setF] = useState(null);
  const [busy, setBusy] = useState(false);
  const form = f || { name: crew?.name || '', project_id: crew?.project_id || '', foreman_id: crew?.foreman_id || '', notes: crew?.notes || '', member_ids: [] };
  const set = (k, v) => setF({ ...form, [k]: v });
  const rows = cands.data?.rows || [];
  const foremanOpts = rows.filter((p) => !p.in_crew_id || p.mine || p.in_crew_id === crew?.id).filter((p) => !p.leads_crew_id || p.leads_crew_id === crew?.id)
    .map((p) => ({ value: p.id, label: `${p.emp_code} · ${tr(p)}${p.position_name ? ` — ${tr(p, 'position_name')}` : ''}` }));
  const close = () => { setF(null); onClose(); };
  const save = async () => {
    setBusy(true);
    try {
      const body = { name: form.name, project_id: form.project_id || null, foreman_id: form.foreman_id, notes: form.notes || null };
      if (crew) await api.put(`/crews/${crew.id}`, { ...body, status: crew.status });
      else await api.post('/crews', { ...body, member_ids: form.member_ids });
      toast.success(km ? 'បានរក្សាទុក' : 'Saved');
      onSaved?.(); close();
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={close} size="lg" title={crew ? (km ? 'កែក្រុម' : 'Edit crew') : (km ? 'បង្កើតក្រុមការងារ' : 'New work crew')}
      footer={<><Button variant="ghost" onClick={close}>{km ? 'បោះបង់' : 'Cancel'}</Button>
        <Button loading={busy} disabled={form.name.trim().length < 2 || !form.foreman_id} onClick={save}>{km ? 'រក្សាទុក' : 'Save'}</Button></>}>
      {cands.error ? <ErrorBox error={cands.error} onRetry={cands.reload} /> : !cands.data ? <Loading rows={3} /> : (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={km ? 'ឈ្មោះក្រុម' : 'Crew name'} required><Input value={form.name} maxLength={120} onChange={(e) => set('name', e.target.value)} placeholder={km ? 'ឧ. ក្រុមលូ NR1' : 'e.g. NR1 drainage crew'} /></Field>
          <Field label={km ? 'គម្រោង / ការដ្ឋាន' : 'Project / site'}><Select value={form.project_id} onChange={(e) => set('project_id', e.target.value)} placeholder="—" options={activePrjOpts(lookups || {})} /></Field>
          <Field label={km ? 'មេការ (អ្នកកាន់ក្រុម)' : 'Foreman (holds the crew)'} required className="sm:col-span-2"
            hint={km ? 'មេការម្នាក់កាន់បានតែមួយក្រុម។ គាត់កត់វត្តមាន និងប្រគល់លុយឱ្យកូនក្រុម។' : 'One crew per foreman. They record attendance and hand out the crew’s money.'}>
            <Select value={form.foreman_id} onChange={(e) => set('foreman_id', e.target.value)} placeholder={km ? 'ជ្រើសមេការ' : 'Choose the foreman'} options={foremanOpts} />
          </Field>
          {!crew && (
            <Field label={km ? `កូនក្រុម (${form.member_ids.length})` : `Members (${form.member_ids.length})`} className="sm:col-span-2" hint={km ? 'បុគ្គលិកម្នាក់នៅបានតែមួយក្រុម' : 'A person is in one crew at a time'}>
              <PeoplePicker rows={rows} value={form.member_ids} onChange={(v) => set('member_ids', v)} exclude={[form.foreman_id]} km={km} tr={tr} />
            </Field>
          )}
          <Field label={km ? 'កំណត់ចំណាំ' : 'Notes'} className="sm:col-span-2"><Textarea value={form.notes} maxLength={500} onChange={(e) => set('notes', e.target.value)} /></Field>
        </div>
      )}
    </Modal>
  );
}

function AddMembers({ open, onClose, crew, onSaved }) {
  const { lang, tr } = useI18n();
  const km = lang === 'km';
  const toast = useToast();
  const cands = useAsync(() => (open ? api.get('/crews/candidates', { crew_id: crew.id }) : Promise.resolve(null)), [open, crew.id]);
  const [sel, setSel] = useState([]);
  const [busy, setBusy] = useState(false);
  const rows = (cands.data?.rows || []).filter((p) => p.in_crew_id !== crew.id);
  const save = async () => {
    setBusy(true);
    try { const r = await api.post(`/crews/${crew.id}/members`, { employee_ids: sel }); toast.success(km ? `បានបន្ថែម ${r.added} នាក់` : `${r.added} added`); setSel([]); onSaved(); onClose(); }
    catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title={km ? 'បន្ថែមកូនក្រុម' : 'Add members'}
      footer={<><Button variant="ghost" onClick={onClose}>{km ? 'បោះបង់' : 'Cancel'}</Button><Button icon={UserPlus} loading={busy} disabled={!sel.length} onClick={save}>{km ? `បន្ថែម (${sel.length})` : `Add (${sel.length})`}</Button></>}>
      {!cands.data ? <Loading rows={3} /> : <PeoplePicker rows={rows} value={sel} onChange={setSel} exclude={[crew.foreman_id]} km={km} tr={tr} />}
    </Modal>
  );
}

// ---------------- one crew ----------------
function CrewDetail({ id }) {
  const { lang, tr } = useI18n();
  const km = lang === 'km';
  const toast = useToast();
  const navigate = useNavigate();
  const { can } = useAuth();
  const q = useAsync(() => api.get(`/crews/${id}`), [id]);
  const [edit, setEdit] = useState(false);
  const [add, setAdd] = useState(false);
  const [remove, setRemove] = useState(null);
  const [archive, setArchive] = useState(false);
  if (q.error) return <ErrorBox error={q.error} onRetry={q.reload} backTo="/crews" />;
  if (!q.data) return <Loading rows={6} />;
  const d = q.data;
  const c = d.crew;
  const editable = can('crews', 'edit') && c.status === 'ACTIVE';
  return (
    <div className="space-y-5">
      <Link to="/crews" className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500 hover:text-navy-800"><ArrowLeft className="size-4" />{km ? 'ក្រុមទាំងអស់' : 'All crews'}</Link>
      <PageHeader icon={UsersRound} title={`${c.name}`} subtitle={`${c.code}${c.project_name ? ` · ${c.project_code} ${c.project_name}` : ''}`}
        actions={editable && <>
          <Button variant="outline" icon={Archive} onClick={() => setArchive(true)}>{km ? 'បិទក្រុម' : 'Archive'}</Button>
          <Button variant="navy" icon={Pencil} onClick={() => setEdit(true)}>{km ? 'កែ / ប្តូរមេការ' : 'Edit / change foreman'}</Button>
        </>} />
      {c.status !== 'ACTIVE' && <Badge status={c.status} />}
      <Card padded={false} className="p-4">
        <div className="flex flex-wrap items-center gap-4">
          <Avatar name={c.foreman_name} src={c.foreman_photo} size={56} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-amber-600"><Crown className="size-3.5" />{km ? 'មេការ · អ្នកកាន់ក្រុម' : 'Foreman · crew holder'}</div>
            <div className="truncate text-lg font-extrabold text-navy-800">{tr({ name_en: c.foreman_name, name_km: c.foreman_name_km })}</div>
            <div className="text-sm text-slate-500">{c.foreman_code}{c.foreman_phone ? ` · ${c.foreman_phone}` : ''}</div>
          </div>
          {c.notes && <p className="max-w-md text-sm text-slate-500">{c.notes}</p>}
        </div>
      </Card>
      <CrewWorkspace data={d} reload={q.reload} staff>
      <Card title={km ? `កូនក្រុម (${d.members.length})` : `Members (${d.members.length})`} icon={UsersRound}
        action={editable && <Button icon={UserPlus} onClick={() => setAdd(true)}>{km ? 'បន្ថែម' : 'Add'}</Button>}>
        {!d.members.length ? <Empty title={km ? 'មិនទាន់មានកូនក្រុម' : 'No members yet'} />
          : (
            <ul className="grid gap-2 sm:grid-cols-2 2xl:grid-cols-3">
              {d.members.map((m) => (
                <li key={m.employee_id} className="flex items-center gap-3 rounded-2xl p-2.5 ring-1 ring-slate-100">
                  <Avatar name={m.name_en} src={m.photo_url} size={38} />
                  <Link to={`/employees/${m.employee_id}`} className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-navy-800 hover:underline">{tr(m)}</span>
                    <span className="block truncate text-xs text-slate-400">{m.emp_code} · {km ? 'ចូលក្រុម' : 'joined'} {date(m.joined_on, lang)}</span>
                  </Link>
                  {editable && <Button size="sm" variant="ghost" icon={UserMinus} onClick={() => setRemove(m)} aria-label={km ? 'ដកចេញ' : 'Remove'} />}
                </li>
              ))}
            </ul>
          )}
        {d.history.length > 0 && (
          <details className="mt-4 text-sm">
            <summary className="flex cursor-pointer items-center gap-1.5 font-semibold text-slate-500"><History className="size-4" />{km ? `អ្នកធ្លាប់នៅក្រុមនេះ (${d.history.length})` : `Past members (${d.history.length})`}</summary>
            <ul className="mt-2 space-y-1 text-slate-500">
              {d.history.map((h, i) => <li key={i}>{h.emp_code} · {tr(h)} — {date(h.joined_on, lang)} → {date(h.left_on, lang)}</li>)}
            </ul>
          </details>
        )}
      </Card>
      <CrewMachines crewId={c.id} />
      </CrewWorkspace>
      <CrewForm open={edit} onClose={() => setEdit(false)} crew={c} onSaved={q.reload} />
      <AddMembers open={add} onClose={() => setAdd(false)} crew={c} onSaved={q.reload} />
      <ConfirmDialog open={!!remove} tone="danger" title={km ? 'ដកចេញពីក្រុម?' : 'Remove from the crew?'} confirmLabel={km ? 'ដកចេញ' : 'Remove'}
        message={remove ? `${tr(remove)} — ${km ? 'ប្រវត្តិនៅតែរក្សាទុក។' : 'their history is kept.'}` : ''}
        onConfirm={async () => { try { await api.del(`/crews/${id}/members/${remove.employee_id}`); q.reload(); } catch (e) { toast.error(e.message); } }} onClose={() => setRemove(null)} />
      <ConfirmDialog open={archive} tone="danger" title={km ? 'បិទក្រុមនេះ?' : 'Archive this crew?'} confirmLabel={km ? 'បិទក្រុម' : 'Archive'}
        message={km ? 'កូនក្រុមទាំងអស់នឹងចេញពីក្រុម ហើយមេការអាចកាន់ក្រុមថ្មីបាន។ ប្រវត្តិ និងកំណត់ត្រាលុយនៅតែរក្សាទុក។' : 'Everyone leaves the crew and the foreman can lead a new one. History and money records are kept.'}
        onConfirm={async () => {
          try { await api.put(`/crews/${id}`, { name: c.name, project_id: c.project_id, foreman_id: c.foreman_id, notes: c.notes, status: 'ARCHIVED' }); navigate('/crews'); }
          catch (e) { toast.error(e.message); }
        }} onClose={() => setArchive(false)} />
    </div>
  );
}

// ---------------- who works where: every site, its crews, the foreman and members ----------------
const OFFICE = new Set(['Management', 'Administration', 'Human Resources', 'Finance', 'HR']);
const statusOf = (p) => {
  if (p.att_status && p.att_status !== 'PRESENT') return p.att_status === 'LEAVE' ? 'leave' : p.att_status === 'ABSENT' ? 'absent' : 'other';
  if (p.am_in || p.pm_in || p.check_in) return p.is_late === 'Y' ? 'late' : 'here';
  return 'none';
};
const DOT = { here: 'bg-emerald-500', late: 'bg-amber-500', leave: 'bg-blue-500', absent: 'bg-red-500', other: 'bg-purple-500', none: 'bg-slate-300' };

function PersonChip({ p, hit, km, tr, lead }) {
  const st = statusOf(p);
  const label = { here: km ? 'មកហើយ' : 'here', late: km ? 'មកយឺត' : 'late', leave: km ? 'ច្បាប់' : 'on leave', absent: km ? 'អវត្តមាន' : 'absent', other: '', none: km ? 'មិនទាន់មក' : 'not in yet' }[st];
  return (
    <Link to={`/employees/${p.employee_id}`} className={cx('group flex items-center gap-2.5 rounded-xl p-1.5 pr-2 transition hover:bg-slate-50', hit && 'bg-brand/20 ring-2 ring-amber-400')}>
      <span className="relative shrink-0">
        <Avatar name={p.name_en} src={p.photo_url} size={lead ? 44 : 34} />
        <span className={cx('absolute -bottom-0.5 -right-0.5 size-3 rounded-full ring-2 ring-white', DOT[st])} title={label} />
      </span>
      <span className="min-w-0 flex-1">
        <span className={cx('block truncate font-semibold text-navy-800 group-hover:underline', lead ? 'text-base' : 'text-sm')}>{tr(p)}</span>
        <span className="block truncate text-[11px] text-slate-400">{p.emp_code} · {tr(p, 'position_name') || '—'}</span>
      </span>
      <span className="hidden shrink-0 text-[11px] font-semibold text-slate-400 sm:inline">{p.am_in || p.check_in || ''}</span>
    </Link>
  );
}

function CrewList() {
  const { lang, t, tr } = useI18n();
  const km = lang === 'km';
  const { can } = useAuth();
  const q = useAsync(() => api.get('/crews/board'), []);
  const canApprove = can('crews', 'approve');
  const pend = useAsync(() => (canApprove ? api.get('/crews/payouts', { status: 'SUBMITTED' }) : Promise.resolve({ rows: [] })), [canApprove]);
  const [form, setForm] = useState(false);
  const [sel, setSel] = useState(null);
  const [search, setSearch] = useState('');
  const [office, setOffice] = useState(false);
  const reload = () => { q.reload(); pend.reload(); };
  if (q.error) return <ErrorBox error={q.error} onRetry={q.reload} />;
  if (!q.data) return <Loading rows={6} />;
  const { crews, free } = q.data;
  const k = search.trim().toLowerCase();
  const match = (p) => !!k && [p.emp_code, p.name_en, p.name_km].some((x) => (x || '').toLowerCase().includes(k));
  const foremanP = (c) => ({ employee_id: c.foreman_id, emp_code: c.foreman_code, name_en: c.foreman_name, name_km: c.foreman_name_km, photo_url: c.foreman_photo, ...(c.foreman || {}) });
  // group crews by site
  const sites = [];
  for (const c of crews) {
    const key = c.project_id || '-';
    let g = sites.find((x) => x.key === key);
    if (!g) sites.push(g = { key, code: c.project_code, name: c.project_name, crews: [] });
    g.crews.push(c);
  }
  const found = k ? [
    ...crews.flatMap((c) => [foremanP(c), ...c.people].filter(match).map((p) => ({ p, c, lead: p.employee_id === c.foreman_id }))),
    ...free.filter(match).map((p) => ({ p, c: null })),
  ] : [];
  const people = crews.reduce((n, c) => n + c.people.length + 1, 0);
  const here = crews.reduce((n, c) => n + c.people.filter((p) => ['here', 'late'].includes(statusOf(p))).length + (['here', 'late'].includes(statusOf(foremanP(c))) ? 1 : 0), 0);
  const field = free.filter((p) => !OFFICE.has(p.department));
  const freeShown = office ? free : field;
  return (
    <div className="space-y-5">
      <PageHeader icon={UsersRound} title={t('crews')} subtitle={km ? 'អ្នកណានៅក្រុមណា មេការជានរណា ហើយធ្វើការនៅការដ្ឋានណា' : 'Who is in which crew, who leads it, and where they work'}
        actions={can('crews', 'edit') && <Button icon={Plus} onClick={() => setForm(true)}>{km ? 'បង្កើតក្រុម' : 'New crew'}</Button>} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard icon={UsersRound} label={km ? 'ក្រុម' : 'Crews'} value={crews.length} />
        <StatCard icon={Users} label={km ? 'មនុស្សក្នុងក្រុម' : 'People in crews'} value={people} sub={km ? `មេការ ${crews.length} នាក់` : `${crews.length} foremen`} />
        <StatCard icon={Clock} label={km ? 'មកធ្វើការថ្ងៃនេះ' : 'At work today'} value={here} tone="green" sub={people ? `${Math.round((here / people) * 100)}%` : ''} />
        <StatCard icon={UserPlus} label={km ? 'មិនទាន់នៅក្រុម (ការដ្ឋាន)' : 'Field staff in no crew'} value={field.length} tone={field.length ? 'red' : 'green'} />
      </div>
      {canApprove && pend.data?.rows.length > 0 && (
        <Card title={km ? `លុយក្រុមរង់ចាំអនុម័ត (${pend.data.rows.length})` : `Crew money waiting for approval (${pend.data.rows.length})`} icon={HandCoins}>
          <ul className="divide-y divide-slate-100">
            {pend.data.rows.map((p) => (
              <li key={p.id}>
                <button onClick={() => setSel(p.id)} className="flex w-full flex-wrap items-center gap-3 rounded-xl p-2.5 text-left hover:bg-slate-50">
                  <span className="min-w-0 flex-1"><span className="block truncate font-semibold text-navy-800">{p.purpose}</span>
                    <span className="block truncate text-xs text-slate-400">{p.pay_no} · {p.crew_code} {p.crew_name} · {km ? 'ស្នើដោយ' : 'by'} {p.created_by_name}</span></span>
                  <span className="font-bold text-navy-800">{money(p.total_amount, p.currency)}</span>
                  <Badge status={p.status} />
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Card padded={false} className="p-3">
        <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <Input className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={km ? 'ស្វែងរកឈ្មោះ ឬអត្តលេខ — ដឹងថាគាត់នៅក្រុមណា មេការណា ការដ្ឋានណា' : 'Find a name or ID — see their crew, foreman and site'} /></div>
        {k && (
          <ul className="mt-2 space-y-1.5">
            {!found.length && <li className="p-2 text-sm text-slate-500">{km ? 'រកមិនឃើញ' : 'Nobody found'}</li>}
            {found.slice(0, 8).map(({ p, c, lead }) => (
              <li key={`${p.employee_id}-${c?.id}`} className="flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 p-2 text-sm">
                <Avatar name={p.name_en} src={p.photo_url} size={34} />
                <span className="font-bold text-navy-800">{tr(p)}</span>
                {c ? (
                  <span className="text-slate-600">
                    {lead ? <><Crown className="mr-1 inline size-3.5 text-amber-500" />{km ? 'មេការ' : 'Foreman of'} </> : (km ? 'នៅក្រុម ' : 'in ')}
                    <Link to={`/crews/${c.id}`} className="font-semibold text-navy-800 underline">{c.name}</Link>
                    {!lead && <> · {km ? 'មេការ ' : 'foreman '}<b>{tr({ name_en: c.foreman_name, name_km: c.foreman_name_km })}</b></>}
                    {c.project_name && <> · <Construction className="mx-0.5 inline size-3.5" />{c.project_code} {c.project_name}</>}
                  </span>
                ) : <span className="text-slate-500">{km ? 'មិនទាន់នៅក្រុមណាទេ' : 'not in a crew'}{p.project_name ? ` · ${p.project_code} ${p.project_name}` : ''}</span>}
              </li>
            ))}
          </ul>
        )}
      </Card>
      {!crews.length && <Empty icon={UsersRound} title={km ? 'មិនទាន់មានក្រុម' : 'No crews yet'} />}
      {sites.map((g) => (
        <section key={g.key}>
          <h2 className="mb-2 flex items-center gap-2 text-base font-extrabold text-navy-800">
            <span className="grid size-8 place-items-center rounded-xl bg-gradient-to-br from-navy-600 to-navy-900 text-brand"><Construction className="size-4" /></span>
            {g.name ? `${g.code} · ${g.name}` : (km ? 'មិនទាន់ភ្ជាប់ការដ្ឋាន' : 'No site')}
            <span className="text-xs font-semibold text-slate-400">{km ? `${g.crews.length} ក្រុម` : `${g.crews.length} crew(s)`}</span>
          </h2>
          <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
            {g.crews.map((c) => {
              const hereN = c.people.filter((p) => ['here', 'late'].includes(statusOf(p))).length;
              const moneyOpen = Number(c.pending_payouts) + Number(c.to_hand_out);
              return (
                <Card key={c.id} padded={false} className={cx('overflow-hidden', k && [foremanP(c), ...c.people].some(match) && 'ring-2 ring-amber-400')}>
                  <Link to={`/crews/${c.id}`} className="flex items-center gap-2 border-b border-slate-100 bg-slate-50/60 px-4 py-2.5 hover:bg-slate-100/60">
                    <span className="min-w-0 flex-1 truncate font-extrabold text-navy-800">{c.name}</span>
                    <span className="text-[11px] font-bold text-slate-400">{c.code}</span>
                    {c.open_work_orders > 0 && <Badge tone="blue" dot={false}><ClipboardList className="size-3" />{c.open_work_orders}</Badge>}
                    {moneyOpen > 0 && <Badge tone="amber" dot={false}><HandCoins className="size-3" />{moneyOpen}</Badge>}
                  </Link>
                  <div className="p-3">
                    <div className="mb-1 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-amber-600"><Crown className="size-3.5" />{km ? 'មេការ · អ្នកកាន់ក្រុម' : 'Foreman · holds the crew'}</div>
                    <PersonChip p={foremanP(c)} lead hit={match(foremanP(c))} km={km} tr={tr} />
                    <div className="mb-1 mt-3 flex items-center justify-between text-[11px] font-bold uppercase tracking-wide text-slate-400">
                      <span>{km ? `កូនក្រុម ${c.people.length} នាក់` : `${c.people.length} members`}</span>
                      <span className="normal-case">{km ? `មកថ្ងៃនេះ ${hereN}/${c.people.length}` : `${hereN}/${c.people.length} here today`}</span>
                    </div>
                    {!c.people.length ? <p className="p-2 text-sm text-slate-400">{km ? 'មិនទាន់មានកូនក្រុម' : 'No members yet'}</p>
                      : <div className="grid gap-0.5 sm:grid-cols-2">{c.people.map((p) => <PersonChip key={p.employee_id} p={p} hit={match(p)} km={km} tr={tr} />)}</div>}
                  </div>
                </Card>
              );
            })}
          </div>
        </section>
      ))}
      <Card title={km ? `មិនទាន់នៅក្នុងក្រុម (${freeShown.length})` : `Not in a crew (${freeShown.length})`} icon={UserPlus}
        subtitle={km ? 'បុគ្គលិកការដ្ឋានដែលមិនទាន់មានមេការ — ដាក់ចូលក្រុមនៅទំព័រក្រុមនីមួយៗ' : 'Field staff without a foreman — add them from a crew’s page'}
        action={<label className="flex items-center gap-2 text-xs font-semibold text-slate-500"><input type="checkbox" className="accent-amber-500" checked={office} onChange={(e) => setOffice(e.target.checked)} />{km ? 'បង្ហាញបុគ្គលិកការិយាល័យផង' : 'Show office staff too'}</label>}>
        {!freeShown.length ? <Empty icon={Users} title={km ? 'គ្រប់គ្នាមានក្រុមហើយ' : 'Everyone is in a crew'} />
          : <div className="grid gap-0.5 sm:grid-cols-2 xl:grid-cols-3">{freeShown.map((p) => (
            <Link key={p.employee_id} to={`/employees/${p.employee_id}`} className={cx('flex items-center gap-2.5 rounded-xl p-1.5 hover:bg-slate-50', match(p) && 'bg-brand/20 ring-2 ring-amber-400')}>
              <Avatar name={p.name_en} src={p.photo_url} size={32} />
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-navy-800">{tr(p)}</span>
                <span className="block truncate text-[11px] text-slate-400">{p.emp_code} · {tr(p, 'position_name') || '—'}{p.project_code ? ` · ${p.project_code}` : ''}</span></span>
            </Link>
          ))}</div>}
      </Card>
      <div className="flex flex-wrap gap-4 text-xs text-slate-500">
        {[['here', km ? 'មកហើយ' : 'here'], ['late', km ? 'មកយឺត' : 'late'], ['leave', km ? 'ច្បាប់' : 'on leave'], ['absent', km ? 'អវត្តមាន' : 'absent'], ['none', km ? 'មិនទាន់មក' : 'not in yet']].map(([s2, l]) => (
          <span key={s2} className="inline-flex items-center gap-1.5"><span className={cx('size-2.5 rounded-full', DOT[s2])} />{l}</span>
        ))}
      </div>
      <CrewForm open={form} onClose={() => setForm(false)} onSaved={reload} />
      <PayoutDetail id={sel} onClose={() => setSel(null)} onChange={reload} />
    </div>
  );
}

export default function Crews() {
  const { id } = useParams();
  return id ? <CrewDetail id={id} /> : <CrewList />;
}
