import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { CalendarCheck, ClipboardEdit, QrCode, Lock, MonitorSmartphone, Sunrise, Sunset, Timer, ArrowLeft, Info } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useI18n, useEnum } from '../lib/i18n.jsx';
import { date, time, todayKH, thisMonth, monthLabel } from '../lib/format.js';
import { empOpts, prjOpts, activePrjOpts, enumOpts } from '../lib/options.js';
import { DataTable } from '../components/DataTable.jsx';
import { Avatar, Badge, Button, Card, ConfirmDialog, ErrorBox, Field, Input, Loading, Modal, PageHeader, Select, Tabs, Textarea, useAsync, useToast } from '../components/ui.jsx';

export default function Attendance() {
  const { can, lookups } = useAuth();
  const { t, lang } = useI18n();
  const label = useEnum();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState('daily');
  const [day, setDay] = useState(todayKH());
  const [project, setProject] = useState('');
  const [status, setStatus] = useState('');
  const [reload, setReload] = useState(0);
  const [manual, setManual] = useState(null);
  const [qrPick, setQrPick] = useState(false);
  const [qrProject, setQrProject] = useState('');

  // "Change times" on the site screen comes back here with ?openqr=<project id>
  useEffect(() => { const p = params.get('openqr'); if (p) { setQrProject(p); setQrPick(true); params.delete('openqr'); setParams(params, { replace: true }); } // eslint-disable-next-line
  }, []);
  useEffect(() => { if (params.get('manual')) { setManual({ work_date: todayKH(), status: 'PRESENT', check_in: '07:00', check_out: '17:00' }); params.delete('manual'); setParams(params, { replace: true }); } // eslint-disable-next-line
  }, []);

  const columns = [
    { key: 'name_en', label: t('employee'), exportValue: (r) => `${r.emp_code} ${r.name_en}`, render: (r) => <div className="flex items-center gap-2.5"><Avatar name={r.name_en} size={32} /><div><div className="font-semibold">{lang === 'km' ? r.name_km : r.name_en}</div><div className="font-mono text-[11px] text-slate-400">{r.emp_code}</div></div></div> },
    { key: 'work_date', label: t('date'), render: (r) => date(r.work_date, lang) },
    { key: 'project_name', label: t('project'), render: (r) => <span className="text-xs">{r.project_name || '—'}</span> },
    { key: 'status', label: t('status'), render: (r) => <Badge status={r.status} /> },
    { key: 'check_in', label: t('checkIn'), exportValue: (r) => time(r.check_in), render: (r) => <span className={r.is_late === 'Y' ? 'font-semibold text-amber-600' : ''}>{time(r.check_in)}{r.is_late === 'Y' && ` · ${t('late')}`}</span> },
    { key: 'check_out', label: t('checkOut'), exportValue: (r) => time(r.check_out), render: (r) => <span className={r.is_early_leave === 'Y' ? 'text-amber-600' : ''}>{time(r.check_out)}</span> },
    { key: 'am_in', label: lang === 'km' ? 'ព្រឹក / រសៀល' : 'Morning / Afternoon', exportValue: (r) => `${r.am_in ? time(r.am_in) : '-'} / ${r.pm_in ? time(r.pm_in) : '-'}`,
      render: (r) => (r.am_in || r.pm_in) ? <HalfChips r={r} km={lang === 'km'} /> : <span className="text-xs text-slate-300">—</span> },
    { key: 'work_hours', label: t('hours'), align: 'right' },
    { key: 'method', label: lang === 'km' ? 'វិធី' : 'Method', render: (r) => <Badge tone={r.method === 'QR' ? 'blue' : 'slate'} dot={false}>{label(r.method)}</Badge> },
    { key: 'recorded_by_name', label: lang === 'km' ? 'កត់ដោយ' : 'By', render: (r) => <span className="text-xs text-slate-500">{r.method === 'QR' ? (lang === 'km' ? 'ស្កេនខ្លួនឯង' : 'Self-scan') : r.recorded_by_name}</span> },
    ...(can('attendance', 'edit') ? [{ key: '_e', label: '', export: false, render: (r) => <Button size="sm" variant="ghost" icon={ClipboardEdit} onClick={(e) => { e.stopPropagation(); setManual({
      employee_id: r.employee_id, work_date: r.work_date, project_id: r.project_id || '', status: r.status, check_in: r.check_in ? time(r.check_in) : '', check_out: r.check_out ? time(r.check_out) : '', notes: r.notes || '' }); }} /> }] : []),
  ];

  return (
    <>
      <PageHeader icon={CalendarCheck} title={t('attendance')} subtitle={lang === 'km' ? 'វត្តមានតាម QR និងការកត់ត្រាដោយអ្នកគ្រប់គ្រង' : 'QR self check-in and administrator entries'}
        actions={can('attendance', 'edit') && <>
          <Button variant="navy" icon={QrCode} onClick={() => setQrPick(true)}>{lang === 'km' ? 'បើក QR វត្តមាន' : 'Open attendance QR'}</Button>
          <Button icon={ClipboardEdit} onClick={() => setManual({ work_date: todayKH(), status: 'PRESENT', check_in: '07:00', check_out: '17:00' })}>{t('recordAttendance')}</Button>
        </>} />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'daily', label: lang === 'km' ? 'កំណត់ត្រាប្រចាំថ្ងៃ' : 'Daily records' }, { value: 'summary', label: lang === 'km' ? 'សង្ខេបប្រចាំខែ' : 'Monthly summary' }]} />
      {tab === 'daily' ? (
        <DataTable columns={columns} reloadKey={reload} exportName={can('attendance', 'export') ? `Attendance_${day}` : undefined} pageSize={30}
          fetcher={(p) => api.get('/attendance', p)} filterValues={{ date: day, project_id: project, status }}
          filters={<>
            <Input type="date" className="w-40" value={day} onChange={(e) => setDay(e.target.value)} />
            <Select className="w-52" value={project} onChange={(e) => setProject(e.target.value)} placeholder={t('project')} options={prjOpts(lookups || {})} />
            <Select className="w-36" value={status} onChange={(e) => setStatus(e.target.value)} placeholder={t('status')} options={enumOpts(['PRESENT', 'ABSENT', 'LEAVE', 'HOLIDAY', 'OTHER'], label)} />
          </>} />
      ) : <MonthlySummary />}
      <ManualModal value={manual} onClose={() => setManual(null)} onSaved={() => { setManual(null); setReload((r) => r + 1); }} />
      <OpenSiteQr open={qrPick} initialProject={qrProject} onClose={() => { setQrPick(false); setQrProject(''); }} onOpened={(pid, sid) => navigate(`/site-qr/${pid}?session=${sid}`)} />
    </>
  );
}

