import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, animate, useInView } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Info, Loader2, X, XCircle, Inbox, SearchX, ArrowLeft } from 'lucide-react';
import { useEnum, useI18n } from '../lib/i18n.jsx';
import { initials } from '../lib/format.js';
import { apiUrl } from '../lib/api.js';
import { useTilt } from './useTilt.js';

export const cx = (...a) => a.filter(Boolean).join(' ');

// ---------------- Buttons ----------------
const BTN = {
  primary: 'bg-gradient-to-b from-amber-300 to-brand text-navy-900 shadow-md shadow-amber-500/30 ring-1 ring-inset ring-amber-500/40 hover:from-amber-200 hover:to-amber-400',
  navy: 'bg-gradient-to-b from-navy-600 to-navy-800 text-white shadow-md shadow-navy-900/25 hover:from-navy-600 hover:to-navy-700',
  outline: 'border border-slate-200 bg-white text-slate-700 shadow-sm hover:border-slate-300 hover:bg-slate-50',
  ghost: 'text-slate-600 hover:bg-slate-100',
  success: 'bg-gradient-to-b from-green-500 to-green-600 text-white shadow-md shadow-green-600/25 hover:from-green-500 hover:to-green-700',
  danger: 'bg-gradient-to-b from-rose-500 to-red-600 text-white shadow-md shadow-red-600/25 hover:to-red-700',
  soft: 'bg-blue-50 text-blue-700 hover:bg-blue-100',
  glass: 'bg-white/15 text-white ring-1 ring-inset ring-white/25 backdrop-blur hover:bg-white/25',
};
export function Button({ variant = 'primary', size = 'md', icon: Icon, loading, className, children, ...p }) {
  const sz = size === 'sm' ? 'h-8 px-3 text-xs gap-1.5' : size === 'lg' ? 'h-11 px-5 text-sm gap-2' : 'h-9 px-4 text-sm gap-2';
  return (
    <button {...p} disabled={p.disabled || loading}
      className={cx('focus-ring inline-flex items-center justify-center rounded-xl font-semibold transition active:scale-[.97] disabled:opacity-60 whitespace-nowrap', sz, BTN[variant], className)}>
      {loading ? <Loader2 className="size-4 animate-spin" /> : Icon ? <Icon className="size-4" /> : null}
      {children}
    </button>
  );
}

// ---------------- Card ----------------
// One look everywhere: navy tile with a yellow icon (the brand pair). Colour is not used to tell sections apart.
const CARD_TILE = 'from-navy-600 to-navy-900 text-brand';
export function Card({ className, children, title, subtitle, icon: Icon, action, padded = true, iconTone, ...p }) {
  return (
    <motion.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}
      className={cx('glass-card rounded-2xl', padded && 'p-5', className)} {...p}>
      {(title || action) && (
        <header className={cx('mb-4 flex items-start justify-between gap-3', !padded && 'px-5 pt-5')}>
          <div className="flex items-center gap-2.5 min-w-0">
            {Icon && <span className={cx('icon-tile grid size-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br shadow-md', iconTone || CARD_TILE)}><Icon className="size-[18px]" /></span>}
            <div className="min-w-0">
              <h2 className="font-display truncate text-base font-bold text-navy-800">{title}</h2>
              {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
            </div>
          </div>
          {action}
        </header>
      )}
      {children}
    </motion.section>
  );
}

