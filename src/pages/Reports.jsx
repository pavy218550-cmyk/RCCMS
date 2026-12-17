import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts';
import { BarChart3, FileSpreadsheet, Download, Printer, Users, CalendarCheck, Banknote, Truck, Receipt, FolderKanban, Table2, ChartColumn, Play, UsersRound } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useI18n, useEnum } from '../lib/i18n.jsx';
import { date, money, num, time, todayKH, thisMonth, dateTime } from '../lib/format.js';
import { exportRows } from '../lib/export.js';
import { Badge, Button, Card, Empty, ErrorBox, Field, Input, Loading, PageHeader, Select, cx, useToast } from '../components/ui.jsx';

const GROUPS = {
  employees: [Users, 'Employees', 'បុគ្គលិក'], attendance: [CalendarCheck, 'Attendance', 'វត្តមាន'], payroll: [Banknote, 'Payroll & Loans', 'ប្រាក់ខែ និងប្រាក់ខ្ចី'],
  equipment: [Truck, 'Equipment & Fuel', 'គ្រឿងចក្រ និងប្រេង'], finance: [Receipt, 'Finance', 'ហិរញ្ញវត្ថុ'], projects: [FolderKanban, 'Projects', 'គម្រោង'],
  crews: [UsersRound, 'Crews & site safety', 'ក្រុមការងារ និងសុវត្ថិភាព'],
};

