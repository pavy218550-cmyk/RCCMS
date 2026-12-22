import { useCallback, useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  LayoutDashboard, Users, CalendarCheck, Wallet, Clock4, HandCoins, Truck, Fuel, Wrench, Construction, Receipt, TrendingUp,
  BarChart3, PieChart, QrCode, ShieldCheck, Settings, ScrollText, Bell, ChevronDown, Menu, X, LogOut, KeyRound,
  UserCircle2, Home, Search, MapPinned, Palmtree, UserRoundPen, WifiOff, Wifi, SteeringWheel, ClipboardSignature, FolderLock, UsersRound, ClipboardList, ShieldAlert, Megaphone,
  Trash2, ToggleRight, Building2, SlidersHorizontal, Store,
} from 'lucide-react';
import { usePrefs, PrefsEffects, ding } from '../lib/prefs.jsx';
import { osNotify, ensureNotifyPermission } from '../lib/notifier.jsx';
import { useAuth, useRoleLabel } from '../lib/auth.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { api } from '../lib/api.js';
import { ago } from '../lib/format.js';
import { Logo } from './brand.jsx';
import { Avatar, Button, Field, Input, Modal, useToast, cx } from './ui.jsx';
import SecurityPhoto from './SecurityPhoto.jsx';
import LangSwitch from './LangSwitch.jsx';
import ThemeToggle from './ThemeToggle.jsx';
import PasswordField, { isStrongPassword } from './PasswordField.jsx';
import { newVersionAvailable } from '../lib/version.js';
import InstallButton from './InstallButton.jsx';

export const NAV = [
  { group: 'main', items: [
    { to: '/', key: 'dashboard', icon: LayoutDashboard, module: 'dashboard', end: true },
    { to: '/my', key: 'myPortal', icon: UserCircle2, needsEmployee: true },
    { to: '/crew', key: 'myCrew', icon: UsersRound, crewOnly: true },
  ] },
  { group: 'hr', items: [
    { to: '/employees', key: 'employees', icon: Users, module: 'employees' },
    { to: '/applications', key: 'applications', icon: ClipboardSignature, module: 'recruitment' },
    // Staff see everyone's documents; any employee sees their own.
    { to: '/documents', key: 'docVault', icon: FolderLock, module: 'documents', orEmployee: true },
    { to: '/attendance', key: 'attendance', icon: CalendarCheck, module: 'attendance' },
    { to: '/crews', key: 'crews', icon: UsersRound, module: 'crews' },
    { to: '/work-orders', key: 'workOrders', icon: ClipboardList, module: 'workorders' },
    { to: '/leave', key: 'leaveMgmt', icon: Palmtree, module: 'leave' },
    { to: '/overtime', key: 'overtime', icon: Clock4, module: 'overtime' },
    { to: '/payroll', key: 'payroll', icon: Wallet, module: 'payroll' },
    { to: '/loans', key: 'loans', icon: HandCoins, module: 'loans' },
  ] },
  { group: 'ops', items: [
    { to: '/projects', key: 'projects', icon: Construction, module: 'projects' },
    { to: '/customers', key: 'customers', icon: Building2, module: 'customers' },
    { to: '/map', key: 'siteMap', icon: MapPinned, module: 'projects' },
    { to: '/equipment', key: 'vehicles', icon: Truck, module: 'vehicles' },
    { to: '/drivers', key: 'drivers', icon: SteeringWheel, module: 'vehicles' },
    { to: '/fuel', key: 'fuel', icon: Fuel, module: 'fuel' },
    { to: '/maintenance', key: 'maintenance', icon: Wrench, module: 'maintenance' },
    { to: '/safety', key: 'safety', icon: ShieldAlert, module: 'safety', orEmployee: true },
  ] },
  { group: 'finance', items: [
    { to: '/expenses', key: 'expenses', icon: Receipt, module: 'expenses' },
    { to: '/income', key: 'income', icon: TrendingUp, module: 'income' },
    { to: '/crew-spend', key: 'crewSpend', icon: PieChart, module: 'reports', orCrew: true },
    { to: '/reports', key: 'reports', icon: BarChart3, module: 'reports' },
  ] },
  { group: 'system', items: [
    { to: '/qr', key: 'qr', icon: QrCode },
    { to: '/announcements', key: 'announcements', icon: Megaphone, module: 'announcements' },
    { to: '/portal', key: 'customerPortal', icon: Store, module: 'portal' },
    { to: '/users', key: 'users', icon: ShieldCheck, module: 'users' },
    { to: '/settings', key: 'settings', icon: Settings, module: 'settings' },
    { to: '/audit', key: 'audit', icon: ScrollText, module: 'audit' },
    { to: '/recycle-bin', key: 'recycleBin', icon: Trash2, notFor: ['EMPLOYEE', 'DRIVER'] },
    { to: '/features', key: 'features', icon: ToggleRight, superOnly: true },
  ] },
];

