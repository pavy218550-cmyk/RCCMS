import { useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Pencil, Phone, Mail, MapPin, IdCard, CalendarDays, Briefcase, Printer, ShieldAlert, RotateCw, Camera, Save, Trash2, CreditCard, FileSignature, KeyRound, Copy, Send } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useI18n, useEnum } from '../lib/i18n.jsx';
import { money, date, time, monthLabel } from '../lib/format.js';
import { useEntityModal } from '../components/CrudPage.jsx';
import { SimpleTable } from '../components/DataTable.jsx';
import { employeeFields } from './Employees.jsx';
import { EmployeeScene } from '../components/WorkCard.jsx';
import { Avatar, Badge, Button, Card, ErrorBox, Loading, Modal, Tabs, useAsync, useToast } from '../components/ui.jsx';
import CropBox from '../components/CropBox.jsx';
import { FlipCard, useCardPrinter } from '../components/EmployeeCard.jsx';
import DocumentShelf from '../components/DocumentShelf.jsx';
import RelatedPanel from '../components/RelatedPanel.jsx';

export default function EmployeeProfile() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { can, company } = useAuth();
  const { t, lang } = useI18n();
  const label = useEnum();
  const [tab, setTab] = useState('attendance');
  const printer = useCardPrinter(company);
  const { data, loading, error, reload } = useAsync(() => api.get(`/employees/${id}/profile`), [id]);
  const letter = useAsync(() => api.get(`/employees/${id}/registration-letter`), [id]);
  const fields = useMemo(() => employeeFields(label, t, lang === 'km'), [label, t, lang]);
  const modal = useEntityModal({ endpoint: '/employees', fields, onSaved: reload, titleEdit: t('edit') });
  const location = useLocation();
  const toastOk = useToast().success;
  const [newLogin, setNewLogin] = useState(location.state?.newLogin || null);
  // Shown once: forget it from history so Back / refresh does not bring the password back.
  const closeLogin = () => { setNewLogin(null); navigate(location.pathname, { replace: true, state: null }); };

  if (loading) return <Loading rows={6} />;
  if (error) return <ErrorBox error={error} onRetry={reload} backTo="/employees" />;
  const e = data.employee;

  const tabs = [
    { value: 'attendance', label: t('attendance'), count: data.attendance.length },
    ...(data.salaryHistory ? [{ value: 'salary', label: t('salary') }, { value: 'payslips', label: t('payslip'), count: data.payslips.length }, { value: 'loans', label: t('loans'), count: data.loans.length }] : []),
    { value: 'documents', label: t('documents'), count: data.documents.length },
    { value: 'projects', label: t('projects'), count: data.assignments.length },
  ];

  const km = lang === 'km';
  const loginText = newLogin ? [km ? 'គណនីចូលប្រព័ន្ធ RCCMS' : 'RCCMS sign-in', `${km ? 'ឈ្មោះ' : 'Name'}: ${e.name_en || ''}`, `URL: ${(newLogin.url || window.location.origin).replace(/\/$/, '')}`, `Email: ${newLogin.email}`, `${km ? 'ពាក្យសម្ងាត់' : 'Password'}: ${newLogin.password}`, km ? '* ត្រូវប្តូរពាក្យសម្ងាត់ពេលចូលលើកដំបូង' : '* Must be changed at first sign-in'].join('\n') : '';
  const loginModal = (
    <Modal open={!!newLogin} onClose={closeLogin} title={km ? 'បានបង្កើតគណនីចូលប្រព័ន្ធ' : 'Sign-in created'} size="sm"
      footer={<><Button variant="outline" icon={Copy} onClick={() => { navigator.clipboard?.writeText(loginText); toastOk(km ? 'បានចម្លង' : 'Copied'); }}>{km ? 'ចម្លង' : 'Copy'}</Button><Button icon={Printer} variant="outline" onClick={() => { const w = window.open('', '_blank', 'width=420,height=360'); if (w) { w.document.write(`<pre style="font:16px/1.6 monospace;padding:24px">${loginText.replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' })[c])}</pre>`); w.document.close(); w.print(); } }}>{km ? 'ព្រីន' : 'Print'}</Button><Button onClick={closeLogin}>{km ? 'រួចរាល់' : 'Done'}</Button></>}>
      {newLogin && (
        <div className="space-y-3 text-sm">
          <p className="text-slate-600">{km ? 'បុគ្គលិកនេះត្រូវបានជ្រើសចេញពីពាក្យស្នើសុំការងារ។ គណនីខាងក្រោមត្រូវបានបង្កើតដោយស្វ័យប្រវត្តិ (តួនាទី EMPLOYEE)។' : 'This employee was hired from a job application. The sign-in below was created automatically (EMPLOYEE role).'}</p>
          <dl className="grid grid-cols-[auto,1fr] gap-x-3 gap-y-2 rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200">
            <dt className="text-slate-500">Email</dt><dd className="break-all font-mono font-semibold">{newLogin.email}</dd>
            <dt className="text-slate-500">{km ? 'ពាក្យសម្ងាត់' : 'Password'}</dt><dd className="font-mono text-base font-bold tracking-wider text-navy-800">{newLogin.password}</dd>
          </dl>
          <p className={newLogin.telegram ? 'rounded-xl bg-blue-50 p-3 text-blue-800' : 'rounded-xl bg-amber-50 p-3 text-amber-800'}>
            {newLogin.telegram ? <><Send className="mr-1 inline size-4" />{km ? 'បានផ្ញើទៅ Telegram របស់បេក្ខជនផងដែរ។' : 'Also sent to the applicant on Telegram.'}</>
              : <><KeyRound className="mr-1 inline size-4" />{km ? 'បេក្ខជនមិនបានភ្ជាប់ Telegram — សូមប្រគល់ព័ត៌មាននេះផ្ទាល់ (ព្រីន ឬចម្លង)។' : 'The applicant has no Telegram linked — hand this over in person (print or copy).'}</>}
          </p>
          <p className="text-xs text-slate-500">{km ? '⚠️ ពាក្យសម្ងាត់នេះបង្ហាញតែម្តងគត់ ហើយបុគ្គលិកត្រូវប្តូរវាពេលចូលលើកដំបូង។' : '⚠️ This password is shown only once, and the employee must change it at first sign-in.'}</p>
        </div>
      )}
    </Modal>
  );

  return (
    <div className="space-y-5">
      {loginModal}
      <div className="flex items-center justify-between gap-2">
        <Button variant="ghost" icon={ArrowLeft} onClick={() => navigate('/employees')}>{t('employees')}</Button>
        <div className="flex gap-2">
          <Button variant="outline" icon={FileSignature} onClick={() => navigate(`/employees/${id}/letter`)}>{lang === 'km' ? 'លិខិតចុះឈ្មោះ' : 'Registration letter'}</Button>
          {can('employees', 'edit') && <Button variant="outline" icon={Pencil} onClick={() => modal.openEdit(e)}>{t('edit')}</Button>}
        </div>
      </div>
      {letter.data && !letter.data.complete && (
        <button type="button" onClick={() => navigate(`/employees/${id}/letter`)}
          className="flex w-full items-center gap-3 rounded-2xl bg-amber-50 px-4 py-3 text-left text-sm text-amber-900 ring-1 ring-amber-200 transition hover:bg-amber-100">
          <FileSignature className="size-5 shrink-0" />
          <span className="flex-1">{lang === 'km'
            ? `លិខិតចុះឈ្មោះចូលធ្វើការមិនទាន់មានហត្ថលេខា${letter.data.signatures.EMPLOYEE ? 'ក្រុមហ៊ុន' : letter.data.signatures.EMPLOYER ? 'បុគ្គលិក' : 'បុគ្គលិក និងក្រុមហ៊ុន'} — ចុចដើម្បីចុះហត្ថលេខា`
            : `Registration letter not signed by ${letter.data.signatures.EMPLOYEE ? 'the company' : letter.data.signatures.EMPLOYER ? 'the employee' : 'the employee and the company'} yet — tap to sign`}</span>
          <span className="font-semibold">→</span>
        </button>
      )}

      <div className="grid gap-5 xl:grid-cols-[1fr_auto]">
        <Card padded={false} className="overflow-hidden">
          <div className="relative h-28 bg-gradient-to-r from-navy-800 via-navy-700 to-navy-800">
            <div className="road-stripe absolute inset-x-0 bottom-4 h-1 opacity-50" />
          </div>
          <div className="px-6 pb-6">
            <div className="relative z-10 -mt-12 flex flex-wrap items-start gap-4">
              <Avatar name={e.name_en} src={e.card_photo || e.photo_url} size={96} className="ring-4" />
              <div className="mt-14 min-w-0">
                <h1 className="font-display text-2xl font-extrabold text-navy-800">{e.name_km}</h1>
                <p className="text-slate-500">{e.name_en} · <span className="font-mono font-bold text-navy-700">{e.emp_code}</span></p>
              </div>
              <div className="ml-auto mt-14"><Badge status={e.status} /></div>
            </div>
            <div className="mt-5 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 2xl:grid-cols-3">
              {[[Briefcase, [lang === 'km' ? e.position_name_km || e.position_name : e.position_name, e.department].filter(Boolean).join(' · ') || '—'],
                [CalendarDays, `${t('joinDate')}: ${date(e.join_date, lang)}`], [Phone, e.phone], [Mail, e.email], [IdCard, e.national_id && `ID ${e.national_id}`],
                [CalendarDays, e.dob && `DOB ${date(e.dob, lang)} · ${label(e.gender)}`], [MapPin, e.address], [ShieldAlert, e.emergency_contact && `Emergency: ${e.emergency_contact}`]].filter(([, v]) => v).map(([I, v], i) => (
                <div key={i} className="flex min-w-0 items-center gap-2 text-slate-600"><I className="size-4 shrink-0 text-slate-400" /><span className="truncate">{v}</span></div>
              ))}
            </div>
            {e.basic_salary != null && (
              <div className="mt-5 grid grid-cols-3 gap-3">
                {[[t('basic'), money(e.basic_salary, e.salary_currency)], [t('allowance'), money(e.allowance, e.salary_currency)], [t('currentProject'), e.current_project || '—']].map(([l, v]) => (
                  <div key={l} className="rounded-xl bg-slate-50 p-3"><div className="text-xs text-slate-500">{l}</div><div className="truncate font-bold text-navy-800">{v}</div></div>
                ))}
              </div>
            )}
            {e.notes && <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{e.notes}</p>}
          </div>
        </Card>
        <IdCardPanel e={e} company={company} canEdit={can('employees', 'edit')} printer={printer} onPhoto={reload} />
      </div>

      <EmployeeScene e={e} />

      <Card>
        <Tabs tabs={tabs} value={tab} onChange={setTab} />
        {tab === 'attendance' && <SimpleTable rows={data.attendance} columns={[
          { key: 'work_date', label: t('date'), render: (r) => date(r.work_date, lang) }, { key: 'status', label: t('status'), render: (r) => <Badge status={r.status} /> },
          { key: 'project_name', label: t('project') }, { key: 'check_in', label: t('checkIn'), render: (r) => time(r.check_in) }, { key: 'check_out', label: t('checkOut'), render: (r) => time(r.check_out) },
          { key: 'work_hours', label: t('hours'), align: 'right' }, { key: 'is_late', label: t('late'), render: (r) => r.is_late === 'Y' ? <Badge tone="amber">{t('late')}</Badge> : '' },
          { key: 'method', label: 'Method', render: (r) => label(r.method) }]} />}
        {tab === 'salary' && <SimpleTable rows={data.salaryHistory} columns={[
          { key: 'effective_from', label: 'Effective', render: (r) => date(r.effective_from, lang) }, { key: 'basic_salary', label: t('basic'), align: 'right', render: (r) => money(r.basic_salary, r.currency) },
          { key: 'allowance', label: t('allowance'), align: 'right', render: (r) => money(r.allowance, r.currency) }, { key: 'reason', label: 'Reason' }]} />}
        {tab === 'payslips' && <SimpleTable rows={data.payslips} onRowClick={(r) => r.payslip_no && navigate(`/payslip/${r.id}`)} columns={[
          { key: 'period_month', label: 'Month', render: (r) => monthLabel(r.period_month, lang) }, { key: 'payslip_no', label: 'No.' },
          { key: 'gross_salary', label: t('gross'), align: 'right', render: (r) => money(r.gross_salary, r.currency) }, { key: 'net_salary', label: t('net'), align: 'right', render: (r) => <b>{money(r.net_salary, r.currency)}</b> },
          { key: 'period_status', label: t('status'), render: (r) => <Badge status={r.payment_status === 'PAID' ? 'PAID' : r.period_status} /> }]} />}
        {tab === 'loans' && <SimpleTable rows={data.loans} onRowClick={() => navigate('/loans')} columns={[
          { key: 'loan_no', label: 'Loan' }, { key: 'loan_date', label: t('date'), render: (r) => date(r.loan_date, lang) },
          { key: 'principal', label: t('amount'), align: 'right', render: (r) => money(r.principal, r.currency) }, { key: 'repaid_amount', label: 'Repaid', align: 'right', render: (r) => money(r.repaid_amount, r.currency) },
          { key: 'remaining', label: t('remaining'), align: 'right', render: (r) => <b>{money(r.remaining, r.currency)}</b> }, { key: 'status', label: t('status'), render: (r) => <Badge status={r.status} /> }]} />}
        {tab === 'documents' && <Documents employeeId={id} rows={data.documents} onChange={reload} />}
        {tab === 'projects' && <SimpleTable rows={data.assignments} columns={[
          { key: 'code', label: 'Code' }, { key: 'name', label: t('project') }, { key: 'site_role', label: 'Role' },
          { key: 'start_date', label: 'From', render: (r) => date(r.start_date, lang) }, { key: 'end_date', label: 'To', render: (r) => r.end_date ? date(r.end_date, lang) : <Badge status="ACTIVE" /> }]} />}
      </Card>
      {modal.modal}
      {printer.node}
      <div className="mt-5"><RelatedPanel table="employees" id={id} /></div>
    </div>
  );
}