export default function Reports() {
  const { user, company, can } = useAuth();
  const canExport = can('reports', 'export');
  const { t, lang } = useI18n();
  const km = lang === 'km';
  const label = useEnum();
  const toast = useToast();
  const [list, setList] = useState(null);
  const [active, setActive] = useState(null);
  const [params, setParams] = useState({ month: thisMonth(), year: todayKH().slice(0, 4), date: todayKH(), from: `${thisMonth()}-01`, to: todayKH(), status: '' });
  const [result, setResult] = useState(null);
  const [state, setState] = useState({ loading: false, error: null });
  const [view, setView] = useState('table');

  useEffect(() => { api.get('/reports').then((l) => { setList(l); setActive(l[0] || null); }).catch((e) => setState({ loading: false, error: e })); }, []);

  const run = async (rep = active, extra = {}) => {
    if (!rep) return null;
    setState({ loading: true, error: null });
    try {
      const q = Object.fromEntries(rep.params.map((p) => [p, params[p]]));
      const r = await api.get(`/reports/${rep.key}`, { ...q, ...extra });
      setResult(r); setState({ loading: false, error: null }); return r;
    } catch (e) { setState({ loading: false, error: e }); return null; }
  };
  useEffect(() => { if (active) { setResult(null); run(active); } // eslint-disable-next-line
  }, [active?.key]);

  const doExport = async (type) => {
    const r = await run(active, { export: type }); // server logs the export in the audit trail
    if (r) { await exportRows(r.rows, r.columns.map((c) => ({ ...c, exportValue: c.type === 'time' ? (row) => time(row[c.key]) : undefined })), r.title, type); toast.success(`${r.rows.length} rows exported`); }
  };

  const cell = (c, v) => {
    if (v == null || v === '') return <span className="text-slate-300">—</span>;
    switch (c.type) {
      case 'money': return money(v, 'USD').replace('$', '');
      case 'number': return num(v, Number.isInteger(Number(v)) ? 0 : 2);
      case 'date': return date(v, lang);
      case 'time': return time(v);
      case 'badge': return <Badge status={v}>{label(v)}</Badge>;
      case 'flag': return v === 'Y' ? <Badge tone="amber" dot={false}>✓</Badge> : '';
      default: return String(v);
    }
  };

  const chart = useMemo(() => {
    if (!result?.rows.length || result.rows.length > 40) return null;
    const val = result.columns.find((c) => c.type === 'money') || result.columns.find((c) => c.type === 'number');
    const lab = result.columns.find((c) => !['money', 'number', 'badge', 'flag'].includes(c.type));
    if (!val || !lab) return null;
    return { val, lab, data: result.rows.map((r) => ({ label: String(r[lab.key] ?? ''), value: Number(r[val.key] || 0) })) };
  }, [result]);

  const grouped = useMemo(() => Object.entries(GROUPS).map(([g, meta]) => [g, meta, (list || []).filter((r) => r.group === g)]).filter(([, , items]) => items.length), [list]);

  return (
    <>
      <PageHeader icon={BarChart3} title={t('reports')} subtitle={km ? 'របាយការណ៍ទាំងអស់គណនាលើម៉ាស៊ីនមេ តាមសិទ្ធិរបស់អ្នក' : 'All reports are computed on the server and limited to your role'} />
      <div className="grid gap-5 lg:grid-cols-[280px_1fr]">
        <Card className="no-print h-fit !p-3 lg:sticky lg:top-24">
          {!list ? <Loading rows={8} /> : grouped.map(([g, [Icon, en, kmL], items]) => (
            <div key={g} className="mb-3">
              <div className="mb-1 flex items-center gap-1.5 px-2 text-[11px] font-bold uppercase tracking-wide text-slate-400"><Icon className="size-3.5" />{km ? kmL : en}</div>
              {items.map((r) => (
                <button key={r.key} onClick={() => setActive(r)} className={cx('relative w-full rounded-lg px-3 py-1.5 text-left text-sm transition', active?.key === r.key ? 'font-semibold text-navy-800' : 'text-slate-600 hover:bg-slate-50')}>
                  {active?.key === r.key && <motion.span layoutId="rep-active" className="absolute inset-0 rounded-lg bg-amber-50 ring-1 ring-amber-200" />}
                  <span className="relative">{r.title}</span>
                </button>
              ))}
            </div>
          ))}
        </Card>

        <div className="min-w-0 space-y-4">
          {active && (
            <Card className="no-print">
              <div className="flex flex-wrap items-end gap-3">
                <div className="mr-auto"><div className="text-lg font-bold text-navy-800">{active.title}</div><div className="text-xs text-slate-500">{km ? GROUPS[active.group][2] : GROUPS[active.group][1]}</div></div>
                {active.params.includes('month') && <Field label={km ? 'ខែ' : 'Month'}><Input type="month" className="w-40" value={params.month} onChange={(e) => setParams((s) => ({ ...s, month: e.target.value }))} /></Field>}
                {active.params.includes('year') && <Field label={km ? 'ឆ្នាំ' : 'Year'}><Input type="number" className="w-28" min="2020" max="2100" value={params.year} onChange={(e) => setParams((s) => ({ ...s, year: e.target.value }))} /></Field>}
                {active.params.includes('date') && <Field label={t('date')}><Input type="date" className="w-40" value={params.date} onChange={(e) => setParams((s) => ({ ...s, date: e.target.value }))} /></Field>}
                {active.params.includes('from') && <Field label={km ? 'ពី' : 'From'}><Input type="date" className="w-40" value={params.from} onChange={(e) => setParams((s) => ({ ...s, from: e.target.value }))} /></Field>}
                {active.params.includes('to') && <Field label={km ? 'ដល់' : 'To'}><Input type="date" className="w-40" value={params.to} onChange={(e) => setParams((s) => ({ ...s, to: e.target.value }))} /></Field>}
                {active.params.includes('status') && <Field label={t('status')}><Select className="w-36" placeholder={t('all')} value={params.status} onChange={(e) => setParams((s) => ({ ...s, status: e.target.value }))} options={['ACTIVE', 'ON_LEAVE', 'RESIGNED', 'TERMINATED'].map((v) => ({ value: v, label: label(v) }))} /></Field>}
                <Button variant="navy" icon={Play} loading={state.loading} onClick={() => run()}>{km ? 'បង្ហាញ' : 'Run'}</Button>
              </div>
              <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                {canExport && <Button size="sm" variant="outline" icon={FileSpreadsheet} disabled={!result?.rows.length} onClick={() => doExport('xlsx')}>Excel</Button>}
                {canExport && <Button size="sm" variant="outline" icon={Download} disabled={!result?.rows.length} onClick={() => doExport('csv')}>CSV</Button>}
                {canExport && <Button size="sm" variant="outline" icon={Printer} disabled={!result?.rows.length} onClick={() => window.print()}>{t('print')} / PDF</Button>}
                {chart && <div className="ml-auto flex rounded-lg bg-slate-100 p-0.5">
                  <button onClick={() => setView('table')} className={cx('flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold', view === 'table' ? 'bg-white shadow-sm' : 'text-slate-500')}><Table2 className="size-3.5" />Table</button>
                  <button onClick={() => setView('chart')} className={cx('flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold', view === 'chart' ? 'bg-white shadow-sm' : 'text-slate-500')}><ChartColumn className="size-3.5" />Chart</button>
                </div>}
              </div>
            </Card>
          )}
          {state.error && <ErrorBox error={state.error} />}
          {result && (
            <Card className="print-area" padded={false}>
              <div className="hidden px-5 pt-5 print:block">
                <div className="text-lg font-bold">{company?.company_name_en}</div>
                <div className="text-base font-semibold">{result.title}</div>
                <div className="text-xs text-slate-500">{Object.entries(result.params).filter(([k, v]) => v && k !== 'pm').map(([k, v]) => `${k}: ${v}`).join(' · ')} · Generated {dateTime(new Date().toISOString(), lang)} by {user.full_name}</div>
              </div>
              {!result.rows.length ? <Empty /> : view === 'chart' && chart ? (
                <div className="h-[420px] p-5">
                  <div className="mb-2 flex items-center gap-2 text-xs text-slate-500"><span className="size-2.5 rounded-sm bg-[#2563eb]" />{chart.val.label}</div>
                  <ResponsiveContainer><BarChart data={chart.data} margin={{ left: 0, right: 10, bottom: 40 }}>
                    <CartesianGrid vertical={false} stroke="#eef2f7" />
                    <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={11} angle={-30} textAnchor="end" interval={0} height={60} />
                    <YAxis tickLine={false} axisLine={false} fontSize={11} tickFormatter={(n) => (chart.val.type === 'money' ? money(n, 'USD', { compact: true }) : num(n))} />
                    <Tooltip formatter={(v) => [chart.val.type === 'money' ? money(v) : num(v, 2), chart.val.label]} cursor={{ fill: '#f1f5f9' }} />
                    <Bar dataKey="value" fill="#2563eb" radius={[4, 4, 0, 0]} maxBarSize={44} />
                  </BarChart></ResponsiveContainer>
                </div>
              ) : (
                <div className="scroll-thin-light overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead><tr className="bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                      {result.columns.map((c) => <th key={c.key} className={cx('whitespace-nowrap px-4 py-3', ['money', 'number'].includes(c.type) ? 'text-right' : 'text-left')}>{c.label}</th>)}
                    </tr></thead>
                    <tbody>
                      {result.rows.map((r, i) => (
                        <tr key={i} className="border-t border-slate-100 hover:bg-slate-50/60">
                          {result.columns.map((c) => <td key={c.key} className={cx('whitespace-nowrap px-4 py-2', ['money', 'number'].includes(c.type) && 'text-right tabular-nums')}>{cell(c, r[c.key])}</td>)}
                        </tr>
                      ))}
                    </tbody>
                    {result.totals && (
                      <tfoot><tr className="border-t-2 border-slate-300 bg-amber-50/60 font-bold">
                        {result.columns.map((c, i) => <td key={c.key} className={cx('whitespace-nowrap px-4 py-2.5', ['money', 'number'].includes(c.type) && 'text-right tabular-nums')}>
                          {i === 0 ? t('total') : result.totals[c.key] != null ? cell(c, result.totals[c.key]) : ''}</td>)}
                      </tr></tfoot>
                    )}
                  </table>
                  <div className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">{result.rows.length} rows · {km ? 'ចំនួនទឹកប្រាក់តាមរូបិយប័ណ្ណដើម ឬ USD តាមចំណងជើង' : 'Amounts in the row currency, or USD where the column says so'}</div>
                </div>
              )}
            </Card>
          )}
          {!result && state.loading && <Loading rows={8} />}
        </div>
      </div>
    </>
  );
}
