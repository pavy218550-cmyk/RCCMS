import { useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence, useScroll, useSpring } from 'framer-motion';
import {
  Home, Building2, Tags, MessagesSquare, LogOut, UserRound, ChevronDown, Info, Phone, Mail,
  MapPin, Hammer, ArrowRight, ShieldCheck, Sparkles, Search, Heart, FileText, Bell, LayoutGrid,
  X, Clock, Calculator, HelpCircle, Send, Headset, ArrowUp, Route, CheckCircle2, Globe,
  MessageCircle, Phone as PhoneIcon, ArrowUpRight, Newspaper,
} from 'lucide-react';
import { useAuth } from '../lib/auth.jsx';
import AiAssistant from './AiAssistant.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { api } from '../lib/api.js';
import { cx, Avatar } from './ui.jsx';
import { useFavorites, useQuote } from '../lib/portal.js';
import { useNotifications, ensureNotifyPermission } from '../lib/notifier.jsx';
import InstallButton from './InstallButton.jsx';
import LangSwitch from './LangSwitch.jsx';

const NAV = [
  { to: '/home', icon: Home, en: 'Home', km: 'ទំព័រដើម' },
  { to: '/projects', icon: Building2, en: 'Projects', km: 'គម្រោង' },
  { to: '/services', icon: Tags, en: 'Services', km: 'សេវា' },
  { to: '/news', icon: Newspaper, en: 'News', km: 'ព័ត៌មាន' },
  { to: '/inbox', icon: MessagesSquare, en: 'Messages', km: 'សារ', badge: true },
  { icon: Info, en: 'About', km: 'អំពី', children: [
    { to: '/about', icon: Sparkles, en: 'About the company', km: 'អំពីក្រុមហ៊ុន' },
    { to: '/contact', icon: Phone, en: 'Contact us', km: 'ទំនាក់ទំនង' },
    { to: '/home#estimator', icon: Calculator, en: 'Price estimator', km: 'ប៉ាន់ស្មានតម្លៃ' },
    { to: '/home#faq', icon: HelpCircle, en: 'FAQ', km: 'សំណួរ​ចម្លើយ' },
  ] },
];

export default function CustomerLayout() {
  const { user, logout, company } = useAuth();
  const { lang } = useI18n();
  const loc = useLocation();
  const navigate = useNavigate();
  const [unread, setUnread] = useState(0);
  const [search, setSearch] = useState(false);
  const km = lang === 'km';
  const label = (i) => (km ? i.km : i.en);
  const fav = useFavorites();
  const quote = useQuote();

  useEffect(() => {
    let live = true;
    const tick = () => api.get('/portal/threads').then((t) => live && setUnread((t || []).reduce((n, x) => n + (Number(x.unread) || 0), 0))).catch(() => {});
    tick();
    const id = setInterval(tick, 20000);
    return () => { live = false; clearInterval(id); };
  }, [loc.pathname]);

  // Scroll to a #hash target after route change (used by the "Estimator"/"FAQ" nav links).
  useEffect(() => {
    if (loc.hash) {
      const el = document.getElementById(loc.hash.slice(1));
      if (el) setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120);
    } else window.scrollTo({ top: 0 });
  }, [loc.pathname, loc.hash]);

  // Keyboard shortcut: "/" opens search.
  useEffect(() => {
    const on = (e) => { if (e.key === '/' && !/input|textarea/i.test(e.target.tagName)) { e.preventDefault(); setSearch(true); } };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);

  // The customer portal is a bright, public-facing site — always render it in light mode,
  // even when the staff app's dark theme is on, then restore the user's choice on the way out.
  useEffect(() => {
    const root = document.documentElement;
    const wasDark = root.classList.contains('dark');
    root.classList.remove('dark');
    const meta = document.querySelector('meta[name="theme-color"]');
    const prev = meta?.getAttribute('content');
    meta?.setAttribute('content', '#f59e0b');
    return () => { if (wasDark) root.classList.add('dark'); if (prev) meta?.setAttribute('content', prev); };
  }, []);

  const refreshUnread = () => api.get('/portal/threads').then((t) => setUnread((t || []).reduce((n, x) => n + (Number(x.unread) || 0), 0))).catch(() => {});

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-clip bg-[#fffdf5] text-slate-800">
      <PageDecor />
      <ScrollProgress />
      <TopBar {...{ user, company, logout, km, label, unread, fav, quote, openSearch: () => setSearch(true), navigate }} />
      <main className="relative z-10 mx-auto w-full max-w-7xl flex-1 px-4 pb-24 pt-5 md:pb-12">
        <AnimatePresence mode="wait">
          <motion.div key={loc.pathname} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
            <Outlet context={{ refreshUnread }} />
          </motion.div>
        </AnimatePresence>
      </main>
      <Footer company={company} km={km} />
      <BottomBar km={km} label={label} unread={unread} quoteCount={quote.count} />
      <AssistantWidget km={km} company={company} navigate={navigate} />
      <AiAssistant side="left" />
      <BackToTop />
      <AnimatePresence>{search && <SearchOverlay km={km} onClose={() => setSearch(false)} navigate={navigate} />}</AnimatePresence>
    </div>
  );
}

