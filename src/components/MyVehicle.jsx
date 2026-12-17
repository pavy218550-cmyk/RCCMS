// "My vehicle" for drivers in the staff portal: the vehicle they hold, or a plate picker to take a free one.
// Only free, drivable vehicles are offered; the server re-checks everything (licence, leave, one vehicle each).
import { useState } from 'react';
import { SteeringWheel, Undo2, KeyRound, AlertTriangle } from 'lucide-react';
import { api } from '../lib/api.js';
import { useI18n } from '../lib/i18n.jsx';
import { date } from '../lib/format.js';
import { VehicleInfoCard, VehiclePicker } from './VehiclePicker.jsx';
import { Badge, Button, Card, ConfirmDialog, useAsync, useToast } from './ui.jsx';

const BLOCK_KM = { NOT_DRIVER: 'មិនមែនជាអ្នកបើកបរ', INACTIVE: 'គណនីមិនសកម្ម', NO_LICENCE: 'មិនទាន់មានលេខប័ណ្ណបើកបរ', LICENCE_EXPIRED: 'ប័ណ្ណបើកបរផុតកំណត់', ON_LEAVE: 'អ្នកកំពុងច្បាប់' };

export default function MyVehicle() {
  const { lang } = useI18n();
  const km = lang === 'km';
  const toast = useToast();
  const me = useAsync(() => api.get('/fleet/me'), []);
  const [pick, setPick] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmBack, setConfirmBack] = useState(false);
  const d = me.data;
  if (!d?.driver) return null;
  const v = d.vehicle;

  const take = async () => {
    setBusy(true);
    try { await api.post('/fleet/me/take', { vehicle_id: pick }); toast.success(km ? 'អ្នកបានទទួលឡាន' : 'Vehicle is yours now'); setPick(''); me.reload(); }
    catch (e) { toast.error(e); me.reload(); } finally { setBusy(false); }
  };
  const handBack = async () => {
    try { await api.post('/fleet/me/release'); toast.success(km ? 'បានប្រគល់ឡានវិញ' : 'Vehicle handed back'); me.reload(); }
    catch (e) { toast.error(e); throw e; }
  };

  return (
    <Card title={km ? 'ឡានរបស់ខ្ញុំ' : 'My vehicle'} icon={SteeringWheel}
      subtitle={d.licence?.licence_no && `${km ? 'ប័ណ្ណបើកបរ' : 'Licence'} ${d.licence.licence_no}${d.licence.licence_expiry ? ` · ${km ? 'ផុតកំណត់' : 'expires'} ${date(d.licence.licence_expiry, lang)}` : ''}`}>
      {v ? (
        <div className="space-y-3">
          <VehicleInfoCard v={v} hideHolder>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <Badge tone={v.holder_role === 'SUBSTITUTE' ? 'amber' : 'blue'} dot={false}>{v.holder_role === 'SUBSTITUTE' ? (km ? 'អ្នកជំនួស' : 'Substitute') : (km ? 'អ្នកបើកប្រចាំ' : 'Regular driver')}</Badge>
              <span className="text-slate-500">{km ? 'ចាប់ពី' : 'since'} {date(v.start_date, lang)}{v.planned_end && <> · {km ? 'ដល់' : 'until'} {date(v.planned_end, lang)}</>}</span>
            </div>
          </VehicleInfoCard>
          <Button variant="outline" size="sm" icon={Undo2} onClick={() => setConfirmBack(true)}>{km ? 'ប្រគល់ឡានវិញ' : 'Hand the vehicle back'}</Button>
        </div>
      ) : d.blocked ? (
        <p className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>{km ? `មិនអាចយកឡានបានទេ៖ ${BLOCK_KM[d.blocked.code] || d.blocked.message}` : `You cannot take a vehicle: ${d.blocked.message}`}</span>
        </p>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-slate-500">{km ? `អ្នកមិនទាន់កាន់ឡានទេ។ ជ្រើសផ្លាកលេខឡានទំនេរ (${d.free.length}) ដើម្បីទទួលយក។` : `You hold no vehicle. Pick a free one by plate (${d.free.length} free).`}</p>
          <VehiclePicker value={pick} onChange={(id) => setPick(id)} vehicles={d.free} />
          <Button icon={KeyRound} disabled={!pick} loading={busy} onClick={take}>{km ? 'ទទួលឡាននេះ' : 'Take this vehicle'}</Button>
        </div>
      )}
      <ConfirmDialog open={confirmBack} onClose={() => setConfirmBack(false)} title={km ? 'ប្រគល់ឡានវិញ?' : 'Hand the vehicle back?'}
        message={v?.holder_role === 'SUBSTITUTE'
          ? (km ? 'ឡាននឹងត្រឡប់ទៅអ្នកបើកប្រចាំវិញ ប្រសិនបើគាត់អាចបើកបាន។' : 'The vehicle goes back to the regular driver if they can drive.')
          : (km ? 'ឡាននឹងនៅទំនេរ ហើយអ្នកផ្សេងអាចយកបាន។' : 'The vehicle becomes free for someone else.')}
        onConfirm={handBack} />
    </Card>
  );
}