/** Morning / afternoon scan times as two small chips (amber when late). */
export function HalfChips({ r, km }) {
  return (
    <div className="flex gap-1">
      {[[r.am_in, r.am_late, km ? 'ព្រឹក' : 'AM'], [r.pm_in, r.pm_late, km ? 'រសៀល' : 'PM']].map(([at, late, l]) => (
        <span key={l} className={`whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-bold ${at ? (late === 'Y' ? 'bg-amber-100 text-amber-800' : 'bg-green-100 text-green-800') : 'bg-slate-100 text-slate-400'}`}>
          {l} {at ? time(at) : '—'}
        </span>
      ))}
    </div>
  );
}

const toMin = (t) => { const [h, m] = String(t || '0:0').split(':').map(Number); return h * 60 + m; };
const addMin = (t, n) => { const m = Math.max(0, Math.min(toMin(t) + Number(n || 0), 23 * 60 + 59)); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };

/**
 * Admin / manager opens the site QR: pick the worksite, then set today's times.
 * Workers scan once in the morning (start → noon) and once in the afternoon (noon → evening); the server decides which half and whether it is late.
 */
function OpenSiteQr({ open, initialProject, onClose, onOpened }) {
  const { lookups } = useAuth();
  const { lang } = useI18n();
  const km = lang === 'km';
  const toast = useToast();
  const projects = activePrjOpts(lookups || {});
  const [pid, setPid] = useState('');
  const [v, setV] = useState(null);
  const [src, setSrc] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  useEffect(() => { if (open) { setErr(null); setPid(initialProject || (projects.length === 1 ? projects[0].value : '')); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open || !pid) { setV(null); return; }
    let live = true;
    api.get('/attendance/sessions/today', { project_id: pid }).then((r) => {
      if (!live) return;
      const x = r.session || r.defaults;
      setV({ am_start: x.am_start, am_end: x.am_end, pm_start: x.pm_start, pm_end: x.pm_end, grace_minutes: String(x.grace_minutes) });
      setSrc(r.source);
    }).catch((e) => live && setErr(e));
    return () => { live = false; };
  }, [open, pid]);
  const set = (k) => (e) => setV((o) => ({ ...o, [k]: e.target.value }));
  const order = v && toMin(v.am_start) < toMin(v.am_end) && toMin(v.am_end) <= toMin(v.pm_start) && toMin(v.pm_start) < toMin(v.pm_end);
  const go = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await api.post('/attendance/sessions', { project_id: pid, ...v, grace_minutes: Number(v.grace_minutes || 0) });
      toast.success(km ? 'បានកំណត់ម៉ោង — កំពុងបើក QR' : 'Times saved — opening the QR');
      onOpened(pid, r.id);
    } catch (e) { setErr(e); } finally { setBusy(false); }
  };
  const prj = projects.find((p) => p.value === pid);
  return (
    <Modal open={open} onClose={onClose} size="md" title={km ? 'បើក QR វត្តមានការដ្ឋាន' : 'Open site attendance QR'}
      footer={pid && <>
        <Button variant="outline" icon={ArrowLeft} onClick={() => (projects.length > 1 ? setPid('') : onClose())}>{projects.length > 1 ? (km ? 'ការដ្ឋានផ្សេង' : 'Other site') : (km ? 'បោះបង់' : 'Cancel')}</Button>
        <Button icon={QrCode} loading={busy} disabled={!v || !order} onClick={go}>{km ? 'ចាប់ផ្តើម QR' : 'Start QR'}</Button>
      </>}>
      {err && <div className="mb-3"><ErrorBox error={err} /></div>}
      {!pid ? (
        <>
          <p className="mb-3 text-sm text-slate-500">{km ? 'ជ្រើសរើសការដ្ឋាន បន្ទាប់មកកំណត់ម៉ោងចាប់ផ្តើមសម្រាប់ថ្ងៃនេះ។' : 'Choose the worksite, then set today\'s times.'}</p>
          <div className="space-y-2">
            {projects.map((p) => (
              <button key={p.value} onClick={() => setPid(p.value)} className="flex w-full items-center gap-3 rounded-xl border border-slate-200 p-3 text-left text-sm font-semibold transition hover:border-brand hover:bg-brand-light/50">
                <span className="grid size-9 place-items-center rounded-lg bg-navy-800 text-brand"><MonitorSmartphone className="size-5" /></span>{p.label}
              </button>
            ))}
            {!projects.length && <p className="text-sm text-slate-400">{km ? 'មិនមានគម្រោងកំពុងដំណើរការ' : 'No active projects'}</p>}
          </div>
        </>
      ) : !v ? <Loading rows={3} /> : (
        <div className="space-y-4">
          <div className="flex items-center gap-2 rounded-xl bg-navy-800 px-3 py-2.5 text-sm font-semibold text-white"><MonitorSmartphone className="size-4 text-brand" /><span className="truncate">{prj?.label}</span>
            {src === 'today' && <Badge tone="amber" dot={false} className="ml-auto">{km ? 'កំណត់រួចថ្ងៃនេះ' : 'Already set today'}</Badge>}</div>
          <div className="grid gap-3 sm:grid-cols-2">
            {[['am', Sunrise, km ? 'វេនព្រឹក' : 'Morning', km ? 'ស្កេនម្តង ពីព្រឹកដល់ថ្ងៃត្រង់' : 'One scan, morning until noon'],
              ['pm', Sunset, km ? 'វេនរសៀល' : 'Afternoon', km ? 'ស្កេនម្តង ពីថ្ងៃត្រង់ដល់ល្ងាច' : 'One scan, noon until evening']].map(([k, I, title, hint]) => (
              <div key={k} className="rounded-2xl border border-slate-200 p-3.5">
                <div className="mb-2.5 flex items-center gap-2.5">
                  <span className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-amber-300 to-brand text-navy-900"><I className="size-5" /></span>
                  <div><div className="font-bold text-navy-800">{title}</div><div className="text-[11px] text-slate-500">{hint}</div></div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Field label={km ? 'ចាប់ផ្តើម' : 'Starts'}><Input type="time" value={v[`${k}_start`]} onChange={set(`${k}_start`)} /></Field>
                  <Field label={km ? 'បញ្ចប់' : 'Ends'}><Input type="time" value={v[`${k}_end`]} onChange={set(`${k}_end`)} /></Field>
                </div>
                <div className="mt-2 flex items-center gap-1.5 text-[11px] text-amber-700"><Timer className="size-3.5" />
                  {km ? `យឺត បើស្កេនក្រោយម៉ោង ${addMin(v[`${k}_start`], v.grace_minutes)}` : `Late after ${addMin(v[`${k}_start`], v.grace_minutes)}`}</div>
              </div>
            ))}
          </div>
          <Field label={km ? 'ពេលអនុគ្រោះ (នាទី)' : 'Grace period (minutes)'}>
            <div className="flex flex-wrap gap-1.5">
              {['0', '5', '10', '15', '30'].map((g) => (
                <button key={g} type="button" onClick={() => setV((o) => ({ ...o, grace_minutes: g }))}
                  className={`rounded-lg border px-3 py-1.5 text-sm font-semibold transition ${String(v.grace_minutes) === g ? 'border-brand bg-brand-light text-navy-800' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}>{g}</button>
              ))}
            </div>
          </Field>
          {!order && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">{km ? 'ម៉ោងត្រូវតាមលំដាប់៖ ព្រឹកចាប់ផ្តើម < ព្រឹកបញ្ចប់ ≤ រសៀលចាប់ផ្តើម < រសៀលបញ្ចប់' : 'Times must be in order: morning start < morning end ≤ afternoon start < afternoon end'}</p>}
          <p className="flex gap-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-500"><Info className="mt-0.5 size-4 shrink-0 text-navy-600" />
            {km ? `ការស្កេនបើកពីម៉ោង ${addMin(v.am_start, -120)}។ ស្កេនមុនម៉ោង ${v.am_end} = វេនព្រឹក, ក្រោយ ${v.am_end} ដល់ ${v.pm_end} = វេនរសៀល។ ម្នាក់ស្កេនបានតែម្តងក្នុងមួយវេន ហើយម៉ោងយកពី server (មិនមែនពីទូរស័ព្ទ)។`
              : `Scanning opens at ${addMin(v.am_start, -120)}. Before ${v.am_end} counts as morning; from ${v.am_end} to ${v.pm_end} as afternoon. One scan per person per half, timed by the server (not the phone).`}</p>
        </div>
      )}
    </Modal>
  );
}

function ManualModal({ value, onClose, onSaved }) {
  const { lookups } = useAuth();
  const { t, lang } = useI18n();
  const label = useEnum();
  const toast = useToast();
  const [v, setV] = useState(value);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  useEffect(() => { setV(value); setErr(null); }, [value]);
  if (!v) return null;
  const set = (k) => (e) => setV({ ...v, [k]: e.target.value });
  const save = async () => {
    setBusy(true); setErr(null);
    try {
      await api.post('/attendance/manual', { ...v, project_id: v.project_id || null, check_in: v.check_in || null, check_out: v.check_out || null, notes: v.notes || null });
      toast.success(lang === 'km' ? 'បានរក្សាទុកវត្តមាន' : 'Attendance saved'); onSaved();
    } catch (e) { setErr(e); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={t('recordAttendance')} footer={<><Button variant="outline" onClick={onClose}>{t('cancel')}</Button><Button loading={busy} onClick={save}>{t('save')}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        {err && <div className="sm:col-span-2"><ErrorBox error={err} /></div>}
        <Field label={t('employee')} required className="sm:col-span-2"><Select value={v.employee_id || ''} onChange={set('employee_id')} placeholder="—" options={empOpts(lookups || {})} /></Field>
        <Field label={t('date')} required><Input type="date" max={todayKH()} value={v.work_date} onChange={set('work_date')} /></Field>
        <Field label={t('project')}><Select value={v.project_id || ''} onChange={set('project_id')} placeholder="—" options={activePrjOpts(lookups || {})} /></Field>
        <Field label={t('status')} required className="sm:col-span-2">
          <div className="flex flex-wrap gap-2">
            {['PRESENT', 'ABSENT', 'LEAVE', 'HOLIDAY', 'OTHER'].map((s) => (
              <button key={s} type="button" onClick={() => setV({ ...v, status: s })} className={`rounded-lg border px-3 py-1.5 text-sm font-semibold transition ${v.status === s ? 'border-brand bg-brand-light text-navy-800' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}>{label(s)}</button>
            ))}
          </div>
        </Field>
        {v.status === 'PRESENT' && <>
          <Field label={t('checkIn')}><Input type="time" value={v.check_in || ''} onChange={set('check_in')} /></Field>
          <Field label={t('checkOut')}><Input type="time" value={v.check_out || ''} onChange={set('check_out')} /></Field>
        </>}
        <Field label="Notes" className="sm:col-span-2"><Textarea value={v.notes || ''} onChange={set('notes')} /></Field>
        <p className="text-xs text-slate-400 sm:col-span-2">{lang === 'km' ? 'ឈ្មោះអ្នកកត់ត្រា និងតម្លៃចាស់ត្រូវបានរក្សាទុកក្នុងកំណត់ត្រាសវនកម្ម។' : 'Your name and any previous values are stored in the audit log.'}</p>
      </div>
    </Modal>
  );
}

function MonthlySummary() {
  const { can } = useAuth();
  const { t, lang } = useI18n();
  const toast = useToast();
  const [month, setMonth] = useState(thisMonth());
  const [confirm, setConfirm] = useState(false);
  const { data, loading, error, reload } = useAsync(() => api.get('/attendance/summary', { month }), [month]);
  return (
    <Card title={monthLabel(month, lang)} subtitle={data?.closed ? `${lang === 'km' ? 'បានបិទដោយ' : 'Closed by'} ${data.closed.full_name}` : (lang === 'km' ? 'មិនទាន់បិទ — អវត្តមានមិនទាន់ចាត់ទុកជាចុងក្រោយ' : 'Open — absences are not final until the period is reviewed and closed')}
      action={<div className="flex items-center gap-2"><Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="w-40" />
        {can('attendance', 'approve') && !data?.closed && month < thisMonth() && <Button variant="navy" size="sm" icon={Lock} onClick={() => setConfirm(true)}>{lang === 'km' ? 'បិទខែ' : 'Close month'}</Button>}
        {data?.closed && <Badge status="LOCKED">{lang === 'km' ? 'បានបិទ' : 'Closed'}</Badge>}</div>}>
      {error && <ErrorBox error={error} />}
      {loading ? <div className="skeleton h-64 rounded-xl" /> : (
        <div className="scroll-thin-light overflow-x-auto">
          <table className="w-full min-w-[700px] text-sm">
            <thead><tr className="text-left text-[11px] font-bold uppercase text-slate-500">{['Employee', t('present'), t('absent'), t('leave'), 'Holiday', t('late'), 'Early', t('hours'), ''].map((h) => <th key={h} className="px-3 py-2">{h}</th>)}</tr></thead>
            <tbody>
              {data.rows.map((r) => {
                const total = r.present + r.absent + r.leave;
                const pct = total ? Math.round((r.present / total) * 100) : 0;
                return (
                  <tr key={r.id} className="border-t border-slate-100">
                    <td className="px-3 py-2"><div className="font-semibold">{lang === 'km' ? r.name_km : r.name_en}</div><div className="font-mono text-[11px] text-slate-400">{r.emp_code}</div></td>
                    <td className="px-3 font-bold text-green-600">{r.present}</td><td className="px-3 text-red-600">{r.absent}</td><td className="px-3 text-blue-600">{r.leave}</td>
                    <td className="px-3 text-purple-600">{r.holiday}</td><td className="px-3 text-amber-600">{r.late}</td><td className="px-3">{r.early}</td><td className="px-3 tabular-nums">{Number(r.hours).toFixed(1)}</td>
                    <td className="w-40 px-3"><div className="flex items-center gap-2"><div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-green-500" style={{ width: `${pct}%` }} /></div><span className="w-9 text-right text-xs">{pct}%</span></div></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} title={lang === 'km' ? 'បិទវត្តមានប្រចាំខែ' : 'Close attendance month'} tone="navy"
        message={lang === 'km' ? 'បន្ទាប់ពីបិទ មានតែ Super Admin ទេដែលអាចកែប្រែបាន។' : 'After closing, only a Super Admin can change attendance for this month.'}
        onConfirm={async () => { try { await api.post(`/attendance/periods/${month}/close`); toast.success('Closed'); reload(); } catch (e) { toast.error(e); throw e; } }} />
    </Card>
  );
}
