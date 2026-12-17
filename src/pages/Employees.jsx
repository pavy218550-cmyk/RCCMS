import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Users, Plus, LayoutGrid, List, ScanLine, X, CreditCard, Printer } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useI18n, useEnum } from '../lib/i18n.jsx';
import { money, date } from '../lib/format.js';
import { posOpts, posForSkills, enumOpts, CURRENCIES } from '../lib/options.js';
import { DataTable } from '../components/DataTable.jsx';
import { useEntityModal } from '../components/CrudPage.jsx';
import { Avatar, Badge, Button, PageHeader, Select, useToast } from '../components/ui.jsx';
import CardScanDialog from '../components/CardScanDialog.jsx';
import { SkillPicker } from '../components/SkillPicker.jsx';
import { FlipCard, useCardPrinter } from '../components/EmployeeCard.jsx';

const STATUSES = ['ACTIVE', 'INACTIVE', 'ON_LEAVE', 'RESIGNED', 'TERMINATED'];

export function employeeFields(label, t, km = false) {
  const L = (en, k) => (km ? k : en);
  return [
    { name: 'name_km', label: L('Name in Khmer', 'ឈ្មោះជាអក្សរខ្មែរ'), required: true },
    { name: 'name_en', label: L('Name in Latin letters', 'ឈ្មោះជាអក្សរឡាតាំង'), required: true },
    { name: 'gender', label: L('Gender', 'ភេទ'), type: 'select', required: true, options: enumOpts(['MALE', 'FEMALE', 'OTHER'], label) },
    { name: 'dob', label: L('Date of birth', 'ថ្ងៃខែឆ្នាំកំណើត'), type: 'date' },
    { name: 'phone', label: t('phone') },
    { name: 'email', label: t('email'), type: 'email' },
    { name: 'national_id', label: L('National ID number', 'លេខអត្តសញ្ញាណប័ណ្ណ') },
    { name: 'position_id', label: t('position'), type: 'select', optionsFrom: posForSkills,
      hint: L('🛠 field jobs follow the ticked skills · 🏢 office jobs', '🛠 ការងារការដ្ឋានតាមជំនាញដែលបានធីក · 🏢 ការងារការិយាល័យ') },
    { name: 'department', label: t('department'), hint: L('Leave blank to use the position’s department', 'ទុកទទេ = ប្រើផ្នែកតាមមុខតំណែង') },
    { name: 'join_date', label: t('joinDate'), type: 'date', required: true },
    { name: 'status', label: t('status'), type: 'select', required: true, options: enumOpts(STATUSES, label) },
    // Drivers / machine operators: only they can be handed a vehicle (Drivers & vehicles page).
    { name: 'is_driver', label: L('Drives a vehicle / machine?', 'ជាអ្នកបើកបរ / ប្រតិបត្តិករគ្រឿងចក្រ?'), type: 'select', required: true, options: [{ value: 'N', label: L('No', 'ទេ') }, { value: 'Y', label: L('Yes — driver / operator', 'បាទ/ចាស — អ្នកបើកបរ') }] },
    { name: 'licence_no', label: L('Driving licence no.', 'លេខប័ណ្ណបើកបរ'), hidden: (v) => v.is_driver !== 'Y' },
    { name: 'licence_class', label: L('Licence category', 'ប្រភេទប័ណ្ណ'), hint: L('e.g. B, C, C1', 'ឧ. B, C, C1'), hidden: (v) => v.is_driver !== 'Y' },
    { name: 'licence_expiry', label: L('Licence expiry', 'ថ្ងៃផុតកំណត់ប័ណ្ណ'), type: 'date', hidden: (v) => v.is_driver !== 'Y' },
    // What the person can do: used to suggest who can cover when someone is on leave or leaves.
    { name: 'skills', label: L('Skills — what can this person do?', 'ជំនាញ — ចេះធ្វើអ្វីខ្លះ?'), type: 'custom', span: 2,
      render: ({ values, set }) => <SkillPicker value={values.skills || []} onChange={(v) => set('skills', v)} /> },
    { name: 'basic_salary', label: t('basic'), type: 'money', required: true },
    { name: 'allowance', label: t('allowance'), type: 'money' },
    { name: 'salary_currency', label: t('currency'), type: 'select', required: true, options: CURRENCIES },
    { name: 'bank_account', label: L('Bank account (ABA / ACLEDA…)', 'គណនីធនាគារ (ABA / ACLEDA…)') },
    { name: 'bakong_id', label: L('Bakong ID (for KHQR salary)', 'គណនី Bakong (បើកប្រាក់ខែតាម KHQR)'), hint: L('name@bank, e.g. sok_dara@aclb', 'ឈ្មោះ@ធនាគារ ឧ. sok_dara@aclb') },
    { name: 'emergency_contact', label: L('Emergency contact', 'ទំនាក់ទំនងពេលអាសន្ន') },
    { name: 'address', label: L('Address', 'អាសយដ្ឋាន'), span: 2 },
    { name: 'notes', label: L('Notes', 'កំណត់សម្គាល់'), type: 'textarea', span: 2 },
  ];
}

