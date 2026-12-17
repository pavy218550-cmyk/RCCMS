import { useState } from 'react';
import { HandCoins, Eye, Ban, Wallet, Download } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useI18n, useEnum } from '../lib/i18n.jsx';
import { date, money, monthLabel, todayKH, D } from '../lib/format.js';
import { empOpts, enumOpts, CURRENCIES } from '../lib/options.js';
import { exportRows } from '../lib/export.js';
import { CrudPage } from '../components/CrudPage.jsx';
import { SimpleTable } from '../components/DataTable.jsx';
import { Badge, Button, ConfirmDialog, ErrorBox, Field, Input, Loading, Modal, Progress, Textarea, useAsync, useToast } from '../components/ui.jsx';
import { empColumn, moneyColumn } from '../components/cells.jsx';

export default function Loans() {
  const { t, lang } = useI18n();
  const label = useEnum();
  const km = lang === 'km';
  const [detail, setDetail] = useState(null);

  const columns = [
    { key: 'loan_no', label: km ? 'លេខ' : 'Loan #', sortable: true, render: (r) => <span className="font-mono text-xs font-semibold">{r.loan_no}</span> },
    empColumn(t('employee')),
    { key: 'loan_date', label: t('date'), sortable: true, render: (r) => date(r.loan_date, lang) },
    moneyColumn('principal', km ? 'ប្រាក់ខ្ចី' : 'Principal'),
    moneyColumn('monthly_deduction', km ? 'កាត់ប្រចាំខែ' : 'Monthly'),
    { key: 'repaid_amount', label: km ? 'វឌ្ឍនភាពសង' : 'Repaid', type: 'money', render: (r) => {
      const pct = D(r.principal).gt(0) ? D(r.repaid_amount).div(r.principal).mul(100).toNumber() : 0;
      return <div className="w-36"><div className="mb-1 flex justify-between text-[11px]"><span>{money(r.repaid_amount, r.currency)}</span><span className="text-slate-400">{Math.round(pct)}%</span></div>
        <Progress value={pct} tone={r.status === 'PAID' ? 'bg-ok' : 'bg-brand'} height="h-1.5" /></div>;
    } },
    moneyColumn('remaining', t('remaining'), 'currency', { render: (r) => <b className={D(r.remaining).gt(0) ? 'text-red-600' : 'text-green-600'}>{money(r.remaining, r.currency)}</b> }),
    { key: 'status', label: t('status'), render: (r) => <Badge status={r.status} /> },
  ];
  const fields = [
    { name: 'employee_id', label: t('employee'), type: 'select', required: true, optionsFrom: empOpts, span: 2 },
    { name: 'loan_date', label: t('date'), type: 'date', required: true },
    { name: 'currency', label: t('currency'), type: 'select', required: true, options: CURRENCIES },
    { name: 'principal', label: km ? 'ចំនួនខ្ចី' : 'Loan amount', type: 'money', required: true, min: 0.01 },
    { name: 'monthly_deduction', label: km ? 'ចំនួនកាត់ប្រចាំខែ' : 'Monthly deduction', type: 'money', required: true, min: 0.01,
      hint: km ? 'កាត់ពីប្រាក់ខែរហូតដល់សងគ្រប់ — មិនលើសសមតុល្យ' : 'Deducted from payroll until fully repaid — never more than the balance' },
    { name: 'reason', label: km ? 'មូលហេតុ' : 'Reason', type: 'textarea', span: 2 },
  ];
  return (
    <>
      <CrudPage icon={HandCoins} title={t('loans')} module="loans" endpoint="/loans" exportName="Employee_Loans"
        subtitle={km ? 'ប្រាក់ខ្ចី/បុរេប្រទាន កាត់ស្វ័យប្រវត្តិពីប្រាក់ខែ ពេលចាក់សោប្រាក់ខែ' : 'Loans and salary advances, deducted automatically when payroll is locked'}
        columns={columns} fields={fields} approval canEditRow={(r) => r.status === 'PENDING'} onRowClick={(r) => setDetail(r.id)}
        defaults={() => ({ loan_date: todayKH(), currency: 'USD' })}
        extraActions={(r) => <Button size="sm" variant="ghost" icon={Eye} onClick={() => setDetail(r.id)} aria-label="Details" />}
        filters={[
          { name: 'status', label: t('status'), options: enumOpts(['PENDING', 'ACTIVE', 'PAID', 'REJECTED', 'CANCELLED'], label) },
          { name: 'employee_id', label: t('employee'), optionsFrom: empOpts },
        ]} />
      <LoanDetail id={detail} onClose={() => setDetail(null)} />
    </>
  );
}