/* Warm cream backdrop + angular yellow corner accents, matching the SC reference. */
function PageDecor() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      <div className="absolute inset-0 bg-gradient-to-br from-amber-50/70 via-[#fffdf5] to-amber-100/40" />
      {/* top-left angular wedge */}
      <div className="absolute -left-24 -top-24 size-96 -rotate-12 bg-gradient-to-br from-amber-300/30 to-transparent" style={{ clipPath: 'polygon(0 0, 100% 0, 0 100%)' }} />
      {/* top-right thin yellow stripes */}
      <div className="absolute right-0 top-0 h-80 w-40 bg-gradient-to-l from-amber-200/40 to-transparent" style={{ clipPath: 'polygon(100% 0, 100% 100%, 20% 0)' }} />
      {/* bottom-left wedge */}
      <div className="absolute -bottom-24 -left-16 size-80 bg-gradient-to-tr from-amber-200/40 to-transparent" style={{ clipPath: 'polygon(0 100%, 100% 100%, 0 0)' }} />
      {/* soft glow */}
      <div className="absolute right-[-10%] top-1/3 size-[32rem] rounded-full bg-amber-300/10 blur-3xl" />
    </div>
  );
}

function ScrollProgress() {
  const { scrollYProgress } = useScroll();
  const x = useSpring(scrollYProgress, { stiffness: 120, damping: 30, restDelta: 0.001 });
  return <motion.div style={{ scaleX: x }} className="fixed inset-x-0 top-0 z-50 h-0.5 origin-left bg-gradient-to-r from-amber-400 via-amber-500 to-orange-500" />;
}

function NotifyBell({ km, navigate }) {
  const { rows, unread, markAllRead, reload } = useNotifications({ interval: 25000 });
  const [open, setOpen] = useState(false);
  const go = (link) => navigate(link === '/profile' || link === '/preferences' ? '/account' : (link || '/inbox'));
  const toggle = () => { ensureNotifyPermission(); if (!open) reload(); setOpen((o) => !o); };
  return (
    <div className="relative">
      <button type="button" onClick={toggle} title={km ? 'ការជូនដំណឹង' : 'Notifications'} aria-label={km ? 'ការជូនដំណឹង' : 'Notifications'}
        className="relative grid size-9 place-items-center rounded-xl text-slate-300 transition hover:bg-white/10 hover:text-white">
        <Bell className={cx('size-[18px]', unread > 0 && 'origin-top animate-[wiggle_1s_ease-in-out_2]')} />
        {unread > 0 && <span className="absolute -right-0.5 -top-0.5 grid min-w-[18px] place-items-center rounded-full bg-rose-500 px-1 text-[10px] font-extrabold text-white ring-2 ring-neutral-900">{unread > 9 ? '9+' : unread}</span>}
      </button>
      <AnimatePresence>
        {open && (<>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}
            className="absolute right-0 z-20 mt-2 w-[min(88vw,340px)] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5">
              <b className="text-sm text-navy-800">{km ? 'ការជូនដំណឹង' : 'Notifications'}</b>
              {unread > 0 && <button type="button" className="text-xs font-semibold text-amber-600 hover:underline" onClick={markAllRead}>{km ? 'អានទាំងអស់' : 'Mark all read'}</button>}
            </div>
            <div className="max-h-[60vh] overflow-y-auto p-1.5">
              {(!rows || rows.length === 0) && <div className="px-3 py-8 text-center text-sm text-slate-400">{km ? 'មិនទាន់មានការជូនដំណឹង' : 'No notifications yet'}</div>}
              {(rows || []).map((n) => (
                <button key={n.id} type="button" onClick={() => { setOpen(false); go(n.link); }}
                  className={cx('flex w-full items-start gap-2.5 rounded-xl px-3 py-2.5 text-left transition hover:bg-slate-50', n.is_read === 'N' && 'bg-amber-50/60')}>
                  <span className={cx('mt-1.5 size-2 shrink-0 rounded-full', n.is_read === 'N' ? 'bg-amber-500' : 'bg-slate-200')} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-navy-800">{n.title}</span>
                    {n.message && <span className="mt-0.5 block text-xs leading-snug text-slate-500 line-clamp-2">{n.message}</span>}
                  </span>
                </button>
              ))}
            </div>
          </motion.div>
        </>)}
      </AnimatePresence>
    </div>
  );
}

