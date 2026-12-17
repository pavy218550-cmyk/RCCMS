import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Send, ShieldCheck, CheckCircle2, Undo2, Lock, Wallet, XCircle, RefreshCw, Pencil, FileText, AlertTriangle, FileSpreadsheet, Printer, QrCode } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { D, dateTime, display, money, monthLabel, todayKH } from '../lib/format.js';
import { exportRows } from '../lib/export.js';
import { PAY_METHODS } from '../lib/options.js';
import { Badge, Button, Card, ConfirmDialog, ErrorBox, Field, Input, Loading, Modal, PageHeader, Select, cx, useAsync, useToast } from '../components/ui.jsx';
import { EmpCell } from '../components/cells.jsx';
import { Stepper } from './Payroll.jsx';
import { KhqrCard, payrollKhqr } from '../components/Khqr.jsx';

export default function PayrollPeriod() {
  const { id } = useParams();
  const { can, currency, rate } = useAuth();
  const { t, lang } = useI18n();
  const km = lang === 'km';
  const toast = useToast();
  const navigate = useNavigate();
  const { data, error, loading, reload } = useAsync(() => api.get(`/payroll/periods/${id}`), [id]);
  const [dlg, setDlg] = useState(null);
  const [edit, setEdit] = useState(null);
  const [pay, setPay] = useState(null);
  const [onlyFlagged, setOnlyFlagged] = useState(false);
  const [khqr, setKhqr] = useState(null); // payroll line whose KHQR is open

  const p = data?.period;
  const lines = useMemo(() => (data?.lines || []).filter((l) => !onlyFlagged || l.flagged === 'Y'), [data, onlyFlagged]);
  if (loading && !data) return <Loading rows={8} />;
  if (error) return <ErrorBox error={error} onRetry={reload} />;

  const editable = ['DRAFT', 'REVIEW'].includes(p.status) && can('payroll', 'edit');
  const act = async (action, body = {}) => {
    try { await api.post(`/payroll/periods/${id}/${action}`, body); toast.success(km ? 'បានធ្វើបច្ចុប្បន្នភាព' : 'Payroll updated'); reload(); }
    catch (e) { toast.error(e); throw e; }
  };

  const ACTIONS = [
    { key: 'regenerate', show: p.status === 'DRAFT' && can('payroll', 'edit'), icon: RefreshCw, variant: 'outline', label: km ? 'គណនាឡើងវិញ' : 'Recalculate', msg: 'All lines will be rebuilt from current salaries, approved overtime, active loans and today\'s exchange rate. Manual bonuses will be lost.' },
    { key: 'submit', show: p.status === 'DRAFT' && can('payroll', 'edit'), icon: Send, variant: 'navy', label: km ? 'ដាក់ជូនពិនិត្យ' : 'Submit for review', msg: 'Send this payroll to accounting for review.' },
    { key: 'account-review', show: p.status === 'REVIEW' && !p.acct_reviewed_by && can('payroll', 'review'), icon: ShieldCheck, variant: 'navy', label: km ? 'គណនេយ្យពិនិត្យរួច' : 'Mark accounting reviewed', msg: 'Confirm totals, loans and deductions are correct.' },
    { key: 'approve', show: p.status === 'REVIEW' && p.acct_reviewed_by && can('payroll', 'approve'), icon: CheckCircle2, variant: 'success', label: t('approve'), msg: 'Approve this payroll. The approver must differ from the reviewers.' },
    { key: 'return', show: ['REVIEW', 'APPROVED'].includes(p.status) && (can('payroll', 'review') || can('payroll', 'approve')), icon: Undo2, variant: 'outline', label: km ? 'ត្រឡប់ទៅព្រាង' : 'Return to draft', msg: 'Return to DRAFT so HR can correct it. Reviews will be cleared.' },
    { key: 'lock', show: p.status === 'APPROVED' && can('payroll', 'approve'), icon: Lock, variant: 'primary', label: km ? 'ចាក់សោ & ចេញបង្កាន់ដៃ' : 'Lock & issue payslips', msg: 'Locking records the loan repayments, links overtime and issues payslips. Locked payroll can never be edited.' },
    { key: 'pay', show: p.status === 'LOCKED' && can('payroll', 'pay'), icon: Wallet, variant: 'success', label: km ? 'កត់ត្រាបង់ទាំងអស់ដែលនៅសល់' : 'Mark everyone left as paid' },
    { key: 'cancel', show: ['DRAFT', 'REVIEW', 'APPROVED'].includes(p.status) && can('payroll', 'cancel'), icon: XCircle, variant: 'outline', label: km ? 'លុបចោល' : 'Cancel', msg: 'Cancel this payroll period. A reason is required.', reason: true },
  ].filter((a) => a.show);

  const sum = (k) => (data.lines || []).reduce((s, l) => s.plus(l.currency === 'KHR' ? D(l[k]).div(p.exchange_rate).toDecimalPlaces(2) : D(l[k])), D(0)).toString();
  const columns = [
    { key: 'emp_code', label: t('employee'), exportValue: (r) => `${r.emp_code} ${r.name_en}` },
    { key: 'position_name', label: t('position') }, { key: 'currency', label: 'Cur' },
    { key: 'days_present', label: 'Days', type: 'number' }, { key: 'basic_salary', label: 'Basic', type: 'money' },
    { key: 'overtime_hours', label: 'OT h', type: 'number' }, { key: 'overtime_amount', label: 'OT', type: 'money' },
    { key: 'allowances', label: 'Allowance', type: 'money' }, { key: 'bonuses', label: 'Bonus', type: 'money' }, { key: 'other_income', label: 'Other inc', type: 'money' },
    { key: 'gross_salary', label: 'Gross', type: 'money' }, { key: 'loan_deduction', label: 'Loan', type: 'money' }, { key: 'other_deductions', label: 'Other ded', type: 'money' },
    { key: 'net_salary', label: 'Net', type: 'money' }, { key: 'payment_status', label: 'Payment' }, { key: 'flag_reason', label: 'Flag' },
  ];

  return (
    <>
      <Link to="/payroll" className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-slate-500 hover:text-navy-800"><ArrowLeft className="size-4" />{t('payroll')}</Link>
      <PageHeader title={`${t('payroll')} ${monthLabel(p.period_month, lang)}`}
        subtitle={`${p.employees} ${km ? 'នាក់' : 'employees'} · 1 USD = ${Number(p.exchange_rate).toLocaleString()} ៛`}
        actions={ACTIONS.map((a) => <Button key={a.key} variant={a.variant} icon={a.icon} onClick={() => (a.key === 'pay' ? setPay({ payment_date: todayKH(), payment_method: 'BANK' }) : setDlg(a))}>{a.label}</Button>)} />

      <Card className="mb-5">
        <div className="flex flex-wrap items-center justify-between gap-3"><Badge status={p.status} className="text-sm" />
          {p.status === 'CANCELLED' && <span className="text-sm text-red-600">{p.cancel_reason}</span>}</div>
        <div className="mt-4"><Stepper status={p.status} /></div>
        <div className="mt-4 grid gap-2 text-xs text-slate-500 sm:grid-cols-2 lg:grid-cols-5">
          <Trail label={km ? 'បង្កើត' : 'Generated'} who={p.created_by_name} at={p.created_at} lang={lang} />
          <Trail label={km ? 'HR ដាក់ជូន' : 'HR submitted'} who={p.hr_reviewed_by_name} at={p.hr_reviewed_at} lang={lang} />
          <Trail label={km ? 'គណនេយ្យពិនិត្យ' : 'Accounting review'} who={p.acct_reviewed_by_name} at={p.acct_reviewed_at} lang={lang} />
          <Trail label={km ? 'អនុម័ត' : 'Approved'} who={p.approved_by_name} at={p.approved_at} lang={lang} />
          <Trail label={km ? 'ចាក់សោ' : 'Locked'} who={p.locked_by_name} at={p.locked_at} lang={lang} />
        </div>
      </Card>

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[[t('gross'), p.gross_usd, 'text-navy-800'], [t('loanDeduction'), p.loan_usd, 'text-amber-600'], [t('otherDeduction'), sum('other_deductions'), 'text-red-600'], [t('net'), p.net_usd, 'text-green-700']].map(([l, v, c]) => (
          <Card key={l} className="!p-4"><div className="text-xs font-semibold text-slate-500">{l}</div><div className={`text-2xl font-extrabold ${c}`}>{display(v, currency, rate)}</div></Card>
        ))}
      </div>

      <Card padded={false} title={km ? 'បញ្ជីប្រាក់ខែ' : 'Payroll lines'} action={<div className="flex gap-2 pr-5 pt-5">
        {Number(p.flagged_count) > 0 && <Button size="sm" variant={onlyFlagged ? 'primary' : 'outline'} icon={AlertTriangle} onClick={() => setOnlyFlagged((x) => !x)}>{p.flagged_count} {km ? 'ត្រូវពិនិត្យ' : 'flagged'}</Button>}
        {can('payroll', 'pay') && <Button size="sm" variant="outline" icon={QrCode} onClick={() => navigate(`/payroll/${id}/khqr`)}>{km ? 'បើកប្រាក់ម្នាក់ៗ (KHQR)' : 'Pay each person (KHQR)'}</Button>}
        {can('payroll', 'export') && <Button size="sm" variant="outline" icon={FileSpreadsheet} onClick={() => exportRows(data.lines, columns, `Payroll_${p.period_month}`)}>Excel</Button>}
        {can('payroll', 'export') && <Button size="sm" variant="outline" icon={Printer} onClick={() => window.print()}>{t('print')}</Button>}
      </div>}>
        <div className="scroll-thin-light overflow-x-auto">
          <table className="w-full min-w-[1100px] text-sm">
            <thead><tr className="bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-500">
              {[t('employee'), 'Days', t('basic'), t('overtime'), t('allowance'), t('bonus'), t('gross'), t('loanDeduction'), t('otherDeduction'), t('net'), ''].map((h, i) => <th key={i} className={cx('whitespace-nowrap px-3 py-3', i > 0 && 'text-right')}>{h}</th>)}
            </tr></thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.id} className={cx('border-t border-slate-100', l.flagged === 'Y' && 'bg-amber-50/60')}>
                  <td className="px-3 py-2.5"><EmpCell row={l} sub={<>{l.emp_code} · {l.position_name}{l.flagged === 'Y' && <span className="ml-1 text-amber-600" title={l.flag_reason}>⚠ {l.flag_reason}</span>}</>} /></td>
                  <td className="px-3 text-right tabular-nums">{Number(l.days_present)}</td>
                  {['basic_salary', 'overtime_amount', 'allowances', 'bonuses', 'gross_salary', 'loan_deduction', 'other_deductions'].map((k) => (
                    <td key={k} className={cx('whitespace-nowrap px-3 text-right tabular-nums', k === 'gross_salary' && 'font-semibold', ['loan_deduction', 'other_deductions'].includes(k) && Number(l[k]) > 0 && 'text-red-600')}>
                      {Number(l[k]) === 0 ? <span className="text-slate-300">—</span> : money(l[k], l.currency)}
                      {k === 'overtime_amount' && Number(l.overtime_hours) > 0 && <div className="text-[10px] text-slate-400">{l.overtime_hours} h</div>}
                    </td>
                  ))}
                  <td className="whitespace-nowrap px-3 text-right font-extrabold tabular-nums text-green-700">{money(l.net_salary, l.currency)}</td>
                  <td className="whitespace-nowrap px-3 text-right">
                    {editable && <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEdit({ line: l, bonuses: l.bonuses, other_income: l.other_income, other_deductions: l.other_deductions, note: '' })} aria-label={t('edit')} />}
                    {can('payroll', 'pay') && l.bakong_id && Number(l.net_salary) > 0 && <Button size="sm" variant="ghost" icon={QrCode} onClick={() => setKhqr(l)} aria-label="KHQR" title={km ? 'KHQR បើកប្រាក់ខែ' : 'Salary KHQR'} />}
                    {l.payslip_no && <Button size="sm" variant="ghost" icon={FileText} onClick={() => navigate(`/payslip/${l.id}`)} aria-label={t('payslip')} />}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <ConfirmDialog open={!!dlg} onClose={() => setDlg(null)} title={dlg?.label} message={dlg?.msg} tone={dlg?.key === 'cancel' ? 'danger' : dlg?.variant === 'outline' ? 'navy' : dlg?.variant}
        withReason={dlg?.reason} reasonRequired={dlg?.reason} onConfirm={(reason) => act(dlg.key, dlg.reason ? { reason } : {})} />

      <LineEdit edit={edit} setEdit={setEdit} onSaved={() => { setEdit(null); reload(); }} />

      <Modal open={!!khqr} onClose={() => setKhqr(null)} size="sm" title={km ? 'ស្កេនដើម្បីបើកប្រាក់ខែ' : 'Scan to pay salary'}>
        {khqr && (() => {
          const k = payrollKhqr(khqr, p);
          return k.qr ? (
            <div className="space-y-3">
              <KhqrCard qr={k.qr} name={khqr.name_en} amount={khqr.net_salary} currency={khqr.currency} sub={`${khqr.emp_code} · ${khqr.bakong_id}`} size={220} />
              {!['LOCKED', 'PAID'].includes(p.status) && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">{km ? 'មិនទាន់ចាក់សោ — ចំនួនអាចប្រែប្រួល។' : 'Not locked yet — the amount may still change.'}</p>}
              <p className="text-center text-xs text-slate-500">{km ? 'ស្កេនដោយកម្មវិធីធនាគារណាមួយ (ABA, ACLEDA, Wing…)។ ចំនួនទឹកប្រាក់បានបំពេញរួច។' : 'Scan with any bank app (ABA, ACLEDA, Wing…). The amount is filled in.'}</p>
            </div>
          ) : <ErrorBox error={k.message || 'No Bakong ID'} />;
        })()}
      </Modal>

      <Modal open={!!pay} onClose={() => setPay(null)} size="sm" title={km ? 'កត់ត្រាការបង់ប្រាក់ខែ' : 'Record salary payment'}
        footer={<><Button variant="outline" onClick={() => setPay(null)}>{t('cancel')}</Button>
          <Button variant="success" icon={Wallet} onClick={async () => { try { await act('pay', { payment_date: pay.payment_date, payment_method: pay.payment_method }); setPay(null); } catch (e) { setPay((s) => ({ ...s, error: e })); } }}>{t('confirm')}</Button></>}>
        {pay && <div className="space-y-3">
          {pay.error && <ErrorBox error={pay.error} />}
          <Field label={km ? 'ថ្ងៃបង់' : 'Payment date'} required><Input type="date" value={pay.payment_date} onChange={(e) => setPay((s) => ({ ...s, payment_date: e.target.value }))} /></Field>
          <Field label={km ? 'វិធីបង់' : 'Method'} required><Select value={pay.payment_method} onChange={(e) => setPay((s) => ({ ...s, payment_method: e.target.value }))} options={PAY_METHODS.filter((m) => ['CASH', 'BANK', 'ABA', 'ACLEDA', 'WING'].includes(m.value))} /></Field>
          <p className="text-xs text-slate-500">{km ? 'ប្រាក់ខែសុទ្ធនឹងត្រូវកត់ក្នុងបញ្ជីចំណាយ (ប្រភេទ ប្រាក់ខែ) ដោយស្វ័យប្រវត្តិ។' : 'Net salaries are posted to expenses (category Salary) automatically.'}</p>
        </div>}
      </Modal>
    </>
  );
}