export function useVisibleNav({ all = false } = {}) {
  const { can, user } = useAuth();
  const { nav_hidden: hidden = [] } = usePrefs();
  const allowed = useAllowedNav(can, user);
  return all ? allowed : allowed.map((g) => ({ ...g, items: g.items.filter((i) => !hidden.includes(i.to)) })).filter((g) => g.items.length);
}
function useAllowedNav(can, user) {
  return NAV.map((g) => ({ ...g, items: g.items.filter((i) => (!i.module || can(i.module) || (i.orEmployee && user?.employeeId) || (i.orCrew && user?.leadsCrew)) && (!i.needsEmployee || user?.employeeId) && (!i.crewOnly || user?.leadsCrew) && (!i.superOnly || user?.role === 'SUPER_ADMIN') && !(i.notFor || []).includes(user?.role)) })).filter((g) => g.items.length);
}

const navItemActive = (i, pathname) => (i.end ? pathname === i.to : i.to !== '/' && (pathname === i.to || pathname.startsWith(`${i.to}/`)));

/** One collapsible sidebar group — keeps the menu short by folding sections away; remembers each toggle. */
function NavSection({ group: g, label, pathname, t }) {
  const hasActive = g.items.some((i) => navItemActive(i, pathname));
  const KEY = `rccms.nav.open.${g.group}`;
  const [open, setOpen] = useState(() => {
    const saved = localStorage.getItem(KEY);
    if (saved != null) return saved === '1';
    return hasActive || g.group === 'main'; // start with just the active section (and the top one) open
  });
  useEffect(() => { if (hasActive) setOpen(true); }, [hasActive]);
  const toggle = () => setOpen((o) => { localStorage.setItem(KEY, o ? '0' : '1'); return !o; });
  return (
    <div className="mb-1">
      <button type="button" onClick={toggle}
        className="flex w-full items-center gap-2 rounded-lg px-3 pb-1 pt-3 text-[10px] font-bold tracking-[0.15em] text-slate-500 transition hover:text-slate-300">
        <span>{label}</span>
        {!open && hasActive && <span className="size-1.5 rounded-full bg-amber-400" />}
        <ChevronDown className={cx('ml-auto size-3.5 transition-transform', open ? '' : '-rotate-90')} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18 }} className="overflow-hidden">
            {g.items.map((i) => (
              <NavLink key={i.to} to={i.to} end={i.end}
                className={({ isActive }) => cx('group relative mb-0.5 flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13.5px] font-medium transition',
                  isActive ? 'text-navy-900' : 'text-slate-300 hover:bg-white/[0.07] hover:text-white')}>
                {({ isActive }) => (
                  <>
                    {isActive && <motion.span layoutId="nav-active" className="absolute inset-0 rounded-xl bg-gradient-to-r from-amber-400 to-brand shadow-lg shadow-amber-500/25" transition={{ type: 'spring', stiffness: 380, damping: 32 }} />}
                    <i.icon className={cx('relative size-[18px] shrink-0 transition group-hover:scale-110', isActive ? 'text-navy-900' : 'text-slate-400 group-hover:text-brand')} />
                    <span className="relative truncate">{t(i.key)}</span>
                  </>
                )}
              </NavLink>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Sidebar() {
  const { t } = useI18n();
  const { company, user } = useAuth();
  const nav = useVisibleNav();
  const roleLabel = useRoleLabel();
  const { pathname } = useLocation();
  return (
    <>
      <aside className="nav-dark no-print fixed inset-y-0 left-0 z-40 hidden w-[260px] flex-col bg-gradient-to-b from-navy-800/95 via-navy-800/95 to-navy-900/95 text-slate-300 shadow-2xl backdrop-blur-xl lg:flex">
        <div className="flex items-center justify-between px-5 pb-4 pt-5">
          <Logo company={company?.company_name_en} logo={company?.company_logo} />
        </div>
        <div className="road-stripe mx-5 mb-3 h-[3px] rounded-full opacity-60" />
        <nav className="scroll-thin flex-1 overflow-y-auto px-3 pb-3">
          {nav.map((g) => <NavSection key={g.group} group={g} label={t(g.group)} pathname={pathname} t={t} />)}
        </nav>
        <div className="border-t border-white/10 px-4 py-3 text-[11px] text-slate-400">
          <span className="inline-flex items-center gap-1.5"><span className="size-2 animate-pulse rounded-full bg-green-400" /> {roleLabel(user?.role)}</span>
        </div>
      </aside>
    </>
  );
}

/**
 * Phone menu: a frosted bottom sheet (half screen) with every page as an icon tile.
 * Drag the handle down, tap outside or press Esc to close.
 */
function MobileMenuSheet({ open, onClose }) {
  const { t, lang } = useI18n();
  const { user } = useAuth();
  const nav = useVisibleNav();
  const roleLabel = useRoleLabel();
  const navigate = useNavigate();
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const k = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', k); };
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <div className="no-print fixed inset-0 z-50 lg:hidden">
          <motion.div className="absolute inset-0 bg-navy-950/35 backdrop-blur-md" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.div role="dialog" aria-modal="true" aria-label={lang === 'km' ? 'ម៉ឺនុយ' : 'Menu'}
            className="glass-sheet absolute inset-x-0 bottom-0 flex max-h-[74dvh] flex-col rounded-t-[28px]"
            style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
            initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', stiffness: 380, damping: 36 }}
            drag="y" dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={(_, i) => { if (i.offset.y > 90 || i.velocity.y > 500) onClose(); }}>
            <div className="flex cursor-grab justify-center pb-1 pt-2.5 active:cursor-grabbing"><span className="h-1.5 w-12 rounded-full bg-slate-300/90" /></div>
            <div className="flex items-center gap-3 px-5 pb-3 pt-1">
              <span className="rounded-full bg-gradient-to-br from-amber-300 to-brand p-[2px]"><Avatar name={user?.name} src={user?.photo} size={40} /></span>
              <div className="min-w-0 flex-1">
                <div className="truncate font-bold text-navy-800">{user?.name}</div>
                <div className="flex items-center gap-1.5 text-xs text-slate-500"><span className="size-1.5 rounded-full bg-green-500" />{roleLabel(user?.role)}</div>
              </div>
              <button onClick={() => { onClose(); navigate('/profile'); }} className="rounded-full bg-navy-800 px-3 py-1.5 text-xs font-bold text-brand">{lang === 'km' ? 'ប្រវត្តិរូប' : 'Profile'}</button>
              <button onClick={onClose} className="grid size-9 place-items-center rounded-full bg-slate-900/5 text-slate-500" aria-label="Close"><X className="size-5" /></button>
            </div>
            <div className="scroll-thin-light flex-1 overflow-y-auto overscroll-contain px-4 pb-5" onPointerDown={(e) => e.stopPropagation()}>
              <div className="mb-2 rounded-xl bg-slate-900/5"><SecurityPhoto compact onNavigate={onClose} /></div>
              <button type="button" onClick={() => { onClose(); navigate('/preferences'); }} className="mb-3 flex w-full items-center gap-2 rounded-xl bg-slate-900/5 px-3 py-2.5 text-sm font-semibold text-slate-700">
                <SlidersHorizontal className="size-4 text-blue-600" /><span className="flex-1 text-left">{lang === 'km' ? 'ការកំណត់ផ្ទាល់ខ្លួន' : 'My settings'}</span><span className="text-xs text-slate-400">{lang === 'km' ? 'សុវត្ថិភាព ប្លង់ ម៉ឺនុយ…' : 'Security, layout, menu…'}</span>
              </button>
              {nav.map((g) => (
                <section key={g.group} className="mb-3">
                  <div className="px-1 pb-1.5 text-[11px] font-bold tracking-wide text-slate-500">{t(g.group)}</div>
                  <div className="grid grid-cols-4 gap-2">
                    {g.items.map((i) => (
                      <NavLink key={i.to} to={i.to} end={i.end} onClick={onClose}
                        className={({ isActive }) => cx('flex flex-col items-center gap-1.5 rounded-2xl px-1 py-2.5 text-center transition active:scale-95',
                          isActive ? 'bg-brand/15 ring-1 ring-brand/50' : 'bg-white/55 ring-1 ring-white/70 hover:bg-white/80')}>
                        {({ isActive }) => (<>
                          <span className={cx('grid size-11 place-items-center rounded-2xl shadow-sm', isActive ? 'bg-gradient-to-br from-amber-300 to-brand text-navy-900 shadow-amber-500/30' : 'bg-navy-800 text-brand')}>
                            <i.icon className="size-5" />
                          </span>
                          <span className="line-clamp-2 text-[11.5px] font-semibold leading-snug text-navy-800">{t(i.key)}</span>
                        </>)}
                      </NavLink>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

function Notifications() {
  const { t, lang } = useI18n();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState({ rows: [], unread: 0 });
  const ref = useRef(null);
  const { notify_sound: sound } = usePrefs();
  const toast = useToast();
  const lastUnread = useRef(null);
  const load = () => api.get('/notifications').then((d) => {
    if (lastUnread.current != null && d.unread > lastUnread.current) {
      const fresh = (d.rows || []).find((x) => x.is_read === 'N');
      if (sound) ding();
      if (fresh) {
        toast?.info?.(fresh.title ? `🔔 ${fresh.title}` : (fresh.message || t('notifications')));
        osNotify({ title: fresh.title || 'RCCMS', body: fresh.message || '', link: fresh.link });
      }
    }
    lastUnread.current = d.unread; setData(d);
  }).catch(() => {});
  useEffect(() => { ensureNotifyPermission(); load(); const h = setInterval(load, 60000); return () => clearInterval(h); }, [sound]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const h = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false); document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h); }, []);
  const SEV = { WARN: 'bg-amber-500', DANGER: 'bg-red-500', SUCCESS: 'bg-green-500', INFO: 'bg-blue-500' };
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen((o) => !o)} className="focus-ring relative rounded-xl p-2 text-slate-500 hover:bg-slate-100" aria-label={t('notifications')}>
        <Bell className={cx('size-5', data.unread && 'origin-top animate-[wiggle_1s_ease-in-out_2]')} />
        {data.unread > 0 && <span className="absolute -right-0.5 -top-0.5 grid min-w-[18px] place-items-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white ring-2 ring-white">{data.unread}</span>}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}
            className="absolute right-0 z-50 mt-2 w-[min(92vw,360px)] overflow-hidden rounded-2xl glass-panel shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <b className="text-sm text-navy-800">{t('notifications')}</b>
              <button className="text-xs font-semibold text-brand-dark hover:underline" onClick={async () => { await api.post('/notifications/read-all'); load(); }}>{t('markAllRead')}</button>
            </div>
            <div className="scroll-thin-light max-h-96 overflow-y-auto">
              {data.rows.length === 0 && <p className="p-6 text-center text-sm text-slate-500">{t('noData')}</p>}
              {data.rows.map((n) => (
                <button key={n.id} onClick={() => { setOpen(false); if (n.link) navigate(n.link); }} className={cx('flex w-full gap-3 border-b border-slate-50 px-4 py-3 text-left hover:bg-slate-50', n.is_read === 'N' && 'bg-amber-50/40')}>
                  <span className={cx('mt-1.5 size-2 shrink-0 rounded-full', SEV[n.severity])} />
                  <span className="min-w-0"><span className="block text-sm font-semibold text-slate-700">{n.title}</span>
                    {n.message && <span className="block truncate text-xs text-slate-500">{n.message}</span>}
                    <span className="text-[11px] text-slate-400">{ago(n.created_at, lang)}</span></span>
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function ProfileMenu() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { lang } = useI18n();
  const km = lang === 'km';
  const { t } = useI18n();
  const roleLabel = useRoleLabel();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState(null);
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  useEffect(() => { const h = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false); document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h); }, []);
  const changePw = async () => {
    setBusy(true);
    try {
      const r = await api.post('/auth/change-password', pw);
      const { setToken } = await import('../lib/api.js');
      setToken(r.token, !!localStorage.getItem('rccms.token'));
      toast.success('Password changed. Other sessions were signed out.'); setPw(null);
    } catch (e) { toast.error(e.details?.[0]?.message || e.message); } finally { setBusy(false); }
  };
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => (window.innerWidth < 768 ? navigate('/profile') : setOpen((o) => !o))} aria-label={km ? 'ប្រវត្តិរូប' : 'Profile'}
        className="focus-ring flex items-center gap-2.5 rounded-xl py-1 pl-1 pr-1 hover:bg-slate-100 md:pr-2">
        <span className="rounded-full bg-gradient-to-br from-amber-300 to-orange-500 p-[2px]"><Avatar name={user.name} src={user.photo} size={36} /></span>
        <div className="hidden text-left leading-tight md:block">
          <div className="max-w-[160px] truncate text-sm font-bold text-navy-800">{km ? (user.nameKm || user.name) : user.name}</div>
          <div className="text-[11px] text-slate-500">{roleLabel(user.role)}</div>
        </div>
        <ChevronDown className="hidden size-4 text-slate-400 md:block" />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}
            className="absolute right-0 z-50 mt-2 w-60 overflow-hidden rounded-2xl glass-panel p-1.5 shadow-2xl">
            <button onClick={() => { setOpen(false); navigate('/profile'); }} className="mb-1 flex w-full items-center gap-3 rounded-xl hero-grad px-3 py-3 text-left text-white">
              <Avatar name={user.name} src={user.photo} size={42} className="!ring-white/30" />
              <span className="min-w-0"><span className="block truncate text-sm font-bold">{km ? (user.nameKm || user.name) : user.name}</span><span className="block truncate text-xs text-white/70">{user.email}</span></span>
            </button>
            <button onClick={() => { setOpen(false); navigate('/profile'); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"><UserRoundPen className="size-4 text-blue-600" />{km ? 'កែប្រែប្រវត្តិរូប និងរូបថត' : 'Edit profile & photo'}</button>
            <button onClick={() => { setOpen(false); navigate('/preferences'); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"><SlidersHorizontal className="size-4 text-blue-600" />{km ? 'ការកំណត់ផ្ទាល់ខ្លួន' : 'My settings'}</button>
            <SecurityPhoto compact onNavigate={() => setOpen(false)} />
            <button onClick={() => { setOpen(false); setPw({ current: '', next: '' }); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-100"><KeyRound className="size-4" />{t('changePassword')}</button>
            <button onClick={logout} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-red-600 hover:bg-red-50"><LogOut className="size-4" />{t('signOut')}</button>
          </motion.div>
        )}
      </AnimatePresence>
      <Modal open={!!pw} onClose={() => setPw(null)} title={t('changePassword')} size="sm"
        footer={<><Button variant="outline" onClick={() => setPw(null)}>{t('cancel')}</Button><Button loading={busy} disabled={!isStrongPassword(pw?.next || '', { email: user.email, name: user.name })} onClick={changePw}>{t('save')}</Button></>}>
        <div className="space-y-3">
          <Field label={km ? 'ពាក្យសម្ងាត់បច្ចុប្បន្ន' : 'Current password'}><Input type="password" value={pw?.current || ''} onChange={(e) => setPw((s) => ({ ...s, current: e.target.value }))} autoComplete="current-password" /></Field>
          <PasswordField label={km ? 'ពាក្យសម្ងាត់ថ្មី' : 'New password'} generate email={user.email} name={user.name} value={pw?.next || ''} onChange={(v) => setPw((s) => ({ ...s, next: v }))} />
        </div>
      </Modal>
    </div>
  );
}

function GlobalSearch() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { can } = useAuth();
  const [q, setQ] = useState('');
  if (!can('employees')) return <div className="hidden flex-1 md:block" />;
  return (
    <form className="relative hidden max-w-sm flex-1 md:block" onSubmit={(e) => { e.preventDefault(); if (q.trim()) navigate(`/employees?q=${encodeURIComponent(q.trim())}`); }}>
      <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('search')} className="h-11 w-full rounded-full border border-slate-200 bg-slate-50 pl-10 pr-4 text-sm outline-none transition focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/20" />
    </form>
  );
}

const SHORTCUTS = ['/attendance', '/leave', '/projects', '/employees', '/equipment', '/expenses', '/payroll', '/reports', '/customers', '/documents'];
function MobileBottomNav({ onMenu }) {
  const { t, lang } = useI18n();
  const { can, user } = useAuth();
  const nav = useVisibleNav({ all: true }).flatMap((g) => g.items);
  const { shortcuts: mine = [] } = usePrefs();
  const home = can('dashboard') ? { to: '/', icon: LayoutDashboard, label: t('dashboard'), end: true } : { to: '/my', icon: Home, label: t('myPortal') };
  const extra = SHORTCUTS.map((p) => nav.find((i) => i.to === p)).filter(Boolean).slice(0, 1).map((i) => ({ to: i.to, icon: i.icon, label: t(i.key) }));
  const second = can('dashboard') && user.employeeId ? { to: '/my', icon: UserCircle2, label: lang === 'km' ? 'ខ្ញុំ' : 'Me' } : extra.shift() || { to: '/profile', icon: UserRoundPen, label: lang === 'km' ? 'ប្រវត្តិរូប' : 'Profile' };
  const third = extra[0] || { to: '/profile', icon: UserRoundPen, label: lang === 'km' ? 'ប្រវត្តិរូប' : 'Profile' };
  // The user's own two shortcuts (My settings → Menu), when they picked some.
  const own = mine.map((p) => nav.find((i) => i.to === p)).filter(Boolean).filter((i) => i.to !== home.to).map((i) => ({ to: i.to, icon: i.icon, label: t(i.key) }));
  const left = [home, own[0] || second];
  const right = [own[1] || (third.to === left[1].to ? { to: '/profile', icon: UserRoundPen, label: lang === 'km' ? 'ប្រវត្តិរូប' : 'Profile' } : third)];
  const Item = ({ i }) => (
    <NavLink to={i.to} end={i.end} className="relative flex flex-1 flex-col items-center justify-center gap-1 pt-2 pb-1.5">
      {({ isActive }) => (<>
        {isActive && <motion.span layoutId="bottom-active" className="absolute inset-x-3 top-1 bottom-0.5 rounded-2xl bg-amber-100" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
        <i.icon className={cx('relative size-[22px] transition', isActive ? 'text-orange-600' : 'text-slate-500')} strokeWidth={isActive ? 2.4 : 2} />
        <span className={cx('relative max-w-[72px] truncate text-[11.5px] font-bold', isActive ? 'text-navy-800' : 'text-slate-500')}>{i.label}</span>
      </>)}
    </NavLink>
  );
  return (
    <nav className="no-print fixed inset-x-0 bottom-0 z-30 lg:hidden" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
      <div className="relative mx-2 mb-2 flex items-stretch rounded-3xl border border-white/70 bg-white/65 px-1 shadow-[0_-4px_30px_rgba(23,43,77,0.15)] backdrop-blur-2xl backdrop-saturate-150">
        {left.map((i) => <Item key={i.to} i={i} />)}
        <div className="flex flex-1 justify-center">
          <NavLink to="/qr" aria-label={t('qr')} className="-mt-6 grid size-16 place-items-center rounded-full bg-gradient-to-br from-amber-300 via-brand to-orange-500 text-navy-900 shadow-xl shadow-orange-500/40 ring-[6px] ring-page transition active:scale-95">
            <QrCode className="size-7" strokeWidth={2.3} />
          </NavLink>
        </div>
        {right.map((i) => <Item key={i.to} i={i} />)}
        <button type="button" onClick={onMenu} className="flex flex-1 flex-col items-center justify-center gap-1 pt-2 pb-1.5 text-slate-500">
          <Menu className="size-[22px]" />
          <span className="text-[11.5px] font-bold">{lang === 'km' ? 'ម៉ឺនុយ' : 'Menu'}</span>
        </button>
      </div>
    </nav>
  );
}

/** Weak signal on site: say so clearly instead of letting saves fail silently. */
function NetworkBanner() {
  const { lang } = useI18n();
  const km = lang === 'km';
  const [online, setOnline] = useState(navigator.onLine);
  const [back, setBack] = useState(false);
  useEffect(() => {
    const on = () => { setOnline(true); setBack(true); setTimeout(() => setBack(false), 3000); };
    const off = () => { setOnline(false); setBack(false); };
    window.addEventListener('online', on); window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  return (
    <AnimatePresence>
      {(!online || back) && (
        <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="no-print overflow-hidden">
          <div className={`flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold ${online ? 'bg-green-600 text-white' : 'bg-amber-400 text-navy-900'}`}>
            {online ? <Wifi className="size-4" /> : <WifiOff className="size-4" />}
            {online ? (km ? 'ភ្ជាប់អ៊ីនធឺណិតវិញហើយ' : 'Back online')
              : (km ? 'គ្មានអ៊ីនធឺណិត — ការរក្សាទុកនឹងមិនដំណើរការរហូតដល់ភ្ជាប់វិញ' : 'No internet — saving will not work until the connection is back')}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** When the app was updated while this tab stayed open, offer a one-tap reload (never reloads by itself: a form may be half filled). */
function UpdateBanner() {
  const { lang } = useI18n();
  const [fresh, setFresh] = useState(false);
  useEffect(() => {
    const check = () => { if (document.visibilityState === 'visible') newVersionAvailable().then((v) => v && setFresh(true)); };
    document.addEventListener('visibilitychange', check);
    const id = setInterval(check, 10 * 60 * 1000);
    return () => { document.removeEventListener('visibilitychange', check); clearInterval(id); };
  }, []);
  if (!fresh) return null;
  return (
    <div className="no-print mx-4 mt-3 flex items-center gap-3 rounded-xl bg-navy-800 px-4 py-2.5 text-sm text-white shadow-lg sm:mx-6">
      <span className="size-2 animate-pulse rounded-full bg-brand" />
      <span className="flex-1">{lang === 'km' ? 'មានកំណែថ្មីនៃប្រព័ន្ធ។' : 'A new version of the system is available.'}</span>
      <button onClick={() => window.location.reload()} className="rounded-lg bg-brand px-3 py-1 text-xs font-bold text-navy-900">{lang === 'km' ? 'ផ្ទុកឡើងវិញ' : 'Reload'}</button>
    </div>
  );
}

/** First sign-in with a password HR gave out (e.g. sent by Telegram on hire): a new one must be chosen before anything else. */
function ForcePasswordChange() {
  const { user, reload, logout } = useAuth();
  const { lang } = useI18n();
  const km = lang === 'km';
  const toast = useToast();
  const [pw, setPw] = useState({ current: '', next: '' });
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      const r = await api.post('/auth/change-password', pw);
      const { setToken } = await import('../lib/api.js');
      setToken(r.token, !!localStorage.getItem('rccms.token'));
      toast.success(km ? 'បានប្តូរពាក្យសម្ងាត់ — សូមស្វាគមន៍!' : 'Password changed — welcome!');
      await reload();
    } catch (e) { toast.error(e.details?.[0]?.message || e.message); } finally { setBusy(false); }
  };
  return (
    <div className="fixed inset-0 z-[100] grid place-items-center bg-navy-900/70 p-4 backdrop-blur-sm" role="dialog" aria-modal="true">
      <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl dark:bg-slate-900">
        <div className="hero-grad px-6 py-5 text-white">
          <KeyRound className="mb-2 size-8" />
          <h2 className="text-lg font-extrabold">{km ? 'សូមកំណត់ពាក្យសម្ងាត់ថ្មី' : 'Choose your own password'}</h2>
          <p className="mt-1 text-sm text-white/80">{km ? `សួស្តី ${user.nameKm || user.name}! ពាក្យសម្ងាត់ដែលអ្នកទទួលបាន ប្រើបានតែលើកដំបូង។ សូមបង្កើតពាក្យសម្ងាត់ផ្ទាល់ខ្លួន ដើម្បីបន្ត។` : `Hello ${user.name}! The password you were given works only once. Choose your own to continue.`}</p>
        </div>
        <div className="space-y-3 p-6">
          <Field label={km ? 'ពាក្យសម្ងាត់ដែលបានទទួល' : 'The password you received'}><Input type="password" value={pw.current} onChange={(e) => setPw((s) => ({ ...s, current: e.target.value }))} autoComplete="current-password" /></Field>
          <PasswordField label={km ? 'ពាក្យសម្ងាត់ថ្មី' : 'New password'} generate email={user.email} name={user.name} value={pw.next} onChange={(v) => setPw((s) => ({ ...s, next: v }))} />
          <div className="flex items-center gap-2 pt-2">
            <button type="button" onClick={logout} className="text-sm font-semibold text-slate-500 hover:text-red-600">{km ? 'ចាកចេញ' : 'Sign out'}</button>
            <span className="flex-1" />
            <Button loading={busy} disabled={!pw.current || !isStrongPassword(pw.next, { email: user.email, name: user.name })} onClick={save}>{km ? 'រក្សាទុក ហើយចូល' : 'Save and continue'}</Button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}

export default function Layout() {
  const [open, setOpen] = useState(false);
  const closeMenu = useCallback(() => setOpen(false), []);
  const { currency, setCurrency, user, rate, can } = useAuth();
  const location = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [location.pathname]);
  return (
    <PrefsEffects>
    <div className="app-bg min-h-screen">
      <div className="glass-blobs" aria-hidden="true"><span /><span /><span /></div>
      {user?.mustChangePassword && <ForcePasswordChange />}
      <Sidebar />
      <MobileMenuSheet open={open} onClose={closeMenu} />
      <div className="relative z-[1] lg:pl-[260px] print:!pl-0">
        <header className="no-print sticky top-0 z-20 flex h-[72px] items-center gap-3 border-b border-white/60 bg-white/60 px-4 backdrop-blur-2xl backdrop-saturate-150 sm:px-6">
          <button className="rounded-lg p-1 lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu"><img src="/brand/mark.png" alt="RCCMS" className="h-9 w-auto" /></button>
          <GlobalSearch />
          <div className="ml-auto flex items-center gap-1.5 sm:gap-3">
            <InstallButton />
            <LangSwitch />
            <ThemeToggle />
            <div className="hidden sm:block">
              <select value={currency} onChange={(e) => setCurrency(e.target.value)} title={`1 USD = ${rate.toLocaleString()} KHR`}
                className="focus-ring h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700">
                <option value="USD">USD $</option><option value="KHR">KHR ៛</option>
              </select>
            </div>
            <Notifications />
            <ProfileMenu />
          </div>
        </header>
        <NetworkBanner />
        <UpdateBanner />
        <main className="mx-auto max-w-[1600px] p-4 pb-32 sm:p-6 sm:pb-32 lg:pb-6">
          <AnimatePresence mode="wait">
            <motion.div key={location.pathname} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.22 }}>
              <Outlet />
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
      <MobileBottomNav onMenu={() => setOpen(true)} />
    </div>
    </PrefsEffects>
  );
}
