import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Building2, ArrowRight, Search, MapPin, Route, CalendarCheck, X, Heart, SlidersHorizontal } from 'lucide-react';
import { useI18n } from '../../lib/i18n.jsx';
import { api } from '../../lib/api.js';
import { useAsync, Loading, Empty, Modal, cx } from '../../components/ui.jsx';
import { useFavorites } from '../../lib/portal.js';
import { ProjectTile } from './Showcase.jsx';

const money = (v, c) => (v == null || Number(v) === 0 ? null : (c === 'KHR' ? '៛' : '$') + Number(v).toLocaleString('en-US'));

export default function Projects() {
  const { lang } = useI18n();
  const km = lang === 'km';
  const T = (en, k) => (km ? k : en);
  const fav = useFavorites();
  const { data, loading } = useAsync(() => api.get('/portal/projects'), []);
  const items = data || [];

  const [q, setQ] = useState('');
  const [prov, setProv] = useState('');
  const [sort, setSort] = useState('recent');
  const [detail, setDetail] = useState(null);

  const provinces = useMemo(() => Array.from(new Set(items.map((p) => p.province).filter(Boolean))).sort(), [items]);
  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    let out = items.filter((p) => {
      if (prov && p.province !== prov) return false;
      if (!term) return true;
      return [p.name, p.name_km, p.location, p.province, p.description].filter(Boolean).some((s) => String(s).toLowerCase().includes(term));
    });
    if (sort === 'km') out = [...out].sort((a, b) => (b.road_length_km || 0) - (a.road_length_km || 0));
    else if (sort === 'value') out = [...out].sort((a, b) => (b.budget || 0) - (a.budget || 0));
    return out;
  }, [items, q, prov, sort]);

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <div className="grid size-11 place-items-center rounded-2xl bg-blue-100 text-blue-700"><Building2 className="size-6" /></div>
        <div>
          <h1 className="text-xl font-extrabold text-navy-800">{T('Our completed projects', 'គម្រោងដែលយើងសម្រេចរួច')}</h1>
          <p className="text-sm text-slate-500">{T('Real projects delivered by our team, straight from our records.', 'គម្រោងពិតដែលក្រុមការងារយើងសាងសង់រួច — ផ្ទាល់ពីកំណត់ត្រា។')}</p>
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:flex-row sm:items-center">
        <div className="flex flex-1 items-center gap-2 rounded-xl bg-slate-50 px-3">
          <Search className="size-4 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={T('Search projects...', 'ស្វែងរកគម្រោង...')} className="h-10 flex-1 bg-transparent text-sm outline-none" />
          {q && <button type="button" onClick={() => setQ('')} className="text-slate-400 hover:text-slate-600"><X className="size-4" /></button>}
        </div>
        <div className="flex items-center gap-2">
          <select value={prov} onChange={(e) => setProv(e.target.value)} className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-600 outline-none">
            <option value="">{T('All provinces', 'គ្រប់ខេត្ត')}</option>
            {provinces.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
          <select value={sort} onChange={(e) => setSort(e.target.value)} className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-600 outline-none">
            <option value="recent">{T('Most recent', 'ថ្មីបំផុត')}</option>
            <option value="km">{T('Longest road', 'ផ្លូវវែងបំផុត')}</option>
            <option value="value">{T('Highest value', 'តម្លៃខ្ពស់បំផុត')}</option>
          </select>
        </div>
      </div>

      {loading ? <Loading rows={6} /> : filtered.length === 0 ? (
        <Empty icon={Building2} title={items.length === 0 ? T('No completed projects yet', 'មិនទាន់មានគម្រោងសម្រេច') : T('No projects match your filters', 'គ្មានគម្រោងត្រូវនឹងតម្រង')}
          hint={items.length === 0 ? T('New finished work will appear here.', 'ស្នាដៃថ្មីនឹងបង្ហាញនៅទីនេះ។') : T('Try clearing the search or province.', 'សាកលុបការស្វែងរក ឬខេត្ត។')} />
      ) : (<>
        <div className="flex items-center justify-between text-sm text-slate-500">
          <span className="inline-flex items-center gap-1.5 font-semibold"><SlidersHorizontal className="size-4" />{filtered.length} {T('projects', 'គម្រោង')}</span>
          {fav.count > 0 && <Link to="/favorites" className="inline-flex items-center gap-1 font-bold text-rose-500 hover:text-rose-600"><Heart className="size-4 fill-rose-500" />{fav.count} {T('saved', 'រក្សាទុក')}</Link>}
        </div>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((p, idx) => <ProjectTile key={p.id} p={p} idx={idx} km={km} onOpen={setDetail} />)}
        </div>
      </>)}

      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center">
        <h3 className="text-lg font-extrabold text-navy-800">{T('Want something similar?', 'ចង់បានអ្វីស្រដៀងគ្នា?')}</h3>
        <Link to="/inbox" className="mt-3 inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-extrabold text-white shadow-md transition hover:bg-amber-600">{T('Get a quote', 'សុំតម្លៃ')}<ArrowRight className="size-4" /></Link>
      </div>

      <Modal open={!!detail} onClose={() => setDetail(null)} title={detail ? (km ? (detail.name_km || detail.name) : detail.name) : ''} size="lg">
        {detail && <ProjectDetail p={detail} km={km} T={T} fav={fav} />}
      </Modal>
    </div>
  );
}

