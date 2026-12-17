// Printable crew payout sheet: each person signs or puts a thumbprint (ស្នាមមេដៃ) when they receive the cash.
import { useParams } from 'react-router-dom';
import { Printer } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { date, dateTime, money } from '../lib/format.js';
import { Badge, Button, ErrorBox, Loading, useAsync } from '../components/ui.jsx';

export default function CrewPayoutPrint() {
  const { pid } = useParams();
  const { company } = useAuth();
  const { lang, tr } = useI18n();
  const km = lang === 'km';
  const q = useAsync(() => api.get(`/crews/payouts/${pid}`), [pid]);
  if (q.error) return <ErrorBox error={q.error} onRetry={q.reload} backTo="/crews" />;
  if (!q.data) return <Loading rows={6} />;
  const p = q.data;
  return (
    <div className="mx-auto max-w-4xl">
      <div className="no-print mb-4 flex items-center justify-between gap-3">
        <p className="text-sm text-slate-500">{km ? 'បោះពុម្ព ហើយឱ្យអ្នកទទួលម្នាក់ៗចុះហត្ថលេខា ឬផ្តិតមេដៃ' : 'Print it and have each person sign or put a thumbprint'}</p>
        <Button icon={Printer} onClick={() => window.print()}>{km ? 'បោះពុម្ព' : 'Print'} / PDF</Button>
      </div>
      <div className="print-area rounded-2xl bg-white p-8 text-slate-900 shadow-sm ring-1 ring-slate-200">
        <div className="flex items-start justify-between gap-4 border-b-2 border-slate-800 pb-3">
          <div>
            <div className="text-lg font-extrabold">{company?.company_name_km || company?.company_name_en || 'RCCMS'}</div>
            <div className="text-sm text-slate-600">{company?.company_name_en}</div>
          </div>
          <div className="text-right">
            <div className="text-xl font-extrabold">បញ្ជីបើកលុយក្រុម</div>
            <div className="text-sm font-semibold text-slate-600">Crew payout sheet · {p.pay_no}</div>
          </div>
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-x-8 gap-y-1 text-sm">
          <div><dt className="inline text-slate-500">ក្រុម / Crew: </dt><dd className="inline font-semibold">{p.crew_code} · {p.crew_name}</dd></div>
          <div><dt className="inline text-slate-500">មេការ / Foreman: </dt><dd className="inline font-semibold">{tr({ name_en: p.foreman_name, name_km: p.foreman_name_km })}</dd></div>
          <div className="col-span-2"><dt className="inline text-slate-500">សម្រាប់ / Purpose: </dt><dd className="inline font-semibold">{p.purpose}</dd></div>
          {p.period_from && <div><dt className="inline text-slate-500">រយៈពេល / Period: </dt><dd className="inline">{date(p.period_from, lang)} – {date(p.period_to, lang)}</dd></div>}
          <div><dt className="inline text-slate-500">ស្ថានភាព / Status: </dt><dd className="inline"><Badge status={p.status} /></dd></div>
        </dl>
        <table className="mt-5 w-full border-collapse text-sm">
          <thead>
            <tr className="bg-slate-100">
              {['ល.រ\nNo.', 'ឈ្មោះ\nName', 'អត្តលេខ\nID', 'ថ្ងៃ\nDays', 'ចំនួនលុយ\nAmount', 'ថ្ងៃទទួល\nReceived', 'ហត្ថលេខា / ស្នាមមេដៃ\nSignature / thumbprint'].map((h) => (
                <th key={h} className="whitespace-pre-line border border-slate-400 p-1.5 text-center text-xs font-bold">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {p.items.map((l, i) => (
              <tr key={l.id}>
                <td className="border border-slate-400 p-1.5 text-center">{i + 1}</td>
                <td className="border border-slate-400 p-1.5 font-semibold">{l.name_km}<div className="text-xs font-normal text-slate-500">{l.name_en}</div></td>
                <td className="border border-slate-400 p-1.5 text-center text-xs">{l.emp_code}</td>
                <td className="border border-slate-400 p-1.5 text-center">{l.days_present ?? ''}</td>
                <td className="border border-slate-400 p-1.5 text-right font-bold">{money(l.amount, p.currency)}</td>
                <td className="border border-slate-400 p-1.5 text-center text-xs">{l.handed_at ? dateTime(l.handed_at, lang) : ''}</td>
                <td className="h-14 w-44 border border-slate-400 p-1.5" />
              </tr>
            ))}
            <tr className="bg-slate-50">
              <td colSpan={4} className="border border-slate-400 p-1.5 text-right font-bold">សរុប / Total</td>
              <td className="border border-slate-400 p-1.5 text-right text-base font-extrabold">{money(p.total_amount, p.currency)}</td>
              <td colSpan={2} className="border border-slate-400 p-1.5 text-xs text-slate-500">{p.lines} {km ? 'នាក់' : 'people'}</td>
            </tr>
          </tbody>
        </table>
        <div className="mt-10 grid grid-cols-3 gap-6 text-center text-sm">
          {[['អ្នកស្នើ (មេការ)', 'Requested by (foreman)', p.created_by_name], ['អ្នកអនុម័ត', 'Approved by', p.decided_by_name], ['អ្នកប្រគល់លុយ', 'Paid out by', tr({ name_en: p.foreman_name, name_km: p.foreman_name_km })]].map(([k, e, who]) => (
            <div key={e}>
              <div className="font-semibold">{k}</div>
              <div className="text-xs text-slate-500">{e}</div>
              <div className="mt-16 border-t border-dotted border-slate-500 pt-1">{who || ''}</div>
            </div>
          ))}
        </div>
        <p className="mt-6 text-[10px] text-slate-400">RCCMS · {p.pay_no} · {dateTime(new Date().toISOString(), lang)}</p>
      </div>
    </div>
  );
}