// ---------------- Badge ----------------
const TONES = {
  green: 'bg-green-100 text-green-800 ring-green-600/25', red: 'bg-red-100 text-red-800 ring-red-600/25',
  amber: 'bg-amber-100 text-amber-800 ring-amber-600/30', blue: 'bg-blue-100 text-blue-800 ring-blue-600/25',
  slate: 'bg-slate-100 text-slate-600 ring-slate-500/20', purple: 'bg-purple-100 text-purple-800 ring-purple-600/25',
  navy: 'bg-navy-800 text-white ring-navy-800',
};
const STATUS_TONE = {
  ACTIVE: 'green', PRESENT: 'green', APPROVED: 'green', PAID: 'green', COMPLETED: 'green', AVAILABLE: 'green', VERIFIED: 'green', Y: 'amber',
  PENDING: 'amber', REVIEW: 'amber', DRAFT: 'slate', LEAVE: 'blue', ON_LEAVE: 'blue', HOLIDAY: 'purple', IN_USE: 'blue', IN_PROGRESS: 'blue',
  PLANNING: 'purple', SCHEDULED: 'purple', LOCKED: 'navy', ABSENT: 'red', REJECTED: 'red', CANCELLED: 'slate', TERMINATED: 'red', RESIGNED: 'slate',
  MAINTENANCE: 'amber', OUT_OF_SERVICE: 'red', RETIRED: 'slate', ON_HOLD: 'amber', PAUSED: 'amber', ENDED: 'slate', UNPAID: 'amber', DISABLED: 'red', INACTIVE: 'slate',
  'NOT RECORDED': 'slate', SUBMITTED: 'amber', ARCHIVED: 'slate', OPEN: 'blue', DONE: 'green', CLOSED: 'green', INVESTIGATING: 'amber',
  URGENT: 'red', HIGH: 'amber', NORMAL: 'slate', LOW: 'slate', CRITICAL: 'red', SERIOUS: 'red', MODERATE: 'amber', MINOR: 'slate', IMPORTANT: 'amber', INFO: 'blue',
  INJURY: 'red', NEAR_MISS: 'amber', EQUIPMENT_DAMAGE: 'amber', VEHICLE_ACCIDENT: 'red', ENVIRONMENT: 'purple',
};
export function Badge({ children, tone, status, className, dot = true }) {
  const label = useEnum();
  const t = tone || STATUS_TONE[status] || 'slate';
  return (
    <span className={cx('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold ring-1 ring-inset', TONES[t], className)}>
      {dot && <span className="size-1.5 rounded-full bg-current" />}
      {children ?? label(status)}
    </span>
  );
}

// ---------------- Avatar ----------------
// Initials avatars stay in the brand pair (navy / yellow) instead of a rainbow.
const AV_COLORS = ['bg-gradient-to-br from-navy-600 to-navy-900 !text-brand', 'bg-gradient-to-br from-amber-300 to-brand !text-navy-900', 'bg-gradient-to-br from-slate-500 to-navy-700 !text-white'];
export function Avatar({ name = '', src, size = 36, className }) {
  const c = AV_COLORS[(name.charCodeAt(0) || 0) % AV_COLORS.length];
  // Resolve a server-relative photo to the API origin (SPA and API are on different hosts),
  // and fall back to initials if the image ever fails to load — never a blank/broken avatar.
  const url = src && typeof src === 'string' && src.startsWith('/api/') ? apiUrl(src) : src;
  const [broken, setBroken] = useState(false);
  useEffect(() => { setBroken(false); }, [url]);
  if (url && !broken) return <img src={url} alt="" onError={() => setBroken(true)} style={{ width: size, height: size }} className={cx('shrink-0 rounded-full object-cover ring-2 ring-white', className)} />;
  return (
    <div style={{ width: size, height: size, fontSize: size * 0.36 }} className={cx('grid shrink-0 place-items-center rounded-full font-bold text-white ring-2 ring-white', c, className)}>
      {initials(name)}
    </div>
  );
}

// ---------------- Progress ----------------
export function Progress({ value = 0, tone = 'bg-brand', className, height = 'h-2' }) {
  return (
    <div className={cx('w-full overflow-hidden rounded-full bg-slate-100', height, className)}>
      <motion.div initial={{ width: 0 }} animate={{ width: `${Math.min(100, Math.max(0, value))}%` }} transition={{ duration: 1, ease: 'easeOut' }}
        className={cx('h-full rounded-full', tone)} />
    </div>
  );
}

// ---------------- Count-up number ----------------
export function CountUp({ value, format = (v) => Math.round(v).toLocaleString('en-US'), duration = 1.1 }) {
  const ref = useRef(null);
  const inView = useInView(ref, { once: true });
  const [v, setV] = useState(0);
  useEffect(() => {
    if (!inView || value == null) return;
    const c = animate(0, Number(value), { duration, ease: 'easeOut', onUpdate: setV });
    return () => c.stop();
  }, [inView, value, duration]);
  return <span ref={ref}>{format(v)}</span>;
}

