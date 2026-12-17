// Drivers & vehicles: look a vehicle up by its plate, hand it to one driver, cover a driver who is sick or on leave.
// The server enforces the rules (one driver per vehicle, one vehicle per driver, licence valid, not on leave);
// this page only shows them and asks for confirmation.
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { SteeringWheel, Truck, UserCheck, AlertTriangle, ParkingSquare, ArrowLeftRight, Undo2, UserPlus, History, IdCard, CalendarClock, Phone } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useI18n, useEnum } from '../lib/i18n.jsx';
import { date } from '../lib/format.js';
import { VehicleInfoCard, VehiclePicker } from '../components/VehiclePicker.jsx';
import { SimpleTable } from '../components/DataTable.jsx';
import { Plate, STATUS_DOT } from '../components/fleet.jsx';
import { SkillChips } from '../components/SkillPicker.jsx';
import { Avatar, Badge, Button, Card, ConfirmDialog, ErrorBox, Field, Input, Loading, Modal, PageHeader, Select, StatCard, Tabs, cx, useAsync, useToast } from '../components/ui.jsx';
import { skillByCode } from '../../shared/skills.js';

const addDays = (ymd, n) => { const d = new Date(`${ymd}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const daysLeft = (ymd, today) => (ymd ? Math.round((new Date(`${ymd}T00:00:00Z`) - new Date(`${today}T00:00:00Z`)) / 864e5) : null);

/** Why a driver cannot take a vehicle today (null = can). Mirrors the server check for display only. */
function driverBlock(d, today, km) {
  if (d.on_leave) return km ? 'កំពុងច្បាប់' : 'on leave';
  if (d.status !== 'ACTIVE') return km ? 'មិនសកម្ម' : 'inactive';
  if (!d.licence_no) return km ? 'គ្មានប័ណ្ណបើកបរ' : 'no licence';
  if (d.licence_expiry && d.licence_expiry < today) return km ? 'ប័ណ្ណផុតកំណត់' : 'licence expired';
  return null;
}

function LicenceBadge({ d, today, km }) {
  if (!d.licence_no) return <Badge tone="red">{km ? 'គ្មានប័ណ្ណ' : 'No licence'}</Badge>;
  const left = daysLeft(d.licence_expiry, today);
  if (left == null) return <span className="font-mono text-xs">{d.licence_no}</span>;
  const tone = left < 0 ? 'red' : left <= 30 ? 'amber' : 'green';
  const txt = left < 0 ? (km ? 'ផុតកំណត់' : 'Expired') : left <= 30 ? (km ? `នៅ ${left} ថ្ងៃ` : `${left} days left`) : (km ? 'មានសុពលភាព' : 'Valid');
  return (
    <div className="flex flex-col gap-0.5">
      <span className="font-mono text-xs">{d.licence_no}{d.licence_class ? ` · ${d.licence_class}` : ''}</span>
      <Badge tone={tone}>{txt}</Badge>
    </div>
  );
}

/** Driver dropdown limited to drivers who can take a vehicle now. */
function DriverSelect({ drivers, today, value, onChange, exclude }) {
  const { tr, lang } = useI18n();
  const km = lang === 'km';
  const free = drivers.filter((d) => !d.vehicle_id && !driverBlock(d, today, km) && d.id !== exclude);
  const busy = drivers.filter((d) => d.id !== exclude && (d.vehicle_id || driverBlock(d, today, km)));
  return (
    <>
      <Select value={value} onChange={(e) => onChange(e.target.value)} required placeholder={km ? '— ជ្រើសអ្នកបើក —' : '— Choose a driver —'}
        options={free.map((d) => ({ value: d.id, label: `${d.emp_code} · ${tr(d)}${d.licence_class ? ` (${d.licence_class})` : ''}` }))} />
      <p className="mt-1 text-xs text-slate-400">
        {km ? `ទំនេរ ${free.length} នាក់` : `${free.length} free`}
        {busy.length > 0 && (km ? ` · មិនអាចជ្រើស ${busy.length} នាក់ (កំពុងកាន់ឡាន / ច្បាប់ / ប័ណ្ណ)` : ` · ${busy.length} not selectable (already driving, on leave or licence)`)}
      </p>
    </>
  );
}

const REASONS = [['ឈឺ', 'Sick'], ['ច្បាប់', 'On leave'], ['សម្រាក', 'Rest'], ['ប័ណ្ណផុតកំណត់', 'Licence expired'], ['ផ្សេងៗ', 'Other']];

function SubstituteDialog({ open, onClose, vehicle, board, preset, onDone }) {
  const { tr, lang } = useI18n();
  const km = lang === 'km';
  const toast = useToast();
  const today = board.today;
  const [f, setF] = useState({});
  const [busy, setBusy] = useState(false);
  const [cands, setCands] = useState(null);
  useEffect(() => {
    if (open) setF({ employee_id: preset?.employee_id || '', until: preset?.until && preset.until >= today ? preset.until : addDays(today, 3), reason: preset?.reason || '' });
  }, [open, preset, today]);
  // People with the right skill for this machine; the first free one is chosen automatically.
  useEffect(() => {
    if (!open || !vehicle?.id) { setCands(null); return; }
    let live = true;
    api.get(`/fleet/vehicles/${vehicle.id}/candidates`).then((r) => {
      if (!live) return;
      setCands(r.rows);
      const first = r.rows.find((c) => c.free);
      if (first) setF((s) => (s.employee_id ? s : { ...s, employee_id: first.id }));
    }).catch(() => live && setCands([]));
    return () => { live = false; };
  }, [open, vehicle?.id]);
  const regular = vehicle?.holder;
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post(`/fleet/vehicles/${vehicle.id}/substitute`, f);
      toast.success(km ? 'បានចាត់អ្នកជំនួស' : 'Substitute assigned');
      onDone(); onClose();
    } catch (err) { toast.error(err); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title={km ? 'ចាត់អ្នកបើកជំនួស' : 'Assign a substitute driver'} footer={<>
      <Button variant="outline" onClick={onClose}>{km ? 'បោះបង់' : 'Cancel'}</Button>
      <Button type="submit" form="sub-form" icon={ArrowLeftRight} loading={busy}>{km ? 'ចាត់អ្នកជំនួស' : 'Assign substitute'}</Button>
    </>}>
      {vehicle && (
        <form id="sub-form" onSubmit={submit} className="space-y-4">
          <VehicleInfoCard v={vehicle} />
          {regular && (
            <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
              {km
                ? <>អ្នកបើកប្រចាំ <b>{tr(regular)}</b> នឹងត្រូវផ្អាកសិន ហើយទទួលឡានវិញដោយស្វ័យប្រវត្តិ ពេលអ្នកជំនួសបញ្ចប់។</>
                : <>The regular driver <b>{tr(regular)}</b> is paused and gets the vehicle back automatically when the cover ends.</>}
            </p>
          )}
          {cands && (
            <div>
              <span className="mb-1 block text-xs font-semibold text-slate-600">{km ? 'អ្នកដែលមានជំនាញបើកគ្រឿងចក្រនេះ' : 'People with the skill for this machine'}</span>
              {!cands.length ? <p className="rounded-xl bg-slate-50 p-2.5 text-xs text-slate-500">{km ? 'គ្មានអ្នកទំនេរដែលមានជំនាញនេះ — បន្ថែមជំនាញក្នុងប្រវត្តិបុគ្គលិក' : 'Nobody available has this skill — add skills on employee profiles'}</p> : (
                <div className="flex flex-wrap gap-2">
                  {cands.slice(0, 6).map((c) => (
                    <button type="button" key={c.id} disabled={!c.free} onClick={() => setF((s) => ({ ...s, employee_id: c.id }))}
                      className={cx('flex items-center gap-2 rounded-2xl px-2.5 py-1.5 text-left text-xs ring-1 transition disabled:opacity-50',
                        f.employee_id === c.id ? 'bg-brand/90 text-navy-900 ring-brand' : 'bg-white/70 ring-slate-200 hover:ring-brand')}>
                      <Avatar name={c.name_en} src={c.photo_url} size={26} />
                      <span><b className="block">{tr(c)}</b>
                        <span className="block text-[10px] opacity-80">{c.free ? (km ? 'ទំនេរ' : 'free') : (km ? `កំពុងកាន់ ${c.holds_code}` : `holds ${c.holds_code}`)}</span></span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          <Field label={km ? 'អ្នកបើកជំនួស' : 'Substitute driver'} required>
            <DriverSelect drivers={board.drivers} today={today} value={f.employee_id || ''} exclude={regular?.driver_id} onChange={(v) => setF((s) => ({ ...s, employee_id: v }))} />
          </Field>
          <Field label={km ? 'ជំនួសរហូតដល់ថ្ងៃ' : 'Cover until'} required hint={km ? 'ចាប់ពីថ្ងៃបន្ទាប់ ឡានត្រឡប់ទៅអ្នកបើកប្រចាំវិញ' : 'From the next day the vehicle goes back to the regular driver'}>
            <Input type="date" min={today} value={f.until || ''} required onChange={(e) => setF((s) => ({ ...s, until: e.target.value }))} />
          </Field>
          <div>
            <span className="mb-1 block text-xs font-semibold text-slate-600">{km ? 'មូលហេតុ' : 'Reason'}<span className="text-bad"> *</span></span>
            <div className="mb-2 flex flex-wrap gap-1.5">
              {REASONS.map(([k, e]) => {
                const v = km ? k : e;
                return <button type="button" key={k} onClick={() => setF((s) => ({ ...s, reason: v }))}
                  className={cx('rounded-full px-3 py-1 text-xs font-semibold ring-1', f.reason === v ? 'bg-brand text-navy-900 ring-brand' : 'bg-white/70 text-slate-600 ring-slate-200 hover:ring-brand')}>{v}</button>;
              })}
            </div>
            <Input value={f.reason || ''} minLength={2} required onChange={(e) => setF((s) => ({ ...s, reason: e.target.value }))} placeholder={km ? 'ឧ. ឈឺ — វេជ្ជបណ្ឌិតឱ្យសម្រាក ៣ ថ្ងៃ' : 'e.g. sick — doctor said rest 3 days'} />
          </div>
        </form>
      )}
    </Modal>
  );
}

function AssignDialog({ open, onClose, vehicle, board, onDone }) {
  const { tr, lang } = useI18n();
  const km = lang === 'km';
  const toast = useToast();
  const [emp, setEmp] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [clash, setClash] = useState(null);
  useEffect(() => { if (open) { setEmp(''); setReason(''); setClash(null); } }, [open]);
  // Only people with the skill for this machine (Settings → Features → "Machines only to people with the right skill").
  const [skilled, setSkilled] = useState(null);
  useEffect(() => {
    if (!open || !vehicle?.id) { setSkilled(null); return undefined; }
    let live = true;
    Promise.all([api.get(`/fleet/vehicles/${vehicle.id}/candidates`), api.get('/features')]).then(([c, ff]) => {
      if (!live) return;
      if (!ff.assign_by_skill || !c.skills.length) { setSkilled({ all: true }); return; }
      const ids = new Set(c.rows.map((r) => r.id));
      setSkilled({ ids, skills: c.skills });
    }).catch(() => live && setSkilled({ all: true }));
    return () => { live = false; };
  }, [open, vehicle?.id]);
  const pool = !skilled || skilled.all ? board.drivers : board.drivers.filter((d) => skilled.ids.has(d.id));
  const send = async (replace) => {
    setBusy(true);
    try {
      await api.post(`/fleet/vehicles/${vehicle.id}/assign`, { employee_id: emp, reason: reason || undefined, replace });
      toast.success(km ? 'បានប្រគល់ឡាន' : 'Vehicle assigned');
      onDone(); onClose();
    } catch (err) {
      // Someone already holds the vehicle: ask before taking it away from them.
      if (err.status === 409 && err.details?.holder) setClash(err.details.holder);
      else toast.error(err);
    } finally { setBusy(false); }
  };
  return (
    <>
      <Modal open={open && !clash} onClose={onClose} title={km ? 'ប្រគល់ឡានឱ្យអ្នកបើកប្រចាំ' : 'Assign a regular driver'} footer={<>
        <Button variant="outline" onClick={onClose}>{km ? 'បោះបង់' : 'Cancel'}</Button>
        <Button icon={UserPlus} loading={busy} disabled={!emp} onClick={() => send(false)}>{km ? 'ប្រគល់' : 'Assign'}</Button>
      </>}>
        {vehicle && (
          <div className="space-y-4">
            <VehicleInfoCard v={vehicle} />
            <Field label={km ? 'អ្នកបើកបរ' : 'Driver'} required>
              <DriverSelect drivers={pool} today={board.today} value={emp} onChange={setEmp} />
              {skilled?.skills && (
                <p className="mt-1.5 flex flex-wrap items-center gap-1 text-xs text-slate-500">
                  {km ? 'បង្ហាញតែអ្នកមានជំនាញ៖' : 'Only people with the skill:'}
                  {skilled.skills.map((k) => <span key={k} className="rounded-full bg-brand/15 px-2 py-0.5 font-semibold text-navy-800">{skillByCode[k]?.emoji} {km ? skillByCode[k]?.km : skillByCode[k]?.en}</span>)}
                </p>
              )}
            </Field>
            <Field label={km ? 'កំណត់សម្គាល់' : 'Note'}>
              <Input value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
            </Field>
          </div>
        )}
      </Modal>
      <ConfirmDialog open={!!clash} onClose={() => { setClash(null); onClose(); }} tone="danger"
        title={km ? 'ឡាននេះមានអ្នកកាន់រួចហើយ' : 'This vehicle already has a driver'}
        message={clash && (km
          ? `${vehicle?.code} កំពុងស្ថិតក្នុងដៃ ${tr(clash)} (${clash.holder_role === 'SUBSTITUTE' ? 'អ្នកជំនួស' : 'អ្នកបើកប្រចាំ'})។ ដកពីគាត់ ហើយប្រគល់ឱ្យអ្នកថ្មីមែនទេ?`
          : `${vehicle?.code} is held by ${tr(clash)} (${clash.holder_role === 'SUBSTITUTE' ? 'substitute' : 'regular driver'}). Take it from them and give it to the new driver?`)}
        confirmLabel={km ? 'ប្តូរអ្នកបើក' : 'Replace driver'} onConfirm={() => send(true)} />
    </>
  );
}

export default function Drivers() {
  const { t, tr, lang } = useI18n();
  const label = useEnum();
  const km = lang === 'km';
  const { can, refreshLookups } = useAuth();
  const toast = useToast();
  const edit = can('vehicles', 'edit');
  const [params, setParams] = useSearchParams();
  const board = useAsync(() => api.get('/fleet/board'), []);
  const [sel, setSel] = useState(params.get('v') || '');
  const card = useAsync(() => (sel ? api.get(`/fleet/vehicles/${sel}`) : Promise.resolve(null)), [sel]);
  const [tab, setTab] = useState('vehicles');
  const [dlg, setDlg] = useState(null); // { kind, preset }

  useEffect(() => { if (sel) setParams({ v: sel }, { replace: true }); }, [sel, setParams]);

  const reload = () => { board.reload(); card.reload(); refreshLookups().catch(() => {}); };
  const b = board.data;
  const today = b?.today;
  const vehicle = useMemo(() => b?.vehicles.find((v) => v.id === sel) || null, [b, sel]);
  const stats = useMemo(() => {
    if (!b) return {};
    return {
      held: b.vehicles.filter((v) => v.holder).length,
      free: b.vehicles.filter((v) => !v.holder && ['AVAILABLE', 'IN_USE'].includes(v.status)).length,
      idle: b.drivers.filter((d) => !d.vehicle_id && !driverBlock(d, today, km)).length,
      subs: b.vehicles.filter((v) => v.holder?.holder_role === 'SUBSTITUTE').length,
    };
  }, [b, today, km]);

  const doReturn = async () => {
    try { const r = await api.post(`/fleet/vehicles/${sel}/return`); toast.success(r.resumed ? (km ? 'ឡានត្រឡប់ទៅអ្នកបើកប្រចាំវិញ' : 'Vehicle is back with the regular driver') : (km ? 'អ្នកបើកប្រចាំមិនទាន់អាចបើកបាន — ឡានទំនេរ' : 'Regular driver cannot drive yet — vehicle is now free')); reload(); }
    catch (e) { toast.error(e); throw e; }
  };
  const doRelease = async () => {
    try { await api.post(`/fleet/vehicles/${sel}/release`); toast.success(km ? 'ឡានទំនេរ' : 'Vehicle is free'); reload(); }
    catch (e) { toast.error(e); throw e; }
  };

  if (board.error) return <ErrorBox error={board.error} onRetry={board.reload} />;
  if (!b) return <Loading rows={6} />;
  const holder = card.data?.holder || vehicle?.holder;
  const paused = card.data?.paused || vehicle?.paused;

  return (
    <div className="space-y-5">
      <PageHeader icon={SteeringWheel} title={t('drivers')}
        subtitle={km ? 'ឡានមួយ អ្នកបើកម្នាក់ — ជ្រើសផ្លាកលេខ ដើម្បីមើលព័ត៌មាន និងប្រគល់ ឬចាត់អ្នកជំនួស' : 'One vehicle, one driver — pick a plate to see it, assign it or cover a driver'} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard icon={UserCheck} label={km ? 'ឡានមានអ្នកបើក' : 'Vehicles with a driver'} value={stats.held} />
        <StatCard icon={ParkingSquare} label={km ? 'ឡានទំនេរ' : 'Free vehicles'} value={stats.free} delay={0.05} />
        <StatCard icon={SteeringWheel} label={km ? 'អ្នកបើកទំនេរ' : 'Free drivers'} value={stats.idle} delay={0.1} />
        <StatCard icon={ArrowLeftRight} label={km ? 'កំពុងជំនួស' : 'Substitutes now'} value={stats.subs} delay={0.15} />
      </div>

      {b.alerts.length > 0 && (
        <Card title={km ? 'ត្រូវការអ្នកបើកជំនួស' : 'Needs a substitute driver'} icon={AlertTriangle}
          subtitle={km ? 'អ្នកកាន់ឡានទាំងនេះមិនអាចបើកបានថ្ងៃនេះ' : 'These holders cannot drive today'}>
          <ul className="divide-y divide-slate-100">
            {b.alerts.map((a) => (
              <li key={a.vehicle_id} className="flex flex-wrap items-center gap-3 py-2.5">
                {a.plate_no ? <Plate value={a.plate_no} /> : null}
                <span className="font-bold text-navy-800">{a.code}</span>
                <span className="text-sm text-slate-600">{tr(a)}</span>
                <Badge tone={a.problem === 'ON_LEAVE' ? 'blue' : 'red'}>
                  {a.problem === 'ON_LEAVE' ? (km ? `ច្បាប់ដល់ ${date(a.leave_until, lang)}` : `On leave until ${date(a.leave_until, lang)}`)
                    : a.problem === 'LICENCE_EXPIRED' ? (km ? 'ប័ណ្ណបើកបរផុតកំណត់' : 'Licence expired') : label(a.problem)}
                </Badge>
                {a.suggest && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-green-50 px-2 py-0.5 text-xs text-green-800 ring-1 ring-green-200">
                    <UserCheck className="size-3.5" />{km ? 'ណែនាំ' : 'Suggested'}: <b>{tr(a.suggest)}</b>
                    <SkillChips value={a.suggest.skills.map((s) => s.code)} />
                  </span>
                )}
                {edit && (
                  <Button size="sm" className="ml-auto" icon={ArrowLeftRight} onClick={() => {
                    setSel(a.vehicle_id);
                    setDlg({ kind: 'sub', vehicleId: a.vehicle_id, preset: { employee_id: a.suggest?.id || '', until: a.leave_until, reason: a.problem === 'ON_LEAVE' ? (km ? 'ច្បាប់' : 'On leave') : a.problem === 'LICENCE_EXPIRED' ? (km ? 'ប័ណ្ណផុតកំណត់' : 'Licence expired') : '' } });
                  }}>{km ? 'ចាត់អ្នកជំនួស' : 'Assign substitute'}</Button>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="grid gap-5 lg:grid-cols-5">
        <Card className="lg:col-span-3" title={km ? 'រកតាមផ្លាកលេខ' : 'Look up by plate'} icon={Truck}>
          <VehiclePicker value={sel} onChange={(id) => setSel(id)} vehicles={b.vehicles} card={false} autoFocus={!sel} />
          {vehicle ? (
            <div className="mt-4 space-y-4">
              <VehicleInfoCard v={vehicle} />
              <div className="grid gap-3 sm:grid-cols-2">
                <div className={cx('rounded-xl p-3 ring-1', holder ? 'bg-white/70 ring-slate-200' : 'bg-slate-50 ring-slate-300')}>
                  <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{km ? 'អ្នកកំពុងកាន់' : 'Holder now'}</div>
                  {holder ? (
                    <div className="flex items-center gap-3">
                      <Avatar name={holder.name_en} size={40} />
                      <div className="min-w-0">
                        <div className="truncate font-bold text-navy-800">{tr(holder)}</div>
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                          <Badge tone={holder.holder_role === 'SUBSTITUTE' ? 'amber' : 'blue'} dot={false}>{label(holder.holder_role)}</Badge>
                          {km ? 'ចាប់ពី' : 'since'} {date(holder.start_date, lang)}
                          {holder.planned_end && <> · {km ? 'ដល់' : 'until'} {date(holder.planned_end, lang)}</>}
                        </div>
                        {holder.phone && <a href={`tel:${holder.phone}`} className="mt-0.5 inline-flex items-center gap-1 text-xs text-brand-dark"><Phone className="size-3" />{holder.phone}</a>}
                      </div>
                    </div>
                  ) : <div className="text-sm text-slate-500">{km ? 'គ្មានអ្នកកាន់ — ឡាននៅទំនេរ' : 'Nobody — the vehicle is free'}</div>}
                  {holder?.reason && <p className="mt-2 text-xs text-slate-500">“{holder.reason}”</p>}
                </div>
                <div className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
                  <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{km ? 'អ្នកបើកប្រចាំ (ផ្អាក)' : 'Regular driver (paused)'}</div>
                  {paused ? (
                    <div className="flex items-center gap-3">
                      <Avatar name={paused.name_en} size={40} />
                      <div className="min-w-0">
                        <div className="truncate font-bold text-navy-800">{tr(paused)}</div>
                        <div className="text-xs text-slate-500">{km ? 'នឹងទទួលឡានវិញ ពេលអ្នកជំនួសបញ្ចប់' : 'Gets the vehicle back when the cover ends'}</div>
                      </div>
                    </div>
                  ) : <div className="text-sm text-slate-400">—</div>}
                </div>
              </div>

              {edit && (
                <div className="flex flex-wrap gap-2">
                  {!['MAINTENANCE', 'OUT_OF_SERVICE', 'RETIRED'].includes(vehicle.status) && (
                    <Button icon={UserPlus} onClick={() => setDlg({ kind: 'assign' })}>{holder ? (km ? 'ប្តូរអ្នកបើកប្រចាំ' : 'Change regular driver') : (km ? 'ប្រគល់ឱ្យអ្នកបើក' : 'Assign driver')}</Button>
                  )}
                  {holder && (
                    <Button variant="navy" icon={ArrowLeftRight} onClick={() => setDlg({ kind: 'sub' })}>{km ? 'ចាត់អ្នកជំនួស' : 'Substitute'}</Button>
                  )}
                  {holder?.holder_role === 'SUBSTITUTE' && (
                    <Button variant="outline" icon={Undo2} onClick={() => setDlg({ kind: 'return' })}>{km ? 'ប្រគល់ទៅអ្នកប្រចាំវិញ' : 'Back to regular driver'}</Button>
                  )}
                  {(holder || paused) && (
                    <Button variant="ghost" icon={ParkingSquare} onClick={() => setDlg({ kind: 'release' })}>{km ? 'ដកឡានទុកទំនេរ' : 'Park (no driver)'}</Button>
                  )}
                  <Link to={`/equipment/${vehicle.id}`} className="ml-auto self-center text-sm font-semibold text-brand-dark hover:underline">{km ? 'ព័ត៌មានលម្អិត →' : 'Full details →'}</Link>
                </div>
              )}
              {['MAINTENANCE', 'OUT_OF_SERVICE'].includes(vehicle.status) && (
                <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{km ? 'ឡាននេះកំពុងថែទាំ ឬខូច — មិនអាចប្រគល់ឱ្យអ្នកបើកបានទេ។' : 'This vehicle is in maintenance or out of service — it cannot be assigned.'}</p>
              )}
            </div>
          ) : (
            <p className="mt-4 rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-500">{km ? 'វាយផ្លាកលេខ ឬលេខកូដឡាន ដើម្បីបង្ហាញព័ត៌មាន' : 'Type a plate number or machine code to show the vehicle'}</p>
          )}
        </Card>

        <Card className="lg:col-span-2" title={km ? 'ប្រវត្តិអ្នកបើក' : 'Driver history'} icon={History}>
          {!sel ? <p className="text-sm text-slate-400">{km ? 'ជ្រើសឡានជាមុនសិន' : 'Pick a vehicle first'}</p>
            : card.loading && !card.data ? <Loading rows={3} />
            : (
              <ol className="relative space-y-3 border-l-2 border-slate-200 pl-4">
                {(card.data?.history || []).map((h, i) => (
                  <li key={i} className="relative">
                    <span className={cx('absolute -left-[23px] top-1 size-3 rounded-full ring-2 ring-white', h.status === 'ACTIVE' ? 'bg-green-500' : h.status === 'PAUSED' ? 'bg-amber-400' : 'bg-slate-300')} />
                    <div className="flex flex-wrap items-center gap-1.5 text-sm">
                      <b className="text-navy-800">{tr(h)}</b>
                      <Badge tone={h.holder_role === 'SUBSTITUTE' ? 'amber' : 'blue'} dot={false}>{label(h.holder_role)}</Badge>
                      {h.status !== 'ENDED' && <Badge status={h.status} />}
                    </div>
                    <div className="text-xs text-slate-500">{date(h.start_date, lang)} → {h.end_date ? date(h.end_date, lang) : h.planned_end ? `${date(h.planned_end, lang)} (${km ? 'គ្រោង' : 'planned'})` : (km ? 'បច្ចុប្បន្ន' : 'now')}</div>
                    {h.reason && <div className="text-xs text-slate-400">“{h.reason}”</div>}
                  </li>
                ))}
                {card.data && !card.data.history?.length && <li className="text-sm text-slate-400">{km ? 'មិនទាន់មានប្រវត្តិ' : 'No history yet'}</li>}
              </ol>
            )}
        </Card>
      </div>

      <Tabs value={tab} onChange={setTab} tabs={[
        { value: 'vehicles', label: km ? 'តារាងឡាន' : 'Vehicle register', icon: Truck, count: b.vehicles.length },
        { value: 'drivers', label: km ? 'អ្នកបើកបរ' : 'Drivers', icon: IdCard, count: b.drivers.length },
      ]} />
      <Card padded={false}>
        {tab === 'vehicles' ? (
          <SimpleTable rows={b.vehicles} onRowClick={(r) => { setSel(r.id); window.scrollTo({ top: 0, behavior: 'smooth' }); }} columns={[
            { key: 'plate_no', label: km ? 'ផ្លាកលេខ' : 'Plate', render: (r) => r.plate_no ? <Plate value={r.plate_no} /> : <span className="text-xs text-slate-400">—</span> },
            { key: 'code', label: km ? 'លេខកូដ' : 'Code', render: (r) => <b className="text-navy-800">{r.code}</b> },
            { key: 'name', label: km ? 'ឡាន / គ្រឿងចក្រ' : 'Vehicle', render: (r) => <div><div className="font-semibold">{r.name}</div><div className="text-xs text-slate-400">{label(r.vehicle_type)}{r.brand ? ` · ${r.brand}` : ''}</div></div> },
            { key: 'holder', label: km ? 'អ្នកកាន់' : 'Driver', render: (r) => r.holder
              ? <div><div className="font-semibold">{tr(r.holder)}</div><Badge tone={r.holder.holder_role === 'SUBSTITUTE' ? 'amber' : 'blue'} dot={false}>{label(r.holder.holder_role)}</Badge></div>
              : <span className="text-xs text-slate-400">{km ? 'ទំនេរ' : 'none'}</span> },
            { key: 'project_name', label: t('project'), render: (r) => <span className="line-clamp-1 text-xs">{r.project_name || '—'}</span> },
            { key: 'status', label: t('status'), render: (r) => <span className="inline-flex items-center gap-1.5 text-xs"><span className={cx('size-2 rounded-full', STATUS_DOT[r.status])} />{label(r.status)}</span> },
          ]} />
        ) : (
          <SimpleTable rows={b.drivers} columns={[
            { key: 'name', label: km ? 'អ្នកបើកបរ' : 'Driver', render: (r) => <div className="flex items-center gap-2.5"><Avatar name={r.name_en} size={32} /><div><div className="font-semibold">{tr(r)}</div><div className="text-xs text-slate-400">{r.emp_code} · {tr(r, 'position_name') || (km ? r.position_name_km : r.position_name)}</div></div></div> },
            { key: 'licence', label: km ? 'ប័ណ្ណបើកបរ' : 'Licence', render: (r) => <LicenceBadge d={r} today={today} km={km} /> },
            { key: 'licence_expiry', label: km ? 'ផុតកំណត់' : 'Expires', render: (r) => r.licence_expiry ? date(r.licence_expiry, lang) : '—' },
            { key: 'vehicle_code', label: km ? 'ឡានកំពុងកាន់' : 'Vehicle', render: (r) => r.vehicle_code
              ? <button className="font-semibold text-brand-dark hover:underline" onClick={() => { setSel(r.vehicle_id); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>{r.vehicle_code}{r.holder_role === 'SUBSTITUTE' ? ` (${label('SUBSTITUTE')})` : ''}</button>
              : <span className="text-xs text-slate-400">—</span> },
            { key: 'state', label: t('status'), render: (r) => {
              const why = driverBlock(r, today, km);
              return why ? <Badge tone={r.on_leave ? 'blue' : 'red'}>{why}</Badge> : r.vehicle_code ? <Badge tone="green">{km ? 'កំពុងបើក' : 'Driving'}</Badge> : <Badge tone="slate">{km ? 'ទំនេរ' : 'Free'}</Badge>;
            } },
            { key: 'phone', label: km ? 'ទូរស័ព្ទ' : 'Phone', render: (r) => r.phone ? <a href={`tel:${r.phone}`} className="text-xs">{r.phone}</a> : '—' },
          ]} />
        )}
      </Card>
      <p className="flex items-center gap-1.5 text-xs text-slate-400"><CalendarClock className="size-3.5" />
        {km ? 'អ្នកជំនួសបញ្ចប់ដោយស្វ័យប្រវត្តិនៅថ្ងៃបន្ទាប់ពីថ្ងៃកំណត់ ហើយឡានត្រឡប់ទៅអ្នកបើកប្រចាំ ប្រសិនបើគាត់អាចបើកបាន។'
          : 'A substitute ends automatically the day after the cover date, and the vehicle goes back to the regular driver if they can drive.'}
      </p>

      {(() => {
        const v = dlg?.vehicleId ? b.vehicles.find((x) => x.id === dlg.vehicleId) : vehicle;
        return <>
          <AssignDialog open={dlg?.kind === 'assign'} onClose={() => setDlg(null)} vehicle={v} board={b} onDone={reload} />
          <SubstituteDialog open={dlg?.kind === 'sub'} onClose={() => setDlg(null)} vehicle={v} board={b} preset={dlg?.preset} onDone={reload} />
        </>;
      })()}
      <ConfirmDialog open={dlg?.kind === 'return'} onClose={() => setDlg(null)} title={km ? 'ប្រគល់ឡានទៅអ្នកបើកប្រចាំវិញ?' : 'Give the vehicle back to the regular driver?'}
        message={km ? 'អ្នកជំនួសនឹងបញ្ចប់ថ្ងៃនេះ។ ប្រសិនបើអ្នកបើកប្រចាំនៅតែច្បាប់ ឡាននឹងនៅទំនេរ។' : 'The substitute ends today. If the regular driver still cannot drive, the vehicle becomes free.'}
        onConfirm={doReturn} />
      <ConfirmDialog open={dlg?.kind === 'release'} onClose={() => setDlg(null)} tone="danger" title={km ? 'ដកឡានទុកទំនេរ?' : 'Park the vehicle with no driver?'}
        message={km ? 'អ្នកកាន់ទាំងអស់ (រួមទាំងអ្នកផ្អាក) នឹងត្រូវបញ្ចប់។' : 'Every holder (including a paused regular driver) is ended.'} onConfirm={doRelease} />
    </div>
  );
}
