// Machines of a crew and the crew's fuel need (liters/hour × hours/day, summed over the crew's machines).
//  - CrewMachines: on a crew page — add a machine with its driver, change the rate, remove it.
//  - CrewFuelBoard: on the Fuel page — every crew's daily / monthly need and what was handed out this month.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Truck, Fuel, Plus, Trash2, Pencil, UserRound, Gauge, Droplets, ArrowRightLeft } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useI18n, useEnum } from '../lib/i18n.jsx';
import { num } from '../lib/format.js';
import { EquipmentPhoto } from './brand.jsx';
import { VehiclePicker } from './VehiclePicker.jsx';
import { Avatar, Button, Card, ConfirmDialog, Empty, ErrorBox, Field, Input, Loading, Modal, Progress, Select, cx, useAsync, useToast } from './ui.jsx';

const L = (n) => `${num(n)} L`;

/** Driver choice: registered drivers / operators, those free first. */
function useDrivers(enabled) {
  return useAsync(() => (enabled ? api.get('/fleet/board') : Promise.resolve(null)), [enabled]);
}
function driverOptions(board, km, keepId) {
  return (board?.drivers || [])
    .filter((d) => !d.on_leave || d.id === keepId)
    .sort((a, b) => (a.vehicle_id ? 1 : 0) - (b.vehicle_id ? 1 : 0) || a.emp_code.localeCompare(b.emp_code))
    .map((d) => ({ value: d.id, label: `${d.emp_code} · ${km ? d.name_km || d.name_en : d.name_en}${d.vehicle_code ? ` (${km ? 'កាន់' : 'holds'} ${d.vehicle_code})` : ''}` }));
}