function IconBtn({ icon: Icon, badge, label, onClick, className }) {
  return (
    <button type="button" onClick={onClick} title={label} aria-label={label}
      className={cx('relative grid size-9 place-items-center rounded-xl text-slate-300 transition hover:bg-white/10 hover:text-white', className)}>
      <Icon className="size-[18px]" />
      {badge > 0 && <span className="absolute -right-0.5 -top-0.5 grid min-w-[18px] place-items-center rounded-full bg-rose-500 px-1 text-[10px] font-extrabold text-white ring-2 ring-neutral-900">{badge > 9 ? '9+' : badge}</span>}
    </button>
  );
}

function TopBar({ user, company, logout, km, label, unread, fav, quote, openSearch, navigate }) {
  const [open, setOpen] = useState(null);
  const { pathname } = useLocation();
  const close = () => setOpen(null);
  const name = (km ? company?.company_name_km : company?.company_name_en) || company?.company_name_en || 'RCCMS';
  const tagline = company?.company_tagline || 'Build Better • Connect Stronger';
  const NAV_ACTIVE = 'bg-gradient-to-b from-amber-300 to-amber-500 text-neutral-900 shadow-[0_6px_14px_-4px_rgba(245,177,0,.6)]';
  const NAV_IDLE = 'text-slate-200 hover:bg-white/10 hover:text-white';

  const Item = ({ i }) => {
    if (i.children) {
      const active = i.children.some((c) => pathname === c.to);
      return (
        <div className="relative">
          <button type="button" onClick={() => setOpen(open === i.en ? null : i.en)}
            className={cx('flex items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 py-2 text-sm font-semibold transition xl:px-3', active ? NAV_ACTIVE : NAV_IDLE)}>
            <i.icon className="size-4 shrink-0" />{label(i)}<ChevronDown className={cx('size-3.5 transition', open === i.en && 'rotate-180')} />
          </button>
          <AnimatePresence>
            {open === i.en && (<>
              <div className="fixed inset-0 z-10" onClick={close} />
              <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}
                className="absolute left-0 z-20 mt-3 w-60 overflow-hidden rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl">
                {i.children.map((c) => (
                  <button key={c.to} type="button" onClick={() => { close(); navigate(c.to); }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-700 hover:bg-amber-50">
                    <span className="grid size-8 place-items-center rounded-lg bg-amber-50 text-amber-600"><c.icon className="size-4" /></span>{label(c)}
                  </button>
                ))}
              </motion.div>
            </>)}
          </AnimatePresence>
        </div>
      );
    }
    return (
      <NavLink to={i.to} className={({ isActive }) => cx('relative flex items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 py-2 text-sm font-semibold transition xl:px-3',
        isActive ? NAV_ACTIVE : NAV_IDLE)}>
        <i.icon className="size-4 shrink-0" />{label(i)}
        {i.badge && unread > 0 && <span className="grid min-w-5 place-items-center rounded-full bg-rose-500 px-1 text-[10px] font-extrabold text-white">{unread > 9 ? '9+' : unread}</span>}
      </NavLink>
    );
  };

  return (
    <header className="sticky top-0 z-40 px-2 pt-2 sm:px-3 sm:pt-3">
      <div className="relative mx-auto flex h-[4.1rem] max-w-7xl items-center gap-2 rounded-[1.5rem] border border-amber-400/30 bg-gradient-to-b from-neutral-800 via-neutral-900 to-black px-2 shadow-[0_18px_44px_-18px_rgba(0,0,0,.75)] ring-1 ring-black/50 sm:gap-3 sm:px-3">
        {/* glossy top sheen + inner edge so the bar reads as a raised 3D panel */}
        <span aria-hidden className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-amber-200/60 to-transparent" />
        <span aria-hidden className="pointer-events-none absolute inset-0 rounded-[1.5rem] ring-1 ring-inset ring-white/5" />

        <NavLink to="/home" className="group relative flex min-w-0 shrink items-center gap-2.5 rounded-2xl border border-amber-400/25 bg-black/30 py-1.5 pl-1.5 pr-1 transition hover:border-amber-400/50 sm:pr-3">
          <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-xl bg-gradient-to-br from-neutral-900 to-black ring-1 ring-amber-400/40">
            <img src={company?.company_logo || '/brand/mark.png'} alt="" className="size-9 object-contain" />
          </span>
          <div className="hidden min-w-0 leading-tight sm:block">
            <div className="max-w-[160px] truncate text-sm font-extrabold text-white xl:max-w-[220px]">{name}</div>
            <div className="whitespace-nowrap text-[10px] font-semibold italic text-amber-400">{tagline}</div>
          </div>
        </NavLink>

        <nav className="relative hidden min-w-0 flex-1 items-center justify-center gap-0.5 lg:flex xl:gap-1">{NAV.map((i) => <Item key={i.en} i={i} />)}</nav>

        <div className="relative ml-auto flex shrink-0 items-center gap-0.5">
          <button type="button" onClick={openSearch} title={km ? 'ស្វែងរក' : 'Search'}
            className="hidden items-center gap-2 rounded-full border border-white/10 bg-black/40 py-2 pl-3 pr-10 text-xs font-semibold text-slate-400 transition hover:border-amber-400/40 hover:text-slate-200 xl:flex">
            <Search className="size-4" />{km ? 'ស្វែងរក...' : 'Search...'}
          </button>
          <IconBtn icon={Search} label={km ? 'ស្វែងរក' : 'Search'} onClick={openSearch} className="xl:hidden" />
          <NotifyBell km={km} navigate={navigate} />
          <AppsMenu km={km} navigate={navigate} quoteCount={quote.count} savedCount={fav.count} unread={unread} />
          <div className="mx-1 hidden h-6 w-px bg-white/10 lg:block" />
          <LangSwitch dark className="hidden lg:flex" />
          <MeMenu user={user} logout={logout} km={km} navigate={navigate} />
        </div>
      </div>
    </header>
  );
}