/** Banner on the new-employee form: scan an ID card / driving licence, then show what will be attached. */
function ScanBanner({ km, doc, onScan, onRemove }) {
  if (doc) {
    return (
      <div className="flex items-center gap-3 rounded-2xl border border-green-200 bg-green-50 p-3">
        <img src={doc.thumb} alt="" className="h-14 w-[88px] rounded-lg object-cover shadow ring-1 ring-black/10" />
        <div className="min-w-0 flex-1 text-sm">
          <div className="font-bold text-green-800">{doc.type === 'NATIONAL_ID' ? (km ? 'អត្តសញ្ញាណប័ណ្ណ' : 'National ID card') : (km ? 'ប័ណ្ណបើកបរ' : 'Driving licence')} {doc.number && <span className="font-mono">· {doc.number}</span>}</div>
          <div className="text-xs text-green-700">{km ? 'ព័ត៌មានត្រូវបានបំពេញ។ រូបប័ណ្ណនឹងត្រូវភ្ជាប់ជាឯកសាររបស់បុគ្គលិក ពេលអ្នកចុចរក្សាទុក។' : 'The form was filled in. The card photo will be attached to the employee when you save.'}</div>
        </div>
        <div className="flex shrink-0 flex-col gap-1.5 sm:flex-row">
          <Button size="sm" variant="outline" icon={ScanLine} onClick={onScan}>{km ? 'ស្កេនម្តងទៀត' : 'Rescan'}</Button>
          <Button size="sm" variant="ghost" icon={X} onClick={onRemove} aria-label={km ? 'ដកចេញ' : 'Remove'} />
        </div>
      </div>
    );
  }
  return (
    <button type="button" onClick={onScan}
      className="group relative flex w-full items-center gap-4 overflow-hidden rounded-2xl hero-grad p-4 text-left text-white shadow-lg transition hover:-translate-y-0.5 nav-dark">
      <span className="pointer-events-none absolute -right-8 -top-10 size-32 rounded-full bg-brand/30 blur-2xl" />
      <span className="relative grid size-12 shrink-0 place-items-center rounded-2xl bg-brand text-navy-900 shadow-lg transition group-hover:rotate-6"><ScanLine className="size-6" /></span>
      <span className="relative min-w-0 flex-1">
        <span className="block font-bold">{km ? 'ស្កេនអត្តសញ្ញាណប័ណ្ណ ឬប័ណ្ណបើកបរ' : 'Scan an ID card or driving licence'}</span>
        <span className="block text-xs text-white/75">{km ? 'ត្រូវស្កេនប័ណ្ណជាមុន ទើបអាចបង្កើតបុគ្គលិកថ្មីបាន។ បំពេញឈ្មោះ ថ្ងៃកំណើត ភេទ លេខប័ណ្ណ និងអាសយដ្ឋាន — អ្នកពិនិត្យមុនរក្សាទុក' : 'A new employee can only be saved after a card scan. Fills name, date of birth, gender, card number and address — you check before saving'}</span>
      </span>
      <span className="relative shrink-0 rounded-full bg-brand px-3 py-1 text-xs font-bold text-navy-900 shadow">{km ? 'ចាំបាច់' : 'Required'}</span>
    </button>
  );
}