const loadImage = (file) => new Promise((resolve, reject) => {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => resolve({ img, url });
  img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('bad image')); };
  img.src = url;
});
// The photo frame on the card is 132 × 156 (portrait); the upload is 600 × 710 so it prints sharp at 300 dpi.
const PHOTO_ASPECT = 132 / 156;
const renderCardPhoto = (img, c) => new Promise((resolve) => {
  const cv = document.createElement('canvas');
  cv.width = 600; cv.height = Math.round(600 / PHOTO_ASPECT);
  const g = cv.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, c.x * img.naturalWidth, c.y * img.naturalHeight, c.w * img.naturalWidth, c.h * img.naturalHeight, 0, 0, cv.width, cv.height);
  cv.toBlob(resolve, 'image/jpeg', 0.9);
});
const centeredPortrait = (img) => {
  const W = img.naturalWidth, H = img.naturalHeight;
  let h = H * 0.9, w = h * PHOTO_ASPECT;
  if (w > W * 0.9) { w = W * 0.9; h = w / PHOTO_ASPECT; }
  return { x: (W - w) / 2 / W, y: (H - h) / 2 / H, w: w / W, h: h / H };
};

/** The employee ID card: 3D preview (click to turn), print on A4 or a card printer, change the card photo. */
function IdCardPanel({ e, company, canEdit, printer, onPhoto }) {
  const { lang } = useI18n();
  const km = lang === 'km';
  const toast = useToast();
  const [back, setBack] = useState(false);
  const [photo, setPhoto] = useState(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const pick = async (ev) => {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;
    try { const { img, url } = await loadImage(file); setPhoto({ img, url, crop: centeredPortrait(img) }); } catch { toast.error(km ? 'មិនអាចបើករូបនេះបានទេ' : 'This image could not be opened'); }
  };
  const upload = async () => {
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('file', await renderCardPhoto(photo.img, photo.crop), 'card.jpg');
      await api.post(`/employees/${e.id}/photo`, fd);
      setPhoto(null); toast.success(km ? 'បានប្តូររូបកាត' : 'Card photo updated'); onPhoto?.();
    } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };
  const remove = async () => {
    try { await api.del(`/employees/${e.id}/photo`); toast.success(km ? 'បានលុបរូបកាត' : 'Card photo removed'); onPhoto?.(); } catch (err) { toast.error(err.message); }
  };
  const scale = 0.8;
  return (
    <Card title={km ? 'កាតបុគ្គលិក' : 'Employee ID card'} icon={CreditCard} subtitle={km ? 'ចុចលើកាតដើម្បីបង្វិល មុខ / ក្រោយ' : 'Click the card to see the back'} className="xl:w-[330px]">
      <div className="flex justify-center rounded-2xl bg-gradient-to-br from-slate-100 to-slate-200 py-5">
        <FlipCard e={e} company={company} scale={scale} flipped={back} onFlip={setBack} />
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Button variant="outline" icon={RotateCw} onClick={() => setBack(!back)}>{back ? (km ? 'មុខកាត' : 'Front') : (km ? 'ខាងក្រោយ' : 'Back')}</Button>
        <Button icon={Printer} onClick={() => printer.print(e, 'a4')}>{km ? 'បោះពុម្ព A4' : 'Print A4'}</Button>
        {canEdit && <Button variant="outline" icon={Camera} onClick={() => fileRef.current?.click()}>{km ? 'ប្តូររូបកាត' : 'Card photo'}</Button>}
        <Button variant="outline" icon={CreditCard} onClick={() => printer.print(e, 'card')}>{km ? 'ម៉ាស៊ីនកាត' : 'Card printer'}</Button>
      </div>
      {canEdit && e.has_card_photo && <button onClick={remove} className="mt-2 inline-flex items-center gap-1 text-xs text-slate-400 hover:text-red-600"><Trash2 className="size-3.5" />{km ? 'លុបរូបកាត' : 'Remove card photo'}</button>}
      <p className="mt-2 text-[11px] leading-relaxed text-slate-400">{km
        ? 'A4៖ មុខ និងក្រោយ ទំហំពិត (54×85.6 mm) សម្រាប់កាត់ ហើយបិទ/ផ្លាស្ទិក។ ម៉ាស៊ីនកាត៖ មួយទំព័រមួយមុខ សម្រាប់ PVC (បោះពុម្ពពីរមុខ)។'
        : 'A4: front and back at real size (54×85.6 mm) with cut lines. Card printer: one face per page for PVC printers (print double-sided).'}</p>
      <input ref={fileRef} type="file" accept="image/*" hidden onChange={pick} />
      <Modal open={!!photo} onClose={() => setPhoto(null)} title={km ? 'កាត់រូបសម្រាប់កាត' : 'Crop the card photo'} size="md"
        footer={<><Button variant="outline" onClick={() => setPhoto(null)}>{km ? 'បោះបង់' : 'Cancel'}</Button><Button icon={Save} loading={busy} onClick={upload}>{km ? 'រក្សាទុករូប' : 'Save photo'}</Button></>}>
        {photo && (
          <div className="space-y-3">
            <p className="text-sm text-slate-500">{km ? 'រូបពាក់កណ្តាលខ្លួន ផ្ទៃខាងក្រោយស្អាត មុខនៅកណ្តាល' : 'Head and shoulders, plain background, face in the middle'}</p>
            <div className="rounded-2xl bg-slate-900 p-3"><CropBox src={photo.url} value={photo.crop} aspect={PHOTO_ASPECT} onChange={(crop) => setPhoto((p) => ({ ...p, crop }))} /></div>
          </div>
        )}
      </Modal>
    </Card>
  );
}

/** Documents tab: the same shelf as the Document store (privacy, encryption, who opened it). */
export function Documents({ employeeId, rows, onChange }) {
  return <DocumentShelf mode="staff" employeeId={employeeId} rows={rows} onChange={onChange} />;
}
