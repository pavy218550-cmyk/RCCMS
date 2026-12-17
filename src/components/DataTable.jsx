import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, ChevronsUpDown, Download, FileSpreadsheet, Search, ArrowUp, ArrowDown, Columns3, Eye, EyeOff, RotateCcw, Monitor, Smartphone } from 'lucide-react';
import { useSavedLayouts, saveLayout, resetLayout, useIsPhone } from './Arrange.jsx';
import { usePrefs } from '../lib/prefs.jsx';
import { Button, Empty, ErrorBox, cx } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { exportRows } from '../lib/export.js';

/**
 * Server-paginated table.
 * fetcher({ page, limit, q, sort, dir, ...filters }) → { rows, total }
 */
export function DataTable({ columns, fetcher, filters, filterValues = {}, onRowClick, exportName, toolbar, reloadKey, pageSize: pageDefault = 15, searchable = true, rowKey = 'id', layoutId }) {
  const { t } = useI18n();
  const { page_size: myPageSize } = usePrefs();
  const pageSize = myPageSize || pageDefault;
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState({ key: null, dir: 'desc' });
  const [state, setState] = useState({ rows: [], total: 0, loading: true, error: null });
  const [exporting, setExporting] = useState(false);

  useEffect(() => { const h = setTimeout(() => { setDebounced(q); setPage(1); }, 300); return () => clearTimeout(h); }, [q]);
  const fv = JSON.stringify(filterValues);
  useEffect(() => { setPage(1); }, [fv]);

  useEffect(() => {
    let live = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    fetcher({ page, limit: pageSize, q: debounced, sort: sort.key || undefined, dir: sort.dir, ...filterValues })
      .then((r) => live && setState({ rows: r.rows || [], total: r.total ?? (r.rows || []).length, loading: false, error: null }))
      .catch((error) => live && setState({ rows: [], total: 0, loading: false, error }));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, debounced, sort.key, sort.dir, fv, reloadKey]);

  const pages = Math.max(1, Math.ceil(state.total / pageSize));
  const doExport = async (type) => {
    setExporting(true);
    try {
      const r = await fetcher({ all: '1', q: debounced, ...filterValues, export: type });
      await exportRows(r.rows || [], columns, exportName, type);
    } finally { setExporting(false); }
  };
  const toggleSort = (c) => {
    if (!c.sortable) return;
    setSort((s) => ({ key: c.sortKey || c.key, dir: s.key === (c.sortKey || c.key) && s.dir === 'desc' ? 'asc' : 'desc' }));
  };

  const cols = useTableColumns(columns, layoutId);
  const visibleCols = cols.visible;

  return (
    <div className="rounded-2xl glass-card shadow-[0_2px_10px_rgba(23,43,77,0.04)]">
      {/* Phones: 2-column grid (search full width); larger screens: one wrapping row. */}
      <div className="grid grid-cols-2 items-center gap-2 border-b border-slate-100 p-3 max-sm:[&>*]:!w-full sm:flex sm:flex-wrap">
        {searchable && (
          <div className="relative col-span-2 min-w-[200px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('search')} className="input pl-9" />
          </div>
        )}
        {filters}
        <div className="col-span-2 ml-auto flex items-center justify-end gap-2">
          {toolbar}
          <ColumnChooser cols={cols} />
          {exportName && (
            <>
              <Button variant="outline" size="sm" icon={FileSpreadsheet} loading={exporting} onClick={() => doExport('xlsx')}>Excel</Button>
              <Button variant="outline" size="sm" icon={Download} disabled={exporting} onClick={() => doExport('csv')}>CSV</Button>
            </>
          )}
        </div>
      </div>
      {state.error ? <div className="p-4"><ErrorBox error={state.error} /></div> : (
        <>
        <MobileCards columns={visibleCols} rows={state.rows} loading={state.loading} onRowClick={onRowClick} rowKey={rowKey} />
        <div className="scroll-thin-light hidden overflow-x-auto md:block">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr className="bg-slate-50/80 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                {visibleCols.map((c) => (
                  <th key={c.key || c.label} onClick={() => toggleSort(c)}
                    className={cx('whitespace-nowrap px-4 py-3', c.sortable && 'cursor-pointer select-none hover:text-slate-700', c.align === 'right' && 'text-right', c.thClass)}>
                    <span className={cx('inline-flex items-center gap-1', c.align === 'right' && 'flex-row-reverse')}>
                      {c.label}
                      {c.sortable && (sort.key === (c.sortKey || c.key) ? (sort.dir === 'asc' ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />) : <ChevronsUpDown className="size-3 opacity-40" />)}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {state.loading && !state.rows.length ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i}><td colSpan={visibleCols.length} className="px-4 py-2"><div className="skeleton h-8 rounded-md" /></td></tr>
                ))
              ) : state.rows.map((row, i) => (
                <motion.tr key={row[rowKey] ?? i} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: Math.min(i * 0.02, 0.3) }}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={cx('border-t border-slate-100 transition', onRowClick && 'cursor-pointer hover:bg-amber-50/40', state.loading && 'opacity-50')}>
                  {visibleCols.map((c) => (
                    <td key={c.key || c.label} className={cx('px-4 py-3 align-middle text-slate-700', c.align === 'right' && 'text-right tabular-nums', c.className)}>
                      {c.render ? c.render(row) : row[c.key] ?? '—'}
                    </td>
                  ))}
                </motion.tr>
              ))}
            </tbody>
          </table>
        </div>
        {!state.loading && !state.rows.length && <Empty />}
        </>
      )}
      <div className="flex items-center justify-between gap-2 border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
        <span>{state.total.toLocaleString()}</span>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" icon={ChevronLeft} disabled={page <= 1} onClick={() => setPage((p) => p - 1)} aria-label="Previous page" />
          <span className="px-2 font-semibold text-slate-700">{page} / {pages}</span>
          <Button variant="ghost" size="sm" icon={ChevronRight} disabled={page >= pages} onClick={() => setPage((p) => p + 1)} aria-label="Next page" />
        </div>
      </div>
    </div>
  );
}

