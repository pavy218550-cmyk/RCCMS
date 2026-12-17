// Customer counts by type, and the editor for "Types & categories" lists (no code needed to add a new way of grouping).
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Building2, Check, Eye, EyeOff, Plus, Tags, Trash2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { useI18n } from '../lib/i18n.jsx';
import { Badge, Button, Card, ErrorBox, Input, Loading, Modal, cx, useAsync, useToast } from './ui.jsx';

const nm = (x, km) => (km ? x.name_km || x.name_en : x.name_en);

/** One list ("Customer type", "Region"…): how many customers have each item. */
export function TypeCountCard({ list, total, km, active, onPick, title }) {
  const max = Math.max(1, ...list.items.map((i) => i.count));
  const rows = list.items.filter((i) => i.active === 'Y' || i.count);
  return (
    <Card title={title || nm(list, km)} icon={Tags} className="h-full"
      action={<span className="text-xs font-semibold text-slate-500">{total} {km ? 'នាក់' : 'total'}</span>}>
      <ul className="space-y-2">
        {rows.map((i) => (
          <li key={i.id}>
            <button type="button" onClick={() => onPick?.(active === i.id ? '' : i.id)}
              className={cx('w-full rounded-xl px-2 py-1.5 text-left transition', onPick && 'hover:bg-slate-50', active === i.id && 'bg-amber-50 ring-1 ring-amber-300')}>
              <div className="flex items-center gap-2 text-sm">
                <span className="size-2.5 shrink-0 rounded-full" style={{ background: i.color }} />
                <span className="min-w-0 flex-1 truncate font-medium text-slate-700">{nm(i, km)}</span>
                <b className="tabular-nums text-navy-800">{i.count}</b>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full" style={{ width: `${(i.count / max) * 100}%`, background: i.color }} /></div>
            </button>
          </li>
        ))}
        {list.unset > 0 && <li className="px-2 text-xs text-slate-400">{km ? 'មិនទាន់កំណត់' : 'Not set'}: {list.unset}</li>}
        {!rows.length && <li className="py-4 text-center text-sm text-slate-400">{km ? 'មិនទាន់មានប្រភេទ' : 'No types yet'}</li>}
      </ul>
    </Card>
  );
}

/** Dashboard box: customers by their first list (Customer type). */
export function CustomerTypesCard() {
  const { lang } = useI18n();
  const km = lang === 'km';
  const navigate = useNavigate();
  const q = useAsync(() => api.get('/customers-summary'), []);
  if (q.error) return <ErrorBox error={q.error} onRetry={q.reload} />;
  if (!q.data) return <Card title={km ? 'អតិថិជន' : 'Customers'} icon={Building2}><Loading rows={3} /></Card>;
  const list = q.data.lists[0];
  if (!list) return null;
  return <TypeCountCard list={list} total={q.data.total} km={km} title={`${km ? 'អតិថិជន' : 'Customers'} · ${nm(list, km)}`} onPick={(id) => navigate(id ? `/customers?type=${id}` : '/customers')} />;
}

const COLORS = ['#1d4ed8', '#0891b2', '#16a34a', '#9333ea', '#f59e0b', '#ea580c', '#dc2626', '#db2777', '#64748b'];