function AppsMenu({ km, navigate, quoteCount = 0, savedCount = 0, unread = 0 }) {
  const [open, setOpen] = useState(false);
  const apps = [
    { to: '/home', icon: Home, en: 'Home', km: 'ទំព័រដើម', tone: 'from-amber-400 to-orange-500' },
    { to: '/projects', icon: Building2, en: 'Projects', km: 'គម្រោង', tone: 'from-blue-500 to-indigo-600' },
    { to: '/services', icon: Tags, en: 'Services', km: 'សេវា', tone: 'from-emerald-500 to-teal-600' },
    { to: '/news', icon: Newspaper, en: 'News', km: 'ព័ត៌មាន', tone: 'from-orange-500 to-red-500' },
    { to: '/quote', icon: FileText, en: 'My quote', km: 'សុំតម្លៃ', tone: 'from-violet-500 to-purple-600', badge: quoteCount },
    { to: '/favorites', icon: Heart, en: 'Saved', km: 'រក្សាទុក', tone: 'from-rose-500 to-pink-600', badge: savedCount },
    { to: '/inbox', icon: MessagesSquare, en: 'Messages', km: 'សារ', tone: 'from-sky-500 to-cyan-600', badge: unread },
    { to: '/about', icon: Info, en: 'About', km: 'អំពី', tone: 'from-slate-500 to-slate-700' },
    { to: '/contact', icon: Phone, en: 'Contact', km: 'ទំនាក់ទំនង', tone: 'from-fuchsia-500 to-pink-600' },
  ];
  return (
    <div className="relative hidden sm:block">
      <IconBtn icon={LayoutGrid} label={km ? 'កម្មវិធី' : 'Quick apps'} onClick={() => setOpen((m) => !m)} />
      <AnimatePresence>
        {open && (<>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}
            className="absolute right-0 z-20 mt-2 w-64 rounded-2xl border border-slate-200 bg-white p-3 shadow-xl">
            <div className="mb-2 px-1 text-xs font-bold uppercase tracking-wider text-slate-400">{km ? 'ផ្លូវកាត់' : 'Quick access'}</div>
            <div className="grid grid-cols-3 gap-2">
              {apps.map((a) => (
                <button key={a.to} type="button" onClick={() => { setOpen(false); navigate(a.to); }}
                  className="relative flex flex-col items-center gap-1.5 rounded-xl p-2 text-center hover:bg-slate-50">
                  <span className={cx('relative grid size-10 place-items-center rounded-xl bg-gradient-to-br text-white shadow', a.tone)}>
                    <a.icon className="size-5" />
                    {a.badge > 0 && <span className="absolute -right-1 -top-1 grid min-w-[18px] place-items-center rounded-full bg-rose-500 px-1 text-[10px] font-extrabold text-white ring-2 ring-white">{a.badge > 9 ? '9+' : a.badge}</span>}
                  </span>
                  <span className="text-[11px] font-bold text-slate-600">{km ? a.km : a.en}</span>
                </button>
              ))}
            </div>
          </motion.div>
        </>)}
      </AnimatePresence>
    </div>
  );
}

