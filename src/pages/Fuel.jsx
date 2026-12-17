// Fuel is counted per work place and job ("this site / this job used X liters = $Y"), not per machine or crew.
import { useState } from 'react';
import { Arrange } from '../components/Arrange.jsx';
import { Fuel as FuelIcon, MapPin, ClipboardList, Construction } from 'lucide-react';
import { api } from '../lib/api.js';
import { useI18n, useEnum } from '../lib/i18n.jsx';
import { date, money, num, thisMonth, todayKH } from '../lib/format.js';
import { activePrjOpts, prjOpts, enumOpts, CURRENCIES } from '../lib/options.js';
import { CrudPage } from '../components/CrudPage.jsx';
import { Badge, Card, ErrorBox, Loading, cx, useAsync } from '../components/ui.jsx';
import { moneyColumn } from '../components/cells.jsx';

const siteOpts = (l, v, km) => (l.sites || []).filter((s) => !v?.project_id || s.project_id === v.project_id)
  .map((s) => ({ value: s.id, label: `${(km && s.name_km) || s.name}${s.chainage ? ` · ${s.chainage}` : ''}` }));
const jobOpts = (l, v) => (l.workOrders || []).filter((w) => !v?.project_id || !w.project_id || w.project_id === v.project_id)
  .map((w) => ({ value: w.id, label: `${w.wo_no} · ${w.title}` }));

