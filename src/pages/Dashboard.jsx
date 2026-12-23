import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import Slideshow from '../components/Slideshow.jsx';
import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Area, AreaChart,
} from 'recharts';
import {
  Users, HardHat, Wallet, Truck, BarChart3, CalendarCheck, Receipt, Fuel, Wrench, Banknote, ArrowRight, UserPlus, ScanLine,
  ClipboardCheck, FilePlus2, Construction, Calculator, AlertTriangle, FileWarning, TrendingUp, HandCoins, Activity, CalendarDays,
} from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useI18n, useEnum } from '../lib/i18n.jsx';
import { display, money, monthLabel, date, ago, num } from '../lib/format.js';
import { Card, StatCard, ErrorBox, Badge, Progress, cx } from '../components/ui.jsx';
import { NoticeBoard, PeopleEvents } from '../components/SiteWidgets.jsx';
import { SafetyStrip } from './Safety.jsx';
import { EquipmentPhoto } from '../components/brand.jsx';
import { TeamScene, SelfScene } from '../components/WorkCard.jsx';
import { Arrange } from '../components/Arrange.jsx';
import { CustomerTypesCard } from '../components/CustomerWidgets.jsx';
import CustomerMessagesCard from '../components/CustomerMessagesCard.jsx';

const SERIES = ['#2563eb', '#f59e0b', '#0d9488', '#9333ea'];

function ChartTooltip({ active, payload, label, fmt }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-xl">
      <div className="mb-1 max-w-56 font-bold text-navy-800">{payload[0]?.payload?.full || label}</div>
      {payload.map((p) => (
        <div key={p.dataKey} className="flex items-center gap-2 text-slate-600">
          <span className="size-2 rounded-full" style={{ background: p.color || p.fill }} />{p.name}
          <b className="ml-auto pl-3 tabular-nums text-slate-800">{fmt ? fmt(p.value) : p.value}</b>
        </div>
      ))}
    </div>
  );
}

const TXN_ICON = {
  FUEL: [Fuel, 'bg-green-100 text-green-600'], VEHICLE_REPAIR: [Wrench, 'bg-orange-100 text-orange-600'], SPARE_PARTS: [Wrench, 'bg-orange-100 text-orange-600'],
  SALARY: [Wallet, 'bg-navy-800 text-brand'], INCOME: [TrendingUp, 'bg-emerald-100 text-emerald-600'], MATERIALS: [Construction, 'bg-amber-100 text-amber-700'],
};