function MeMenu({ user, logout, km, navigate }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen((m) => !m)} className="flex items-center gap-2 rounded-full border border-amber-400/30 bg-gradient-to-b from-amber-300 to-amber-500 py-1.5 pl-1.5 pr-2.5 text-sm font-bold text-neutral-900 shadow-[0_6px_14px_-4px_rgba(245,177,0,.6)] transition hover:from-amber-200 hover:to-amber-400">
        <Avatar name={user?.name || 'C'} src={user?.photo} size={28} className="!ring-neutral-900/10" />
        <span className="hidden max-w-24 truncate sm:block">{user?.name || (km ? 'អតិថិជន' : 'Customer')}</span>
        <ChevronDown className={cx('size-4 text-neutral-900/60 transition', open && 'rotate-180')} />
      </button>
      <AnimatePresence>
        {open && (<>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}
            className="absolute right-0 z-20 mt-2 w-60 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center gap-3 border-b border-slate-100 bg-gradient-to-br from-amber-50 to-white px-4 py-3">
              <Avatar name={user?.name || 'C'} src={user?.photo} size={40} className="!ring-amber-100" />
              <div className="min-w-0">
                <div className="truncate text-sm font-bold text-navy-800">{user?.name}</div>
                <div className="truncate text-xs text-slate-500">{user?.email}</div>
              </div>
            </div>
            {[
              { icon: UserRound, en: 'Account & security', km: 'គណនី និងសុវត្ថិភាព', to: '/account' },
              { icon: FileText, en: 'My quote list', km: 'បញ្ជីសុំតម្លៃ', to: '/quote' },
              { icon: Heart, en: 'Saved projects', km: 'គម្រោងរក្សាទុក', to: '/favorites' },
              { icon: MessagesSquare, en: 'My messages', km: 'សាររបស់ខ្ញុំ', to: '/inbox' },
            ].map((m) => (
              <button key={m.to} type="button" onClick={() => { setOpen(false); navigate(m.to); }} className="flex w-full items-center gap-2.5 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"><m.icon className="size-4 text-slate-400" />{km ? m.km : m.en}</button>
            ))}
            <div className="px-3 py-2 sm:hidden"><LangSwitch className="w-full justify-center bg-slate-50 ring-1 ring-slate-200" /></div>
            <div className="border-t border-slate-100 p-2"><InstallButton full className="w-full justify-center" /></div>
            <button type="button" onClick={logout} className="flex w-full items-center gap-2.5 border-t border-slate-100 px-4 py-2.5 text-sm font-semibold text-rose-600 hover:bg-rose-50"><LogOut className="size-4" />{km ? 'ចាកចេញ' : 'Sign out'}</button>
          </motion.div>
        </>)}
      </AnimatePresence>
    </div>
  );
}

