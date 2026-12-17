// Pay salaries one person at a time. Each person's Bakong KHQR (made by the server, amount = net pay) opens in a window;
// scan it with the company's bank app, then "I have paid" — or, with the Bakong check switched on, it confirms itself.
// The moment a line is paid the employee is told in the app and on Telegram.
import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Banknote, CheckCircle2, FileText, HandCoins, Loader2, Printer, QrCode, Radio } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { dateTime, money, monthLabel } from '../lib/format.js';
import { Avatar, Badge, Button, ErrorBox, Field, Input, Loading, Modal, StatCard, useAsync, useToast } from '../components/ui.jsx';
import { KhqrCard } from '../components/Khqr.jsx';

export default function PayrollKhqr() {
  const { id } = useParams();
  const { can } = useAuth();
  const { lang, tr } = useI18n();
  const km = lang === 'km';
  const toast = useToast();
  const q = useAsync(() => api.get(`/payroll/periods/${id}`), [id]);
  const [kq, setKq] = useState(null); // { line, data, ref, busy }
  const [cash, setCash] = useState(null);
  if (q.error) return <ErrorBox error={q.error} onRetry={q.reload} backTo={`/payroll/${id}`} />;
  if (!q.data) return <Loading rows={6} />;
  const { period: p, lines } = q.data;
  const locked = p.status === 'LOCKED';
  const mayPay = can('payroll', 'pay') && locked;
  const paid = lines.filter((l) => l.payment_status === 'PAID');
  const unpaid = lines.filter((l) => l.payment_status !== 'PAID');
  const sum = (ls) => ls.reduce((s, l) => s + Number(l.net_salary) * (l.currency === 'KHR' ? 1 / Number(p.exchange_rate) : 1), 0);
  const methodLabel = (l) => (l.payment_method === 'KHQR' ? 'Bakong KHQR' : l.payment_method === 'CASH' ? (km ? 'សាច់ប្រាក់' : 'Cash') : l.payment_method);

  const openKhqr = async (line) => {
    setKq({ line, data: null, ref: '' });
    try { const data = await api.get(`/payroll/lines/${line.id}/khqr`); setKq((s) => (s && s.line.id === line.id ? { ...s, data } : s)); }
    catch (e) { toast.error(e); setKq(null); }
  };
  const pay = async (line, method, ref) => {
    const r = await api.post(`/payroll/lines/${line.id}/pay`, { method, ref: ref || null });
    toast.success(km ? `បានបើកប្រាក់ខែឱ្យ ${tr(line)} · បានជូនដំណឹងទៅគាត់` : `Paid ${line.name_en} · they have been notified`);
    if (r.periodPaid) toast.success(km ? 'បានបើកប្រាក់ខែគ្រប់គ្នារួចរាល់ ✔' : 'Everyone is paid — payroll closed ✔');
    q.reload();
  };

  return (
    <div className="mx-auto max-w-5xl">
      <Link to={`/payroll/${id}`} className="no-print mb-3 inline-flex items-center gap-1 text-sm font-semibold text-slate-500 hover:text-navy-800"><ArrowLeft className="size-4" />{km ? 'ត្រឡប់' : 'Back'}</Link>
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-extrabold"><QrCode className="size-6 text-[#E1232E]" />{km ? 'បើកប្រាក់ខែម្នាក់ៗ' : 'Pay each person'} · {monthLabel(p.period_month, lang)}</h1>
          <p className="text-sm text-slate-500">{km
            ? 'ចុច KHQR ← ស្កេនដោយកម្មវិធីធនាគារ (ចំនួនទឹកប្រាក់បំពេញស្រាប់) ← «បានបើករួចហើយ»។ បុគ្គលិកទទួលបានសារបញ្ជាក់ភ្លាមៗ។'
            : 'Press KHQR → scan with the bank app (amount already filled in) → “I have paid”. The employee is told at once.'}</p>
        </div>
        <Button variant="outline" icon={Printer} onClick={() => window.print()}>{km ? 'បោះពុម្ពបញ្ជី' : 'Print list'}</Button>
      </div>

      {!locked && p.status !== 'PAID' && (
        <div className="no-print mb-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800 ring-1 ring-amber-200">
          {km ? 'បញ្ជីប្រាក់ខែនេះមិនទាន់ចាក់សោទេ។ ចំនួនទឹកប្រាក់អាចប្រែប្រួល — បើកប្រាក់បានតែក្រោយចាក់សោ។' : 'This payroll is not locked yet. Amounts may still change — pay only after it is locked.'}
        </div>
      )}

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <StatCard icon={CheckCircle2} tone="green" label={km ? 'បានបើក' : 'Paid'} value={paid.length} sub={`/ ${lines.length} · ${money(sum(paid), 'USD')}`} />
        <StatCard icon={Banknote} tone="amber" label={km ? 'នៅសល់ត្រូវបើក' : 'Still to pay'} value={unpaid.length} sub={money(sum(unpaid), 'USD')} />
        <StatCard icon={QrCode} tone="red" label={km ? 'បើកតាម KHQR' : 'Paid by KHQR'} value={paid.filter((l) => l.payment_method === 'KHQR').length} />
      </div>

      <ul className="print-area divide-y divide-slate-100 overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200 dark:bg-slate-900">
        {[...unpaid, ...paid].map((l) => (
          <li key={l.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <Avatar name={l.name_en} src={l.photo_url} size={38} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold text-navy-800">{tr(l)}</div>
              <div className="text-xs text-slate-400">{l.emp_code} · {l.bakong_id ? <span className="font-mono">{l.bakong_id}</span> : <span className="text-amber-600">{km ? 'គ្មានគណនី Bakong' : 'no Bakong account'}</span>}</div>
            </div>
            <span className="text-right font-extrabold tabular-nums text-navy-800">{money(l.net_salary, l.currency)}</span>
            {l.payment_status === 'PAID' ? (
              <Badge tone="green">{km ? 'បានបើក' : 'Paid'} · {methodLabel(l)}{l.payment_ref ? ` #${l.payment_ref}` : ''}{l.paid_at ? ` · ${dateTime(l.paid_at, lang)}` : ''}</Badge>
            ) : mayPay ? (
              <span className="no-print flex flex-wrap gap-1.5">
                {l.bakong_id && Number(l.net_salary) > 0 && <Button size="sm" icon={QrCode} className="!bg-[#E1232E] !bg-none !text-white" onClick={() => openKhqr(l)}>KHQR</Button>}
                <Button size="sm" variant="outline" icon={HandCoins} onClick={() => setCash(l)}>{km ? 'សាច់ប្រាក់' : 'Cash'}</Button>
              </span>
            ) : <Badge tone="amber" dot={false}>{km ? 'មិនទាន់បើក' : 'Not paid'}</Badge>}
            <Link to={`/payslip/${l.id}`} className="no-print rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-navy-800" title={km ? 'វិក្កយបត្រប្រាក់ខែ' : 'Salary invoice'}><FileText className="size-4" /></Link>
          </li>
        ))}
      </ul>

      {kq && <KhqrPay kq={kq} setKq={setKq} km={km} tr={tr} onPaid={async (ref) => { await pay(kq.line, 'KHQR', ref); setKq(null); }} onAutoPaid={() => {
        toast.success(km ? `Bakong បានបញ្ជាក់៖ ${tr(kq.line)} បានទទួលប្រាក់ ✔` : `Bakong confirmed: ${kq.line.name_en} received the money ✔`); setKq(null); q.reload();
      }} />}

      <Modal open={!!cash} onClose={() => setCash(null)} size="sm" title={km ? 'បើកជាសាច់ប្រាក់?' : 'Paid in cash?'}
        footer={<><Button variant="outline" onClick={() => setCash(null)}>{km ? 'បោះបង់' : 'Cancel'}</Button>
          <Button variant="success" icon={CheckCircle2} onClick={async () => { try { await pay(cash, 'CASH'); setCash(null); } catch (e) { toast.error(e); } }}>{km ? 'បានប្រគល់ហើយ' : 'Handed over'}</Button></>}>
        {cash && <p className="text-sm">{km ? `បញ្ជាក់ថាបានប្រគល់ ${money(cash.net_salary, cash.currency)} ជាសាច់ប្រាក់ទៅ ${tr(cash)}។` : `Confirm ${money(cash.net_salary, cash.currency)} was handed to ${cash.name_en} in cash.`}</p>}
      </Modal>
    </div>
  );
}

function KhqrPay({ kq, setKq, km, tr, onPaid, onAutoPaid }) {
  const toast = useToast();
  const d = kq.data;
  const timer = useRef(null);
  // With the Bakong check on, ask every 5 s whether the money has arrived.
  useEffect(() => {
    if (!d?.qr || !d.autoCheck) return undefined;
    timer.current = setInterval(async () => {
      try { const s = await api.get(`/payroll/lines/${kq.line.id}/khqr-status`); if (s.paid) { clearInterval(timer.current); onAutoPaid(); } } catch { /* keep trying */ }
    }, 5000);
    return () => clearInterval(timer.current);
  }, [d?.qr]); // eslint-disable-line react-hooks/exhaustive-deps
  const why = { NO_ID: km ? 'មិនទាន់មានគណនី Bakong' : 'No Bakong account', NO_AMOUNT: km ? 'គ្មានប្រាក់ត្រូវបើក' : 'Nothing to pay', BAD_ID: km ? 'គណនី Bakong មិនត្រឹមត្រូវ' : 'Invalid Bakong account' };
  return (
    <Modal open onClose={() => setKq(null)} size="sm" title={km ? `បើកប្រាក់ខែ · ${tr(kq.line)}` : `Pay salary · ${kq.line.name_en}`}
      footer={<><Button variant="outline" onClick={() => setKq(null)}>{km ? 'បិទ' : 'Close'}</Button>
        {d?.qr && <Button variant="success" icon={CheckCircle2} loading={kq.busy} onClick={async () => {
          setKq((s) => ({ ...s, busy: true }));
          try { await onPaid(kq.ref.trim()); } catch (e) { toast.error(e); setKq((s) => (s ? { ...s, busy: false } : s)); }
        }}>{km ? 'បានបើករួចហើយ' : 'I have paid'}</Button>}</>}>
      {!d ? <div className="grid place-items-center py-10"><Loader2 className="size-6 animate-spin text-slate-400" /></div>
        : d.error ? <p className="text-sm text-red-600">{why[d.error]}</p>
          : d.paid ? <p className="text-sm text-green-700">{km ? 'បានបើករួចហើយ' : 'Already paid'}</p>
            : (
              <div className="space-y-3">
                <KhqrCard qr={d.qr} name={d.name} amount={d.amount} currency={d.currency} sub={`${d.emp_code} · ${d.bakong_id}`} />
                {d.autoCheck
                  ? <p className="flex items-center justify-center gap-1.5 text-center text-xs font-semibold text-green-700"><Radio className="size-3.5 animate-pulse" />{km ? 'កំពុងរង់ចាំ Bakong បញ្ជាក់ — ពេលលុយចូល វានឹងបញ្ជាក់ដោយខ្លួនឯង' : 'Waiting for Bakong — it confirms by itself when the money arrives'}</p>
                  : <p className="text-center text-xs text-slate-500">{km ? 'ស្កេន QR ដោយកម្មវិធីធនាគារ (Bakong, ABA, ACLEDA…) បង់ប្រាក់ ហើយចុច «បានបើករួចហើយ»។' : 'Scan with the bank app (Bakong, ABA, ACLEDA…), pay, then press “I have paid”.'}</p>}
                <Field label={km ? 'លេខយោងប្រតិបត្តិការ (ពីវិក្កយបត្រធនាគារ)' : 'Transaction reference (from the bank receipt)'}>
                  <Input value={kq.ref} onChange={(e) => setKq((s) => ({ ...s, ref: e.target.value }))} maxLength={64} className="font-mono" placeholder="e.g. 100FT3329…" />
                </Field>
              </div>
            )}
    </Modal>
  );
}
