import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Arrange } from '../components/Arrange.jsx';
import { CalendarDays, CalendarRange, ChevronLeft, ChevronRight, Clock, ListChecks, Plus, Users, Ban, PlaneTakeoff, Hourglass, CheckCircle2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useI18n, useEnum } from '../lib/i18n.jsx';
import { date, khDigits, monthLabel, thisMonth, todayKH } from '../lib/format.js';
import { empOpts, enumOpts } from '../lib/options.js';
import { DataTable } from '../components/DataTable.jsx';
import { ApprovalButtons } from '../components/CrudPage.jsx';
import { EmpCell } from '../components/cells.jsx';
import LeaveForm, { LEAVE_ICON } from '../components/LeaveForm.jsx';
import { Avatar, Badge, Button, Card, ConfirmDialog, ErrorBox, Input, Loading, PageHeader, Select, StatCard, Tabs, cx, useAsync, useToast } from '../components/ui.jsx';

const monthRange = (ym) => {
  const [y, m] = ym.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return [`${ym}-01`, `${ym}-${String(last).padStart(2, '0')}`, last];
};
const shiftMonth = (ym, n) => { const [y, m] = ym.split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 + n, 1)); return d.toISOString().slice(0, 7); };

export function LeaveTypeChip({ row, km }) {
  const Icon = LEAVE_ICON[row.leave_type] || CalendarRange;
  return (
    <span className="inline-flex items-center gap-1.5 tint rounded-full px-2 py-0.5 text-xs font-semibold" style={{ '--c': row.type_color }}>
      <Icon className="size-3.5" />{km ? row.type_km : row.type_en}
    </span>
  );
}

