import { Wrench } from 'lucide-react';
import { useI18n, useEnum } from '../lib/i18n.jsx';
import { date, todayKH } from '../lib/format.js';
import { vehOpts, enumOpts, CURRENCIES } from '../lib/options.js';
import { CrudPage } from '../components/CrudPage.jsx';
import { EquipmentPhoto } from '../components/brand.jsx';
import { Badge } from '../components/ui.jsx';
import { moneyColumn } from '../components/cells.jsx';

const TYPES = ['PREVENTIVE', 'REPAIR', 'INSPECTION', 'TIRE', 'OIL_CHANGE', 'OTHER'];

export default function Maintenance() {
  const { t, lang } = useI18n();
  const km = lang === 'km';
  const label = useEnum();
  const columns = [
    { key: 'maint_no', label: '#', sortable: true, render: (r) => <span className="font-mono text-xs font-semibold">{r.maint_no}</span> },
    { key: 'maint_date', label: t('date'), sortable: true, render: (r) => date(r.maint_date, lang) },
    { key: 'vehicle_name', label: t('equipment'), exportValue: (r) => `${r.vehicle_code} ${r.vehicle_name}`, render: (r) => (
      <div className="flex items-center gap-2.5"><EquipmentPhoto vehicle={r} className="h-9 w-12" rounded="rounded-lg" />
        <div><div className="font-semibold">{r.vehicle_name}</div><div className="font-mono text-[11px] text-slate-400">{r.vehicle_code}</div></div></div>) },
    { key: 'maint_type', label: km ? 'ប្រភេទ' : 'Type', exportValue: (r) => r.maint_type, render: (r) => <Badge tone={r.maint_type === 'REPAIR' ? 'red' : r.maint_type === 'PREVENTIVE' ? 'green' : 'blue'} dot={false}>{label(r.maint_type)}</Badge> },
    { key: 'description', label: t('description'), render: (r) => <span className="line-clamp-2 max-w-[260px] text-xs text-slate-600">{r.description}</span> },
    { key: 'provider', label: km ? 'ជាង/ហាង' : 'Provider', render: (r) => <span className="text-xs">{r.provider || '—'}</span> },
    moneyColumn('parts_cost', km ? 'គ្រឿងបន្លាស់' : 'Parts'),
    moneyColumn('labor_cost', km ? 'ឈ្នួល' : 'Labor'),
    moneyColumn('total_cost', t('total')),
    { key: 'downtime_days', label: km ? 'ថ្ងៃឈប់' : 'Downtime', align: 'right', type: 'number' },
    { key: 'next_service_date', label: km ? 'ថែទាំបន្ទាប់' : 'Next service', render: (r) => r.next_service_date ? date(r.next_service_date, lang) : '—' },
    { key: 'status', label: t('status'), render: (r) => <div className="flex flex-col gap-0.5"><Badge status={r.status} />{r.approval_status && <span className="text-[10px] text-slate-400">{km ? 'ចំណាយ' : 'Expense'}: {label(r.approval_status)}</span>}</div> },
  ];
  const fields = [
    { name: 'vehicle_id', label: t('equipment'), type: 'vehicle', required: true, span: 2 },
    { name: 'maint_date', label: t('date'), type: 'date', required: true },
    { name: 'maint_type', label: km ? 'ប្រភេទ' : 'Type', type: 'select', required: true, options: enumOpts(TYPES, label) },
    { name: 'status', label: t('status'), type: 'select', required: true, options: enumOpts(['SCHEDULED', 'IN_PROGRESS', 'COMPLETED'], label) },
    { name: 'provider', label: km ? 'ជាង / ហាងជួសជុល' : 'Service provider' },
    { name: 'description', label: t('description'), type: 'textarea', span: 2 },
    { name: 'spare_parts', label: km ? 'គ្រឿងបន្លាស់ដែលបានប្តូរ' : 'Spare parts replaced', span: 2 },
    { name: 'currency', label: t('currency'), type: 'select', required: true, options: CURRENCIES },
    { name: 'parts_cost', label: km ? 'តម្លៃគ្រឿងបន្លាស់' : 'Parts cost', type: 'money' },
    { name: 'labor_cost', label: km ? 'ថ្លៃឈ្នួល' : 'Labor cost', type: 'money' },
    { name: 'engine_hours', label: km ? 'ម៉ោងម៉ាស៊ីនពេលថែទាំ' : 'Engine hours at service', type: 'number' },
    { name: 'downtime_days', label: km ? 'ចំនួនថ្ងៃឈប់ដំណើរការ' : 'Downtime (days)', type: 'number', step: '0.5' },
    { name: 'next_service_date', label: km ? 'ថ្ងៃថែទាំបន្ទាប់' : 'Next service date', type: 'date' },
  ];
  return (
    <CrudPage icon={Wrench} title={t('maintenance')} module="maintenance" endpoint="/maintenance" exportName="Maintenance"
      subtitle={km ? 'ការថែទាំ និងជួសជុល — ចំណាយបង្កើតស្វ័យប្រវត្តិ ហើយត្រូវអនុម័ត' : 'Service and repairs. Costs create a linked expense that needs approval.'}
      columns={columns} fields={fields} canEditRow={(r) => r.approval_status !== 'APPROVED'}
      defaults={() => ({ maint_date: todayKH(), maint_type: 'PREVENTIVE', status: 'COMPLETED', currency: 'USD', parts_cost: '0', labor_cost: '0' })}
      filters={[
        { name: 'vehicle_id', label: t('equipment'), optionsFrom: vehOpts },
        { name: 'maint_type', label: km ? 'ប្រភេទ' : 'Type', options: enumOpts(TYPES, label) },
        { name: 'status', label: t('status'), options: enumOpts(['SCHEDULED', 'IN_PROGRESS', 'COMPLETED'], label) },
      ]} />
  );
}
