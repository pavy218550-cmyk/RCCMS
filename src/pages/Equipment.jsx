import { useDeferredValue, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Arrange } from '../components/Arrange.jsx';
import { motion } from 'framer-motion';
import Slideshow from '../components/Slideshow.jsx';
import { Truck, Plus, Search, Wrench, MapPin, Gauge, AlertTriangle, Fuel, LayoutGrid, List, ChevronRight, Activity } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useI18n, useEnum } from '../lib/i18n.jsx';
import { display, num } from '../lib/format.js';
import { activePrjOpts, enumOpts, CURRENCIES } from '../lib/options.js';
import { useEntityModal } from '../components/CrudPage.jsx';
import { EquipmentPhoto, equipmentPhoto } from '../components/brand.jsx';
import { Plate, StatusPill } from '../components/fleet.jsx';
import { Avatar, Button, Card, Empty, ErrorBox, Input, Loading, PageHeader, Progress, Select, cx, useAsync } from '../components/ui.jsx';

export const VEHICLE_TYPES = ['EXCAVATOR', 'BULLDOZER', 'MOTOR_GRADER', 'ROAD_ROLLER', 'ASPHALT_PAVER', 'DUMP_TRUCK', 'WATER_TRUCK', 'PICKUP', 'WHEEL_LOADER', 'BACKHOE', 'CAR', 'CONCRETE_MIXER', 'CRANE_TRUCK', 'OTHER'];
export const VEHICLE_STATUS = ['AVAILABLE', 'IN_USE', 'MAINTENANCE', 'OUT_OF_SERVICE', 'RETIRED'];
const TRUCKS = ['DUMP_TRUCK', 'WATER_TRUCK', 'PICKUP'];

export function vehicleFields(label, km) {
  return [
    { name: 'name', label: km ? 'ឈ្មោះ' : 'Name', required: true, span: 2 },
    { name: 'vehicle_type', label: km ? 'ប្រភេទ' : 'Type', type: 'select', required: true, options: enumOpts(VEHICLE_TYPES, label) },
    { name: 'status', label: km ? 'ស្ថានភាព' : 'Status', type: 'select', required: true, options: enumOpts(VEHICLE_STATUS, label) },
    { name: 'brand', label: km ? 'ម៉ាក' : 'Brand' }, { name: 'model', label: km ? 'ម៉ូដែល' : 'Model' },
    { name: 'plate_no', label: km ? 'ស្លាកលេខ' : 'Plate no.' }, { name: 'manufacture_year', label: km ? 'ឆ្នាំផលិត' : 'Year', type: 'number', min: 1970 },
    // Drivers are handed vehicles on the Drivers page, where double-booking is blocked.
    { name: 'driver_note', type: 'custom', readOnly: true, label: km ? 'អ្នកបើកបរ' : 'Driver / operator',
      render: () => <Link to="/drivers" className="input flex items-center text-sm text-slate-500 hover:text-brand-dark">{km ? 'ចាត់អ្នកបើកនៅទំព័រ «អ្នកបើកបរ និងឡាន» →' : 'Assign on the Drivers & vehicles page →'}</Link> },
    { name: 'project_id', label: km ? 'គម្រោង' : 'Assigned project', type: 'select', optionsFrom: activePrjOpts },
    { name: 'location', label: km ? 'ទីតាំង' : 'Location', span: 2 },
    { name: 'engine_hours', label: km ? 'ម៉ោងម៉ាស៊ីន' : 'Engine hours', type: 'number' },
    { name: 'odometer_km', label: km ? 'គីឡូម៉ែត្រ' : 'Odometer (km)', type: 'number' },
    { name: 'service_interval_hours', label: km ? 'ថែទាំរៀងរាល់ (ម៉ោង)' : 'Service interval (h)', type: 'number', min: 10 },
    { name: 'last_service_hours', label: km ? 'ម៉ោងថែទាំចុងក្រោយ' : 'Hours at last service', type: 'number' },
    { name: 'fuel_type', label: km ? 'ប្រេង' : 'Fuel', type: 'select', required: true, options: enumOpts(['DIESEL', 'GASOLINE'], label) },
    { name: 'purchase_date', label: km ? 'ថ្ងៃទិញ' : 'Purchase date', type: 'date' },
    { name: 'purchase_price', label: km ? 'តម្លៃទិញ' : 'Purchase price', type: 'money' },
    { name: 'currency', label: km ? 'រូបិយប័ណ្ណ' : 'Currency', type: 'select', required: true, options: CURRENCIES },
    { name: 'photo_url', label: km ? 'រូបថត (URL)' : 'Photo URL', span: 2, hint: km ? 'ទទេ = រូបតាមប្រភេទ' : 'Leave blank to use the standard photo for the type' },
    { name: 'notes', label: km ? 'កំណត់ចំណាំ' : 'Notes', type: 'textarea', span: 2 },
  ];
}

