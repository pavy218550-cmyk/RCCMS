// HR: job applications from the public page and the Telegram bot. Open one to see the selfie and the card,
// accept / reject (a Telegram applicant is told), or "Hire" → the new-employee form opens already filled in.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ClipboardSignature, Phone, Send, UserPlus, CheckCircle2, XCircle, Eye, Globe, ExternalLink, Copy, BadgeCheck } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { dateTime } from '../lib/format.js';
import { SkillChips } from '../components/SkillPicker.jsx';
import { Badge, Button, Card, Empty, ErrorBox, Loading, Modal, PageHeader, Tabs, Textarea, cx, useAsync, useToast } from '../components/ui.jsx';

const STATUS = ['NEW', 'REVIEWING', 'ACCEPTED', 'REJECTED', 'HIRED'];
const LABEL = {
  NEW: ['New', 'ថ្មី', 'blue'], REVIEWING: ['Reviewing', 'កំពុងពិនិត្យ', 'amber'], ACCEPTED: ['Accepted', 'ទទួលយក', 'green'],
  REJECTED: ['Rejected', 'បដិសេធ', 'red'], HIRED: ['Hired', 'បានចូលធ្វើការ', 'purple'],
};
const StatusBadge = ({ s, km }) => <Badge tone={LABEL[s][2]}>{km ? LABEL[s][1] : LABEL[s][0]}</Badge>;

