// Employment registration letter (លិខិតបញ្ជាក់ការចុះឈ្មោះចូលបម្រើការងារ): printable A4, signed digitally by the
// employee and by the company (HR). Route /employees/:id/letter for HR, /my/letter for the employee themself.
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Printer, PenLine, ShieldCheck, AlertTriangle } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { date, money } from '../lib/format.js';
import { BrandMark } from '../components/brand.jsx';
import { Button, ErrorBox, Field, Input, Loading, Modal, useAsync, useToast } from '../components/ui.jsx';
import SignaturePad from '../components/SignaturePad.jsx';

const KH_DIGITS = '០១២៣៤៥៦៧៨៩';
const kh = (s) => String(s ?? '').replace(/\d/g, (d) => KH_DIGITS[d]);
const khDate = (iso) => {
  if (!iso) return '—';
  const [y, m, d] = String(iso).slice(0, 10).split('-');
  const months = ['មករា', 'កុម្ភៈ', 'មីនា', 'មេសា', 'ឧសភា', 'មិថុនា', 'កក្កដា', 'សីហា', 'កញ្ញា', 'តុលា', 'វិច្ឆិកា', 'ធ្នូ'];
  return `ថ្ងៃទី${kh(Number(d))} ខែ${months[Number(m) - 1]} ឆ្នាំ${kh(y)}`;
};

