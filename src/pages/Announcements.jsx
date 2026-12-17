// Notice board: HR / admin write notices for everyone or for one site. People read them on the dashboard and in My portal.
import { Megaphone, Pin } from 'lucide-react';
import { useI18n, useEnum } from '../lib/i18n.jsx';
import { date, todayKH } from '../lib/format.js';
import { activePrjOpts, enumOpts } from '../lib/options.js';
import { CrudPage } from '../components/CrudPage.jsx';
import { Badge } from '../components/ui.jsx';

export default function Announcements() {
  const { lang, t } = useI18n();
  const km = lang === 'km';
  const label = useEnum();
  const columns = [
    { key: 'title', label: km ? 'ចំណងជើង' : 'Title', render: (r) => <div className="max-w-md"><div className="flex items-center gap-1.5 font-semibold text-navy-800">{r.pinned === 'Y' && <Pin className="size-3.5 text-amber-500" />}{r.title}</div><div className="line-clamp-2 text-xs text-slate-500">{r.body}</div></div> },
    { key: 'severity', label: km ? 'កម្រិត' : 'Level', render: (r) => <Badge status={r.severity} /> },
    { key: 'project_code', label: km ? 'សម្រាប់' : 'For', render: (r) => r.project_code ? `${r.project_code} · ${r.project_name}` : (km ? 'គ្រប់គ្នា' : 'Everyone') },
    { key: 'publish_on', label: km ? 'ចេញផ្សាយ' : 'From', sortable: true, render: (r) => date(r.publish_on, lang) },
    { key: 'expires_on', label: km ? 'ផុតកំណត់' : 'Until', render: (r) => (r.expires_on ? date(r.expires_on, lang) : '—') },
    { key: 'status', label: t('status'), render: (r) => <Badge status={r.status} /> },
    { key: 'created_by_name', label: km ? 'អ្នកសរសេរ' : 'By' },
  ];
  const fields = [
    { name: 'title', label: km ? 'ចំណងជើង' : 'Title', required: true, span: 2 },
    { name: 'body', label: km ? 'ខ្លឹមសារ' : 'Message', type: 'textarea', required: true, span: 2 },
    { name: 'severity', label: km ? 'កម្រិត' : 'Level', type: 'select', required: true, options: enumOpts(['INFO', 'IMPORTANT', 'URGENT'], label) },
    { name: 'project_id', label: km ? 'សម្រាប់ការដ្ឋាន (ទទេ = គ្រប់គ្នា)' : 'For one site (empty = everyone)', type: 'select', optionsFrom: activePrjOpts },
    { name: 'publish_on', label: km ? 'ចេញផ្សាយពីថ្ងៃ' : 'Show from', type: 'date', required: true },
    { name: 'expires_on', label: km ? 'បង្ហាញដល់ថ្ងៃ' : 'Show until', type: 'date' },
    { name: 'pinned', label: km ? 'ខ្ទាស់នៅលើគេ' : 'Pin to top', type: 'select', required: true, options: [{ value: 'N', label: km ? 'ទេ' : 'No' }, { value: 'Y', label: km ? 'បាទ/ចាស' : 'Yes' }] },
    { name: 'status', label: t('status'), type: 'select', options: enumOpts(['ACTIVE', 'ARCHIVED'], label), disabled: (v) => !v.id },
  ];
  return (
    <CrudPage icon={Megaphone} title={t('announcements')} module="announcements" endpoint="/announcements" exportName="Notices"
      subtitle={km ? 'សេចក្តីជូនដំណឹងបង្ហាញលើផ្ទាំងគ្រប់គ្រង និងផ្ទាំងរបស់ខ្ញុំ' : 'Notices appear on the dashboard and in My portal'}
      columns={columns} fields={fields} defaults={() => ({ severity: 'INFO', pinned: 'N', publish_on: todayKH() })}
      filters={[{ name: 'status', label: t('status'), options: enumOpts(['ACTIVE', 'ARCHIVED'], label) }]} />
  );
}