function Detail({ id, onClose, onChange }) {
  const { lang } = useI18n();
  const km = lang === 'km';
  const toast = useToast();
  const navigate = useNavigate();
  const { can } = useAuth();
  const q = useAsync(() => api.get(`/applications/${id}`), [id]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(null);
  const a = q.data;
  const decide = async (status) => {
    setBusy(status);
    try { await api.post(`/applications/${id}/status`, { status, note }); toast.success(km ? 'បានរក្សាទុក' : 'Saved'); q.reload(); onChange(); }
    catch (e) { toast.error(e.message); } finally { setBusy(null); }
  };
  const hire = async () => {
    setBusy('HIRE');
    try {
      const r = await api.post(`/applications/${id}/prepare-hire`);
      navigate('/employees?new=1', { state: { fromApplication: { ...r, app_no: a.app_no, photo: a.files.find((f) => f.kind === 'PHOTO')?.url } } });
    } catch (e) { toast.error(e.message); setBusy(null); }
  };
  return (
    <Modal open onClose={onClose} size="lg" title={a ? `${a.app_no} · ${a.full_name}` : '…'}
      footer={a && can('recruitment', 'edit') && a.status !== 'HIRED' && <>
        <Button variant="outline" icon={XCircle} className="!text-red-600" loading={busy === 'REJECTED'} onClick={() => decide('REJECTED')}>{km ? 'បដិសេធ' : 'Reject'}</Button>
        <Button variant="outline" icon={Eye} loading={busy === 'REVIEWING'} onClick={() => decide('REVIEWING')}>{km ? 'កំពុងពិនិត្យ' : 'Reviewing'}</Button>
        <Button variant="outline" icon={CheckCircle2} loading={busy === 'ACCEPTED'} onClick={() => decide('ACCEPTED')}>{km ? 'ទទួលយក' : 'Accept'}</Button>
        {can('employees', 'edit') && can('employees', 'salary') && <Button icon={UserPlus} loading={busy === 'HIRE'} onClick={hire}>{km ? 'ជ្រើសចូលធ្វើការ' : 'Hire'}</Button>}
      </>}>
      {q.error ? <ErrorBox error={q.error} /> : !a ? <Loading rows={4} /> : (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-[160px,1fr]">
            {a.files.map((f) => (
              <a key={f.kind} href={f.url} target="_blank" rel="noreferrer" className={cx('block overflow-hidden rounded-2xl ring-1 ring-black/10', f.kind === 'PHOTO' ? 'aspect-[3/4]' : 'aspect-[1.585]')}>
                <img src={f.url} alt={f.kind} className="size-full object-cover" />
              </a>
            ))}
          </div>
          <dl className="grid grid-cols-[auto,1fr] gap-x-4 gap-y-1.5 text-sm">
            <dt className="text-slate-500">{km ? 'ស្ថានភាព' : 'Status'}</dt><dd><StatusBadge s={a.status} km={km} />{a.emp_code && <span className="ml-2 font-mono text-xs">{a.emp_code}</span>}</dd>
            <dt className="text-slate-500">{km ? 'ជំនាញ' : 'Skills'}</dt><dd><SkillChips value={a.skills} /></dd>
            <dt className="text-slate-500">{km ? 'ឈ្មោះ' : 'Name'}</dt><dd className="font-semibold">{a.full_name}{a.name_en ? ` / ${a.name_en}` : ''} · {a.gender === 'FEMALE' ? (km ? 'ស្រី' : 'Female') : (km ? 'ប្រុស' : 'Male')}</dd>
            {a.dob && <><dt className="text-slate-500">{km ? 'ថ្ងៃកំណើត' : 'Born'}</dt><dd>{a.dob}</dd></>}
            <dt className="text-slate-500">{km ? 'ទូរស័ព្ទ' : 'Phone'}</dt><dd><a href={`tel:${a.phone}`} className="inline-flex items-center gap-1 font-semibold text-navy-700 hover:underline"><Phone className="size-3.5" />{a.phone}</a>{a.telegram_user && <span className="ml-2 text-xs text-[#229ED9]">✈️ {a.telegram_user}</span>}</dd>
            <dt className="text-slate-500">{km ? 'បទពិសោធន៍' : 'Experience'}</dt><dd>{a.experience_years ?? '—'} {km ? 'ឆ្នាំ' : 'years'}</dd>
            <dt className="text-slate-500">{km ? 'ប័ណ្ណ' : 'Card'}</dt><dd>{a.id_doc_type === 'DRIVING_LICENSE' ? (km ? 'ប័ណ្ណបើកបរ' : 'Driving licence') : (km ? 'អត្តសញ្ញាណប័ណ្ណ' : 'National ID')} <span className="font-mono">{a.id_number || ''}</span>{a.licence_class ? ` (${a.licence_class})` : ''}</dd>
            {a.address && <><dt className="text-slate-500">{km ? 'អាសយដ្ឋាន' : 'Address'}</dt><dd>{a.address}</dd></>}
            {a.note && <><dt className="text-slate-500">{km ? 'សារ' : 'Note'}</dt><dd className="whitespace-pre-line">{a.note}</dd></>}
            <dt className="text-slate-500">{km ? 'ផ្ញើពី' : 'Sent via'}</dt><dd>{a.source === 'TELEGRAM' ? 'Telegram' : 'Web'} · {dateTime(a.created_at, lang)}</dd>
            {a.decided_at && <><dt className="text-slate-500">{km ? 'សម្រេចដោយ' : 'Decided by'}</dt><dd>{a.decided_by_name || a.decision_note} · {dateTime(a.decided_at, lang)}</dd></>}
          </dl>
          {a.verification && (
            <div className={cx('flex items-center gap-3 rounded-xl p-3 text-sm ring-1', a.verification.status === 'VALID' ? 'bg-green-50 ring-green-200' : 'bg-slate-50 ring-slate-200')}>
              <BadgeCheck className={cx('size-7 shrink-0', a.verification.status === 'VALID' ? 'text-green-600' : 'text-slate-400')} />
              <div className="min-w-0 flex-1">
                <div className="font-bold text-navy-800">{km ? 'លេខកូដជាប់សម្ភាសន៍' : 'Interview pass code'}{a.verification.status !== 'VALID' && <span className="ml-2 text-xs font-semibold text-red-600">{km ? 'បានលុបចោល' : 'revoked'}</span>}</div>
                <div className="font-mono text-xs text-slate-600">{a.verification.doc_no} · <b className="text-base tracking-widest text-navy-800">{a.verification.code.slice(0, 3)} {a.verification.code.slice(3)}</b></div>
              </div>
              <a href={`/verify-doc?no=${a.verification.doc_no}&code=${a.verification.code}`} target="_blank" rel="noreferrer" className="text-xs font-bold text-blue-600 hover:underline">{km ? 'ផ្ទៀងផ្ទាត់' : 'Verify'} ↗</a>
            </div>
          )}
          {['ACCEPTED', 'HIRED'].includes(a.status) && (
            <div className={cx('rounded-xl px-3 py-2 text-sm ring-1', a.has_bakong ? 'bg-green-50 text-green-800 ring-green-200' : 'bg-amber-50 text-amber-800 ring-amber-200')}>
              💳 Bakong: {a.has_bakong ? <b className="font-mono">{a.bakong_hint}</b> : (km ? 'បេក្ខជនមិនទាន់បញ្ចូលគណនី Bakong (ទំព័រតាមដាន ឬ /bakong ក្នុង Telegram)' : 'not given yet (tracking page, or /bakong in Telegram)')}
            </div>
          )}
          {a.status !== 'HIRED' && can('recruitment', 'edit') && (
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder={km ? 'កំណត់សម្គាល់ (ស្រេចចិត្ត)' : 'Note (optional)'} />
          )}
          {a.telegram_chat_id && a.status !== 'HIRED' && <p className="flex items-center gap-1.5 text-xs text-slate-500"><Send className="size-3.5" />{km ? 'អ្នកដាក់ពាក្យនឹងទទួលដំណឹងតាម Telegram' : 'The applicant is told on Telegram'}</p>}
        </div>
      )}
    </Modal>
  );
}

export default function Applications() {
  const { lang } = useI18n();
  const km = lang === 'km';
  const toast = useToast();
  const [tab, setTab] = useState('NEW');
  const [open, setOpen] = useState(null);
  const q = useAsync(() => api.get('/applications', { status: tab === 'ALL' ? undefined : tab }), [tab]);
  const info = useAsync(() => api.get('/apply/info'), []);
  const link = `${window.location.origin}/apply`;
  const counts = q.data?.counts || {};
  return (
    <>
      <PageHeader icon={ClipboardSignature} title={km ? 'ពាក្យស្នើសុំការងារ' : 'Job applications'}
        subtitle={km ? 'ពាក្យពីទំព័រដាក់ពាក្យ និង Telegram bot' : 'From the public apply page and the Telegram bot'}
        actions={<>
          <Button variant="outline" icon={Copy} onClick={() => { navigator.clipboard?.writeText(link); toast.success(km ? 'បានចម្លងតំណ' : 'Link copied'); }}>{km ? 'ចម្លងតំណដាក់ពាក្យ' : 'Copy apply link'}</Button>
          <a href="/apply" target="_blank" rel="noreferrer"><Button variant="outline" icon={Globe}>{km ? 'មើលទំព័រ' : 'Open page'}</Button></a>
          {info.data?.bot && <a href={`https://t.me/${info.data.bot}`} target="_blank" rel="noreferrer"><Button variant="outline" icon={ExternalLink}>@{info.data.bot}</Button></a>}
        </>} />
      {info.data && !info.data.bot && (
        <p className="mb-4 rounded-2xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">
          {km ? 'Telegram bot មិនទាន់ដំណើរការ។ ដាក់ TELEGRAM_BOT_TOKEN និង TELEGRAM_HR_CHAT_ID ក្នុង server/.env រួចចាប់ផ្តើម server ម្តងទៀត។'
            : 'The Telegram bot is not running. Put TELEGRAM_BOT_TOKEN and TELEGRAM_HR_CHAT_ID in server/.env and restart the server.'}
        </p>
      )}
      <Tabs value={tab} onChange={setTab} tabs={[...STATUS.map((s) => ({ value: s, label: `${km ? LABEL[s][1] : LABEL[s][0]}${counts[s] ? ` (${counts[s]})` : ''}` })), { value: 'ALL', label: km ? 'ទាំងអស់' : 'All' }]} />
      <div className="mt-4">
        {q.error ? <ErrorBox error={q.error} onRetry={q.reload} /> : !q.data ? <Loading rows={5} /> : !q.data.rows.length
          ? <Card><Empty icon={ClipboardSignature} title={km ? 'គ្មានពាក្យ' : 'No applications'} hint={km ? `ចែករំលែកតំណ ${link}` : `Share the link ${link}`} /></Card> : (
            <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
              {q.data.rows.map((a) => (
                <button key={a.id} type="button" onClick={() => setOpen(a.id)} className="glass-card flex flex-col gap-2 rounded-2xl p-4 text-left transition hover:-translate-y-0.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate font-bold text-navy-800">{a.full_name}</div>
                      <div className="text-xs text-slate-500"><span className="font-mono">{a.app_no}</span> · {a.phone} · {a.source === 'TELEGRAM' ? '✈️ Telegram' : '🌐 Web'}</div>
                    </div>
                    <StatusBadge s={a.status} km={km} />
                  </div>
                  <SkillChips value={a.skills} />
                  <div className="text-[11px] text-slate-400">{dateTime(a.created_at, lang)}</div>
                </button>
              ))}
            </div>
          )}
      </div>
      {open && <Detail id={open} onClose={() => setOpen(null)} onChange={q.reload} />}
    </>
  );
}
