import { lazy, Suspense, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip, LineChart, Line, XAxis, YAxis, CartesianGrid, BarChart, Bar } from 'recharts';
import { ArrowLeft, Pencil, MapPin, Users, Truck, TrendingUp, PieChart as PieIcon, UserPlus, UserMinus, Wallet, Clock, CircleDollarSign, Route } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useI18n, useEnum } from '../lib/i18n.jsx';
import { D, date, display, money, monthLabel, num, todayKH } from '../lib/format.js';
import { empOpts } from '../lib/options.js';
import { useEntityModal } from '../components/CrudPage.jsx';
import { SimpleTable } from '../components/DataTable.jsx';
import { EquipmentPhoto } from '../components/brand.jsx';
import { Avatar, Badge, Button, Card, ConfirmDialog, ErrorBox, Field, Input, Loading, Modal, Progress, Select, Textarea, useAsync, useToast } from '../components/ui.jsx';
import { projectCover, projectFields } from './Projects.jsx';
import RelatedPanel from '../components/RelatedPanel.jsx';

const ProjectMap = lazy(() => import('../components/map/ProjectMap.jsx'));

export default function ProjectDetail() {
  const { id } = useParams();
  const { can, user, lookups, currency, rate } = useAuth();
  const { t, lang } = useI18n();
  const km = lang === 'km';
  const label = useEnum();
  const toast = useToast();
  const navigate = useNavigate();
  const { data, error, loading, reload } = useAsync(() => api.get(`/projects/${id}/summary`), [id]);
  const modal = useEntityModal({ endpoint: '/projects', fields: projectFields(km, label, !!user.ownOnly), onSaved: reload, titleEdit: t('edit') });
  const [assign, setAssign] = useState(null);
  const [unassign, setUnassign] = useState(null);
  const [prog, setProg] = useState(null);

  if (loading && !data) return <Loading rows={8} />;
  if (error) return <ErrorBox error={error} onRetry={reload} backTo="/projects" />;
  const p = data.project;
  const editable = can('projects', 'edit');
  const budgetUsd = p.currency === 'KHR' ? D(p.budget).div(rate) : D(p.budget);
  const remaining = budgetUsd.minus(p.spent_usd);
  const usedPct = budgetUsd.gt(0) ? D(p.spent_usd).div(budgetUsd).mul(100).toNumber() : 0;
  const save = async (fn, ok) => { try { await fn(); toast.success(ok); reload(); } catch (e) { toast.error(e); throw e; } };

  return (
    <>
      <Link to="/projects" className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-slate-500 hover:text-navy-800"><ArrowLeft className="size-4" />{t('projects')}</Link>
      <div className="relative mb-5 overflow-hidden rounded-3xl shadow-lg">
        <img src={projectCover(p)} alt="" className="h-64 w-full object-cover sm:h-72" />
        <div className="absolute inset-0 bg-gradient-to-r from-navy-950/95 via-navy-900/70 to-navy-900/10" />
        <div className="road-stripe absolute inset-x-0 bottom-0 h-1.5" />
        <div className="absolute inset-0 flex flex-col justify-end p-6 text-white sm:p-8">
          <div className="mb-2 flex gap-2"><Badge status={p.status} className="bg-white/95" /><span className="font-mono text-sm text-amber-300">{p.code}</span></div>
          <h1 className="max-w-2xl text-2xl font-extrabold sm:text-3xl">{km && p.name_km ? p.name_km : p.name}</h1>
          {km && p.name_km && <div className="text-sm text-slate-300">{p.name}</div>}
          <div className="mt-2 flex flex-wrap gap-4 text-sm text-slate-200">
            <span className="flex items-center gap-1"><MapPin className="size-4" />{[p.location, p.province].filter(Boolean).join(', ') || '—'}</span>
            {p.road_length_km && <span className="flex items-center gap-1"><Route className="size-4" />{num(p.road_length_km, 1)} km</span>}
            {p.client && <span>{km ? 'ម្ចាស់' : 'Client'}: {p.client}</span>}
            <span>{date(p.start_date, lang)} → {date(p.actual_end_date || p.expected_end_date, lang)}</span>
          </div>
        </div>
        <div className="absolute right-4 top-4 flex gap-2">
          {editable && <Button variant="outline" icon={TrendingUp} onClick={() => setProg({ progress: String(Number(p.progress)), report_date: todayKH(), note: '' })}>{km ? 'កត់វឌ្ឍនភាព' : 'Update progress'}</Button>}
          {editable && <Button variant="outline" icon={Pencil} onClick={() => modal.openEdit(p)}>{t('edit')}</Button>}
        </div>
      </div>

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi icon={TrendingUp} tone="from-amber-300 to-brand !text-navy-900" label={t('projectProgress')} value={`${Number(p.progress)}%`} sub={`${t('plan')} ${Number(p.planned_progress)}%`} bar={Number(p.progress)} />
        <Kpi icon={Wallet} tone="from-navy-600 to-navy-900 !text-brand" label={km ? 'ថវិកាបានប្រើ' : 'Budget spent'} value={display(p.spent_usd, currency, rate)} sub={`${Math.round(usedPct)}% · ${km ? 'នៅសល់' : 'left'} ${display(remaining.toNumber(), currency, rate)}`} bar={usedPct} barTone={usedPct > 90 ? 'bg-bad' : 'bg-blue-500'} />
        <Kpi icon={CircleDollarSign} tone="from-navy-600 to-navy-900 !text-brand" label={km ? 'ចំណូលទទួលបាន' : 'Income received'} value={display(p.income_usd, currency, rate)} sub={`${km ? 'កំពុងរង់ចាំ' : 'Pending expenses'} ${display(p.pending_usd, currency, rate)}`} />
        <Kpi icon={Clock} tone="from-navy-600 to-navy-900 !text-brand" label={km ? 'ថ្ងៃ-កម្លាំងពលកម្ម' : 'Man-days on site'} value={num(data.attendance?.days)} sub={`${num(data.attendance?.hours)} h`} />
      </div>

      <div className="mb-5 grid gap-5 xl:grid-cols-3">
        <Suspense fallback={<Card className="xl:col-span-2"><Loading rows={6} /></Card>}>
          <ProjectMap project={p} sites={data.sites || []} canEdit={can('projects', 'map')} onChanged={reload} />
        </Suspense>
        <Card title={km ? 'ចំណាយតាមប្រភេទ' : 'Spending by category'} icon={PieIcon}>
          {data.byCategory.length ? (
            <>
              <div className="h-48"><ResponsiveContainer><PieChart>
                <Pie data={data.byCategory.map((c) => ({ ...c, total: Number(c.total) }))} dataKey="total" nameKey="name_en" innerRadius={50} outerRadius={80} paddingAngle={2} stroke="#fff" strokeWidth={2}>
                  {data.byCategory.map((c, i) => <Cell key={c.code} fill={c.color || ['#2563eb', '#f59e0b', '#0d9488', '#9333ea'][i % 4]} />)}
                </Pie>
                <Tooltip formatter={(v) => money(v)} />
              </PieChart></ResponsiveContainer></div>
              <ul className="mt-2 space-y-1.5 text-xs">
                {data.byCategory.map((c, i) => (
                  <li key={c.code} className="flex items-center gap-2"><span className="size-2.5 rounded-sm" style={{ background: c.color || ['#2563eb', '#f59e0b', '#0d9488', '#9333ea'][i % 4] }} />
                    <span className="flex-1 text-slate-600">{km ? c.name_km : c.name_en}</span><b className="tabular-nums text-slate-800">{money(c.total)}</b></li>
                ))}
              </ul>
            </>
          ) : <p className="py-10 text-center text-sm text-slate-400">{t('noData')}</p>}
        </Card>
      </div>

      <div className="mb-5 grid gap-5 xl:grid-cols-2">
        <Card title={km ? 'វឌ្ឍនភាពតាមពេលវេលា' : 'Progress over time'} icon={TrendingUp}>
          {data.progress.length ? (
            <div className="h-56"><ResponsiveContainer><LineChart data={data.progress.map((r) => ({ ...r, progress: Number(r.progress) }))} margin={{ left: -20, right: 10 }}>
              <CartesianGrid vertical={false} stroke="#eef2f7" />
              <XAxis dataKey="report_date" tickFormatter={(d) => date(d, lang).split(' ').slice(0, 2).join(' ')} tickLine={false} axisLine={false} fontSize={11} />
              <YAxis domain={[0, 100]} tickLine={false} axisLine={false} fontSize={11} unit="%" />
              <Tooltip labelFormatter={(d) => date(d, lang)} formatter={(v, n, x) => [`${v}%`, x.payload.note || t('actual')]} />
              <Line type="monotone" dataKey="progress" stroke="#f59e0b" strokeWidth={2} dot={{ r: 4, fill: '#f59e0b', stroke: '#fff', strokeWidth: 2 }} activeDot={{ r: 6 }} />
            </LineChart></ResponsiveContainer></div>
          ) : <p className="py-10 text-center text-sm text-slate-400">{t('noData')}</p>}
        </Card>
        <Card title={km ? 'ចំណាយប្រចាំខែ' : 'Monthly spending'} icon={Wallet}>
          {data.monthly.length ? (
            <div className="h-56"><ResponsiveContainer><BarChart data={data.monthly.map((m) => ({ label: monthLabel(m.month, lang, true), expense: Number(m.expense) }))} margin={{ left: -10, right: 10 }}>
              <CartesianGrid vertical={false} stroke="#eef2f7" />
              <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={11} />
              <YAxis tickLine={false} axisLine={false} fontSize={11} tickFormatter={(n) => money(n, 'USD', { compact: true })} />
              <Tooltip formatter={(v) => [money(v), t('expenses')]} cursor={{ fill: '#f1f5f9' }} />
              <Bar dataKey="expense" fill="#2563eb" radius={[4, 4, 0, 0]} maxBarSize={40} />
            </BarChart></ResponsiveContainer></div>
          ) : <p className="py-10 text-center text-sm text-slate-400">{t('noData')}</p>}
        </Card>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card title={`${km ? 'ក្រុមការងារ' : 'Site team'} (${data.team.length})`} icon={Users}
          action={editable && <Button size="sm" icon={UserPlus} onClick={() => setAssign({ employee_id: '', site_role: '', start_date: todayKH() })}>{t('add')}</Button>}>
          <ul className="divide-y divide-slate-100">
            {data.team.map((m) => (
              <li key={m.id} className="flex items-center gap-3 py-2.5">
                <Avatar name={m.name_en} src={m.photo_url} size={36} />
                <button className="min-w-0 flex-1 text-left" onClick={() => navigate(`/employees/${m.employee_id}`)}>
                  <div className="truncate text-sm font-semibold text-slate-800 hover:underline">{km ? m.name_km : m.name_en}</div>
                  <div className="text-xs text-slate-500">{m.site_role || m.position_name} · {km ? 'ចាប់ពី' : 'since'} {date(m.start_date, lang)}</div>
                </button>
                {editable && <Button size="sm" variant="ghost" icon={UserMinus} className="text-red-500" onClick={() => setUnassign(m)} aria-label="Remove" />}
              </li>
            ))}
            {!data.team.length && <li className="py-6 text-center text-sm text-slate-400">{t('noData')}</li>}
          </ul>
        </Card>
        <Card title={`${t('equipment')} (${data.equipment.length})`} icon={Truck}>
          <div className="grid gap-3 sm:grid-cols-2">
            {data.equipment.map((v) => (
              <button key={v.id} onClick={() => navigate(`/equipment/${v.id}`)} className="group flex items-center gap-3 rounded-xl border border-slate-100 p-2 text-left transition hover:border-brand hover:shadow">
                <EquipmentPhoto vehicle={v} className="h-14 w-20 shrink-0" rounded="rounded-lg" />
                <div className="min-w-0"><div className="truncate text-sm font-semibold">{v.name}</div><div className="text-[11px] text-slate-500">{v.code} · {v.driver_name || '—'}</div><Badge status={v.status} className="mt-0.5" /></div>
              </button>
            ))}
            {!data.equipment.length && <p className="col-span-2 py-6 text-center text-sm text-slate-400">{t('noData')}</p>}
          </div>
        </Card>
        {data.income.length > 0 && (
          <Card title={t('income')} icon={CircleDollarSign} className="xl:col-span-2">
            <SimpleTable rows={data.income} columns={[
              { key: 'income_no', label: '#', render: (r) => <span className="font-mono text-xs">{r.income_no}</span> }, { key: 'income_date', label: t('date'), render: (r) => date(r.income_date, lang) },
              { key: 'description', label: t('description') }, { key: 'amount', label: t('amount'), align: 'right', render: (r) => <b>{money(r.amount, r.currency)}</b> }, { key: 'status', label: t('status'), render: (r) => <Badge status={r.status} /> },
            ]} />
          </Card>
        )}
      </div>

      {modal.modal}
      <Modal open={!!assign} onClose={() => setAssign(null)} size="sm" title={km ? 'ចាត់បុគ្គលិកទៅគម្រោង' : 'Assign employee'}
        footer={<><Button variant="outline" onClick={() => setAssign(null)}>{t('cancel')}</Button>
          <Button disabled={!assign?.employee_id} onClick={() => save(() => api.post(`/projects/${id}/assign`, { ...assign, site_role: assign.site_role || null }), 'Assigned').then(() => setAssign(null)).catch(() => {})}>{t('save')}</Button></>}>
        {assign && <div className="space-y-3">
          <Field label={t('employee')} required><Select value={assign.employee_id} placeholder="—" onChange={(e) => setAssign((s) => ({ ...s, employee_id: e.target.value }))}
            options={empOpts(lookups || {}).filter((o) => !data.team.some((m) => m.employee_id === o.value))} /></Field>
          <Field label={km ? 'តួនាទីនៅការដ្ឋាន' : 'Site role'}><Input value={assign.site_role} onChange={(e) => setAssign((s) => ({ ...s, site_role: e.target.value }))} placeholder="e.g. Excavator operator" /></Field>
          <Field label={km ? 'ចាប់ពីថ្ងៃ' : 'Start date'} required><Input type="date" value={assign.start_date} onChange={(e) => setAssign((s) => ({ ...s, start_date: e.target.value }))} /></Field>
        </div>}
      </Modal>
      <ConfirmDialog open={!!unassign} onClose={() => setUnassign(null)} tone="danger" title={km ? 'ដកចេញពីគម្រោង' : 'Remove from project'}
        message={`${unassign?.name_en} — ${km ? 'ប្រវត្តិនឹងត្រូវរក្សាទុក' : 'the assignment ends today; history is kept.'}`}
        onConfirm={() => save(() => api.post(`/projects/${id}/unassign/${unassign.id}`), 'Removed')} />
      <Modal open={!!prog} onClose={() => setProg(null)} size="sm" title={km ? 'កត់វឌ្ឍនភាព' : 'Progress report'}
        footer={<><Button variant="outline" onClick={() => setProg(null)}>{t('cancel')}</Button>
          <Button onClick={() => save(() => api.post(`/projects/${id}/progress`, { ...prog, progress: Number(prog.progress), note: prog.note || null }), 'Saved').then(() => setProg(null)).catch(() => {})}>{t('save')}</Button></>}>
        {prog && <div className="space-y-3">
          <Field label={`${t('projectProgress')}: ${prog.progress}%`}><input type="range" min="0" max="100" value={prog.progress} onChange={(e) => setProg((s) => ({ ...s, progress: e.target.value }))} className="w-full accent-amber-500" /></Field>
          <Progress value={Number(prog.progress)} />
          <Field label={t('date')}><Input type="date" value={prog.report_date} onChange={(e) => setProg((s) => ({ ...s, report_date: e.target.value }))} /></Field>
          <Field label="Note"><Textarea value={prog.note} onChange={(e) => setProg((s) => ({ ...s, note: e.target.value }))} placeholder={km ? 'ឧ. ចាក់បេតុងបានចប់ 2.5 គ.ម' : 'e.g. DBST second layer completed km 12–14.5'} /></Field>
        </div>}
      </Modal>
      <div className="mt-5"><RelatedPanel table="projects" id={id} /></div>
    </>
  );
}

function Kpi({ icon: Icon, tone, label, value, sub, bar, barTone = 'bg-brand' }) {
  return (
    <Card className="!p-4">
      <div className="flex items-center gap-3">
        <div className={`grid size-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-white shadow ${tone}`}><Icon className="size-5" /></div>
        <div className="min-w-0"><div className="truncate text-xs font-semibold text-slate-500">{label}</div><div className="truncate text-xl font-extrabold text-navy-800">{value}</div></div>
      </div>
      {bar != null && <Progress value={bar} tone={barTone} className="mt-3" height="h-1.5" />}
      {sub && <div className="mt-1.5 truncate text-[11px] text-slate-500">{sub}</div>}
    </Card>
  );
}
