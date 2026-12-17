// Crew expense statement (របាយការណ៍ចំណាយតាមក្រុម): what each crew spent, for the last 1 / 3 / 6 months or one month.
// Managers see the all-crews comparison and every crew; a foreman sees his own crew. One crew's page is laid out like a
// bank statement and prints on A4 with a verification box (number + code + QR, checked on /verify-doc).
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BarChart3, Printer, Fuel, Wrench, HandCoins, Wallet, Receipt, ChevronRight, ArrowLeft, Info, Truck } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useI18n, useEnum } from '../lib/i18n.jsx';
import { BrandMark } from '../components/brand.jsx';
import { Button, Card, Empty, ErrorBox, Input, Loading, PageHeader, Select, cx, useAsync, useToast } from '../components/ui.jsx';
import { VerifyBox } from './VerifyDoc.jsx';

export const CAT = {
  WAGES: { en: 'Crew wages (cash payouts)', km: 'ប្រាក់ឈ្នួលក្រុម (បើកជាសាច់ប្រាក់)', icon: HandCoins, color: '#f59e0b' },
  SALARY: { en: 'Salaries (payroll)', km: 'ប្រាក់ខែ (បញ្ជីប្រាក់ខែ)', icon: Wallet, color: '#6366f1' },
  FUEL: { en: 'Fuel', km: 'ប្រេងឥន្ធនៈ', icon: Fuel, color: '#ef4444' },
  MAINTENANCE: { en: 'Machine maintenance', km: 'ជួសជុលគ្រឿងចក្រ', icon: Wrench, color: '#0ea5e9' },
  OTHER: { en: 'Other expenses', km: 'ចំណាយផ្សេងៗ', icon: Receipt, color: '#10b981' },
};
const usd = (n) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtDate = (d, km) => new Date(`${d}T00:00:00`).toLocaleDateString(km ? 'km-KH' : 'en-US', { month: 'short', day: '2-digit', year: 'numeric' });
const monthName = (m, km) => new Date(`${m}-01T00:00:00`).toLocaleDateString(km ? 'km-KH' : 'en-US', { month: 'long', year: 'numeric' });