export default function Dashboard() {
  const { user, can, currency, rate } = useAuth();
  const { t, tr, lang } = useI18n();
  const label = useEnum();
  const navigate = useNavigate();
  // Show the last dashboard instantly from cache, then refresh in the background (no skeleton on revisit).
  const [d, setD] = useState(() => { try { return JSON.parse(sessionStorage.getItem('rccms.dash') || 'null'); } catch { return null; } });
  const [loading, setLoading] = useState(!d);
  const [error, setError] = useState(null);
  const reload = useCallback(async () => {
    setError(null);
    try { const r = await api.get('/dashboard'); setD(r); try { sessionStorage.setItem('rccms.dash', JSON.stringify(r)); } catch { /* quota */ } }
    catch (e) { setError(e); } finally { setLoading(false); }
  }, []);
  useEffect(() => { reload(); }, [reload]);
  const $ = (usd, opts) => display(usd, currency, rate, opts);

  if (loading && !d) return <div className="grid gap-4 lg:grid-cols-4">{Array.from({ length: 8 }).map((_, i) => <div key={i} className="skeleton h-28 rounded-2xl" />)}</div>;
  if (error && !d) return <ErrorBox error={error} onRetry={reload} />;

  const k = d.kpi;
  const att = d.attendanceToday?.present + d.attendanceToday?.absent + d.attendanceToday?.leave > 0 ? { ...d.attendanceToday, work_date: d.today } : (d.attendanceLatest || {});
  const attTotal = (att.present || 0) + (att.absent || 0) + (att.leave || 0);
  const attPct = attTotal ? Math.round((att.present / attTotal) * 100) : 0;
  const fin = d.finance;

  // Short axis label (province); the tooltip shows the full project name.
  const progressData = d.projectProgress.map((p) => {
    const full = (lang === 'km' ? p.name_km || p.name : p.name) || p.code;
    return { name: p.province || p.code, full, plan: Number(p.planned_progress), actual: Number(p.progress) };
  });
  const expData = (d.monthlyExpenses || []).map((m) => ({ month: monthLabel(m.month, lang, true), salary: m.salary, fuel: m.fuel, maintenance: m.maintenance, other: m.other }));
  const payData = (d.payrollTrend || []).map((m) => ({ month: monthLabel(m.month, lang, true), gross: m.gross, net: m.net }));
  const eqTotals = { available: k.vehicles.available, inUse: k.vehicles.in_use, maint: k.vehicles.maintenance + k.vehicles.out_of_service };

  const quick = [
    { k: 'addEmployee', icon: UserPlus, to: '/employees?new=1', m: ['employees', 'edit'] },
    { k: 'scanDocument', icon: ScanLine, to: '/documents', m: ['documents', 'edit'] },
    { k: 'recordAttendance', icon: ClipboardCheck, to: '/attendance?manual=1', m: ['attendance', 'edit'] },
    { k: 'addExpense', icon: FilePlus2, to: '/expenses?new=1', m: ['expenses', 'edit'] },
    { k: 'addFuel', icon: Fuel, to: '/fuel?new=1', m: ['fuel', 'edit'] },
    { k: 'createProject', icon: Construction, to: '/projects?new=1', m: ['projects', 'edit'] },
    { k: 'generatePayroll', icon: Calculator, to: '/payroll?new=1', m: ['payroll', 'edit'] },
  ].filter((q) => can(...q.m));

  // Every box can be moved, resized or hidden by each user, on computer and phone separately (components/Arrange.jsx).
  const boxes = [
    { key: 'safety', en: 'Site safety', km: 'សុវត្ថិភាពការដ្ឋាន', size: 'full', node: <SafetyStrip /> },
    { key: 'kpi', en: 'Key figures', km: 'តួលេខសំខាន់ៗ', size: 'full', node: (
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={Users} tone="blue" label={t('activeEmployees')} value={k.employees.active} delay={0}
          sub={`↑ +${k.employees.new_this_month} ${lang === 'km' ? 'ខែនេះ' : 'this month'}`} onClick={can('employees') ? () => navigate('/employees') : undefined} />
        <StatCard icon={HardHat} tone="green" label={t('ongoingProjects')} value={k.projects.active} delay={0.05}
          sub={`${k.projects.total} ${lang === 'km' ? 'គម្រោងសរុប' : 'projects in total'}`} subTone="text-slate-500" onClick={can('projects') ? () => navigate('/projects') : undefined} />
        {fin ? (
          <StatCard icon={Wallet} tone="amber" label={t('monthlyExpenses')} value={Number(fin.month.total)} format={(v) => $(v)} delay={0.1}
            sub={`${t('fuelThisMonth')}: ${$(fin.month.fuel, { compact: true })}`} subTone="text-amber-700" onClick={can('expenses') ? () => navigate('/expenses') : undefined} />
        ) : (
          <StatCard icon={CalendarCheck} tone="amber" label={t('attendanceSummary')} value={attPct} format={(v) => `${Math.round(v)}%`} delay={0.1}
            sub={`${att.present || 0} ${t('present')}`} />
        )}
        <StatCard icon={Truck} tone="purple" label={t('equipmentAvailable')} value={k.vehicles.available} delay={0.15}
          sub={`↓ ${k.vehicles.maintenance} ${lang === 'km' ? 'កំពុងថែទាំ' : 'in maintenance'} · ${k.vehicles.total} ${lang === 'km' ? 'សរុប' : 'total'}`} subTone="text-red-600"
          onClick={can('vehicles') ? () => navigate('/equipment') : undefined} />
      </div>
) },
    { key: 'customer_msgs', en: 'Customer messages', km: 'សារពីអតិថិជន', size: 'full', node: (can('portal') ? <CustomerMessagesCard km={lang === 'km'} lang={lang} /> : null) },
    { key: 'team', en: 'Team', km: 'ក្រុមការងារ', size: 'full', node: (can('employees') ? <TeamScene selfId={user.employeeId} /> : (user.employeeId ? <SelfScene /> : null)) },
    { key: 'progress', en: 'Project progress', km: 'វឌ្ឍនភាពគម្រោង', size: 'third', node: (
        <Card title={`${t('projectProgress')}${lang === 'en' ? ' / វឌ្ឍនភាពគម្រោង' : ''}`} icon={BarChart3}>
          {progressData.length ? (
            <div className="h-64">
              <ResponsiveContainer>
                <BarChart data={progressData} barGap={2} margin={{ top: 18, right: 4, left: -18, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="#eef2f7" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} interval={0} />
                  <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} domain={[0, 100]} tickFormatter={(v) => `${v}%`} />
                  <Tooltip cursor={{ fill: '#f1f5f9' }} content={<ChartTooltip fmt={(v) => `${v}%`} />} />
                  <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} verticalAlign="top" align="right" height={28} />
                  <Bar dataKey="plan" name={t('plan')} fill={SERIES[0]} radius={[4, 4, 0, 0]} maxBarSize={34} label={{ position: 'top', fontSize: 10, fill: '#334155', formatter: (v) => `${v}%` }} animationDuration={1200} />
                  <Bar dataKey="actual" name={t('actual')} fill={SERIES[1]} radius={[4, 4, 0, 0]} maxBarSize={34} label={{ position: 'top', fontSize: 10, fill: '#334155', formatter: (v) => `${v}%` }} animationDuration={1400} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : <p className="py-16 text-center text-sm text-slate-500">{t('noData')}</p>}
        </Card>
) },
    { key: 'attendance', en: 'Attendance', km: 'វត្តមាន', size: 'third', node: (
        <Card title={t('attendanceSummary')} icon={CalendarCheck} subtitle={att.work_date ? date(att.work_date, lang) : undefined}
          action={can('attendance') && <button onClick={() => navigate('/attendance')} className="text-xs font-semibold text-brand-dark hover:underline">{t('viewAll')} →</button>}>
          <div className="flex items-center justify-around gap-4">
            <div className="relative size-44">
              <ResponsiveContainer>
                <PieChart>
                  <Pie data={[{ n: t('present'), v: att.present || 0 }, { n: t('absent'), v: att.absent || 0 }, { n: t('leave'), v: att.leave || 0 }]}
                    dataKey="v" nameKey="n" innerRadius="72%" outerRadius="100%" paddingAngle={2} stroke="#fff" strokeWidth={2} startAngle={90} endAngle={-270} animationDuration={1200}>
                    <Cell fill="#16a34a" /><Cell fill="#dc2626" /><Cell fill="#2563eb" />
                  </Pie>
                  <Tooltip content={<ChartTooltip />} />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
                <div><div className="text-3xl font-extrabold text-navy-800">{attPct}%</div><div className="text-xs text-slate-500">{t('present')}</div></div>
              </div>
            </div>
            <ul className="space-y-3 text-sm">
              {[['bg-green-600', t('present'), att.present], ['bg-red-600', t('absent'), att.absent], ['bg-blue-600', t('leave'), att.leave], ['bg-amber-500', t('late'), att.late]].map(([c, l, v]) => (
                <li key={l} className="flex min-w-28 items-center gap-2.5 text-slate-600"><span className={cx('size-2.5 rounded-full', c)} />{l}<b className="ml-auto tabular-nums text-navy-800">{v || 0}</b></li>
              ))}
            </ul>
          </div>
        </Card>
) },
    { key: 'transactions', en: 'Recent transactions', km: 'ប្រតិបត្តិការថ្មីៗ', size: 'third', node: (d.recentTransactions ? (
          <Card title={t('recentTransactions')} icon={Banknote} action={<button onClick={() => navigate('/expenses')} className="text-xs font-semibold text-brand-dark hover:underline">{t('viewAll')} →</button>}>
            <ul className="divide-y divide-slate-100">
              {d.recentTransactions.slice(0, 5).map((x, i) => {
                const [I, c] = TXN_ICON[x.category] || [Receipt, 'bg-slate-100 text-slate-600'];
                return (
                  <motion.li key={x.no} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.06 }} className="flex items-center gap-3 py-2.5">
                    <div className={cx('grid size-10 shrink-0 place-items-center rounded-full', c)}><I className="size-5" /></div>
                    <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold text-slate-700">{x.description}</div><div className="text-xs text-slate-400">{date(x.dt, lang)} · <Badge status={x.status} dot={false} className="!px-1.5 !py-0 !text-[10px]" /></div></div>
                    <div className={cx('whitespace-nowrap text-sm font-bold tabular-nums', x.kind === 'INCOME' ? 'text-green-600' : 'text-navy-800')}>{x.kind === 'INCOME' ? '+' : ''}{money(x.amount, x.currency)}</div>
                  </motion.li>
                );
              })}
            </ul>
          </Card>
        ) : (
          <Card title={t('maintenanceAlerts')} icon={AlertTriangle}><MaintenanceList rows={d.maintenanceAlerts} /></Card>
        )) },
    { key: 'equipment', en: 'Machines', km: 'ស្ថានភាពគ្រឿងចក្រ', size: 'half', node: (
        <Card title={t('equipmentStatus')} icon={Truck} action={can('vehicles') && <button onClick={() => navigate('/equipment')} className="text-xs font-semibold text-brand-dark hover:underline">{t('viewAll')} →</button>}>
          <div className="grid grid-cols-3 divide-x divide-slate-100">
            {/* Cut-out machines (transparent PNG) on a soft glow in the status colour. */}
            {[['/machines/dozer.png', t('available'), eqTotals.available, 'bg-green-500', 'AVAILABLE', 'bg-green-400/25'],
              ['/machines/truck.png', t('inService'), eqTotals.inUse, 'bg-amber-500', 'IN_USE', 'bg-brand/30'],
              ['/machines/roller.png', t('inMaintenance'), eqTotals.maint, 'bg-red-500', 'MAINTENANCE', 'bg-red-400/25']].map(([img, l, v, c, st, glow], i) => (
              <motion.button key={l} whileHover={{ y: -4 }} onClick={() => can('vehicles') && navigate(`/equipment?status=${st}`)} className="group px-3 text-center">
                <div className="relative mx-auto mb-2 h-24 w-full max-w-[170px]">
                  <span className={cx('pointer-events-none absolute inset-x-4 top-1/2 h-14 -translate-y-1/2 rounded-full blur-2xl transition-opacity duration-500 group-hover:opacity-100 opacity-70', glow)} />
                  <span className="pointer-events-none absolute inset-x-6 bottom-1 h-2.5 rounded-[50%] bg-black/25 blur-[3px]" />
                  <img src={img} alt="" draggable={false} decoding="async" className="relative h-full w-full object-contain drop-shadow-[0_6px_8px_rgba(0,0,0,.35)] transition duration-500 group-hover:scale-110" />
                </div>
                <div className="flex items-center justify-center gap-1.5 text-sm font-semibold text-slate-600"><span className={cx('size-2 rounded-full', c, i === 0 && 'animate-pulse')} />{l}</div>
                <div className="text-2xl font-extrabold text-navy-800">{v}</div>
              </motion.button>
            ))}
          </div>
        </Card>
) },
    { key: 'banner', en: 'Slideshow', km: 'រូបភាពការដ្ឋាន', size: 'half', node: (
        <motion.div initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} className="nav-dark min-h-[280px] overflow-hidden rounded-2xl shadow-lg">
          <Slideshow lang={lang} rounded="rounded-2xl" className="h-full min-h-[280px]">
            <div className="pointer-events-none flex items-start justify-between gap-3 p-5">
              <div className="moul max-w-[75%] text-base leading-relaxed text-brand drop-shadow sm:text-lg">ប្រព័ន្ធគ្រប់គ្រងគម្រោងសាងសង់ផ្លូវ</div>
              <button onClick={() => navigate(can('projects') ? '/projects' : '/my')} className="pointer-events-auto inline-flex shrink-0 items-center gap-2 rounded-xl bg-brand px-3.5 py-2 text-sm font-bold text-navy-900 shadow-lg transition hover:gap-3">
                {t('viewProjects')} <ArrowRight className="size-4" />
              </button>
            </div>
          </Slideshow>
        </motion.div>
) },
    { key: 'financeStats', en: 'Finance figures', km: 'តួលេខហិរញ្ញវត្ថុ', size: 'full', node: (fin && (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <MiniStat icon={TrendingUp} tone="text-green-600 bg-green-50" label={t('incomeYtd')} value={$(fin.ytd.income)} />
            <MiniStat icon={Receipt} tone="text-red-600 bg-red-50" label={t('expensesYtd')} value={$(fin.ytd.expenses)} />
            <MiniStat icon={HandCoins} tone="text-purple-600 bg-purple-50" label={t('outstandingLoans')} value={`${money(fin.loans.usd)}${Number(fin.loans.khr) ? ` + ${money(fin.loans.khr, 'KHR')}` : ''}`} hint={`${fin.loans.n} loans`} />
            <MiniStat icon={Wallet} tone="text-brand bg-navy-800" label={t('salaryLastPayroll')} value={fin.payroll ? $(fin.payroll.gross_usd) : '—'} hint={fin.payroll ? `${monthLabel(fin.payroll.period_month, lang)} · ${label(fin.payroll.status)}` : ''} />
          </div>
)) },
    { key: 'expenseTrend', en: 'Expense trend', km: 'និន្នាការចំណាយ', size: 'half', node: (fin && (
            <Card title={t('expenseTrend')} icon={Receipt} subtitle={currency === 'USD' ? 'USD' : 'USD → KHR'}>
              <div className="h-72">
                <ResponsiveContainer>
                  <BarChart data={expData} margin={{ top: 4, right: 4, left: 4, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke="#eef2f7" />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} tickFormatter={(v) => $(v, { compact: true })} width={56} />
                    <Tooltip cursor={{ fill: '#f8fafc' }} content={<ChartTooltip fmt={(v) => $(v)} />} />
                    <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
                    {[['salary', t('salary')], ['fuel', lang === 'km' ? 'ប្រេង' : 'Fuel'], ['maintenance', t('maintenance')], ['other', lang === 'km' ? 'ផ្សេងៗ' : 'Other']].map(([key, name], i, arr) => (
                      <Bar key={key} dataKey={key} name={name} stackId="a" fill={SERIES[i]} stroke="#fff" strokeWidth={2} maxBarSize={46} radius={i === arr.length - 1 ? [4, 4, 0, 0] : 0} animationDuration={900 + i * 200} />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
)) },
    { key: 'payrollTrend', en: 'Payroll trend', km: 'និន្នាការប្រាក់ខែ', size: 'half', node: (fin && (
            <Card title={t('payrollTrend')} icon={Wallet}>
              <div className="h-72">
                <ResponsiveContainer>
                  <AreaChart data={payData} margin={{ top: 4, right: 8, left: 4, bottom: 0 }}>
                    <defs>
                      <linearGradient id="gGross" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={SERIES[0]} stopOpacity={0.25} /><stop offset="100%" stopColor={SERIES[0]} stopOpacity={0} /></linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} stroke="#eef2f7" />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} tickFormatter={(v) => $(v, { compact: true })} width={56} />
                    <Tooltip content={<ChartTooltip fmt={(v) => $(v)} />} />
                    <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
                    <Area type="monotone" dataKey="gross" name={t('gross')} stroke={SERIES[0]} strokeWidth={2} fill="url(#gGross)" dot={{ r: 4, strokeWidth: 2, fill: '#fff' }} activeDot={{ r: 6 }} />
                    <Area type="monotone" dataKey="net" name={t('net')} stroke={SERIES[2]} strokeWidth={2} fill="transparent" dot={{ r: 4, strokeWidth: 2, fill: '#fff' }} activeDot={{ r: 6 }} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </Card>
)) },
    { key: 'customers', en: 'Customers by type', km: 'អតិថិជនតាមប្រភេទ', size: 'half', node: (can('customers') ? <CustomerTypesCard /> : null) },
    { key: 'notices', en: 'Notice board', km: 'សេចក្តីជូនដំណឹង', size: 'half', node: <NoticeBoard /> },
    { key: 'people', en: 'Birthdays & anniversaries', km: 'ថ្ងៃកំណើត និងខួប', size: 'half', node: <PeopleEvents /> },
    { key: 'quick', en: 'Quick actions', km: 'សកម្មភាពរហ័ស', size: 'third', node: (
        <Card title={t('quickActions')} icon={Activity}>
          <div className="grid grid-cols-2 gap-2.5">
            {quick.map((q, i) => (
              <motion.button key={q.k} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: i * 0.04 }} whileHover={{ y: -2 }}
                onClick={() => navigate(q.to)} className="group flex items-center gap-2.5 rounded-xl border border-slate-200 p-3 text-left text-sm font-semibold text-slate-700 transition hover:border-brand hover:bg-brand-light/60">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-navy-800 text-brand transition group-hover:rotate-6"><q.icon className="size-4" /></span>{t(q.k)}
              </motion.button>
            ))}
          </div>
        </Card>
) },
    { key: 'maintenance', en: 'Maintenance alerts', km: 'ការជូនដំណឹងថែទាំ', size: 'third', node: (d.recentTransactions && <Card title={t('maintenanceAlerts')} icon={AlertTriangle}><MaintenanceList rows={d.maintenanceAlerts} /></Card>) },
    { key: 'expiring', en: 'Expiring documents', km: 'ឯកសារជិតផុតកំណត់', size: 'third', node: (d.expiringDocuments ? (
          <Card title={t('expiringDocs')} icon={FileWarning}>
            {d.expiringDocuments.length === 0 ? <p className="py-6 text-center text-sm text-slate-500">{t('noData')}</p> : (
              <ul className="divide-y divide-slate-100">
                {d.expiringDocuments.map((x) => (
                  <li key={x.id} className="flex items-center gap-3 py-2.5">
                    <div className={cx('grid size-9 place-items-center rounded-lg', x.days_left < 0 ? 'bg-red-100 text-red-600' : x.days_left < 30 ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-500')}><FileWarning className="size-4" /></div>
                    <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold text-slate-700">{tr(x)} · {label(x.doc_type)}</div><div className="text-xs text-slate-400">{x.doc_number} · {date(x.expiry_date, lang)}</div></div>
                    <Badge tone={x.days_left < 0 ? 'red' : x.days_left < 30 ? 'amber' : 'slate'}>{x.days_left < 0 ? (lang === 'km' ? 'ផុតកំណត់' : 'Expired') : `${x.days_left} ${lang === 'km' ? 'ថ្ងៃ' : 'days'}`}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        ) : null) },
    { key: 'activity', en: 'Recent activity', km: 'សកម្មភាពថ្មីៗ', size: 'third', node: (d.recentActivities && (
          <Card title={t('recentActivity')} icon={Activity}>
            <ul className="space-y-3">
              {d.recentActivities.map((a, i) => (
                <li key={i} className="flex gap-3 text-sm">
                  <span className="mt-1.5 size-2 shrink-0 rounded-full bg-brand ring-4 ring-brand-light" />
                  <div className="min-w-0"><div className="truncate font-medium text-slate-700">{a.action.replaceAll('_', ' ').toLowerCase()} <span className="text-slate-400">· {a.table_name}</span></div>
                    <div className="text-xs text-slate-400">{a.user_email} · {ago(a.created_at, lang)}</div></div>
                </li>
              ))}
            </ul>
          </Card>
        )) },
  ];

  return (
    <div className="space-y-5">
      {/* Heading */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="grid size-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-amber-300 via-brand to-orange-500 text-navy-900 shadow-lg shadow-amber-500/30"><BarChart3 className="size-6" /></div>
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-navy-800">{t('dashboard')}</h1>
            <p className="text-sm text-slate-500">{t('welcome')}, <b className="text-navy-800">{user.name}</b>! {t('todayHappening')}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 shadow-sm">
          <CalendarDays className="size-4 text-slate-400" />{date(d.today, lang)}
        </div>
      </div>
      <Arrange id="dashboard" boxes={boxes} />
    </div>
  );
}

function MiniStat({ icon: I, tone, label, value, hint }) {
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="flex items-center gap-3 rounded-2xl glass-card p-4 shadow-sm">
      <div className={cx('grid size-11 place-items-center rounded-xl', tone)}><I className="size-5" /></div>
      <div className="min-w-0"><div className="text-xs font-medium text-slate-500">{label}</div><div className="truncate text-lg font-extrabold text-navy-800">{value}</div>{hint && <div className="truncate text-[11px] text-slate-400">{hint}</div>}</div>
    </motion.div>
  );
}

function MaintenanceList({ rows }) {
  const navigate = useNavigate();
  const { lang } = useI18n();
  if (!rows?.length) return <p className="py-6 text-center text-sm text-slate-500">✓</p>;
  return (
    <ul className="space-y-2.5">
      {rows.map((v) => {
        const pct = Math.min(100, (Number(v.hours_since) / Number(v.service_interval_hours)) * 100);
        return (
          <li key={v.id} onClick={() => navigate(`/equipment/${v.id}`)} className="group flex cursor-pointer items-center gap-3 rounded-xl p-1.5 hover:bg-slate-50">
            <EquipmentPhoto vehicle={v} className="h-11 w-14 shrink-0" rounded="rounded-lg" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2"><span className="truncate text-sm font-semibold text-slate-700">{v.code} · {v.name}</span>{v.status === 'MAINTENANCE' && <Badge status="MAINTENANCE" />}</div>
              <Progress value={pct} tone={pct >= 100 ? 'bg-red-500' : pct >= 90 ? 'bg-amber-500' : 'bg-green-500'} height="h-1.5" className="mt-1.5" />
              <div className="mt-0.5 text-[11px] text-slate-400">{num(v.hours_since)} / {v.service_interval_hours} h {v.next_date ? `· ${lang === 'km' ? 'បន្ទាប់' : 'next'} ${date(v.next_date, lang)}` : ''}</div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
