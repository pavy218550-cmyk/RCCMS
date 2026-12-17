// Pick a vehicle by typing its number plate (or machine code / name) and see its details at once.
// Works the same for every kind of machine: trucks with plates and site machines that only have a code.
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Search, X, Gauge, Fuel, UserRound, MapPin } from 'lucide-react';
import { useAuth } from '../lib/auth.jsx';
import { useEnum, useI18n } from '../lib/i18n.jsx';
import { num } from '../lib/format.js';
import { equipmentPhoto } from './brand.jsx';
import { Plate, STATUS_DOT } from './fleet.jsx';
import { cx } from './ui.jsx';

/** "PP 3E-4521", "pp3e 4521" and "3E4521" all match the same plate. */
export const plateKey = (s) => String(s || '').toLowerCase().replace(/[\s\-._/]+/g, '');

const matches = (v, q) => {
  if (!q) return true;
  const k = plateKey(q);
  return [v.plate_no, v.code, v.name, v.brand, v.model].some((x) => plateKey(x).includes(k));
};

/** Compact info card for one vehicle; the same layout for every type of machine. */
export function VehicleInfoCard({ v, className, children, hideHolder = false }) {
  const { tr, lang } = useI18n();
  const label = useEnum();
  if (!v) return null;
  const km = lang === 'km';
  const holder = v.holder ? tr(v.holder) : (km ? v.driver_name_km || v.driver_name : v.driver_name || v.driver_name_km);
  return (
    <div className={cx('flex gap-3 rounded-xl border border-slate-200/80 bg-white/70 p-2.5', className)}>
      <img src={equipmentPhoto(v)} alt="" className="h-20 w-24 shrink-0 rounded-lg object-cover" loading="lazy" />
      <div className="min-w-0 flex-1 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {v.plate_no ? <Plate value={v.plate_no} /> : <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-bold text-slate-600">{km ? 'គ្មានស្លាក' : 'No plate'}</span>}
          <span className="font-bold text-navy-800">{v.code}</span>
          <span className="inline-flex items-center gap-1 text-slate-500"><span className={cx('size-2 rounded-full', STATUS_DOT[v.status])} />{label(v.status)}</span>
        </div>
        <div className="mt-1 truncate font-semibold text-slate-700">{v.name}</div>
        <div className="truncate text-slate-500">{label(v.vehicle_type)}{v.brand ? ` · ${v.brand}` : ''}{v.model ? ` ${v.model}` : ''}{v.manufacture_year ? ` · ${v.manufacture_year}` : ''}</div>
        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-slate-500">
          {!hideHolder && <span className="inline-flex items-center gap-1"><UserRound className="size-3" />{holder || (km ? 'គ្មានអ្នកកាន់' : 'No driver')}</span>}
          {(v.project_code || v.project_name) && <span className="inline-flex items-center gap-1"><MapPin className="size-3" />{v.project_code || v.project_name}</span>}
          {Number(v.engine_hours) > 0 && <span className="inline-flex items-center gap-1"><Gauge className="size-3" />{num(v.engine_hours)} h</span>}
          {Number(v.odometer_km) > 0 && <span>{num(v.odometer_km)} km</span>}
          {v.fuel_type && <span className="inline-flex items-center gap-1"><Fuel className="size-3" />{label(v.fuel_type)}</span>}
        </div>
        {children}
      </div>
    </div>
  );
}

/**
 * Searchable vehicle picker.
 * value: vehicle id; onChange(id, vehicle). `vehicles` defaults to the shared lookups list.
 * `filter(v)` limits the choices (e.g. only free vehicles); `card` shows the info card under the input.
 */
