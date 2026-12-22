import { useEffect, useMemo, useState, lazy, Suspense } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  MapPin, CalendarCheck, ArrowRight, ArrowLeft, Sparkles, ShieldCheck, Hammer, Clock, Building2,
  Route, Landmark, TrendingUp, Heart, Calculator, Quote, ChevronDown, Star, Users, Wrench,
  Truck, HardHat, Ruler, Phone, CheckCircle2, Award, MessageSquarePlus, HelpCircle, Play,
  ShoppingCart, Newspaper, Settings, ArrowUpRight, Flame, Trophy, ChevronsRight, ChevronsLeft, Handshake,
} from 'lucide-react';
import { useI18n } from '../../lib/i18n.jsx';
import { useAuth } from '../../lib/auth.jsx';
import { api } from '../../lib/api.js';
import { useAsync, Loading, Empty, CountUp, cx } from '../../components/ui.jsx';
import { useFavorites } from '../../lib/portal.js';

const Excavator3D = lazy(() => import('../../components/Excavator3D.jsx'));

const money = (v) => (v == null ? null : '$' + Number(v).toLocaleString('en-US'));
const compact = (v) => {
  const n = Number(v) || 0;
  if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + 'M';
  if (n >= 1e3) return (n / 1e3).toFixed(0) + 'K';
  return String(n);
};
const COVERS = ['from-blue-500 to-indigo-600', 'from-amber-500 to-orange-600', 'from-emerald-500 to-teal-600', 'from-rose-500 to-pink-600', 'from-violet-500 to-purple-600', 'from-sky-500 to-cyan-600'];
const SVC_ICONS = [Route, Truck, HardHat, Ruler, Settings, Hammer, Wrench, Building2];

