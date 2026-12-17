import { Clock4 } from 'lucide-react';
import { useI18n, useEnum } from '../lib/i18n.jsx';
import { date, thisMonth, todayKH } from '../lib/format.js';
import { empOpts, activePrjOpts, enumOpts } from '../lib/options.js';
import { CrudPage } from '../components/CrudPage.jsx';
import { Badge } from '../components/ui.jsx';
import { empColumn, moneyColumn } from '../components/cells.jsx';

export default function Overtime() {
  const { t, lang } = useI18n();
  const label = useEnum();
  const km = lang === 'km';
  const columns = [
    empColumn(t('employee')),
    { key: 'work_date', label: t('date'), sortable: true, render: (r) => date(r.work_date, lang) },
    { key: 'project_name', label: t('project'), render: (r) => <span className="text-xs">{r.project_name || '—'}</span> },
    { key: 'start_time', label: km ? 'ម៉ោង' : 'Time', exportValue: (r) => `${r.start_time}-${r.end_time}`, render: (r) => <span className="font-mono text-xs">{r.start_time} → {r.end_time}</span> },
    { key: 'hours', label: t('hours'), align: 'right', type: 'number', render: (r) => <b>{r.hours}</b> },
    { key: 'multiplier', label: '×', align: 'right', render: (r) => `${r.multiplier}×` },
    moneyColumn('amount', t('amount')),
    { key: 'reason', label: km ? 'មូលហេតុ' : 'Reason', render: (r) => <span className="line-clamp-1 max-w-[220px] text-xs text-slate-500">{r.reason || '—'}</span> },
    { key: 'status', label: t('status'), render: (r) => <div className="flex flex-col gap-0.5"><Badge status={r.status} />{r.payroll_id && <span className="text-[10px] text-slate-400">{km ? 'បានបញ្ចូលក្នុងប្រាក់ខែ' : 'In payroll'}</span>}</div> },
    { key: 'created_by_name', label: km ? 'បញ្ចូលដោយ' : 'Entered by', render: (r) => <span className="text-xs text-slate-500">{r.created_by_name}</span> },
  ];
  const fields = [
    { name: 'employee_id', label: t('employee'), type: 'select', required: true, optionsFrom: empOpts, span: 2 },
    { name: 'project_id', label: t('project'), type: 'select', optionsFrom: activePrjOpts },
    { name: 'work_date', label: t('date'), type: 'date', required: true },
    { name: 'start_time', label: km ? 'ម៉ោងចាប់ផ្តើម' : 'Start time', type: 'time', required: true },
    { name: 'end_time', label: km ? 'ម៉ោងបញ្ចប់' : 'End time', type: 'time', required: true },
    { name: 'multiplier', label: km ? 'មេគុណ (ទទេ = តាមការកំណត់)' : 'Multiplier (blank = company default)', type: 'number', step: '0.25', min: 1 },
    { name: 'reason', label: km ? 'មូលហេតុ' : 'Reason', type: 'textarea', span: 2 },
  ];
  return (
    <CrudPage icon={Clock4} title={t('overtime')} module="overtime" endpoint="/overtime" exportName="Overtime"
      subtitle={km ? 'ម៉ោងបន្ថែមត្រូវអនុម័តមុនបញ្ចូលក្នុងប្រាក់ខែ' : 'Only approved overtime is included in payroll. Amount is calculated by the server.'}
      columns={columns} fields={fields} approval canEditRow={(r) => r.status === 'PENDING'}
      defaults={() => ({ work_date: todayKH(), start_time: '17:00', end_time: '19:00' })}
      filters={[
        { name: 'month', type: 'month', default: thisMonth() },
        { name: 'status', label: t('status'), options: enumOpts(['PENDING', 'APPROVED', 'REJECTED'], label) },
        { name: 'employee_id', label: t('employee'), optionsFrom: empOpts },
      ]} />
  );
}
