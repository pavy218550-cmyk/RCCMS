// Work card: who the person is, what they do and the machine they work with, shown with a real photo.
import { useState } from 'react';
import { Briefcase, Building2, ChevronLeft, ChevronRight, Phone, Truck } from 'lucide-react';
import { SKILLS, skillByCode } from '../../shared/skills.js';
import { api } from '../lib/api.js';
import { useI18n, useEnum } from '../lib/i18n.jsx';
import { Avatar, Badge, Card, Select, cx, useAsync } from './ui.jsx';
import { SkillChips } from './SkillPicker.jsx';
import { equipmentPhoto } from './brand.jsx';

// Job title (positions.name_en) → machine type, checked in order.
const BY_POSITION = [
  [/excavator/i, 'EXCAVATOR'], [/bulldozer|dozer/i, 'BULLDOZER'], [/grader/i, 'MOTOR_GRADER'], [/roller/i, 'ROAD_ROLLER'],
  [/paver/i, 'ASPHALT_PAVER'], [/loader/i, 'WHEEL_LOADER'], [/backhoe/i, 'BACKHOE'], [/crane/i, 'CRANE_TRUCK'],
  [/mixer/i, 'CONCRETE_MIXER'], [/truck|driver/i, 'DUMP_TRUCK'],
];
const MACHINE_TYPES = new Set(['EXCAVATOR', 'BULLDOZER', 'MOTOR_GRADER', 'ROAD_ROLLER', 'ASPHALT_PAVER', 'DUMP_TRUCK', 'WATER_TRUCK',
  'PICKUP', 'WHEEL_LOADER', 'BACKHOE', 'CAR', 'CONCRETE_MIXER', 'CRANE_TRUCK']);

/** The machine shown for a person: the one they hold now, else their job title's, else the first machine skill they have. */
export function machineFor({ holds_type: holds, skills = [], position_name: pos, department } = {}) {
  if (holds) return { type: holds, from: 'holds' };
  const hit = BY_POSITION.find(([re]) => re.test(`${pos || ''} ${department || ''}`));
  if (hit) return { type: hit[1], from: 'position' };
  const list = (Array.isArray(skills) ? skills : String(skills || '').split(',')).map((c) => skillByCode[c]).filter(Boolean);
  const m = SKILLS.find((s) => list.includes(s) && s.machines.length);
  if (m && MACHINE_TYPES.has(m.scene)) return { type: m.scene, from: 'skill' };
  return null;
}

function Fact({ icon: Icon, label, value }) {
  if (!value) return null;
  return (
    <div className="flex min-w-0 items-center gap-2.5 rounded-xl bg-slate-50 px-3 py-2 dark:bg-slate-800/60">
      <Icon className="size-4 shrink-0 text-brand" />
      <div className="min-w-0">
        <div className="text-[11px] text-slate-500">{label}</div>
        <div className="truncate text-sm font-medium">{value}</div>
      </div>
    </div>
  );
}