function ProjectDetail({ p, km, T, fav }) {
  const rows = [
    (p.province || p.location) && { icon: MapPin, label: T('Location', 'ទីតាំង'), value: [p.location, p.province].filter(Boolean).join(', ') },
    p.road_length_km > 0 && { icon: Route, label: T('Road length', 'ប្រវែងផ្លូវ'), value: `${p.road_length_km} km` },
    p.completed_on && { icon: CalendarCheck, label: T('Completed', 'សម្រេច'), value: p.completed_on },
  ].filter(Boolean);
  return (
    <div className="space-y-4">
      <div className="relative aspect-[16/9] overflow-hidden rounded-xl bg-slate-100">
        {p.photo_url ? <img src={p.photo_url} alt="" className="h-full w-full object-cover" /> : <div className="grid h-full place-items-center"><Building2 className="size-16 text-slate-300" /></div>}
        <span className="absolute left-3 top-3 rounded-lg bg-emerald-500/90 px-2 py-0.5 text-[11px] font-extrabold text-white">{km ? 'សម្រេច' : 'Completed'}</span>
        {money(p.budget, p.currency) && <span className="absolute right-3 top-3 rounded-lg bg-black/50 px-2.5 py-1 text-sm font-extrabold text-white backdrop-blur">{money(p.budget, p.currency)}</span>}
      </div>
      {p.description && <p className="text-sm leading-relaxed text-slate-600">{p.description}</p>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {rows.map((r) => (
          <div key={r.label} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-400"><r.icon className="size-3.5" />{r.label}</div>
            <div className="mt-0.5 font-bold text-navy-800">{r.value}</div>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2 pt-1">
        <Link to="/inbox" className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-extrabold text-white transition hover:bg-amber-600">{T('Get a similar quote', 'សុំតម្លៃស្រដៀង')}<ArrowRight className="size-4" /></Link>
        <button type="button" onClick={() => fav.toggle(p.id)} className={cx('inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold ring-1 transition', fav.has(p.id) ? 'bg-rose-50 text-rose-600 ring-rose-200' : 'bg-white text-slate-600 ring-slate-200 hover:bg-slate-50')}>
          <Heart className={cx('size-4', fav.has(p.id) && 'fill-rose-500')} />{fav.has(p.id) ? T('Saved', 'បានរក្សាទុក') : T('Save', 'រក្សាទុក')}
        </button>
      </div>
    </div>
  );
}