function Trail({ label, who, at, lang }) {
  return (
    <div className={cx('rounded-lg p-2', who ? 'bg-green-50' : 'bg-slate-50')}>
      <div className="font-semibold text-slate-600">{label}</div>
      <div className={who ? 'text-green-700' : 'text-slate-400'}>{who || '—'}</div>
      {at && <div className="text-[10px]">{dateTime(at, lang)}</div>}
    </div>
  );
}

function LineEdit({ edit, setEdit, onSaved }) {
  const { t, lang } = useI18n();
  const km = lang === 'km';
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  if (!edit) return null;
  const l = edit.line;
  const set = (k) => (e) => setEdit((s) => ({ ...s, [k]: e.target.value }));
  const save = async () => {
    setBusy(true); setErr(null);
    try {
      await api.put(`/payroll/lines/${l.id}`, { bonuses: Number(edit.bonuses || 0), other_income: Number(edit.other_income || 0), other_deductions: Number(edit.other_deductions || 0), note: edit.note || null });
      onSaved();
    } catch (e) { setErr(e); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={() => setEdit(null)} size="sm" title={`${l.emp_code} · ${km ? l.name_km : l.name_en}`}
      footer={<><Button variant="outline" onClick={() => setEdit(null)}>{t('cancel')}</Button><Button loading={busy} onClick={save}>{t('save')}</Button></>}>
      <div className="space-y-3">
        {err && <ErrorBox error={err} />}
        <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
          {t('basic')} {money(l.basic_salary, l.currency)} · OT {money(l.overtime_amount, l.currency)} · {t('allowance')} {money(l.allowances, l.currency)} · {t('loanDeduction')} {money(l.loan_deduction, l.currency)}
        </div>
        <Field label={`${t('bonus')} (${l.currency})`}><Input type="number" step="0.01" min="0" value={edit.bonuses} onChange={set('bonuses')} /></Field>
        <Field label={`${km ? 'ចំណូលផ្សេងទៀតដែលបានអនុម័ត' : 'Other approved income'} (${l.currency})`}><Input type="number" step="0.01" min="0" value={edit.other_income} onChange={set('other_income')} /></Field>
        <Field label={`${t('otherDeduction')} (${l.currency})`}><Input type="number" step="0.01" min="0" value={edit.other_deductions} onChange={set('other_deductions')} /></Field>
        <Field label="Note"><Input value={edit.note} onChange={set('note')} maxLength={200} /></Field>
        <p className="text-xs text-slate-400">{km ? 'ម៉ាស៊ីនមេគណនាប្រាក់ខែដុល និងសុទ្ធឡើងវិញ។' : 'Gross and net are recalculated on the server with exact decimals.'}</p>
      </div>
    </Modal>
  );
}