// ---------------- Stat card (like the design: icon tile + big number) ----------------
// Every stat card is the same navy card; only the icon tile carries meaning (yellow = normal, green = good, red = needs attention).
const STAT_ICON = {
  blue: 'bg-brand text-navy-900', amber: 'bg-brand text-navy-900', purple: 'bg-brand text-navy-900', teal: 'bg-brand text-navy-900',
  green: 'bg-emerald-500 text-white', red: 'bg-red-500 text-white',
};
export function StatCard({ icon: Icon, label, value, format, sub, subTone = 'text-green-600', tone = 'blue', onClick, delay = 0 }) {
  const iconCls = STAT_ICON[tone] || STAT_ICON.blue;
  const tilt = useTilt({ max: 9 });
  return (
    <motion.button type="button" onClick={onClick} ref={tilt.outer} onPointerMove={tilt.onPointerMove} onPointerLeave={tilt.onPointerLeave}
      initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay, duration: 0.4 }}
      whileHover={{ y: -4 }} className={cx('stat-card group relative block w-full overflow-hidden rounded-2xl bg-gradient-to-br from-navy-700 via-navy-800 to-navy-950 p-4 text-left text-white shadow-lg shadow-navy-900/25 transition [perspective:900px]', onClick ? 'cursor-pointer' : 'cursor-default')}>
      <div ref={tilt.inner} className="relative flex w-full items-center gap-4 transition-transform duration-200 ease-out [transform-style:preserve-3d] will-change-transform">
        <span className="stat-brush pointer-events-none absolute -right-10 -top-6 h-24 w-56 opacity-25" />
        <Icon className="pointer-events-none absolute -bottom-3 -right-2 size-20 text-white/10 transition duration-500 group-hover:-rotate-12 group-hover:scale-110" strokeWidth={1.6} />
        <div className={cx('stat-icon relative grid size-12 shrink-0 place-items-center rounded-xl shadow-lg transition group-hover:scale-105 sm:size-14 sm:rounded-2xl [transform:translateZ(45px)]', iconCls)}>
          <Icon className="size-6 sm:size-7" strokeWidth={2.2} />
        </div>
        <div className="relative min-w-0 [transform:translateZ(28px)]">
          <div className="stat-num font-display truncate text-2xl font-extrabold"><CountUp value={value} format={format} /></div>
          <div className="truncate text-[13px] font-semibold text-white/90">{label}</div>
          {sub && <div className="stat-sub mt-1 inline-flex max-w-full truncate rounded-full bg-brand/15 px-2 py-0.5 text-[11px] font-semibold text-amber-300">{sub}</div>}
        </div>
        <span ref={tilt.glareRef} className="pointer-events-none absolute inset-0 rounded-2xl opacity-0 transition-opacity duration-200" />
      </div>
    </motion.button>
  );
}

// ---------------- Page header ----------------
export function PageHeader({ icon: Icon, title, subtitle, actions }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3 sm:mb-6 sm:gap-4">
      <div className="flex min-w-0 items-center gap-3">
        {Icon && (
          <motion.div initial={{ scale: 0.6, rotate: -10 }} animate={{ scale: 1, rotate: 0 }} className="icon-tile grid size-10 shrink-0 place-items-center rounded-2xl sm:size-12 bg-gradient-to-br from-amber-300 via-brand to-orange-500 text-navy-900 shadow-lg shadow-amber-500/30">
            <Icon className="size-5 sm:size-6" />
          </motion.div>
        )}
        <div className="min-w-0">
          <h1 className="font-display text-xl font-extrabold text-navy-800 sm:text-2xl">{title}</h1>
          {subtitle && <p className="line-clamp-2 text-xs text-slate-500 sm:line-clamp-none sm:text-sm">{subtitle}</p>}
          <div className="title-bar mt-1.5 h-1 w-14 rounded-full bg-gradient-to-r from-brand to-orange-500" />
        </div>
      </div>
      {actions && <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto [&>*]:flex-1 sm:[&>*]:flex-none">{actions}</div>}
    </div>
  );
}

