// Site safety: anyone reports an incident or a near miss; safety managers investigate and close it with the action taken.
import { useState } from 'react';
import { ShieldAlert, ShieldCheck, Siren } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useI18n, useEnum } from '../lib/i18n.jsx';
import { date, todayKH } from '../lib/format.js';
import { crewOpts, activePrjOpts, enumOpts } from '../lib/options.js';
import { CrudPage } from '../components/CrudPage.jsx';
import { Arrange } from '../components/Arrange.jsx';
import { Badge, Button, Card, Empty, Field, Input, Modal, PageHeader, Select, Textarea, cx, useAsync, useToast } from '../components/ui.jsx';

export const INC_TYPES = ['INJURY', 'NEAR_MISS', 'EQUIPMENT_DAMAGE', 'VEHICLE_ACCIDENT', 'ENVIRONMENT', 'OTHER'];
export const SEVERITIES = ['MINOR', 'MODERATE', 'SERIOUS', 'CRITICAL'];

/** "N days without an injury" banner, used here, on the dashboard and in My portal. */
export function SafetyStrip({ compact = false, onReport }) {
  const { lang } = useI18n();
  const km = lang === 'km';
  const q = useAsync(() => api.get('/safety/stats'), []);
  const s = q.data;
  if (!s) return null;
  const days = s.days_since ?? s.days_recorded;
  const good = days == null || days >= 30;
  return (
    <div className={cx('flex flex-wrap items-center gap-4 rounded-2xl p-4 ring-1', good ? 'bg-emerald-50 ring-emerald-200' : 'bg-amber-50 ring-amber-200')}>
      <span className={cx('grid size-12 shrink-0 place-items-center rounded-2xl text-white', good ? 'bg-emerald-500' : 'bg-amber-500')}><ShieldCheck className="size-6" /></span>
      <div className="min-w-0 flex-1">
        <div className="text-2xl font-extrabold text-navy-900">{days == null ? '—' : days} <span className="text-sm font-bold text-slate-600">{km ? 'ថ្ងៃគ្មានរបួស' : 'days without an injury'}</span></div>
        {!compact && <div className="text-xs text-slate-600">{km ? `ឆ្នាំនេះ៖ ${s.this_year} ករណី (ស្ទើរកើតគ្រោះ ${s.near_miss_year}) · កំពុងដោះស្រាយ ${s.open}` : `This year: ${s.this_year} reports (${s.near_miss_year} near misses) · ${s.open} open`}</div>}
      </div>
      {onReport && <Button variant="danger" icon={Siren} onClick={onReport}>{km ? 'រាយការណ៍គ្រោះថ្នាក់' : 'Report an incident'}</Button>}
    </div>
  );
}

