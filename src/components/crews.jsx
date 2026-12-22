// Work crews: today's attendance board, payout requests and hand-out, used by the foreman's "My crew" page
// and the managers' crew page. The server checks every rule (who may record, approve, hand out); this only shows them.
import { useMemo, useState } from 'react';
import { ScanLine, Hand, Sunrise, Sunset, Banknote, Plus, CheckCircle2, XCircle, Ban, Users, Clock, Calculator, ShieldCheck, HandCoins, Phone, UserRound, Printer, ClipboardList, NotebookPen, CalendarDays, Sun, Cloud, CloudRain, CloudLightning, MapPin, AlertTriangle, ChevronLeft, ChevronRight, QrCode } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { D, money, date, dateTime, todayKH, monthLabel } from '../lib/format.js';
import { useEnum } from '../lib/i18n.jsx';
import CardQrScanner from './CardQrScanner.jsx';
import { KhqrCard } from './Khqr.jsx';
import { Avatar, Badge, Button, Card, ConfirmDialog, Empty, ErrorBox, Field, Input, Loading, Modal, Progress, Select, StatCard, Tabs, Textarea, cx, useAsync, useToast } from './ui.jsx';

const toMin = (t) => { const [h, m] = String(t || '00:00').split(':').map(Number); return h * 60 + m; };
/** Which half of the day it is now, for display (the server decides when recording). */
export function currentHalf(now, t) {
  if (!t) return null;
  const n = toMin(now);
  if (n < toMin(t.am_start) - 120) return 'BEFORE';
  if (n < toMin(t.am_end)) return 'AM';
  if (n < toMin(t.pm_end)) return 'PM';
  return 'AFTER';
}

function HalfChip({ label, icon: Icon, at, late, km }) {
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold ring-1 ring-inset',
      !at ? 'bg-slate-50 text-slate-400 ring-slate-200' : late === 'Y' ? 'bg-amber-50 text-amber-700 ring-amber-200' : 'bg-green-50 text-green-700 ring-green-200')}
      title={late === 'Y' ? (km ? 'យឺត' : 'late') : undefined}>
      <Icon className="size-3.5" />{label} {at || '—'}
    </span>
  );
}

