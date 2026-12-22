// "My settings": what every user, whatever their role, can change for themselves without asking an administrator:
// security, notifications, display (text size, font…), menu & start page, and the layout of every page.
// The list of settings comes from /shared/prefs.js — a new setting added there shows here by itself.
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ShieldCheck, Bell, Palette, Menu as MenuIcon, LayoutGrid, Monitor, Smartphone, RotateCcw, MapPin, MonitorSmartphone, KeyRound,
  Trash2, LogOut, History, Camera, Check, Type, Columns3, Send, ScanFace,
} from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { ago, dateTime } from '../lib/format.js';
import { usePrefs, savePrefs, resetPrefs, FONTS } from '../lib/prefs.jsx';
import { mapLink } from '../lib/geo.js';
import { PREFS } from '../../shared/prefs.js';
import { Button, Card, ConfirmDialog, PageHeader, Select, cx, useAsync, useToast } from '../components/ui.jsx';
import { LAYOUTS, useSavedLayouts, resetLayout } from '../components/Arrange.jsx';
import { useVisibleNav } from '../components/Layout.jsx';
import SecurityPhoto from '../components/SecurityPhoto.jsx';
import FaceEnroll from '../components/FaceEnroll.jsx';
import TelegramLink from '../components/TelegramLink.jsx';
import UserTelegramLink from '../components/UserTelegramLink.jsx';
import GoogleLink from '../components/GoogleLink.jsx';
import LangSwitch from '../components/LangSwitch.jsx';
import ThemeToggle from '../components/ThemeToggle.jsx';

const TABS = [
  { key: 'security', icon: ShieldCheck, en: 'Security', km: 'សុវត្ថិភាព', tone: 'from-red-500 to-rose-700' },
  { key: 'notify', icon: Bell, en: 'Notifications', km: 'ការជូនដំណឹង', tone: 'from-amber-400 to-orange-600' },
  { key: 'display', icon: Palette, en: 'Display & font', km: 'ការបង្ហាញ និងអក្សរ', tone: 'from-violet-500 to-purple-700' },
  { key: 'menu', icon: MenuIcon, en: 'Menu & start page', km: 'ម៉ឺនុយ', tone: 'from-emerald-500 to-teal-700' },
  { key: 'layout', icon: LayoutGrid, en: 'Page layouts', km: 'ប្លង់ទំព័រ', tone: 'from-sky-500 to-blue-700' },
];

export function Toggle({ on, onClick, disabled }) {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={onClick}
      className={cx('relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition', on ? 'bg-emerald-500' : 'bg-slate-300', disabled && 'opacity-50')}>
      <span className={cx('inline-block size-5 rounded-full bg-white shadow transition', on ? 'translate-x-6' : 'translate-x-1')} />
    </button>
  );
}

