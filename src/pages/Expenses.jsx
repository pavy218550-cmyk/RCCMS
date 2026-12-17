import { Receipt } from 'lucide-react';
import { useAuth } from '../lib/auth.jsx';
import { useI18n, useEnum } from '../lib/i18n.jsx';
import { date, thisMonth, todayKH } from '../lib/format.js';
import { catOpts, activePrjOpts, prjOpts, enumOpts, crewOpts, CURRENCIES, PAY_METHODS } from '../lib/options.js';
import { CrudPage } from '../components/CrudPage.jsx';
import { Badge } from '../components/ui.jsx';
import { moneyColumn } from '../components/cells.jsx';

const SOURCE_TONE = { MANUAL: 'slate', FUEL: 'amber', MAINTENANCE: 'purple', PAYROLL: 'blue' };

export default function Expenses() {
  const { user } = useAuth();
  const { t, lang } = useI18n();
  const km = lang === 'km';
  const label = useEnum();
  const columns = [
    { key: 'txn_no', label: '#', sortable: true, render: (r) => <span className="font-mono text-xs font-semibold">{r.txn_no}</span> },
    { key: 'txn_date', label: t('date'), sortable: true, render: (r) => date(r.txn_date, lang) },
    { key: 'category_name', label: km ? 'ប្រភេទ' : 'Category', render: (r) => <span className="inline-flex items-center gap-1.5 text-xs font-semibold"><span className="size-2.5 rounded-sm" style={{ background: r.category_color || '#94a3b8' }} />{km ? r.category_name_km : r.category_name}</span> },
    { key: 'description', label: t('description'), render: (r) => <div className="max-w-[280px]"><div className="line-clamp-1 text-sm">{r.description}</div>{r.vendor && <div className="text-[11px] text-slate-400">{r.vendor}</div>}</div> },
    { key: 'project_name', label: t('project'), render: (r) => <span className="text-xs">{r.project_name || r.vehicle_name || '—'}</span> },
    moneyColumn('amount', t('amount')),
    { key: 'amount_usd', label: 'USD', align: 'right', type: 'money', hidden: false, render: (r) => r.currency === 'KHR' ? <span className="text-xs text-slate-400">${Number(r.amount_usd).toFixed(2)}</span> : '' },
    { key: 'payment_method', label: km ? 'បង់តាម' : 'Paid by', render: (r) => <span className="text-xs">{r.payment_method}</span> },
    { key: 'source', label: km ? 'ប្រភព' : 'Source', render: (r) => <Badge tone={SOURCE_TONE[r.source]} dot={false}>{label(r.source)}</Badge> },
    { key: 'status', label: t('status'), exportValue: (r) => r.status, render: (r) => <div title={r.reject_reason || ''}><Badge status={r.status} />{r.approved_by_name && <div className="mt-0.5 text-[10px] text-slate-400">{r.approved_by_name}</div>}</div> },
    { key: 'created_by_name', label: km ? 'បញ្ចូលដោយ' : 'Entered by', render: (r) => <span className="text-xs text-slate-500">{r.created_by_name}</span> },
  ];
  const fields = [
    { name: 'txn_date', label: t('date'), type: 'date', required: true },
    { name: 'category_id', label: km ? 'ប្រភេទចំណាយ' : 'Category', type: 'select', required: true, optionsFrom: catOpts },
    { name: 'description', label: t('description'), required: true, span: 2 },
    { name: 'amount', label: t('amount'), type: 'money', required: true, min: 0.01 },
    { name: 'currency', label: t('currency'), type: 'select', required: true, options: CURRENCIES },
    { name: 'payment_method', label: km ? 'វិធីបង់' : 'Payment method', type: 'select', required: true, options: PAY_METHODS },
    { name: 'vendor', label: km ? 'អ្នកផ្គត់ផ្គង់' : 'Vendor / supplier' },
    { name: 'project_id', label: t('project'), type: 'select', optionsFrom: activePrjOpts },
    { name: 'vehicle_id', label: t('equipment'), type: 'vehicle', span: 2, onPick: (v, s) => ({ ...(v && !s.project_id && v.project_id ? { project_id: v.project_id } : {}), ...(v?.crew_id && !s.crew_id ? { crew_id: v.crew_id } : {}) }) },
    { name: 'crew_id', label: km ? 'ក្រុមការងារ (របាយការណ៍ចំណាយតាមក្រុម)' : 'Crew (crew expense statement)', type: 'select', optionsFrom: crewOpts },
  ];
  return (
    <CrudPage icon={Receipt} title={t('expenses')} module="expenses" endpoint="/expenses" exportName="Expenses"
      subtitle={km ? 'ចំណាយទាំងអស់ត្រូវអនុម័តដោយអ្នកផ្សេងក្រៅពីអ្នកបញ្ចូល' : 'Every expense is approved by someone other than the person who entered it'}
      columns={columns} fields={fields} approval newLabel={t('addExpense')}
      canEditRow={(r) => r.status === 'PENDING' && r.source === 'MANUAL' && (r.created_by === user.id || !user.ownOnly)}
      defaults={() => ({ txn_date: todayKH(), currency: 'USD', payment_method: 'CASH' })}
      filters={[
        { name: 'month', type: 'month', default: thisMonth() },
        { name: 'status', label: t('status'), options: enumOpts(['PENDING', 'APPROVED', 'REJECTED'], label) },
        { name: 'category_id', label: km ? 'ប្រភេទ' : 'Category', optionsFrom: (l) => (l.categories || []).map((c) => ({ value: c.id, label: km ? c.name_km : c.name_en })) },
        { name: 'project_id', label: t('project'), optionsFrom: prjOpts },
        { name: 'source', label: km ? 'ប្រភព' : 'Source', options: enumOpts(['MANUAL', 'FUEL', 'MAINTENANCE', 'PAYROLL'], label) },
      ]} />
  );
}
