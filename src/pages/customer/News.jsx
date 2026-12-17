import { useState } from 'react';
import { Newspaper, CalendarCheck, X } from 'lucide-react';
import { useI18n } from '../../lib/i18n.jsx';
import { api } from '../../lib/api.js';
import { useAsync, Loading, Empty, Modal, cx } from '../../components/ui.jsx';

const COVERS = ['from-blue-500 to-indigo-600', 'from-amber-500 to-orange-600', 'from-emerald-500 to-teal-600', 'from-rose-500 to-pink-600', 'from-violet-500 to-purple-600', 'from-sky-500 to-cyan-600'];

export default function News() {
  const { lang } = useI18n();
  const km = lang === 'km';
  const T = (en, k) => (km ? k : en);
  const { data, loading } = useAsync(() => api.get('/portal/news'), []);
  const items = data || [];
  const [open, setOpen] = useState(null);

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <div className="grid size-11 place-items-center rounded-2xl bg-neutral-900 text-amber-400"><Newspaper className="size-6" /></div>
        <div>
          <h1 className="text-xl font-extrabold text-navy-900">{T('News & updates', 'ព័ត៌មាន និងបច្ចុប្បន្នភាព')}</h1>
          <p className="text-sm text-slate-500">{T('Announcements and stories from our team.', 'សេចក្ដីប្រកាស និងព័ត៌មានពីក្រុមការងារយើង។')}</p>
        </div>
      </div>

      {loading ? <Loading rows={6} /> : items.length === 0 ? (
        <Empty icon={Newspaper} title={T('No news yet', 'មិនទាន់មានព័ត៌មាន')} hint={T('New posts will appear here.', 'ព័ត៌មានថ្មីនឹងបង្ហាញនៅទីនេះ។')} />
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((n, idx) => (
            <button type="button" key={n.id} onClick={() => setOpen(n)} className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-left shadow-sm transition hover:-translate-y-1 hover:shadow-xl">
              <div className={cx('relative aspect-[16/9] overflow-hidden', !n.image_url && `bg-gradient-to-br ${COVERS[idx % COVERS.length]}`)}>
                {n.image_url ? <img src={n.image_url} alt="" className="h-full w-full object-cover transition group-hover:scale-105" /> : <div className="grid h-full place-items-center"><Newspaper className="size-12 text-white/50" /></div>}
                {n.published_on && <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-lg bg-neutral-950/70 px-2 py-0.5 text-[11px] font-bold text-amber-300 backdrop-blur"><CalendarCheck className="size-3" />{n.published_on}</span>}
              </div>
              <div className="flex flex-1 flex-col p-4">
                <h3 className="font-extrabold text-navy-900 group-hover:text-amber-600">{km ? n.title_km : (n.title_en || n.title_km)}</h3>
                {(km ? n.excerpt_km : (n.excerpt_en || n.excerpt_km)) && <p className="mt-1.5 line-clamp-3 text-sm text-slate-500">{km ? n.excerpt_km : (n.excerpt_en || n.excerpt_km)}</p>}
              </div>
            </button>
          ))}
        </div>
      )}

      <Modal open={!!open} onClose={() => setOpen(null)} title={open ? (km ? open.title_km : (open.title_en || open.title_km)) : ''} size="lg">
        {open && (
          <div className="space-y-4">
            {open.image_url && <img src={open.image_url} alt="" className="aspect-[16/9] w-full rounded-xl object-cover" />}
            {open.published_on && <div className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-700"><CalendarCheck className="size-3.5" />{open.published_on}</div>}
            {(km ? open.excerpt_km : open.excerpt_en) && <p className="text-sm font-semibold text-navy-800">{km ? open.excerpt_km : open.excerpt_en}</p>}
            {(km ? (open.body_km || open.body_en) : (open.body_en || open.body_km)) && <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-600">{km ? (open.body_km || open.body_en) : (open.body_en || open.body_km)}</p>}
          </div>
        )}
      </Modal>
    </div>
  );
}