export default function CrewSpend() {
  const { lang } = useI18n();
  const km = lang === 'km';
  const L = (en, kh) => (km ? kh : en);
  const { user, company } = useAuth();
  const toast = useToast();
  const [sp, setSp] = useSearchParams();
  const crewId = sp.get('crew') || '';
  const months = sp.get('month') ? null : Number(sp.get('months') || 1);
  const month = sp.get('month') || '';
  const set = (patch) => setSp(Object.fromEntries(Object.entries({ crew: crewId, months: months || '', month, ...patch }).filter(([, v]) => v)));
  const qs = month ? `month=${month}` : `months=${months}`;

  const overview = useAsync(() => api.get(`/crew-spend?${qs}`), [qs]);
  // A foreman has one crew: open it directly.
  useEffect(() => { if (!crewId && overview.data && !overview.data.all && overview.data.crews[0]) set({ crew: overview.data.crews[0].id }); }, [overview.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const st = useAsync(() => (crewId ? api.get(`/crew-spend/${crewId}?${qs}`) : Promise.resolve(null)), [crewId, qs]);
  const [verify, setVerify] = useState(null);
  const [printing, setPrinting] = useState(false);
  useEffect(() => setVerify(null), [crewId, qs]);

  const print = async () => {
    setPrinting(true);
    try {
      const v = verify || await api.post(`/crew-spend/${crewId}/issue`, month ? { month } : { months });
      setVerify(v);
      setTimeout(() => { window.print(); setPrinting(false); }, 400);
    } catch (e) { toast.error(e); setPrinting(false); }
  };

  const periodButtons = (
    <div className="no-print flex flex-wrap items-center gap-2">
      <div className="flex rounded-xl bg-slate-100 p-1">
        {[1, 3, 6].map((m) => (
          <button key={m} type="button" onClick={() => set({ months: m, month: '' })}
            className={cx('rounded-lg px-3.5 py-1.5 text-sm font-bold transition', !month && months === m ? 'bg-navy-800 text-white shadow' : 'text-slate-500 hover:text-slate-800')}>
            {km ? `${['', '១', '', '៣', '', '', '៦'][m]} ខែចុងក្រោយ` : `Last ${m} month${m > 1 ? 's' : ''}`}
          </button>
        ))}
      </div>
      <Input type="month" value={month} onChange={(e) => set({ month: e.target.value, months: '' })} className="!w-44" title={L('One month', 'ខែជាក់លាក់')} />
      {overview.data?.all && (
        <Select value={crewId} onChange={(e) => set({ crew: e.target.value })} className="!w-56" placeholder={L('All crews', 'ក្រុមទាំងអស់')}
          options={(overview.data?.crews || []).map((c) => ({ value: c.id, label: `${c.code} · ${c.name}` }))} />
      )}
      {crewId && <Button icon={Printer} loading={printing} onClick={print} disabled={!st.data}>{L('Print statement', 'ព្រីនរបាយការណ៍')}</Button>}
    </div>
  );

  return (
    <>
      <div className="no-print"><PageHeader icon={BarChart3} title={L('Crew expense statement', 'របាយការណ៍ចំណាយតាមក្រុម')}
        subtitle={L('What each crew spent on — fuel, machines, wages, salaries and other costs (USD).', 'ក្រុមនីមួយៗចំណាយលើអ្វីខ្លះ — ប្រេង គ្រឿងចក្រ ប្រាក់ឈ្នួល ប្រាក់ខែ និងផ្សេងៗ (ដុល្លារ)។')} /></div>
      <div className="mb-4">{periodButtons}</div>
      {overview.error ? <ErrorBox error={overview.error} onRetry={overview.reload} />
        : !overview.data ? <Loading rows={5} />
          : crewId ? (st.error ? <ErrorBox error={st.error} onRetry={st.reload} /> : !st.data ? <Loading rows={8} />
            : <Statement d={st.data} company={company} verify={verify} km={km} L={L} back={overview.data.all ? () => set({ crew: '' }) : null} />)
            : <Overview d={overview.data} km={km} L={L} open={(id) => set({ crew: id })} />}
    </>
  );
}

function CatBar({ byCat, total, className }) {
  return (
    <div className={cx('flex h-2.5 overflow-hidden rounded-full bg-slate-100', className)}>
      {Object.keys(CAT).map((k) => (byCat[k] > 0 ? <span key={k} style={{ width: `${(byCat[k] / total) * 100}%`, background: CAT[k].color }} title={`${k} ${usd(byCat[k])}`} /> : null))}
    </div>
  );
}

function Overview({ d, km, L, open }) {
  const max = Math.max(1, ...d.crews.map((c) => c.total));
  if (!d.crews.length) return <Card><Empty icon={BarChart3} title={L('No crews yet', 'មិនទាន់មានក្រុម')} /></Card>;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <Card className="!p-4 hero-grad text-white sm:col-span-3 xl:col-span-1">
          <div className="text-xs text-white/70">{L('All crews', 'ក្រុមទាំងអស់')}</div>
          <div className="mt-1 font-mono text-2xl font-extrabold">${usd(d.grand.total)}</div>
          <div className="text-xs text-white/70">{fmtDate(d.period.from, km)} – {fmtDate(d.period.to, km)}</div>
        </Card>
        {Object.entries(CAT).map(([k, c]) => (
          <Card key={k} className="!p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-500"><c.icon className="size-4" style={{ color: c.color }} />{km ? c.km : c.en}</div>
            <div className="mt-1 font-mono text-lg font-extrabold text-navy-800">${usd(d.grand[k])}</div>
            {k === 'SALARY' && !d.salary && <div className="text-[11px] text-slate-400">{L('Hidden for your role', 'មិនបង្ហាញសម្រាប់តួនាទីរបស់អ្នក')}</div>}
          </Card>
        ))}
      </div>
      <Card className="!p-0 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr><th className="px-4 py-3">{L('Crew', 'ក្រុម')}</th>{Object.entries(CAT).map(([k, c]) => <th key={k} className="px-3 py-3 text-right">{km ? c.km.split(' (')[0] : c.en.split(' (')[0]}</th>)}<th className="px-4 py-3 text-right">{L('Total', 'សរុប')}</th><th /></tr>
            </thead>
            <tbody>
              {d.crews.map((c) => (
                <tr key={c.id} onClick={() => open(c.id)} className="cursor-pointer border-t border-slate-100 hover:bg-blue-50/50">
                  <td className="px-4 py-3">
                    <div className="font-bold text-navy-800">{c.code} · {c.name}</div>
                    <div className="text-xs text-slate-500">{c.project_name || '—'} · {km ? c.foreman_km || c.foreman_en : c.foreman_en} · {c.members} {L('members', 'នាក់')} · {c.machines} {L('machines', 'គ្រឿងចក្រ')}</div>
                    <CatBar byCat={c.byCat} total={max} className="mt-2 max-w-xs" />
                  </td>
                  {Object.keys(CAT).map((k) => <td key={k} className={cx('px-3 py-3 text-right font-mono', !c.byCat[k] && 'text-slate-300')}>{usd(c.byCat[k])}</td>)}
                  <td className="px-4 py-3 text-right font-mono font-extrabold text-navy-800">{usd(c.total)}</td>
                  <td className="pr-3"><ChevronRight className="size-4 text-slate-400" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <p className="flex items-start gap-2 text-xs text-slate-500"><Info className="mt-0.5 size-4 shrink-0" />{L('Fuel and maintenance count the machines that belong to the crew now. Manual expenses count when they are charged to the crew (Expenses → Crew) or to one of its machines. KHR amounts are converted at each record\'s own rate.', 'ប្រេង និងការជួសជុល គិតតាមគ្រឿងចក្រដែលជារបស់ក្រុមបច្ចុប្បន្ន។ ចំណាយផ្សេងៗ គិតនៅពេលកត់ត្រាថាជារបស់ក្រុម (ចំណាយ → ក្រុមការងារ) ឬរបស់គ្រឿងចក្ររបស់ក្រុម។ ប្រាក់រៀលប្តូរតាមអត្រានៃកំណត់ត្រានីមួយៗ។')}</p>
    </div>
  );
}

function Statement({ d, company, verify, km, L, back }) {
  const c = d.crew;
  const label = useEnum();
  const mcode = Object.fromEntries((d.machines || []).filter((m) => m.id).map((m) => [m.id, m.code]));
  const mmax = Math.max(1, ...(d.machines || []).map((m) => m.total));
  const rows = useMemo(() => d.lines, [d]);
  return (
    <div className="space-y-3">
      {back && <button type="button" onClick={back} className="no-print inline-flex items-center gap-1 text-sm font-semibold text-slate-500 hover:text-navy-800"><ArrowLeft className="size-4" />{L('All crews', 'ក្រុមទាំងអស់')}</button>}
      <div className="print-area mx-auto max-w-4xl rounded-2xl bg-white p-6 text-slate-700 shadow-xl ring-1 ring-black/5 sm:p-10 print:p-0">
        {/* header */}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-3 rounded-lg bg-navy-800 px-4 py-3 text-white">
            {company?.company_logo ? <img src={company.company_logo} alt="" className="h-10 w-auto rounded bg-white p-0.5" /> : <BrandMark className="h-10 w-auto" />}
            <div className="leading-tight"><div className="font-extrabold">{company?.company_name_en || 'RCCMS'}</div><div className="text-xs text-white/80">{company?.company_name_km}</div></div>
          </div>
          <div className="text-right">
            <div className="text-2xl font-extrabold uppercase tracking-tight text-slate-700 sm:text-3xl">{L('Crew expense statement', 'របាយការណ៍ចំណាយក្រុម')}</div>
            <div className="mt-1 text-sm font-medium text-navy-700">{L('For period', 'សម្រាប់រយៈពេល')}: {fmtDate(d.period.from, km)} – {fmtDate(d.period.to, km)}</div>
          </div>
        </div>

        <div className="mt-8 grid gap-8 sm:grid-cols-2">
          <div>
            <div className="text-lg font-extrabold uppercase text-slate-800">{c.name}</div>
            <div className="text-sm text-slate-500">{c.project_name ? `${c.project_code} · ${c.project_name}` : L('No project', 'គ្មានគម្រោង')}</div>
            {verify ? <VerifyBox docNo={verify.doc_no} code={verify.code} expires={verify.expires_at} km={km} className="mt-5 max-w-sm" />
              : <div className="no-print mt-5 max-w-sm rounded-xl border-2 border-dashed border-slate-300 p-4 text-xs text-slate-500">{L('Press “Print statement” — a verification number and code are added automatically so anyone can check this paper.', 'ចុច «ព្រីនរបាយការណ៍» — លេខឯកសារ និងលេខកូដផ្ទៀងផ្ទាត់ នឹងចេញដោយស្វ័យប្រវត្តិ ដើម្បីឱ្យអ្នកណាក៏អាចពិនិត្យឯកសារនេះបាន។')}</div>}
          </div>
          <div className="text-sm">
            <h3 className="border-b border-slate-400 pb-2 font-extrabold uppercase text-slate-800">{L('Crew details', 'ព័ត៌មានក្រុម')}</h3>
            <dl className="mt-2 space-y-1.5">
              {[[L('Crew code', 'លេខក្រុម'), c.code], [L('Foreman', 'មេក្រុម'), `${c.foreman_code} · ${km ? c.foreman_km || c.foreman_en : c.foreman_en}`],
                [L('Members / machines', 'សមាជិក / គ្រឿងចក្រ'), `${c.members} / ${c.machines}`], [L('Currency', 'រូបិយប័ណ្ណ'), 'USD']].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4"><dt>{k}</dt><dd className="text-right">{v}</dd></div>
              ))}
            </dl>
            <h3 className="mt-5 border-b border-slate-400 pb-2 font-extrabold uppercase text-slate-800">{L('Summary', 'សង្ខេប')}</h3>
            <dl className="mt-2 space-y-1.5">
              {Object.entries(CAT).filter(([k]) => k !== 'SALARY' || d.salary).map(([k, x]) => (
                <div key={k} className="flex justify-between gap-4"><dt className="flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ background: x.color }} />{km ? x.km : x.en}</dt><dd className="font-mono">{usd(d.byCat[k])} USD</dd></div>
              ))}
              <div className="flex justify-between gap-4 border-t border-slate-200 pt-1.5 font-extrabold text-slate-900"><dt>{L('Total spent', 'ចំណាយសរុប')}</dt><dd className="font-mono">{usd(d.total)} USD</dd></div>
            </dl>
            <CatBar byCat={d.byCat} total={d.total || 1} className="mt-3" />
          </div>
        </div>

        <div className="mt-8 break-inside-avoid">
          <h3 className="flex items-center gap-2 border-b border-slate-400 pb-2 font-extrabold uppercase text-slate-800"><Truck className="size-5" />{L('Machines of this crew and what each cost', 'គ្រឿងចក្ររបស់ក្រុម និងចំណាយលើនីមួយៗ')}</h3>
          {!d.machines?.length ? <p className="py-3 text-sm text-slate-400">{L('This crew has no machines.', 'ក្រុមនេះគ្មានគ្រឿងចក្រទេ។')}</p> : (
            <table className="mt-2 w-full text-sm">
              <thead className="text-left text-xs text-slate-500"><tr>
                <th className="py-1.5 pr-2">{L('Machine', 'គ្រឿងចក្រ')}</th><th className="py-1.5 pr-2 text-right">{L('Fuel (L)', 'ប្រេង (លីត្រ)')}</th>
                <th className="py-1.5 pr-2 text-right">{L('Fuel', 'ប្រេង')}</th><th className="py-1.5 pr-2 text-right">{L('Maintenance', 'ជួសជុល')}</th>
                <th className="py-1.5 pr-2 text-right">{L('Other', 'ផ្សេងៗ')}</th><th className="py-1.5 text-right">{L('Total', 'សរុប')}</th></tr></thead>
              <tbody>{d.machines.map((m) => (
                <tr key={m.id || 'shared'} className="border-t border-slate-100 align-top">
                  <td className="py-2 pr-2">
                    {m.id ? <><div className="font-bold text-navy-800">{m.code} · {m.name}</div>
                      <div className="text-xs text-slate-500">{label(m.vehicle_type)}{m.plate_no ? ` · ${m.plate_no}` : ''}{m.brand ? ` · ${m.brand}${m.model ? ` ${m.model}` : ''}` : ''}</div></>
                      : <div className="font-bold text-navy-800">{L('Crew fuel (not for one machine)', 'ប្រេងរួមរបស់ក្រុម (មិនមែនសម្រាប់គ្រឿងចក្រតែមួយ)')}</div>}
                    <div className="mt-1 h-1.5 max-w-[12rem] overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-navy-700" style={{ width: `${(m.total / mmax) * 100}%` }} /></div>
                  </td>
                  <td className={cx('py-2 pr-2 text-right font-mono', !m.liters && 'text-slate-300')}>{m.liters.toLocaleString('en-US')}</td>
                  <td className={cx('py-2 pr-2 text-right font-mono', !m.FUEL && 'text-slate-300')}>{usd(m.FUEL)}</td>
                  <td className={cx('py-2 pr-2 text-right font-mono', !m.MAINTENANCE && 'text-slate-300')}>{usd(m.MAINTENANCE)}</td>
                  <td className={cx('py-2 pr-2 text-right font-mono', !m.OTHER && 'text-slate-300')}>{usd(m.OTHER)}</td>
                  <td className="py-2 text-right font-mono font-bold">{usd(m.total)} USD</td>
                </tr>
              ))}
                <tr className="border-t-2 border-slate-300 font-bold"><td className="py-2">{L('All machines', 'គ្រឿងចក្រទាំងអស់')}</td>
                  <td className="py-2 pr-2 text-right font-mono">{d.machines.reduce((s, m) => s + m.liters, 0).toLocaleString('en-US', { maximumFractionDigits: 1 })}</td>
                  {['FUEL', 'MAINTENANCE', 'OTHER'].map((k) => <td key={k} className="py-2 pr-2 text-right font-mono">{usd(d.machines.reduce((s, m) => s + m[k], 0))}</td>)}
                  <td className="py-2 text-right font-mono">{usd(d.machines.reduce((s, m) => s + m.total, 0))} USD</td></tr>
              </tbody>
            </table>
          )}
        </div>

        {d.byMonth.length > 1 && (
          <div className="mt-8 break-inside-avoid">
            <h3 className="border-b border-slate-400 pb-2 font-extrabold uppercase text-slate-800">{L('By month', 'តាមខែ')}</h3>
            <table className="mt-2 w-full text-sm">
              <thead className="text-left text-xs text-slate-500"><tr><th className="py-1.5">{L('Month', 'ខែ')}</th>{Object.entries(CAT).filter(([k]) => k !== 'SALARY' || d.salary).map(([k, x]) => <th key={k} className="py-1.5 text-right">{(km ? x.km : x.en).split(' (')[0]}</th>)}<th className="py-1.5 text-right">{L('Total', 'សរុប')}</th></tr></thead>
              <tbody>{d.byMonth.map((m) => (
                <tr key={m.month} className="border-t border-slate-100"><td className="py-1.5">{monthName(m.month, km)}</td>
                  {Object.keys(CAT).filter((k) => k !== 'SALARY' || d.salary).map((k) => <td key={k} className={cx('py-1.5 text-right font-mono', !m[k] && 'text-slate-300')}>{usd(m[k])}</td>)}
                  <td className="py-1.5 text-right font-mono font-bold">{usd(m.TOTAL)}</td></tr>
              ))}</tbody>
            </table>
          </div>
        )}

        <h3 className="mt-8 border-b border-slate-400 pb-2 font-extrabold uppercase text-slate-800">{L('Expense activity', 'សកម្មភាពចំណាយ')}</h3>
        {!rows.length ? <p className="py-6 text-center text-sm text-slate-400">{L('No expenses in this period.', 'គ្មានការចំណាយក្នុងរយៈពេលនេះទេ។')}</p> : (
          <table className="mt-2 w-full text-sm">
            <thead className="text-left text-xs text-slate-500"><tr><th className="py-2 pr-3">{L('Date', 'កាលបរិច្ឆេទ')}</th><th className="py-2 pr-3">{L('Details', 'ព័ត៌មានលម្អិត')}</th><th className="py-2 pr-3 text-right">{L('Amount', 'ចំនួន')}</th><th className="py-2 text-right">{L('Running total', 'សរុបបន្ត')}</th></tr></thead>
            <tbody>
              {rows.map((l, i) => (
                <tr key={`${l.ref}-${i}`} className="break-inside-avoid border-t border-slate-100 align-top">
                  <td className="whitespace-nowrap py-2 pr-3">{fmtDate(l.date, km)}</td>
                  <td className="py-2 pr-3">
                    <div className="flex items-center gap-1.5 text-xs font-bold uppercase" style={{ color: CAT[l.category].color }}>{(km ? CAT[l.category].km : CAT[l.category].en).split(' (')[0]} <span className="font-mono font-normal text-slate-400">#{l.ref}</span>{l.vehicle_id && mcode[l.vehicle_id] && <span className="rounded bg-slate-100 px-1.5 font-mono font-normal normal-case text-slate-600">🚜 {mcode[l.vehicle_id]}</span>}</div>
                    <div className="text-slate-600">{l.detail}{l.original && <span className="text-xs text-slate-400"> · {l.original.amount.toLocaleString()} ៛</span>}</div>
                  </td>
                  <td className="whitespace-nowrap py-2 pr-3 text-right font-mono">{usd(l.amount)} USD</td>
                  <td className="whitespace-nowrap py-2 text-right font-mono text-slate-500">{usd(l.balance)} USD</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="mt-6 border-t border-slate-200 pt-3 text-[11px] text-slate-400">
          {L('Printed', 'បោះពុម្ព')} {new Date().toLocaleString(km ? 'km-KH' : 'en-GB')} · {d.count} {L('lines', 'បន្ទាត់')}
          {!d.salary && ` · ${L('Salaries are not shown for your role.', 'ប្រាក់ខែមិនបង្ហាញសម្រាប់តួនាទីរបស់អ្នក។')}`}
        </p>
      </div>
    </div>
  );
}
