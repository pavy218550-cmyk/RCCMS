import { useEffect, useRef, useState } from 'react';
import { HandCoins, Eye, Ban, Wallet, Download, ScanLine, Banknote, QrCode, CheckCircle2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useI18n, useEnum } from '../lib/i18n.jsx';
import { date, money, monthLabel, todayKH, D } from '../lib/format.js';
import { empOpts, enumOpts, CURRENCIES } from '../lib/options.js';
import { exportRows } from '../lib/export.js';
import { buildKhqr } from '../../shared/khqr.js';
import { CrudPage } from '../components/CrudPage.jsx';
import { SimpleTable } from '../components/DataTable.jsx';
import { Avatar, Badge, Button, ConfirmDialog, ErrorBox, Field, Input, Loading, Modal, Progress, Textarea, cx, useAsync, useToast } from '../components/ui.jsx';
import { empColumn, moneyColumn } from '../components/cells.jsx';
import { KhqrCard } from '../components/Khqr.jsx';
import CardQrScanner from '../components/CardQrScanner.jsx';
import { LoanStageBadge, LoanSteps } from '../components/LoanStage.jsx';

export default function Loans() {
  const { t, lang } = useI18n();
  const { can } = useAuth();
  const label = useEnum();
  const km = lang === 'km';
  const [detail, setDetail] = useState(null);
  const [disburse, setDisburse] = useState(null); // holds the list reload fn while the payout flow is open
  const [quickPay, setQuickPay] = useState(null); // an approved loan to pay out straight from the list
  const reloadRef = useRef(null);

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
    { key: 'status', label: t('status'), render: (r) => <LoanStageBadge loan={r} km={km} /> },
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
        headerActions={(reload) => { reloadRef.current = reload; return can('loans', 'edit') && (
          <Button variant="outline" icon={ScanLine} onClick={() => setDisburse(() => reload)}>{km ? 'ស្កេនកាតបើកលុយ' : 'Scan card to pay'}</Button>
        ); }}
        defaults={() => ({ loan_date: todayKH(), currency: 'USD' })}
        extraActions={(r) => (<>
          {r.status === 'ACTIVE' && !r.disbursed_at && can('loans', 'edit') && (
            <Button size="sm" icon={QrCode} onClick={(ev) => { ev?.stopPropagation?.(); setQuickPay(r); }}>{km ? 'បើកលុយ' : 'Pay out'}</Button>
          )}
          <Button size="sm" variant="ghost" icon={Eye} onClick={() => setDetail(r.id)} aria-label="Details" />
        </>)}
        filters={[
          { name: 'status', label: t('status'), options: enumOpts(['PENDING', 'ACTIVE', 'PAID', 'REJECTED', 'CANCELLED'], label) },
          { name: 'employee_id', label: t('employee'), optionsFrom: empOpts },
        ]} />
      <LoanDetail id={detail} onClose={() => setDetail(null)} onPay={(l) => setQuickPay(l)} />
      <QuickPay loan={quickPay} onClose={() => setQuickPay(null)} onDone={() => { setQuickPay(null); reloadRef.current?.(); setDetail(null); }} />
      <LoanDisburse open={!!disburse} onClose={() => setDisburse(null)} onDone={disburse} />
    </>
  );
}