/** One setting row: label + description on the left, the control on the right (or below on a phone). */
function Row({ icon: Icon, title, desc, children, wide }) {
  return (
    <div className={cx('flex gap-3 border-b border-slate-100 py-4 last:border-0', wide ? 'flex-col' : 'flex-col sm:flex-row sm:items-center')}>
      <div className="flex min-w-0 flex-1 gap-3">
        {Icon && <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-500"><Icon className="size-4.5" /></span>}
        <div className="min-w-0">
          <div className="text-sm font-semibold text-navy-800">{title}</div>
          {desc && <p className="mt-0.5 text-xs text-slate-500">{desc}</p>}
        </div>
      </div>
      <div className={cx('shrink-0', wide && 'w-full')}>{children}</div>
    </div>
  );
}

function Segmented({ value, options, onChange, km }) {
  return (
    <div className="inline-flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1">
      {options.map(([v, en, kmL]) => (
        <button key={String(v)} type="button" onClick={() => onChange(v)}
          className={cx('rounded-lg px-3 py-1.5 text-xs font-semibold transition', value === v ? 'bg-white text-navy-800 shadow' : 'text-slate-500 hover:text-navy-800')}>
          {km ? kmL : en}
        </button>
      ))}
    </div>
  );
}

/** The control for a setting from shared/prefs.js. */
function PrefControl({ p, value, set, km }) {
  if (p.type === 'bool') return <Toggle on={!!value} onClick={() => set(p.key, !value)} />;
  if (p.type === 'font') {
    return (
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {p.options.map(([v, en, kmL]) => {
          const f = FONTS[v];
          return (
            <button key={v} type="button" onMouseEnter={() => f?.load().catch(() => {})} onClick={() => set(p.key, v)}
              className={cx('relative rounded-xl border-2 px-3 py-2.5 text-left transition', value === v ? 'border-brand bg-amber-50' : 'border-slate-200 hover:border-slate-300')}>
              {value === v && <Check className="absolute right-2 top-2 size-4 text-amber-600" />}
              <span className="block text-lg leading-snug text-navy-800" style={{ fontFamily: f ? `${f.family}, sans-serif` : undefined }}>កខគ Aa</span>
              <span className="block truncate text-[11px] text-slate-500">{km ? kmL : en}</span>
            </button>
          );
        })}
      </div>
    );
  }
  if (p.type === 'choice') {
    return p.options.length > 5
      ? <Select className="w-48" value={String(value)} onChange={(e) => set(p.key, p.options.find(([o]) => String(o) === e.target.value)[0])} options={p.options.map(([v, en, kmL]) => ({ value: String(v), label: km ? kmL : en }))} />
      : <Segmented value={value} options={p.options} onChange={(v) => set(p.key, v)} km={km} />;
  }
  return null;
}

function GroupCard({ group, prefs, set, km, children, extraTop }) {
  const items = PREFS.filter((p) => p.group === group && p.type !== 'page' && p.type !== 'pages');
  return (
    <Card className="!py-1">
      {extraTop}
      {items.map((p) => (
        <Row key={p.key} title={km ? p.km : p.en} desc={km ? p.dkm : p.den} wide={p.type === 'font'}>
          <PrefControl p={p} value={prefs[p.key]} set={set} km={km} />
        </Row>
      ))}
      {children}
    </Card>
  );
}

// ---------------------------------------------------------------- security
function SecurityTab({ prefs, set, km, lang }) {
  const toast = useToast();
  const { logout, user } = useAuth();
  const navigate = useNavigate();
  const dev = useAsync(() => api.get('/my-settings/devices'), []);
  const act = useAsync(() => api.get('/my-settings/activity'), []);
  const [allAsk, setAllAsk] = useState(false);
  const forget = async (d) => { try { await api.del(`/my-settings/devices/${d.id}`); toast.success(km ? 'បានដកឧបករណ៍' : 'Device removed'); dev.reload(); } catch (e) { toast.error(e); } };
  const PH = { SENT: ['📸', km ? 'បានផ្ញើរូប' : 'Photo sent'], NOT_SENT: ['⚠️', km ? 'ផ្ញើរូបមិនបាន' : 'Photo not delivered'], REFUSED: ['📵', km ? 'កាមេរ៉ាមិនដំណើរការ' : 'Camera did not run'] };
  const ACT = { LOGIN_FAILED: km ? 'វាយពាក្យសម្ងាត់ខុស' : 'Wrong password', CHANGE_PASSWORD: km ? 'ប្តូរពាក្យសម្ងាត់' : 'Password changed', CHANGE_EMAIL: km ? 'ប្តូរអ៊ីមែល' : 'E-mail changed',
    PREFS_SECURITY: km ? 'ប្តូរការកំណត់សុវត្ថិភាព' : 'Security settings changed', FORGET_DEVICE: km ? 'ដកឧបករណ៍' : 'Device removed', SECURITY_PHOTO_UPDATE: km ? 'ប្តូរការថតមុខ' : 'Photo at sign-in changed',
    LOGOUT_ALL: km ? 'ចាកចេញគ្រប់ឧបករណ៍' : 'Signed out everywhere', LOGOUT_ALL_FROM_TELEGRAM: km ? 'ចាកចេញពី Telegram «មិនមែនខ្ញុំ»' : 'Signed out from Telegram "Not me"', LOGIN_PHOTO_REFUSED: km ? 'កាមេរ៉ាមិនដំណើរការពេលចូល' : 'Camera did not run at sign-in',
    GOOGLE_LINK: km ? 'ភ្ជាប់ Google' : 'Google linked', GOOGLE_UNLINK: km ? 'ដកការភ្ជាប់ Google' : 'Google unlinked' };
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <div className="space-y-5">
        {user.employeeId ? <TelegramLink /> : <UserTelegramLink />}
        <Card title={km ? 'ការការពារពេលចូល' : 'Sign-in protection'} icon={ShieldCheck}>
          <SecurityPhoto />
          <p className="mt-3 flex gap-2 rounded-xl bg-blue-50 p-3 text-xs text-blue-800"><MapPin className="size-4 shrink-0" />
            {km ? 'រូបមុខ ម៉ោង ចូលលើកទីប៉ុន្មានថ្ងៃនេះ និងទីតាំងលើផែនទី (បើអ្នកចូលអនុញ្ញាត) ត្រូវផ្ញើទៅ Telegram របស់អ្នក ជាមួយប៊ូតុង «បាទ! ពិតមែន / មិនមែនជាខ្ញុំ»។'
              : 'The face, the time, which sign-in of the day it is and a map pin (when the person allows location) go to your Telegram, with "Yes, it\'s me / Not me" buttons.'}</p>
        </Card>
        <Card title={km ? 'ចូលដោយមុខ' : 'Face Login'} icon={ScanFace}>
          <FaceEnroll />
        </Card>
        <GoogleLink />
        <GroupCard group="security" prefs={prefs} set={set} km={km}>
          <Row icon={KeyRound} title={km ? 'ពាក្យសម្ងាត់' : 'Password'} desc={km ? 'វាយដោយខ្លួនឯង ឬចុច «បង្កើត» ដើម្បីបាន ពាក្យសម្ងាត់រឹងមាំស្វ័យប្រវត្តិ' : 'Type your own or press "Generate" for a strong one'}>
            <Button size="sm" variant="outline" onClick={() => navigate('/profile#password')}>{km ? 'ប្តូរ' : 'Change'}</Button>
          </Row>
          <Row icon={MonitorSmartphone} title={km ? 'ចាកចេញពីគ្រប់ឧបករណ៍' : 'Sign out on every device'} desc={km ? 'បើបាត់ទូរស័ព្ទ ឬសង្ស័យ' : 'If a phone is lost or something looks wrong'}>
            <Button size="sm" variant="danger" icon={LogOut} onClick={() => setAllAsk(true)}>{km ? 'ចាកចេញ' : 'Sign out all'}</Button>
          </Row>
        </GroupCard>
        <Card title={km ? 'ឧបករណ៍ដែលធ្លាប់ចូល' : 'Devices used'} icon={MonitorSmartphone}>
          <div className="divide-y divide-slate-100">
            {(dev.data || []).map((d) => (
              <div key={d.id} className="flex items-center gap-3 py-2.5">
                <span className={cx('grid size-9 place-items-center rounded-xl', d.current ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500')}>{/Android|iPhone/.test(d.label) ? <Smartphone className="size-4" /> : <Monitor className="size-4" />}</span>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-navy-800">{d.label} {d.current && <span className="ml-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">{km ? 'ឧបករណ៍នេះ' : 'This device'}</span>}</div>
                  <div className="text-[11px] text-slate-500">IP {d.last_ip} · {ago(d.last_seen, lang)} · {d.sign_ins}×</div>
                </div>
                {!d.current && <button type="button" onClick={() => forget(d)} className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600" title={km ? 'ដកចេញ' : 'Remove'}><Trash2 className="size-4" /></button>}
              </div>
            ))}
            {dev.data && !dev.data.length && <p className="py-3 text-sm text-slate-400">—</p>}
          </div>
        </Card>
      </div>
      <Card title={km ? 'ប្រវត្តិចូលប្រើ' : 'Sign-in history'} icon={History}>
        <div className="divide-y divide-slate-100">
          {(act.data?.signins || []).map((x, i) => (
            <div key={i} className="flex items-start gap-3 py-2.5">
              <span className="mt-0.5 grid size-8 place-items-center rounded-lg bg-navy-800 text-xs text-brand">{x.method === 'GOOGLE' ? 'G' : '🔑'}</span>
              <div className="min-w-0 flex-1 text-sm">
                <div className="font-semibold text-navy-800">{dateTime(x.at, lang)}</div>
                <div className="text-[11px] text-slate-500">{x.device} · IP {x.ip}</div>
                <div className="mt-1 flex flex-wrap gap-1.5 text-[11px]">
                  {x.lat != null
                    ? <a href={mapLink(x.lat, x.lng)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 font-semibold text-blue-700 hover:underline"><MapPin className="size-3" />{km ? 'មើលទីតាំង' : 'See place'}{x.acc ? ` ±${x.acc} m` : ''}</a>
                    : <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-500">{km ? 'គ្មានទីតាំង' : 'No location'}</span>}
                  {PH[x.photo] && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">{PH[x.photo][0]} {PH[x.photo][1]}</span>}
                </div>
              </div>
            </div>
          ))}
          {act.data && !act.data.signins.length && <p className="py-3 text-sm text-slate-400">—</p>}
        </div>
        {!!act.data?.changes?.length && (
          <>
            <div className="mt-4 border-t border-slate-100 pt-3 text-xs font-bold text-slate-500">{km ? 'ការផ្លាស់ប្តូរសុវត្ថិភាព' : 'Security events'}</div>
            {act.data.changes.map((c, i) => (
              <div key={i} className="flex justify-between gap-2 py-1.5 text-xs">
                <span className={cx('font-semibold', c.action === 'LOGIN_FAILED' ? 'text-red-600' : 'text-slate-700')}>{ACT[c.action] || c.action}</span>
                <span className="text-slate-400">{ago(c.at, lang)}</span>
              </div>
            ))}
          </>
        )}
      </Card>
      <ConfirmDialog open={allAsk} onClose={() => setAllAsk(false)} onConfirm={async () => { await api.post('/auth/logout-all'); logout(); }}
        title={km ? 'ចាកចេញពីគ្រប់ឧបករណ៍?' : 'Sign out everywhere?'} message={km ? 'ទូរស័ព្ទ និងកុំព្យូទ័រទាំងអស់ រួមទាំងឧបករណ៍នេះ នឹងត្រូវចាកចេញ' : 'Every phone and computer, including this one, will be signed out.'} confirmLabel={km ? 'ចាកចេញ' : 'Sign out'} />
    </div>
  );
}

// ---------------------------------------------------------------- notifications
function NotifyTab({ prefs, set, km }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const tg = useAsync(() => api.get(user.employeeId ? '/me/telegram' : '/auth/user-telegram'), []);
  const linked = !!tg.data?.linked;
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <GroupCard group="notify" prefs={prefs} set={set} km={km} extraTop={(
        <Row icon={Send} title="Telegram" desc={linked ? (km ? 'បានភ្ជាប់ — ការជូនដំណឹងមកដល់ Telegram របស់អ្នក' : 'Linked — notifications reach your Telegram') : (km ? 'មិនទាន់ភ្ជាប់ — ភ្ជាប់នៅ «ទំព័ររបស់ខ្ញុំ»' : 'Not linked — link it on "My page"')}>
          {linked ? <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-700">✓ {km ? 'បានភ្ជាប់' : 'Linked'}</span>
            : user.employeeId ? <Button size="sm" onClick={() => navigate('/my')}>{km ? 'ភ្ជាប់' : 'Link'}</Button>
            : <span className="text-xs font-semibold text-amber-600">{km ? 'ភ្ជាប់នៅផ្ទាំង «សុវត្ថិភាព»' : 'Link in the Security tab'}</span>}
        </Row>
      )} />
    </div>
  );
}

// ---------------------------------------------------------------- display
function DisplayTab({ prefs, set, km }) {
  // Show every font sample in its real font.
  useEffect(() => { Object.values(FONTS).forEach((f) => f.load().catch(() => {})); }, []);
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <GroupCard group="display" prefs={prefs} set={set} km={km} extraTop={<>
        <Row icon={Type} title={km ? 'ភាសា' : 'Language'}><LangSwitch /></Row>
        <Row icon={Palette} title={km ? 'ផ្ទៃភ្លឺ / ងងឹត' : 'Light / dark'}><ThemeToggle /></Row>
      </>} />
      <Card title={km ? 'មើលជាមុន' : 'Preview'} icon={Type}>
        <p className="text-2xl font-bold text-navy-800">ក្រុមហ៊ុនសាងសង់ផ្លូវ · Road construction</p>
        <p className="mt-1 text-sm text-slate-600">{km ? 'អក្សរនេះបង្ហាញទំហំ និងពុម្ពអក្សរដែលអ្នកបានជ្រើស។ ០១២៣៤៥៦៧៨៩' : 'This text shows the size and font you picked. 0123456789'}</p>
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------- menu
function MenuTab({ prefs, set, km }) {
  const { t } = useI18n();
  const groups = useVisibleNav({ all: true });
  const items = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  const P = Object.fromEntries(PREFS.map((p) => [p.key, p]));
  const hidden = prefs.nav_hidden || [];
  const shortcuts = prefs.shortcuts || [];
  const toggleShortcut = (to) => set('shortcuts', shortcuts.includes(to) ? shortcuts.filter((x) => x !== to) : [...shortcuts, to].slice(-2));
  const toggleHidden = (to) => set('nav_hidden', hidden.includes(to) ? hidden.filter((x) => x !== to) : [...hidden, to]);
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <Card className="!py-1">
        <Row icon={MenuIcon} title={km ? P.start_page.km : P.start_page.en} desc={km ? 'ពេលចូលរួច ប្រព័ន្ធបើកទំព័រនេះមុនគេ' : 'Opened first after you sign in'}>
          <Select className="w-56" value={prefs.start_page || ''} onChange={(e) => set('start_page', e.target.value)}
            options={[{ value: '', label: km ? 'លំនាំដើម' : 'Default' }, ...items.filter((i) => i.to !== '/').map((i) => ({ value: i.to, label: t(i.key) }))]} />
        </Row>
      </Card>
      <Card title={km ? P.shortcuts.km : P.shortcuts.en} subtitle={km ? P.shortcuts.dkm : P.shortcuts.den} icon={Smartphone}>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-6">
          {items.map((i) => {
            const n = shortcuts.indexOf(i.to);
            return (
              <button key={i.to} type="button" onClick={() => toggleShortcut(i.to)}
                className={cx('relative flex flex-col items-center gap-1.5 rounded-2xl px-1 py-2.5 text-center ring-1 transition', n >= 0 ? 'bg-amber-50 ring-2 ring-brand' : 'bg-white ring-slate-200 hover:ring-slate-300')}>
                {n >= 0 && <span className="absolute right-1.5 top-1.5 grid size-5 place-items-center rounded-full bg-brand text-[10px] font-extrabold text-navy-900">{n + 1}</span>}
                <span className="grid size-9 place-items-center rounded-xl bg-navy-800 text-brand"><i.icon className="size-4" /></span>
                <span className="line-clamp-2 text-[11px] font-semibold leading-snug text-navy-800">{t(i.key)}</span>
              </button>
            );
          })}
        </div>
      </Card>
      <Card title={km ? P.nav_hidden.km : P.nav_hidden.en} subtitle={km ? P.nav_hidden.dkm : P.nav_hidden.den} icon={MenuIcon}>
        {groups.map((g) => (
          <div key={g.group} className="mb-3">
            <div className="pb-1.5 text-[11px] font-bold tracking-wide text-slate-500">{t(g.group)}</div>
            <div className="flex flex-wrap gap-2">
              {g.items.filter((i) => !['/profile', '/preferences'].includes(i.to)).map((i) => {
                const off = hidden.includes(i.to);
                return (
                  <button key={i.to} type="button" onClick={() => toggleHidden(i.to)}
                    className={cx('inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ring-1 transition', off ? 'bg-slate-100 text-slate-400 line-through ring-slate-200' : 'bg-emerald-50 text-emerald-800 ring-emerald-200')}>
                    <i.icon className="size-3.5" />{t(i.key)}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------- layouts
function LayoutTab({ km }) {
  const { user, can } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const saved = useSavedLayouts() || {};
  const pages = LAYOUTS.filter((l) => l.allowed({ user, can }));
  const tables = Object.keys(saved).filter((k) => k.startsWith('t-'));
  return (
    <div className="space-y-5">
      <p className="rounded-xl bg-sky-50 p-3 text-sm text-sky-900">{km
        ? 'ទំព័រនីមួយៗមានប៊ូតុង «រៀបចំប្លង់» (ប្តូរទីតាំង ទំហំ លាក់ប្រអប់) ហើយតារាងនីមួយៗមានប៊ូតុង «ជួរឈរ» (ជ្រើស និងរៀបជួរឈរ) — ដាច់ដោយឡែកសម្រាប់កុំព្យូទ័រ និងទូរស័ព្ទ។'
        : 'Every page has an "Arrange" button (move, resize, hide boxes) and every table a "Columns" button (choose and order columns) — separately for computer and phone.'}</p>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {pages.map((l) => (
          <Card key={l.id} className="!p-4">
            <div className="mb-3 flex items-center gap-2 text-sm font-bold text-navy-800"><LayoutGrid className="size-4 text-sky-600" />{km ? l.km : l.en}</div>
            <div className="grid grid-cols-2 gap-2">
              {[['desktop', Monitor, km ? 'កុំព្យូទ័រ' : 'Computer'], ['phone', Smartphone, km ? 'ទូរស័ព្ទ' : 'Phone']].map(([d, I, label]) => (
                <div key={d} className="flex items-center gap-1">
                  <Button size="sm" variant="outline" icon={I} className="flex-1" onClick={() => navigate(`${l.path}?arrange=${d}`)}>{label}</Button>
                  {saved[l.id]?.[d] && <button type="button" title={km ? 'ត្រឡប់លំនាំដើម' : 'Back to default'} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-red-600"
                    onClick={async () => { try { await resetLayout(l.id, d); toast.success(km ? 'ត្រឡប់លំនាំដើមវិញ' : 'Back to default'); } catch (e) { toast.error(e); } }}><RotateCcw className="size-4" /></button>}
                </div>
              ))}
            </div>
          </Card>
        ))}
      </div>
      {tables.length > 0 && (
        <Card title={km ? 'តារាងដែលអ្នកបានកែជួរឈរ' : 'Tables with your own columns'} icon={Columns3}>
          <div className="flex flex-wrap gap-2">
            {tables.map((k) => (
              <span key={k} className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 py-1 pl-3 pr-1 text-xs font-semibold text-slate-700">
                /{k.slice(2)}
                <button type="button" className="rounded-full p-1 hover:bg-white hover:text-red-600" title={km ? 'ត្រឡប់លំនាំដើម' : 'Back to default'}
                  onClick={async () => { await Promise.all(Object.keys(saved[k]).map((d) => resetLayout(k, d))).catch(() => {}); toast.success(km ? 'ត្រឡប់លំនាំដើមវិញ' : 'Back to default'); }}><RotateCcw className="size-3.5" /></button>
              </span>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

export default function MySettings() {
  const { lang } = useI18n();
  const km = lang === 'km';
  const toast = useToast();
  const prefs = usePrefs();
  const [tab, setTab] = useState(() => new URLSearchParams(location.search).get('tab') || 'security');
  const [resetAsk, setResetAsk] = useState(false);
  const set = async (key, value) => {
    try { await savePrefs({ [key]: value }); toast.success(km ? 'បានរក្សាទុក' : 'Saved'); } catch (e) { toast.error(e); }
  };
  const active = TABS.find((x) => x.key === tab) || TABS[0];
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader icon={ShieldCheck} title={km ? 'ការកំណត់ផ្ទាល់ខ្លួន' : 'My settings'}
        subtitle={km ? 'កំណត់ដោយខ្លួនឯង — មិនចាំបាច់សួរ Admin ទេ។ រក្សាទុកក្នុងគណនីរបស់អ្នក ប្រើបានគ្រប់ឧបករណ៍។' : 'Yours to set — no administrator needed. Saved to your account, on every device.'}
        actions={<Button variant="ghost" icon={RotateCcw} onClick={() => setResetAsk(true)}>{km ? 'លំនាំដើមទាំងអស់' : 'Reset all'}</Button>} />
      <div className="no-scrollbar -mx-1 mb-5 flex gap-2 overflow-x-auto px-1 pb-1">
        {TABS.map((x) => (
          <button key={x.key} type="button" onClick={() => setTab(x.key)}
            className={cx('relative inline-flex shrink-0 items-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-semibold transition', tab === x.key ? 'text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:text-navy-800')}>
            {tab === x.key && <motion.span layoutId="mysettings-tab" className={cx('absolute inset-0 rounded-2xl bg-gradient-to-br shadow-lg', x.tone)} transition={{ type: 'spring', stiffness: 400, damping: 34 }} />}
            <x.icon className="relative size-4" /><span className="relative">{km ? x.km : x.en}</span>
          </button>
        ))}
      </div>
      <motion.div key={active.key} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        {tab === 'security' && <SecurityTab prefs={prefs} set={set} km={km} lang={lang} />}
        {tab === 'notify' && <NotifyTab prefs={prefs} set={set} km={km} />}
        {tab === 'display' && <DisplayTab prefs={prefs} set={set} km={km} />}
        {tab === 'menu' && <MenuTab prefs={prefs} set={set} km={km} />}
        {tab === 'layout' && <LayoutTab km={km} />}
      </motion.div>
      <ConfirmDialog open={resetAsk} onClose={() => setResetAsk(false)} onConfirm={async () => { await resetPrefs(); toast.success(km ? 'ត្រឡប់លំនាំដើមវិញ' : 'Back to defaults'); }}
        title={km ? 'ត្រឡប់ការកំណត់ទាំងអស់ទៅលំនាំដើម?' : 'Reset all my settings?'} message={km ? 'ប្លង់ទំព័រ និងការថតមុខ មិនត្រូវប៉ះពាល់ទេ។' : 'Page layouts and photo at sign-in are not affected.'} confirmLabel={km ? 'ត្រឡប់' : 'Reset'} />
    </div>
  );
}
