import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts';
import { motion } from 'framer-motion';
import { ArrowLeft, Pencil, Fuel, Wrench, History, Receipt, Gauge, MapPin, CalendarClock, Tag, Factory, CalendarDays, Droplets, ChevronDown, AlertTriangle, Truck } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useI18n, useEnum } from '../lib/i18n.jsx';
import { date, display, money, monthLabel, num } from '../lib/format.js';
import { useEntityModal } from '../components/CrudPage.jsx';
import { SimpleTable } from '../components/DataTable.jsx';
import { EquipmentPhoto } from '../components/brand.jsx';
import { Avatar, Badge, Button, Card, ErrorBox, Loading, Tabs, cx, useAsync } from '../components/ui.jsx';
import { Plate, ServiceRing, StatusPill } from '../components/fleet.jsx';
import { vehicleFields } from './Equipment.jsx';
import RelatedPanel from '../components/RelatedPanel.jsx';

export default function EquipmentDetail() {
  const { id } = useParams();
  const { can, currency, rate } = useAuth();
  const { t, lang } = useI18n();
  const km = lang === 'km';
  const label = useEnum();
  const navigate = useNavigate();
  const [tab, setTab] = useState('fuel');
  const [showAll, setShowAll] = useState(false);
  const limit = (list) => (showAll ? list : list.slice(0, 10));
  const v = useAsync(() => api.get(`/vehicles/${id}`), [id]);
  const h = useAsync(() => api.get(`/vehicles/${id}/history`), [id]);
  const modal = useEntityModal({ endpoint: '/vehicles', fields: vehicleFields(label, km), onSaved: () => { v.reload(); h.reload(); }, titleEdit: t('edit') });

  if (v.loading && !v.data) return <Loading rows={8} />;
  if (v.error) return <ErrorBox error={v.error} backTo="/equipment" />;
  const x = v.data;
  const hist = h.data || { fuel: [], maintenance: [], assignments: [], expenses: [], monthly: [] };
  const truck = ['DUMP_TRUCK', 'WATER_TRUCK', 'PICKUP'].includes(x.vehicle_type);

  return (
    <>
      <Link to="/equipment" className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-slate-500 hover:text-navy-800"><ArrowLeft className="size-4" />{t('vehicles')}</Link>

      {/* hero */}
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="group relative mb-5 overflow-hidden rounded-3xl shadow-xl">
        <EquipmentPhoto vehicle={x} size="lg" eager className="h-72 sm:h-[380px]" rounded="rounded-3xl" />
        <div className="absolute inset-0 rounded-3xl bg-gradient-to-t from-black/90 via-black/25 to-black/20" />
        <div className="absolute left-5 top-5 flex flex-wrap gap-2"><StatusPill status={x.status} />{x.service_due === 'Y' && <span className="inline-flex items-center gap-1 rounded-full bg-amber-400 px-2.5 py-1 text-[11px] font-bold text-navy-900"><AlertTriangle className="size-3.5" />{km ? 'ដល់ពេលថែទាំ' : 'Service due'}</span>}</div>
        {can('vehicles', 'edit') && <Button className="absolute right-5 top-5" variant="glass" icon={Pencil} onClick={() => modal.openEdit(x)}>{t('edit')}</Button>}
        <div className="absolute bottom-6 left-6 right-6 flex flex-wrap items-end justify-between gap-4 text-white">
          <div className="min-w-0">
            <div className="mb-2 flex items-center gap-2"><span className="rounded-md bg-brand px-2 py-0.5 font-mono text-xs font-extrabold text-navy-900">{x.code}</span><span className="text-sm text-white/80">{label(x.vehicle_type)}</span></div>
            <h1 className="font-display text-3xl font-extrabold drop-shadow sm:text-5xl">{x.name}</h1>
            <div className="mt-1 text-sm text-white/80">{[x.brand, x.model, x.manufacture_year].filter(Boolean).join(' · ')}</div>
          </div>
          {x.plate_no && <Plate value={x.plate_no} className="scale-125 origin-bottom-right" />}
        </div>
      </motion.div>

      {/* key numbers */}
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi i={0} icon={Gauge} tone="from-navy-600 to-navy-900 !text-brand" label={truck ? (km ? 'គីឡូម៉ែត្រ' : 'Odometer') : (km ? 'ម៉ោងម៉ាស៊ីន' : 'Engine hours')} value={truck ? `${num(x.odometer_km)} km` : `${num(x.engine_hours)} h`} />
        <Kpi i={1} icon={CalendarClock} tone="from-amber-300 to-brand !text-navy-900" label={km ? 'ថែទាំបន្ទាប់' : 'Next service'} value={x.next_service_date ? date(x.next_service_date, lang) : `${num(Math.max(0, x.service_interval_hours - x.hours_since_service))} h`} />
        <Kpi i={2} icon={Fuel} tone="from-navy-600 to-navy-900 !text-brand" label={km ? 'ចំណាយប្រេងសរុប' : 'Total fuel cost'} value={display(x.fuel_cost_usd, currency, rate)} sub={`${hist.fuel.length} ${km ? 'ដង' : 'fill-ups'}`} />
        <Kpi i={3} icon={Wrench} tone="from-navy-600 to-navy-900 !text-brand" label={km ? 'ចំណាយថែទាំសរុប' : 'Total maintenance'} value={display(x.maint_cost_usd, currency, rate)} sub={`${hist.maintenance.length} ${km ? 'ដង' : 'jobs'}`} />
      </div>

      <div className="mb-5 grid gap-5 lg:grid-cols-3">
        <Card title={km ? 'ចំណាយប្រេង ៦ខែចុងក្រោយ' : 'Fuel cost – last 6 months'} icon={Fuel} iconTone="from-amber-300 to-brand !text-navy-900" className="lg:col-span-2">
          {hist.monthly.length ? (
            <div className="h-64"><ResponsiveContainer>
              <BarChart data={hist.monthly.map((m) => ({ ...m, label: monthLabel(m.month, lang, true), cost: Number(m.cost_usd), liters: Number(m.liters) }))} margin={{ left: -10, right: 8, top: 8 }}>
                <defs><linearGradient id="fuelbar" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#fbbf24" /><stop offset="100%" stopColor="#f97316" /></linearGradient></defs>
                <CartesianGrid vertical={false} stroke="#eef2f7" />
                <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} />
                <YAxis tickLine={false} axisLine={false} fontSize={11} tickFormatter={(n) => `$${n}`} />
                <Tooltip formatter={(val, name, p) => [`${money(val)} · ${num(p.payload.liters)} L`, km ? 'ប្រេង' : 'Fuel']} cursor={{ fill: 'rgba(148,163,184,.12)' }} />
                <Bar dataKey="cost" fill="url(#fuelbar)" radius={[6, 6, 0, 0]} maxBarSize={42} />
              </BarChart>
            </ResponsiveContainer></div>
          ) : <p className="py-8 text-center text-sm text-slate-400">{t('noData')}</p>}
        </Card>
        <Card title={km ? 'ស្ថានភាពថែទាំ' : 'Service status'} icon={Wrench} iconTone="from-navy-600 to-navy-900 !text-brand">
          {truck ? (
            <div className="grid place-items-center py-6 text-center"><Truck className="mb-2 size-10 text-slate-300" /><div className="text-sm text-slate-500">{km ? 'ឡានតាមដានតាមគីឡូម៉ែត្រ' : 'Trucks are tracked by kilometres'}</div><div className="font-display mt-1 text-2xl font-extrabold text-navy-800">{num(x.odometer_km)} km</div></div>
          ) : (
            <div className="flex flex-col items-center">
              <ServiceRing used={Number(x.hours_since_service)} interval={Number(x.service_interval_hours)} label={km ? 'នៃចន្លោះថែទាំ' : 'of service interval'} sub={`${num(x.hours_since_service)} / ${x.service_interval_hours} h`} />
              <div className="mt-3 text-center text-sm text-slate-500">{km ? 'ថែទាំរៀងរាល់' : 'Serviced every'} <b className="text-navy-800">{x.service_interval_hours} h</b> · {km ? 'ចុងក្រោយនៅ' : 'last at'} <b className="text-navy-800">{num(x.last_service_hours)} h</b></div>
            </div>
          )}
        </Card>
      </div>

      <div className="mb-5 grid gap-5 lg:grid-cols-3">
        <Card title={km ? 'ព័ត៌មានលម្អិត' : 'Specifications'} icon={Tag} className="lg:col-span-2">
          <dl className="grid gap-x-6 sm:grid-cols-2">
            {[[Factory, km ? 'ម៉ាក / ម៉ូដែល' : 'Brand / model', [x.brand, x.model].filter(Boolean).join(' ') || '—'],
              [CalendarDays, km ? 'ឆ្នាំផលិត' : 'Year', x.manufacture_year || '—'],
              [Tag, km ? 'ស្លាកលេខ' : 'Plate', x.plate_no ? <Plate value={x.plate_no} /> : '—'],
              [Droplets, km ? 'ប្រភេទប្រេង' : 'Fuel', label(x.fuel_type)],
              [Receipt, km ? 'តម្លៃទិញ' : 'Purchase price', x.purchase_price != null ? `${money(x.purchase_price, x.currency)}${x.purchase_date ? ` · ${date(x.purchase_date, lang)}` : ''}` : '—'],
              [MapPin, km ? 'ទីតាំង' : 'Location', x.location || '—']].map(([I, k, v]) => (
              <div key={k} className="flex items-center justify-between gap-3 border-b border-dashed border-slate-200 py-2.5 text-sm">
                <dt className="flex items-center gap-2 text-slate-500"><I className="size-4 text-slate-400" />{k}</dt><dd className="text-right font-semibold text-navy-800">{v}</dd>
              </div>
            ))}
          </dl>
          {x.notes && <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{x.notes}</p>}
        </Card>
        <Card title={km ? 'អ្នកបើក និងគម្រោង' : 'Operator & project'} icon={MapPin}>
          <div className="space-y-3">
            <Link to={`/drivers?v=${x.id}`} className="flex items-center gap-3 rounded-2xl bg-slate-50 p-3 transition hover:bg-amber-50">
              {x.driver_name ? <Avatar name={x.driver_name} size={44} /> : <span className="grid size-11 place-items-center rounded-full bg-slate-200 text-slate-400"><Truck className="size-5" /></span>}
              <div className="min-w-0 flex-1"><div className="text-[11px] text-slate-400">{km ? 'អ្នកបើកបរ' : 'Operator'}</div><div className="truncate font-bold text-navy-800">{(km ? x.driver_name_km : x.driver_name) || x.driver_name || '—'}</div></div>
              <span className="shrink-0 text-xs font-semibold text-brand-dark">{km ? 'ចាត់ / ជំនួស →' : 'Assign / substitute →'}</span>
            </Link>
            <button disabled={!x.project_id} onClick={() => navigate(`/projects/${x.project_id}`)} className="flex w-full items-center gap-3 rounded-2xl bg-slate-50 p-3 text-left transition enabled:hover:bg-amber-50">
              <span className="grid size-11 place-items-center rounded-full bg-gradient-to-br from-amber-300 to-orange-500 text-white"><MapPin className="size-5" /></span>
              <div className="min-w-0"><div className="text-[11px] text-slate-400">{t('project')}</div><div className="line-clamp-2 font-bold text-navy-800">{x.project_name || x.location || '—'}</div></div>
            </button>
          </div>
        </Card>
      </div>

      <Tabs value={tab} onChange={setTab} tabs={[
        { value: 'fuel', label: t('fuel'), icon: Fuel, count: hist.fuel.length }, { value: 'maint', label: t('maintenance'), icon: Wrench, count: hist.maintenance.length },
        { value: 'assign', label: km ? 'ប្រវត្តិចាត់តាំង' : 'Assignments', icon: History, count: hist.assignments.length }, { value: 'exp', label: t('expenses'), icon: Receipt, count: hist.expenses.length },
      ]} />
      <Card>
        {h.loading && !h.data ? <Loading /> : tab === 'fuel' ? (
          <SimpleTable rows={limit(hist.fuel)} columns={[
            { key: 'fuel_no', label: '#', render: (r) => <span className="font-mono text-xs">{r.fuel_no}</span> }, { key: 'fuel_date', label: t('date'), render: (r) => date(r.fuel_date, lang) },
            { key: 'liters', label: 'L', align: 'right' }, { key: 'unit_price', label: km ? 'តម្លៃ/L' : 'Price/L', align: 'right', render: (r) => money(r.unit_price, r.currency) },
            { key: 'total_amount', label: t('total'), align: 'right', render: (r) => <b>{money(r.total_amount, r.currency)}</b> }, { key: 'meter_reading', label: km ? 'កុងទ័រ' : 'Meter', align: 'right' },
            { key: 'supplier', label: km ? 'អ្នកផ្គត់ផ្គង់' : 'Supplier' }, { key: 'anomaly_flag', label: '', render: (r) => r.anomaly_flag === 'Y' && <Badge tone="amber">{km ? 'ពិនិត្យ' : 'Check'}</Badge> },
          ]} />
        ) : tab === 'maint' ? (
          <SimpleTable rows={limit(hist.maintenance)} columns={[
            { key: 'maint_no', label: '#', render: (r) => <span className="font-mono text-xs">{r.maint_no}</span> }, { key: 'maint_date', label: t('date'), render: (r) => date(r.maint_date, lang) },
            { key: 'maint_type', label: km ? 'ប្រភេទ' : 'Type', render: (r) => label(r.maint_type) }, { key: 'description', label: t('description'), render: (r) => <span className="line-clamp-1 max-w-xs text-xs">{r.description}</span> },
            { key: 'provider', label: km ? 'ជាង' : 'Provider' }, { key: 'downtime_days', label: km ? 'ថ្ងៃឈប់' : 'Downtime', align: 'right' },
            { key: 'total_cost', label: t('total'), align: 'right', render: (r) => <b>{money(r.total_cost, r.currency)}</b> }, { key: 'status', label: t('status'), render: (r) => <Badge status={r.status} /> },
          ]} />
        ) : tab === 'assign' ? (
          <SimpleTable rows={hist.assignments} columns={[
            { key: 'start_date', label: km ? 'ចាប់ពី' : 'From', render: (r) => date(r.start_date, lang) }, { key: 'end_date', label: km ? 'ដល់' : 'To', render: (r) => r.end_date ? date(r.end_date, lang) : <Badge status="ACTIVE" /> },
            { key: 'driver_name', label: km ? 'អ្នកបើកបរ' : 'Operator', render: (r) => (km ? r.driver_name_km : r.driver_name) || r.driver_name },
            { key: 'holder_role', label: km ? 'តួនាទី' : 'Role', render: (r) => r.holder_role && <Badge tone={r.holder_role === 'SUBSTITUTE' ? 'amber' : 'blue'} dot={false}>{label(r.holder_role)}</Badge> },
            { key: 'status', label: t('status'), render: (r) => r.status && <Badge status={r.status} /> }, { key: 'reason', label: km ? 'មូលហេតុ' : 'Reason', render: (r) => <span className="line-clamp-1 max-w-xs text-xs">{r.reason}</span> },
            { key: 'project_name', label: t('project') }, { key: 'assigned_by_name', label: km ? 'ចាត់ដោយ' : 'Assigned by' },
          ]} />
        ) : (
          <SimpleTable rows={limit(hist.expenses)} columns={[
            { key: 'txn_no', label: '#', render: (r) => <span className="font-mono text-xs">{r.txn_no}</span> }, { key: 'txn_date', label: t('date'), render: (r) => date(r.txn_date, lang) },
            { key: 'description', label: t('description') }, { key: 'amount', label: t('amount'), align: 'right', render: (r) => <b>{money(r.amount, r.currency)}</b> }, { key: 'status', label: t('status'), render: (r) => <Badge status={r.status} /> },
          ]} />
        )}
        {(() => { const n = { fuel: hist.fuel, maint: hist.maintenance, exp: hist.expenses }[tab]?.length || 0; return n > 10 && (
          <button onClick={() => setShowAll(!showAll)} className="mt-3 flex w-full items-center justify-center gap-1 rounded-xl border border-dashed border-slate-300 py-2 text-sm font-semibold text-slate-500 hover:bg-slate-50">
            {showAll ? (km ? 'បង្ហាញតិច' : 'Show less') : (km ? `បង្ហាញទាំងអស់ (${n})` : `Show all ${n}`)}<ChevronDown className={cx('size-4 transition', showAll && 'rotate-180')} />
          </button>); })()}
      </Card>
      {modal.modal}
      <div className="mt-5"><RelatedPanel table="vehicles" id={id} /></div>
    </>
  );
}

function Kpi({ icon: Icon, label, value, sub, tone, i = 0 }) {
  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 * i }} whileHover={{ y: -3 }}
      className="flex items-center gap-3 rounded-2xl glass-card p-4 shadow-sm">
      <div className={`grid size-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br text-white shadow ${tone}`}><Icon className="size-5" /></div>
      <div className="min-w-0">
        <div className="truncate text-xs font-semibold text-slate-500">{label}</div>
        <div className="font-display truncate text-lg font-extrabold text-navy-800">{value}</div>
        {sub && <div className="text-[11px] text-slate-400">{sub}</div>}
      </div>
    </motion.div>
  );
}
