import { Link } from 'react-router-dom';
import { Heart, ArrowRight, Building2, MapPin, CalendarCheck, Route, Hammer, Trash2 } from 'lucide-react';
import { useI18n } from '../../lib/i18n.jsx';
import { api } from '../../lib/api.js';
import { useAsync, Loading, Empty, cx } from '../../components/ui.jsx';
import { useFavorites } from '../../lib/portal.js';
import { ProjectTile } from './Showcase.jsx';

const money = (v) => (v == null ? null : '$' + Number(v).toLocaleString('en-US'));

export default function Favorites() {
  const { lang } = useI18n();
  const km = lang === 'km';
  const T = (en, k) => (km ? k : en);
  const fav = useFavorites();
  const projects = useAsync(() => api.get('/portal/projects'), []);
  const showcase = useAsync(() => api.get('/portal/showcase'), []);
  const loading = projects.loading || showcase.loading;

  const savedProjects = (projects.data || []).filter((p) => fav.has(p.id));
  const savedShowcase = (showcase.data || []).filter((p) => fav.has('sc_' + p.id));
  const total = savedProjects.length + savedShowcase.length;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="grid size-11 place-items-center rounded-2xl bg-rose-100 text-rose-600"><Heart className="size-6 fill-rose-500" /></div>
          <div>
            <h1 className="text-xl font-extrabold text-navy-800">{T('Saved projects', 'គម្រោងរក្សាទុក')}</h1>
            <p className="text-sm text-slate-500">{T('Projects and work you bookmarked to revisit.', 'គម្រោង និងស្នាដៃដែលអ្នករក្សាទុកដើម្បីមើលម្តងទៀត។')}</p>
          </div>
        </div>
        {fav.count > 0 && <button type="button" onClick={fav.clear} className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold text-slate-400 hover:bg-rose-50 hover:text-rose-500"><Trash2 className="size-4" />{T('Clear all', 'លុបទាំងអស់')}</button>}
      </div>

      {loading ? <Loading rows={4} /> : total === 0 ? (
        <Empty icon={Heart} title={T('Nothing saved yet', 'មិនទាន់រក្សាទុក')}
          hint={T('Tap the heart on any project to save it here.', 'ចុចរូបបេះដូងលើគម្រោងណាមួយ ដើម្បីរក្សាទុក។')}
          action={<Link to="/projects" className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-extrabold text-white transition hover:bg-amber-600">{T('Browse projects', 'មើលគម្រោង')}<ArrowRight className="size-4" /></Link>} />
      ) : (<>
        {savedProjects.length > 0 && (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{savedProjects.map((p, idx) => <ProjectTile key={p.id} p={p} idx={idx} km={km} />)}</div>
        )}
        {savedShowcase.length > 0 && (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {savedShowcase.map((p, idx) => (
              <article key={p.id} className="group relative flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:shadow-lg">
                <div className={cx('relative aspect-[16/10] overflow-hidden', !p.cover_url && 'bg-gradient-to-br from-amber-500 to-orange-600')}>
                  {p.cover_url ? <img src={p.cover_url} alt="" className="h-full w-full object-cover" /> : <div className="grid h-full place-items-center"><Hammer className="size-12 text-white/40" /></div>}
                  <button type="button" onClick={() => fav.toggle('sc_' + p.id)} className="absolute left-3 top-3 grid size-8 place-items-center rounded-full bg-white/85 text-rose-500 shadow backdrop-blur hover:bg-white"><Heart className="size-4 fill-rose-500" /></button>
                  {money(p.value_usd) && <span className="absolute right-3 top-3 rounded-lg bg-black/40 px-2.5 py-1 text-xs font-extrabold text-white backdrop-blur">{money(p.value_usd)}</span>}
                </div>
                <div className="flex flex-1 flex-col p-4">
                  <h3 className="font-extrabold text-navy-800">{km ? p.title_km : (p.title_en || p.title_km)}</h3>
                  <div className="mt-3 flex flex-wrap gap-3 text-xs font-semibold text-slate-500">
                    {p.location && <span className="inline-flex items-center gap-1"><MapPin className="size-3.5 text-amber-500" />{p.location}</span>}
                    {p.completed_on && <span className="inline-flex items-center gap-1"><CalendarCheck className="size-3.5 text-emerald-500" />{p.completed_on}</span>}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </>)}
    </div>
  );
}