export default function Employees() {
  const { can, lookups, company } = useAuth();
  const { t, tr, lang } = useI18n();
  const printer = useCardPrinter(company);
  const [printing, setPrinting] = useState(false);
  const printAll = async () => {
    setPrinting(true);
    try {
      const r = await api.get('/employees', { status: status || undefined, position_id: position || undefined, limit: 200 });
      if (!r.rows.length) return;
      printer.print(r.rows, 'a4');
    } finally { setPrinting(false); }
  };
  const label = useEnum();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [reload, setReload] = useState(0);
  const [status, setStatus] = useState('ACTIVE');
  const [position, setPosition] = useState('');
  const [view, setView] = useState('table');
  const canSalary = can('employees', 'salary');
  const km = lang === 'km';
  const toast = useToast();
  const [scanOpen, setScanOpen] = useState(false);
  const [scanDoc, setScanDoc] = useState(null);
  const location = useLocation();
  // Hiring from a job application: its card photo is already in the vault, so no new scan is needed.
  const [fromApp, setFromApp] = useState(null);
  const setFormRef = useRef(null);
  const fields = useMemo(() => employeeFields(label, t, km).filter((f) => canSalary || !['basic_salary', 'allowance', 'salary_currency', 'bank_account', 'bakong_id'].includes(f.name)), [label, t, km, canSalary]);
  // A new employee is always created from a scanned ID card or driving licence (the server refuses otherwise).
  // The card photo is uploaded first (not linked yet); the server links it to the new employee in the same transaction.
  const uploadedRef = useRef(null); // { doc, id } — so a second Save after a form error does not upload the same photo twice
  const uploadScan = async (body, editing) => {
    if (editing) return body;
    if (!scanDoc && fromApp) return { ...body, id_document_id: fromApp.document_id, application_id: fromApp.prefill.application_id };
    if (!scanDoc) throw new Error(km ? 'សូមស្កេនអត្តសញ្ញាណប័ណ្ណ ឬប័ណ្ណបើកបររបស់បុគ្គលិកជាមុនសិន' : 'Scan the employee\'s ID card or driving licence first');
    if (uploadedRef.current?.doc !== scanDoc) {
      const fd = new FormData();
      fd.append('file', scanDoc.blob, `${scanDoc.type.toLowerCase()}.jpg`);
      fd.append('doc_type', scanDoc.type);
      if (scanDoc.number) fd.append('doc_number', scanDoc.number);
      if (scanDoc.issue_date) fd.append('issue_date', scanDoc.issue_date);
      if (scanDoc.expiry_date) fd.append('expiry_date', scanDoc.expiry_date);
      fd.append('title', `${label(scanDoc.type)} – ${scanDoc.fields.name_en || scanDoc.fields.name_km || ''}`.slice(0, 200));
      const doc = await api.post('/documents', fd);
      uploadedRef.current = { doc: scanDoc, id: doc.id };
    }
    return { ...body, id_document_id: uploadedRef.current.id };
  };
  // After the employee exists, keep the OCR reading with the document (PENDING until someone verifies it).
  const saveOcr = async (saved, { editing }) => {
    if (editing || !scanDoc || !uploadedRef.current?.id) return;
    try {
      if (can('scanner', 'edit')) {
        await api.post('/ocr/results', { document_id: uploadedRef.current.id, doc_type: scanDoc.type, provider: 'tesseract-browser',
          raw_text: Object.values(scanDoc.passes).join('\n-----\n').slice(0, 30000), fields: scanDoc.fields, confidence: scanDoc.confidence ?? null });
      }
    } catch (err) {
      toast.error((km ? 'បានបង្កើតបុគ្គលិក ប៉ុន្តែមិនអាចរក្សាលទ្ធផល OCR៖ ' : 'Employee created, but the OCR reading could not be saved: ') + err.message);
    } finally { setScanDoc(null); uploadedRef.current = null; }
  };
  const modal = useEntityModal({ endpoint: '/employees', fields, defaults: () => ({ skills: [], gender: 'MALE', status: 'ACTIVE', is_driver: 'N', salary_currency: 'USD', join_date: new Date().toISOString().slice(0, 10), allowance: '0' }),
    onSaved: (e) => { setReload((r) => r + 1); if (e?.id) navigate(`/employees/${e.id}`, { state: e.new_login ? { newLogin: e.new_login } : undefined }); }, titleNew: t('addEmployee'), titleEdit: t('edit'),
    beforeSave: uploadScan, afterSave: saveOcr, onClose: () => { setScanDoc(null); setFromApp(null); uploadedRef.current = null; },
    top: ({ setValues, editing }) => {
      setFormRef.current = setValues;
      if (editing) return null;
      if (fromApp && !scanDoc) {
        return (
          <div className="flex items-center gap-3 rounded-2xl border border-green-200 bg-green-50 p-3">
            {fromApp.photo && <img src={fromApp.photo} alt="" className="h-14 w-12 rounded-lg object-cover ring-1 ring-black/10" />}
            <div className="text-sm text-green-800"><b>{km ? 'ពីពាក្យស្នើសុំការងារ' : 'From job application'} {fromApp.app_no}</b><br />
              <span className="text-xs">{km ? 'រូបប័ណ្ណ និងរូបថតនឹងភ្ជាប់ទៅបុគ្គលិកថ្មី។ សូមបំពេញប្រាក់ខែ ហើយរក្សាទុក។' : 'The card and the photo are attached to the new employee. Fill in the salary and save.'}</span></div>
          </div>
        );
      }
      return <ScanBanner km={km} doc={scanDoc} onScan={() => setScanOpen(true)} onRemove={() => setScanDoc(null)} />;
    } });
  const seePay = can('employees', 'salary');

  useEffect(() => {
    if (params.get('new') && can('employees', 'edit') && canSalary) {
      const app = location.state?.fromApplication;
      if (app) { setFromApp(app); modal.openNew(app.prefill); } else modal.openNew();
      params.delete('new'); setParams(params, { replace: true });
    } // eslint-disable-next-line
  }, []);

  const columns = [
    { key: 'emp_code', label: 'ID', sortable: true, render: (r) => <span className="font-mono text-xs font-bold text-navy-700">{r.emp_code}</span> },
    { key: 'name_en', label: t('employee'), sortable: true, exportValue: (r) => `${r.name_en} / ${r.name_km}`,
      render: (r) => <div className="flex items-center gap-3"><Avatar name={r.name_en} src={r.photo_url} /><div><div className="font-semibold text-slate-800">{lang === 'km' ? r.name_km : r.name_en}</div><div className="text-xs text-slate-400">{lang === 'km' ? r.name_en : r.name_km}</div></div></div> },
    { key: 'position_name', label: t('position'), render: (r) => <div><div className="text-slate-700">{tr(r, 'position_name')}</div><div className="text-xs text-slate-400">{r.department}</div></div> },
    { key: 'current_project', label: t('currentProject'), render: (r) => <span className="text-xs text-slate-600">{r.current_project || '—'}</span> },
    { key: 'phone', label: t('phone') },
    { key: 'join_date', label: t('joinDate'), sortable: true, render: (r) => date(r.join_date, lang) },
    ...(seePay ? [{ key: 'basic_salary', label: t('basic'), type: 'money', align: 'right', sortable: true, render: (r) => <b className="text-navy-800">{money(r.basic_salary, r.salary_currency)}</b> }] : []),
    { key: 'status', label: t('status'), render: (r) => <Badge status={r.status} /> },
  ];

  return (
    <>
      <PageHeader icon={Users} title={t('employees')} subtitle={lang === 'km' ? 'គ្រប់គ្រងព័ត៌មានបុគ្គលិក ប្រាក់ខែ និងឯកសារ' : 'Manage staff records, salaries and documents'}
        actions={<>
          <div className="flex rounded-lg border border-slate-200 bg-white p-0.5">
            <button onClick={() => setView('table')} className={`rounded-md p-1.5 ${view === 'table' ? 'bg-navy-800 text-white' : 'text-slate-500'}`} aria-label="Table"><List className="size-4" /></button>
            <button onClick={() => setView('grid')} className={`rounded-md p-1.5 ${view === 'grid' ? 'bg-navy-800 text-white' : 'text-slate-500'}`} aria-label="Cards"><LayoutGrid className="size-4" /></button>
            <button onClick={() => setView('idcards')} className={`rounded-md p-1.5 ${view === 'idcards' ? 'bg-navy-800 text-white' : 'text-slate-500'}`} aria-label="ID cards" title={km ? 'កាតបុគ្គលិក' : 'ID cards'}><CreditCard className="size-4" /></button>
          </div>
          <Button variant="outline" icon={Printer} loading={printing} onClick={printAll}>{km ? 'បោះពុម្ពកាត' : 'Print ID cards'}</Button>
          {can('employees', 'edit') && canSalary && <Button icon={Plus} onClick={() => modal.openNew()}>{t('addEmployee')}</Button>}
        </>} />
      {view === 'table' ? (
        <DataTable columns={columns} reloadKey={reload} exportName={can('employees', 'export') ? 'Employees' : undefined} onRowClick={(r) => navigate(`/employees/${r.id}`)}
          fetcher={(p) => api.get('/employees', { ...p, q: p.q || params.get('q') || undefined })} filterValues={{ status, position_id: position }}
          filters={<>
            <Select className="w-40" value={status} onChange={(e) => setStatus(e.target.value)} placeholder={t('all')} options={enumOpts(STATUSES, label)} />
            <Select className="w-52" value={position} onChange={(e) => setPosition(e.target.value)} placeholder={t('position')} options={posOpts(lookups || {})} />
          </>} />
      ) : view === 'idcards' ? <IdCardGallery status={status} position={position} reload={reload} company={company} onOpen={(id) => navigate(`/employees/${id}`)} />
        : <EmployeeGrid status={status} reload={reload} onOpen={(id) => navigate(`/employees/${id}`)} />}
      {modal.modal}
      {printer.node}
      <CardScanDialog open={scanOpen} onClose={() => setScanOpen(false)}
        onApply={({ values, document }) => {
          // A driving licence also fills the driver fields (still editable before saving).
          const lic = document.type === 'DRIVING_LICENSE' ? { is_driver: 'Y', licence_no: document.number || '', licence_class: document.fields.license_class || '', licence_expiry: document.expiry_date || '' } : {};
          setFormRef.current?.((v) => ({ ...v, ...values, ...lic, skills: lic.is_driver ? [...new Set([...(v.skills || []), 'DRIVE_CAR'])] : v.skills })); setScanDoc(document); toast.success(km ? 'បានបំពេញព័ត៌មានពីប័ណ្ណ — សូមពិនិត្យមុនរក្សាទុក' : 'Filled in from the card — please check before saving'); }} />
    </>
  );
}

