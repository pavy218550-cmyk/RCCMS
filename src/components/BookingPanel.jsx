// Shows the booking on a negotiation thread: agreed price, deposit, the work date the crew must go,
// and the assigned crew/project. Customers pay the deposit by scanning a KHQR; staff create and manage it.
import { useEffect, useState } from 'react';
import { CalendarDays, QrCode, HardHat, CheckCircle2, Receipt, HandCoins, Plus, X } from 'lucide-react';
import { api } from '../lib/api.js';
import { Modal, Button, Field, Input, Select, Badge, cx, useToast } from './ui.jsx';
import { KhqrCard } from './Khqr.jsx';

const money = (a, c) => (c === 'KHR'
  ? `${Math.round(Number(a || 0)).toLocaleString('en-US')} ៛`
  : `$${Number(a || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);

const STATUS = {
  PENDING: { tone: 'amber', en: 'Awaiting deposit', km: 'រង់ចាំកក់ប្រាក់' },
  PAID: { tone: 'emerald', en: 'Deposit paid', km: 'បានកក់ប្រាក់រួច' },
  DONE: { tone: 'sky', en: 'Completed', km: 'បានបញ្ចប់' },
  CANCELLED: { tone: 'slate', en: 'Cancelled', km: 'បានបោះបង់' },
};

export default function BookingPanel({ booking, threadId, canEdit, km, onChanged }) {
  const T = (en, k) => (km ? k : en);
  const toast = useToast();
  const [qr, setQr] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  // Nothing yet, and customers can only wait for staff to set it up.
  if (!booking && !canEdit) return null;

  const showQr = async () => {
    try { setQr(await api.get(`/portal/bookings/${booking.id}/khqr`)); }
    catch (e) { toast.error(e.message || 'Error'); }
  };
  const markPaid = async () => {
    setBusy(true);
    try { const r = await api.post(`/portal/bookings/${booking.id}/paid`); setQr(null); await onChanged?.(r.booking); toast.success(T('Deposit recorded', 'បានកត់ត្រាការកក់')); }
    catch (e) { toast.error(e.message || 'Error'); } finally { setBusy(false); }
  };
  const setStatus = async (status) => {
    setBusy(true);
    try { await api.patch(`/portal/bookings/${booking.id}`, { status }); await onChanged?.(); }
    catch (e) { toast.error(e.message || 'Error'); } finally { setBusy(false); }
  };

  if (!booking) {
    return (
      <>
        <div className="mx-4 mt-3 flex items-center justify-between gap-2 rounded-2xl border border-dashed border-amber-300 bg-amber-50/60 px-4 py-2.5">
          <span className="text-sm font-semibold text-amber-800">{T('Price agreed? Create a booking with a deposit & work date.', 'ចរចាតម្លៃរួច? បង្កើតការកក់ដាក់ប្រាក់ និងថ្ងៃធ្វើការ។')}</span>
          <Button size="sm" icon={Plus} onClick={() => setFormOpen(true)}>{T('Booking', 'កក់')}</Button>
        </div>
        <BookingForm open={formOpen} onClose={() => setFormOpen(false)} threadId={threadId} km={km} onDone={onChanged} />
      </>
    );
  }

  const st = STATUS[booking.status] || STATUS.PENDING;
  const paid = booking.deposit_paid;
  return (
    <div className="mx-4 mt-3 overflow-hidden rounded-2xl border border-slate-200 bg-gradient-to-br from-white to-amber-50/50 shadow-sm">
      <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-2.5">
        <span className="grid size-8 place-items-center rounded-lg bg-amber-100 text-amber-600"><Receipt className="size-4" /></span>
        <b className="text-sm font-extrabold text-navy-800">{T('Booking', 'ការកក់ប្រាក់')}</b>
        <Badge tone={st.tone} className="ml-auto">{km ? st.km : st.en}</Badge>
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-3 px-4 py-3 sm:grid-cols-4">
        <Info icon={HandCoins} label={T('Agreed', 'តម្លៃព្រម')} value={money(booking.agreed_amount, booking.currency)} />
        <Info icon={QrCode} label={T('Deposit', 'កក់ប្រាក់')} value={money(booking.deposit_amount, booking.currency)} strong />
        <Info icon={CalendarDays} label={T('Go-date', 'ថ្ងៃទៅធ្វើ')} value={booking.work_date} />
        <Info icon={HardHat} label={T('Crew', 'ក្រុម')} value={booking.crew_name || T('— not set —', '— មិនទាន់ —')} sub={booking.project_name} />
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 bg-white/60 px-4 py-2.5">
        {paid ? (
          <span className="inline-flex items-center gap-1.5 text-sm font-bold text-emerald-600"><CheckCircle2 className="size-4" />{T('Deposit paid', 'បានកក់ប្រាក់រួចរាល់')}</span>
        ) : booking.status !== 'CANCELLED' && booking.status !== 'DONE' ? (
          <Button size="sm" icon={QrCode} onClick={showQr}>{canEdit ? T('Show deposit QR', 'បង្ហាញ QR កក់') : T('Pay the deposit (QR)', 'បង់ប្រាក់កក់ (QR)')}</Button>
        ) : null}
        {canEdit && booking.status === 'PAID' && <Button size="sm" variant="outline" onClick={() => setStatus('DONE')} loading={busy}>{T('Mark done', 'បញ្ចប់')}</Button>}
        {canEdit && (booking.status === 'PENDING' || booking.status === 'PAID') && <Button size="sm" variant="ghost" className="!text-rose-600" onClick={() => setStatus('CANCELLED')} loading={busy}>{T('Cancel', 'បោះបង់')}</Button>}
      </div>

      <Modal open={!!qr} onClose={() => setQr(null)} title={T('Deposit payment', 'ការបង់ប្រាក់កក់')}>
        {qr && (
          <div className="flex flex-col items-center">
            <KhqrCard qr={qr.qr} name={qr.name} amount={qr.amount} currency={qr.currency} sub={T('Deposit for your booking', 'ប្រាក់កក់សម្រាប់ការកក់របស់អ្នក')} />
            <p className="mt-3 text-center text-sm text-slate-500">
              {km ? 'ស្កេនកូដ KHQR នេះដោយកម្មវិធីធនាគារ (ABA, ACLEDA…) ចំនួនទឹកប្រាក់បំពេញស្រាប់។' : 'Scan this KHQR with any bank app (ABA, ACLEDA…). The amount is filled in for you.'}
            </p>
            {!qr.paid && (
              <Button icon={CheckCircle2} className="mt-4 w-full" onClick={markPaid} loading={busy}>
                {canEdit ? T('Mark as paid', 'សម្គាល់ថាបានបង់') : T("I've paid", 'ខ្ញុំបានបង់រួច')}
              </Button>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

function Info({ icon: Icon, label, value, sub, strong }) {
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-slate-400"><Icon className="size-3" />{label}</div>
      <div className={cx('mt-0.5 truncate', strong ? 'text-base font-extrabold text-amber-600' : 'text-sm font-bold text-navy-800')}>{value}</div>
      {sub && <div className="truncate text-[11px] text-slate-400">{sub}</div>}
    </div>
  );
}

function BookingForm({ open, onClose, threadId, km, onDone }) {
  const T = (en, k) => (km ? k : en);
  const toast = useToast();
  const today = new Date().toISOString().slice(0, 10);
  const [f, setF] = useState({ agreed_amount: '', deposit_amount: '', currency: 'USD', work_date: '', project_id: '', crew_id: '' });
  const [opts, setOpts] = useState({ crews: [], projects: [] });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));

  useEffect(() => { if (open) api.get('/portal/booking-options').then(setOpts).catch(() => {}); }, [open]);
  // Picking a crew pre-fills its project.
  const pickCrew = (e) => {
    const crew_id = e.target.value;
    const c = opts.crews.find((x) => x.id === crew_id);
    setF((s) => ({ ...s, crew_id, project_id: c?.project_id || s.project_id }));
  };

  const submit = async () => {
    if (!f.agreed_amount || !f.work_date) { toast.error(T('Enter the amount and the work date', 'បំពេញទឹកប្រាក់ និងថ្ងៃធ្វើការ')); return; }
    setBusy(true);
    try {
      const r = await api.post(`/portal/threads/${threadId}/booking`, {
        agreed_amount: Number(f.agreed_amount), deposit_amount: Number(f.deposit_amount || 0), currency: f.currency,
        work_date: f.work_date, project_id: f.project_id || null, crew_id: f.crew_id || null,
      });
      onClose(); await onDone?.(r.booking); toast.success(T('Booking created', 'បានបង្កើតការកក់'));
    } catch (e) { toast.error(e.message || 'Error'); } finally { setBusy(false); }
  };

  return (
    <Modal open={open} onClose={() => !busy && onClose()} title={T('New booking', 'ការកក់ថ្មី')}
      footer={<><Button variant="ghost" onClick={onClose} disabled={busy}>{T('Cancel', 'បោះបង់')}</Button><Button onClick={submit} loading={busy} icon={Receipt}>{T('Create', 'បង្កើត')}</Button></>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label={T('Agreed amount', 'តម្លៃព្រមព្រៀង')} required><Input type="number" min="0" value={f.agreed_amount} onChange={set('agreed_amount')} /></Field>
        <Field label={T('Deposit', 'ប្រាក់កក់')}><Input type="number" min="0" value={f.deposit_amount} onChange={set('deposit_amount')} /></Field>
        <Field label={T('Currency', 'រូបិយប័ណ្ណ')}><Select value={f.currency} onChange={set('currency')} options={[{ value: 'USD', label: 'USD $' }, { value: 'KHR', label: 'KHR ៛' }]} /></Field>
        <Field label={T('Work date', 'ថ្ងៃទៅធ្វើ')} required><Input type="date" min={today} value={f.work_date} onChange={set('work_date')} /></Field>
        <Field label={T('Crew to send', 'ក្រុមត្រូវទៅ')} className="col-span-2">
          <Select value={f.crew_id} onChange={pickCrew} placeholder={T('— choose a crew —', '— ជ្រើសក្រុម —')}
            options={opts.crews.map((c) => ({ value: c.id, label: `${c.code} · ${c.name}` }))} />
        </Field>
        <Field label={T('Project', 'គម្រោង')} className="col-span-2">
          <Select value={f.project_id} onChange={set('project_id')} placeholder={T('— optional —', '— ស្រេចចិត្ត —')}
            options={opts.projects.map((p) => ({ value: p.id, label: `${p.code} · ${km ? (p.name_km || p.name) : p.name}` }))} />
        </Field>
      </div>
    </Modal>
  );
}