// ---------------- States ----------------
export const Spinner = ({ className }) => <Loader2 className={cx('size-5 animate-spin text-brand', className)} />;
export function Loading({ rows = 4 }) {
  return <div className="space-y-3">{Array.from({ length: rows }).map((_, i) => <div key={i} className="skeleton h-10 rounded-lg" />)}</div>;
}
export function Empty({ title, hint, icon: Icon = Inbox, action }) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-12 text-center">
      <div className="grid size-14 place-items-center rounded-2xl bg-brand-light text-brand-dark"><Icon className="size-6" /></div>
      <p className="font-semibold text-slate-700">{title || t('noData')}</p>
      {hint && <p className="max-w-sm text-sm text-slate-500">{hint}</p>}
      {action}
    </div>
  );
}
export function ErrorBox({ error, onRetry, backTo }) {
  const { lang } = useI18n();
  if (!error) return null;
  // A record that no longer exists (deleted, or an old link / bookmark): explain it and offer a way back.
  if (error.status === 404) {
    const km = lang === 'km';
    return (
      <div className="glass-card mx-auto mt-6 max-w-md rounded-2xl p-8 text-center">
        <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-gradient-to-br from-navy-600 to-navy-900 text-brand shadow-lg"><SearchX className="size-7" /></span>
        <h2 className="mt-4 font-display text-lg font-extrabold text-navy-800">{km ? 'រកមិនឃើញទិន្នន័យនេះទេ' : 'This record was not found'}</h2>
        <p className="mt-1 text-sm text-slate-500">{km ? 'វាអាចត្រូវបានលុប ឬតំណភ្ជាប់នេះចាស់ហើយ។' : 'It may have been deleted, or this link is out of date.'}</p>
        <a href={backTo || '/'} className="mt-5 inline-flex h-9 items-center gap-2 rounded-xl bg-gradient-to-b from-amber-300 to-brand px-4 text-sm font-semibold text-navy-900 shadow-md">
          <ArrowLeft className="size-4" />{km ? 'ត្រឡប់ក្រោយ' : 'Go back'}
        </a>
      </div>
    );
  }
  return (
    <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
      <XCircle className="mt-0.5 size-5 shrink-0" />
      <div className="flex-1">
        <p className="font-semibold">{error.message || String(error)}</p>
        {error.details?.length > 0 && <ul className="mt-1 list-disc pl-5">{error.details.map((d, i) => <li key={i}>{d.field}: {d.message}</li>)}</ul>}
      </div>
      {onRetry && <Button size="sm" variant="outline" onClick={onRetry}>Retry</Button>}
    </div>
  );
}

// ---------------- Modal ----------------
export function Modal({ open, onClose, title, children, footer, size = 'md' }) {
  useEffect(() => {
    if (!open) return;
    const h = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
  const w = { sm: 'max-w-md', md: 'max-w-2xl', lg: 'max-w-4xl', xl: 'max-w-6xl' }[size];
  // Rendered on <body> so no page animation (its own stacking layer) can push the dialog under the side menu.
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 flex items-end justify-center bg-navy-950/35 p-0 backdrop-blur-md sm:items-center sm:p-4"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
          <motion.div role="dialog" aria-modal="true" initial={{ y: 40, opacity: 0, scale: 0.98 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ y: 30, opacity: 0 }}
            className={cx('glass-panel flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-[26px] shadow-2xl sm:rounded-2xl', w)}>
            <div className="mx-auto mt-2 h-1.5 w-10 shrink-0 rounded-full bg-slate-300/80 sm:hidden" aria-hidden />
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3 sm:py-4">
              <h3 className="text-base font-bold text-navy-800">{title}</h3>
              <button onClick={onClose} className="focus-ring rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Close"><X className="size-5" /></button>
            </div>
            <div className="scroll-thin-light overflow-y-auto px-5 py-4">{children}</div>
            {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] max-sm:[&>button]:flex-1">{footer}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

// ---------------- Confirm ----------------
export function ConfirmDialog({ open, title, message, confirmLabel, tone = 'primary', onConfirm, onClose, withReason, reasonRequired }) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState('');
  useEffect(() => { if (open) setReason(''); }, [open]);
  return (
    <Modal open={open} onClose={onClose} title={title} size="sm" footer={<>
      <Button variant="outline" onClick={onClose}>{t('cancel')}</Button>
      <Button variant={tone} loading={busy} disabled={reasonRequired && reason.trim().length < 3}
        onClick={async () => { setBusy(true); try { await onConfirm(reason); onClose(); } finally { setBusy(false); } }}>{confirmLabel || t('confirm')}</Button>
    </>}>
      <p className="text-sm text-slate-600">{message}</p>
      {withReason && <textarea className="input mt-3" rows={3} placeholder="Reason…" value={reason} onChange={(e) => setReason(e.target.value)} />}
    </Modal>
  );
}

// ---------------- Tabs ----------------
export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="mb-4 flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1 scroll-thin-light">
      {tabs.map((tb) => (
        <button key={tb.value} onClick={() => onChange(tb.value)}
          className={cx('relative whitespace-nowrap rounded-lg px-3.5 py-1.5 text-sm font-semibold transition', value === tb.value ? 'tab-active text-white' : 'text-slate-500 hover:text-slate-800')}>
          {value === tb.value && <motion.span layoutId={`tab-${tabs[0].value}`} className="tab-pill absolute inset-0 rounded-lg bg-gradient-to-b from-navy-600 to-navy-800 shadow-md shadow-navy-900/20" />}
          <span className="relative flex items-center gap-1.5">{tb.icon && <tb.icon className="size-4" />}{tb.label}{tb.count != null && <span className={cx('rounded-full px-1.5 text-[11px]', value === tb.value ? 'bg-brand text-navy-900' : 'bg-slate-200')}>{tb.count}</span>}</span>
        </button>
      ))}
    </div>
  );
}