// ---------------------------------------------------------------- global search overlay
function SearchOverlay({ km, onClose, navigate }) {
  const [q, setQ] = useState('');
  const [data, setData] = useState({ projects: [], services: [] });
  const inputRef = useRef(null);
  useEffect(() => {
    inputRef.current?.focus();
    Promise.all([api.get('/portal/projects').catch(() => []), api.get('/portal/services').catch(() => [])])
      .then(([projects, services]) => setData({ projects: projects || [], services: services || [] }));
    const esc = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, []); // eslint-disable-line
  const term = q.trim().toLowerCase();
  const match = (...xs) => xs.filter(Boolean).some((s) => String(s).toLowerCase().includes(term));
  const proj = term ? data.projects.filter((p) => match(p.name, p.name_km, p.province, p.location, p.description)) : data.projects.slice(0, 4);
  const svc = term ? data.services.filter((s) => match(s.name_en, s.name_km, s.desc_en, s.desc_km)) : data.services.slice(0, 4);
  const go = (to) => { onClose(); navigate(to); };
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      className="fixed inset-0 z-[60] flex items-start justify-center bg-navy-900/40 p-4 pt-20 backdrop-blur-sm" onClick={onClose}>
      <motion.div initial={{ opacity: 0, y: -16, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -16 }}
        onClick={(e) => e.stopPropagation()} className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center gap-2.5 border-b border-slate-100 bg-gradient-to-r from-amber-50 to-white px-4">
          <span className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow"><Search className="size-4" /></span>
          <input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder={km ? 'ស្វែងរកគម្រោង ឬសេវា...' : 'Search projects or services...'}
            className="h-16 flex-1 bg-transparent text-base font-medium outline-none placeholder:text-slate-400" />
          <button type="button" onClick={onClose} className="grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100"><X className="size-4" /></button>
        </div>
        <div className="max-h-[62vh] overflow-y-auto p-2.5">
          {!term && <div className="px-2 pb-1 pt-1 text-[11px] font-bold uppercase tracking-wider text-amber-600">{km ? 'ពេញនិយម' : 'Popular'}</div>}
          <Section title={km ? 'គម្រោង' : 'Projects'} items={proj} empty={km ? 'រកមិនឃើញគម្រោង' : 'No projects found'}
            render={(p) => (<button key={p.id} type="button" onClick={() => go('/projects')} className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-amber-50">
              <span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-xl bg-blue-50 text-blue-600">{p.photo_url ? <img src={p.photo_url} alt="" className="size-11 object-cover" /> : <Building2 className="size-5" />}</span>
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold text-navy-800">{km ? (p.name_km || p.name) : p.name}</span><span className="block truncate text-xs text-slate-400">{[p.province || p.location, p.road_length_km > 0 ? `${p.road_length_km} km` : null].filter(Boolean).join(' · ')}</span></span>
              <ArrowUpRight className="size-4 shrink-0 text-slate-300" />
            </button>)} />
          <Section title={km ? 'សេវា' : 'Services'} items={svc} empty={km ? 'រកមិនឃើញសេវា' : 'No services found'}
            render={(s) => (<button key={s.id} type="button" onClick={() => go('/services')} className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-amber-50">
              <span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-xl bg-emerald-50 text-emerald-600">{s.image_url ? <img src={s.image_url} alt="" className="size-11 object-cover" /> : <Tags className="size-5" />}</span>
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold text-navy-800">{km ? (s.name_km || s.name_en) : (s.name_en || s.name_km)}</span><span className="block truncate text-xs text-slate-400">{km ? s.desc_km : s.desc_en}</span></span>
              <ArrowUpRight className="size-4 shrink-0 text-slate-300" />
            </button>)} />
        </div>
        <div className="flex items-center justify-center gap-3 border-t border-slate-100 bg-slate-50 px-4 py-2 text-[11px] font-semibold text-slate-400">
          <span className="inline-flex items-center gap-1"><kbd className="rounded bg-white px-1.5 py-0.5 font-sans ring-1 ring-slate-200">/</kbd> {km ? 'បើក' : 'open'}</span>
          <span className="inline-flex items-center gap-1"><kbd className="rounded bg-white px-1.5 py-0.5 font-sans ring-1 ring-slate-200">Esc</kbd> {km ? 'បិទ' : 'close'}</span>
        </div>
      </motion.div>
    </motion.div>
  );
}
function Section({ title, items, empty, render }) {
  return (
    <div className="mb-1">
      <div className="px-3 pt-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">{title}</div>
      {items.length === 0 ? <div className="px-3 py-3 text-sm text-slate-400">{empty}</div> : items.map(render)}
    </div>
  );
}

