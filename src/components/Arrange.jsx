// Each user arranges the boxes of a page their own way — order, size and which ones show — separately on a computer
// and on a phone. Saved to their account (/api/layouts), so it follows them to any browser.
// A page only lists its boxes: <Arrange id="dashboard" boxes={[{ key, en, km, size, node }]} />. A box whose node is
// null (not allowed for this user) is left out. New boxes added to a page later appear by themselves.
import { useEffect, useMemo, useReducer, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowDown, ArrowUp, Eye, EyeOff, GripVertical, LayoutGrid, Monitor, RotateCcw, Save, Smartphone, X } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { Button, cx, useToast } from './ui.jsx';

// ---------- saved layouts (one fetch per signed-in user) ----------
let cache = null; let cacheUser = null; let loading = null;
const subs = new Set();
const ping = () => subs.forEach((f) => f());
function load(userId) {
  if (cacheUser !== userId) { cache = null; loading = null; cacheUser = userId; }
  if (!loading) loading = api.get('/layouts').then((d) => { cache = d || {}; }).catch(() => { cache = {}; }).finally(ping);
  return loading;
}
export function useSavedLayouts() {
  const { user } = useAuth();
  const [, force] = useReducer((x) => x + 1, 0);
  useEffect(() => { subs.add(force); if (user?.id) load(user.id); return () => { subs.delete(force); }; }, [user?.id]);
  return cacheUser === user?.id ? cache : null;
}
export async function saveLayout(id, device, cfg) {
  const r = await api.put(`/layouts/${id}/${device}`, cfg);
  cache = { ...(cache || {}), [id]: { ...(cache?.[id] || {}), [device]: r.config } }; ping();
}
export async function resetLayout(id, device) {
  await api.delete(`/layouts/${id}/${device}`);
  if (cache?.[id]) { const n = { ...cache[id] }; delete n[device]; cache = { ...cache, [id]: n }; ping(); }
}

export function useIsPhone() {
  const q = '(max-width: 767px)';
  const [phone, setPhone] = useState(() => typeof window !== 'undefined' && window.matchMedia(q).matches);
  useEffect(() => { const m = window.matchMedia(q); const h = () => setPhone(m.matches); m.addEventListener('change', h); return () => m.removeEventListener('change', h); }, []);
  return phone;
}

const SIZES = ['third', 'half', 'twothirds', 'full'];
const SPAN = { third: 'md:col-span-1 xl:col-span-2', half: 'md:col-span-1 xl:col-span-3', twothirds: 'md:col-span-2 xl:col-span-4', full: 'md:col-span-2 xl:col-span-6' };
const SIZE_LABEL = { third: ['⅓', '⅓'], half: ['½', '½'], twothirds: ['⅔', '⅔'], full: ['Full', 'ពេញ'] };

/** Saved order first; boxes the user never saw (new ones) keep their place from the page's own order. */
function resolve(boxes, cfg) {
  const keys = boxes.map((b) => b.key);
  const order = (cfg?.order || []).filter((k) => keys.includes(k));
  keys.forEach((k, i) => { if (!order.includes(k)) order.splice(Math.min(i, order.length), 0, k); });
  return { order, hidden: (cfg?.hidden || []).filter((k) => keys.includes(k)), size: { ...(cfg?.size || {}) } };
}