// ---------------- Form fields ----------------
export function Field({ label, error, hint, required, children, className }) {
  return (
    <label className={cx('block', className)}>
      {label && <span className="mb-1 block text-xs font-semibold text-slate-600">{label}{required && <span className="text-bad"> *</span>}</span>}
      {children}
      {error ? <span className="mt-1 block text-xs text-bad">{error}</span> : hint ? <span className="mt-1 block text-xs text-slate-400">{hint}</span> : null}
    </label>
  );
}
export const Input = ({ className, ...p }) => <input className={cx('input', className)} {...p} />;
export const Textarea = ({ className, ...p }) => <textarea className={cx('input', className)} rows={3} {...p} />;
export function Select({ options = [], placeholder, className, ...p }) {
  return (
    <select className={cx('input pr-8', className)} {...p}>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

// ---------------- Toasts ----------------
const ToastCtx = createContext(null);
export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const push = useCallback((type, message) => {
    const id = Math.random().toString(36).slice(2);
    setItems((x) => [...x, { id, type, message }]);
    setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), type === 'error' ? 6500 : 3500);
  }, []);
  const api = { success: (m) => push('success', m), error: (m) => push('error', m?.message || m), info: (m) => push('info', m), warn: (m) => push('warn', m) };
  const ICON = { success: [CheckCircle2, 'text-green-500'], error: [XCircle, 'text-red-500'], info: [Info, 'text-blue-500'], warn: [AlertTriangle, 'text-amber-500'] };
  return (
    <ToastCtx.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-3 z-[60] mx-auto flex w-[min(92vw,380px)] flex-col gap-2 sm:inset-x-auto sm:bottom-4 sm:right-4 sm:top-auto">
        <AnimatePresence>
          {items.map((i) => {
            const [Ic, c] = ICON[i.type];
            return (
              <motion.div key={i.id} layout initial={{ opacity: 0, x: 60 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 60 }}
                className="pointer-events-auto flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-xl">
                <Ic className={cx('mt-0.5 size-5 shrink-0', c)} />
                <p className="text-sm text-slate-700">{i.message}</p>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

// ---------------- Data hook ----------------
// Stale-while-revalidate: results are cached in memory keyed by the fetch and its deps, so returning
// to a page shows its last data instantly (no blank flash, no wait on the ~300 ms round-trip to the
// EU database) while a fresh copy loads in the background. A key that has not been seen yet still shows
// the spinner, so first visits and switching to new data (e.g. another month) behave as before.
const asyncCache = new Map();
function asyncKey(fn, deps) {
  try { return `${fn}|${JSON.stringify(deps)}`; } catch { return null; }
}
export function useAsync(fn, deps = []) {
  const key = asyncKey(fn, deps);
  const cached = key != null && asyncCache.has(key) ? asyncCache.get(key) : undefined;
  const [state, setState] = useState(() =>
    cached !== undefined ? { data: cached, error: null, loading: false } : { data: null, error: null, loading: true });
  const store = (data) => {
    if (key == null) return;
    if (asyncCache.size > 300) asyncCache.clear(); // keep the cache from growing without bound
    asyncCache.set(key, data);
  };
  const run = useCallback(async () => {
    // Show this key's cached data at once (silent refresh); otherwise fall back to the spinner.
    const have = key != null && asyncCache.has(key) ? asyncCache.get(key) : undefined;
    setState(have !== undefined ? { data: have, error: null, loading: false } : { data: null, error: null, loading: true });
    try { const data = await fn(); store(data); setState({ data, error: null, loading: false }); return data; }
    catch (error) { setState((s) => ({ data: s.data, error, loading: false })); return null; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { run(); }, [run]);
  return {
    ...state,
    reload: run,
    setData: (d) => setState((s) => { const data = typeof d === 'function' ? d(s.data) : d; store(data); return { ...s, data }; }),
  };
}
