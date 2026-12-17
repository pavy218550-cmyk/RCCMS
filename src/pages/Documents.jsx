// Document store: every employee's employment documents (ID card, licence, contract…), filed per person.
// "My documents" for everyone with an employee record; the per-person shelf for HR / admin (documents.view).
import { useDeferredValue, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Award, Clock3, FileSignature, PenLine, FolderLock, UserRound, Users, Search, Lock, ShieldAlert, CalendarClock, ShieldCheck, History, Inbox, IdCard } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { dateTime } from '../lib/format.js';
import DocumentShelf, { ACTION_LABEL, PRIVACY_META } from '../components/DocumentShelf.jsx';
import { Avatar, Card, Empty, ErrorBox, Input, Loading, PageHeader, Tabs, cx, useAsync } from '../components/ui.jsx';

function PrivacyLegend({ km }) {
  const rows = [
    ['PRIVATE', km ? 'ឯកជន' : 'Private', km ? 'មានតែអ្នកខ្លួនឯងទេដែលបើកបាន — សូម្បីអ្នកគ្រប់គ្រងក៏មើលមិនឃើញ' : 'Only you can open it — not even administrators'],
    ['RESTRICTED', km ? 'កម្រិតខ្ពស់' : 'Restricted', km ? 'អ្នក + តួនាទីដែលមានសិទ្ធិ «កម្រិតខ្ពស់» (ធម្មតា HR)' : 'You + roles with the “restricted” permission (normally HR)'],
    ['STAFF', km ? 'HR និងអ្នកគ្រប់គ្រង' : 'HR & admin', km ? 'អ្នក + HR / អ្នកគ្រប់គ្រងដែលមានសិទ្ធិមើលឯកសារ' : 'You + HR / admins who can view documents'],
  ];
  return (
    <div className="grid gap-2 sm:grid-cols-3">
      {rows.map(([k, title, text]) => {
        const Icon = PRIVACY_META[k].icon;
        return (
          <div key={k} className="glass-card flex items-start gap-2.5 rounded-2xl p-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-navy-600 to-navy-900 text-brand"><Icon className="size-4" /></span>
            <div><div className="text-sm font-bold text-navy-800">{title}</div><div className="text-xs leading-snug text-slate-500">{text}</div></div>
          </div>
        );
      })}
    </div>
  );
}

