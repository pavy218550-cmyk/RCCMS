import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Printer, ShieldCheck } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { date, dateTime, money, monthLabel } from '../lib/format.js';
import { Logo, BrandQR } from '../components/brand.jsx';
import { Badge, Button, ErrorBox, Loading, useAsync } from '../components/ui.jsx';

// Bilingual label helper: Khmer above English, as on Cambodian payroll documents.
const L = ({ km, en }) => <span className="leading-tight"><span className="block font-khmer text-[11px] text-slate-500">{km}</span><span className="block">{en}</span></span>;

export default function Payslip() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { company } = useAuth();
  const { t, lang } = useI18n();
  const { data: p, error, loading } = useAsync(() => api.get(`/payroll/payslips/${id}`), [id]);
  if (loading) return <Loading rows={10} />;
  if (error) return <ErrorBox error={error} />;

  const cur = p.currency;
  const income = p.items.filter((i) => i.item_type === 'INCOME');
  const deductions = p.items.filter((i) => i.item_type === 'DEDUCTION');
  const verifyUrl = p.verify_token ? `${window.location.origin}/verify/${p.verify_token}` : null;
  const draft = !['LOCKED', 'PAID'].includes(p.period_status);
  const paid = p.payment_status === 'PAID';
  const km = lang === 'km';
  const loanLeft = (p.loans || []).reduce((s, l) => s + Number(l.balance) * (l.currency === cur ? 1 : l.currency === 'KHR' ? 1 / Number(p.exchange_rate) : Number(p.exchange_rate)), 0);

  return (
    <div className="mx-auto max-w-[820px]">
      <div className="no-print mb-4 flex items-center justify-between">
        <Button variant="ghost" icon={ArrowLeft} onClick={() => navigate(-1)}>{lang === 'km' ? 'ត្រឡប់' : 'Back'}</Button>
        <Button icon={Printer} onClick={() => window.print()}>{t('print')} / PDF</Button>
      </div>
      <article className="print-area relative overflow-hidden rounded-2xl bg-white p-8 shadow-xl ring-1 ring-slate-200 sm:p-10">
        {draft && <div className="pointer-events-none absolute inset-0 grid place-items-center"><span className="-rotate-12 text-8xl font-black text-red-500/10">DRAFT</span></div>}
        <header className="flex items-start justify-between gap-6 border-b-4 border-brand pb-5">
          <div>
            <Logo dark={false} company={company?.company_name_en} />
            <p className="mt-2 max-w-xs text-xs text-slate-500">{company?.company_address}<br />{company?.company_phone} · {company?.company_email}</p>
          </div>
          <div className="text-right">
            <h1 className="font-moul text-lg text-navy-800">វិក្កយបត្រប្រាក់ខែ</h1>
            <div className="text-xl font-extrabold tracking-wide text-navy-800">SALARY INVOICE</div>
            <div className="mt-1 text-sm font-semibold text-slate-600">{monthLabel(p.period_month, 'km')} · {monthLabel(p.period_month, 'en')}</div>
            <div className="font-mono text-xs text-slate-400">{p.payslip_no || '—'}</div>
          </div>
        </header>

        <section className="mt-5 grid grid-cols-2 gap-x-8 gap-y-2 text-sm">
          {[[<L km="ឈ្មោះ" en="Name" />, <><div className="font-khmer font-semibold">{p.name_km}</div><div>{p.name_en}</div></>],
            [<L km="អត្តលេខ" en="Employee ID" />, <span className="font-mono">{p.emp_code}</span>],
            [<L km="តួនាទី" en="Position" />, p.position_name], [<L km="ផ្នែក" en="Department" />, p.department || '—'],
            [<L km="ថ្ងៃធ្វើការ" en="Days present" />, Number(p.days_present)], [<L km="គណនីធនាគារ" en="Bank account" />, p.bank_account || '—'],
            [<L km="រូបិយប័ណ្ណ" en="Currency" />, cur], [<L km="អត្រាប្តូរ" en="Exchange rate" />, `1 USD = ${Number(p.exchange_rate).toLocaleString()} ៛`],
          ].map(([k, v], i) => <div key={i} className="flex items-start justify-between gap-3 border-b border-dashed border-slate-200 py-1.5"><span className="text-slate-600">{k}</span><span className="text-right font-medium text-slate-800">{v}</span></div>)}
        </section>

        <section className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-5">
          {[[<L km="ប្រាក់ខែគោល" en="Basic salary" />, money(p.basic_salary, cur), 'text-navy-800'],
            [<L km={`ថែមម៉ោង (${Number(p.overtime_hours)} ម៉ោង)`} en={`Overtime (${Number(p.overtime_hours)} h)`} />, money(p.overtime_amount, cur), 'text-navy-800'],
            [<L km="ប្រាក់ឧបត្ថម្ភ + រង្វាន់" en="Allowances + bonus" />, money(Number(p.allowances) + Number(p.bonuses) + Number(p.other_income || 0), cur), 'text-navy-800'],
            [<L km="កាត់សងបំណុល" en="Loan repaid" />, `− ${money(p.loan_deduction, cur)}`, 'text-red-600'],
            [<L km="បំណុលនៅសល់" en="Debt remaining" />, p.loans ? money(loanLeft, cur) : '—', loanLeft > 0 ? 'text-amber-600' : 'text-emerald-600'],
          ].map(([k, v, tone], i) => (
            <div key={i} className="rounded-xl bg-slate-50 px-3 py-2 ring-1 ring-slate-200"><div className="text-[11px] text-slate-500">{k}</div><div className={`mt-0.5 text-base font-extrabold tabular-nums ${tone}`}>{v}</div></div>
          ))}
        </section>

        <section className="mt-6 grid gap-6 sm:grid-cols-2">
          <Table title={<L km="ប្រាក់ចំណូល" en="Earnings" />} rows={income} cur={cur} total={p.gross_salary} totalLabel={<L km="ប្រាក់ខែដុល" en="Gross salary" />} tone="text-navy-800" />
          <Table title={<L km="ការកាត់" en="Deductions" />} rows={deductions} cur={cur} total={Number(p.loan_deduction) + Number(p.other_deductions) > 0 ? null : 0}
            totalLabel={<L km="សរុបការកាត់" en="Total deductions" />} tone="text-red-600" computedTotal={[p.loan_deduction, p.other_deductions]} />
        </section>

        <section className="mt-6 flex items-center justify-between rounded-2xl bg-navy-800 px-6 py-5 text-white">
          <L km={<span className="text-slate-300">ប្រាក់ខែសុទ្ធទទួលបាន</span>} en={<span className="text-lg font-bold">Net pay</span>} />
          {paid && (
            <div className="-rotate-6 rounded-lg border-[3px] border-emerald-400 px-3 py-0.5 text-center text-emerald-300">
              <div className="font-moul text-[11px]">បានបើកប្រាក់</div><div className="text-xl font-black tracking-widest">PAID</div>
              <div className="text-[9px] font-bold">{p.payment_date ? date(p.payment_date, 'en') : ''}{p.payment_method ? ` · ${p.payment_method === 'KHQR' ? 'Bakong KHQR' : p.payment_method}` : ''}</div>
            </div>
          )}
          <div className="text-right">
            <div className="text-3xl font-extrabold text-brand">{money(p.net_salary, cur)}</div>
            {cur === 'USD' && <div className="text-xs text-slate-300">≈ {money(Math.round(Number(p.net_salary) * Number(p.exchange_rate)), 'KHR')}</div>}
          </div>
        </section>

        {p.loans?.length > 0 && (
          <section className="mt-6">
            <h3 className="mb-2 border-b-2 border-slate-800 pb-1 text-sm font-bold text-slate-800"><L km="បំណុលបុគ្គលិក (ជំពាក់ក្រុមហ៊ុន)" en="Employee loans (owed to the company)" /></h3>
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-slate-500"><th className="py-1">{km ? 'លេខ' : 'Loan'}</th><th className="py-1 text-right">{km ? 'ខ្ចីសរុប' : 'Borrowed'}</th><th className="py-1 text-right">{km ? 'កាត់ខែនេះ' : 'This month'}</th><th className="py-1 text-right">{km ? 'សងរួច' : 'Repaid'}</th><th className="py-1 text-right">{km ? 'នៅសល់' : 'Remaining'}</th></tr></thead>
              <tbody>{p.loans.map((l) => (
                <tr key={l.loan_no} className="border-b border-slate-100">
                  <td className="py-1.5 font-mono text-xs">{l.loan_no}</td><td className="py-1.5 text-right tabular-nums">{money(l.principal, l.currency)}</td>
                  <td className="py-1.5 text-right tabular-nums text-red-600">{Number(l.this_month) ? `− ${money(l.this_month, l.currency)}` : '—'}</td>
                  <td className="py-1.5 text-right tabular-nums">{money(l.repaid_amount, l.currency)}</td>
                  <td className={`py-1.5 text-right font-bold tabular-nums ${Number(l.balance) > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>{Number(l.balance) > 0 ? money(l.balance, l.currency) : (km ? 'សងរួច ✔' : 'Cleared ✔')}</td>
                </tr>))}</tbody>
            </table>
          </section>
        )}

        {paid && (
          <section className="mt-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800 ring-1 ring-emerald-200">
            <b>✔ {km ? 'បានបើកប្រាក់ខែរួចរាល់' : 'Salary paid'}</b> · {money(p.net_salary, p.payment_currency || cur)} · {p.payment_method === 'KHQR' ? 'Bakong KHQR' : p.payment_method}
            {p.payment_ref && <> · {km ? 'លេខយោង' : 'Ref'} <span className="font-mono">{p.payment_ref}</span></>}
            {p.paid_at && <> · {dateTime(p.paid_at, lang)}</>}{p.paid_by_name && <> · {km ? 'ដោយ' : 'by'} {p.paid_by_name}</>}
          </section>
        )}

        <footer className="mt-6 flex items-end justify-between gap-6">
          <div className="space-y-1 text-xs text-slate-500">
            <div className="flex items-center gap-2"><Badge status={p.payment_status === 'PAID' ? 'PAID' : p.period_status} />{p.payment_date && <span>{date(p.payment_date, lang)} · {p.payment_method}</span>}</div>
            {p.approved_by_name && <div>{lang === 'km' ? 'អនុម័តដោយ' : 'Approved by'}: <b>{p.approved_by_name}</b></div>}
            {p.issued_at && <div>{lang === 'km' ? 'ចេញនៅ' : 'Issued'}: {date(p.issued_at.slice(0, 10), lang)}</div>}
            <div className="grid grid-cols-2 gap-10 pt-8">
              <div className="w-36 border-t border-slate-400 pt-1 text-center">ហត្ថលេខាបុគ្គលិក<br />Employee</div>
              <div className="w-36 border-t border-slate-400 pt-1 text-center">ហត្ថលេខាអ្នកអនុម័ត<br />Authorized</div>
            </div>
          </div>
          {verifyUrl ? (
            <div className="flex flex-col items-center gap-1 text-center">
              <div className="rounded-xl bg-white p-2 ring-1 ring-slate-200"><BrandQR value={verifyUrl} size={104} /></div>
              <div className="flex items-center gap-1 text-[10px] font-semibold text-green-700"><ShieldCheck className="size-3" />{lang === 'km' ? 'ស្កេនដើម្បីផ្ទៀងផ្ទាត់' : 'Scan to verify'}</div>
            </div>
          ) : <div className="text-xs text-slate-400">{lang === 'km' ? 'QR ចេញក្រោយចាក់សោប្រាក់ខែ' : 'Verification QR is issued when payroll is locked'}</div>}
        </footer>
      </article>
    </div>
  );
}

function Table({ title, rows, cur, total, totalLabel, tone, computedTotal }) {
  const tot = computedTotal ? computedTotal.reduce((s, v) => s + Math.round(Number(v) * 100), 0) / 100 : total;
  return (
    <div>
      <h3 className="mb-2 border-b-2 border-slate-800 pb-1 text-sm font-bold text-slate-800">{title}</h3>
      <table className="w-full text-sm">
        <tbody>
          {rows.length ? rows.map((r, i) => (
            <tr key={i} className="border-b border-slate-100"><td className="py-1.5 text-slate-600">{r.description}</td><td className="py-1.5 text-right tabular-nums">{money(r.amount, cur)}</td></tr>
          )) : <tr><td className="py-2 text-slate-400">—</td><td /></tr>}
          <tr><td className="pt-2 font-bold">{totalLabel}</td><td className={`pt-2 text-right font-extrabold tabular-nums ${tone}`}>{money(tot, cur)}</td></tr>
        </tbody>
      </table>
    </div>
  );
}