export default function RegistrationLetter({ self = false }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const { company, can, user } = useAuth();
  const { lang } = useI18n();
  const toast = useToast();
  const base = self ? '/me/registration-letter' : `/employees/${id}/registration-letter`;
  const q = useAsync(() => api.get(base), [base]);
  const [sign, setSign] = useState(null); // { party, signer_name, signer_title, image }
  const canSign = (party) => (self ? party === 'EMPLOYEE' : can('employees', 'edit'));

  if (q.error) return <ErrorBox error={q.error} onRetry={q.reload} />;
  if (!q.data) return <Loading rows={8} />;
  const { facts: f, signatures: s, fingerprint, complete } = q.data;
  const title = f.gender === 'FEMALE' ? 'លោកស្រី' : 'លោក';
  const pos = f.position_km || f.position_en || '—';

  const openSign = (party) => setSign({
    party, image: null,
    signer_name: party === 'EMPLOYEE' ? f.name_km || f.name_en : (lang === 'km' ? user?.nameKm || user?.name : user?.name) || '',
    signer_title: party === 'EMPLOYEE' ? pos : (lang === 'km' ? 'តំណាងក្រុមហ៊ុន / ធនធានមនុស្ស' : 'Company representative / HR'),
  });
  const save = async () => {
    try {
      const data = await api.post(`${base}/sign`, sign);
      q.setData(data);
      toast.success(lang === 'km' ? 'បានចុះហត្ថលេខា' : 'Signed');
      setSign(null);
    } catch (e) { toast.error(e); }
  };
  // The signer may reuse the signature saved in their own profile instead of drawing again.
  const applySaved = async () => {
    try {
      const { image } = await api.get('/auth/signature');
      if (!image) { toast.error(lang === 'km' ? 'អ្នកមិនទាន់មានហត្ថលេខាក្នុង Profile ទេ' : 'You have no saved signature yet (add one in your profile)'); return; }
      setSign((x) => ({ ...x, image, saved: true }));
    } catch (e) { toast.error(e); }
  };
  const canUseSaved = sign && ((self && sign.party === 'EMPLOYEE') || (!self && sign.party === 'EMPLOYER'));

  const rows = [
    ['អត្តលេខបុគ្គលិក', 'Employee code', f.emp_code],
    ['គោត្តនាម និងនាម', 'Full name', `${f.name_km || ''}${f.name_km && f.name_en ? ' · ' : ''}${f.name_en || ''}`],
    ['ភេទ', 'Gender', f.gender === 'FEMALE' ? 'ស្រី · Female' : f.gender === 'MALE' ? 'ប្រុស · Male' : '—'],
    ['ថ្ងៃខែឆ្នាំកំណើត', 'Date of birth', f.dob ? `${khDate(f.dob)} (${f.dob})` : '—'],
    ['លេខអត្តសញ្ញាណប័ណ្ណ', 'National ID', f.national_id || '—'],
    ['មុខតំណែង', 'Position', [f.position_km, f.position_en].filter(Boolean).join(' · ') || '—'],
    ['ផ្នែក', 'Department', f.department || '—'],
    ['ថ្ងៃចូលបម្រើការងារ', 'Start date', f.join_date ? `${khDate(f.join_date)} (${f.join_date})` : '—'],
    ...(f.basic_salary != null ? [['ប្រាក់ខែគោល', 'Basic salary', `${money(f.basic_salary, f.salary_currency)}${Number(f.allowance) ? ` + ${money(f.allowance, f.salary_currency)} (ប្រាក់ឧបត្ថម្ភ · allowance)` : ''}`]] : []),
    ['ទូរស័ព្ទ', 'Phone', f.phone || '—'],
    ['អាសយដ្ឋាន', 'Address', f.address || '—'],
  ];

  return (
    <div className="mx-auto max-w-[210mm]">
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-2">
        <Button variant="ghost" icon={ArrowLeft} onClick={() => navigate(self ? '/my' : `/employees/${id}`)}>{lang === 'km' ? 'ត្រឡប់' : 'Back'}</Button>
        <div className="flex flex-wrap gap-2">
          {['EMPLOYEE', 'EMPLOYER'].filter(canSign).map((p) => (
            <Button key={p} variant={s[p] ? 'outline' : 'primary'} icon={PenLine} onClick={() => openSign(p)}>
              {p === 'EMPLOYEE' ? (s[p] ? 'ចុះហត្ថលេខាបុគ្គលិកម្ដងទៀត' : 'បុគ្គលិកចុះហត្ថលេខា') : (s[p] ? 'ក្រុមហ៊ុនចុះហត្ថលេខាម្ដងទៀត' : 'ក្រុមហ៊ុនចុះហត្ថលេខា')}
            </Button>
          ))}
          <Button variant="navy" icon={Printer} onClick={() => window.print()}>{lang === 'km' ? 'បោះពុម្ព' : 'Print'} / PDF</Button>
        </div>
      </div>
      {!complete && (
        <div className="no-print mb-4 flex items-center gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800 ring-1 ring-amber-200">
          <AlertTriangle className="size-5 shrink-0" />
          {lang === 'km' ? 'លិខិតនេះមិនទាន់មានហត្ថលេខាគ្រប់ភាគីទេ — ត្រូវការហត្ថលេខាបុគ្គលិក និងក្រុមហ៊ុន។' : 'Not fully signed yet — the employee and the company must both sign.'}
        </div>
      )}

      {/* ---------- the letter ---------- */}
      <article className="print-area bg-white px-[16mm] py-[14mm] font-khmer text-[13.5px] leading-relaxed text-slate-900 shadow-sm ring-1 ring-slate-200">
        <div className="text-center">
          <div className="font-bold">ព្រះរាជាណាចក្រកម្ពុជា</div>
          <div className="font-bold">ជាតិ សាសនា ព្រះមហាក្សត្រ</div>
          <div className="mx-auto mt-1 w-28 border-b-2 border-double border-slate-700" />
        </div>
        <div className="mt-4 flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            {company?.company_logo ? <img src={company.company_logo} alt="" className="h-14 w-auto" /> : <BrandMark className="h-12 w-auto" />}
            <div>
              <div className="font-bold">{company?.company_name_km || company?.company_name_en}</div>
              <div className="text-xs text-slate-600">{company?.company_name_en}</div>
              <div className="text-xs text-slate-500">{company?.company_address}</div>
            </div>
          </div>
          <div className="text-right text-xs text-slate-600">
            <div className="whitespace-nowrap">លេខ / No.: <b className="font-mono text-slate-900">{f.reg_letter_no || '—'}</b></div>
            <div>{company?.company_phone}</div>
          </div>
        </div>

        <h1 className="mt-6 text-center text-lg font-bold">លិខិតបញ្ជាក់ការចុះឈ្មោះចូលបម្រើការងារ</h1>
        <div className="text-center text-xs font-semibold uppercase tracking-wide text-slate-500">Employment Registration Letter</div>

        <p className="mt-5 indent-10">
          {company?.company_name_km || company?.company_name_en} សូមបញ្ជាក់ថា {title} <b>{f.name_km || f.name_en}</b> ត្រូវបានចុះឈ្មោះចូលបម្រើការងារជាផ្លូវការ
          ក្នុងមុខតំណែងជា <b>{pos}</b>{f.department ? <> នៃផ្នែក <b>{f.department}</b></> : null} ចាប់ពី <b>{khDate(f.join_date)}</b> តទៅ ដោយមានព័ត៌មានលម្អិតដូចខាងក្រោម៖
        </p>

        <table className="mt-3 w-full border-collapse text-[13px]">
          <tbody>
            {rows.map(([k, en, v]) => (
              <tr key={en} className="border border-slate-300">
                <td className="w-[38%] bg-slate-50 px-3 py-1.5 align-top"><div className="font-semibold">{k}</div><div className="text-[10.5px] text-slate-500">{en}</div></td>
                <td className="px-3 py-1.5 align-top">{v}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <p className="mt-4 indent-10">
          បុគ្គលិកខាងលើបានយល់ព្រមគោរពតាមបទបញ្ជាផ្ទៃក្នុង វិធានសុវត្ថិភាពការដ្ឋាន និងលក្ខខណ្ឌការងាររបស់ក្រុមហ៊ុន ព្រមទាំងបញ្ជាក់ថា
          ព័ត៌មាន និងឯកសារដែលបានផ្តល់ជូនទាំងអស់ពិតជាត្រឹមត្រូវ។ ក្រុមហ៊ុនទទួលស្គាល់ការចុះឈ្មោះនេះ និងនឹងអនុវត្តសិទ្ធិ និងកាតព្វកិច្ចស្របតាមច្បាប់ស្ដីពីការងារនៃព្រះរាជាណាចក្រកម្ពុជា។
        </p>
        <p className="mt-2 text-[11.5px] italic text-slate-500">
          The company confirms that the person above is registered as an employee from the start date shown. The employee agrees to follow the company rules,
          site safety rules and conditions of work, and confirms the information and documents given are true.
        </p>

        <div className="mt-8 grid grid-cols-2 gap-8">
          <SignBox heading="ហត្ថលេខាបុគ្គលិក" en="Employee" sig={s.EMPLOYEE} />
          <SignBox heading="តំណាងក្រុមហ៊ុន" en="For the company" sig={s.EMPLOYER} />
        </div>

        <div className="mt-8 flex items-center gap-2 border-t border-slate-200 pt-2 text-[10.5px] text-slate-500">
          <ShieldCheck className="size-3.5 shrink-0 text-green-600" />
          <span>
            ចុះហត្ថលេខាជាឌីជីថលតាមប្រព័ន្ធ RCCMS · Digitally signed in RCCMS · Fingerprint <span className="font-mono">{fingerprint}</span>
            {complete ? '' : ' · មិនទាន់ពេញលេញ / incomplete'}
          </span>
        </div>
      </article>

      <Modal open={!!sign} onClose={() => setSign(null)} size="md"
        title={sign?.party === 'EMPLOYEE' ? 'ហត្ថលេខាបុគ្គលិក · Employee signature' : 'ហត្ថលេខាក្រុមហ៊ុន · Company signature'}
        footer={<><Button variant="outline" onClick={() => setSign(null)}>{lang === 'km' ? 'បោះបង់' : 'Cancel'}</Button>
          <Button icon={PenLine} disabled={!sign?.image || (sign?.signer_name || '').trim().length < 2} onClick={save}>{lang === 'km' ? 'រក្សាទុកហត្ថលេខា' : 'Save signature'}</Button></>}>
        {sign && (
          <div className="space-y-3">
            {sign.party === 'EMPLOYEE' && !self && (
              <p className="rounded-lg bg-sky-50 px-3 py-2 text-xs text-sky-800">{lang === 'km' ? 'សូមឲ្យបុគ្គលិកចុះហត្ថលេខាដោយខ្លួនឯងនៅលើអេក្រង់នេះ។' : 'Hand the screen to the employee to sign in person.'}</p>
            )}
            {canUseSaved && (
              <div className="flex justify-end">
                <Button size="sm" variant="outline" icon={PenLine} onClick={applySaved}>{lang === 'km' ? 'ប្រើហត្ថលេខាដែលខ្ញុំរក្សាទុក' : 'Use my saved signature'}</Button>
              </div>
            )}
            {sign.saved ? (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <img src={sign.image} alt="signature" className="max-h-24" />
                <Button size="sm" variant="ghost" onClick={() => setSign((x) => ({ ...x, image: null, saved: false }))}>{lang === 'km' ? 'គូរដោយដៃវិញ' : 'Draw instead'}</Button>
              </div>
            ) : (
              <SignaturePad onChange={(image) => setSign((x) => ({ ...x, image, saved: false }))} label={lang === 'km' ? 'ចុះហត្ថលេខានៅទីនេះ' : 'Sign here'} />
            )}
            <Field label={lang === 'km' ? 'ឈ្មោះពេញ' : 'Full name'} required>
              <Input value={sign.signer_name} onChange={(e) => setSign((x) => ({ ...x, signer_name: e.target.value }))} />
            </Field>
            <Field label={lang === 'km' ? 'តួនាទី' : 'Title'}>
              <Input value={sign.signer_title || ''} onChange={(e) => setSign((x) => ({ ...x, signer_title: e.target.value }))} />
            </Field>
            <p className="text-[11px] text-slate-500">{lang === 'km'
              ? 'ការចុចរក្សាទុក មានន័យថាអ្នកយល់ព្រមចុះហត្ថលេខាលើលិខិតនេះ។ ប្រព័ន្ធកត់ត្រាពេលវេលា និងព័ត៌មានក្នុងលិខិតនៅពេលចុះហត្ថលេខា។'
              : 'Saving means you sign this letter. The time and the letter\'s details at signing are recorded.'}</p>
          </div>
        )}
      </Modal>
    </div>
  );
}

function SignBox({ heading, en, sig }) {
  return (
    <div className="text-center">
      <div className="font-bold">{heading}</div>
      <div className="text-[10.5px] text-slate-500">{en}</div>
      <div className="mx-auto mt-1 grid h-24 w-full max-w-[64mm] place-items-center">
        {sig ? <img src={sig.image} alt="" className="max-h-24 max-w-full object-contain" /> : <span className="text-xs text-slate-300">(មិនទាន់ចុះហត្ថលេខា)</span>}
      </div>
      <div className="mx-auto max-w-[64mm] border-t border-dotted border-slate-500 pt-1">
        <div className="font-semibold">{sig?.signer_name || '...........................'}</div>
        {sig?.signer_title && <div className="text-[11px] text-slate-600">{sig.signer_title}</div>}
        {sig && <div className="text-[10.5px] text-slate-500">{khDate(sig.signed_at)} · {new Date(sig.signed_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Phnom_Penh' })}</div>}
        {sig && !sig.current && <div className="no-print mt-1 text-[10.5px] font-semibold text-amber-700">⚠ ព័ត៌មានបានផ្លាស់ប្តូរក្រោយចុះហត្ថលេខា — សូមចុះហត្ថលេខាម្ដងទៀត</div>}
      </div>
    </div>
  );
}
