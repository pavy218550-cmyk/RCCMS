import { CircleDollarSign } from 'lucide-react';
import { useI18n, useEnum } from '../lib/i18n.jsx';
import { date, todayKH } from '../lib/format.js';
import { prjOpts, enumOpts, CURRENCIES, PAY_METHODS } from '../lib/options.js';
import { CrudPage } from '../components/CrudPage.jsx';
import { Badge } from '../components/ui.jsx';
import { moneyColumn } from '../components/cells.jsx';

export default function Income() {
  const { t, lang } = useI18n();
  const km = lang === 'km';
  const label = useEnum();
  const columns = [
    { key: 'income_no', label: '#', sortable: true, render: (r) => <span className="font-mono text-xs font-semibold">{r.income_no}</span> },
    { key: 'income_date', label: t('date'), sortable: true, render: (r) => date(r.income_date, lang) },
    { key: 'project_name', label: t('project'), render: (r) => <span className="text-xs">{r.project_name || '—'}</span> },
    { key: 'client', label: km ? 'អតិថិជន' : 'Client', render: (r) => <span className="text-xs">{r.client || '—'}</span> },
    { key: 'description', label: t('description'), render: (r) => <span className="line-clamp-1 max-w-[300px]">{r.description}</span> },
    moneyColumn('amount', t('amount')),
    { key: 'payment_method', label: km ? 'ទទួលតាម' : 'Received by', render: (r) => <span className="text-xs">{r.payment_method}</span> },
    { key: 'status', label: t('status'), render: (r) => <Badge status={r.status} /> },
    { key: 'created_by_name', label: km ? 'បញ្ចូលដោយ' : 'Entered by', render: (r) => <span className="text-xs text-slate-500">{r.created_by_name}</span> },
  ];
  const fields = [
    { name: 'income_date', label: t('date'), type: 'date', required: true },
    { name: 'project_id', label: t('project'), type: 'select', optionsFrom: prjOpts },
    { name: 'client', label: km ? 'អតិថិជន / ម្ចាស់គម្រោង' : 'Client' },
    { name: 'payment_method', label: km ? 'វិធីទទួល' : 'Method', type: 'select', required: true, options: PAY_METHODS },
    { name: 'description', label: t('description'), required: true, span: 2 },
    { name: 'amount', label: t('amount'), type: 'money', required: true, min: 0.01 },
    { name: 'currency', label: t('currency'), type: 'select', required: true, options: CURRENCIES },
  ];
  return (
    <CrudPage icon={CircleDollarSign} title={t('income')} module="income" endpoint="/income" exportName="Income"
      subtitle={km ? 'ការទូទាត់ពីម្ចាស់គម្រោង និងចំណូលផ្សេងៗ' : 'Progress payments from clients and other income'}
      columns={columns} fields={fields} approval canEditRow={(r) => r.status === 'PENDING'}
      defaults={() => ({ income_date: todayKH(), currency: 'USD', payment_method: 'BANK' })}
      filters={[
        { name: 'status', label: t('status'), options: enumOpts(['PENDING', 'APPROVED', 'REJECTED'], label) },
        { name: 'project_id', label: t('project'), optionsFrom: prjOpts },
      ]} />
  );
}