export default function Equipment() {
  const { can, currency, rate } = useAuth();
  const { t, lang } = useI18n();
  const km = lang === 'km';
  const label = useEnum();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState('code');
  const [view, setView] = useState(() => localStorage.getItem('rccms.fleetView') || 'grid');
  const setViewSaved = (v) => { setView(v); localStorage.setItem('rccms.fleetView', v); };
  const { data, error, loading, reload } = useAsync(() => api.get('/vehicles', { all: '1' }), []);
  const fields = vehicleFields(label, km);
  const modal = useEntityModal({ endpoint: '/vehicles', fields, onSaved: reload, titleNew: km ? 'បន្ថែមគ្រឿងចក្រ' : 'Add equipment', titleEdit: t('edit'),
    defaults: { status: 'AVAILABLE', fuel_type: 'DIESEL', currency: 'USD', service_interval_hours: '250', engine_hours: '0', last_service_hours: '0', odometer_km: '0' } });

  const all = useMemo(() => data?.rows || [], [data]);
  const dq = useDeferredValue(q); // typing stays smooth while the list filters
  const servicePct = (v) => (Number(v.service_interval_hours) ? (Number(v.hours_since_service) / Number(v.service_interval_hours)) * 100 : 0);
  const rows = useMemo(() => {
    const out = all.filter((v) => (!type || v.vehicle_type === type) && (!status || v.status === status)
      && (!dq || `${v.code} ${v.name} ${v.brand} ${v.model} ${v.plate_no} ${v.driver_name} ${v.driver_name_km} ${v.project_name}`.toLowerCase().includes(dq.toLowerCase())));
    const by = {
      code: (a, b) => String(a.code).localeCompare(String(b.code)),
      name: (a, b) => String(a.name).localeCompare(String(b.name)),
      service: (a, b) => servicePct(b) - servicePct(a),
      fuel: (a, b) => Number(b.fuel_cost_usd || 0) - Number(a.fuel_cost_usd || 0),
    };
    return out.sort(by[sort] || by.code);
  }, [all, dq, type, status, sort]);
  const counts = useMemo(() => Object.fromEntries(VEHICLE_STATUS.map((s) => [s, all.filter((v) => v.status === s).length])), [all]);
  const types = useMemo(() => VEHICLE_TYPES.map((tp) => [tp, all.filter((v) => v.vehicle_type === tp).length]).filter(([, n]) => n), [all]);
  const due = all.filter((v) => v.service_due === 'Y').length;
  const active = all.filter((v) => v.status !== 'RETIRED').length;
  const inUsePct = active ? Math.round((counts.IN_USE / active) * 100) : 0;

  return (
    <>
      <PageHeader icon={Truck} title={t('vehicles')} subtitle={km ? 'គ្រឿងចក្រធុនធ្ងន់ ឡានដឹក និងយានយន្តក្រុមហ៊ុន' : 'Heavy machinery, trucks and company vehicles'}
        actions={can('vehicles', 'edit') && <Button icon={Plus} onClick={() => modal.openNew()}>{km ? 'បន្ថែមគ្រឿងចក្រ' : 'Add equipment'}</Button>} />

      <Arrange id="equipment" boxes={[
      { key: 'photos', en: 'Fleet photos', km: 'រូបភាពកងយានយន្ត', node: <Slideshow lang={lang} className="h-56 sm:h-72" interval={3800} captions={false}>
        {data && (
          <div className="pointer-events-none flex h-full flex-col justify-end p-5 sm:p-7">
            <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }} className="max-w-xl">
              <div className="font-display text-2xl font-extrabold text-white drop-shadow sm:text-4xl">{km ? 'កងយានយន្តរបស់យើង' : 'Our fleet'}</div>
              <div className="mt-3 flex flex-wrap gap-2">
                {[[Truck, `${active} ${km ? 'គ្រឿង' : 'units'}`], [Activity, `${inUsePct}% ${km ? 'កំពុងប្រើ' : 'in use'}`], [Wrench, `${due} ${km ? 'ដល់ពេលថែទាំ' : 'service due'}`]].map(([I, txt]) => (
                  <span key={txt} className="inline-flex items-center gap-1.5 rounded-full bg-black/45 px-3 py-1.5 text-sm font-semibold text-white ring-1 ring-white/20 backdrop-blur-md"><I className="size-4 text-brand" />{txt}</span>
                ))}
              </div>
            </motion.div>
          </div>
        )}
      </Slideshow> },
      { key: 'status', en: 'Status counts', km: 'ចំនួនតាមស្ថានភាព', node: <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[['AVAILABLE', 'from-green-500 to-emerald-600', Truck], ['IN_USE', 'from-navy-600 to-navy-900', Activity], ['MAINTENANCE', 'from-amber-400 to-orange-500', Wrench], ['OUT_OF_SERVICE', 'from-rose-500 to-red-600', AlertTriangle]].map(([s, g, I], i) => (
          <motion.button key={s} onClick={() => setStatus(status === s ? '' : s)} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }} whileHover={{ y: -3 }}
            className={cx('glass-card rounded-2xl p-4 text-left transition', status === s && 'ring-2 ring-brand')}>
            <div className="flex items-center gap-3">
              <div className={`${s === 'IN_USE' ? 'icon-tile ' : ''}grid size-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-white shadow ${g}`}><I className="size-5" /></div>
              <div className="min-w-0"><div className="font-display text-2xl font-extrabold text-navy-800">{counts[s] || 0}</div><div className="truncate text-xs text-slate-500">{label(s)}</div></div>
            </div>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100"><motion.div className={`h-full rounded-full bg-gradient-to-r ${g}`} initial={{ width: 0 }} animate={{ width: `${active ? ((counts[s] || 0) / active) * 100 : 0}%` }} transition={{ duration: 0.9, delay: 0.2 }} /></div>
          </motion.button>
        ))}
      </div> },
      { key: 'list', en: 'Machines', km: 'បញ្ជីគ្រឿងចក្រ', node: <div>
      {/* type chips with a photo of each kind of machine */}
      <div className="no-scrollbar -mx-1 mb-4 flex gap-2 overflow-x-auto px-1 pb-1">
        {[['', all.length], ...types].map(([tp, n]) => (
          <button key={tp || 'all'} onClick={() => setType(tp)}
            className={cx('flex shrink-0 items-center gap-2 rounded-full border py-1 pl-1 pr-3.5 text-sm font-semibold transition',
              type === tp ? 'border-transparent bg-navy-800 text-white shadow-lg ring-2 ring-brand' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300')}>
            {tp ? <img src={equipmentPhoto({ vehicle_type: tp })} alt="" loading="lazy" decoding="async" className="size-8 rounded-full object-cover" /> : <span className="grid size-8 place-items-center rounded-full bg-brand text-navy-900"><Truck className="size-4" /></span>}
            {tp ? label(tp) : (km ? 'ទាំងអស់' : 'All')}
            <span className={cx('rounded-full px-1.5 text-[11px]', type === tp ? 'bg-white/20' : 'bg-slate-100 text-slate-500')}>{n}</span>
          </button>
        ))}
      </div>

      <Card className="mb-5 !p-3">
        <div className="flex flex-wrap gap-2">
          <div className="relative min-w-[200px] flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" /><Input className="pl-9" placeholder={km ? 'ស្វែងរកឈ្មោះ ស្លាកលេខ អ្នកបើក គម្រោង…' : 'Search name, plate, operator, project…'} value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <Select className="w-40" placeholder={t('all')} value={status} onChange={(e) => setStatus(e.target.value)} options={enumOpts(VEHICLE_STATUS, label)} />
          <Select className="w-44" value={sort} onChange={(e) => setSort(e.target.value)} options={[
            { value: 'code', label: km ? 'តម្រៀប៖ លេខកូដ' : 'Sort: code' }, { value: 'name', label: km ? 'តម្រៀប៖ ឈ្មោះ' : 'Sort: name' },
            { value: 'service', label: km ? 'តម្រៀប៖ ជិតថែទាំ' : 'Sort: service soonest' }, { value: 'fuel', label: km ? 'តម្រៀប៖ ប្រេងច្រើន' : 'Sort: fuel cost' }]} />
          <div className="flex rounded-lg border border-slate-200 bg-white p-0.5">
            <button onClick={() => setViewSaved('grid')} className={cx('rounded-md p-2', view === 'grid' ? 'bg-navy-800 text-white' : 'text-slate-500')} aria-label="Grid"><LayoutGrid className="size-4" /></button>
            <button onClick={() => setViewSaved('list')} className={cx('rounded-md p-2', view === 'list' ? 'bg-navy-800 text-white' : 'text-slate-500')} aria-label="List"><List className="size-4" /></button>
          </div>
        </div>
      </Card>

      {error && <ErrorBox error={error} onRetry={reload} />}
      {loading && !data ? <Loading rows={6} /> : !rows.length ? <Card><Empty icon={Truck} /></Card> : view === 'list' ? (
        <Card padded={false} className="divide-y divide-slate-100 overflow-hidden">
          {rows.map((v, i) => {
            const truck = TRUCKS.includes(v.vehicle_type);
            const pct = servicePct(v);
            return (
              <button key={v.id} onClick={() => navigate(`/equipment/${v.id}`)} style={{ animationDelay: `${Math.min(i, 10) * 25}ms` }}
                className="fleet-in group flex w-full items-center gap-4 p-3 text-left transition-colors hover:bg-slate-50 sm:px-5">
                <EquipmentPhoto vehicle={v} className="h-16 w-24 shrink-0" rounded="rounded-xl" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2"><span className="font-mono text-xs font-bold text-amber-600">{v.code}</span><span className="truncate font-bold text-navy-800">{v.name}</span>{v.service_due === 'Y' && <AlertTriangle className="size-4 text-amber-500" />}</div>
                  <div className="truncate text-xs text-slate-500">{label(v.vehicle_type)} · {v.project_name || v.location || '—'}</div>
                </div>
                <div className="hidden w-40 md:block">{!truck && <><div className="mb-1 flex justify-between text-[10px] text-slate-400"><span>{km ? 'ថែទាំ' : 'Service'}</span><span>{Math.round(pct)}%</span></div><Progress value={pct} height="h-1.5" tone={pct >= 90 ? 'bg-bad' : pct >= 70 ? 'bg-brand' : 'bg-ok'} /></>}</div>
                <div className="hidden w-28 text-right text-sm font-semibold text-slate-700 sm:block">{truck ? `${num(v.odometer_km)} km` : `${num(v.engine_hours)} h`}</div>
                <div className="hidden lg:block"><Plate value={v.plate_no} /></div>
                <span className={cx('size-2.5 shrink-0 rounded-full', { AVAILABLE: 'bg-green-500', IN_USE: 'bg-navy-600', MAINTENANCE: 'bg-amber-400', OUT_OF_SERVICE: 'bg-red-500' }[v.status] || 'bg-slate-400')} title={label(v.status)} />
                <ChevronRight className="size-4 shrink-0 text-slate-300 transition group-hover:translate-x-1 group-hover:text-slate-500" />
              </button>
            );
          })}
        </Card>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {rows.map((v, i) => {
              const truck = TRUCKS.includes(v.vehicle_type);
              const pct = servicePct(v);
              const left = Math.max(0, Number(v.service_interval_hours) - Number(v.hours_since_service));
              return (
                <div key={v.id} onClick={() => navigate(`/equipment/${v.id}`)} style={{ animationDelay: `${Math.min(i, 8) * 35}ms` }}
                  role="link" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && navigate(`/equipment/${v.id}`)}
                  className="fleet-card fleet-in group cursor-pointer overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-sm transition duration-200 hover:-translate-y-1.5 hover:shadow-2xl">
                  <div className="relative">
                    <EquipmentPhoto vehicle={v} className="h-48" rounded="rounded-none" />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-black/30" />
                    <div className="absolute left-3 top-3"><StatusPill status={v.status} /></div>
                    {v.service_due === 'Y' && <div className="absolute right-3 top-3 flex items-center gap-1 rounded-full bg-amber-400 px-2.5 py-1 text-[11px] font-bold text-navy-900 shadow-lg"><AlertTriangle className="size-3.5 animate-pulse" />{km ? 'ដល់ពេលថែទាំ' : 'Service due'}</div>}
                    <div className="absolute bottom-3 left-4 right-4 text-white">
                      <div className="mb-1 flex items-center gap-2"><span className="rounded-md bg-brand px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-navy-900">{v.code}</span><span className="text-xs text-white/80">{label(v.vehicle_type)}</span></div>
                      <div className="font-display truncate text-xl font-bold leading-tight">{v.name}</div>
                    </div>
                  </div>
                  <div className="space-y-3 p-4">
                    <div className="flex items-center gap-2.5">
                      {v.driver_name ? <Avatar name={v.driver_name} size={30} /> : <span className="grid size-[30px] place-items-center rounded-full bg-slate-100 text-slate-400"><Truck className="size-3.5" /></span>}
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-semibold text-slate-700">{v.driver_name ? (km ? v.driver_name_km || v.driver_name : v.driver_name) : <span className="font-normal text-slate-400">{km ? 'គ្មានអ្នកបើក' : 'No operator'}</span>}</div>
                        <div className="flex items-center gap-1 truncate text-[11px] text-slate-500"><MapPin className="size-3 shrink-0" />{v.project_name || v.location || '—'}</div>
                      </div>
                      <Plate value={v.plate_no} />
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-center">
                      {[[Gauge, truck ? `${num(v.odometer_km)}` : `${num(v.engine_hours)}`, truck ? 'km' : (km ? 'ម៉ោង' : 'hours'), 'text-brand bg-navy-800'],
                        [Fuel, display(v.fuel_cost_usd, currency, rate, { compact: true }), km ? 'ប្រេង' : 'fuel', 'text-brand bg-navy-800'],
                        [Wrench, display(v.maint_cost_usd, currency, rate, { compact: true }), km ? 'ថែទាំ' : 'repairs', 'text-brand bg-navy-800']].map(([I, val, l, tone]) => (
                        <div key={l} className="rounded-xl bg-slate-50 px-1 py-2">
                          <I className={cx('mx-auto mb-1 size-6 rounded-lg p-1', tone)} />
                          <div className="truncate text-sm font-bold text-navy-800">{val}</div>
                          <div className="text-[10px] text-slate-400">{l}</div>
                        </div>
                      ))}
                    </div>
                    {!truck && (
                      <div>
                        <div className="mb-1 flex justify-between text-[11px]"><span className="font-semibold text-slate-500">{km ? 'ថែទាំបន្ទាប់' : 'Next service'}</span><span className={cx('font-bold', pct >= 90 ? 'text-red-600' : pct >= 70 ? 'text-amber-600' : 'text-green-600')}>{pct >= 100 ? (km ? 'ហួសពេល' : 'overdue') : `${num(left)} h`}</span></div>
                        <Progress value={pct} height="h-2" tone={pct >= 90 ? 'bg-gradient-to-r from-red-400 to-red-600' : pct >= 70 ? 'bg-gradient-to-r from-amber-300 to-amber-500' : 'bg-gradient-to-r from-green-400 to-emerald-600'} />
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
        </div>
      )}
      </div> },
      ]} />
      {modal.modal}
    </>
  );
}
