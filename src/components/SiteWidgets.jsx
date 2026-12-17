// Dashboard / portal widgets: notice board, upcoming birthdays and work anniversaries.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Megaphone, Pin, Cake, Award, ChevronDown } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { date } from '../lib/format.js';
import { Avatar, Badge, Card, cx, useAsync } from './ui.jsx';

const SEV_RING = { URGENT: 'ring-red-200 bg-red-50/70', IMPORTANT: 'ring-amber-200 bg-amber-50/70', INFO: 'ring-slate-200 bg-white' };

export function NoticeBoard({ max = 4 }) {
  const { lang } = useI18n();
  const km = lang === 'km';
  const { can } = useAuth();
  const q = useAsync(() => api.get('/announcements/feed'), []);
  const [all, setAll] = useState(false);
  const rows = q.data?.rows || [];
  if (!rows.length) return null;
  const shown = all ? rows : rows.slice(0, max);
  return (
    <Card title={km ? 'សេចក្តីជូនដំណឹង' : 'Notice board'} icon={Megaphone}
      action={can('announcements', 'edit') && <Link to="/announcements" className="text-xs font-semibold text-amber-700 hover:underline">{km ? 'គ្រប់គ្រង' : 'Manage'}</Link>}>
      <ul className="space-y-2.5">
        {shown.map((a) => (
          <li key={a.id} className={cx('rounded-2xl p-3 ring-1', SEV_RING[a.severity])}>
            <div className="flex flex-wrap items-center gap-2">
              {a.pinned === 'Y' && <Pin className="size-3.5 text-amber-500" aria-label={km ? 'ខ្ទាស់' : 'pinned'} />}
              <span className="min-w-0 flex-1 font-bold text-navy-800">{a.title}</span>
              {a.severity !== 'INFO' && <Badge status={a.severity} />}
            </div>
            <p className="mt-1 whitespace-pre-line text-sm text-slate-600">{a.body}</p>
            <p className="mt-1 text-[11px] text-slate-400">{date(a.publish_on, lang)} · {a.created_by_name}{a.project_code ? ` · ${a.project_code}` : ''}</p>
          </li>
        ))}
      </ul>
      {rows.length > max && (
        <button onClick={() => setAll((x) => !x)} className="mt-2 flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-navy-800">
          <ChevronDown className={cx('size-4 transition', all && 'rotate-180')} />{all ? (km ? 'បង្ហាញតិច' : 'Show less') : (km ? `មើលទាំងអស់ (${rows.length})` : `Show all (${rows.length})`)}
        </button>
      )}
    </Card>
  );
}

export function PeopleEvents() {
  const { lang, tr } = useI18n();
  const km = lang === 'km';
  const { can } = useAuth();
  const q = useAsync(() => (can('employees') ? api.get('/dashboard/people-events') : Promise.resolve(null)), []);
  const d = q.data;
  if (!d || (!d.birthdays.length && !d.anniversaries.length)) return null;
  const when = (n) => (n === 0 ? (km ? 'ថ្ងៃនេះ 🎉' : 'today 🎉') : n === 1 ? (km ? 'ស្អែក' : 'tomorrow') : km ? `${n} ថ្ងៃទៀត` : `in ${n} days`);
  const Row = ({ p, icon: Icon, text }) => (
    <li>
      <Link to={`/employees/${p.id}`} className={cx('flex items-center gap-3 rounded-xl p-1.5 hover:bg-slate-50', p.days === 0 && 'bg-brand/15')}>
        <Avatar name={p.name_en} src={p.photo_url} size={34} />
        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-navy-800">{tr(p)}</span><span className="block truncate text-[11px] text-slate-400">{text}</span></span>
        <span className="flex shrink-0 items-center gap-1 text-xs font-bold text-slate-500"><Icon className="size-3.5 text-amber-500" />{when(p.days)}</span>
      </Link>
    </li>
  );
  return (
    <Card title={km ? 'ខួបកំណើត និងខួបធ្វើការ' : 'Birthdays & work anniversaries'} icon={Cake} subtitle={km ? '៣០ ថ្ងៃខាងមុខ' : 'Next 30 days'}>
      <ul className="space-y-0.5">
        {d.birthdays.slice(0, 6).map((p) => <Row key={`b${p.id}`} p={p} icon={Cake} text={`${km ? 'ខួបកំណើត' : 'Birthday'} · ${date(p.date, lang)}`} />)}
        {d.anniversaries.slice(0, 6).map((p) => <Row key={`a${p.id}`} p={p} icon={Award} text={km ? `ធ្វើការគ្រប់ ${p.years} ឆ្នាំ · ${date(p.date, lang)}` : `${p.years} year${p.years > 1 ? 's' : ''} with us · ${date(p.date, lang)}`} />)}
      </ul>
    </Card>
  );
}