function LoanDetail({ id, onClose }) {
  const { can } = useAuth();
  const { t, lang } = useI18n();
  const km = lang === 'km';
  const toast = useToast();
  const { data, error, loading, reload } = useAsync(() => (id ? api.get(`/loans/${id}/detail`) : Promise.resolve(null)), [id]);
  const [repay, setRepay] = useState(null);
  const [cancel, setCancel] = useState(false);
  const loan = data?.loan;

  const doRepay = async (e) => {
    e.preventDefault();
    try {
      const r = await api.post(`/loans/${id}/repay`, { ...repay, amount: Number(repay.amount) });
      toast.success(r.paidOff ? (km ? 'សងរួចរាល់!' : 'Loan fully repaid!') : `${t('remaining')}: ${money(r.remaining, loan.currency)}`);
      setRepay(null); reload();
    } catch (err) { setRepay((s) => ({ ...s, error: err })); }
  };

  return (
    <Modal open={!!id} onClose={onClose} size="lg" title={loan ? `${loan.loan_no} · ${km ? loan.name_km : loan.name_en}` : t('loading')}>
      {loading && !data ? <Loading /> : error ? <ErrorBox error={error} /> : loan && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[[km ? 'ប្រាក់ខ្ចី' : 'Principal', loan.principal, 'text-navy-800'], [km ? 'បានសង' : 'Repaid', loan.repaid_amount, 'text-green-600'],
              [t('remaining'), loan.remaining, 'text-red-600'], [km ? 'ប្រចាំខែ' : 'Monthly', loan.monthly_deduction, 'text-slate-700']].map(([l, v, c]) => (
              <div key={l} className="rounded-xl bg-slate-50 p-3"><div className="text-[11px] font-semibold uppercase text-slate-500">{l}</div><div className={`text-lg font-extrabold ${c}`}>{money(v, loan.currency)}</div></div>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
            <Badge status={loan.status} /> <span>{date(loan.loan_date, lang)}</span>
            {loan.approved_by_name && <span>· {km ? 'អនុម័តដោយ' : 'approved by'} <b>{loan.approved_by_name}</b></span>}
            <span>· {km ? 'បង្កើតដោយ' : 'created by'} {loan.created_by_name}</span>
          </div>
          {loan.reason && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{loan.reason}</p>}

          <div>
            <h4 className="mb-2 text-sm font-bold text-navy-800">{km ? 'ប្រវត្តិការសង' : 'Repayment history'}</h4>
            <SimpleTable dense empty={km ? 'មិនទាន់មានការសង' : 'No repayments yet'} rows={data.repayments} columns={[
              { key: 'repay_date', label: t('date'), render: (r) => date(r.repay_date, lang) },
              { key: 'method', label: km ? 'វិធី' : 'Method', render: (r) => <Badge tone={r.method === 'PAYROLL' ? 'blue' : 'green'} dot={false}>{r.method === 'PAYROLL' ? `${t('payroll')} ${monthLabel(r.period_month, lang)}` : r.method}</Badge> },
              { key: 'note', label: 'Note', render: (r) => <span className="text-xs text-slate-500">{r.note}</span> },
              { key: 'amount', label: t('amount'), align: 'right', render: (r) => <b>{money(r.amount, loan.currency)}</b> },
            ]} />
          </div>

          {data.schedule.length > 0 && (
            <div>
              <div className="mb-2 flex items-center justify-between">
                <h4 className="text-sm font-bold text-navy-800">{km ? 'កាលវិភាគសងប៉ាន់ស្មាន' : 'Projected repayment schedule'}</h4>
                <Button size="sm" variant="outline" icon={Download} onClick={() => exportRows(data.schedule, [{ key: 'month', label: 'Month' }, { key: 'amount', label: 'Deduction', type: 'money' }, { key: 'balance', label: 'Balance after', type: 'money' }], `${loan.loan_no}_schedule`)}>Excel</Button>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {data.schedule.map((s) => (
                  <div key={s.month} className="rounded-lg border border-slate-100 p-2 text-xs">
                    <div className="font-semibold text-slate-700">{monthLabel(s.month, lang)}</div>
                    <div>−{money(s.amount, loan.currency)}</div>
                    <div className="text-slate-400">{t('remaining')} {money(s.balance, loan.currency)}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
            {loan.status === 'ACTIVE' && can('loans', 'edit') && <Button variant="success" icon={Wallet} onClick={() => setRepay({ amount: '', repay_date: todayKH(), note: '' })}>{km ? 'សងជាសាច់ប្រាក់' : 'Record cash repayment'}</Button>}
            {['PENDING', 'ACTIVE'].includes(loan.status) && D(loan.repaid_amount).eq(0) && can('loans', 'approve') &&
              <Button variant="outline" className="text-red-600" icon={Ban} onClick={() => setCancel(true)}>{km ? 'លុបចោល' : 'Cancel loan'}</Button>}
          </div>

          <Modal open={!!repay} onClose={() => setRepay(null)} size="sm" title={km ? 'សងប្រាក់ខ្ចី' : 'Cash repayment'}
            footer={<><Button variant="outline" onClick={() => setRepay(null)}>{t('cancel')}</Button><Button onClick={doRepay}>{t('save')}</Button></>}>
            {repay && (
              <form onSubmit={doRepay} className="space-y-3">
                {repay.error && <ErrorBox error={repay.error} />}
                <Field label={`${t('amount')} (${loan.currency})`} hint={`Max ${money(loan.remaining, loan.currency)}`} required>
                  <Input type="number" step="0.01" min="0.01" max={loan.remaining} value={repay.amount} onChange={(e) => setRepay((s) => ({ ...s, amount: e.target.value }))} required />
                </Field>
                <Field label={t('date')} required><Input type="date" value={repay.repay_date} onChange={(e) => setRepay((s) => ({ ...s, repay_date: e.target.value }))} /></Field>
                <Field label="Note"><Textarea value={repay.note} onChange={(e) => setRepay((s) => ({ ...s, note: e.target.value }))} /></Field>
              </form>
            )}
          </Modal>
          <ConfirmDialog open={cancel} onClose={() => setCancel(false)} tone="danger" withReason reasonRequired title={km ? 'លុបចោលប្រាក់ខ្ចី' : 'Cancel loan'}
            message={km ? 'ប្រាក់ខ្ចីនឹងមិនត្រូវកាត់ពីប្រាក់ខែទៀតទេ។ សូមបញ្ជាក់មូលហេតុ។' : 'The loan will no longer be deducted. A reason is required and recorded in the audit log.'}
            onConfirm={async (reason) => { try { await api.post(`/loans/${id}/cancel`, { reason }); toast.success('Cancelled'); reload(); } catch (e) { toast.error(e); throw e; } }} />
        </div>
      )}
    </Modal>
  );
}