/* Pay out approved loans by scanning the worker's ID card, then sending the money by Bakong KHQR or cash. */
function LoanDisburse({ open, onClose, onDone }) {
  const { lang } = useI18n();
  const km = lang === 'km';
  const toast = useToast();
  const [scanOpen, setScanOpen] = useState(false);
  const [scan, setScan] = useState(null); // { employee, loans, awaiting, totals, token }
  const [pay, setPay] = useState(null);   // { loan, method, pay_ref, error }

  useEffect(() => { if (open) { setScan(null); setPay(null); setScanOpen(true); } }, [open]);

  const onScan = async (text) => {
    try {
      const r = await api.get(`/loans/scan/${encodeURIComponent(text)}`);
      setScan({ ...r, token: text });
      const name = km ? r.employee.name_km : r.employee.name_en;
      return { ok: true, person: r.employee, title: name,
        message: r.totals.awaiting > 0
          ? (km ? `${r.totals.awaiting} ប្រាក់ខ្ចីរង់ចាំបើក` : `${r.totals.awaiting} loan(s) awaiting payout`)
          : (km ? 'គ្មានប្រាក់ខ្ចីរង់ចាំបើកទេ' : 'No loans awaiting payout') };
    } catch (e) {
      return { ok: false, title: km ? 'រកមិនឃើញ' : 'Not found', message: e.message };
    }
  };

  const reloadScan = async () => {
    if (!scan) return;
    try { const r = await api.get(`/loans/scan/${encodeURIComponent(scan.token)}`); setScan({ ...r, token: scan.token }); } catch { /* keep */ }
  };

  const doPay = async () => {
    try {
      await api.post(`/loans/${pay.loan.id}/disburse`, { qr_token: scan.token, method: pay.method, pay_ref: pay.pay_ref || undefined });
      toast.success(km ? 'បើកលុយរួចរាល់ 🎉' : 'Loan paid out 🎉');
      setPay(null);
      await reloadScan();
      onDone?.();
    } catch (e) { setPay((s) => ({ ...s, error: e })); }
  };

  const e = scan?.employee;
  const payQr = (() => {
    if (!pay || pay.method !== 'KHQR' || !e?.bakong_id) return null;
    try { return buildKhqr({ bakongId: e.bakong_id, name: e.name_en, amount: Number(pay.loan.principal), currency: pay.loan.currency === 'KHR' ? 'KHR' : 'USD', bill: pay.loan.loan_no, purpose: `Loan ${pay.loan.loan_no}` }); }
    catch { return null; }
  })();

  return (
    <>
      <Modal open={open} onClose={onClose} size="lg" title={km ? 'បើកលុយប្រាក់ខ្ចី' : 'Pay out a loan'}>
        {!scan ? (
          <div className="grid place-items-center gap-4 py-10 text-center">
            <div className="grid size-16 place-items-center rounded-2xl bg-brand/10 text-brand"><ScanLine className="size-8" /></div>
            <p className="max-w-sm text-sm text-slate-500">{km ? 'ស្កេនកាតការងាររបស់បុគ្គលិក ដើម្បីបើកលុយ។ ប្រព័ន្ធនឹងបង្ហាញថាខ្ចីប៉ុន្មាន និងសល់ប៉ុន្មាន។' : 'Scan the worker’s ID card to pay out. The system shows how much was borrowed and how much is still owed.'}</p>
            <Button icon={ScanLine} onClick={() => setScanOpen(true)}>{km ? 'ស្កេនកាត' : 'Scan card'}</Button>
          </div>
        ) : (
          <div className="space-y-5">
            {/* who */}
            <div className="flex items-center gap-3 rounded-2xl bg-slate-50 p-3">
              <Avatar name={e.name_en} src={e.photo_url} size={48} />
              <div className="min-w-0 flex-1">
                <div className="truncate font-bold text-navy-900">{km ? e.name_km : e.name_en}</div>
                <div className="text-xs text-slate-500">{e.emp_code}{e.bakong_id ? ` · ${e.bakong_id}` : ` · ${km ? 'គ្មានគណនី Bakong' : 'no Bakong account'}`}</div>
              </div>
              <Button size="sm" variant="ghost" icon={ScanLine} onClick={() => setScanOpen(true)}>{km ? 'ស្កេនម្ដងទៀត' : 'Scan again'}</Button>
            </div>
            {/* totals — borrowed vs still owed */}
            <div className="grid grid-cols-3 gap-3">
              {[[km ? 'បានខ្ចីសរុប' : 'Borrowed', scan.totals.borrowed, 'text-navy-800'],
                [km ? 'នៅសល់ជំពាក់' : 'Still owed', scan.totals.owed, 'text-red-600'],
                [km ? 'រង់ចាំបើក' : 'Awaiting', scan.totals.awaiting, 'text-amber-600']].map(([l, v, c], i) => (
                <div key={l} className="rounded-xl bg-slate-50 p-3 text-center">
                  <div className="text-[11px] font-semibold uppercase text-slate-500">{l}</div>
                  <div className={`text-lg font-extrabold ${c}`}>{i === 2 ? v : money(v, e.salary_currency)}</div>
                </div>
              ))}
            </div>
            {/* loans awaiting payout */}
            {scan.awaiting.length === 0 ? (
              <div className="rounded-xl bg-green-50 p-4 text-center text-sm font-semibold text-green-700"><CheckCircle2 className="mx-auto mb-1 size-6" />{km ? 'គ្មានប្រាក់ខ្ចីរង់ចាំបើកទេ' : 'Nothing awaiting payout'}</div>
            ) : (
              <div className="space-y-2">
                <h4 className="text-sm font-bold text-navy-800">{km ? 'ប្រាក់ខ្ចីរង់ចាំបើក' : 'Awaiting payout'}</h4>
                {scan.awaiting.map((l) => (
                  <div key={l.id} className="flex items-center gap-3 rounded-xl border border-slate-200 p-3">
                    <div className="min-w-0 flex-1">
                      <div className="font-mono text-xs font-semibold text-slate-500">{l.loan_no}</div>
                      <div className="text-lg font-extrabold text-navy-900">{money(l.principal, l.currency)}</div>
                      {l.reason && <div className="truncate text-xs text-slate-400">{l.reason}</div>}
                    </div>
                    <Button icon={Banknote} onClick={() => setPay({ loan: l, method: e.bakong_id ? 'KHQR' : 'CASH', pay_ref: '' })}>{km ? 'បើកលុយ' : 'Pay out'}</Button>
                  </div>
                ))}
              </div>
            )}
            {/* already paid out */}
            {scan.loans.some((l) => l.disbursed_at) && (
              <div className="space-y-1.5">
                <h4 className="text-sm font-bold text-slate-500">{km ? 'បានបើករួច' : 'Already paid out'}</h4>
                {scan.loans.filter((l) => l.disbursed_at).map((l) => (
                  <div key={l.id} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs">
                    <span className="font-mono font-semibold text-slate-600">{l.loan_no}</span>
                    <span className="flex items-center gap-1.5 text-slate-500"><Banknote className="size-3.5" />{money(l.principal, l.currency)} · {l.disburse_method === 'KHQR' ? 'KHQR' : (km ? 'សាច់ប្រាក់' : 'cash')}{l.disburse_ref ? ` · ${l.disburse_ref}` : ''}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* pay one loan: pick method, show the Bakong QR to scan, then record the bank reference */}
      <Modal open={!!pay} onClose={() => setPay(null)} size="sm" title={pay ? `${km ? 'បើកលុយ' : 'Pay out'} · ${pay.loan.loan_no}` : ''}
        footer={pay && <><Button variant="outline" onClick={() => setPay(null)}>{km ? 'បោះបង់' : 'Cancel'}</Button><Button icon={CheckCircle2} onClick={doPay}>{km ? 'បានបើករួច' : 'Mark paid'}</Button></>}>
        {pay && (
          <div className="space-y-4">
            {pay.error && <ErrorBox error={pay.error} />}
            <div className="rounded-xl bg-slate-50 p-3 text-center">
              <div className="text-[11px] font-semibold uppercase text-slate-500">{km ? 'ចំនួនត្រូវបើក' : 'Amount to pay'}</div>
              <div className="text-2xl font-extrabold text-navy-900">{money(pay.loan.principal, pay.loan.currency)}</div>
            </div>
            <div className="flex rounded-xl bg-slate-100 p-1">
              {[['KHQR', 'Bakong QR', QrCode], ['CASH', km ? 'សាច់ប្រាក់' : 'Cash', Banknote]].map(([m, lbl, Ic]) => (
                <button key={m} type="button" disabled={m === 'KHQR' && !e?.bakong_id} onClick={() => setPay((s) => ({ ...s, method: m }))}
                  className={cx('flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-bold transition disabled:opacity-40',
                    pay.method === m ? 'bg-navy-900 text-brand shadow' : 'text-slate-500')}>
                  <Ic className="size-4" />{lbl}
                </button>
              ))}
            </div>
            {pay.method === 'KHQR' && (payQr
              ? <>
                  <KhqrCard qr={payQr} name={km ? e.name_km : e.name_en} amount={Number(pay.loan.principal)} currency={pay.loan.currency} sub={pay.loan.loan_no} />
                  <p className="text-center text-xs text-slate-400">{km ? 'ស្កេន QR នេះដោយ App ធនាគាររបស់ក្រុមហ៊ុន ដើម្បីបាញ់លុយចូលគណនីបុគ្គលិក។' : 'Scan this QR with the company bank app to send the money into the worker’s account.'}</p>
                </>
              : <div className="rounded-xl bg-amber-50 p-3 text-center text-sm font-semibold text-amber-700">{km ? 'បុគ្គលិកនេះគ្មានគណនី Bakong — សូមបើកជាសាច់ប្រាក់។' : 'This worker has no Bakong account — pay cash instead.'}</div>)}
            <Field label={km ? 'លេខយោងធនាគារ (ស្រេចចិត្ត)' : 'Bank reference (optional)'} hint={km ? 'លេខ Transaction ពី App ធនាគារ' : 'The transaction ref from the bank app'}>
              <Input value={pay.pay_ref} onChange={(ev) => setPay((s) => ({ ...s, pay_ref: ev.target.value }))} placeholder="TRX…" />
            </Field>
          </div>
        )}
      </Modal>

      <CardQrScanner open={scanOpen} onClose={() => setScanOpen(false)} onScan={onScan}
        title={km ? 'ស្កេនកាតការងារ' : 'Scan the worker card'}
        hint={km ? 'ដាក់កាត QR របស់បុគ្គលិកនៅមុខកាមេរ៉ា ដើម្បីបើកលុយ។' : 'Hold the worker’s QR card to the camera to pay out a loan.'} />
    </>
  );
}

function LoanDetail({ id, onClose, onPay }) {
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
            {loan.disbursed_at
              ? <span className="inline-flex items-center gap-1 font-semibold text-green-700">· <Banknote className="size-4" />{km ? 'បើកលុយរួច' : 'paid out'} {loan.disburse_method === 'KHQR' ? 'KHQR' : (km ? 'សាច់ប្រាក់' : 'cash')}{loan.disbursed_by_name ? ` · ${loan.disbursed_by_name}` : ''}{loan.disburse_ref ? ` · ${loan.disburse_ref}` : ''}</span>
              : loan.status === 'ACTIVE' ? <span className="inline-flex items-center gap-1 font-semibold text-amber-600">· <ScanLine className="size-4" />{km ? 'រង់ចាំបើកលុយ' : 'awaiting payout'}</span> : null}
          </div>
          <LoanSteps loan={loan} km={km} />
          {loan.status === 'ACTIVE' && !loan.disbursed_at && can('loans', 'edit') && (
            <Button className="w-full justify-center" icon={QrCode} onClick={() => onPay?.(loan)}>{km ? `បើកលុយ ${money(loan.principal, loan.currency)} ដោយ QR` : `Pay out ${money(loan.principal, loan.currency)} by QR`}</Button>
          )}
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

/* Pay out one approved loan straight from the list: a Bakong KHQR for exactly the requested amount, payable into
   the worker's own account. After the transfer, "I have sent it" marks the loan as borrowed. Cash needs the
   worker's card scanned (they must be at the counter). */
function QuickPay({ loan, onClose, onDone }) {
  const { lang } = useI18n();
  const km = lang === 'km';
  const toast = useToast();
  const [payee, setPayee] = useState(null);
  const [method, setMethod] = useState('KHQR');
  const [ref, setRef] = useState('');
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);

  useEffect(() => {
    if (!loan) return;
    setPayee(null); setErr(null); setRef(''); setBusy(false);
    api.get(`/loans/${loan.id}/payee`).then((p) => { setPayee(p); setMethod(p.bakong_id ? 'KHQR' : 'CASH'); }).catch(setErr);
  }, [loan]);

  const qr = (() => {
    if (!loan || !payee?.bakong_id) return null;
    try { return buildKhqr({ bakongId: payee.bakong_id, name: payee.name_en, amount: Number(loan.principal), currency: loan.currency === 'KHR' ? 'KHR' : 'USD', bill: loan.loan_no, purpose: `Loan ${loan.loan_no}` }); }
    catch { return null; }
  })();

  const submit = async (qrToken) => {
    setBusy(true); setErr(null);
    try {
      await api.post(`/loans/${loan.id}/disburse`, { method, pay_ref: ref || undefined, qr_token: qrToken || undefined });
      toast.success(km ? `បានខ្ចី ✓ ${money(loan.principal, loan.currency)}` : `Borrowed ✓ ${money(loan.principal, loan.currency)}`);
      onDone?.();
    } catch (e) { setErr(e); if (qrToken) throw e; } finally { setBusy(false); }
  };

  const onScan = async (text) => {
    try { await submit(text); return { ok: true, title: km ? 'បានបើកលុយ' : 'Paid out', message: money(loan.principal, loan.currency) }; }
    catch (e) { return { ok: false, title: km ? 'មិនត្រូវ' : 'Not this worker', message: e.message }; }
  };

  return (
    <>
      <Modal open={!!loan} onClose={onClose} size="sm" title={loan ? `${km ? 'បើកលុយ' : 'Pay out'} · ${loan.loan_no}` : ''}
        footer={loan && (
          <div className="flex w-full flex-col gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={onClose}>{km ? 'បោះបង់' : 'Cancel'}</Button>
            {method === 'KHQR'
              ? <Button icon={CheckCircle2} loading={busy} disabled={!qr} onClick={() => submit()}>{km ? 'ខ្ញុំបានផ្ទេររួច' : 'I have sent it'}</Button>
              : <Button icon={ScanLine} onClick={() => setScanOpen(true)}>{km ? 'ស្កេនកាត ហើយបើកសាច់ប្រាក់' : 'Scan card & pay cash'}</Button>}
          </div>
        )}>
        {loan && (
          <div className="space-y-4">
            {err && <ErrorBox error={err} />}
            <div className="flex items-center gap-3 rounded-2xl bg-slate-50 p-3">
              <Avatar name={loan.name_en} src={payee?.photo_url || loan.photo_url} size={44} />
              <div className="min-w-0 flex-1">
                <div className="truncate font-bold text-navy-900">{km ? loan.name_km : loan.name_en}</div>
                <div className="truncate text-xs text-slate-500">{loan.emp_code}{payee ? (payee.bakong_id ? ` · ${payee.bakong_id}` : ` · ${km ? 'គ្មានគណនី Bakong' : 'no Bakong account'}`) : ''}</div>
              </div>
              <div className="text-right">
                <div className="text-[10px] font-semibold uppercase text-slate-500">{km ? 'ចំនួន' : 'Amount'}</div>
                <div className="text-xl font-black text-navy-900">{money(loan.principal, loan.currency)}</div>
              </div>
            </div>
            <div className="flex rounded-xl bg-slate-100 p-1">
              {[['KHQR', 'Bakong QR', QrCode], ['CASH', km ? 'សាច់ប្រាក់' : 'Cash', Banknote]].map(([m, lbl, Ic]) => (
                <button key={m} type="button" disabled={m === 'KHQR' && payee && !payee.bakong_id} onClick={() => setMethod(m)}
                  className={cx('flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-bold transition disabled:opacity-40',
                    method === m ? 'bg-navy-900 text-brand shadow' : 'text-slate-500')}>
                  <Ic className="size-4" />{lbl}
                </button>
              ))}
            </div>
            {!payee && !err ? <Loading /> : method === 'KHQR' ? (qr ? (
              <>
                <KhqrCard qr={qr} name={km ? loan.name_km : loan.name_en} amount={Number(loan.principal)} currency={loan.currency} sub={loan.loan_no} />
                <ol className="space-y-1 rounded-xl bg-blue-50 p-3 text-xs text-blue-900">
                  <li>1. {km ? 'បើក App ធនាគាររបស់ក្រុមហ៊ុន ហើយស្កេន QR នេះ' : 'Open the company bank app and scan this QR'}</li>
                  <li>2. {km ? `ចំនួន ${money(loan.principal, loan.currency)} នឹងបំពេញដោយខ្លួនឯង — ចុចផ្ទេរ` : `The amount ${money(loan.principal, loan.currency)} fills in by itself — confirm the transfer`}</li>
                  <li>3. {km ? 'ចុច «ខ្ញុំបានផ្ទេររួច» → ស្ថានភាពប្តូរជា «បានខ្ចី»' : 'Tap "I have sent it" → the status becomes "Borrowed"'}</li>
                </ol>
              </>
            ) : <div className="rounded-xl bg-amber-50 p-3 text-center text-sm font-semibold text-amber-700">{km ? 'បុគ្គលិកនេះគ្មានគណនី Bakong — បន្ថែមក្នុងប្រវត្តិរូបបុគ្គលិក ឬបើកជាសាច់ប្រាក់។' : 'This worker has no Bakong account — add one on their profile, or pay cash.'}</div>)
              : <p className="rounded-xl bg-slate-50 p-3 text-center text-sm text-slate-600">{km ? 'សាច់ប្រាក់ត្រូវប្រគល់ផ្ទាល់ដៃ៖ ស្កេនកាតការងាររបស់បុគ្គលិក ដើម្បីបញ្ជាក់ថាជាម្ចាស់ពិត។' : 'Cash is handed over in person: scan the worker’s ID card to confirm it is them.'}</p>}
            {method === 'KHQR' && qr && (
              <Field label={km ? 'លេខយោងធនាគារ (ស្រេចចិត្ត)' : 'Bank reference (optional)'}>
                <Input value={ref} onChange={(ev) => setRef(ev.target.value)} placeholder="TRX…" />
              </Field>
            )}
          </div>
        )}
      </Modal>
      <CardQrScanner open={scanOpen} onClose={() => setScanOpen(false)} onScan={onScan}
        title={km ? 'ស្កេនកាតការងារ' : 'Scan the worker card'}
        hint={km ? 'ដាក់កាត QR របស់បុគ្គលិកនៅមុខកាមេរ៉ា' : 'Hold the worker’s QR card to the camera'} />
    </>
  );
}