function EmployeeGrid({ status, reload, onOpen }) {
  const { lang, tr } = useI18n();
  const [rows, setRows] = useState(null);
  useEffect(() => { api.get('/employees', { status, limit: 100 }).then((r) => setRows(r.rows)); }, [status, reload]);
  if (!rows) return <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 8 }).map((_, i) => <div key={i} className="skeleton h-44 rounded-2xl" />)}</div>;
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
      {rows.map((r) => (
        <button key={r.id} onClick={() => onOpen(r.id)} className="group rounded-2xl glass-card p-5 text-left shadow-sm transition hover:-translate-y-1 hover:shadow-lg">
          <div className="flex items-center gap-3">
            <Avatar name={r.name_en} src={r.card_photo || r.photo_url} size={52} />
            <div className="min-w-0"><div className="truncate font-bold text-navy-800">{lang === 'km' ? r.name_km : r.name_en}</div><div className="truncate text-xs text-slate-500">{tr(r, 'position_name')}</div></div>
          </div>
          <div className="mt-4 flex items-center justify-between text-xs"><span className="font-mono font-bold text-navy-700">{r.emp_code}</span><Badge status={r.status} /></div>
          <div className="mt-2 truncate text-xs text-slate-500">{r.current_project || r.department}</div>
        </button>
      ))}
    </div>
  );
}