/** Profile card: photo banner of the person's machine (or the road site), their face, job and skills. */
export function EmployeeScene({ e, className, title, extra, nav }) {
  const { lang, tr } = useI18n();
  const label = useEnum();
  const km = lang === 'km';
  const m = machineFor(e);
  const photo = m ? equipmentPhoto(e.holds_photo ? { photo_url: e.holds_photo } : { vehicle_type: m.type }, 'lg') : '/equipment/roadwork.jpg';
  const job = km ? e.position_name_km || e.position_name : e.position_name;
  const dept = km ? e.department_km || e.department : e.department;
  const machineLabel = m && (m.from === 'holds' ? `${e.holds_code} · ${label(m.type)}` : label(m.type));
  return (
    <Card className={className} padded={false} title={title || (km ? 'ការងាររបស់បុគ្គលិក' : 'Work profile')} icon={Briefcase} action={extra}>
      <div className="relative h-52 overflow-hidden sm:h-64">
        <img key={photo} src={photo} alt={machineLabel || ''} className="h-full w-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-900/25 to-transparent" />
        {nav && (
          <div className="absolute inset-y-0 left-0 right-0 flex items-center justify-between px-2">
            {[[nav.prev, ChevronLeft, km ? 'មុន' : 'Previous'], [nav.next, ChevronRight, km ? 'បន្ទាប់' : 'Next']].map(([fn, I, l]) => (
              <button key={l} type="button" onClick={fn} aria-label={l}
                className="grid size-9 place-items-center rounded-full bg-black/35 text-white backdrop-blur transition hover:bg-black/55">
                <I className="size-5" />
              </button>
            ))}
          </div>
        )}
        <div className="absolute inset-x-0 bottom-0 flex items-end gap-4 p-4 text-white">
          <Avatar name={e.name_en} src={e.card_photo || e.photo_url} size={72} className="shrink-0 ring-4 ring-white/80" />
          <div className="min-w-0 pb-1">
            <div className="truncate text-lg font-semibold sm:text-xl">{tr(e)}</div>
            <div className="truncate text-sm text-white/80">{[job, e.code].filter(Boolean).join(' · ')}</div>
          </div>
          {machineLabel && (
            <span className="ml-auto hidden shrink-0 items-center gap-1.5 rounded-full bg-amber-400 px-3 py-1 text-xs font-semibold text-slate-900 sm:inline-flex">
              <Truck className="size-3.5" />{machineLabel}
            </span>
          )}
        </div>
      </div>
      <div className="space-y-3 p-4">
        <div className="grid gap-2 sm:grid-cols-3">
          <Fact icon={Building2} label={km ? 'ផ្នែក' : 'Department'} value={dept} />
          <Fact icon={Truck} label={km ? 'គ្រឿងចក្រ' : 'Machine'} value={machineLabel || (km ? 'មិនមាន' : 'None')} />
          <Fact icon={Phone} label={km ? 'ទូរស័ព្ទ' : 'Phone'} value={e.phone} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500">{km ? 'ជំនាញ៖' : 'Skills:'}</span>
          <SkillChips value={e.skills} empty={<span className="text-xs text-slate-400">{km ? 'មិនទាន់មានជំនាញ' : 'No skills yet'}</span>} />
          {e.status && <Badge status={e.status} className="ml-auto">{label(e.status)}</Badge>}
        </div>
      </div>
    </Card>
  );
}

/** Home-page card: browse the active team, one person at a time. */
export function TeamScene({ selfId }) {
  const { lang, tr } = useI18n();
  const km = lang === 'km';
  const list = useAsync(() => api.get('/employees?status=ACTIVE&limit=200'), []);
  const [pick, setPick] = useState('');
  const rows = list.data?.rows || [];
  const e = rows.find((x) => x.id === pick) || rows.find((x) => x.id === selfId) || rows.find((x) => x.holds_type) || rows[0];
  if (!e) return null;
  const i = rows.indexOf(e);
  const go = (d) => setPick(rows[(i + d + rows.length) % rows.length].id);
  const opts = rows.map((x) => ({ value: x.id, label: `${tr(x)} · ${km ? x.position_name_km || x.position_name || '' : x.position_name || ''}` }));
  return (
    <EmployeeScene e={e} nav={rows.length > 1 && { prev: () => go(-1), next: () => go(1) }}
      title={km ? 'បុគ្គលិក និងការងារ' : 'Our people at work'}
      extra={<Select className={cx('!h-9 max-w-[16rem] !py-1 text-sm')} value={e.id} options={opts} onChange={(ev) => setPick(ev.target.value)} />} />
  );
}

/** Home-page card for staff who cannot browse employees: their own card, from /me. */
export function SelfScene() {
  const { lang } = useI18n();
  const me = useAsync(() => api.get('/me'), []);
  const e = me.data?.employee;
  if (!e) return null;
  return <EmployeeScene e={e} title={lang === 'km' ? 'ខ្ញុំ និងការងាររបស់ខ្ញុំ' : 'Me at work'} />;
}