/** Report form for everybody (also used from My portal). */
export function ReportIncident({ open, onClose, onDone }) {
  const { lang } = useI18n();
  const km = lang === 'km';
  const label = useEnum();
  const toast = useToast();
  const { lookups } = useAuth();
  const blank = { incident_date: todayKH(), incident_time: '', inc_type: 'NEAR_MISS', severity: 'MINOR', project_id: '', crew_id: '', location: '', description: '', people_involved: '' };
  const [f, setF] = useState(blank);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));
  const send = async () => {
    setBusy(true);
    try {
      const r = await api.post('/safety/report', { ...f, project_id: f.project_id || null, crew_id: f.crew_id || null, location: f.location || null, people_involved: f.people_involved || null });
      toast.success(km ? `បានរាយការណ៍ ${r.inc_no} — HR និងអ្នកគ្រប់គ្រងបានទទួលដំណឹង` : `${r.inc_no} reported — HR and managers were told`);
      setF(blank); onDone?.(); onClose();
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} size="lg" title={km ? 'រាយការណ៍គ្រោះថ្នាក់ ឬស្ទើរកើតគ្រោះ' : 'Report an incident or a near miss'}
      footer={<><Button variant="ghost" onClick={onClose}>{km ? 'បោះបង់' : 'Cancel'}</Button><Button variant="danger" icon={Siren} loading={busy} disabled={f.description.trim().length < 5} onClick={send}>{km ? 'ផ្ញើរបាយការណ៍' : 'Send report'}</Button></>}>
      <p className="mb-3 text-sm text-slate-500">{km ? 'ការរាយការណ៍ «ស្ទើរកើតគ្រោះ» ជួយការពារគ្រោះថ្នាក់ពិត។ សូមរាយការណ៍ភ្លាមៗ — មិនមានការពិន័យចំពោះអ្នករាយការណ៍ទេ។' : 'Reporting near misses prevents real accidents. Report straight away — nobody is punished for reporting.'}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={km ? 'ប្រភេទ' : 'Type'} required><Select value={f.inc_type} onChange={set('inc_type')} options={enumOpts(INC_TYPES, label)} /></Field>
        <Field label={km ? 'កម្រិតធ្ងន់' : 'Severity'} required><Select value={f.severity} onChange={set('severity')} options={enumOpts(SEVERITIES, label)} /></Field>
        <Field label={km ? 'ថ្ងៃ' : 'Date'} required><Input type="date" max={todayKH()} value={f.incident_date} onChange={set('incident_date')} /></Field>
        <Field label={km ? 'ម៉ោង' : 'Time'}><Input type="time" value={f.incident_time} onChange={set('incident_time')} /></Field>
        <Field label={km ? 'ការដ្ឋាន' : 'Site'}><Select value={f.project_id} onChange={set('project_id')} placeholder="—" options={activePrjOpts(lookups || {})} /></Field>
        <Field label={km ? 'ក្រុម' : 'Crew'}><Select value={f.crew_id} onChange={set('crew_id')} placeholder="—" options={crewOpts(lookups || {})} /></Field>
        <Field label={km ? 'ទីតាំង' : 'Where'} className="sm:col-span-2"><Input value={f.location} maxLength={200} onChange={set('location')} placeholder="Km 10+300" /></Field>
        <Field label={km ? 'តើមានអ្វីកើតឡើង?' : 'What happened?'} required className="sm:col-span-2"><Textarea rows={4} value={f.description} maxLength={2000} onChange={set('description')} /></Field>
        <Field label={km ? 'អ្នកពាក់ព័ន្ធ' : 'People involved'} className="sm:col-span-2"><Input value={f.people_involved} maxLength={500} onChange={set('people_involved')} /></Field>
      </div>
    </Modal>
  );
}

function MySafety() {
  const { lang, t } = useI18n();
  const km = lang === 'km';
  const [open, setOpen] = useState(false);
  const q = useAsync(() => api.get('/safety/mine'), []);
  return (
    <div>
      <PageHeader icon={ShieldAlert} title={t('safety')} subtitle={km ? 'ឃើញអ្វីគ្រោះថ្នាក់? រាយការណ៍ភ្លាមៗ' : 'Seen something unsafe? Report it now'} />
      <Arrange id="safety-me" boxes={[
        { key: 'strip', en: 'Days without an injury', km: 'ថ្ងៃគ្មានរបួស', node: <SafetyStrip onReport={() => setOpen(true)} /> },
        { key: 'mine', en: 'My reports', km: 'របាយការណ៍របស់ខ្ញុំ', node: <Card title={km ? 'របាយការណ៍របស់ខ្ញុំ' : 'My reports'} icon={ShieldAlert}>
        {!q.data?.rows.length ? <Empty icon={ShieldCheck} title={km ? 'អ្នកមិនទាន់បានរាយការណ៍អ្វីទេ' : 'You have not reported anything'} />
          : <ul className="divide-y divide-slate-100">{q.data.rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-2 py-2.5">
              <span className="min-w-0 flex-1"><span className="block font-semibold text-navy-800">{r.description}</span><span className="text-xs text-slate-400">{r.inc_no} · {date(r.incident_date, lang)}</span></span>
              <Badge status={r.inc_type} dot={false} /><Badge status={r.status} />
            </li>))}</ul>}
      </Card> },
      ]} />
      <ReportIncident open={open} onClose={() => setOpen(false)} onDone={q.reload} />
    </div>
  );
}