export default function LeavePage() {
  const { can } = useAuth();
  const { t, lang } = useI18n();
  const km = lang === 'km';
  const label = useEnum();
  const toast = useToast();
  const [tab, setTab] = useState('requests');
  const [form, setForm] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [fv, setFv] = useState({ status: '', leave_type: '', employee_id: '', month: '' });
  const [cancel, setCancel] = useState(null);
  const reload = () => setReloadKey((k) => k + 1);
  const { lookups } = useAuth();
  const types = useAsync(() => api.get('/leave/types'), []);
  const today = todayKH();
  const stats = useAsync(async () => {
    const [pending, todayRows, month] = await Promise.all([
      api.get('/leave', { status: 'PENDING', limit: 1 }),
      api.get('/leave', { status: 'APPROVED', from: today, to: today, all: 1 }),
      api.get('/leave', { status: 'APPROVED', from: `${thisMonth()}-01`, to: monthRange(thisMonth())[1], all: 1 }),
    ]);
    const upcoming = await api.get('/leave', { status: 'APPROVED', from: today, all: 1 });
    return { pending: pending.total, today: todayRows.rows, monthDays: month.rows.reduce((s, r) => s + Number(r.days), 0), upcoming: upcoming.rows.filter((r) => r.start_date > today).length };
  }, [reloadKey]);

  const columns = useMemo(() => [
    { key: 'leave_no', label: km ? 'លេខ' : 'No.', render: (r) => <span className="font-mono text-xs font-semibold text-slate-500">{r.leave_no}</span> },
    { key: 'name_en', label: t('employee'), sortable: true, exportValue: (r) => `${r.emp_code} ${r.name_en}`, render: (r) => <EmpCell row={r} /> },
    { key: 'leave_type', label: km ? 'ប្រភេទ' : 'Type', exportValue: (r) => r.type_en, render: (r) => <LeaveTypeChip row={r} km={km} /> },
    { key: 'start_date', label: km ? 'កាលបរិច្ឆេទ' : 'Dates', sortable: true, exportValue: (r) => `${r.start_date} → ${r.end_date}`,
      render: (r) => (
        <div className="text-xs">
          <div className="font-semibold text-navy-800">{date(r.start_date, lang)}{r.end_date !== r.start_date && <> → {date(r.end_date, lang)}</>}</div>
          {r.half_day !== 'N' && <div className="text-slate-500">{r.half_day === 'AM' ? (km ? 'ពាក់កណ្តាលថ្ងៃព្រឹក' : 'Morning only') : (km ? 'ពាក់កណ្តាលថ្ងៃរសៀល' : 'Afternoon only')}</div>}
        </div>
      ) },
    { key: 'days', label: km ? 'ថ្ងៃ' : 'Days', align: 'right', type: 'number', render: (r) => <b className="tabular-nums">{km ? khDigits(r.days) : r.days}</b> },
    { key: 'reason', label: km ? 'មូលហេតុ' : 'Reason', wide: true, render: (r) => (
      <div className="max-w-[260px] text-xs">
        <div className="line-clamp-2 text-slate-600">{r.reason || '—'}</div>
        {r.decision_note && <div className={cx('mt-0.5 line-clamp-2 font-medium', r.status === 'REJECTED' ? 'text-red-600' : 'text-green-700')}>↳ {r.decision_note}</div>}
      </div>
    ) },
    { key: 'status', label: t('status'), render: (r) => <div className="flex flex-col gap-0.5"><Badge status={r.status} />{r.decided_by_name && <span className="text-[10px] text-slate-400">{r.decided_by_name}</span>}</div> },
    { key: '_actions', label: '', export: false, align: 'right', render: (r) => (
      <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
        <ApprovalButtons row={r} endpoint="/leave" module="leave" onDone={reload} />
        {r.status === 'APPROVED' && can('leave', 'approve') && r.end_date >= today && (
          <Button size="sm" variant="ghost" icon={Ban} className="!text-slate-500" title={km ? 'លុបចោល' : 'Cancel'} onClick={() => setCancel(r)} />
        )}
      </div>
    ) },
  ], [km, lang, t, can, today]); // eslint-disable-line react-hooks/exhaustive-deps

  const typeOpts = (types.data || []).map((x) => ({ value: x.code, label: km ? x.name_km : x.name_en }));
  return (
    <>
      <PageHeader icon={CalendarDays} title={t('leaveMgmt')}
        subtitle={km ? 'បុគ្គលិកស្នើសុំ · HR / អ្នកគ្រប់គ្រងអនុម័ត · ថ្ងៃដែលអនុម័តត្រូវកត់ក្នុងវត្តមានដោយស្វ័យប្រវត្តិ' : 'Employees ask · HR / Admin approve · approved days are written into attendance automatically'}
        actions={can('leave', 'edit') && <Button icon={Plus} onClick={() => setForm(true)}>{t('requestLeave')}</Button>} />

      <Arrange id="leave" boxes={[
      { key: 'stats', en: 'Leave figures', km: 'តួលេខច្បាប់', node: <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard icon={Hourglass} tone="amber" label={km ? 'រង់ចាំអនុម័ត' : 'Waiting for approval'} value={stats.data?.pending || 0} delay={0}
          onClick={() => { setTab('requests'); setFv((s) => ({ ...s, status: 'PENDING' })); }} />
        <StatCard icon={PlaneTakeoff} tone="blue" label={km ? 'ឈប់សម្រាកថ្ងៃនេះ' : 'On leave today'} value={stats.data?.today.length || 0} delay={0.05}
          sub={stats.data?.today.slice(0, 2).map((r) => r.name_en.split(' ').slice(-1)[0]).join(', ')} subTone="text-blue-600" />
        <StatCard icon={CheckCircle2} tone="green" label={km ? 'ថ្ងៃច្បាប់ខែនេះ (អនុម័ត)' : 'Approved days this month'} value={stats.data?.monthDays || 0} delay={0.1} />
        <StatCard icon={CalendarRange} tone="purple" label={km ? 'ច្បាប់ខាងមុខ' : 'Upcoming leave'} value={stats.data?.upcoming || 0} delay={0.15} onClick={() => setTab('calendar')} />
      </div> },
      { key: 'main', en: 'Requests, calendar & balances', km: 'សំណើ ប្រតិទិន និងថ្ងៃនៅសល់', node: <div>
      <Tabs value={tab} onChange={setTab} tabs={[
        { value: 'requests', label: km ? 'សំណើ' : 'Requests', icon: ListChecks },
        { value: 'calendar', label: km ? 'ប្រតិទិន' : 'Calendar', icon: CalendarDays },
        { value: 'balance', label: km ? 'ថ្ងៃនៅសល់' : 'Balances', icon: Users },
      ]} />

      {tab === 'requests' && (
        <DataTable columns={columns} reloadKey={reloadKey} exportName={can('leave', 'export') ? 'Leave' : undefined}
          fetcher={(p) => api.get('/leave', p)} filterValues={fv}
          filters={[
            <Select key="s" className="w-40" placeholder={t('status')} value={fv.status} onChange={(e) => setFv((s) => ({ ...s, status: e.target.value }))}
              options={enumOpts(['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'], label)} />,
            <Select key="t" className="w-44" placeholder={km ? 'ប្រភេទ' : 'Type'} value={fv.leave_type} onChange={(e) => setFv((s) => ({ ...s, leave_type: e.target.value }))} options={typeOpts} />,
            <Select key="e" className="w-48" placeholder={t('employee')} value={fv.employee_id} onChange={(e) => setFv((s) => ({ ...s, employee_id: e.target.value }))} options={empOpts(lookups || {})} />,
            <Input key="m" type="month" className="w-40" value={fv.month} onChange={(e) => setFv((s) => ({ ...s, month: e.target.value }))} />,
          ]} />
      )}
      {tab === 'calendar' && <LeaveCalendar km={km} lang={lang} reloadKey={reloadKey} />}
      {tab === 'balance' && <Balances km={km} />}
      </div> },
      ]} />

      <LeaveForm open={form} onClose={() => setForm(false)} onSaved={reload} />
      <ConfirmDialog open={!!cancel} onClose={() => setCancel(null)} tone="danger" title={km ? 'លុបចោលច្បាប់ដែលបានអនុម័ត' : 'Cancel approved leave'}
        message={km ? `លុបចោល ${cancel?.leave_no}? ថ្ងៃ “ច្បាប់” ក្នុងវត្តមាននឹងត្រូវដកចេញ ហើយកត់ក្នុងសវនកម្ម។` : `Cancel ${cancel?.leave_no}? Its Leave days are removed from attendance; this is recorded in the audit log.`}
        onConfirm={async () => { await api.post(`/leave/${cancel.id}/cancel`); toast.success(km ? 'បានលុបចោល' : 'Cancelled'); reload(); }} />
    </>
  );
}

