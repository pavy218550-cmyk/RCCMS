import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { CalendarRange, CheckCircle2, FileHeart, Info, Palmtree, Stethoscope, Baby, Wallet, Sun, Sunrise, Sunset, Send } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { todayKH } from '../lib/format.js';
import { empOpts } from '../lib/options.js';
import { Button, ErrorBox, Field, Input, Modal, Select, Textarea, cx, useToast } from './ui.jsx';

export const LEAVE_ICON = { ANNUAL: Palmtree, SICK: Stethoscope, SPECIAL: FileHeart, MATERNITY: Baby, UNPAID: Wallet };

/** Working days Monday–Saturday, same rule as the server. */
export function countDays(start, end, half) {
  if (!start || !end || end < start) return 0;
  let n = 0;
  for (let d = new Date(`${start}T00:00:00Z`); d <= new Date(`${end}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)) if (d.getUTCDay() !== 0) n++;
  return half !== 'N' ? (n ? 0.5 : 0) : n;
}

/** Leave balance cards: one per leave type with a ring showing what is left. */
export function BalanceCards({ balance, km, selected, onSelect, compact = false }) {
  return (
    <div className={cx('grid gap-2', compact ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5')}>
      {(balance || []).map((b) => {
        const Icon = LEAVE_ICON[b.code] || CalendarRange;
        const pct = b.entitled ? Math.min(100, ((b.used + b.pending) / b.entitled) * 100) : 0;
        const active = selected === b.code;
        const El = onSelect ? 'button' : 'div';
        return (
          <El key={b.code} type={onSelect ? 'button' : undefined} onClick={onSelect ? () => onSelect(b.code) : undefined}
            className={cx('relative overflow-hidden rounded-2xl border bg-white p-3 text-left transition', onSelect && 'hover:-translate-y-0.5 hover:shadow-md',
              active ? 'border-transparent shadow-lg ring-2' : 'border-slate-200')}
            style={active ? { '--tw-ring-color': b.color } : undefined}>
            <span className="absolute inset-x-0 top-0 h-1" style={{ background: b.color }} />
            <div className="flex items-start justify-between gap-2">
              <span className="grid size-9 place-items-center rounded-xl text-white shadow-sm" style={{ background: b.color }}><Icon className="size-[18px]" /></span>
              {active && <CheckCircle2 className="size-5" style={{ color: b.color }} />}
            </div>
            <div className="mt-2 line-clamp-1 text-[13px] font-bold text-navy-800">{km ? b.name_km : b.name_en}</div>
            {b.entitled != null ? (
              <>
                <div className="mt-0.5 text-xs text-slate-500">
                  <b className="text-base text-navy-800">{b.remaining}</b> / {b.entitled} {km ? 'ថ្ងៃនៅសល់' : 'days left'}
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                  <motion.div className="h-full rounded-full" style={{ background: b.color }} initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.8 }} />
                </div>
                {b.pending > 0 && <div className="mt-1 text-[10px] font-semibold text-amber-600">{km ? `រង់ចាំ ${b.pending} ថ្ងៃ` : `${b.pending} d pending`}</div>}
              </>
            ) : <div className="mt-0.5 text-xs text-slate-500">{km ? 'គ្មានកំណត់ · មិនបើកប្រាក់' : 'No limit · unpaid'}{b.used ? ` · ${b.used} ${km ? 'ថ្ងៃ' : 'd'}` : ''}</div>}
          </El>
        );
      })}
    </div>
  );
}

/**
 * Request form. `self` = the signed-in employee asks for themselves (POST /me/leave);
 * otherwise HR enters a request for any employee (POST /leave).
 */
export default function LeaveForm({ open, onClose, onSaved, self = false, balance: selfBalance }) {
  const { lookups } = useAuth();
  const { lang } = useI18n();
  const km = lang === 'km';
  const toast = useToast();
  const blank = () => ({ employee_id: '', leave_type: 'ANNUAL', start_date: todayKH(), end_date: todayKH(), half_day: 'N', reason: '', contact_phone: '' });
  const [f, setF] = useState(blank);
  const [balance, setBalance] = useState(selfBalance || null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  useEffect(() => { if (open) { setF(blank()); setError(null); setBalance(selfBalance || null); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (self || !f.employee_id) return;
    api.get('/leave/balance', { employee_id: f.employee_id, year: f.start_date.slice(0, 4) }).then(setBalance).catch(() => setBalance(null));
  }, [self, f.employee_id, f.start_date]);

  const days = useMemo(() => countDays(f.start_date, f.half_day === 'N' ? f.end_date : f.start_date, f.half_day), [f]);
  const bal = balance?.find((b) => b.code === f.leave_type);
  const over = bal?.remaining != null && days > bal.remaining;
  const set = (k) => (e) => setF((s) => {
    const v = e?.target ? e.target.value : e;
    const n = { ...s, [k]: v };
    if (k === 'start_date' && n.end_date < v) n.end_date = v;
    if (k === 'half_day' && v !== 'N') n.end_date = n.start_date;
    return n;
  });

  const submit = async () => {
    setBusy(true); setError(null);
    try {
      const body = { ...f, end_date: f.half_day === 'N' ? f.end_date : f.start_date };
      const r = self ? await api.post('/me/leave', body) : await api.post('/leave', body);
      toast.success(km ? `បានផ្ញើសំណើ ${r.leave_no} — រង់ចាំការអនុម័ត` : `Request ${r.leave_no} sent — waiting for approval`);
      onSaved?.(); onClose();
    } catch (e) { setError(e); } finally { setBusy(false); }
  };

  const halfOpts = [['N', Sun, km ? 'ពេញថ្ងៃ' : 'Full day(s)'], ['AM', Sunrise, km ? 'ពាក់កណ្តាលថ្ងៃ (ព្រឹក)' : 'Half day – morning'], ['PM', Sunset, km ? 'ពាក់កណ្តាលថ្ងៃ (រសៀល)' : 'Half day – afternoon']];
  return (
    <Modal open={open} onClose={onClose} size="lg" title={km ? 'ស្នើសុំច្បាប់ឈប់សម្រាក' : 'Request leave'}
      footer={<>
        <Button variant="outline" onClick={onClose}>{km ? 'បោះបង់' : 'Cancel'}</Button>
        <Button icon={Send} loading={busy} disabled={!days || over || (!self && !f.employee_id) || (self && !f.reason.trim())} onClick={submit}>{km ? 'ផ្ញើសំណើ' : 'Send request'}</Button>
      </>}>
      <div className="space-y-5">
        {error && <ErrorBox error={error} />}
        {!self && (
          <Field label={km ? 'បុគ្គលិក' : 'Employee'} required>
            <Select value={f.employee_id} placeholder={km ? '— ជ្រើសបុគ្គលិក —' : '— Choose an employee —'} onChange={set('employee_id')} options={empOpts(lookups || {})} />
          </Field>
        )}
        <div>
          <div className="mb-2 text-xs font-semibold text-slate-600">{km ? 'ប្រភេទច្បាប់' : 'Leave type'}</div>
          {balance ? <BalanceCards balance={balance} km={km} selected={f.leave_type} onSelect={set('leave_type')} />
            : <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-500">{km ? 'ជ្រើសបុគ្គលិក ដើម្បីមើលចំនួនថ្ងៃនៅសល់' : 'Choose an employee to see the remaining days'}</p>}
          {bal?.needs_document === 'Y' && (
            <p className="mt-2 flex items-center gap-2 rounded-xl bg-blue-50 px-3 py-2 text-xs text-blue-800"><Info className="size-4 shrink-0" />
              {km ? 'សូមភ្ជាប់វិញ្ញាបនបត្រពេទ្យ ឬឯកសារពាក់ព័ន្ធ ទៅ HR (ថតដាក់ក្នុងឃ្លាំងឯកសារ)។' : 'Please hand a medical certificate or supporting document to HR (photograph it into the document vault).'}</p>
          )}
        </div>
        <div className="grid gap-2 sm:grid-cols-3">
          {halfOpts.map(([v, Icon, l]) => (
            <button key={v} type="button" onClick={() => set('half_day')(v)}
              className={cx('flex items-center gap-2 rounded-xl border-2 px-3 py-2.5 text-left text-sm font-semibold transition', f.half_day === v ? 'border-brand bg-brand-light text-navy-800' : 'border-slate-200 text-slate-600 hover:border-slate-300')}>
              <Icon className={cx('size-5', f.half_day === v ? 'text-brand-dark' : 'text-slate-400')} />{l}
            </button>
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={km ? 'ចាប់ពីថ្ងៃ' : 'From'} required><Input type="date" value={f.start_date} onChange={set('start_date')} /></Field>
          <Field label={km ? 'ដល់ថ្ងៃ' : 'To'} required><Input type="date" value={f.half_day === 'N' ? f.end_date : f.start_date} min={f.start_date} disabled={f.half_day !== 'N'} onChange={set('end_date')} /></Field>
        </div>
        <div className={cx('flex items-center gap-3 rounded-2xl p-4', over ? 'bg-red-50 text-red-800 ring-1 ring-red-200' : 'bg-navy-800 text-white')}>
          <CalendarRange className={cx('size-8 shrink-0', over ? 'text-red-500' : 'text-brand')} />
          <div className="flex-1">
            <div className="text-2xl font-black tabular-nums">{days} <span className="text-sm font-semibold">{km ? 'ថ្ងៃធ្វើការ' : 'working day(s)'}</span></div>
            <div className={cx('text-xs', over ? 'text-red-700' : 'text-slate-300')}>
              {over ? (km ? `លើសចំនួនថ្ងៃនៅសល់ (${bal.remaining} ថ្ងៃ)` : `More than the ${bal.remaining} day(s) left`)
                : (km ? 'ថ្ងៃអាទិត្យមិនរាប់ · ការអនុម័តនឹងកត់ “ច្បាប់” ក្នុងវត្តមានដោយស្វ័យប្រវត្តិ' : 'Sundays are not counted · approval marks these days as Leave in attendance')}
            </div>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label={km ? 'មូលហេតុ' : 'Reason'} required={self} className="sm:col-span-2">
            <Textarea rows={2} value={f.reason} maxLength={500} onChange={set('reason')} placeholder={km ? 'ឧ. ចូលរួមពិធីមង្គលការ…' : 'e.g. family wedding…'} />
          </Field>
          <Field label={km ? 'លេខទូរស័ព្ទពេលឈប់' : 'Phone while away'}><Input value={f.contact_phone} maxLength={30} onChange={set('contact_phone')} placeholder="012 345 678" /></Field>
        </div>
      </div>
    </Modal>
  );
}
