import { Link } from 'react-router-dom';
import { ShieldCheck, Clock, Hammer, Users, Route, Landmark, TrendingUp, MapPin, ArrowRight, Sparkles } from 'lucide-react';
import { useI18n } from '../../lib/i18n.jsx';
import { useAuth } from '../../lib/auth.jsx';
import { api } from '../../lib/api.js';
import { useAsync, cx } from '../../components/ui.jsx';

const compact = (v) => {
  const n = Number(v) || 0;
  if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + 'M';
  if (n >= 1e3) return (n / 1e3).toFixed(0) + 'K';
  return String(n);
};

export default function About() {
  const { lang } = useI18n();
  const { company } = useAuth();
  const km = lang === 'km';
  const T = (en, k) => (km ? k : en);
  const stats = useAsync(() => api.get('/portal/stats'), []);
  const s = stats.data || {};
  const name = (km ? company?.company_name_km : company?.company_name_en) || company?.company_name_en || 'RCCMS';

  const values = [
    { icon: ShieldCheck, en: 'Quality first', km: 'គុណភាពមុនគេ', den: 'Built to engineering standards and inspected at every stage.', dkm: 'សាងសង់តាមស្តង់ដារវិស្វកម្ម និងត្រួតពិនិត្យគ្រប់ដំណាក់កាល។', tone: 'from-blue-500 to-indigo-600' },
    { icon: Clock, en: 'On schedule', km: 'ទាន់ពេលវេលា', den: 'Clear timelines and steady progress you can follow.', dkm: 'កាលវិភាគច្បាស់លាស់ និងវឌ្ឍនភាពដែលអ្នកអាចតាមដាន។', tone: 'from-emerald-500 to-teal-600' },
    { icon: Hammer, en: 'Full service', km: 'សេវាពេញលេញ', den: 'From survey and earthworks to surfacing and drainage.', dkm: 'ចាប់ពីការស្ទង់ និងការដីរហូតដល់កំរាលផ្ទៃ និងប្រព័ន្ធលូ។', tone: 'from-amber-500 to-orange-600' },
    { icon: Users, en: 'Experienced team', km: 'ក្រុមមានបទពិសោធ', den: 'Skilled operators and engineers with modern machines.', dkm: 'អ្នកបើកបរ និងវិស្វករជំនាញ ជាមួយគ្រឿងចក្រទំនើប។', tone: 'from-rose-500 to-pink-600' },
  ];
  const nums = [
    { icon: Landmark, value: s.completed, label: T('Projects', 'គម្រោង') },
    { icon: Route, value: `${compact(s.km)} km`, label: T('Road built', 'ផ្លូវសាងសង់') },
    { icon: TrendingUp, value: `$${compact(s.value)}`, label: T('Delivered', 'ការងារ') },
    { icon: MapPin, value: s.provinces, label: T('Provinces', 'ខេត្ត') },
  ];

  return (
    <div className="space-y-8">
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-navy-800 to-blue-900 p-8 text-white shadow-xl sm:p-10">
        <div className="road-stripe absolute inset-x-0 bottom-0 h-1.5 opacity-70" />
        <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-bold ring-1 ring-white/20"><Sparkles className="size-3.5 text-amber-300" />{T('About us', 'អំពីយើង')}</div>
        <h1 className="max-w-2xl text-2xl font-black sm:text-4xl">{name}</h1>
        <p className="mt-3 max-w-2xl text-sm text-slate-200 sm:text-base">{T('We design and build roads, yards and drainage across the country — combining skilled crews, modern machinery and honest pricing to deliver infrastructure that lasts.', 'យើងរចនា និងសាងសង់ផ្លូវ ទីលាន និងប្រព័ន្ធលូទូទាំងប្រទេស — ផ្សំក្រុមជំនាញ គ្រឿងចក្រទំនើប និងតម្លៃសមរម្យ ដើម្បីផ្តល់ហេដ្ឋារចនាសម្ព័ន្ធដែលប្រើបានយូរ។')}</p>
      </section>

      <section className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {nums.map((n) => (
          <div key={n.label} className="rounded-2xl border border-slate-200 bg-white p-4 text-center shadow-sm">
            <n.icon className="mx-auto mb-1.5 size-6 text-blue-600" />
            <div className="text-2xl font-black text-navy-800">{stats.loading ? '—' : (n.value ?? 0)}</div>
            <div className="text-xs font-semibold text-slate-500">{n.label}</div>
          </div>
        ))}
      </section>

      <section>
        <h2 className="mb-4 text-xl font-extrabold text-navy-800">{T('Why choose us', 'ហេតុអ្វីជ្រើសយើង')}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {values.map((v) => (
            <div key={v.en} className="flex gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className={cx('grid size-12 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-white', v.tone)}><v.icon className="size-6" /></div>
              <div>
                <h3 className="font-extrabold text-navy-800">{km ? v.km : v.en}</h3>
                <p className="mt-0.5 text-sm text-slate-500">{km ? v.dkm : v.den}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-blue-200 bg-blue-50 p-6 text-center">
        <h3 className="text-lg font-extrabold text-navy-800">{T('Let’s build something together', 'តោះសាងសង់អ្វីមួយជាមួយគ្នា')}</h3>
        <div className="mt-4 flex flex-wrap justify-center gap-3">
          <Link to="/projects" className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-navy-800 ring-1 ring-slate-200 hover:bg-slate-50">{T('See our work', 'មើលស្នាដៃ')}</Link>
          <Link to="/contact" className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-extrabold text-white shadow-md hover:bg-blue-700">{T('Contact us', 'ទាក់ទងយើង')}<ArrowRight className="size-4" /></Link>
        </div>
      </section>
    </div>
  );
}
