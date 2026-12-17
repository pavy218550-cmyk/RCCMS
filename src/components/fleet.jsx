// Small visual pieces shared by the equipment list and detail pages.
import { motion } from 'framer-motion';
import { useEnum } from '../lib/i18n.jsx';
import { cx } from './ui.jsx';

export const STATUS_DOT = { AVAILABLE: 'bg-green-500', IN_USE: 'bg-blue-500', MAINTENANCE: 'bg-amber-400', OUT_OF_SERVICE: 'bg-red-500', RETIRED: 'bg-slate-400' };

/** Frosted status pill for use on top of photos. */
export function StatusPill({ status, className }) {
  const label = useEnum();
  return (
    <span className={cx('inline-flex items-center gap-1.5 rounded-full bg-black/45 px-2.5 py-1 text-[11px] font-bold text-white ring-1 ring-white/25 backdrop-blur-md', className)}>
      <span className={cx('size-2 rounded-full', STATUS_DOT[status] || 'bg-slate-400', status === 'IN_USE' && 'animate-pulse')} />{label(status)}
    </span>
  );
}

/** Cambodian-style number plate (province + number). */
export function Plate({ value, className }) {
  if (!value) return null;
  const [prov, ...rest] = String(value).split(/\s+/);
  return (
    <span className={cx('plate inline-flex items-stretch overflow-hidden rounded-md border-2 border-[#1d4ed8] bg-white font-mono text-[11px] font-extrabold leading-none text-[#1d4ed8] shadow-sm', className)}>
      {rest.length ? <><span className="grid place-items-center bg-[#1d4ed8] px-1.5 text-[9px] text-white">{prov}</span><span className="px-1.5 py-1">{rest.join(' ')}</span></> : <span className="px-1.5 py-1">{prov}</span>}
    </span>
  );
}

/**
 * Service gauge: hours run since the last service against the service interval.
 * Green under 70 %, yellow to 90 %, red above — the same thresholds as the list.
 */
export function ServiceRing({ used = 0, interval = 0, size = 150, label, sub }) {
  const pct = interval ? Math.min(100, (used / interval) * 100) : 0;
  const color = pct >= 90 ? '#ef4444' : pct >= 70 ? '#f59e0b' : '#22c55e';
  const r = (size - 16) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth="12" className="stroke-slate-100" />
        <motion.circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth="12" strokeLinecap="round"
          strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - pct / 100) }} transition={{ duration: 1.2, ease: 'easeOut' }} />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <div>
          <div className="font-display text-3xl font-extrabold text-navy-800">{Math.round(pct)}%</div>
          {label && <div className="text-[11px] font-semibold text-slate-500">{label}</div>}
          {sub && <div className="text-[10px] text-slate-400">{sub}</div>}
        </div>
      </div>
    </div>
  );
}