/** Add a machine to the crew (and optionally hand it to a driver), or change the driver / rate of one already in it. */
function MachineDialog({ open, onClose, crewId, machine, typeRates, onDone }) {
  const { lang } = useI18n();
  const km = lang === 'km';
  const toast = useToast();
  const { can } = useAuth();
  const canAssign = can('vehicles', 'edit');
  const drivers = useDrivers(open && canAssign);
  const [vehicleId, setVehicleId] = useState(machine?.id || '');
  const [vehicle, setVehicle] = useState(machine || null);
  const [driverId, setDriverId] = useState(machine?.driver_id || '');
  const [rate, setRate] = useState(machine?.fuel_rate_lph ?? '');
  const [hours, setHours] = useState(machine?.hours_per_day ?? 8);
  const [busy, setBusy] = useState(false);
  const [move, setMove] = useState(null);
  const editing = !!machine;
  const defaultRate = vehicle ? typeRates?.[vehicle.vehicle_type] : null;

  const save = async (confirmMove = false) => {
    if (!vehicleId) { toast.error(km ? 'សូមជ្រើសគ្រឿងចក្រ' : 'Choose a machine'); return; }
    setBusy(true);
    try {
      const body = { fuel_rate_lph: rate === '' ? null : Number(rate), hours_per_day: Number(hours) || 8 };
      if (editing) await api.put(`/crew-fuel/${crewId}/machines/${vehicleId}`, body);
      else {
        try { await api.post(`/crew-fuel/${crewId}/machines`, { vehicle_id: vehicleId, ...body, move: confirmMove }); }
        catch (e) { if (e.status === 409 && e.details?.crew_code) { setMove(e.details.crew_code); return; } throw e; }
      }
      if (canAssign && driverId && driverId !== machine?.driver_id) {
        await api.post(`/fleet/vehicles/${vehicleId}/assign`, { employee_id: driverId, replace: true, reason: km ? 'ចាត់តាំងតាមក្រុម' : 'Assigned with the crew' });
      }
      toast.success(km ? 'បានរក្សាទុក' : 'Saved');
      onDone(); onClose();
    } catch (e) { toast.error(e.message || e); } finally { setBusy(false); }
  };

  return (
    <Modal open={open} onClose={onClose} size="lg" title={editing ? (km ? 'កែគ្រឿងចក្រ / អ្នកបើក' : 'Machine & driver') : (km ? 'បន្ថែមគ្រឿងចក្រក្នុងក្រុម' : 'Add a machine to the crew')}
      footer={<><Button variant="outline" onClick={onClose}>{km ? 'បោះបង់' : 'Cancel'}</Button><Button loading={busy} onClick={() => save(false)}>{km ? 'រក្សាទុក' : 'Save'}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <span className="mb-1 block text-xs font-semibold text-slate-600">{km ? 'គ្រឿងចក្រ / ឡាន' : 'Machine / vehicle'} <span className="text-bad">*</span></span>
          {editing
            ? <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-2"><EquipmentPhoto vehicle={machine} className="h-12 w-16" rounded="rounded-lg" /><b className="text-navy-800">{machine.code} · {machine.name}</b></div>
            : <VehiclePicker value={vehicleId} onChange={(idv, v) => { setVehicleId(idv); setVehicle(v || null); if (v?.driver_id) setDriverId(v.driver_id); }} />}
        </div>
        {canAssign ? (
          <Field label={km ? 'អ្នកបើកបរ / តៃកុង' : 'Driver / operator'} hint={km ? 'អ្នកកាន់ឡានមុន នឹងត្រូវប្តូរចេញ' : 'Whoever holds it now is replaced'} className="sm:col-span-2">
            {drivers.error ? <ErrorBox error={drivers.error} /> : (
              <Select value={driverId} onChange={(e) => setDriverId(e.target.value)} placeholder={km ? '— មិនទាន់ជ្រើស —' : '— not chosen —'}
                options={driverOptions(drivers.data, km, machine?.driver_id)} />
            )}
          </Field>
        ) : <p className="text-xs text-slate-500 sm:col-span-2">{km ? 'ការជ្រើសអ្នកបើក ត្រូវការសិទ្ធិគ្រប់គ្រងយានយន្ត' : 'Choosing the driver needs the vehicle-manager permission'}</p>}
        <Field label={km ? 'ប្រេង លីត្រ/ម៉ោង' : 'Fuel, liters / hour'} hint={defaultRate || machine ? (km ? `ទុកទទេ = ${defaultRate ?? machine?.rate_lph} L/ម៉ោង តាមប្រភេទ` : `Blank = usual ${defaultRate ?? machine?.rate_lph} L/h for this type`) : null}>
          <Input type="number" min="0.1" step="0.1" value={rate} onChange={(e) => setRate(e.target.value)} />
        </Field>
        <Field label={km ? 'ម៉ោងធ្វើការ / ថ្ងៃ' : 'Working hours / day'}>
          <Input type="number" min="0.5" max="24" step="0.5" value={hours} onChange={(e) => setHours(e.target.value)} />
        </Field>
      </div>
      <ConfirmDialog open={!!move} onClose={() => setMove(null)} title={km ? 'ផ្លាស់ទីគ្រឿងចក្រ?' : 'Move this machine?'}
        message={km ? `គ្រឿងចក្រនេះកំពុងធ្វើការជាមួយក្រុម ${move}។ ផ្លាស់មកក្រុមនេះ?` : `It works with crew ${move} now. Move it to this crew?`}
        confirmLabel={km ? 'ផ្លាស់ទី' : 'Move'} onConfirm={() => save(true)} />
    </Modal>
  );
}

function PlanStats({ d, km }) {
  const pct = d.period_liters > 0 ? Math.min(100, (d.issued.liters / d.period_liters) * 100) : 0;
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <div className="rounded-2xl bg-amber-50 p-3 ring-1 ring-amber-100">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-700"><Droplets className="size-4" />{km ? 'ត្រូវការ / ថ្ងៃ' : 'Needed per day'}</div>
        <div className="text-2xl font-extrabold text-navy-800">{L(d.daily_liters)}</div>
      </div>
      <div className="rounded-2xl bg-navy-50 p-3 ring-1 ring-navy-100">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-navy-600"><Gauge className="size-4" />{km ? `ផែនការ ${d.days} ថ្ងៃ` : `Plan, ${d.days} days`}</div>
        <div className="text-2xl font-extrabold text-navy-800">{L(d.period_liters)}</div>
      </div>
      <div className="rounded-2xl bg-green-50 p-3 ring-1 ring-green-100">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-green-700"><Fuel className="size-4" />{km ? 'បានចាក់ខែនេះ' : 'Handed out this month'}</div>
        <div className="text-2xl font-extrabold text-navy-800">{L(d.issued.liters)}</div>
        <Progress value={pct} className="mt-1.5" tone={pct > 100 ? 'bg-red-500' : 'bg-green-500'} />
      </div>
    </div>
  );
}