export default function Showcase() {
  const { lang } = useI18n();
  const { company } = useAuth();
  const km = lang === 'km';
  const T = (en, k) => (km ? k : en);
  const stats = useAsync(() => api.get('/portal/stats'), []);
  const featured = useAsync(() => api.get('/portal/showcase'), []);
  const projects = useAsync(() => api.get('/portal/projects'), []);
  const services = useAsync(() => api.get('/portal/services'), []);
  const news = useAsync(() => api.get('/portal/news'), []);
  const partners = useAsync(() => api.get('/portal/partners'), []);
  const testimonials = useAsync(() => api.get('/portal/testimonials'), []);
  const s = stats.data || {};
  const allProjects = projects.data || [];

  const statCards = [
    { icon: Users, value: s.completed, label: T('Projects completed', 'គម្រោងសម្រេច'), tone: 'text-blue-400' },
    { icon: Route, value: s.km, suffix: ' km', label: T('Road built', 'ផ្លូវសាងសង់'), tone: 'text-emerald-400' },
    { icon: TrendingUp, value: s.value, prefix: '$', compact: true, label: T('Work delivered', 'តម្លៃការងារ'), tone: 'text-amber-400' },
    { icon: Award, value: s.provinces, label: T('Provinces served', 'ខេត្តបម្រើ'), tone: 'text-rose-400' },
  ];

  return (
    <div className="space-y-12">
      <div>
        <HeroCarousel km={km} T={T} projects={allProjects} featured={featured.data || []} loading={projects.loading} />

        {/* Achievements bar — a glossy black + gold pill straddling the hero's bottom edge (SC design) */}
        <section className="relative z-20 mx-1 -mt-9 overflow-hidden rounded-[1.75rem] border border-amber-400/25 bg-gradient-to-b from-neutral-800 via-neutral-900 to-black shadow-[0_22px_55px_-22px_rgba(0,0,0,.75)] ring-1 ring-black/50 sm:-mt-11 lg:mx-5">
          <span aria-hidden className="pointer-events-none absolute inset-x-16 top-0 h-px bg-gradient-to-r from-transparent via-amber-200/50 to-transparent" />
          <div className="grid grid-cols-2 sm:grid-cols-4">
            {statCards.map((c, idx) => (
              <div key={c.label} className={cx('flex items-center gap-3 p-4 sm:p-5',
                idx % 2 === 1 && 'border-l border-white/10',
                idx >= 2 && 'border-t border-white/10 sm:border-t-0',
                idx > 0 && 'sm:border-l sm:border-white/10')}>
                <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-amber-300 to-amber-500 text-neutral-900 shadow-[0_8px_18px_-6px_rgba(245,177,0,.6)]"><c.icon className="size-5" /></span>
                <div className="min-w-0">
                  <div className="text-2xl font-black leading-none text-white">{stats.loading ? '—' : <>{c.prefix || ''}{c.compact ? compact(c.value) : <CountUp value={c.value ?? 0} />}{c.suffix || ''}</>}</div>
                  <div className="mt-1 truncate text-xs font-semibold text-slate-300">{c.label}</div>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      <Machine3D km={km} T={T} accent={company?.brand_color || '#f5b100'} />
      <ServicesGrid km={km} T={T} data={services.data || []} loading={services.loading} />
      <AboutHome km={km} T={T} stats={s} />
      <RecentProjects km={km} T={T} projects={allProjects} loading={projects.loading} />
      {(featured.data || []).length > 0 && (
        <Marked title={T('Featured work', 'ស្នាដៃលេចធ្លោ')} sub={T('Highlights picked by our team.', 'ជ្រើសរើសដោយក្រុមការងារយើង។')}
          action={<Link to="/projects" className="sc-link">{T('View all', 'មើលទាំងអស់')}<ArrowRight className="size-4" /></Link>}>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{featured.data.slice(0, 6).map((p, idx) => <Tile key={p.id} p={p} idx={idx} km={km} />)}</div>
        </Marked>
      )}
      <NewsSection km={km} T={T} data={news.data || []} loading={news.loading} />
      <Estimator km={km} T={T} />
      <DarkBand km={km} T={T} testimonials={testimonials.data || []} partners={partners.data || []} />
      <Faq km={km} T={T} />
      <CtaBanner km={km} T={T} />
    </div>
  );
}

/* Interactive 3D excavator — a wow-factor showpiece the visitor can spin with the mouse/finger. */
function Machine3D({ km, T, accent }) {
  return (
    <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-neutral-950 via-[#101828] to-neutral-900 text-white shadow-2xl ring-1 ring-white/10">
      <div className="pointer-events-none absolute inset-0 opacity-30" style={{ backgroundImage: 'radial-gradient(circle at 20% 10%, rgba(245,177,0,.35), transparent 45%), radial-gradient(circle at 85% 90%, rgba(245,177,0,.18), transparent 50%)' }} />
      {/* subtle grid floor */}
      <div className="pointer-events-none absolute inset-0 opacity-[0.12]" style={{ backgroundImage: 'linear-gradient(rgba(255,255,255,.4) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.4) 1px, transparent 1px)', backgroundSize: '34px 34px', maskImage: 'linear-gradient(to bottom, transparent, black 40%)' }} />
      <div className="relative grid items-center gap-2 p-6 sm:p-8 lg:grid-cols-[1fr_1.1fr]">
        <div className="max-w-md">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-amber-400/15 px-3 py-1 text-xs font-bold text-amber-300 ring-1 ring-amber-400/30">
            <Sparkles className="size-3.5" />{T('3D · interactive', 'ត្រីមាត្រ · អន្តរកម្ម')}
          </div>
          <h2 className="text-2xl font-black leading-tight sm:text-3xl">{T('Our machinery, in ', 'គ្រឿងចក្ររបស់យើង ')}<span className="text-amber-400">{T('3D', 'បែប 3D')}</span></h2>
          <p className="mt-3 text-sm text-neutral-300">{T('Drag to spin the excavator and see it from every angle — the same quality equipment we bring to your site.', 'អូសដើម្បីបង្វិលម៉ាស៊ីនជីក មើលបានគ្រប់ទិស — ជាគ្រឿងចក្រគុណភាពដូចយើងនាំទៅកាន់ការងាររបស់អ្នក។')}</p>
          <div className="mt-4 inline-flex items-center gap-2 rounded-lg bg-white/5 px-3 py-1.5 text-xs font-semibold text-neutral-300 ring-1 ring-white/10">
            <ArrowLeft className="size-3.5 text-amber-400" /><ArrowRight className="size-3.5 text-amber-400" />{T('Drag to rotate', 'អូសដើម្បីបង្វិល')}
          </div>
        </div>
        <div className="relative min-h-[300px]">
          <Suspense fallback={<div className="grid h-[320px] place-items-center text-xs font-semibold text-white/40">3D…</div>}>
            <Excavator3D accent={accent} height={340} className="relative" />
          </Suspense>
        </div>
      </div>
      <div className="road-stripe absolute inset-x-0 bottom-0 h-1.5 opacity-80" />
    </section>
  );
}

/* Section header: SC "//" yellow marker (left) or flanked "❮❮ ❯❯" (centered) */
function Marked({ title, sub, action, children, id, center }) {
  if (center) {
    return (
      <section id={id} className={cx('text-center', id && 'scroll-mt-24')}>
        <div className="mb-6">
          <div className="flex items-center justify-center gap-3">
            <ChevronsLeft className="size-6 text-amber-400" />
            <h2 className="text-xl font-black uppercase tracking-tight text-navy-900 sm:text-2xl">{title}</h2>
            <ChevronsRight className="size-6 text-amber-400" />
          </div>
          {sub && <p className="mx-auto mt-1.5 max-w-xl text-sm text-slate-500">{sub}</p>}
        </div>
        {children}
      </section>
    );
  }
  return (
    <section id={id} className={id ? 'scroll-mt-24' : undefined}>
      <div className="mb-5 flex items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xl font-black italic text-amber-400">//</span>
            <h2 className="text-xl font-black uppercase tracking-tight text-navy-900 sm:text-2xl">{title}</h2>
          </div>
          {sub && <p className="mt-1 text-sm text-slate-500">{sub}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
/* Yellow pill action link used in section headers */
function PillLink({ to, children }) {
  return <Link to={to} className="inline-flex items-center gap-1.5 rounded-full bg-amber-400 px-4 py-2 text-xs font-extrabold text-neutral-900 shadow-sm transition hover:bg-amber-300">{children}<ArrowRight className="size-3.5" /></Link>;
}

/* ---------------------------------------------------------------- hero (dark + angular yellow) */
function HeroCarousel({ km, T, projects, featured, loading }) {
  const slides = useMemo(() => {
    const withPhoto = (projects || []).filter((p) => p.photo_url).slice(0, 5);
    const base = withPhoto.length ? withPhoto : (projects || []).slice(0, 3);
    return base.length ? base : [null];
  }, [projects]);
  const [i, setI] = useState(0);
  useEffect(() => { setI(0); }, [slides.length]);
  useEffect(() => {
    if (slides.length < 2) return;
    const id = setInterval(() => setI((x) => (x + 1) % slides.length), 5000);
    return () => clearInterval(id);
  }, [slides.length]);
  const p = slides[i];
  const go = (d) => setI((x) => (x + d + slides.length) % slides.length);

  const title = p ? (km ? (p.name_km || p.name) : p.name) : null;
  return (
    <section className="relative min-h-[420px] overflow-hidden rounded-3xl bg-neutral-950 text-white shadow-2xl ring-1 ring-white/10 sm:min-h-[460px]">
      {/* big photo on the right with an angular yellow diagonal divider */}
      <div className="absolute inset-y-0 right-0 z-0 w-full lg:w-[62%]">
        {/* yellow diagonal band behind the photo */}
        <div className="absolute inset-0 hidden bg-amber-400 lg:block" style={{ clipPath: 'polygon(14% 0, 100% 0, 100% 100%, 0% 100%)' }} />
        <div className="absolute inset-0 overflow-hidden" style={{ clipPath: 'polygon(17% 0, 100% 0, 100% 100%, 3% 100%)' }}>
          <AnimatePresence mode="wait">
            {p?.photo_url ? (
              <motion.img key={i} src={p.photo_url} alt="" initial={{ opacity: 0, scale: 1.05 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.6 }} className="h-full w-full object-cover" />
            ) : <div className={cx('h-full w-full bg-gradient-to-br', COVERS[i % COVERS.length])} />}
          </AnimatePresence>
          {/* fade the left edge into black so text stays readable */}
          <div className="absolute inset-0 bg-gradient-to-r from-neutral-950 via-neutral-950/55 to-transparent lg:via-neutral-950/15" />
        </div>
      </div>

      {/* trophy badge */}
      <div className="absolute right-5 top-5 z-30 inline-flex items-center gap-1.5 rounded-full bg-amber-400 px-3.5 py-1.5 text-xs font-extrabold text-neutral-900 shadow-lg"><Trophy className="size-3.5" />{T('Top-rated builder', 'ជីកល្អជាងគេ')}</div>

      <div className="road-stripe absolute inset-x-0 bottom-0 z-20 h-1.5 opacity-80" />

      {/* content */}
      <div className="relative z-20 max-w-xl px-7 py-9 sm:px-10 sm:py-12 lg:w-[48%] lg:py-16">
        <div className="mb-4 inline-flex items-center gap-2 rounded-full bg-amber-400/15 px-3 py-1 text-xs font-bold text-amber-300 ring-1 ring-amber-400/30"><Hammer className="size-3.5" />{T('Equipment & infrastructure services', 'ក្រុមឧបករណ៍ និងសេវាកម្មវិស័យ')}</div>
        <h1 className="text-3xl font-black leading-tight sm:text-[2.7rem]">{T('Road construction — ', 'ផ្លូវសាងសង់ ')}<span className="text-amber-400">{T('quality & trust', 'គុណភាព និងទំនុកចិត្ត')}</span></h1>
        <p className="mt-4 max-w-md text-sm text-neutral-300 sm:text-base">{T('Trusted machinery and skilled crews delivering quality infrastructure on time, for your projects.', 'គ្រឿងចក្រ និងក្រុមជំនាញ ផ្ដល់ហេដ្ឋារចនាសម្ព័ន្ធគុណភាព ទាន់ពេល សម្រាប់គម្រោងរបស់អ្នក។')}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link to="/services" className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-5 py-3 text-sm font-extrabold text-neutral-900 shadow-lg shadow-amber-500/25 transition hover:bg-amber-300"><ShoppingCart className="size-4" />{T('Browse services', 'ចូលមើលសេវា')}</Link>
          <Link to="/projects" className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/5 px-5 py-3 text-sm font-bold text-white backdrop-blur-sm transition hover:bg-white/10"><Play className="size-4" />{T('See our work', 'មើលស្នាដៃ')}</Link>
        </div>
        <div className="mt-7 grid grid-cols-2 gap-2.5">
          {[
            { icon: ShieldCheck, en: 'Safety First', sen: 'Work Safely', km: 'សុវត្ថិភាព', skm: 'ការពារសុវត្ថិភាព' },
            { icon: Award, en: 'High Quality', sen: 'Top Standard', km: 'គុណភាពខ្ពស់', skm: 'ស្តង់ដារលំដាប់' },
            { icon: Clock, en: 'On Time', sen: 'Always On Time', km: 'ទាន់ពេល', skm: 'គ្រប់ពេលវេលា' },
            { icon: Handshake, en: 'Trusted Partner', sen: 'Grow Together', km: 'ដៃគូទុកចិត្ត', skm: 'រីកចម្រើនជាមួយគ្នា' },
          ].map((f) => (
            <div key={f.en} className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 backdrop-blur-sm">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-amber-400/15 text-amber-400"><f.icon className="size-[18px]" /></span>
              <div className="min-w-0 leading-tight">
                <div className="truncate text-[13px] font-bold text-white">{T(f.en, f.km)}</div>
                <div className="truncate text-[10px] text-neutral-400">{T(f.sen, f.skm)}</div>
              </div>
            </div>
          ))}
        </div>
        {title && (
          <Link to="/projects" className="mt-6 inline-flex items-center gap-2 rounded-xl bg-white/10 px-3 py-2 text-xs font-semibold text-neutral-200 ring-1 ring-white/15 backdrop-blur-sm transition hover:bg-white/15">
            <Flame className="size-3.5 text-amber-400" /><span className="max-w-[40vw] truncate">{title}</span>{(p.province || p.location) && <span className="text-neutral-400">· {p.province || p.location}</span>}
          </Link>
        )}
      </div>

      {/* carousel controls */}
      {slides.length > 1 && (
        <div className="absolute bottom-5 right-5 z-30 flex items-center gap-2">
          <div className="mr-1 hidden gap-1.5 sm:flex">{slides.map((_, k) => <button key={k} type="button" onClick={() => setI(k)} aria-label={`slide ${k + 1}`} className={cx('h-2 rounded-full transition-all', k === i ? 'w-6 bg-amber-400' : 'w-2 bg-white/40 hover:bg-white/70')} />)}</div>
          <button type="button" onClick={() => go(-1)} aria-label="prev" className="grid size-9 place-items-center rounded-full bg-white/90 text-neutral-900 shadow-lg hover:bg-amber-300"><ArrowLeft className="size-4" /></button>
          <button type="button" onClick={() => go(1)} aria-label="next" className="grid size-9 place-items-center rounded-full bg-white/90 text-neutral-900 shadow-lg hover:bg-amber-300"><ArrowRight className="size-4" /></button>
        </div>
      )}
    </section>
  );
}

/* ---------------------------------------------------------------- services (admin-managed) */
function ServicesGrid({ km, T, data, loading }) {
  const items = (data || []).slice(0, 6);
  if (!loading && items.length === 0) return null;
  return (
    <Marked center title={T('Our services', 'សេវាកម្មរបស់យើង')} sub={T('Full-service road & infrastructure work, delivered end-to-end.', 'ការងារផ្លូវ និងហេដ្ឋារចនាសម្ព័ន្ធពេញលេញ ពីដើមដល់ចប់។')}>
      {loading ? <Loading rows={2} /> : (
        <>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            {items.map((svc, idx) => {
              const Icon = SVC_ICONS[idx % SVC_ICONS.length];
              return (
                <Link to="/services" key={svc.id} className="group relative flex flex-col items-center gap-3 overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 text-center shadow-sm transition hover:-translate-y-1.5 hover:border-amber-300 hover:shadow-xl">
                  <span className="pointer-events-none absolute inset-x-0 top-0 h-1 origin-left scale-x-0 bg-amber-400 transition-transform duration-300 group-hover:scale-x-100" />
                  <span className="grid size-16 place-items-center rounded-full bg-amber-50 text-amber-500 ring-1 ring-amber-100 transition group-hover:bg-amber-400 group-hover:text-neutral-900">
                    {svc.image_url ? <img src={svc.image_url} alt="" className="size-16 rounded-full object-cover" /> : <Icon className="size-8" />}
                  </span>
                  <span className="text-sm font-bold leading-tight text-navy-900">{km ? (svc.name_km || svc.name_en) : (svc.name_en || svc.name_km)}</span>
                </Link>
              );
            })}
          </div>
          <div className="mt-6 flex justify-center"><PillLink to="/services">{T('See all services', 'មើលសេវាទាំងអស់')}</PillLink></div>
        </>
      )}
    </Marked>
  );
}

/* ---------------------------------------------------------------- about on home */
function AboutHome({ km, T, stats }) {
  const { company } = useAuth();
  const name = (km ? company?.company_name_km : company?.company_name_en) || company?.company_name_en || 'RCCMS';
  const points = [
    { icon: ShieldCheck, en: 'Quality to engineering standards', km: 'គុណភាពតាមស្តង់ដារវិស្វកម្ម' },
    { icon: Clock, en: 'Delivered on schedule', km: 'ប្រគល់ទាន់ពេលវេលា' },
    { icon: Users, en: 'Experienced crews & engineers', km: 'ក្រុម និងវិស្វករមានបទពិសោធ' },
  ];
  return (
    <Marked title={T('About the company', 'អំពីក្រុមហ៊ុន')}>
      <div className="grid gap-6 lg:grid-cols-2 lg:items-center">
        <div className="relative overflow-hidden rounded-2xl ring-1 ring-slate-200">
          <img src="/equipment/paver.jpg" alt="" className="aspect-[16/10] w-full object-cover" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
          <div className="absolute bottom-3 left-3 rounded-xl bg-neutral-950/80 px-4 py-2 text-white backdrop-blur">
            <div className="text-xl font-black text-amber-400">{compact(stats.value)}+</div>
            <div className="text-[11px] font-semibold text-neutral-300">{T('USD delivered', 'ដុល្លារការងារ')}</div>
          </div>
        </div>
        <div>
          <h3 className="text-lg font-extrabold text-navy-900">{name}</h3>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">{T('We design and build roads, yards and drainage across the country — combining skilled crews, modern machinery and honest pricing to deliver infrastructure that lasts.', 'យើងរចនា និងសាងសង់ផ្លូវ ទីលាន និងប្រព័ន្ធលូទូទាំងប្រទេស — ផ្សំក្រុមជំនាញ គ្រឿងចក្រទំនើប និងតម្លៃសមរម្យ ដើម្បីផ្តល់ហេដ្ឋារចនាសម្ព័ន្ធដែលប្រើបានយូរ។')}</p>
          <ul className="mt-4 space-y-2.5">
            {points.map((pt) => (
              <li key={pt.en} className="flex items-center gap-2.5 text-sm font-semibold text-navy-800"><span className="grid size-7 place-items-center rounded-lg bg-amber-100 text-amber-700"><pt.icon className="size-4" /></span>{km ? pt.km : pt.en}</li>
            ))}
          </ul>
          <Link to="/about" className="mt-5 inline-flex items-center gap-2 rounded-xl bg-neutral-900 px-5 py-2.5 text-sm font-extrabold text-amber-400 transition hover:bg-neutral-800">{T('Read more', 'អានបន្ថែម')}<ArrowRight className="size-4" /></Link>
        </div>
      </div>
    </Marked>
  );
}

/* ---------------------------------------------------------------- recent projects */
function RecentProjects({ km, T, projects, loading }) {
  const items = (projects || []).slice(0, 3);
  return (
    <Marked title={T('Recent projects', 'គម្រោងថ្មីៗ')} sub={T('Live from our project records.', 'ផ្ទាល់ពីកំណត់ត្រាគម្រោងរបស់យើង។')}
      action={<PillLink to="/projects">{T('View all', 'មើលទាំងអស់')}</PillLink>}>
      {loading ? <Loading rows={3} /> : items.length === 0 ? <Empty title={T('No projects yet', 'មិនទាន់មានគម្រោង')} /> : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{items.map((p, idx) => <ProjectTile key={p.id} p={p} idx={idx} km={km} />)}</div>
      )}
    </Marked>
  );
}

/* ---------------------------------------------------------------- news (admin-managed) */
function NewsSection({ km, T, data, loading }) {
  const items = (data || []).slice(0, 3);
  if (!loading && items.length === 0) return null;
  return (
    <Marked title={T('Latest news', 'ព័ត៌មានថ្មីៗ')} sub={T('Updates and announcements from our team.', 'ព័ត៌មាន និងសេចក្ដីប្រកាសពីក្រុមយើង។')}
      action={<PillLink to="/news">{T('View all', 'មើលទាំងអស់')}</PillLink>}>
      {loading ? <Loading rows={3} /> : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{items.map((n, idx) => <NewsCard key={n.id} n={n} idx={idx} km={km} T={T} />)}</div>
      )}
    </Marked>
  );
}
export function NewsCard({ n, idx, km, T }) {
  return (
    <Link to="/news" className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-1 hover:shadow-xl">
      <div className={cx('relative aspect-[16/9] overflow-hidden', !n.image_url && `bg-gradient-to-br ${COVERS[idx % COVERS.length]}`)}>
        {n.image_url ? <img src={n.image_url} alt="" className="h-full w-full object-cover transition group-hover:scale-105" /> : <div className="grid h-full place-items-center"><Newspaper className="size-12 text-white/50" /></div>}
        {n.published_on && <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-lg bg-neutral-950/70 px-2 py-0.5 text-[11px] font-bold text-amber-300 backdrop-blur"><CalendarCheck className="size-3" />{n.published_on}</span>}
      </div>
      <div className="flex flex-1 flex-col p-4">
        <h3 className="font-extrabold text-navy-900 group-hover:text-amber-600">{km ? n.title_km : (n.title_en || n.title_km)}</h3>
        {(km ? n.excerpt_km : (n.excerpt_en || n.excerpt_km)) && <p className="mt-1.5 line-clamp-2 text-sm text-slate-500">{km ? n.excerpt_km : (n.excerpt_en || n.excerpt_km)}</p>}
        <span className="mt-3 inline-flex items-center gap-1 text-sm font-bold text-amber-600">{T('Read more', 'អានបន្ថែម')}<ArrowRight className="size-4" /></span>
      </div>
    </Link>
  );
}

/* ---------------------------------------------------------------- dark band: testimonials + partners */
function DarkBand({ km, T, testimonials, partners }) {
  const data = testimonials.length ? testimonials : [];
  const [i, setI] = useState(0);
  useEffect(() => { setI(0); }, [data.length]);
  useEffect(() => { if (data.length < 2) return; const id = setInterval(() => setI((x) => (x + 1) % data.length), 6000); return () => clearInterval(id); }, [data.length]);
  const t = data[i];
  return (
    <section className="relative overflow-hidden rounded-3xl bg-neutral-950 p-7 text-white shadow-2xl ring-1 ring-white/10 sm:p-10">
      <div className="pointer-events-none absolute -left-20 -top-20 size-72 -rotate-12 bg-amber-400/10 blur-2xl" />
      <div className="road-stripe absolute inset-x-0 bottom-0 h-1.5 opacity-70" />
      <div className="relative">
        <div className="flex items-center gap-2"><span className="text-xl font-black italic text-amber-400">//</span><h2 className="text-xl font-black uppercase tracking-tight sm:text-2xl">{T('What clients say', 'អតិថិជននិយាយអ្វី')}</h2></div>
        {t ? (
          <div className="mt-6 grid gap-6 lg:grid-cols-[1.4fr_1fr] lg:items-center">
            <AnimatePresence mode="wait">
              <motion.div key={i} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} transition={{ duration: 0.3 }}>
                <Quote className="size-9 text-amber-400" />
                <p className="mt-3 text-lg font-semibold leading-relaxed text-neutral-100">“{km ? (t.quote_km || t.quote_en) : (t.quote_en || t.quote_km)}”</p>
                <div className="mt-5 flex items-center gap-3">
                  {t.photo_url ? <img src={t.photo_url} alt="" className="size-12 rounded-full object-cover ring-2 ring-amber-400" /> : <span className="grid size-12 place-items-center rounded-full bg-amber-400 text-lg font-black text-neutral-900">{(t.author || '?').slice(0, 1)}</span>}
                  <div>
                    <div className="font-extrabold">{t.author}</div>
                    <div className="text-xs font-semibold text-neutral-400">{km ? (t.role_km || t.role_en) : (t.role_en || t.role_km)}</div>
                    <div className="mt-0.5 flex gap-0.5">{Array.from({ length: t.rating || 5 }).map((_, k) => <Star key={k} className="size-3.5 fill-amber-400 text-amber-400" />)}</div>
                  </div>
                </div>
              </motion.div>
            </AnimatePresence>
            {data.length > 1 && <div className="flex gap-1.5 lg:hidden">{data.map((_, k) => <button key={k} type="button" onClick={() => setI(k)} aria-label={`review ${k + 1}`} className={cx('h-1.5 rounded-full transition-all', k === i ? 'w-6 bg-amber-400' : 'w-1.5 bg-white/25')} />)}</div>}
            <div className="hidden flex-col gap-2 lg:flex">
              {data.map((d, k) => (
                <button key={d.id} type="button" onClick={() => setI(k)} className={cx('rounded-xl px-4 py-2.5 text-left text-sm font-semibold transition', k === i ? 'bg-amber-400 text-neutral-900' : 'bg-white/5 text-neutral-300 hover:bg-white/10')}>{d.author}</button>
              ))}
            </div>
          </div>
        ) : null}

        {partners.length > 0 && (
          <div className="mt-9 border-t border-white/10 pt-6">
            <div className="mb-4 text-xs font-bold uppercase tracking-widest text-neutral-400">{T('Our partners', 'ដៃគូរបស់យើង')}</div>
            <div className="flex flex-wrap items-center gap-3">
              {partners.map((pr) => (
                <div key={pr.id} className="flex h-12 min-w-24 items-center justify-center gap-2 rounded-xl bg-white/5 px-4 font-black tracking-wide text-neutral-200 ring-1 ring-white/10">
                  {pr.logo_url ? <img src={pr.logo_url} alt={pr.name} className="h-7 object-contain" /> : pr.name}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- price estimator */
function Estimator({ km, T }) {
  const TYPES = [
    { key: 'asphalt', en: 'Asphalt road', km: 'ផ្លូវកៅស៊ូ', rate: 95000 },
    { key: 'concrete', en: 'Concrete road', km: 'ផ្លូវបេតុង', rate: 120000 },
    { key: 'gravel', en: 'Gravel / laterite', km: 'ផ្លូវក្រួស', rate: 38000 },
    { key: 'drainage', en: 'Drainage system', km: 'ប្រព័ន្ធលូ', rate: 55000 },
  ];
  const [type, setType] = useState(TYPES[0]);
  const [km2, setKm] = useState(3);
  const [width, setWidth] = useState(6);
  const low = Math.round(type.rate * km2 * (width / 6) * 0.9);
  const high = Math.round(type.rate * km2 * (width / 6) * 1.15);
  const fmt = (v) => '$' + Number(v).toLocaleString('en-US');
  return (
    <section id="estimator" className="scroll-mt-24 overflow-hidden rounded-3xl border border-amber-200 bg-amber-50 shadow-sm">
      <div className="grid gap-6 p-6 sm:p-8 lg:grid-cols-2 lg:items-center">
        <div>
          <div className="mb-2 inline-flex items-center gap-2 rounded-full bg-amber-200/70 px-3 py-1 text-xs font-bold text-amber-800"><Calculator className="size-3.5" />{T('Quick estimate', 'ប៉ាន់ស្មានរហ័ស')}</div>
          <h2 className="text-xl font-extrabold text-navy-900 sm:text-2xl">{T('Estimate your road cost', 'ប៉ាន់ស្មានតម្លៃផ្លូវរបស់អ្នក')}</h2>
          <p className="mt-1 text-sm text-slate-600">{T('A rough guide only. Send us the details for a real, negotiable quote.', 'គ្រាន់តែជាការណែនាំ។ ផ្ញើព័ត៌មានមកយើងសម្រាប់តម្លៃពិតដែលអាចចរចា។')}</p>
          <div className="mt-5 space-y-4">
            <div>
              <div className="mb-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">{T('Road type', 'ប្រភេទផ្លូវ')}</div>
              <div className="flex flex-wrap gap-2">{TYPES.map((t) => <button key={t.key} type="button" onClick={() => setType(t)} className={cx('rounded-xl px-3 py-2 text-sm font-bold transition', type.key === t.key ? 'bg-neutral-900 text-amber-400' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50')}>{km ? t.km : t.en}</button>)}</div>
            </div>
            <div><div className="mb-1 flex items-center justify-between text-xs font-bold text-slate-500"><span>{T('Length', 'ប្រវែង')}</span><span className="text-navy-900">{km2} km</span></div><input type="range" min="0.5" max="50" step="0.5" value={km2} onChange={(e) => setKm(Number(e.target.value))} className="w-full accent-amber-500" /></div>
            <div><div className="mb-1 flex items-center justify-between text-xs font-bold text-slate-500"><span>{T('Width', 'ទទឹង')}</span><span className="text-navy-900">{width} m</span></div><input type="range" min="3" max="20" step="1" value={width} onChange={(e) => setWidth(Number(e.target.value))} className="w-full accent-amber-500" /></div>
          </div>
        </div>
        <div className="rounded-2xl bg-neutral-950 p-6 text-white shadow-lg">
          <div className="text-sm font-semibold text-neutral-400">{T('Estimated range', 'តម្លៃប៉ាន់ស្មាន')}</div>
          <div className="mt-1 text-3xl font-black text-amber-400 sm:text-4xl">{fmt(low)} <span className="text-neutral-600">–</span> {fmt(high)}</div>
          <div className="mt-4 space-y-2 text-sm">
            <div className="flex justify-between border-b border-white/10 pb-2"><span className="text-neutral-400">{T('Type', 'ប្រភេទ')}</span><span className="font-bold">{km ? type.km : type.en}</span></div>
            <div className="flex justify-between border-b border-white/10 pb-2"><span className="text-neutral-400">{T('Length', 'ប្រវែង')}</span><span className="font-bold">{km2} km</span></div>
            <div className="flex justify-between"><span className="text-neutral-400">{T('Width', 'ទទឹង')}</span><span className="font-bold">{width} m</span></div>
          </div>
          <Link to="/inbox" className="mt-5 flex items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-extrabold text-neutral-900 transition hover:bg-amber-300">{T('Get a real quote', 'សុំតម្លៃពិត')}<ArrowRight className="size-4" /></Link>
          <p className="mt-2 text-center text-[11px] text-neutral-500">{T('Indicative only — final price after a site survey.', 'ជាការប៉ាន់ស្មាន — តម្លៃពិតក្រោយស្ទង់ទីតាំង។')}</p>
        </div>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- FAQ */
function Faq({ km, T }) {
  const faqs = [
    { en: 'How do I get a price for my project?', km: 'តើខ្ញុំសុំតម្លៃគម្រោងយ៉ាងដូចម្តេច?', aen: 'Send us a message with your location, road length and type. We reply with an indicative price you can negotiate, then arrange a site survey.', akm: 'ផ្ញើសារមកយើងជាមួយទីតាំង ប្រវែង និងប្រភេទផ្លូវ។ យើងឆ្លើយតបជាមួយតម្លៃគោលដែលអ្នកអាចចរចា រួចរៀបចំស្ទង់ទីតាំង។' },
    { en: 'Are the listed prices final?', km: 'តើតម្លៃដែលបង្ហាញ ជាតម្លៃចុងក្រោយទេ?', aen: 'No — the listed prices are a starting point. The final price depends on the site, materials and timeline, and is always negotiable.', akm: 'ទេ — តម្លៃដែលបង្ហាញ ជាចំណុចចាប់ផ្តើម។ តម្លៃពិតអាស្រ័យលើទីតាំង សម្ភារៈ និងពេលវេលា ហើយតែងតែអាចចរចាបាន។' },
    { en: 'Which areas do you cover?', km: 'តើអ្នកធ្វើការនៅតំបន់ណាខ្លះ?', aen: 'We work across many provinces. Just ask us about your location.', akm: 'យើងធ្វើការនៅខេត្តជាច្រើន។ សូមសួរយើងអំពីទីតាំងរបស់អ្នក។' },
    { en: 'Can I track my enquiry?', km: 'តើខ្ញុំអាចតាមដានការសាកសួរបានទេ?', aen: 'Yes. Every message becomes a conversation in your Messages inbox, where our team replies and you can negotiate.', akm: 'បាទ/ចាស។ រាល់សារក្លាយជាការសន្ទនានៅក្នុងប្រអប់សាររបស់អ្នក ដែលក្រុមយើងឆ្លើយតប ហើយអ្នកអាចចរចា។' },
  ];
  const [open, setOpen] = useState(0);
  return (
    <Marked id="faq" title={T('Frequently asked questions', 'សំណួរដែលសួរញឹកញាប់')}>
      <div className="space-y-2.5">
        {faqs.map((f, idx) => (
          <div key={idx} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <button type="button" onClick={() => setOpen(open === idx ? -1 : idx)} className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left">
              <span className="font-bold text-navy-900">{km ? f.km : f.en}</span>
              <ChevronDown className={cx('size-5 shrink-0 text-amber-500 transition', open === idx && 'rotate-180')} />
            </button>
            <AnimatePresence initial={false}>
              {open === idx && <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2 }}><p className="px-5 pb-4 text-sm leading-relaxed text-slate-600">{km ? f.akm : f.aen}</p></motion.div>}
            </AnimatePresence>
          </div>
        ))}
      </div>
    </Marked>
  );
}

function CtaBanner({ km, T }) {
  return (
    <section className="relative overflow-hidden rounded-3xl bg-neutral-950 p-7 text-center text-white shadow-2xl ring-1 ring-white/10 sm:p-10">
      <div className="pointer-events-none absolute -right-16 -top-16 size-56 rotate-12 bg-amber-400/15 blur-2xl" />
      <div className="road-stripe absolute inset-x-0 bottom-0 h-1.5 opacity-70" />
      <h3 className="relative text-2xl font-black sm:text-3xl">{T('Have a project in mind?', 'មានគម្រោងក្នុងចិត្ត?')}</h3>
      <p className="relative mx-auto mt-2 max-w-md text-sm font-semibold text-neutral-300">{T('Send us the details and we will reply with a price you can negotiate.', 'ផ្ញើព័ត៌មានមកយើង យើងនឹងឆ្លើយតបជាមួយតម្លៃដែលអ្នកអាចចរចាបាន។')}</p>
      <div className="relative mt-5 flex flex-wrap justify-center gap-3">
        <Link to="/inbox" className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-6 py-3 text-sm font-extrabold text-neutral-900 shadow-lg transition hover:bg-amber-300">{T('Start a conversation', 'ចាប់ផ្តើមសន្ទនា')}<ArrowRight className="size-4" /></Link>
        <Link to="/quote" className="inline-flex items-center gap-2 rounded-xl border border-white/25 px-6 py-3 text-sm font-extrabold text-white transition hover:bg-white/10"><Calculator className="size-4" />{T('Build a quote', 'បង្កើតតារាងតម្លៃ')}</Link>
      </div>
    </section>
  );
}

function Tile({ p, idx, km }) {
  const fav = useFavorites();
  return (
    <article className="group relative flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-1 hover:shadow-xl">
      <div className={cx('relative aspect-[16/10] overflow-hidden', !p.cover_url && `bg-gradient-to-br ${COVERS[idx % COVERS.length]}`)}>
        {p.cover_url ? <img src={p.cover_url} alt="" className="h-full w-full object-cover transition group-hover:scale-105" /> : <div className="flex h-full items-center justify-center"><Hammer className="size-12 text-white/40" /></div>}
        {money(p.value_usd) && <span className="absolute right-3 top-3 rounded-lg bg-neutral-950/60 px-2.5 py-1 text-xs font-extrabold text-amber-300 backdrop-blur">{money(p.value_usd)}</span>}
        <button type="button" onClick={(e) => { e.preventDefault(); fav.toggle('sc_' + p.id); }} className="absolute left-3 top-3 grid size-8 place-items-center rounded-full bg-white/85 text-rose-500 shadow backdrop-blur transition hover:bg-white" aria-label="save"><Heart className={cx('size-4', fav.has('sc_' + p.id) && 'fill-rose-500')} /></button>
      </div>
      <div className="flex flex-1 flex-col p-4">
        <h3 className="font-extrabold text-navy-900">{km ? p.title_km : (p.title_en || p.title_km)}</h3>
        {(km ? p.summary_km : (p.summary_en || p.summary_km)) && <p className="mt-1 line-clamp-2 text-sm text-slate-500">{km ? p.summary_km : (p.summary_en || p.summary_km)}</p>}
        <div className="mt-3 flex flex-wrap gap-3 text-xs font-semibold text-slate-500">
          {p.location && <span className="inline-flex items-center gap-1"><MapPin className="size-3.5 text-amber-500" />{p.location}</span>}
          {p.completed_on && <span className="inline-flex items-center gap-1"><CalendarCheck className="size-3.5 text-emerald-500" />{p.completed_on}</span>}
        </div>
      </div>
    </article>
  );
}

export function ProjectTile({ p, idx, km, onOpen }) {
  const fav = useFavorites();
  const money2 = (v, c) => (v == null || Number(v) === 0 ? null : (c === 'KHR' ? '៛' : '$') + Number(v).toLocaleString('en-US'));
  const title = km ? (p.name_km || p.name) : p.name;
  return (
    <article className="group relative flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-1 hover:shadow-xl">
      <div className={cx('relative aspect-[16/10] overflow-hidden', !p.photo_url && `bg-gradient-to-br ${COVERS[idx % COVERS.length]}`)}>
        {p.photo_url ? <img src={p.photo_url} alt="" className="h-full w-full object-cover transition group-hover:scale-105" /> : <div className="flex h-full items-center justify-center"><Building2 className="size-12 text-white/40" /></div>}
        <span className="absolute left-3 top-3 rounded-lg bg-emerald-500/90 px-2 py-0.5 text-[11px] font-extrabold text-white">{km ? 'សម្រេច' : 'Completed'}</span>
        {money2(p.budget, p.currency) && <span className="absolute right-3 top-3 rounded-lg bg-neutral-950/60 px-2.5 py-1 text-xs font-extrabold text-amber-300 backdrop-blur">{money2(p.budget, p.currency)}</span>}
        <button type="button" onClick={(e) => { e.preventDefault(); fav.toggle(p.id); }} className="absolute bottom-3 right-3 grid size-8 place-items-center rounded-full bg-white/85 text-rose-500 shadow backdrop-blur transition hover:bg-white" aria-label="save"><Heart className={cx('size-4', fav.has(p.id) && 'fill-rose-500')} /></button>
      </div>
      <div className="flex flex-1 flex-col p-4">
        <h3 className="font-extrabold text-navy-900">{title}</h3>
        {p.description && <p className="mt-1 line-clamp-2 text-sm text-slate-500">{p.description}</p>}
        <div className="mt-3 flex flex-wrap gap-3 text-xs font-semibold text-slate-500">
          {(p.province || p.location) && <span className="inline-flex items-center gap-1"><MapPin className="size-3.5 text-amber-500" />{p.province || p.location}</span>}
          {p.road_length_km > 0 && <span className="inline-flex items-center gap-1"><Route className="size-3.5 text-indigo-500" />{p.road_length_km} km</span>}
          {p.completed_on && <span className="inline-flex items-center gap-1"><CalendarCheck className="size-3.5 text-emerald-500" />{p.completed_on}</span>}
        </div>
        {onOpen && <button type="button" onClick={() => onOpen(p)} className="mt-3 inline-flex items-center gap-1 self-start text-sm font-bold text-amber-600 hover:text-amber-700">{km ? 'មើលលម្អិត' : 'View details'}<ArrowRight className="size-4" /></button>}
      </div>
    </article>
  );
}
