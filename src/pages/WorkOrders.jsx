// Work orders: managers give a crew a piece of work (where, by when, how urgent); the crew's foreman reports progress from "My crew".
import { ClipboardList } from 'lucide-react';
import { useI18n, useEnum } from '../lib/i18n.jsx';
import { date, todayKH } from '../lib/format.js';
import { crewOpts, activePrjOpts, enumOpts } from '../lib/options.js';
import { CrudPage } from '../components/CrudPage.jsx';
import { Badge, Progress, cx } from '../components/ui.jsx';

const PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'URGENT'];
const STATUSES = ['OPEN', 'IN_PROGRESS', 'DONE', 'CANCELLED'];

export default function WorkOrders() {
  const { lang, t, tr } = useI18n();
  const km = lang === 'km';
  const label = useEnum();
  const today = todayKH();
  const columns = [
    { key: 'wo_no', label: '#', sortable: true, render: (r) => <span className="font-mono text-xs font-semibold">{r.wo_no}</span> },
    { key: 'title', label: km ? 'ការងារ' : 'Work', render: (r) => <div className="max-w-xs"><div className="font-semibold text-navy-800">{r.title}</div>{r.location && <div className="text-xs text-slate-400">{r.location}</div>}</div> },
    { key: 'crew_name', label: km ? 'ក្រុម / មេការ' : 'Crew / foreman', exportValue: (r) => `${r.crew_code} ${r.crew_name}`,
      render: (r) => <div><div className="font-semibold">{r.crew_name}</div><div className="text-xs text-slate-400">{tr({ name_en: r.foreman_name, name_km: r.foreman_name_km })}</div></div> },
    { key: 'project_code', label: km ? 'ការដ្ឋាន' : 'Site' },
    { key: 'priority', label: km ? 'អាទិភាព' : 'Priority', render: (r) => <Badge status={r.priority} dot={false} /> },
    { key: 'due_date', label: km ? 'ត្រូវរួច' : 'Due', sortable: true, render: (r) => {
      const late = r.due_date && r.due_date < today && !['DONE', 'CANCELLED'].includes(r.status);
      return r.due_date ? <span className={cx(late && 'font-bold text-red-600')}>{date(r.due_date, lang)}{late ? (km ? ' · យឺត' : ' · late') : ''}</span> : '—';
    } },
    { key: 'progress', label: km ? 'វឌ្ឍនភាព' : 'Progress', render: (r) => <div className="flex w-28 items-center gap-2"><Progress value={Number(r.progress)} className="flex-1" tone={r.status === 'DONE' ? 'bg-green-500' : 'bg-brand'} /><span className="text-xs font-bold">{r.progress}%</span></div> },
    { key: 'status', label: t('status'), render: (r) => <div><Badge status={r.status} />{r.foreman_note && <div className="mt-0.5 max-w-[200px] truncate text-[11px] text-slate-400" title={r.foreman_note}>“{r.foreman_note}”</div>}</div> },
  ];
  const fields = [
    { name: 'crew_id', label: km ? 'ក្រុម' : 'Crew', type: 'select', required: true, optionsFrom: crewOpts, span: 2, disabled: (v) => !!v.id },
    { name: 'title', label: km ? 'ការងារត្រូវធ្វើ' : 'Work to do', required: true, span: 2 },
    { name: 'location', label: km ? 'ទីតាំង (Km)' : 'Where (chainage)' },
    { name: 'priority', label: km ? 'អាទិភាព' : 'Priority', type: 'select', required: true, options: enumOpts(PRIORITIES, label) },
    { name: 'start_date', label: km ? 'ចាប់ផ្តើម' : 'Start', type: 'date' },
    { name: 'due_date', label: km ? 'ត្រូវរួចនៅ' : 'Due', type: 'date' },
    { name: 'status', label: t('status'), type: 'select', options: enumOpts(STATUSES, label), disabled: (v) => !v.id },
    { name: 'progress', label: km ? 'វឌ្ឍនភាព %' : 'Progress %', type: 'number', min: 0, disabled: (v) => !v.id },
    { name: 'details', label: km ? 'ព័ត៌មានលម្អិត / ប្លង់' : 'Details / drawings', type: 'textarea', span: 2 },
  ];
  return (
    <CrudPage icon={ClipboardList} title={t('workOrders')} module="workorders" endpoint="/work-orders" exportName="WorkOrders"
      subtitle={km ? 'ចាត់ការងារឱ្យក្រុម — មេការរាយការណ៍វឌ្ឍនភាពពី «ក្រុមរបស់ខ្ញុំ»' : 'Give work to a crew — the foreman reports progress from “My crew”'}
      columns={columns} fields={fields} canEditRow={(r) => r.status !== 'CANCELLED'}
      defaults={() => ({ priority: 'NORMAL', start_date: today })}
      filters={[
        { name: 'crew_id', label: km ? 'ក្រុម' : 'Crew', optionsFrom: crewOpts },
        { name: 'project_id', label: km ? 'ការដ្ឋាន' : 'Site', optionsFrom: activePrjOpts },
        { name: 'status', label: t('status'), options: enumOpts(STATUSES, label) },
        { name: 'priority', label: km ? 'អាទិភាព' : 'Priority', options: enumOpts(PRIORITIES, label) },
      ]} />
  );
}
