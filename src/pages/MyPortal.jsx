import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { BadgeCheck, QrCode, CalendarCheck, Wallet, HandCoins, FileText, MapPin, Clock, LogIn, LogOut, ChevronRight, Send, IdCard, Palmtree, Sunrise, Sunset } from 'lucide-react';
import { api } from '../lib/api.js';
import { useI18n } from '../lib/i18n.jsx';
import { useAuth } from '../lib/auth.jsx';
import { D, date, money, monthLabel, time, todayKH, thisMonth } from '../lib/format.js';
import { Avatar, Badge, Button, Card, Empty, ErrorBox, Field, Input, Loading, Modal, Progress, Textarea, ConfirmDialog, useAsync, useToast } from '../components/ui.jsx';
import { projectCover } from './Projects.jsx';
import { BrandQR } from '../components/brand.jsx';
import LeaveForm, { BalanceCards } from '../components/LeaveForm.jsx';
import MyVehicle from '../components/MyVehicle.jsx';
import MyCrewCard from '../components/MyCrewCard.jsx';
import { NoticeBoard } from '../components/SiteWidgets.jsx';
import { SafetyStrip, ReportIncident } from './Safety.jsx';
import { EmployeeScene } from '../components/WorkCard.jsx';
import TelegramLink from '../components/TelegramLink.jsx';
import UserTelegramLink from '../components/UserTelegramLink.jsx';
import { Arrange } from '../components/Arrange.jsx';
import { LoanStageBadge, LoanSteps } from '../components/LoanStage.jsx';
import MyLoanQr from '../components/MyLoanQr.jsx';