/** Place name of a record or a summary row: site → job → note, else the project. */
function Place({ r, km, label }) {
  const site = r.site_id ? (km && r.site_name_km) || r.site_name : null;
  const job = r.work_order_id ? `${r.wo_no} · ${r.wo_title}` : null;
  return (
    <div className="flex items-center gap-2.5">
      <span className={cx('grid size-9 shrink-0 place-items-center rounded-lg', site ? 'bg-emerald-100 text-emerald-700' : job ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-500')}>
        {site ? <MapPin className="size-4" /> : job ? <ClipboardList className="size-4" /> : <Construction className="size-4" />}
      </span>
      <div className="min-w-0">
        <div className="truncate font-semibold">{site || job || r.work_note || r.project_name || (km ? 'ការដ្ឋានទូទៅ' : 'Whole project')}</div>
        <div className="truncate text-[11px] text-slate-400">
          {[r.project_code, !site && !job && (km ? 'ការដ្ឋានទូទៅ' : 'whole project'), site && r.site_type && label(r.site_type), site && job, (site || job) && r.work_note,
            r.vehicle_code && `${r.vehicle_code}`, r.crew_code && `${r.crew_code}`].filter(Boolean).join(' · ')}
        </div>
      </div>
    </div>
  );
}

/** "Where did the fuel go?" — liters and money per site / job for 1, 3 or 6 months. */
function FuelByPlace({ km, label, lang }) {
  const [month, setMonth] = useState(thisMonth());
  const [months, setMonths] = useState(1);
  const q = useAsync(() => api.get(`/fuel-by-place?month=${month}&months=${months}`), [month, months]);
  const rows = q.data?.rows || [];
  const total = rows.reduce((s, r) => s + Number(r.amount_usd || 0), 0);
  const liters = rows.reduce((s, r) => s + Number(r.liters || 0), 0);
  const max = Math.max(1, ...rows.map((r) => Number(r.amount_usd || 0)));
  return (
    <Card icon={MapPin} title={km ? 'ប្រេងតាមកន្លែង និងការងារ' : 'Fuel by work place and job'}
      subtitle={km ? 'កន្លែងមួយ ការងារមួយ ចំណាយប្រេងអស់ប៉ុន្មាន' : 'How much fuel each site and job used'}
      action={<div className="flex items-center gap-2">
        <input type="month" className="input h-9 w-40" value={month} max={thisMonth()} onChange={(e) => e.target.value && setMonth(e.target.value)} />
        <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs font-semibold">
          {[1, 3, 6].map((n) => <button key={n} type="button" onClick={() => setMonths(n)} className={cx('rounded-md px-2.5 py-1.5', months === n ? 'bg-white text-navy-800 shadow-sm' : 'text-slate-500')}>{n} {km ? 'ខែ' : 'mo'}</button>)}
        </div>
      </div>}>
      {q.error ? <ErrorBox error={q.error} onRetry={q.reload} /> : !q.data ? <Loading rows={3} /> : !rows.length ? (
        <p className="py-6 text-center text-sm text-slate-500">{km ? 'មិនទាន់មានការចាក់ប្រេងក្នុងរយៈពេលនេះ' : 'No fuel recorded in this period'}</p>
      ) : (
        <>
          <div className="mb-4 grid grid-cols-3 gap-3 text-center">
            {[[km ? 'ចំណាយសរុប' : 'Total spent', money(total)], [km ? 'លីត្រសរុប' : 'Total liters', `${num(liters, 0)} L`], [km ? 'កន្លែង / ការងារ' : 'Places / jobs', rows.length]].map(([l, v]) => (
              <div key={l} className="rounded-xl bg-slate-50 px-3 py-2.5"><div className="text-[11px] text-slate-500">{l}</div><div className="text-lg font-bold text-navy-800">{v}</div></div>
            ))}
          </div>
          <ul className="space-y-2.5">
            {rows.map((r, i) => (
              <li key={i} className="rounded-xl border border-slate-100 px-3 py-2.5">
                <div className="flex items-center gap-3">
                  <div className="min-w-0 flex-1"><Place r={r} km={km} label={label} /></div>
                  <div className="text-right">
                    <div className="font-bold text-navy-800">{money(r.amount_usd)}</div>
                    <div className="text-[11px] text-slate-500">{num(r.liters, 0)} L · {r.fills} {km ? 'ដង' : 'fills'} · {date(r.last_date, lang)}</div>
                  </div>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-amber-500" style={{ width: `${(Number(r.amount_usd) / max) * 100}%` }} /></div>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

export default function FuelPage() {
  const { t, lang } = useI18n();
  const km = lang === 'km';
  const label = useEnum();
  const columns = [
    { key: 'fuel_no', label: '#', sortable: true, render: (r) => <span className="font-mono text-xs font-semibold">{r.fuel_no}</span> },
    { key: 'fuel_date', label: t('date'), sortable: true, render: (r) => date(r.fuel_date, lang) },
    { key: 'site_name', label: km ? 'កន្លែង / ការងារ' : 'Place / job', exportValue: (r) => [r.project_code, r.site_name, r.wo_no, r.work_note].filter(Boolean).join(' · '),
      render: (r) => <Place r={r} km={km} label={label} /> },
    { key: 'project_name', label: t('project'), render: (r) => <span className="text-xs">{r.project_name || '—'}</span> },
    { key: 'fuel_type', label: km ? 'ប្រេង' : 'Fuel', render: (r) => label(r.fuel_type) },
    { key: 'liters', label: km ? 'លីត្រ' : 'Liters', align: 'right', type: 'number', sortable: true },
    moneyColumn('unit_price', km ? 'តម្លៃ/លីត្រ' : 'Price / L'),
    moneyColumn('total_amount', t('total')),
    { key: 'supplier', label: km ? 'ស្ថានីយ' : 'Station', render: (r) => <span className="text-xs">{r.supplier || '—'}</span> },
    { key: 'approval_status', label: km ? 'ការអនុម័ត' : 'Approval', render: (r) => <Badge status={r.approval_status} /> },
  ];
  const fields = [
    { name: 'fuel_date', label: t('date'), type: 'date', required: true },
    { name: 'project_id', label: km ? 'គម្រោង (ការដ្ឋាន)' : 'Project (work site)', type: 'select', required: true, optionsFrom: activePrjOpts },
    { name: 'site_id', label: km ? 'កន្លែងការងារ' : 'Work place', type: 'select', optionsFrom: (l, v) => siteOpts(l, v, km),
      hint: km ? 'ស្ពាន លូ កំណាត់ផ្លូវ ជំរុំ… (ទុកទទេ = ការដ្ឋានទូទៅ)' : 'Bridge, culvert, road section, camp… (blank = whole project)' },
    { name: 'work_order_id', label: km ? 'ការងារ (ស្រេចចិត្ត)' : 'Job (optional)', type: 'select', optionsFrom: jobOpts },
    { name: 'work_note', label: km ? 'ប្រើសម្រាប់ការងារអ្វី' : 'What it was for', span: 2,
      hint: km ? 'ឧ. ចាក់ដីបង្ហាប់ គ.ម ១២+៣០០' : 'e.g. compacting fill at KM 12+300' },
    { name: 'fuel_type', label: km ? 'ប្រភេទប្រេង' : 'Fuel type', type: 'select', required: true, options: enumOpts(['DIESEL', 'GASOLINE'], label) },
    { name: 'currency', label: t('currency'), type: 'select', required: true, options: CURRENCIES },
    { name: 'liters', label: km ? 'លីត្រ' : 'Liters', type: 'number', required: true, step: '0.01' },
    { name: 'unit_price', label: km ? 'តម្លៃក្នុងមួយលីត្រ' : 'Unit price per liter', type: 'number', required: true, step: '0.0001', hint: km ? 'សរុបគណនាដោយម៉ាស៊ីនមេ' : 'Total is calculated on the server' },
    { name: 'supplier', label: km ? 'ស្ថានីយប្រេង' : 'Fuel station / supplier', span: 2 },
  ];
  return (
    <Arrange id="fuel" boxes={[
      { key: 'byPlace', en: 'Fuel by place', km: 'ប្រេងតាមកន្លែង', node: <FuelByPlace km={km} label={label} lang={lang} /> },
      { key: 'list', en: 'Fuel records', km: 'បញ្ជីប្រេង', node: <>
      <CrudPage icon={FuelIcon} title={t('fuel')} module="fuel" endpoint="/fuel" exportName="Fuel_Records"
        subtitle={km ? 'កត់ត្រាប្រេងតាមកន្លែង និងការងារ — មិនចាំបាច់តាមគ្រឿងចក្រនីមួយៗទេ។ កំណត់ត្រានីមួយៗបង្កើតចំណាយដែលគណនេយ្យត្រូវអនុម័ត។'
          : 'Fuel is recorded per work place and job — not per machine. Each record creates an expense for accounting to approve.'}
        columns={columns} fields={fields} canEditRow={(r) => r.approval_status !== 'APPROVED'} newLabel={t('addFuel')}
        defaults={() => ({ fuel_date: todayKH(), fuel_type: 'DIESEL', currency: 'USD' })}
        filters={[
          { name: 'month', type: 'month', default: thisMonth() },
          { name: 'project_id', label: t('project'), optionsFrom: prjOpts },
          { name: 'site_id', label: km ? 'កន្លែងការងារ' : 'Work place', optionsFrom: (l) => siteOpts(l, null, km) },
        ]} />
      </> },
    ]} />
  );
}