/** Every employee's ID card, turning over on click. */
function IdCardGallery({ status, position, reload, company, onOpen }) {
  const { lang } = useI18n();
  const [rows, setRows] = useState(null);
  useEffect(() => { api.get('/employees', { status: status || undefined, position_id: position || undefined, limit: 200 }).then((r) => setRows(r.rows)); }, [status, position, reload]);
  if (!rows) return <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="skeleton h-[340px] rounded-3xl" />)}</div>;
  return (
    <>
      <p className="mb-4 text-sm text-slate-500">{lang === 'km' ? 'ចុចលើកាតដើម្បីបង្វិលមើលខាងក្រោយ · ចុចឈ្មោះដើម្បីបើកប្រវត្តិរូប' : 'Click a card to turn it over · click the name to open the profile'}</p>
      <div className="grid justify-items-center gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
        {rows.map((r, i) => (
          <div key={r.id} className="flex flex-col items-center gap-2 animate-[fadeup_.5s_both]" style={{ animationDelay: `${Math.min(i, 12) * 40}ms` }}>
            <FlipCard e={r} company={company} scale={0.62} />
            <button onClick={() => onOpen(r.id)} className="text-sm font-semibold text-slate-600 hover:text-navy-800 hover:underline">{r.emp_code} · {lang === 'km' ? r.name_km : r.name_en}</button>
          </div>
        ))}
      </div>
    </>
  );
}