// ---------------------------------------------------------------- floating assistant
function AssistantWidget({ km, company, navigate }) {
  const [open, setOpen] = useState(false);
  const actions = [
    { icon: MessagesSquare, en: 'Send a message', km: 'ផ្ញើសារ', onClick: () => navigate('/inbox'), tone: 'from-amber-400 to-orange-500' },
    { icon: FileText, en: 'Request a quote', km: 'សុំតម្លៃ', onClick: () => navigate('/quote'), tone: 'from-violet-500 to-purple-600' },
    { icon: Building2, en: 'Browse projects', km: 'មើលគម្រោង', onClick: () => navigate('/projects'), tone: 'from-blue-500 to-indigo-600' },
  ];
  return (
    <div className="fixed bottom-20 right-4 z-40 lg:bottom-6">
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: 12, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12, scale: 0.95 }}
            className="mb-3 w-72 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center gap-2.5 bg-gradient-to-br from-navy-800 to-blue-900 px-4 py-3 text-white">
              <span className="grid size-9 place-items-center rounded-full bg-white/15"><Headset className="size-5" /></span>
              <div><div className="text-sm font-extrabold">{km ? 'ត្រូវការជំនួយ?' : 'Need help?'}</div><div className="text-[11px] text-slate-300">{km ? 'ក្រុមយើងឆ្លើយតបរហ័ស' : 'Our team replies fast'}</div></div>
            </div>
            <div className="space-y-1.5 p-3">
              {actions.map((a) => (
                <button key={a.en} type="button" onClick={() => { setOpen(false); a.onClick(); }} className="flex w-full items-center gap-2.5 rounded-xl p-2 text-left hover:bg-slate-50">
                  <span className={cx('grid size-9 place-items-center rounded-xl bg-gradient-to-br text-white', a.tone)}><a.icon className="size-4" /></span>
                  <span className="text-sm font-bold text-navy-800">{km ? a.km : a.en}</span>
                </button>
              ))}
              {company?.company_phone && <a href={`tel:${company.company_phone}`} className="flex items-center gap-2.5 rounded-xl p-2 hover:bg-slate-50"><span className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white"><PhoneIcon className="size-4" /></span><span className="text-sm font-bold text-navy-800">{company.company_phone}</span></a>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <button type="button" onClick={() => setOpen((m) => !m)} aria-label="assistant"
        className="grid size-14 place-items-center rounded-full bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-xl shadow-amber-500/30 transition hover:scale-105">
        <AnimatePresence mode="wait">
          {open ? <motion.span key="x" initial={{ rotate: -90, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} exit={{ opacity: 0 }}><X className="size-6" /></motion.span>
            : <motion.span key="c" initial={{ rotate: 90, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} exit={{ opacity: 0 }}><Headset className="size-6" /></motion.span>}
        </AnimatePresence>
        {!open && <span className="absolute right-0 top-0 size-3.5 animate-pulse rounded-full bg-emerald-400 ring-2 ring-white" />}
      </button>
    </div>
  );
}

function BackToTop() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const on = () => setShow(window.scrollY > 500);
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  return (
    <AnimatePresence>
      {show && (
        <motion.button type="button" initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }}
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} aria-label="back to top"
          className="fixed bottom-36 right-4 z-40 grid size-10 place-items-center rounded-full border border-slate-200 bg-white text-navy-700 shadow-lg hover:bg-slate-50 lg:bottom-24">
          <ArrowUp className="size-5" />
        </motion.button>
      )}
    </AnimatePresence>
  );
}