export default function MyPortal() {
  const { t, lang } = useI18n();
  const km = lang === 'km';
  const navigate = useNavigate();
  const { user } = useAuth();
  const toast = useToast();
  const me = useAsync(() => api.get('/me'), []);
  const slips = useAsync(() => api.get('/payroll/my'), []);
  const [req, setReq] = useState(null);
  // "Your salary has been paid" — pops once for every payment this person has not seen yet.
  const [paidPop, setPaidPop] = useState(null);
  useEffect(() => {
    const rows = slips.data?.rows || [];
    let seen = [];
    try { seen = JSON.parse(localStorage.getItem('rccms.paidSeen') || '[]'); } catch { /* fresh */ }
    const fresh = rows.find((x) => x.payment_status === 'PAID' && x.paid_at && !seen.includes(x.id) && Date.now() - new Date(x.paid_at).getTime() < 45 * 864e5);
    if (fresh) setPaidPop(fresh);
  }, [slips.data]);
  const closePaid = () => {
    try { const seen = JSON.parse(localStorage.getItem('rccms.paidSeen') || '[]'); localStorage.setItem('rccms.paidSeen', JSON.stringify([...seen, paidPop.id].slice(-24))); } catch { /* ignore */ }
    setPaidPop(null);
  };
  const [showQr, setShowQr] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [report, setReport] = useState(false);
  const [withdraw, setWithdraw] = useState(null);

  if (me.loading && !me.data) return <Loading rows={8} />;
  if (me.error) return <ErrorBox error={me.error} onRetry={me.reload} />;
  const d = me.data;
  if (!d.employee) return <Card><Empty icon={IdCard} title={km ? 'គណនីនេះមិនទាន់ភ្ជាប់ជាមួយបុគ្គលិក' : 'This login is not linked to an employee record'} hint={km ? 'សូមទាក់ទងផ្នែកធនធានមនុស្ស' : 'Ask HR to link your account.'} /></Card>;
  const e = d.employee;
  // Site sessions record a morning and an afternoon scan; older days use check-in / check-out.
  const halfMode = !!(d.today?.am_in || d.today?.pm_in);
  const todayStatus = halfMode ? (d.today.am_in && d.today.pm_in ? 'done' : 'in') : !d.today?.check_in ? 'none' : !d.today.check_out ? 'in' : 'done';

  const submitReq = async () => {
    try {
      await api.post('/me/loan-request', { principal: Number(req.principal), monthly_deduction: Number(req.monthly_deduction), reason: req.reason || null });
      toast.success(km ? 'បានផ្ញើសំណើ — រង់ចាំការអនុម័ត' : 'Request sent — awaiting approval'); setReq(null); me.reload();
    } catch (err) { setReq((s) => ({ ...s, error: err })); }
  };

  // Each person can move, resize or hide these boxes, on computer and phone separately (components/Arrange.jsx).
  const boxes = [
    { key: 'scene', en: 'Me at work', km: 'ខ្ញុំ និងការងាររបស់ខ្ញុំ', size: 'full', node: <EmployeeScene e={e} title={km ? 'ខ្ញុំ និងការងាររបស់ខ្ញុំ' : 'Me at work'} /> },
    { key: 'telegram', en: 'Telegram', km: 'Telegram', size: 'full', node: user?.employeeId ? <TelegramLink /> : <UserTelegramLink /> },
    { key: 'letter', en: 'Registration letter', km: 'លិខិតចុះឈ្មោះ', size: 'full', node: (
      <button type="button" onClick={() => navigate('/my/letter')}
        className="flex w-full items-center gap-3 rounded-2xl bg-white px-4 py-3 text-left shadow-sm ring-1 ring-slate-200 transition hover:ring-brand dark:bg-slate-900">
        <span className="grid size-10 place-items-center rounded-xl bg-navy-800 text-brand"><FileText className="size-5" /></span>
        <span className="flex-1"><span className="block font-semibold">{km ? 'លិខិតបញ្ជាក់ការចុះឈ្មោះចូលបម្រើការងារ' : 'Employment registration letter'}</span>
          <span className="text-xs text-slate-500">{km ? 'មើល ចុះហត្ថលេខា និងបោះពុម្ព' : 'View, sign and print'}</span></span>
        <ChevronRight className="size-5 text-slate-400" />
      </button>
) },
    { key: 'today', en: 'Today\'s attendance', km: 'វត្តមានថ្ងៃនេះ', size: 'twothirds', node: (
        <Card className="h-full">
          <div className="flex flex-wrap items-center gap-4">
            <div className={`grid size-16 place-items-center rounded-2xl text-white shadow-lg ${todayStatus === 'none' ? 'bg-gradient-to-br from-amber-300 to-brand !text-navy-900' : todayStatus === 'in' ? 'bg-gradient-to-br from-navy-600 to-navy-900 !text-brand' : 'bg-gradient-to-br from-green-500 to-emerald-600'}`}>
              {halfMode ? (d.today.am_in && !d.today.pm_in ? <Sunset className="size-7" /> : <Sunrise className="size-7" />) : todayStatus === 'in' ? <LogOut className="size-7" /> : <LogIn className="size-7" />}
            </div>
            <div className="min-w-[12rem] flex-1">
              <div className="text-xs font-semibold uppercase text-slate-500">{t('todayAttendance')} · {date(todayKH(), lang)}</div>
              <div className="text-lg font-bold text-navy-800">
                {halfMode ? <span className="flex flex-wrap gap-2 text-base">
                  {[[d.today.am_in, d.today.am_late, km ? 'ព្រឹក' : 'Morning'], [d.today.pm_in, d.today.pm_late, km ? 'រសៀល' : 'Afternoon']].map(([at, late, l]) => (
                    <span key={l} className={`rounded-full px-3 py-0.5 font-bold ${at ? (late === 'Y' ? 'bg-amber-100 text-amber-800' : 'bg-green-100 text-green-800') : 'bg-slate-100 text-slate-400'}`}>{l} {at ? time(at) : '—'}</span>
                  ))}</span>
                : todayStatus === 'none' ? (km ? 'មិនទាន់ចូលធ្វើការ' : 'Not checked in yet') : todayStatus === 'in' ? `${t('checkIn')} ${time(d.today.check_in)}` : `${time(d.today.check_in)} → ${time(d.today.check_out)} · ${d.today.work_hours} h`}
              </div>
              {d.today?.is_late === 'Y' && <Badge tone="amber">{t('late')}</Badge>}
            </div>
            {todayStatus !== 'done' && <Button size="lg" className="w-full sm:w-auto" icon={QrCode} onClick={() => navigate('/qr')}>{todayStatus === 'none' ? t('scanToCheckIn') : halfMode ? (d.today.am_in ? (km ? 'ស្កេនវេនរសៀល' : 'Scan for the afternoon') : (km ? 'ស្កេនវេនព្រឹក' : 'Scan for the morning')) : (km ? 'ស្កេនដើម្បីចេញ' : 'Scan to check out')}</Button>}
          </div>
          <div className="mt-5 grid grid-cols-4 gap-2 border-t border-slate-100 pt-4 text-center">
            {[[t('present'), d.month.present, 'text-green-600'], [t('absent'), d.month.absent, 'text-red-600'], [t('late'), d.month.late, 'text-amber-600'], [t('hours'), Number(d.month.hours).toFixed(0), 'text-navy-800']].map(([l, v, c]) => (
              <div key={l}><div className={`text-2xl font-extrabold ${c}`}>{v}</div><div className="text-[11px] text-slate-500">{l} · {monthLabel(thisMonth(), lang, true)}</div></div>
            ))}
          </div>
        </Card>
) },
    { key: 'lastPay', en: 'Last salary', km: 'ប្រាក់ខែចុងក្រោយ', size: 'third', node: (
        <Card className="h-full">
          <div className="text-xs font-semibold uppercase text-slate-500">{t('netSalaryLast')}</div>
          {d.lastPay ? <>
            <div className="mt-1 text-3xl font-extrabold text-green-700">{money(d.lastPay.net_salary, d.lastPay.currency)}</div>
            <div className="text-xs text-slate-500">{monthLabel(d.lastPay.period_month, lang)} · <Badge status={d.lastPay.payment_status} /></div>
            <Button className="mt-4 w-full" variant="outline" icon={FileText} onClick={() => navigate(`/payslip/${d.lastPay.id}`)}>{t('payslip')}</Button>
          </> : <p className="mt-3 text-sm text-slate-400">{t('noData')}</p>}
        </Card>
) },
    { key: 'project', en: 'My project', km: 'គម្រោងរបស់ខ្ញុំ', size: 'full', node: (d.project && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="relative overflow-hidden rounded-2xl shadow">
          <img src={projectCover(d.project)} alt="" className="h-36 w-full object-cover" />
          <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-r from-navy-950/90 to-navy-900/30 p-5 text-white">
            <div className="text-xs text-amber-300">{t('currentProject')} · {d.project.site_role}</div>
            <div className="text-lg font-bold">{km && d.project.name_km ? d.project.name_km : d.project.name}</div>
            <div className="flex items-center gap-1 text-xs text-slate-300"><MapPin className="size-3" />{d.project.location}</div>
            <Progress value={Number(d.project.progress)} className="mt-2 max-w-sm bg-white/20" /><span className="text-xs">{Number(d.project.progress)}%</span>
          </div>
        </motion.div>
      )) },
    { key: 'notices', en: 'Notice board', km: 'សេចក្តីជូនដំណឹង', size: 'full', node: <NoticeBoard max={3} /> },
    { key: 'crew', en: 'My crew', km: 'ក្រុមរបស់ខ្ញុំ', size: 'full', node: <MyCrewCard /> },
    { key: 'vehicle', en: 'My machine', km: 'គ្រឿងចក្ររបស់ខ្ញុំ', size: 'full', node: <MyVehicle /> },
    { key: 'safety', en: 'Safety', km: 'សុវត្ថិភាព', size: 'full', node: <SafetyStrip compact onReport={() => setReport(true)} /> },
    { key: 'payslips', en: 'My payslips', km: 'វិក្កយបត្រប្រាក់ខែ', size: 'half', node: (
        <Card title={t('myPayslips')} icon={Wallet}>
          {slips.loading ? <Loading rows={3} /> : !slips.data?.rows.length ? <p className="py-6 text-center text-sm text-slate-400">{t('noData')}</p> : (
            <ul className="divide-y divide-slate-100">
              {slips.data.rows.map((s) => (
                <li key={s.id}><button onClick={() => navigate(`/payslip/${s.id}`)} className="flex w-full items-center gap-3 py-3 text-left hover:bg-slate-50">
                  <div className="grid size-10 place-items-center rounded-xl bg-green-50 text-green-600"><FileText className="size-5" /></div>
                  <div className="flex-1"><div className="font-semibold text-slate-800">{monthLabel(s.period_month, lang)}</div><div className="text-xs text-slate-500">{s.payslip_no}</div></div>
                  <div className="text-right"><div className="font-bold text-green-700">{money(s.net_salary, s.currency)}</div><Badge status={s.payment_status} />
                    {s.payment_status === 'PAID' && s.payment_method && <div className="mt-0.5 text-[10px] text-slate-400">{s.payment_method === 'KHQR' ? 'Bakong KHQR' : s.payment_method}{s.payment_date ? ` · ${date(s.payment_date, lang)}` : ''}</div>}</div>
                  <ChevronRight className="size-4 text-slate-300" />
                </button></li>
              ))}
            </ul>
          )}
        </Card>
) },
    { key: 'loans', en: 'My loans', km: 'ប្រាក់ខ្ចីរបស់ខ្ញុំ', size: 'half', node: (
        <Card title={t('myLoans')} icon={HandCoins} action={<Button size="sm" icon={Send} onClick={() => setReq({ principal: '', monthly_deduction: '', reason: '' })}>{t('requestAdvance')}</Button>}>
          {!d.loans.length ? <p className="py-6 text-center text-sm text-slate-400">{t('noData')}</p> : (
            <ul className="space-y-3">
              {d.loans.map((l) => {
                const pct = D(l.principal).gt(0) ? D(l.repaid_amount).div(l.principal).mul(100).toNumber() : 0;
                return (
                  <li key={l.loan_no} className="rounded-xl border border-slate-100 p-3">
                    <div className="flex items-center justify-between text-sm"><span className="font-mono text-xs text-slate-500">{l.loan_no} · {date(l.loan_date, lang)}</span><LoanStageBadge loan={l} km={km} /></div>
                    <div className="mt-1 flex items-end justify-between"><div className="font-bold text-navy-800">{money(l.principal, l.currency)}</div>
                      <div className="text-xs text-slate-500">{t('remaining')} <b className="text-red-600">{money(l.remaining, l.currency)}</b> · −{money(l.monthly_deduction, l.currency)}/{km ? 'ខែ' : 'mo'}</div></div>
                    <Progress value={pct} className="mt-2" height="h-1.5" tone={l.status === 'PAID' ? 'bg-ok' : 'bg-brand'} />
                    <LoanSteps loan={l} km={km} />
                    {l.status === 'ACTIVE' && !l.disbursed_at && <MyLoanQr loan={l} km={km} />}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
) },
    { key: 'leave', en: 'My leave', km: 'ច្បាប់ឈប់សម្រាក', size: 'full', node: (
      <Card title={km ? 'ច្បាប់ឈប់សម្រាករបស់ខ្ញុំ' : 'My leave'} icon={Palmtree}
        action={<Button size="sm" icon={Send} onClick={() => setLeaveOpen(true)}>{t('requestLeave')}</Button>}>
        <BalanceCards balance={d.leaveBalance} km={km} />
        {d.leaves?.length > 0 && (
          <ul className="mt-4 divide-y divide-slate-100">
            {d.leaves.slice(0, 6).map((l) => (
              <li key={l.id} className="flex flex-wrap items-center gap-3 py-2.5">
                <span className="h-9 w-1 shrink-0 rounded-full" style={{ background: l.type_color }} />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-navy-800">{km ? l.type_km : l.type_en} · {l.days} {km ? 'ថ្ងៃ' : 'd'}</div>
                  <div className="text-xs text-slate-500">{date(l.start_date, lang)}{l.end_date !== l.start_date && <> → {date(l.end_date, lang)}</>}{l.decision_note && <> · <i>{l.decision_note}</i></>}</div>
                </div>
                <Badge status={l.status} />
                {l.status === 'PENDING' && <Button size="sm" variant="ghost" className="!text-red-600" onClick={() => setWithdraw(l)}>{km ? 'ដកវិញ' : 'Withdraw'}</Button>}
              </li>
            ))}
          </ul>
        )}
      </Card>
) },
    { key: 'attendance', en: 'My attendance', km: 'វត្តមានរបស់ខ្ញុំ', size: 'full', node: (
      <Card title={t('myAttendance')} icon={CalendarCheck}>
        <div className="grid grid-cols-7 gap-1.5 sm:grid-cols-10 lg:grid-cols-[repeat(16,minmax(0,1fr))]">
          {[...d.recent].reverse().map((a) => (
            <div key={a.work_date} title={`${a.work_date} · ${a.status} ${a.check_in ? time(a.check_in) + '–' + time(a.check_out) : ''}`}
              className={`rounded-lg p-1.5 text-center text-[10px] font-semibold ${a.status === 'PRESENT' ? (a.is_late === 'Y' ? 'bg-amber-100 text-amber-800' : 'bg-green-100 text-green-800') : a.status === 'ABSENT' ? 'bg-red-100 text-red-700' : 'bg-blue-100 text-blue-700'}`}>
              <div className="text-sm">{Number(a.work_date.slice(8))}</div>{a.status === 'PRESENT' ? `${Number(a.work_hours || 0)}h` : a.status.slice(0, 3)}
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-3 text-[11px] text-slate-500">
          <span className="flex items-center gap-1"><span className="size-2.5 rounded bg-green-200" />{t('present')}</span><span className="flex items-center gap-1"><span className="size-2.5 rounded bg-amber-200" />{t('late')}</span>
          <span className="flex items-center gap-1"><span className="size-2.5 rounded bg-red-200" />{t('absent')}</span><span className="flex items-center gap-1"><span className="size-2.5 rounded bg-blue-200" />{t('leave')}</span>
          <span className="flex items-center gap-1"><Clock className="size-3" />{km ? '៣១ ថ្ងៃចុងក្រោយ' : 'Last 31 records'}</span>
        </div>
      </Card>
) },
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="nav-dark relative overflow-hidden rounded-3xl hero-grad p-6 text-white shadow-xl shadow-navy-900/20">
        <div className="road-stripe absolute inset-x-0 bottom-0 h-1.5" />
        <div className="flex flex-wrap items-center gap-4">
          <Avatar name={e.name_en} src={user?.photo || e.photo_url} size={64} className="ring-4 ring-white/20" />
          <div className="min-w-0 flex-1">
            <div className="text-sm text-slate-300">{t('welcome')},</div>
            <h1 className="truncate text-2xl font-extrabold">{km ? e.name_km : e.name_en}</h1>
            <div className="text-sm text-slate-300">{km ? e.position_name_km || e.position_name : e.position_name} · <span className="font-mono">{e.emp_code}</span></div>
          </div>
          <button onClick={() => setShowQr(true)} className="rounded-2xl bg-white p-2 shadow-lg transition hover:scale-105" aria-label="My QR"><BrandQR value={`RCCMS:EMP:${e.qr_token}`} size={64} /></button>
        </div>
      </motion.div>

      <Arrange id="my" boxes={boxes} />

      <ReportIncident open={report} onClose={() => setReport(false)} />
      <Modal open={!!paidPop} onClose={closePaid} size="sm" title={km ? '💰 ប្រាក់ខែបានចូលហើយ!' : '💰 Your salary is paid!'}
        footer={<><Button variant="outline" onClick={closePaid}>{km ? 'យល់ព្រម' : 'OK'}</Button><Button icon={FileText} onClick={() => { const id = paidPop.id; closePaid(); navigate(`/payslip/${id}`); }}>{km ? 'មើលវិក្កយបត្រ' : 'View invoice'}</Button></>}>
        {paidPop && (
          <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="space-y-3 text-center">
            <div className="mx-auto grid size-16 place-items-center rounded-full bg-emerald-500 text-white shadow-lg shadow-emerald-500/30"><BadgeCheck className="size-9" /></div>
            <div className="text-sm text-slate-500">{km ? `ប្រាក់ខែ ${monthLabel(paidPop.period_month, 'km')}` : `Salary for ${monthLabel(paidPop.period_month, 'en')}`}</div>
            <div className="text-3xl font-extrabold text-emerald-600">{money(paidPop.net_salary, paidPop.currency)}</div>
            <div className="text-xs text-slate-500">{paidPop.payment_method === 'KHQR' ? (km ? 'ផ្ទេរតាម Bakong KHQR' : 'Sent by Bakong KHQR') : paidPop.payment_method === 'CASH' ? (km ? 'បើកជាសាច់ប្រាក់' : 'Paid in cash') : (km ? `ផ្ទេរតាមធនាគារ (${paidPop.payment_method})` : `Bank transfer (${paidPop.payment_method})`)}
              {paidPop.payment_ref ? <> · <span className="font-mono">{paidPop.payment_ref}</span></> : null}</div>
          </motion.div>
        )}
      </Modal>

      <LeaveForm open={leaveOpen} onClose={() => setLeaveOpen(false)} self balance={d.leaveBalance} onSaved={me.reload} />
      <ConfirmDialog open={!!withdraw} onClose={() => setWithdraw(null)} tone="danger" title={km ? 'ដកសំណើច្បាប់វិញ' : 'Withdraw leave request'}
        message={km ? 'ដកសំណើ ' + (withdraw?.leave_no || '') + ' វិញ?' : 'Withdraw request ' + (withdraw?.leave_no || '') + '?'}
        onConfirm={async () => { await api.post('/me/leave/' + withdraw.id + '/cancel'); toast.success(km ? 'បានដកវិញ' : 'Withdrawn'); me.reload(); }} />

      <Modal open={showQr} onClose={() => setShowQr(false)} size="sm" title={km ? 'QR សម្គាល់ខ្លួន' : 'My employee QR'}>
        <div className="flex flex-col items-center gap-3 py-2">
          <div className="rounded-2xl bg-white p-4 shadow ring-1 ring-slate-200"><BrandQR value={`RCCMS:EMP:${e.qr_token}`} size={220} /></div>
          <div className="text-center"><div className="font-bold">{e.name_km}</div><div className="text-sm text-slate-500">{e.name_en} · {e.emp_code}</div></div>
          <p className="text-center text-xs text-slate-400">{km ? 'QR នេះមិនមានព័ត៌មានផ្ទាល់ខ្លួន — មានតែលេខកូដចៃដន្យ' : 'This QR holds only a random code, no personal data.'}</p>
        </div>
      </Modal>

      <Modal open={!!req} onClose={() => setReq(null)} size="sm" title={t('requestAdvance')}
        footer={<><Button variant="outline" onClick={() => setReq(null)}>{t('cancel')}</Button><Button icon={Send} disabled={!req?.principal || !req?.monthly_deduction} onClick={submitReq}>{km ? 'ផ្ញើសំណើ' : 'Send request'}</Button></>}>
        {req && <div className="space-y-3">
          {req.error && <ErrorBox error={req.error} />}
          <Field label={`${km ? 'ចំនួនស្នើសុំ' : 'Amount'} (${e.salary_currency})`} required><Input type="number" min="1" step="0.01" value={req.principal} onChange={(ev) => setReq((s) => ({ ...s, principal: ev.target.value }))} /></Field>
          <Field label={`${km ? 'កាត់ប្រចាំខែ' : 'Monthly deduction'} (${e.salary_currency})`} required hint={req.principal && req.monthly_deduction ? `≈ ${Math.ceil(Number(req.principal) / Number(req.monthly_deduction))} ${km ? 'ខែ' : 'months'}` : ''}>
            <Input type="number" min="1" step="0.01" value={req.monthly_deduction} onChange={(ev) => setReq((s) => ({ ...s, monthly_deduction: ev.target.value }))} /></Field>
          <Field label={km ? 'មូលហេតុ' : 'Reason'}><Textarea value={req.reason} onChange={(ev) => setReq((s) => ({ ...s, reason: ev.target.value }))} /></Field>
        </div>}
      </Modal>
    </div>
  );
}