export function VehiclePicker({ value, onChange, vehicles, filter, card = true, required, disabled, autoFocus, placeholder }) {
  const { lookups } = useAuth();
  const { lang } = useI18n();
  const label = useEnum();
  const km = lang === 'km';
  const list = useMemo(() => (vehicles || lookups?.vehicles || []).filter((v) => !filter || filter(v)), [vehicles, lookups, filter]);
  const selected = list.find((v) => v.id === value) || (vehicles || lookups?.vehicles || []).find((v) => v.id === value) || null;
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const box = useRef(null);
  const listId = useId();
  const shown = useMemo(() => list.filter((v) => matches(v, q)).slice(0, 60), [list, q]);

  useEffect(() => { setHi(0); }, [q]);
  useEffect(() => {
    if (!open) return;
    const close = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);

  const choose = (v) => { onChange?.(v?.id || '', v || null); setQ(''); setOpen(false); };
  const onKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setHi((h) => Math.min(h + 1, shown.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
    else if (e.key === 'Enter' && open && shown[hi]) { e.preventDefault(); choose(shown[hi]); }
    else if (e.key === 'Escape') setOpen(false);
  };

  return (
    <div ref={box} className="relative">
      {selected && !open ? (
        <button type="button" disabled={disabled} onClick={() => setOpen(true)}
          className="input flex w-full items-center gap-2 text-left">
          {selected.plate_no && <Plate value={selected.plate_no} />}
          <span className="truncate font-semibold">{selected.code} · {selected.name}</span>
          {!required && !disabled && (
            <span role="button" tabIndex={-1} aria-label={km ? 'សម្អាត' : 'Clear'} onClick={(e) => { e.stopPropagation(); choose(null); }}
              className="ml-auto rounded-full p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><X className="size-4" /></span>
          )}
        </button>
      ) : (
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <input className="input pl-9" value={q} disabled={disabled} autoFocus={autoFocus || open}
            role="combobox" aria-expanded={open} aria-controls={listId} aria-autocomplete="list"
            placeholder={placeholder || (km ? 'វាយផ្លាកលេខ ឬលេខកូដ… ឧ. 3E-4521' : 'Type plate or code… e.g. 3E-4521')}
            onFocus={() => setOpen(true)} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onKeyDown={onKey} />
          {/* Keeps native "required" validation working while the visible input is a search box. */}
          {required && <input tabIndex={-1} aria-hidden className="pointer-events-none absolute inset-0 opacity-0" value={value || ''} required onChange={() => {}} />}
        </div>
      )}

      {open && (
        <ul id={listId} role="listbox" className="glass-panel absolute inset-x-0 top-full z-30 mt-1 max-h-72 overflow-y-auto rounded-xl p-1 shadow-xl scroll-thin-light">
          {shown.length === 0 && <li className="px-3 py-4 text-center text-sm text-slate-400">{km ? 'រកមិនឃើញ' : 'No vehicle found'}</li>}
          {shown.map((v, i) => (
            <li key={v.id} role="option" aria-selected={v.id === value}
              onPointerDown={(e) => e.preventDefault()} onClick={() => choose(v)} onMouseEnter={() => setHi(i)}
              className={cx('flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5', i === hi ? 'bg-brand/15' : 'hover:bg-slate-100/70', v.id === value && 'ring-1 ring-brand')}>
              <img src={equipmentPhoto(v)} alt="" className="h-9 w-12 shrink-0 rounded-md object-cover" loading="lazy" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  {v.plate_no ? <Plate value={v.plate_no} /> : <span className="font-mono text-[11px] font-bold text-slate-400">—</span>}
                  <span className="text-xs font-bold text-navy-800">{v.code}</span>
                </div>
                <div className="truncate text-xs text-slate-500">{v.name} · {label(v.vehicle_type)}</div>
              </div>
              <div className="shrink-0 text-right text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1"><span className={cx('size-2 rounded-full', STATUS_DOT[v.status])} />{label(v.status)}</span>
                {(v.driver_name || v.holder) && <div className="max-w-28 truncate">{v.holder ? (km ? v.holder.name_km : v.holder.name_en) : (km ? v.driver_name_km || v.driver_name : v.driver_name)}</div>}
              </div>
            </li>
          ))}
        </ul>
      )}

      {card && selected && !open && <VehicleInfoCard v={selected} className="mt-2" />}
    </div>
  );
}