function BottomBar({ km, label, unread, quoteCount }) {
  const items = [
    { to: '/home', icon: Home, en: 'Home', km: 'ដើម' },
    { to: '/projects', icon: Building2, en: 'Projects', km: 'គម្រោង' },
    { to: '/services', icon: Tags, en: 'Services', km: 'សេវា' },
    { to: '/quote', icon: FileText, en: 'Quote', km: 'សុំតម្លៃ', badge: quoteCount },
    { to: '/inbox', icon: MessagesSquare, en: 'Messages', km: 'សារ', badge: unread, isUnread: true },
  ];
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-xl lg:hidden" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
      <div className="mx-auto flex max-w-md items-stretch px-1">
        {items.map((i) => (
          <NavLink key={i.to} to={i.to} className={({ isActive }) => cx('relative flex flex-1 flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-bold', isActive ? 'text-amber-600' : 'text-slate-400')}>
            {({ isActive }) => (<>
              <span className="relative"><i.icon className="size-[21px]" strokeWidth={isActive ? 2.5 : 2} />
                {i.badge > 0 && <span className="absolute -right-2.5 -top-1 grid min-w-4 place-items-center rounded-full bg-rose-500 px-1 text-[9px] font-extrabold text-white">{i.badge > 9 ? '9+' : i.badge}</span>}
              </span>
              {km ? i.km : i.en}
            </>)}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}

function Footer({ company, km }) {
  const year = new Date().getFullYear();
  const name = (km ? company?.company_name_km : company?.company_name_en) || company?.company_name_en || 'RCCMS';
  const [email, setEmail] = useState('');
  const [sub, setSub] = useState(false);
  const links = [
    { to: '/home', en: 'Home', km: 'ទំព័រដើម' },
    { to: '/projects', en: 'Our projects', km: 'គម្រោងយើង' },
    { to: '/services', en: 'Services & prices', km: 'សេវា និងតម្លៃ' },
    { to: '/news', en: 'News', km: 'ព័ត៌មាន' },
    { to: '/about', en: 'About us', km: 'អំពីយើង' },
    { to: '/contact', en: 'Contact', km: 'ទំនាក់ទំនង' },
  ];
  return (
    <footer className="relative z-10 mt-auto hidden border-t border-navy-800 bg-gradient-to-b from-navy-900 to-[#0a1222] text-slate-300 lg:block">
      <div className="road-stripe h-1 w-full opacity-70" />
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:grid-cols-2 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <div className="flex items-center gap-2.5">
            <img src={company?.company_logo || '/brand/mark.png'} alt="RCCMS" className="h-11 w-12 object-contain" />
            <div className="text-lg font-extrabold text-white">{name}</div>
          </div>
          <p className="mt-3 max-w-md text-sm text-slate-400">{km ? 'ក្រុមហ៊ុនសាងសង់ផ្លូវ និងហេដ្ឋារចនាសម្ព័ន្ធ — គុណភាព ទាន់ពេល ក្នុងថវិកា។' : 'Road & infrastructure construction — quality work, on time and on budget.'}</p>
          <div className="mt-4 inline-flex items-center gap-2 rounded-full bg-white/5 px-3 py-1.5 text-xs font-semibold text-slate-300 ring-1 ring-white/10"><Hammer className="size-3.5 text-amber-400" />Build Smarter · Grow Stronger</div>
          <div className="mt-4 flex gap-2">
            {company?.company_phone && <a href={`tel:${company.company_phone}`} className="grid size-9 place-items-center rounded-lg bg-white/5 text-slate-300 ring-1 ring-white/10 hover:bg-white/10 hover:text-white"><PhoneIcon className="size-4" /></a>}
            {company?.company_email && <a href={`mailto:${company.company_email}`} className="grid size-9 place-items-center rounded-lg bg-white/5 text-slate-300 ring-1 ring-white/10 hover:bg-white/10 hover:text-white"><Mail className="size-4" /></a>}
            <span className="grid size-9 place-items-center rounded-lg bg-white/5 text-slate-300 ring-1 ring-white/10"><Globe className="size-4" /></span>
            <span className="grid size-9 place-items-center rounded-lg bg-white/5 text-slate-300 ring-1 ring-white/10"><MessageCircle className="size-4" /></span>
          </div>
        </div>
        <div className="lg:col-span-2">
          <div className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">{km ? 'ទំព័រ' : 'Pages'}</div>
          <ul className="space-y-2 text-sm">{links.map((l) => <li key={l.to}><NavLink to={l.to} className="text-slate-400 transition hover:text-white">{km ? l.km : l.en}</NavLink></li>)}</ul>
        </div>
        <div className="lg:col-span-3">
          <div className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">{km ? 'ទំនាក់ទំនង' : 'Contact'}</div>
          <ul className="space-y-2.5 text-sm text-slate-400">
            {company?.company_phone && <li className="flex items-start gap-2"><Phone className="mt-0.5 size-4 shrink-0 text-amber-400" /><a href={`tel:${company.company_phone}`} className="hover:text-white">{company.company_phone}</a></li>}
            {company?.company_email && <li className="flex items-start gap-2"><Mail className="mt-0.5 size-4 shrink-0 text-amber-400" /><a href={`mailto:${company.company_email}`} className="break-all hover:text-white">{company.company_email}</a></li>}
            {company?.company_address && <li className="flex items-start gap-2"><MapPin className="mt-0.5 size-4 shrink-0 text-amber-400" /><span>{company.company_address}</span></li>}
          </ul>
        </div>
        <div className="lg:col-span-3">
          <div className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">{km ? 'ព័ត៌មានថ្មីៗ' : 'Newsletter'}</div>
          <p className="mb-3 text-sm text-slate-400">{km ? 'ទទួលព័ត៌មានគម្រោង និងការផ្តល់ជូនពិសេស។' : 'Project news and special offers.'}</p>
          {sub ? (
            <div className="flex items-center gap-2 rounded-xl bg-emerald-500/15 px-3 py-2.5 text-sm font-semibold text-emerald-300 ring-1 ring-emerald-500/30"><CheckCircle2 className="size-4" />{km ? 'អរគុណ! បានជាវ។' : 'Thanks! Subscribed.'}</div>
          ) : (
            <form onSubmit={(e) => { e.preventDefault(); if (email.includes('@')) setSub(true); }} className="flex gap-2">
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder={km ? 'អ៊ីមែលរបស់អ្នក' : 'Your email'}
                className="h-10 min-w-0 flex-1 rounded-xl border border-white/10 bg-white/5 px-3 text-sm text-white outline-none placeholder:text-slate-500 focus:border-amber-400" />
              <button type="submit" className="grid size-10 shrink-0 place-items-center rounded-xl bg-amber-400 text-navy-900 transition hover:bg-amber-300"><Send className="size-4" /></button>
            </form>
          )}
        </div>
      </div>
      <div className="border-t border-white/10 py-4 text-center text-xs text-slate-500">© {year} {name} · {km ? 'រក្សាសិទ្ធិគ្រប់យ៉ាង' : 'All rights reserved'}</div>
    </footer>
  );
}