export default function Safety() {
  const { can } = useAuth();
  const { lang, t } = useI18n();
  const km = lang === 'km';
  const label = useEnum();
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState(0);
  if (!can('safety')) return <MySafety />;
  const columns = [
    { key: 'inc_no', label: '#', sortable: true, render: (r) => <span className="font-mono text-xs font-semibold">{r.inc_no}</span> },
    { key: 'incident_date', label: t('date'), sortable: true, render: (r) => <span>{date(r.incident_date, lang)}{r.incident_time ? ` ${r.incident_time}` : ''}</span> },
    { key: 'inc_type', label: km ? 'ប្រភេទ' : 'Type', render: (r) => <Badge status={r.inc_type} dot={false} /> },
    { key: 'severity', label: km ? 'កម្រិត' : 'Severity', render: (r) => <Badge status={r.severity} /> },
    { key: 'description', label: km ? 'អ្វីកើតឡើង' : 'What happened', render: (r) => <div className="max-w-sm"><div className="line-clamp-2 text-sm">{r.description}</div><div className="text-xs text-slate-400">{[r.project_code, r.crew_name, r.location].filter(Boolean).join(' · ')}</div></div> },
    { key: 'lost_days', label: km ? 'ថ្ងៃឈប់' : 'Lost days', align: 'right', type: 'number' },
    { key: 'reported_by_name', label: km ? 'អ្នករាយការណ៍' : 'Reported by' },
    { key: 'status', label: t('status'), render: (r) => <Badge status={r.status} /> },
  ];
  const fields = [
    { name: 'inc_type', label: km ? 'ប្រភេទ' : 'Type', type: 'select', required: true, options: enumOpts(INC_TYPES, label) },
    { name: 'severity', label: km ? 'កម្រិតធ្ងន់' : 'Severity', type: 'select', required: true, options: enumOpts(SEVERITIES, label) },
    { name: 'incident_date', label: t('date'), type: 'date', required: true },
    { name: 'incident_time', label: km ? 'ម៉ោង' : 'Time', type: 'time' },
    { name: 'project_id', label: km ? 'ការដ្ឋាន' : 'Site', type: 'select', optionsFrom: activePrjOpts },
    { name: 'crew_id', label: km ? 'ក្រុម' : 'Crew', type: 'select', optionsFrom: crewOpts },
    { name: 'location', label: km ? 'ទីតាំង' : 'Where', span: 2 },
    { name: 'description', label: km ? 'តើមានអ្វីកើតឡើង?' : 'What happened?', type: 'textarea', required: true, span: 2 },
    { name: 'people_involved', label: km ? 'អ្នកពាក់ព័ន្ធ' : 'People involved', span: 2 },
    { name: 'action_taken', label: km ? 'វិធានការដែលបានធ្វើ (ចាំបាច់មុនបិទ)' : 'Action taken (needed to close)', type: 'textarea', span: 2 },
    { name: 'lost_days', label: km ? 'ចំនួនថ្ងៃឈប់ធ្វើការ' : 'Working days lost', type: 'number' },
    { name: 'status', label: t('status'), type: 'select', options: enumOpts(['OPEN', 'INVESTIGATING', 'CLOSED'], label), disabled: (v) => !v.id },
  ];
  return (
    <>
    <Arrange id="safety" boxes={[
      { key: 'strip', en: 'Days without an injury', km: 'ថ្ងៃគ្មានរបួស', node: <SafetyStrip key={key} onReport={() => setOpen(true)} /> },
      { key: 'list', en: 'Incidents', km: 'បញ្ជីករណី', node: <CrudPage key={`list-${key}`} icon={ShieldAlert} title={t('safety')} module="safety" endpoint="/safety" exportName="SafetyIncidents" newLabel={km ? 'កត់ត្រាករណី' : 'Record incident'}
        subtitle={km ? 'គ្រោះថ្នាក់ និងស្ទើរកើតគ្រោះ — ស៊ើបអង្កេត និងបិទដោយសរសេរវិធានការ' : 'Incidents and near misses — investigate, then close with the action taken'}
        columns={columns} fields={fields} canEditRow={(r) => r.status !== 'CLOSED'}
        defaults={() => ({ incident_date: todayKH(), inc_type: 'NEAR_MISS', severity: 'MINOR', lost_days: 0 })}
        filters={[
          { name: 'status', label: t('status'), options: enumOpts(['OPEN', 'INVESTIGATING', 'CLOSED'], label) },
          { name: 'inc_type', label: km ? 'ប្រភេទ' : 'Type', options: enumOpts(INC_TYPES, label) },
          { name: 'month', label: km ? 'ខែ' : 'Month', type: 'month' },
        ]} /> },
    ]} />
      <ReportIncident open={open} onClose={() => setOpen(false)} onDone={() => setKey((k) => k + 1)} />
    </>
  );
}