// ---------------- today's attendance ----------------
export function CrewAttendance({ data, reload }) {
  const { lang, tr } = useI18n();
  const km = lang === 'km';
  const toast = useToast();
  const [scan, setScan] = useState(false);
  const [busy, setBusy] = useState(null);
  const { crew, members, times, now } = data;
  const half = currentHalf(now, times);
  const field = half === 'AM' ? 'am_in' : half === 'PM' ? 'pm_in' : null;
  const done = field ? members.filter((m) => m[field]).length : 0;

  const record = async (body) => {
    const r = await api.post(`/crews/${crew.id}/attendance`, body);
    reload();
    return r;
  };
  const tap = async (m) => {
    setBusy(m.employee_id);
    try {
      const r = await record({ employee_id: m.employee_id });
      toast.success(`${tr(m)} — ${r.half === 'AM' ? (km ? 'វេនព្រឹក' : 'morning') : (km ? 'វេនរសៀល' : 'afternoon')} ${r.time}${r.late ? (km ? ' (យឺត)' : ' (late)') : ''}`);
    } catch (e) { toast.error(e.message); } finally { setBusy(null); }
  };
  const onScan = async (text) => {
    try {
      const r = await record({ payload: text });
      return { ok: true, person: r.employee, title: tr(r.employee), message: `${r.half === 'AM' ? (km ? 'វេនព្រឹក' : 'Morning') : (km ? 'វេនរសៀល' : 'Afternoon')} ${r.time}${r.late ? (km ? ' · យឺត' : ' · late') : ''}` };
    } catch (e) { return { ok: false, title: km ? 'មិនបានកត់ទេ' : 'Not recorded', message: e.message }; }
  };

  const halfLabel = half === 'AM' ? (km ? 'វេនព្រឹក' : 'Morning') : half === 'PM' ? (km ? 'វេនរសៀល' : 'Afternoon')
    : half === 'BEFORE' ? (km ? 'មិនទាន់ដល់ម៉ោង' : 'Not open yet') : (km ? 'អស់ម៉ោងហើយ' : 'Closed for today');

  return (
    <Card title={km ? 'វត្តមានក្រុមថ្ងៃនេះ' : "Today's crew attendance"} icon={Clock}
      subtitle={`${date(data.today, lang)} · ${km ? 'ព្រឹក' : 'AM'} ${times.am_start}–${times.am_end} · ${km ? 'រសៀល' : 'PM'} ${times.pm_start}–${times.pm_end}${times.source === 'site' ? (km ? ' (ម៉ោងការដ្ឋាន)' : ' (site times)') : ''}`}
      action={<Button icon={ScanLine} onClick={() => setScan(true)} disabled={!field || !members.length}>{km ? 'ស្កេនកាត' : 'Scan cards'}</Button>}>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        <Badge tone={field ? 'blue' : 'slate'}>{halfLabel}</Badge>
        {field && <span className="font-semibold text-slate-600">{km ? `បានកត់ ${done}/${members.length} នាក់` : `${done}/${members.length} recorded`}</span>}
      </div>
      {!members.length ? <Empty icon={Users} title={km ? 'ក្រុមនេះមិនទាន់មានកូនក្រុម' : 'This crew has no members yet'} />
        : (
          <ul className="divide-y divide-slate-100">
            {members.map((m) => {
              const has = field && m[field];
              const away = m.att_status && !['PRESENT', 'ABSENT'].includes(m.att_status);
              return (
                <li key={m.employee_id} className="flex flex-wrap items-center gap-3 py-2.5">
                  <Avatar name={m.name_en} src={m.photo_url} size={40} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold text-navy-800">{tr(m)}</div>
                    <div className="truncate text-xs text-slate-400">{m.emp_code} · {tr(m, 'position_name') || '—'}</div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {away ? <Badge status={m.att_status} />
                      : <>
                        <HalfChip label={km ? 'ព្រឹក' : 'AM'} icon={Sunrise} at={m.am_in} late={m.am_late} km={km} />
                        <HalfChip label={km ? 'រសៀល' : 'PM'} icon={Sunset} at={m.pm_in} late={m.pm_late} km={km} />
                      </>}
                    {field && !has && !away && (
                      <Button size="sm" variant="outline" icon={Hand} loading={busy === m.employee_id} onClick={() => tap(m)}
                        title={km ? 'កត់វត្តមានដោយចុច (បើគ្មានកាត)' : 'Record without a card'}>{km ? 'មកហើយ' : 'Here'}</Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      <p className="mt-3 text-xs text-slate-400">{km ? 'ស្កេនកាតបុគ្គលិករបស់កូនក្រុម ឬចុច «មកហើយ» បើគាត់ភ្លេចកាត។ ការកត់ទាំងអស់មានឈ្មោះអ្នកកត់ និងម៉ោងពិតរបស់ server។'
        : 'Scan each member’s employee card, or tap “Here” if they forgot it. Every record keeps who recorded it and the server time.'}</p>
      <CardQrScanner open={scan} onClose={() => setScan(false)} onScan={onScan}
        title={km ? `ស្កេនកាត — ${halfLabel}` : `Scan cards — ${halfLabel}`}
        hint={km ? 'ដាក់ QR នៅខាងក្រោយកាតបុគ្គលិកនៅក្នុងប្រអប់។ ស្កេនម្នាក់ម្តងៗ កាមេរ៉ានៅតែបើក។' : 'Hold the QR on the back of the employee card inside the frame. One after another — the camera stays on.'} />
    </Card>
  );
}

// ---------------- new payout ----------------
const firstOfMonth = () => `${todayKH().slice(0, 8)}01`;

export function PayoutDialog({ open, onClose, crew, members, onDone }) {
  const { lang, tr } = useI18n();
  const km = lang === 'km';
  const toast = useToast();
  const [f, setF] = useState({ purpose: '', currency: 'KHR', total: '', mode: 'EQUAL', period_from: firstOfMonth(), period_to: todayKH() });
  const [lines, setLines] = useState(null);
  const [busy, setBusy] = useState(false);
  const [who, setWho] = useState(null); // null = everyone
  const chosen = who || members.map((m) => m.employee_id);
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));
  const names = useMemo(() => Object.fromEntries(members.map((m) => [m.employee_id, m])), [members]);
  const sum = useMemo(() => {
    try { return (lines || []).reduce((s, l) => s.plus(l.amount || 0), D(0)); } catch { return null; }
  }, [lines]);

  const calc = async () => {
    setBusy(true);
    try {
      const r = await api.post(`/crews/${crew.id}/payouts/split`, { total: f.total, currency: f.currency, mode: f.mode,
        period_from: f.mode === 'DAYS' ? f.period_from : null, period_to: f.mode === 'DAYS' ? f.period_to : null,
        employee_ids: who ? who : undefined });
      setLines(r.lines);
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const submit = async () => {
    setBusy(true);
    try {
      const r = await api.post(`/crews/${crew.id}/payouts`, { purpose: f.purpose, currency: f.currency,
        period_from: f.mode === 'DAYS' ? f.period_from : null, period_to: f.mode === 'DAYS' ? f.period_to : null,
        lines: lines.map((l) => ({ employee_id: l.employee_id, amount: String(l.amount), days_present: l.days_present ?? null })) });
      toast.success(km ? `បានស្នើ ${r.pay_no} — រង់ចាំគណនេយ្យ/អ្នកគ្រប់គ្រងអនុម័ត` : `${r.pay_no} sent — waiting for approval`);
      onDone?.(); onClose();
      setLines(null); setF((s) => ({ ...s, purpose: '', total: '' }));
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };

  return (
    <Modal open={open} onClose={onClose} size="lg" title={km ? 'ស្នើបើកលុយឱ្យក្រុម' : 'Ask for crew money'}
      footer={<>
        <Button variant="ghost" onClick={onClose}>{km ? 'បោះបង់' : 'Cancel'}</Button>
        <Button icon={Banknote} loading={busy} disabled={!lines?.length || !f.purpose.trim() || !sum || sum.lte(0)} onClick={submit}>
          {km ? 'ផ្ញើសុំអនុម័ត' : 'Send for approval'}{sum && sum.gt(0) ? ` · ${money(sum.toString(), f.currency)}` : ''}</Button>
      </>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={km ? 'សម្រាប់អ្វី' : 'What for'} required className="sm:col-span-2">
          <Input value={f.purpose} onChange={set('purpose')} maxLength={300} placeholder={km ? 'ឧ. ប្រាក់បាយ សប្តាហ៍ទី២ ខែធ្នូ' : 'e.g. Meal money, week 2 of December'} />
        </Field>
        <Field label={km ? 'រូបិយប័ណ្ណ' : 'Currency'}>
          <Select value={f.currency} onChange={(e) => { set('currency')(e); setLines(null); }} options={[{ value: 'KHR', label: 'KHR ៛' }, { value: 'USD', label: 'USD $' }]} />
        </Field>
        <Field label={km ? 'ចំនួនសរុបសម្រាប់ចែក' : 'Total to share'} hint={f.currency === 'KHR' ? (km ? 'គិតជារៀលគត់' : 'Whole riel') : (km ? 'យ៉ាងច្រើន ២ ខ្ទង់ក្រោយក្បៀស' : 'Up to 2 decimals')}>
          <Input inputMode="decimal" value={f.total} onChange={(e) => { set('total')(e); setLines(null); }} placeholder={f.currency === 'KHR' ? '300000' : '75.00'} />
        </Field>
        <Field label={km ? 'វិធីចែក' : 'How to share'}>
          <Select value={f.mode} onChange={(e) => { set('mode')(e); setLines(null); }}
            options={[{ value: 'EQUAL', label: km ? 'ចែកស្មើគ្នា' : 'Equally' }, { value: 'DAYS', label: km ? 'តាមចំនួនថ្ងៃមកធ្វើការ' : 'By days present' }]} />
        </Field>
        {f.mode === 'DAYS' && (
          <div className="grid grid-cols-2 gap-2">
            <Field label={km ? 'ពីថ្ងៃ' : 'From'}><Input type="date" value={f.period_from} onChange={(e) => { set('period_from')(e); setLines(null); }} /></Field>
            <Field label={km ? 'ដល់ថ្ងៃ' : 'To'}><Input type="date" value={f.period_to} onChange={(e) => { set('period_to')(e); setLines(null); }} /></Field>
          </div>
        )}
      </div>
      <div className="mt-3">
        <div className="mb-1.5 flex items-center justify-between text-sm">
          <span className="font-semibold text-slate-600">{km ? `ឱ្យអ្នកណា (${chosen.length}/${members.length})` : `Who gets it (${chosen.length}/${members.length})`}</span>
          <button type="button" className="text-xs font-semibold text-amber-700 hover:underline" onClick={() => { setWho(null); setLines(null); }}>{km ? 'ជ្រើសទាំងអស់' : 'Everyone'}</button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {members.map((m) => {
            const on = chosen.includes(m.employee_id);
            return (
              <button key={m.employee_id} type="button" aria-pressed={on}
                onClick={() => { const next = on ? chosen.filter((x) => x !== m.employee_id) : [...chosen, m.employee_id]; setWho(next.length === members.length ? null : next); setLines(null); }}
                className={cx('inline-flex items-center gap-1.5 rounded-full py-1 pl-1 pr-3 text-xs font-semibold ring-1 transition', on ? 'bg-brand/20 text-navy-900 ring-amber-400' : 'bg-white text-slate-400 ring-slate-200 line-through')}>
                <Avatar name={m.name_en} src={m.photo_url} size={22} />{tr(m)}
              </button>
            );
          })}
        </div>
      </div>
      <div className="mt-3 flex justify-end">
        <Button variant="navy" icon={Calculator} loading={busy && !lines} disabled={!f.total || !chosen.length} onClick={calc}>{km ? 'គណនាចែក' : 'Work out shares'}</Button>
      </div>
      {lines && (
        <div className="mt-4 rounded-2xl ring-1 ring-slate-200">
          <ul className="divide-y divide-slate-100">
            {lines.map((l, i) => (
              <li key={l.employee_id} className="flex items-center gap-3 p-2.5">
                <Avatar name={l.name_en} src={l.photo_url} size={34} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold text-navy-800">{tr(names[l.employee_id] || l)}</div>
                  {l.days_present != null && <div className="text-xs text-slate-400">{km ? `${l.days_present} ថ្ងៃ` : `${l.days_present} days`}</div>}
                </div>
                <Input className="w-32 text-right" inputMode="decimal" value={l.amount}
                  onChange={(e) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))} aria-label={km ? 'ចំនួនលុយ' : 'Amount'} />
              </li>
            ))}
          </ul>
          <div className="flex items-center justify-between border-t border-slate-100 p-3 text-sm">
            <span className="text-slate-500">{km ? 'អាចកែចំនួនម្នាក់ៗបាន — សរុបគណនាឡើងវិញ' : 'You can change each amount — the total follows'}</span>
            <span className="font-bold text-navy-800">{sum ? money(sum.toString(), f.currency) : '—'}</span>
          </div>
        </div>
      )}
      <p className="mt-3 flex items-start gap-1.5 text-xs text-slate-500"><ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
        {km ? 'លុយត្រូវបានអនុម័តដោយគណនេយ្យ ឬអ្នកគ្រប់គ្រង (មិនមែនមេការខ្លួនឯង) មុននឹងប្រគល់។ កំណត់ត្រាមិនអាចលុបបានទេ។'
          : 'An accountant or manager (never the foreman) approves the money before it is handed out. Records are never deleted.'}
      </p>
    </Modal>
  );
}

// ---------------- payout detail: approve / reject / cancel / hand out ----------------
export function PayoutDetail({ id, onClose, onChange }) {
  const { lang, tr } = useI18n();
  const km = lang === 'km';
  const toast = useToast();
  const { user, can } = useAuth();
  const x = useAsync(() => (id ? api.get(`/crews/payouts/${id}`) : Promise.resolve(null)), [id]);
  const [scan, setScan] = useState(false);
  const [busy, setBusy] = useState(null);
  const [ask, setAsk] = useState(null); // 'approve' | 'reject' | 'cancel'
  const [payDate, setPayDate] = useState(''); // the collect date chosen when approving
  const [kq, setKq] = useState(null); // line being paid by KHQR: { line, ref, busy }
  const p = x.data;
  const isForeman = p && user?.employeeId === p.foreman_id;
  const canDecide = p && p.status === 'SUBMITTED' && can('crews', 'approve') && p.created_by !== user?.id && !isForeman;
  const canHand = p && p.status === 'APPROVED' && (isForeman || can('crews', 'edit'));
  const canCancel = p && p.status === 'SUBMITTED' && (p.created_by === user?.id || can('crews', 'edit'));
  const changed = () => { x.reload(); onChange?.(); };

  const hand = async (body) => {
    const r = await api.post(`/crews/payouts/${id}/hand`, body);
    changed();
    return r;
  };
  const tapHand = async (l) => {
    setBusy(l.employee_id);
    try { const r = await hand({ employee_id: l.employee_id }); toast.success(`${tr(r.employee)} · ${money(r.amount, r.currency)}${r.paid ? (km ? ' — ប្រគល់គ្រប់គ្នាហើយ' : ' — everyone paid') : ''}`); }
    catch (e) { toast.error(e.message); } finally { setBusy(null); }
  };
  const onScan = async (text) => {
    try {
      const r = await hand({ payload: text });
      return { ok: true, title: `${tr(r.employee)} · ${money(r.amount, r.currency)}`, message: r.paid ? (km ? 'ប្រគល់គ្រប់គ្នាហើយ ✔' : 'Everyone has been paid ✔') : (km ? `នៅសល់ ${r.left} នាក់` : `${r.left} left`) };
    } catch (e) { return { ok: false, title: km ? 'មិនបានប្រគល់' : 'Not handed out', message: e.message }; }
  };
  const khqrPaid = async () => {
    setKq((s) => ({ ...s, busy: true }));
    try {
      const r = await hand({ employee_id: kq.line.employee_id, method: 'KHQR', ref: kq.ref || undefined });
      toast.success(`${tr(r.employee)} · ${money(r.amount, r.currency)} · KHQR${r.paid ? (km ? ' — បើកគ្រប់គ្នាហើយ' : ' — everyone paid') : ''}`);
      setKq(null);
    } catch (e) { toast.error(e.message); setKq((s) => ({ ...s, busy: false })); }
  };
  const decide = async (kind, note, extra) => {
    try {
      await api.post(`/crews/payouts/${id}/${kind}`, { note: note || null, ...extra });
      toast.success(kind === 'approve' ? (km ? 'បានអនុម័ត' : 'Approved') : kind === 'reject' ? (km ? 'បានបដិសេធ' : 'Rejected') : (km ? 'បានបោះបង់' : 'Cancelled'));
      setAsk(null);
      changed();
    } catch (e) { toast.error(e.message); }
  };

  return (
    <Modal open={!!id} onClose={onClose} size="lg" title={p ? `${p.pay_no} · ${p.crew_name}` : (km ? 'ការបើកលុយ' : 'Payout')}
      footer={p && <>
        {['APPROVED', 'PAID'].includes(p.status) && <Button variant="outline" icon={Printer} onClick={() => window.open(`/crews/payouts/${p.id}/print`, '_blank')}>{km ? 'បោះពុម្ពបញ្ជីចុះហត្ថលេខា' : 'Print signing sheet'}</Button>}
        {canCancel && <Button variant="ghost" icon={Ban} onClick={() => setAsk('cancel')}>{km ? 'បោះបង់សំណើ' : 'Cancel request'}</Button>}
        {canDecide && <Button variant="danger" icon={XCircle} onClick={() => setAsk('reject')}>{km ? 'បដិសេធ' : 'Reject'}</Button>}
        {canDecide && <Button variant="success" icon={CheckCircle2} onClick={() => setAsk('approve')}>{km ? 'អនុម័ត' : 'Approve'}</Button>}
        {canHand && <Button icon={ScanLine} onClick={() => setScan(true)}>{km ? 'ស្កេនកាតប្រគល់លុយ' : 'Scan cards to hand out'}</Button>}
      </>}>
      {x.error ? <ErrorBox error={x.error} onRetry={x.reload} /> : !p ? <Loading rows={4} /> : (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-100">
              <div className="text-xs text-slate-500">{km ? 'សរុប' : 'Total'}</div>
              <div className="text-xl font-extrabold text-navy-800">{money(p.total_amount, p.currency)}</div>
            </div>
            <div className="rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-100">
              <div className="text-xs text-slate-500">{km ? 'ស្ថានភាព' : 'Status'}</div>
              <div className="mt-1"><Badge status={p.status} /></div>
            </div>
            <div className="rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-100">
              <div className="text-xs text-slate-500">{km ? 'បានប្រគល់' : 'Handed out'}</div>
              <div className="text-xl font-extrabold text-navy-800">{p.handed}/{p.lines}</div>
              {Number(p.remaining_amount) > 0 && <div className="text-[11px] font-semibold text-amber-600">{km ? 'នៅសល់ត្រូវបើក ' : 'left to pay '}{money(p.remaining_amount, p.currency)}</div>}
            </div>
          </div>
          <dl className="mb-4 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
            <div><dt className="inline text-slate-500">{km ? 'សម្រាប់៖ ' : 'For: '}</dt><dd className="inline font-semibold text-navy-800">{p.purpose}</dd></div>
            {p.period_from && <div><dt className="inline text-slate-500">{km ? 'រយៈពេល៖ ' : 'Period: '}</dt><dd className="inline">{date(p.period_from, lang)} – {date(p.period_to, lang)}</dd></div>}
            {p.pay_date && <div><dt className="inline text-slate-500">{km ? '📅 ថ្ងៃបើកលុយ៖ ' : '📅 Pay-out date: '}</dt><dd className="inline font-bold text-emerald-700">{date(p.pay_date, lang)}</dd></div>}
            <div><dt className="inline text-slate-500">{km ? 'អ្នកស្នើ៖ ' : 'Asked by: '}</dt><dd className="inline">{p.created_by_name} · {dateTime(p.created_at, lang)}</dd></div>
            {p.decided_by_name && <div><dt className="inline text-slate-500">{p.status === 'CANCELLED' ? (km ? 'បោះបង់ដោយ៖ ' : 'Cancelled by: ') : (km ? 'សម្រេចដោយ៖ ' : 'Decided by: ')}</dt>
              <dd className="inline">{p.decided_by_name} · {dateTime(p.decided_at, lang)}{p.decision_note ? ` — ${p.decision_note}` : ''}</dd></div>}
          </dl>
          {p.status === 'SUBMITTED' && !canDecide && can('crews', 'approve') && (
            <p className="mb-3 rounded-xl bg-amber-50 p-2.5 text-xs text-amber-800 ring-1 ring-amber-200">
              {km ? 'អ្នកមិនអាចអនុម័តសំណើនេះបានទេ ព្រោះអ្នកជាអ្នកស្នើ ឬជាមេការក្រុមនេះ — ត្រូវឱ្យអ្នកផ្សេងអនុម័ត។' : 'You cannot approve this one: you asked for it or lead this crew — someone else must approve it.'}
            </p>
          )}
          {['APPROVED', 'PAID'].includes(p.status) && (
            <div className="mb-3 flex flex-wrap gap-2 text-xs font-semibold">
              <span className="rounded-full bg-green-100 px-3 py-1 text-green-800">✅ {km ? 'បានបើកហើយ' : 'Paid'}: {p.items.filter((l) => l.handed_at).length} {km ? 'នាក់' : ''}</span>
              <span className="rounded-full bg-amber-100 px-3 py-1 text-amber-800">⏳ {km ? 'មិនទាន់បើក' : 'Not paid yet'}: {p.items.filter((l) => !l.handed_at).length} {km ? 'នាក់' : ''}</span>
              <span className="rounded-full bg-red-50 px-3 py-1 text-red-700">KHQR: {p.items.filter((l) => l.hand_method === 'KHQR').length}</span>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-700">💵 {km ? 'សាច់ប្រាក់' : 'Cash'}: {p.items.filter((l) => l.handed_at && l.hand_method !== 'KHQR').length}</span>
            </div>
          )}
          <ul className="divide-y divide-slate-100 rounded-2xl ring-1 ring-slate-200">
            {[...p.items].sort((a, b) => (a.handed_at ? 1 : 0) - (b.handed_at ? 1 : 0)).map((l) => (
              <li key={l.id} className="flex flex-wrap items-center gap-3 p-2.5">
                <Avatar name={l.name_en} src={l.photo_url} size={36} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold text-navy-800">{tr(l)}</div>
                  <div className="text-xs text-slate-400">{l.emp_code}{l.days_present != null ? ` · ${km ? `${l.days_present} ថ្ងៃ` : `${l.days_present} days`}` : ''}</div>
                </div>
                <span className="font-bold text-navy-800">{money(l.amount, p.currency)}</span>
                {l.handed_at
                  ? <Badge tone="green">{km ? 'បានទទួល' : 'Received'} · {dateTime(l.handed_at, lang)} · {l.hand_method === 'KHQR' ? `KHQR${l.pay_ref ? ` #${l.pay_ref}` : ''}` : l.hand_method === 'SCAN' ? (km ? 'សាច់ប្រាក់ · ស្កេនកាត' : 'cash · card scan') : (km ? 'សាច់ប្រាក់' : 'cash')}</Badge>
                  : canHand ? (
                    <span className="flex flex-wrap items-center gap-1.5">
                      {l.khqr && <Button size="sm" icon={QrCode} className="!bg-[#E1232E] !bg-none !text-white" onClick={() => setKq({ line: l, ref: '' })}>KHQR</Button>}
                      {l.khqr_error === 'NO_ID' && <span className="text-[11px] text-slate-400">{km ? 'គ្មាន Bakong ID' : 'no Bakong ID'}</span>}
                      <Button size="sm" variant="outline" icon={HandCoins} loading={busy === l.employee_id} onClick={() => tapHand(l)}>{km ? 'សាច់ប្រាក់' : 'Cash'}</Button>
                    </span>)
                    : <Badge tone="amber" dot={false}>{km ? 'មិនទាន់បើក' : 'Not paid yet'}</Badge>}
              </li>
            ))}
          </ul>
          <Modal open={!!kq} onClose={() => setKq(null)} size="sm" title={km ? 'បើកលុយតាម Bakong KHQR' : 'Pay by Bakong KHQR'}
            footer={<><Button variant="outline" onClick={() => setKq(null)}>{km ? 'បោះបង់' : 'Cancel'}</Button><Button variant="success" icon={CheckCircle2} loading={kq?.busy} onClick={khqrPaid}>{km ? 'បានបើករួចហើយ' : 'I have paid'}</Button></>}>
            {kq && (
              <div className="space-y-3">
                <KhqrCard qr={kq.line.khqr} name={kq.line.name_en} amount={kq.line.amount} currency={p.currency} sub={`${p.pay_no} · ${kq.line.emp_code}`} />
                <p className="text-center text-xs text-slate-500">{km ? 'ស្កេន QR នេះដោយកម្មវិធីធនាគាររបស់អ្នក (Bakong, ABA, ACLEDA…) ហើយបង់ប្រាក់ ទើបចុច «បានបើករួចហើយ»។' : 'Scan this QR with your bank app (Bakong, ABA, ACLEDA…), pay, then press “I have paid”.'}</p>
                <Field label={km ? 'លេខយោងប្រតិបត្តិការ (ពីវិក្កយបត្រធនាគារ)' : 'Transaction reference (from the bank receipt)'}>
                  <Input value={kq.ref} onChange={(e) => setKq((s) => ({ ...s, ref: e.target.value }))} maxLength={64} className="font-mono" placeholder="e.g. 100FT3329…" />
                </Field>
              </div>
            )}
          </Modal>
          <CardQrScanner open={scan} onClose={() => setScan(false)} onScan={onScan} title={km ? 'ស្កេនកាតអ្នកទទួលលុយ' : 'Scan the card of each person paid'}
            hint={km ? 'ស្កេនកាតបុគ្គលិកពេលប្រគល់លុយឱ្យគាត់ផ្ទាល់ដៃ — ជាភស្តុតាងថាគាត់បានទទួល។' : 'Scan each person’s card as you hand them the cash — it is the record that they received it.'} />
          <Modal open={ask === 'approve'} onClose={() => setAsk(null)} size="sm" title={km ? 'អនុម័តការបើកលុយ?' : 'Approve this payout?'}
            footer={<><Button variant="outline" onClick={() => setAsk(null)}>{km ? 'បោះបង់' : 'Cancel'}</Button>
              <Button variant="success" icon={CheckCircle2} onClick={() => decide('approve', null, { pay_date: payDate || null })}>{km ? 'អនុម័ត' : 'Approve'}</Button></>}>
            <div className="space-y-3">
              <p className="text-sm font-semibold text-navy-800">{money(p.total_amount, p.currency)} · {p.lines} {km ? 'នាក់' : 'people'}</p>
              <Field label={km ? '📅 ថ្ងៃបើកលុយ (ប្រាប់មេការ និងកូនក្រុម)' : '📅 Pay-out date (tells the foreman and crew)'}
                hint={km ? 'ប្រព័ន្ធនឹងជូនដំណឹងដល់គ្រប់គ្នាក្នុងបញ្ជីឲ្យមកទទួលលុយ។ ទុកទទេបើមិនទាន់កំណត់ថ្ងៃ។' : 'Everyone on the payout is notified to come and collect. Leave blank if no date yet.'}>
                <Input type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} />
              </Field>
            </div>
          </Modal>
          <ConfirmDialog open={ask === 'reject'} title={km ? 'បដិសេធការបើកលុយ?' : 'Reject this payout?'} confirmLabel={km ? 'បដិសេធ' : 'Reject'} tone="danger" withReason reasonRequired
            onConfirm={(reason) => decide('reject', reason)} onClose={() => setAsk(null)} />
          <ConfirmDialog open={ask === 'cancel'} title={km ? 'បោះបង់សំណើនេះ?' : 'Cancel this request?'} confirmLabel={km ? 'បោះបង់សំណើ' : 'Cancel request'} tone="danger" withReason
            message={km ? 'សំណើនៅតែមានក្នុងប្រវត្តិ ជា «បានបោះបង់»។' : 'It stays in the history as Cancelled.'} onConfirm={(reason) => decide('cancel', reason)} onClose={() => setAsk(null)} />
        </>
      )}
    </Modal>
  );
}

// ---------------- payouts list ----------------
export function CrewPayouts({ data, reload, allowNew = true }) {
  const { lang } = useI18n();
  const km = lang === 'km';
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState(null);
  const { crew, members, payouts } = data;
  return (
    <Card title={km ? 'លុយក្រុម' : 'Crew money'} icon={Banknote}
      subtitle={km ? 'ស្នើ → អនុម័តដោយអ្នកផ្សេង → មេការប្រគល់ម្នាក់ៗ' : 'Ask → someone else approves → the foreman hands it to each person'}
      action={allowNew && crew.status === 'ACTIVE' && <Button icon={Plus} onClick={() => setOpen(true)} disabled={!members.length}>{km ? 'ស្នើបើកលុយ' : 'Ask for money'}</Button>}>
      {!payouts.length ? <Empty icon={Banknote} title={km ? 'មិនទាន់មានការបើកលុយ' : 'No payouts yet'} />
        : (
          <ul className="divide-y divide-slate-100">
            {payouts.map((p) => (
              <li key={p.id}>
                <button onClick={() => setSel(p.id)} className="flex w-full flex-wrap items-center gap-3 rounded-xl p-2.5 text-left hover:bg-slate-50">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-navy-600 to-navy-900 text-brand"><Banknote className="size-5" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-navy-800">{p.purpose}</span>
                    <span className="block truncate text-xs text-slate-400">{p.pay_no} · {date(p.created_at, lang)} · {p.created_by_name}</span>
                  </span>
                  <span className="text-right">
                    <span className="block font-bold text-navy-800">{money(p.total_amount, p.currency)}</span>
                    <span className="block text-[11px] text-slate-400">{km ? `ប្រគល់ ${p.handed}/${p.lines}` : `handed ${p.handed}/${p.lines}`}</span>
                  </span>
                  <Badge status={p.status} />
                </button>
              </li>
            ))}
          </ul>
        )}
      <PayoutDialog open={open} onClose={() => setOpen(false)} crew={crew} members={members} onDone={reload} />
      <PayoutDetail id={sel} onClose={() => setSel(null)} onChange={reload} />
    </Card>
  );
}

/** Small stats row for a crew. */
export function CrewStats({ data }) {
  const { lang } = useI18n();
  const km = lang === 'km';
  const { members, payouts } = data;
  const am = members.filter((m) => m.am_in).length;
  const pm = members.filter((m) => m.pm_in).length;
  const waiting = payouts.filter((p) => p.status === 'SUBMITTED').length;
  const toHand = payouts.filter((p) => p.status === 'APPROVED').length;
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <StatCard icon={Users} label={km ? 'កូនក្រុម' : 'Members'} value={members.length} tone="blue" />
      <StatCard icon={Sunrise} label={km ? 'មកវេនព្រឹក' : 'Here this morning'} value={am} sub={`${km ? 'រសៀល' : 'afternoon'}: ${pm}`} tone="green" />
      <StatCard icon={Clock} label={km ? 'រង់ចាំអនុម័ត' : 'Waiting approval'} value={waiting} tone="amber" />
      <StatCard icon={HandCoins} label={km ? 'ត្រូវប្រគល់លុយ' : 'To hand out'} value={toHand} tone="purple" />
    </div>
  );
}

/** For a crew member: who leads my crew, and money I received through it. */
export function MemberCrewCard({ member_of, received }) {
  const { lang, tr } = useI18n();
  const km = lang === 'km';
  if (!member_of && !received?.length) return null;
  return (
    <Card title={km ? 'ក្រុមរបស់ខ្ញុំ' : 'My crew'} icon={Users}>
      {member_of && (
        <div className="flex items-center gap-3">
          <Avatar name={member_of.foreman_name} src={member_of.foreman_photo} size={44} />
          <div className="min-w-0 flex-1">
            <div className="truncate font-bold text-navy-800">{member_of.name} <span className="text-xs font-semibold text-slate-400">{member_of.code}</span></div>
            <div className="truncate text-sm text-slate-500"><UserRound className="mr-1 inline size-3.5" />{km ? 'មេការ៖ ' : 'Foreman: '}{tr({ name_en: member_of.foreman_name, name_km: member_of.foreman_name_km })}
              {member_of.project_name ? ` · ${member_of.project_name}` : ''}</div>
          </div>
          {member_of.foreman_phone && <a href={`tel:${member_of.foreman_phone.replace(/\s/g, '')}`} className="grid size-10 place-items-center rounded-xl bg-brand/15 text-navy-800" aria-label={km ? 'ទូរស័ព្ទ' : 'Call'}><Phone className="size-4" /></a>}
        </div>
      )}
      {received?.length > 0 && (
        <ul className="mt-3 divide-y divide-slate-100 rounded-xl ring-1 ring-slate-100">
          {received.map((r) => (
            <li key={r.pay_no} className="flex items-center gap-3 p-2.5 text-sm">
              <span className="min-w-0 flex-1"><span className="block truncate font-semibold text-navy-800">{r.purpose}</span>
                <span className="block text-xs text-slate-400">{r.pay_no}{r.days_present != null ? ` · ${r.days_present} ${km ? 'ថ្ងៃ' : 'days'}` : ''}</span></span>
              <span className="font-bold text-navy-800">{money(r.amount, r.currency)}</span>
              {r.handed_at ? <Badge tone="green">{km ? 'បានទទួល' : 'Received'}</Badge> : <Badge tone="amber">{km ? 'នឹងទទួល' : 'Coming'}</Badge>}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

// ---------------- work orders of a crew ----------------
const PRIORITY_BAR = { URGENT: 'bg-red-500', HIGH: 'bg-amber-500', NORMAL: 'bg-navy-500', LOW: 'bg-slate-300' };
export function CrewWorkOrders({ data, reload }) {
  const { lang } = useI18n();
  const km = lang === 'km';
  const toast = useToast();
  const label = useEnum();
  const { user, can } = useAuth();
  const [sel, setSel] = useState(null);
  const [f, setF] = useState({ status: 'IN_PROGRESS', progress: 0, note: '' });
  const [busy, setBusy] = useState(false);
  const list = data.work_orders || [];
  const isForeman = user?.employeeId === data.crew.foreman_id;
  const mayReport = isForeman || can('workorders', 'edit');
  const open = (w) => { setSel(w); setF({ status: w.status === 'OPEN' ? 'IN_PROGRESS' : w.status, progress: Number(w.progress), note: w.foreman_note || '' }); };
  const save = async () => {
    setBusy(true);
    try { await api.post(`/work-orders/${sel.id}/progress`, f); toast.success(km ? 'បានរក្សាទុក' : 'Saved'); setSel(null); reload(); }
    catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const today = todayKH();
  return (
    <Card title={km ? 'ការងារចាត់ឱ្យក្រុម' : 'Work for this crew'} icon={ClipboardList}
      subtitle={km ? 'អ្នកគ្រប់គ្រងចាត់ការងារ — មេការរាយការណ៍វឌ្ឍនភាព' : 'Managers give the work — the foreman reports progress'}>
      {!list.length ? <Empty icon={ClipboardList} title={km ? 'មិនមានការងារបើកទេ' : 'No open work'} />
        : (
          <ul className="space-y-2">
            {list.map((w) => {
              const late = w.due_date && w.due_date < today && !['DONE', 'CANCELLED'].includes(w.status);
              return (
                <li key={w.id}>
                  <button disabled={!mayReport || ['DONE', 'CANCELLED'].includes(w.status)} onClick={() => open(w)}
                    className="relative w-full overflow-hidden rounded-2xl p-3 pl-4 text-left ring-1 ring-slate-200 transition enabled:hover:bg-slate-50 disabled:cursor-default">
                    <span className={cx('absolute inset-y-0 left-0 w-1.5', PRIORITY_BAR[w.priority])} />
                    <div className="flex flex-wrap items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-navy-800">{w.title}</div>
                        <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-slate-500">
                          <span>{w.wo_no}</span>
                          {w.location && <span><MapPin className="mr-0.5 inline size-3" />{w.location}</span>}
                          {w.due_date && <span className={cx(late && 'font-bold text-red-600')}><CalendarDays className="mr-0.5 inline size-3" />{km ? 'ត្រូវរួច ' : 'due '}{date(w.due_date, lang)}{late ? (km ? ' · យឺត' : ' · late') : ''}</span>}
                        </div>
                      </div>
                      <Badge status={w.priority} dot={false} />
                      <Badge status={w.status} />
                    </div>
                    <div className="mt-2 flex items-center gap-2"><Progress value={Number(w.progress)} className="flex-1" tone={w.status === 'DONE' ? 'bg-green-500' : 'bg-brand'} /><span className="w-10 text-right text-xs font-bold text-slate-600">{w.progress}%</span></div>
                    {w.foreman_note && <p className="mt-1.5 text-xs text-slate-500">“{w.foreman_note}”</p>}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      <Modal open={!!sel} onClose={() => setSel(null)} title={sel?.title} size="sm"
        footer={<><Button variant="ghost" onClick={() => setSel(null)}>{km ? 'បោះបង់' : 'Cancel'}</Button><Button loading={busy} onClick={save}>{km ? 'រក្សាទុក' : 'Save'}</Button></>}>
        {sel && (
          <div className="space-y-3">
            {sel.details && <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-600">{sel.details}</p>}
            <div className="grid grid-cols-3 gap-1.5">
              {['OPEN', 'IN_PROGRESS', 'DONE'].map((st) => (
                <button key={st} type="button" onClick={() => setF((x) => ({ ...x, status: st, progress: st === 'DONE' ? 100 : Math.min(x.progress, 99) }))}
                  className={cx('rounded-xl p-2 text-xs font-bold ring-1', f.status === st ? 'bg-brand text-navy-900 ring-amber-400' : 'text-slate-500 ring-slate-200')}>{label(st)}</button>
              ))}
            </div>
            <Field label={km ? `វឌ្ឍនភាព ${f.progress}%` : `Progress ${f.progress}%`}>
              <input type="range" min="0" max={f.status === 'DONE' ? 100 : 99} step="5" value={f.progress} disabled={f.status === 'DONE'} className="w-full accent-amber-500"
                onChange={(e) => setF((x) => ({ ...x, progress: Number(e.target.value) }))} />
            </Field>
            <Field label={km ? 'កំណត់ចំណាំ' : 'Note'}><Textarea value={f.note} maxLength={1000} onChange={(e) => setF((x) => ({ ...x, note: e.target.value }))} placeholder={km ? 'ឧ. បានជីក 360 m — ដីរឹងនៅ Km 10+550' : 'e.g. 360 m dug — hard ground at Km 10+550'} /></Field>
          </div>
        )}
      </Modal>
    </Card>
  );
}

// ---------------- daily site diary ----------------
export const WEATHER = { SUNNY: [Sun, 'text-amber-500'], CLOUDY: [Cloud, 'text-slate-400'], RAIN: [CloudRain, 'text-blue-500'], HEAVY_RAIN: [CloudLightning, 'text-indigo-600'] };
const shiftMonth = (mo, n) => { const [y, m] = mo.split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 + n, 1)); return d.toISOString().slice(0, 7); };

export function CrewDiary({ crew, canWrite }) {
  const { lang } = useI18n();
  const km = lang === 'km';
  const toast = useToast();
  const label = useEnum();
  const { can } = useAuth();
  const [mo, setMo] = useState(todayKH().slice(0, 7));
  const q = useAsync(() => api.get(`/crews/${crew.id}/diary`, { month: mo }), [crew.id, mo]);
  const today = todayKH();
  const [edit, setEdit] = useState(null);
  const [busy, setBusy] = useState(false);
  const startEdit = (day, row) => setEdit({ day, weather: row?.weather || 'SUNNY', work_done: row?.work_done || '', location: row?.location || '', issues: row?.issues || '' });
  const save = async () => {
    setBusy(true);
    try { await api.put(`/crews/${crew.id}/diary/${edit.day}`, { weather: edit.weather, work_done: edit.work_done, location: edit.location || null, issues: edit.issues || null }); toast.success(km ? 'បានរក្សាទុក' : 'Saved'); setEdit(null); q.reload(); }
    catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const rows = q.data?.rows || [];
  const hasToday = rows.some((r) => r.work_date === today);
  const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 864e5).toISOString().slice(0, 10);
  const editableDay = (d) => canWrite && (d >= yesterday || can('crews', 'edit'));
  return (
    <Card title={km ? 'កំណត់ហេតុការដ្ឋានប្រចាំថ្ងៃ' : 'Daily site diary'} icon={NotebookPen}
      subtitle={km ? 'ធ្វើអ្វីខ្លះ នៅណា អាកាសធាតុ បញ្ហា — ចំនួនអ្នកមកធ្វើការយកពីវត្តមាន' : 'What was done, where, the weather and problems — headcount comes from attendance'}
      action={canWrite && !hasToday && mo === today.slice(0, 7) && <Button icon={NotebookPen} onClick={() => startEdit(today)}>{km ? 'សរសេរថ្ងៃនេះ' : 'Write today'}</Button>}>
      <div className="mb-3 flex items-center gap-2">
        <Button size="sm" variant="ghost" icon={ChevronLeft} onClick={() => setMo(shiftMonth(mo, -1))} aria-label={km ? 'ខែមុន' : 'Previous month'} />
        <span className="min-w-32 text-center text-sm font-bold text-navy-800">{monthLabel(mo, lang)}</span>
        <Button size="sm" variant="ghost" icon={ChevronRight} disabled={mo >= today.slice(0, 7)} onClick={() => setMo(shiftMonth(mo, 1))} aria-label={km ? 'ខែបន្ទាប់' : 'Next month'} />
      </div>
      {q.error ? <ErrorBox error={q.error} onRetry={q.reload} /> : !q.data ? <Loading rows={3} />
        : !rows.length ? <Empty icon={NotebookPen} title={km ? 'មិនទាន់មានកំណត់ហេតុក្នុងខែនេះ' : 'No diary pages this month'} />
          : (
            <ol className="relative space-y-3 border-l-2 border-slate-100 pl-5">
              {rows.map((r) => {
                const [Icon, tone] = WEATHER[r.weather] || WEATHER.SUNNY;
                return (
                  <li key={r.id} className="relative">
                    <span className="absolute -left-[31px] top-1 grid size-5 place-items-center rounded-full bg-white ring-2 ring-slate-200"><Icon className={cx('size-3', tone)} /></span>
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <span className="font-bold text-navy-800">{date(r.work_date, lang)}</span>
                      <span className="text-xs text-slate-500">{label(r.weather)} · {km ? `${r.headcount ?? 0} នាក់មកធ្វើការ` : `${r.headcount ?? 0} at work`}</span>
                      {editableDay(r.work_date) && <button className="text-xs font-semibold text-amber-700 hover:underline" onClick={() => startEdit(r.work_date, r)}>{km ? 'កែ' : 'Edit'}</button>}
                    </div>
                    <p className="mt-0.5 whitespace-pre-line text-sm text-slate-700">{r.work_done}</p>
                    {r.location && <p className="text-xs text-slate-500"><MapPin className="mr-0.5 inline size-3" />{r.location}</p>}
                    {r.issues && <p className="mt-1 rounded-lg bg-amber-50 px-2 py-1 text-xs text-amber-800 ring-1 ring-amber-200"><AlertTriangle className="mr-1 inline size-3" />{r.issues}</p>}
                    <p className="mt-0.5 text-[11px] text-slate-400">{r.written_by}</p>
                  </li>
                );
              })}
            </ol>
          )}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit ? `${km ? 'កំណត់ហេតុ' : 'Diary'} · ${date(edit.day, lang)}` : ''}
        footer={<><Button variant="ghost" onClick={() => setEdit(null)}>{km ? 'បោះបង់' : 'Cancel'}</Button><Button loading={busy} disabled={(edit?.work_done || '').trim().length < 3} onClick={save}>{km ? 'រក្សាទុក' : 'Save'}</Button></>}>
        {edit && (
          <div className="space-y-3">
            <div className="grid grid-cols-4 gap-1.5">
              {Object.entries(WEATHER).map(([k, [Icon, tone]]) => (
                <button key={k} type="button" onClick={() => setEdit((x) => ({ ...x, weather: k }))} aria-pressed={edit.weather === k}
                  className={cx('flex flex-col items-center gap-1 rounded-xl p-2 text-[11px] font-bold ring-1', edit.weather === k ? 'bg-brand/20 text-navy-900 ring-amber-400' : 'text-slate-500 ring-slate-200')}>
                  <Icon className={cx('size-5', tone)} />{label(k)}
                </button>
              ))}
            </div>
            <Field label={km ? 'ការងារដែលបានធ្វើ' : 'Work done'} required><Textarea rows={4} value={edit.work_done} maxLength={2000} onChange={(e) => setEdit((x) => ({ ...x, work_done: e.target.value }))} placeholder={km ? 'ឧ. ជីកលូ 120 m; ដឹកដីចេញ 14 ឡាន' : 'e.g. Dug 120 m of drain; 14 truckloads of soil out'} /></Field>
            <Field label={km ? 'ទីតាំង (Km)' : 'Where (chainage)'}><Input value={edit.location} maxLength={200} onChange={(e) => setEdit((x) => ({ ...x, location: e.target.value }))} placeholder="Km 10+430 – 10+550" /></Field>
            <Field label={km ? 'បញ្ហា / ត្រូវការជំនួយ' : 'Problems / help needed'}><Textarea value={edit.issues} maxLength={1000} onChange={(e) => setEdit((x) => ({ ...x, issues: e.target.value }))} /></Field>
          </div>
        )}
      </Modal>
    </Card>
  );
}

// ---------------- monthly attendance sheet ----------------
export function CrewSheet({ crew }) {
  const { lang, tr } = useI18n();
  const km = lang === 'km';
  const [mo, setMo] = useState(todayKH().slice(0, 7));
  const q = useAsync(() => api.get(`/crews/${crew.id}/sheet`, { month: mo }), [crew.id, mo]);
  const d = q.data;
  const mark = (c) => {
    if (!c) return ['', ''];
    if (c.s === 'PRESENT') return [c.half ? '½' : '✓', c.late ? 'bg-amber-100 text-amber-800' : 'bg-green-100 text-green-800'];
    if (c.s === 'LEAVE') return ['L', 'bg-blue-100 text-blue-700'];
    if (c.s === 'ABSENT') return ['✗', 'bg-red-100 text-red-700'];
    if (c.s === 'HOLIDAY') return ['H', 'bg-purple-100 text-purple-700'];
    return ['·', 'text-slate-400'];
  };
  return (
    <Card title={km ? 'តារាងវត្តមានប្រចាំខែ' : 'Monthly attendance sheet'} icon={CalendarDays} className="print-area"
      action={<div className="no-print flex items-center gap-1">
        <Button size="sm" variant="ghost" icon={ChevronLeft} onClick={() => setMo(shiftMonth(mo, -1))} aria-label={km ? 'ខែមុន' : 'Previous month'} />
        <span className="min-w-28 text-center text-sm font-bold text-navy-800">{monthLabel(mo, lang)}</span>
        <Button size="sm" variant="ghost" icon={ChevronRight} disabled={mo >= todayKH().slice(0, 7)} onClick={() => setMo(shiftMonth(mo, 1))} aria-label={km ? 'ខែបន្ទាប់' : 'Next month'} />
        <Button size="sm" variant="outline" icon={Printer} onClick={() => window.print()}>{km ? 'បោះពុម្ព' : 'Print'}</Button>
      </div>}>
      {q.error ? <ErrorBox error={q.error} onRetry={q.reload} /> : !d ? <Loading rows={4} /> : (
        <>
          <div className="mb-2 hidden text-sm font-bold print:block">{crew.code} · {crew.name} · {monthLabel(mo, lang)}</div>
          <div className="overflow-x-auto scroll-thin-light">
            <table className="w-full border-separate border-spacing-0 text-xs">
              <thead>
                <tr>
                  <th className="sticky left-0 z-10 bg-white p-1.5 text-left font-semibold text-slate-500">{km ? 'ឈ្មោះ' : 'Name'}</th>
                  {d.days.map((day) => {
                    const sun = new Date(`${day}T00:00:00Z`).getUTCDay() === 0;
                    return <th key={day} className={cx('min-w-6 p-0.5 text-center font-semibold', sun ? 'text-red-400' : 'text-slate-400', day === d.today && 'rounded-t-md bg-brand/20 text-navy-900')}>{Number(day.slice(8))}</th>;
                  })}
                  <th className="p-1.5 text-right font-semibold text-slate-500">{km ? 'ថ្ងៃ' : 'Days'}</th>
                  <th className="p-1.5 text-right font-semibold text-slate-500">{km ? 'យឺត' : 'Late'}</th>
                </tr>
              </thead>
              <tbody>
                {d.rows.map((r) => (
                  <tr key={r.employee_id}>
                    <td className="sticky left-0 z-10 max-w-40 truncate border-t border-slate-100 bg-white p-1.5 font-semibold text-navy-800">{tr(r)}<div className="text-[10px] font-normal text-slate-400">{r.emp_code}</div></td>
                    {d.days.map((day) => {
                      const out = day < r.joined_on || day > r.left_on;
                      const [txt, cls] = out ? ['', 'bg-slate-50'] : mark(r.cells[day]);
                      return <td key={day} className="border-t border-slate-100 p-0.5 text-center"><span className={cx('grid size-6 place-items-center rounded-md font-bold', cls)}>{txt}</span></td>;
                    })}
                    <td className="border-t border-slate-100 p-1.5 text-right font-extrabold text-navy-800">{r.present}</td>
                    <td className="border-t border-slate-100 p-1.5 text-right font-bold text-amber-700">{r.late || ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex flex-wrap gap-3 text-[11px] text-slate-500">
            {[['✓', 'bg-green-100 text-green-800', km ? 'មក' : 'present'], ['✓', 'bg-amber-100 text-amber-800', km ? 'មកយឺត' : 'late'], ['½', 'bg-green-100 text-green-800', km ? 'កន្លះថ្ងៃ' : 'half day'],
              ['L', 'bg-blue-100 text-blue-700', km ? 'ច្បាប់' : 'leave'], ['✗', 'bg-red-100 text-red-700', km ? 'អវត្តមាន' : 'absent']].map(([a, c, l]) => (
              <span key={l} className="inline-flex items-center gap-1"><span className={cx('grid size-5 place-items-center rounded font-bold', c)}>{a}</span>{l}</span>
            ))}
          </div>
        </>
      )}
    </Card>
  );
}

/** One crew's working area: today (attendance + money), work orders, diary, monthly sheet. */
export function CrewWorkspace({ data, reload, staff = false, children }) {
  const { lang } = useI18n();
  const km = lang === 'km';
  const { user, can } = useAuth();
  const [tab, setTab] = useState('today');
  const openWo = (data.work_orders || []).filter((w) => ['OPEN', 'IN_PROGRESS'].includes(w.status)).length;
  const canWriteDiary = user?.employeeId === data.crew.foreman_id || can('crews', 'edit');
  const tabs = [
    { value: 'today', label: km ? 'ថ្ងៃនេះ' : 'Today', icon: Clock },
    { value: 'work', label: km ? 'ការងារ' : 'Work', icon: ClipboardList, count: openWo || undefined },
    { value: 'diary', label: km ? 'កំណត់ហេតុ' : 'Diary', icon: NotebookPen, count: !data.diary_today && canWriteDiary ? '!' : undefined },
    { value: 'sheet', label: km ? 'តារាងវត្តមាន' : 'Attendance sheet', icon: CalendarDays },
  ];
  if (children) tabs.push({ value: 'people', label: km ? 'កូនក្រុម' : 'Members', icon: Users, count: data.members.length });
  return (
    <div>
      <Tabs tabs={tabs} value={tab} onChange={setTab} />
      {tab === 'today' && (
        <div className="space-y-5">
          <CrewStats data={data} />
          <div className="grid gap-5 xl:grid-cols-2">
            <CrewAttendance data={data} reload={reload} />
            <CrewPayouts data={data} reload={reload} allowNew={!staff || can('crews', 'edit')} />
          </div>
        </div>
      )}
      {tab === 'work' && <CrewWorkOrders data={data} reload={reload} />}
      {tab === 'diary' && <CrewDiary crew={data.crew} canWrite={canWriteDiary} />}
      {tab === 'sheet' && <CrewSheet crew={data.crew} />}
      {tab === 'people' && children}
    </div>
  );
}