/** Official papers at the top of a shelf: the signed registration letter and the interview-pass certificate. */
function Papers({ employeeId, km, lang }) {
  const q = useAsync(() => api.get('/documents/papers', employeeId ? { employee_id: employeeId } : {}), [employeeId]);
  if (!q.data?.letter) return null;
  const { letter: l, application: a } = q.data;
  const sig = (x, who) => (
    <span className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold', x ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800')}>
      {x ? <PenLine className="size-3" /> : <Clock3 className="size-3" />}{who}: {x ? `${x.name} · ${dateTime(x.at, lang)}` : (km ? 'មិនទាន់ចុះហត្ថលេខា' : 'not signed yet')}
    </span>
  );
  return (
    <div className="mb-4 grid gap-3 xl:grid-cols-2">
      <Link to={l.link} className="group rounded-2xl bg-gradient-to-br from-navy-800 to-navy-900 p-4 text-white shadow-lg ring-1 ring-white/10 transition hover:-translate-y-0.5">
        <div className="flex items-start gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand text-navy-900"><FileSignature className="size-6" /></span>
          <div className="min-w-0 flex-1">
            <div className="font-bold">{km ? 'លិខិតចុះឈ្មោះចូលធ្វើការ' : 'Employment registration letter'}</div>
            <div className="font-mono text-xs text-slate-300">{l.no || (km ? 'លេខចេញពេលចុះហត្ថលេខាដំបូង' : 'number given at first signature')}</div>
            <div className="mt-2 flex flex-wrap gap-1.5">{sig(l.employee, km ? 'បុគ្គលិក' : 'Employee')}{sig(l.employer, km ? 'ក្រុមហ៊ុន' : 'Company')}</div>
          </div>
          <span className={cx('shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold', l.complete ? 'bg-green-500 text-white' : 'bg-amber-400 text-navy-900')}>{l.complete ? (km ? 'ត្រឹមត្រូវ ✔' : 'Valid ✔') : (km ? 'មិនទាន់គ្រប់' : 'Incomplete')}</span>
        </div>
        <div className="mt-3 text-right text-xs font-semibold text-brand group-hover:underline">{km ? 'បើកមើល / ព្រីន →' : 'Open / print →'}</div>
      </Link>
      {a && (
        <div className="rounded-2xl bg-white/80 p-4 ring-1 ring-slate-200 dark:bg-slate-900">
          <div className="flex items-start gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-600"><Award className="size-6" /></span>
            <div className="min-w-0 flex-1 text-sm">
              <div className="font-bold text-navy-800">{km ? 'ពាក្យស្នើសុំ និងលិខិតជាប់សម្ភាសន៍' : 'Application & interview-pass certificate'}</div>
              <div className="text-xs text-slate-500">{a.app_no} · {a.source === 'TELEGRAM' ? 'Telegram' : km ? 'វេបសាយ' : 'Website'} · {dateTime(a.applied_at, lang)}</div>
              {a.pass ? (
                <div className="mt-2 rounded-xl bg-slate-50 px-3 py-2 ring-1 ring-slate-200">
                  <div className="font-mono text-xs text-slate-600">{a.pass.doc_no} · <b className="tracking-widest text-navy-800">{a.pass.code}</b></div>
                  <a className="text-xs font-bold text-blue-600 hover:underline" target="_blank" rel="noreferrer" href={`/verify-doc?no=${a.pass.doc_no}&code=${a.pass.code}`}>{km ? 'ផ្ទៀងផ្ទាត់ ↗' : 'Verify ↗'}</a>
                  {a.pass.status !== 'VALID' && <span className="ml-2 text-xs font-semibold text-red-600">{km ? 'បានលុបចោល' : 'revoked'}</span>}
                </div>
              ) : <p className="mt-2 text-xs text-slate-400">{km ? 'គ្មានលិខិតជាប់សម្ភាសន៍' : 'No interview-pass certificate'}</p>}
              <p className="mt-2 text-[11px] text-slate-500">{km ? 'រូបថត និងប័ណ្ណដែលបេក្ខជនបានផ្ញើ ស្ថិតក្នុងបញ្ជីឯកសារខាងក្រោម។' : 'The photo and card the applicant sent are in the list below.'}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function MyDocuments() {
  const { lang } = useI18n();
  const km = lang === 'km';
  const docs = useAsync(() => api.get('/documents', { mine: 1 }), []);
  const log = useAsync(() => api.get('/documents/mine/access-log'), []);
  const reload = () => { docs.reload(); log.reload(); };
  const others = (log.data?.rows || []).filter((a) => a.by_me === 'N');
  return (
    <div className="space-y-5">
      <PrivacyLegend km={km} />
      <Card title={km ? 'ឯកសាររបស់ខ្ញុំ' : 'My documents'} icon={FolderLock}
        subtitle={km ? 'អត្តសញ្ញាណប័ណ្ណ ប័ណ្ណបើកបរ កិច្ចសន្យា វិញ្ញាបនបត្រ… — ឯកសារថ្មីកំណត់ជា «ឯកជន» ដោយស្វ័យប្រវត្តិ' : 'ID card, licence, contract, certificates… — new documents are Private by default'}>
        <Papers km={km} lang={lang} />
        {docs.error ? <ErrorBox error={docs.error} onRetry={docs.reload} /> : docs.loading && !docs.data ? <Loading rows={3} />
          : <DocumentShelf mode="mine" rows={docs.data.rows} onChange={reload} emptyHint={km ? 'ចុច «បញ្ចូលឯកសារ» ដើម្បីរក្សាទុកឯកសាររបស់អ្នក' : 'Use “Add document” to store your papers'} />}
      </Card>
      <Card title={km ? 'អ្នកដែលបានបើកមើលឯកសាររបស់ខ្ញុំ' : 'Who opened my documents'} icon={History}
        subtitle={km ? 'រាល់ការបើកមើលដោយអ្នកដទៃត្រូវបានកត់ត្រា' : 'Every opening by someone else is recorded'}>
        {!others.length ? <Empty icon={ShieldCheck} title={km ? 'គ្មាននរណាផ្សេងបានបើកមើលទេ' : 'Nobody else has opened your documents'} /> : (
          <ul className="divide-y divide-slate-100 text-sm">
            {others.slice(0, 30).map((a, i) => (
              <li key={i} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0"><b className="text-navy-800">{a.full_name || '—'}</b> <span className="text-xs text-slate-400">{a.role_code}</span>
                  <span className="block truncate text-xs text-slate-500">{ACTION_LABEL(a.action, km)} · {a.title || a.doc_type}</span></span>
                <span className="shrink-0 text-xs text-slate-500">{dateTime(a.created_at, lang)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function StaffDocuments() {
  const { tr, lang } = useI18n();
  const km = lang === 'km';
  const people = useAsync(() => api.get('/documents/people'), []);
  const [sel, setSelRaw] = useState(null); // employee id or 'UNLINKED'
  const shelfRef = useRef(null);
  // On phones the shelf sits under the long list: bring it into view after a pick.
  const setSel = (v) => { setSelRaw(v); if (window.matchMedia('(max-width: 1023px)').matches) requestAnimationFrame(() => shelfRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })); };
  const [q, setQ] = useState('');
  const dq = useDeferredValue(q);
  const docs = useAsync(() => (sel ? api.get('/documents', sel === 'UNLINKED' ? { unlinked: 1 } : { employee_id: sel }) : Promise.resolve(null)), [sel]);
  const list = useMemo(() => {
    const k = dq.trim().toLowerCase();
    return (people.data?.rows || []).filter((p) => !k || [p.emp_code, p.name_en, p.name_km].some((x) => (x || '').toLowerCase().includes(k)));
  }, [people.data, dq]);
  const person = (people.data?.rows || []).find((p) => p.id === sel);
  const reload = () => { people.reload(); docs.reload(); };
  if (people.error) return <ErrorBox error={people.error} onRetry={people.reload} />;
  if (!people.data) return <Loading rows={6} />;
  const missingId = people.data.rows.filter((p) => Number(p.has_id) === 0 && p.status === 'ACTIVE').length;

  return (
    <div className="grid gap-5 lg:grid-cols-[320px_1fr]">
      <Card padded={false} className="lg:sticky lg:top-24 lg:self-start">
        <div className="border-b border-slate-100 p-3">
          <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <Input className="pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder={km ? 'ស្វែងរកបុគ្គលិក…' : 'Find an employee…'} /></div>
          {missingId > 0 && <p className="mt-2 flex items-center gap-1.5 text-xs text-amber-700"><IdCard className="size-3.5" />{km ? `${missingId} នាក់មិនទាន់មានអត្តសញ្ញាណប័ណ្ណក្នុងឃ្លាំង` : `${missingId} active staff have no ID document on file`}</p>}
        </div>
        <ul className="max-h-[45vh] overflow-y-auto lg:max-h-[65vh] p-1.5 scroll-thin-light">
          {people.data.unlinked > 0 && (
            <li><button onClick={() => setSel('UNLINKED')} className={cx('flex w-full items-center gap-2.5 rounded-xl p-2 text-left', sel === 'UNLINKED' ? 'bg-brand/15 ring-1 ring-brand' : 'hover:bg-slate-100/70')}>
              <span className="grid size-9 place-items-center rounded-full bg-slate-200 text-slate-500"><Inbox className="size-4" /></span>
              <span className="flex-1 text-sm font-semibold text-slate-700">{km ? 'មិនទាន់ភ្ជាប់បុគ្គលិក' : 'Not linked to anyone'}</span>
              <span className="text-xs font-bold text-slate-500">{people.data.unlinked}</span>
            </button></li>
          )}
          {list.map((p) => (
            <li key={p.id}>
              <button onClick={() => setSel(p.id)} className={cx('flex w-full items-center gap-2.5 rounded-xl p-2 text-left', sel === p.id ? 'bg-brand/15 ring-1 ring-brand' : 'hover:bg-slate-100/70')}>
                <Avatar name={p.name_en} src={p.photo_url} size={36} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-navy-800">{tr(p)}</span>
                  <span className="block truncate text-[11px] text-slate-400">{p.emp_code} · {tr(p, 'position_name') || (km ? p.position_name_km : p.position_name) || '—'}</span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-0.5 text-[11px]">
                  <span className="font-bold text-slate-600">{Number(p.total)}</span>
                  <span className="flex gap-1">
                    {Number(p.private_count) > 0 && <Lock className="size-3 text-red-500" aria-label="private" />}
                    {Number(p.restricted_count) > 0 && <ShieldAlert className="size-3 text-amber-500" aria-label="restricted" />}
                    {Number(p.expiring) > 0 && <CalendarClock className="size-3 text-amber-600" aria-label="expiring" />}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </Card>
      <div ref={shelfRef} className="scroll-mt-20"><Card title={sel === 'UNLINKED' ? (km ? 'ឯកសារមិនទាន់ភ្ជាប់' : 'Unlinked documents') : person ? tr(person) : (km ? 'ជ្រើសបុគ្គលិក' : 'Choose an employee')}
        subtitle={person ? `${person.emp_code} · ${km ? 'ឯកសារ' : 'documents'}: ${person.total}` : undefined} icon={UserRound}>
        {!sel ? <Empty icon={Users} title={km ? 'ជ្រើសបុគ្គលិកនៅខាងឆ្វេង ដើម្បីមើលឯកសារ' : 'Pick someone on the left to see their documents'} />
          : docs.error ? <ErrorBox error={docs.error} onRetry={docs.reload} />
          : !docs.data ? <Loading rows={3} />
          : <>{sel !== 'UNLINKED' && <Papers employeeId={sel} km={km} lang={lang} key={sel} />}<DocumentShelf mode="staff" employeeId={sel === 'UNLINKED' ? null : sel} rows={docs.data.rows} onChange={reload} /></>}
      </Card></div>
    </div>
  );
}

export default function Documents() {
  const { t, lang } = useI18n();
  const km = lang === 'km';
  const { user, can } = useAuth();
  const staff = can('documents');
  const tabs = [
    user?.employeeId && { value: 'mine', label: km ? 'ឯកសាររបស់ខ្ញុំ' : 'My documents', icon: UserRound },
    staff && { value: 'staff', label: km ? 'ឯកសារបុគ្គលិក' : 'Staff documents', icon: Users },
  ].filter(Boolean);
  const [tab, setTab] = useState(tabs[0]?.value);
  return (
    <div className="space-y-5">
      <PageHeader icon={FolderLock} title={t('docVault')}
        subtitle={km ? 'ឯកសារចូលបម្រើការងាររបស់បុគ្គលិកម្នាក់ៗ — អ៊ិនគ្រីប និងកំណត់បានថាអ្នកណាអាចមើល' : 'Each person’s employment documents — encrypted, and you choose who can see them'} />
      {!tabs.length ? <Empty icon={Lock} title={km ? 'គណនីនេះមិនទាន់ភ្ជាប់ជាមួយបុគ្គលិក' : 'This login is not linked to an employee'} /> : (
        <>
          {tabs.length > 1 && <Tabs value={tab} onChange={setTab} tabs={tabs} />}
          {tab === 'mine' ? <MyDocuments /> : <StaffDocuments />}
        </>
      )}
    </div>
  );
}