/** Month grid: who is away on which day. Approved = solid, pending = dashed. */
function LeaveCalendar({ km, lang, reloadKey }) {
  const [ym, setYm] = useState(thisMonth());
  const [start, end, last] = monthRange(ym);
  const { data, loading, error } = useAsync(() => api.get('/leave', { from: start, to: end, all: 1 }), [ym, reloadKey]);
  const rows = (data?.rows || []).filter((r) => ['APPROVED', 'PENDING'].includes(r.status));
  const firstDow = new Date(`${start}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  const lead = (firstDow + 6) % 7; // weeks start on Monday
  const today = todayKH();
  const W = km ? ['ច័ន្ទ', 'អង្គារ', 'ពុធ', 'ព្រហ', 'សុក្រ', 'សៅរ៍', 'អាទិត្យ'] : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  if (error) return <ErrorBox error={error} />;
  return (
    <Card padded={false}>
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
        <Button size="sm" variant="outline" icon={ChevronLeft} onClick={() => setYm(shiftMonth(ym, -1))} aria-label="Previous month" />
        <div className="text-center"><div className="text-lg font-extrabold text-navy-800">{monthLabel(ym, lang)}</div>
          <div className="text-xs text-slate-500">{rows.length} {km ? 'សំណើ' : 'request(s)'}</div></div>
        <Button size="sm" variant="outline" icon={ChevronRight} onClick={() => setYm(shiftMonth(ym, 1))} aria-label="Next month" />
      </div>
      {loading ? <div className="p-5"><Loading /></div> : (
        <div className="scroll-thin-light overflow-x-auto">
          <div className="grid min-w-[760px] grid-cols-7">
            {W.map((w, i) => <div key={w} className={cx('border-b border-slate-100 px-2 py-2 text-center text-xs font-bold', i === 6 ? 'text-red-400' : 'text-slate-500')}>{w}</div>)}
            {Array.from({ length: lead }).map((_, i) => <div key={`l${i}`} className="min-h-24 border-b border-r border-slate-100 bg-slate-50/50" />)}
            {Array.from({ length: last }).map((_, i) => {
              const d = `${ym}-${String(i + 1).padStart(2, '0')}`;
              const sunday = (lead + i) % 7 === 6;
              const away = sunday ? [] : rows.filter((r) => r.start_date <= d && r.end_date >= d);
              return (
                <div key={d} className={cx('min-h-24 border-b border-r border-slate-100 p-1.5', sunday && 'bg-slate-50', d === today && 'bg-amber-50/60')}>
                  <div className={cx('mb-1 grid size-6 place-items-center rounded-full text-xs font-bold', d === today ? 'bg-brand text-white' : sunday ? 'text-red-400' : 'text-slate-500')}>
                    {km ? khDigits(i + 1) : i + 1}
                  </div>
                  <div className="space-y-1">
                    {away.slice(0, 3).map((r) => (
                      <motion.div key={r.id} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} title={`${r.name_en} · ${km ? r.type_km : r.type_en}`}
                        className={cx('flex items-center gap-1 truncate rounded-md', r.status === 'PENDING' && 'tint-text', ' px-1.5 py-0.5 text-[11px] font-semibold', r.status === 'PENDING' && 'border border-dashed')}
                        style={r.status === 'PENDING' ? { borderColor: r.type_color, '--c': r.type_color } : { background: r.type_color, color: '#fff' }}>
                        {r.half_day !== 'N' && <Clock className="size-3 shrink-0" />}<span className="truncate">{km ? r.name_km : r.name_en}</span>
                      </motion.div>
                    ))}
                    {away.length > 3 && <div className="text-[10px] font-semibold text-slate-400">+{away.length - 3}</div>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </Card>
  );
}

/** Annual leave used / left for every employee this year. */
function Balances({ km }) {
  const year = todayKH().slice(0, 4);
  const { data, loading, error } = useAsync(() => api.get('/leave/balance', { year }), []);
  if (error) return <ErrorBox error={error} />;
  if (loading) return <Loading />;
  return (
    <Card padded={false}>
      <div className="divide-y divide-slate-100">
        {data.map((e) => {
          const ent = Number(e.annual_entitled || 0), used = Number(e.annual_used), pct = ent ? Math.min(100, (used / ent) * 100) : 0;
          return (
            <div key={e.id} className="grid items-center gap-3 px-4 py-3 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,2fr)_auto]">
              <div className="flex items-center gap-3">
                <Avatar name={e.name_en} size={36} />
                <div className="min-w-0"><div className="truncate text-sm font-bold text-navy-800">{km ? e.name_km : e.name_en}</div><div className="text-xs text-slate-500">{e.emp_code}</div></div>
              </div>
              <div>
                <div className="mb-1 flex justify-between text-xs"><span className="text-slate-500">{km ? 'ច្បាប់ប្រចាំឆ្នាំ' : 'Annual leave'} {year}</span>
                  <span className="font-semibold text-navy-800">{used} / {ent} {km ? 'ថ្ងៃ' : 'days'}</span></div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                  <motion.div className={cx('h-full rounded-full', pct > 85 ? 'bg-red-500' : pct > 60 ? 'bg-amber-500' : 'bg-navy-600')} initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.7 }} />
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold sm:justify-end">
                <span className="rounded-full bg-red-50 px-2 py-0.5 text-red-700">{km ? 'ឈឺ' : 'Sick'} {e.sick_used}</span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">{km ? 'សរុប' : 'Total'} {e.total_used}</span>
                {Number(e.pending) > 0 && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-amber-700">{km ? 'រង់ចាំ' : 'Pending'} {e.pending}</span>}
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