/** Crew page card: the crew's machines, who drives each, and how much fuel the crew needs. */
export function CrewMachines({ crewId }) {
  const { lang, tr } = useI18n();
  const label = useEnum();
  const km = lang === 'km';
  const toast = useToast();
  const q = useAsync(() => api.get(`/crew-fuel/${crewId}`), [crewId]);
  const [dlg, setDlg] = useState(null); // {} = add, machine = edit
  const [del, setDel] = useState(null);
  if (q.error) return <ErrorBox error={q.error} onRetry={q.reload} />;
  if (!q.data) return <Loading rows={3} />;
  const d = q.data;
  return (
    <Card title={km ? `គ្រឿងចក្រ និងប្រេងរបស់ក្រុម (${d.machines.length})` : `Machines & fuel (${d.machines.length})`} icon={Truck}
      action={d.can_edit && <Button icon={Plus} onClick={() => setDlg({})}>{km ? 'បន្ថែមគ្រឿងចក្រ' : 'Add machine'}</Button>}>
      <PlanStats d={d} km={km} />
      {!d.machines.length ? <div className="mt-4"><Empty icon={Truck} title={km ? 'ក្រុមនេះមិនទាន់មានគ្រឿងចក្រ' : 'No machines in this crew yet'}
        hint={km ? 'បន្ថែមគ្រឿងចក្រ ដើម្បីគណនាប្រេងដែលក្រុមត្រូវការ' : 'Add machines to work out how much fuel the crew needs'} /></div> : (
        <ul className="mt-4 grid gap-2 lg:grid-cols-2">
          {d.machines.map((m) => (
            <li key={m.id} className={cx('flex items-center gap-3 rounded-2xl p-2.5 ring-1', m.working ? 'ring-slate-100' : 'bg-slate-50 opacity-70 ring-slate-200')}>
              <EquipmentPhoto vehicle={m} className="h-14 w-20 shrink-0" rounded="rounded-xl" />
              <div className="min-w-0 flex-1">
                <div className="truncate font-bold text-navy-800">{m.code} · {m.name}</div>
                <div className="truncate text-xs text-slate-500">{label(m.vehicle_type)}{m.plate_no ? ` · ${m.plate_no}` : ''}</div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                  {m.driver_id
                    ? <span className="inline-flex items-center gap-1 rounded-full bg-navy-50 px-2 py-0.5 text-navy-700"><Avatar name={m.driver_name} src={m.driver_photo} size={14} />{tr({ name_en: m.driver_name, name_km: m.driver_name_km })}</span>
                    : <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-red-600"><UserRound className="size-3" />{km ? 'គ្មានអ្នកបើក' : 'No driver'}</span>}
                  <span className="rounded-full bg-amber-50 px-2 py-0.5 font-semibold text-amber-700" title={m.rate_is_default ? (km ? 'អត្រាតាមប្រភេទ' : 'Usual rate for the type') : ''}>
                    {m.rate_lph} L/{km ? 'ម៉ោង' : 'h'} × {m.hours_per_day}{km ? 'ម៉ោង' : 'h'} = {L(m.daily_liters)}/{km ? 'ថ្ងៃ' : 'day'}
                  </span>
                  {!m.working && <span className="rounded-full bg-slate-200 px-2 py-0.5">{label(m.status)}</span>}
                </div>
              </div>
              {d.can_edit && (
                <div className="flex shrink-0 flex-col gap-1">
                  <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setDlg(m)} aria-label={km ? 'កែ' : 'Edit'} />
                  <Button size="sm" variant="ghost" icon={Trash2} className="!text-red-600" onClick={() => setDel(m)} aria-label={km ? 'ដកចេញ' : 'Remove'} />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {d.recent.length > 0 && (
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer font-semibold text-slate-500">{km ? 'ការចាក់ប្រេងចុងក្រោយ' : 'Latest fuel handed out'}</summary>
          <ul className="mt-2 divide-y divide-slate-100">
            {d.recent.map((f) => (
              <li key={f.id} className="flex justify-between gap-2 py-1.5 text-xs">
                <span><span className="font-mono">{f.fuel_no}</span> · {f.fuel_date} · {f.vehicle_code || (km ? 'ក្រុមទាំងមូល' : 'whole crew')}</span>
                <b className="text-navy-800">{L(f.liters)}</b>
              </li>
            ))}
          </ul>
        </details>
      )}
      {dlg && <MachineDialog open onClose={() => setDlg(null)} crewId={crewId} machine={dlg.id ? dlg : null} typeRates={d.type_rates} onDone={q.reload} />}
      <ConfirmDialog open={!!del} onClose={() => setDel(null)} tone="danger" title={km ? 'ដកគ្រឿងចក្រចេញពីក្រុម?' : 'Remove the machine from the crew?'}
        message={del ? `${del.code} · ${del.name}` : ''} confirmLabel={km ? 'ដកចេញ' : 'Remove'}
        onConfirm={async () => { try { await api.del(`/crew-fuel/${crewId}/machines/${del.id}`); q.reload(); } catch (e) { toast.error(e.message); } }} />
    </Card>
  );
}

/** Fuel page: every crew's need, and a button to fill up a whole crew at once. */
export function CrewFuelBoard({ onFill }) {
  const { lang, tr } = useI18n();
  const label = useEnum();
  const km = lang === 'km';
  const q = useAsync(() => api.get('/crew-fuel'), []);
  if (q.error) return <ErrorBox error={q.error} onRetry={q.reload} />;
  if (!q.data) return <Loading rows={2} />;
  const d = q.data;
  return (
    <Card title={km ? 'ប្រេងតាមក្រុម' : 'Fuel by crew'} icon={Droplets}
      subtitle={km ? `គណនាពីគ្រឿងចក្ររបស់ក្រុមនីមួយៗ · ផែនការ ${d.days} ថ្ងៃធ្វើការ` : `Worked out from each crew's machines · plan for ${d.days} working days`}
      action={<div className="text-right text-xs text-slate-500">{km ? 'សរុប/ថ្ងៃ' : 'Total / day'}<div className="text-lg font-extrabold text-navy-800">{L(d.total_daily)}</div></div>}>
      {!d.crews.length ? <Empty title={km ? 'មិនទាន់មានក្រុមសកម្ម' : 'No active crews'} /> : (
        <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
          {d.crews.map((c) => {
            const pct = c.period_liters > 0 ? (c.issued_liters / c.period_liters) * 100 : 0;
            const types = Object.entries(c.machines.reduce((a, m) => ({ ...a, [m.vehicle_type]: (a[m.vehicle_type] || 0) + 1 }), {}));
            return (
              <div key={c.id} className="glass-card flex flex-col rounded-2xl p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <Link to={`/crews/${c.id}`} className="min-w-0">
                    <div className="truncate font-bold text-navy-800 hover:underline">{c.name}</div>
                    <div className="truncate text-xs text-slate-500">{c.code}{c.project_code ? ` · ${c.project_code}` : ''} · {tr({ name_en: c.foreman_name, name_km: c.foreman_name_km })}</div>
                  </Link>
                  <div className="text-right"><div className="text-lg font-extrabold text-amber-600">{L(c.daily_liters)}</div><div className="text-[10px] text-slate-400">{km ? '/ថ្ងៃ' : '/ day'}</div></div>
                </div>
                <div className="mt-2 flex flex-wrap gap-1">
                  {types.length ? types.map(([t, n]) => <span key={t} className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">{n} × {label(t)}</span>)
                    : <span className="text-[11px] text-slate-400">{km ? 'មិនទាន់មានគ្រឿងចក្រ' : 'No machines yet'}</span>}
                </div>
                <div className="mt-3 text-[11px] text-slate-500">{km ? 'ខែនេះ' : 'This month'}: <b className="text-navy-800">{L(c.issued_liters)}</b> / {L(c.period_liters)}</div>
                <Progress value={Math.min(100, pct)} tone={pct > 100 ? 'bg-red-500' : 'bg-green-500'} className="mt-1" />
                <div className="mt-3 flex gap-2">
                  <Button size="sm" icon={Fuel} disabled={!c.machines.length} onClick={() => onFill?.(c)}>{km ? 'ចាក់ប្រេងឱ្យក្រុម' : 'Fill up the crew'}</Button>
                  <Link to={`/crews/${c.id}`}><Button size="sm" variant="ghost" icon={ArrowRightLeft}>{km ? 'គ្រឿងចក្រ' : 'Machines'}</Button></Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {d.unassigned > 0 && <p className="mt-3 text-xs text-slate-500">{km ? `គ្រឿងចក្រ ${d.unassigned} មិនទាន់នៅក្នុងក្រុមណាមួយ` : `${d.unassigned} machine(s) are not in any crew yet`}</p>}
    </Card>
  );
}