/** Simple client-side table for small, already-loaded lists. */
export function SimpleTable({ columns, rows, empty, onRowClick, dense }) {
  if (!rows?.length) return <Empty title={empty} />;
  return (
    <>
    <MobileCards columns={columns} rows={rows} onRowClick={onRowClick} />
    <div className="scroll-thin-light hidden overflow-x-auto md:block">
      <table className="w-full text-left text-sm">
        <thead><tr className="text-[11px] font-bold uppercase tracking-wide text-slate-500">{columns.map((c) => <th key={c.key || c.label} className={cx('whitespace-nowrap px-3 py-2', c.align === 'right' && 'text-right')}>{c.label}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.id || i} onClick={onRowClick ? () => onRowClick(r) : undefined} className={cx('border-t border-slate-100', onRowClick && 'cursor-pointer hover:bg-slate-50')}>
              {columns.map((c) => <td key={c.key || c.label} className={cx('px-3', dense ? 'py-1.5' : 'py-2.5', c.align === 'right' && 'text-right tabular-nums', c.className)}>{c.render ? c.render(r) : r[c.key] ?? '—'}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    </>
  );
}

const isAction = (c) => !c.label && String(c.key || '').startsWith('_');

// ---------- each user chooses and orders the columns of every table (saved per page, separately for computer and phone) ----------
const colId = (c, i) => String(c.key || (typeof c.label === 'string' ? c.label : `c${i}`)).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40) || `c${i}`;
const fixedCol = (c) => String(c.key || '').startsWith('_'); // action buttons: always shown, always last
function useTableColumns(columns, layoutId) {
  const { pathname } = useLocation();
  const seg = (pathname.split('/')[1] || 'home').toLowerCase();
  const id = `t-${seg}${layoutId ? `-${layoutId}` : ''}`.replace(/[^a-z0-9_-]/g, '-').slice(0, 40);
  const saved = useSavedLayouts();
  const isPhone = useIsPhone();
  const device = isPhone ? 'phone' : 'desktop';
  const all = columns.filter((c) => !c.hidden).map((c, i) => ({ c, id: colId(c, i) }));
  const movable = all.filter((x) => !fixedCol(x.c));
  const cfg = saved?.[id]?.[device];
  const order = (cfg?.order || []).filter((k) => movable.some((x) => x.id === k));
  movable.forEach((x, i) => { if (!order.includes(x.id)) order.splice(Math.min(i, order.length), 0, x.id); });
  const hidden = (cfg?.hidden || []).filter((k) => order.includes(k));
  const byId = Object.fromEntries(all.map((x) => [x.id, x.c]));
  const visible = [...order.filter((k) => !hidden.includes(k)).map((k) => byId[k]), ...all.filter((x) => fixedCol(x.c)).map((x) => x.c)];
  const save = (next) => saveLayout(id, device, { order: next.order, hidden: next.hidden, size: {} });
  return { id, device, order, hidden, byId, visible: visible.length ? visible : all.map((x) => x.c), save, custom: !!cfg, reset: () => resetLayout(id, device) };
}

function ColumnChooser({ cols }) {
  const { lang } = useI18n();
  const km = lang === 'km';
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => { const h = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false); document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h); }, []);
  if (cols.order.length < 2) return null;
  const { order, hidden } = cols;
  const toggle = (k) => { const h = hidden.includes(k) ? hidden.filter((x) => x !== k) : [...hidden, k]; if (h.length < order.length) cols.save({ order, hidden: h }).catch(() => {}); };
  const step = (k, d) => { const o = [...order]; const i = o.indexOf(k); const j = i + d; if (j < 0 || j >= o.length) return; [o[i], o[j]] = [o[j], o[i]]; cols.save({ order: o, hidden }).catch(() => {}); };
  const label = (k) => { const l = cols.byId[k]?.label; return typeof l === 'string' && l ? l : k; };
  return (
    <div className="relative" ref={ref}>
      <Button variant="outline" size="sm" icon={Columns3} onClick={() => setOpen((o) => !o)} className={cx(cols.custom && '!border-amber-400 !text-amber-700')}
        title={km ? 'ជ្រើសរើស និងរៀបជួរឈរ' : 'Choose and order columns'}>{km ? 'ជួរឈរ' : 'Columns'}</Button>
      {open && (
        <div className="absolute right-0 z-40 mt-2 w-64 rounded-2xl glass-panel p-2 shadow-2xl">
          <div className="flex items-center gap-1.5 px-2 pb-2 pt-1 text-[11px] font-semibold text-slate-500">
            {cols.device === 'phone' ? <Smartphone className="size-3.5" /> : <Monitor className="size-3.5" />}
            <span className="flex-1">{km ? (cols.device === 'phone' ? 'សម្រាប់ទូរស័ព្ទ' : 'សម្រាប់កុំព្យូទ័រ') : (cols.device === 'phone' ? 'For phone' : 'For computer')}</span>
            {cols.custom && <button type="button" onClick={() => cols.reset().catch(() => {})} className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 hover:bg-slate-100 hover:text-red-600"><RotateCcw className="size-3" />{km ? 'លំនាំដើម' : 'Default'}</button>}
          </div>
          <div className="scroll-thin-light max-h-80 space-y-0.5 overflow-y-auto">
            {order.map((k, i) => {
              const off = hidden.includes(k);
              return (
                <div key={k} className={cx('flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm hover:bg-slate-50', off && 'opacity-50')}>
                  <button type="button" onClick={() => toggle(k)} className={cx('rounded p-0.5', off ? 'text-slate-400' : 'text-emerald-600')} aria-label="show/hide">{off ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button>
                  <span className="min-w-0 flex-1 truncate text-slate-700">{label(k)}</span>
                  <button type="button" disabled={i === 0} onClick={() => step(k, -1)} className="rounded p-0.5 text-slate-400 hover:text-navy-800 disabled:opacity-20" aria-label="Up"><ArrowUp className="size-3.5" /></button>
                  <button type="button" disabled={i === order.length - 1} onClick={() => step(k, 1)} className="rounded p-0.5 text-slate-400 hover:text-navy-800 disabled:opacity-20" aria-label="Down"><ArrowDown className="size-3.5" /></button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
/**
 * Phone layout for tables: one card per row. The first column is the title, action columns sit top-right,
 * the other columns become label / value pairs. Shown below the md breakpoint only.
 */
function MobileCards({ columns, rows, loading, onRowClick, rowKey = 'id' }) {
  const cols = columns.filter((c) => !c.hidden && !c.mobileHidden);
  const [head, ...rest] = cols.filter((c) => !isAction(c));
  const actions = cols.filter(isAction);
  const cell = (c, r) => (c.render ? c.render(r) : r[c.key] ?? '—');
  if (loading && !rows.length) return <div className="space-y-2 p-3 md:hidden">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="skeleton h-24 rounded-xl" />)}</div>;
  if (!rows.length) return null;
  return (
    <ul className={cx('space-y-2 p-3 md:hidden', loading && 'opacity-50')}>
      {rows.map((r, i) => (
        <motion.li key={r[rowKey] ?? i} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i * 0.03, 0.3) }}
          onClick={onRowClick ? () => onRowClick(r) : undefined}
          className={cx('rounded-xl border border-slate-200/80 bg-white p-3 shadow-[0_1px_4px_rgba(23,43,77,0.05)]', onRowClick && 'cursor-pointer active:bg-amber-50/50')}>
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1 text-sm font-semibold text-slate-800">{head && cell(head, r)}</div>
            {actions.map((c) => <div key={c.key} className="shrink-0" onClick={(e) => e.stopPropagation()}>{cell(c, r)}</div>)}
          </div>
          {rest.length > 0 && (
            <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5 border-t border-slate-100 pt-2 text-xs">
              {rest.map((c) => (
                <div key={c.key || c.label} className={cx('min-w-0', c.wide && 'col-span-2')}>
                  <dt className="truncate text-[10px] font-semibold uppercase tracking-wide text-slate-400">{c.label}</dt>
                  <dd className={cx('break-words text-slate-700', c.align === 'right' && 'tabular-nums font-semibold')}>{cell(c, r)}</dd>
                </div>
              ))}
            </dl>
          )}
        </motion.li>
      ))}
    </ul>
  );
}