/** Add / rename / hide types, and (Super Admin) whole new lists — for one kind of record, or all of them. */
export function TypeManager({ open, onClose, appliesTo, onChanged }) {
  const { lang } = useI18n();
  const km = lang === 'km';
  const toast = useToast();
  const q = useAsync(() => (open ? api.get(`/types${appliesTo ? `?applies_to=${appliesTo}` : ''}`) : Promise.resolve(null)), [open, appliesTo]);
  const [add, setAdd] = useState({});      // list_key -> { name_en, name_km, color }
  const [newList, setNewList] = useState(null);
  const run = async (fn, ok) => { try { await fn(); if (ok) toast.success(ok); q.reload(); onChanged?.(); } catch (e) { toast.error(e); } };

  const data = q.data;
  return (
    <Modal open={open} onClose={onClose} size="lg" title={km ? 'ប្រភេទ និងចំណាត់ថ្នាក់' : 'Types & categories'}>
      {q.error ? <ErrorBox error={q.error} onRetry={q.reload} /> : !data ? <Loading rows={4} /> : (
        <div className="space-y-5">
          <p className="text-xs text-slate-500">{km ? 'បញ្ជីនីមួយៗក្លាយជាប្រអប់ជ្រើសក្នុងទម្រង់ ហើយមានការរាប់ចំនួនដោយស្វ័យប្រវត្តិ។ ប្រភេទដែលកំពុងប្រើ មិនអាចលុបបានទេ គ្រាន់តែលាក់។'
            : 'Each list becomes a drop-down on the form and gets its own count, by itself. A type in use cannot be deleted, only hidden.'}</p>
          {data.lists.map((l) => (
            <div key={l.list_key} className="rounded-2xl border border-slate-200 p-4">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <Tags className="size-4 text-amber-600" />
                <span className="font-bold text-navy-800">{nm(l, km)}</span>
                <Badge tone="slate" dot={false}>{km ? data.targets[l.applies_to]?.km : data.targets[l.applies_to]?.en}</Badge>
                {l.required === 'Y' && <Badge tone="amber" dot={false}>{km ? 'ត្រូវតែជ្រើស' : 'required'}</Badge>}
                {l.can_manage && (
                  <button type="button" className="text-xs font-semibold text-blue-600 hover:underline"
                    onClick={() => run(() => api.put(`/types/${l.list_key}`, { required: l.required !== 'Y' }))}>{l.required === 'Y' ? (km ? 'ឲ្យជាស្រេចចិត្ត' : 'make optional') : (km ? 'ឲ្យត្រូវតែជ្រើស' : 'make required')}</button>
                )}
                {data.can_create && l.is_system !== 'Y' && (
                  <button type="button" className="ml-auto text-xs font-semibold text-red-600 hover:underline"
                    onClick={() => window.confirm(km ? 'លុបបញ្ជីនេះ?' : 'Delete this list?') && run(() => api.delete(`/types/${l.list_key}`), km ? 'បានលុប' : 'Deleted')}>{km ? 'លុបបញ្ជី' : 'Delete list'}</button>
                )}
              </div>
              <ul className="space-y-1.5">
                {l.items.map((i) => (
                  <li key={i.id} className={cx('flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 px-2 py-1.5', i.active !== 'Y' && 'opacity-50')}>
                    <input type="color" value={i.color} disabled={!l.can_manage} onChange={(e) => run(() => api.put(`/types/items/${i.id}`, { color: e.target.value }))} className="size-7 cursor-pointer rounded-full border-0 bg-transparent p-0" aria-label="Colour" />
                    <Input defaultValue={i.name_en} disabled={!l.can_manage} className="!h-8 min-w-0 flex-1 basis-32 !text-sm" onBlur={(e) => e.target.value.trim() && e.target.value !== i.name_en && run(() => api.put(`/types/items/${i.id}`, { name_en: e.target.value.trim() }))} />
                    <Input defaultValue={i.name_km || ''} disabled={!l.can_manage} placeholder="ខ្មែរ" className="!h-8 min-w-0 flex-1 basis-32 font-khmer !text-sm" onBlur={(e) => e.target.value !== (i.name_km || '') && run(() => api.put(`/types/items/${i.id}`, { name_km: e.target.value.trim() }))} />
                    <span className="w-14 text-right text-xs tabular-nums text-slate-500">{i.used} {km ? 'ប្រើ' : 'used'}</span>
                    {l.can_manage && <>
                      <button type="button" title={i.active === 'Y' ? 'Hide' : 'Show'} className="rounded-lg p-1.5 hover:bg-white" onClick={() => run(() => api.put(`/types/items/${i.id}`, { active: i.active !== 'Y' }))}>{i.active === 'Y' ? <Eye className="size-4" /> : <EyeOff className="size-4" />}</button>
                      {!i.used && <button type="button" title="Delete" className="rounded-lg p-1.5 text-red-600 hover:bg-white" onClick={() => run(() => api.delete(`/types/items/${i.id}`), km ? 'បានលុប' : 'Deleted')}><Trash2 className="size-4" /></button>}
                    </>}
                  </li>
                ))}
              </ul>
              {l.can_manage && (() => {
                const a = add[l.list_key] || { name_en: '', name_km: '', color: COLORS[l.items.length % COLORS.length] };
                const set = (k, v) => setAdd((s) => ({ ...s, [l.list_key]: { ...a, [k]: v } }));
                return (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <input type="color" value={a.color} onChange={(e) => set('color', e.target.value)} className="size-7 cursor-pointer rounded-full border-0 bg-transparent p-0" aria-label="Colour" />
                    <Input value={a.name_en} onChange={(e) => set('name_en', e.target.value)} placeholder={km ? 'ឈ្មោះ (អង់គ្លេស)' : 'Name (English)'} className="!h-8 min-w-0 flex-1 basis-32 !text-sm" />
                    <Input value={a.name_km} onChange={(e) => set('name_km', e.target.value)} placeholder={km ? 'ឈ្មោះ (ខ្មែរ)' : 'Name (Khmer)'} className="!h-8 min-w-0 flex-1 basis-32 font-khmer !text-sm" />
                    <Button size="sm" icon={Plus} disabled={!a.name_en.trim()} onClick={() => run(async () => { await api.post(`/types/${l.list_key}/items`, a); setAdd((s) => ({ ...s, [l.list_key]: null })); }, km ? 'បានបន្ថែម' : 'Added')}>{km ? 'បន្ថែម' : 'Add'}</Button>
                  </div>
                );
              })()}
            </div>
          ))}

          {data.can_create && (newList ? (
            <div className="rounded-2xl border-2 border-dashed border-amber-300 p-4">
              <div className="mb-2 text-sm font-bold text-navy-800">{km ? 'បញ្ជីចំណាត់ថ្នាក់ថ្មី' : 'New list'}</div>
              <div className="grid gap-2 sm:grid-cols-2">
                <Input value={newList.name_en} onChange={(e) => setNewList((s) => ({ ...s, name_en: e.target.value }))} placeholder={km ? 'ឈ្មោះ (អង់គ្លេស) ឧ. Region' : 'Name (English), e.g. Region'} />
                <Input value={newList.name_km} onChange={(e) => setNewList((s) => ({ ...s, name_km: e.target.value }))} placeholder={km ? 'ឈ្មោះ (ខ្មែរ) ឧ. តំបន់' : 'Name (Khmer)'} className="font-khmer" />
                <select className="input" value={newList.applies_to} onChange={(e) => setNewList((s) => ({ ...s, applies_to: e.target.value }))}>
                  {Object.entries(data.targets).map(([k, v]) => <option key={k} value={k}>{km ? v.km : v.en}</option>)}
                </select>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={newList.required} onChange={(e) => setNewList((s) => ({ ...s, required: e.target.checked }))} />{km ? 'ត្រូវតែជ្រើស' : 'Required'}</label>
              </div>
              <div className="mt-3 flex justify-end gap-2">
                <Button size="sm" variant="outline" onClick={() => setNewList(null)}>{km ? 'បោះបង់' : 'Cancel'}</Button>
                <Button size="sm" icon={Check} disabled={!newList.name_en.trim()} onClick={() => run(async () => { await api.post('/types', newList); setNewList(null); }, km ? 'បានបង្កើតបញ្ជី — បន្ថែមប្រភេទក្នុងវា' : 'List created — now add its types')}>{km ? 'បង្កើត' : 'Create'}</Button>
              </div>
            </div>
          ) : (
            <Button variant="outline" icon={Plus} onClick={() => setNewList({ name_en: '', name_km: '', applies_to: appliesTo || Object.keys(data.targets)[0], required: false })}>
              {km ? 'បញ្ជីចំណាត់ថ្នាក់ថ្មី (ឧ. តំបន់ ទំហំ…)' : 'New list (e.g. region, size…)'}</Button>
          ))}
        </div>
      )}
    </Modal>
  );
}