export function Arrange({ id, boxes: all, className }) {
  const { lang } = useI18n();
  const km = lang === 'km';
  const toast = useToast();
  const saved = useSavedLayouts();
  const isPhone = useIsPhone();
  const here = isPhone ? 'phone' : 'desktop';
  const [params, setParams] = useSearchParams();
  const boxes = useMemo(() => all.filter((b) => b.node), [all]);
  const byKey = useMemo(() => Object.fromEntries(boxes.map((b) => [b.key, b])), [boxes]);
  const [edit, setEdit] = useState(null);   // device being arranged, or null
  const [draft, setDraft] = useState(null);
  const [drag, setDrag] = useState(null);
  const [busy, setBusy] = useState(false);

  const start = (device) => { setEdit(device); setDraft(resolve(boxes, saved?.[id]?.[device])); };
  // Opened from Profile → "My page layouts" (?arrange=desktop|phone).
  useEffect(() => {
    const want = params.get('arrange');
    if (saved && (want === 'desktop' || want === 'phone') && !edit) { start(want); params.delete('arrange'); setParams(params, { replace: true }); }
  }, [saved]); // eslint-disable-line react-hooks/exhaustive-deps

  const live = edit ? draft : resolve(boxes, saved?.[id]?.[here]);
  const sizeOf = (k) => live.size[k] || byKey[k]?.size || 'full';
  const L = (b) => (km ? b.km || b.en : b.en);

  const move = (k, to) => setDraft((d) => { const o = d.order.filter((x) => x !== k); o.splice(Math.max(0, Math.min(to, o.length)), 0, k); return { ...d, order: o }; });
  const step = (k, dir) => move(k, draft.order.indexOf(k) + dir);
  const toggle = (k) => setDraft((d) => ({ ...d, hidden: d.hidden.includes(k) ? d.hidden.filter((x) => x !== k) : [...d.hidden, k] }));
  const resize = (k, s) => setDraft((d) => ({ ...d, size: { ...d.size, [k]: s } }));
  const close = () => { setEdit(null); setDraft(null); };
  const save = async () => {
    setBusy(true);
    try { await saveLayout(id, edit, draft); toast.success(km ? 'បានរក្សាទុកប្លង់' : 'Layout saved'); close(); } catch (e) { toast.error(e); } finally { setBusy(false); }
  };
  const reset = async () => {
    setBusy(true);
    try { await resetLayout(id, edit); setDraft(resolve(boxes, null)); toast.success(km ? 'ត្រឡប់ទៅលំនាំដើមវិញ' : 'Back to the default layout'); } catch (e) { toast.error(e); } finally { setBusy(false); }
  };

  // Controls on one box while arranging.
  const bar = (k) => {
    const i = draft.order.indexOf(k); const off = draft.hidden.includes(k);
    return (
      <div className="mb-2 flex flex-wrap items-center gap-1.5 rounded-xl bg-navy-800 px-2 py-1.5 text-xs text-white shadow">
        <span className="hidden cursor-grab text-slate-300 md:inline" title={km ? 'អូសដើម្បីផ្លាស់ទី' : 'Drag to move'}><GripVertical className="size-4" /></span>
        <span className="min-w-0 flex-1 truncate font-semibold">{L(byKey[k])}</span>
        <button type="button" disabled={i === 0} onClick={() => step(k, -1)} className="rounded-md p-1 hover:bg-white/10 disabled:opacity-30" aria-label="Up"><ArrowUp className="size-4" /></button>
        <button type="button" disabled={i === draft.order.length - 1} onClick={() => step(k, 1)} className="rounded-md p-1 hover:bg-white/10 disabled:opacity-30" aria-label="Down"><ArrowDown className="size-4" /></button>
        {edit === 'desktop' && (
          <span className="inline-flex rounded-md bg-white/10 p-0.5">
            {SIZES.map((s) => <button key={s} type="button" onClick={() => resize(k, s)} className={cx('rounded px-1.5 py-0.5 font-bold', sizeOf(k) === s ? 'bg-brand text-navy-900' : 'text-slate-300 hover:text-white')}>{SIZE_LABEL[s][km ? 1 : 0]}</button>)}
          </span>
        )}
        <button type="button" onClick={() => toggle(k)} className={cx('inline-flex items-center gap-1 rounded-md px-1.5 py-1', off ? 'bg-red-500/80' : 'hover:bg-white/10')}>
          {off ? <EyeOff className="size-4" /> : <Eye className="size-4" />}{off ? (km ? 'លាក់' : 'Hidden') : ''}
        </button>
      </div>
    );
  };

  const toolbar = edit && (
    <div className="sticky top-2 z-30 mb-4 flex flex-wrap items-center gap-2 rounded-2xl border border-amber-300 bg-amber-50/95 px-3 py-2.5 text-sm shadow-lg backdrop-blur">
      <LayoutGrid className="size-5 text-amber-600" />
      <span className="font-bold text-navy-800">{km ? 'រៀបចំប្លង់' : 'Arrange layout'}</span>
      <div className="inline-flex rounded-lg bg-white p-0.5 text-xs font-semibold shadow-sm">
        {[['desktop', Monitor, km ? 'កុំព្យូទ័រ' : 'Computer'], ['phone', Smartphone, km ? 'ទូរស័ព្ទ' : 'Phone']].map(([d, I, l]) => (
          <button key={d} type="button" onClick={() => start(d)} className={cx('inline-flex items-center gap-1 rounded-md px-2.5 py-1.5', edit === d ? 'bg-navy-800 text-white' : 'text-slate-500')}><I className="size-3.5" />{l}</button>
        ))}
      </div>
      <span className="hidden text-xs text-slate-500 lg:inline">{km ? 'អូស ឬចុច ↑↓ ដើម្បីប្តូរទីតាំង · ⅓ ½ ⅔ ពេញ = ទំហំ · 👁 = បង្ហាញ/លាក់' : 'Drag or use ↑↓ to move · ⅓ ½ ⅔ Full = width · 👁 = show/hide'}</span>
      <div className="ml-auto flex gap-1.5">
        <Button size="sm" variant="ghost" icon={RotateCcw} disabled={busy} onClick={reset}>{km ? 'លំនាំដើម' : 'Default'}</Button>
        <Button size="sm" variant="outline" icon={X} onClick={close}>{km ? 'បោះបង់' : 'Cancel'}</Button>
        <Button size="sm" icon={Save} loading={busy} onClick={save}>{km ? 'រក្សាទុក' : 'Save'}</Button>
      </div>
    </div>
  );

  // Arranging the other kind of device: a list (a phone cannot show the computer grid, and the other way round).
  if (edit && edit !== here) {
    return (
      <div className={className}>
        {toolbar}
        <div className={cx('mx-auto space-y-2', edit === 'phone' ? 'max-w-sm' : 'max-w-3xl')}>
          <p className="text-center text-xs text-slate-500">{edit === 'phone' ? (km ? 'ប្លង់ពេលបើកលើទូរស័ព្ទ (ប្រអប់មួយក្រោមមួយ)' : 'Layout when opened on a phone (one box under another)') : (km ? 'ប្លង់ពេលបើកលើកុំព្យូទ័រ' : 'Layout when opened on a computer')}</p>
          {draft.order.map((k) => <div key={k} className={cx(draft.hidden.includes(k) && 'opacity-50')}>{bar(k)}</div>)}
        </div>
      </div>
    );
  }

  const shown = live.order.filter((k) => byKey[k] && (edit || !live.hidden.includes(k)));
  return (
    <div className={className}>
      {toolbar}
      {!edit && (
        <div className="mb-2 flex justify-end">
          <button type="button" onClick={() => start(here)} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-slate-400 transition hover:bg-slate-100 hover:text-navy-800">
            <LayoutGrid className="size-3.5" />{km ? 'រៀបចំប្លង់' : 'Arrange'}
          </button>
        </div>
      )}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-6">
        {shown.map((k) => {
          const off = edit && live.hidden.includes(k);
          return (
            <div key={k} className={cx('min-w-0', SPAN[sizeOf(k)] || SPAN.full, edit && 'rounded-2xl outline-2 outline-dashed outline-offset-4 outline-amber-300', drag === k && 'opacity-40')}
              draggable={!!edit && !isPhone} onDragStart={() => setDrag(k)} onDragEnd={() => setDrag(null)}
              onDragOver={(e) => { if (edit && drag && drag !== k) e.preventDefault(); }}
              onDrop={(e) => { e.preventDefault(); if (drag && drag !== k) move(drag, draft.order.indexOf(k)); setDrag(null); }}>
              {edit && bar(k)}
              {off ? <div className="rounded-xl border border-dashed border-slate-300 px-4 py-3 text-xs text-slate-400">{km ? 'លាក់ — មិនបង្ហាញលើទំព័រ' : 'Hidden — not shown on the page'}</div>
                : <div className={cx(edit && 'pointer-events-none select-none')}>{byKey[k].node}</div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// Pages that can be arranged (Profile → "My page layouts").
export const LAYOUTS = [
  { id: 'dashboard', path: '/', en: 'Company dashboard', km: 'ផ្ទាំងគ្រប់គ្រងក្រុមហ៊ុន', allowed: ({ can }) => can('dashboard') },
  { id: 'my', path: '/my', en: 'My page', km: 'ទំព័ររបស់ខ្ញុំ', allowed: ({ user }) => !!user?.employeeId },
  { id: 'customers', path: '/customers', en: 'Customers', km: 'អតិថិជន', allowed: ({ can }) => can('customers') },
  { id: 'fuel', path: '/fuel', en: 'Fuel', km: 'ប្រេងឥន្ធនៈ', allowed: ({ can }) => can('fuel') },
  { id: 'leave', path: '/leave', en: 'Leave', km: 'ច្បាប់ឈប់សម្រាក', allowed: ({ can }) => can('leave') },
  { id: 'equipment', path: '/equipment', en: 'Equipment', km: 'គ្រឿងចក្រ', allowed: ({ can }) => can('vehicles') },
  { id: 'safety', path: '/safety', en: 'Safety', km: 'សុវត្ថិភាព', allowed: ({ can }) => can('safety') },
  { id: 'safety-me', path: '/safety', en: 'Safety (my reports)', km: 'សុវត្ថិភាព (របាយការណ៍ខ្ញុំ)', allowed: ({ can }) => !can('safety') },
];
