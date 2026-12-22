import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ShieldCheck, ShieldX, ShieldAlert, Users, Briefcase, Building2, Wrench, Crown } from 'lucide-react';
import { skillByCode } from '../../shared/skills.js';
import { BrandMark } from '../components/brand.jsx';
import { Spinner } from '../components/ui.jsx';
import { apiUrl } from '../lib/api.js';

// Public page behind the QR on the employee ID card: is the card genuine, does the person still work here,
// and who are they at work (name, position, department, crew, skills). No salary, phone, ID number or address.
export default function VerifyCard() {
  const { token } = useParams();
  const [state, setState] = useState({ loading: true });
  useEffect(() => {
    fetch(apiUrl(`/api/public/verify/employee/${encodeURIComponent(token)}`))
      .then(async (r) => setState({ loading: false, data: r.status === 429 ? { valid: false, limited: true } : await r.json().catch(() => ({ valid: false })) }))
      .catch(() => setState({ loading: false, data: { valid: false } }));
  }, [token]);
  const d = state.data;
  const ok = d?.valid && d.active;
  const tone = ok ? 'green' : d?.valid ? 'amber' : 'red';
  const Icon = ok ? ShieldCheck : d?.valid ? ShieldAlert : ShieldX;
  const tones = { green: 'bg-green-100 text-green-600', amber: 'bg-amber-100 text-amber-600', red: 'bg-red-100 text-red-600' };
  const text = { green: 'text-green-700', amber: 'text-amber-700', red: 'text-red-700' };
  const skills = (d?.skills || []).map((c) => skillByCode[c]).filter(Boolean);
  const initials = (d?.employee_name || '').split(' ').map((w) => w[0]).slice(0, 2).join('');

  return (
    <div className="nav-dark grid min-h-screen place-items-center bg-gradient-to-br from-navy-900 via-navy-800 to-navy-700 p-4">
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl">
        <div className="flex items-center gap-3 bg-navy-900 px-6 py-4 text-white">
          <BrandMark className="h-9 w-auto" />
          <div><div className="font-khmer text-sm font-bold">ការផ្ទៀងផ្ទាត់កាតបុគ្គលិក</div><div className="text-xs text-slate-300">Employee ID card check{d?.company ? ` · ${d.company}` : ''}</div></div>
        </div>
        <div className="p-6">
          {state.loading ? <div className="grid place-items-center py-10"><Spinner className="size-8" /></div> : !d?.valid ? (
            <>
              <div className={`mx-auto mb-4 grid size-20 place-items-center rounded-full ${tones.red}`}><ShieldX className="size-10" /></div>
              <h1 className="text-center text-xl font-extrabold text-red-700">{d?.limited ? 'Too many checks — try again in a minute' : 'Not a valid card'}</h1>
              <p className="mb-3 text-center font-khmer text-sm text-red-700">{d?.limited ? 'ពិនិត្យញឹកញាប់ពេក — សូមព្យាយាមម្ដងទៀតក្រោយមួយនាទី' : 'កាតនេះមិនត្រឹមត្រូវទេ'}</p>
              <p className="text-center text-xs text-slate-500">This code was not issued by the company. The card may be fake or altered.</p>
            </>
          ) : (
            <>
              {/* Who */}
              <div className="flex items-center gap-4">
                <div className="relative shrink-0">
                  {d.photo
                    ? <img src={d.photo} alt="" className="size-20 rounded-2xl object-cover ring-2 ring-slate-200" />
                    : <div className="grid size-20 place-items-center rounded-2xl bg-navy-800 text-2xl font-bold text-white">{initials}</div>}
                  <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', delay: 0.2 }}
                    className={`absolute -bottom-2 -right-2 grid size-8 place-items-center rounded-full ring-4 ring-white ${tones[tone]}`}><Icon className="size-5" /></motion.div>
                </div>
                <div className="min-w-0">
                  <div className="font-khmer text-lg font-bold leading-tight text-slate-900">{d.employee_name_km || d.employee_name}</div>
                  <div className="text-sm font-semibold text-slate-600">{d.employee_name}</div>
                  <div className="text-xs text-slate-400">{d.employee_code}</div>
                </div>
              </div>

              <div className={`mt-4 rounded-xl px-3 py-2 text-center text-sm font-semibold ${ok ? 'bg-green-50' : 'bg-amber-50'} ${text[tone]}`}>
                <span className="font-khmer">{ok ? 'កាតពិត · កំពុងធ្វើការជាមួយក្រុមហ៊ុន' : 'កាតពិត ប៉ុន្តែលែងសកម្មហើយ'}</span>
                <span className="block text-xs font-normal">{ok ? 'Genuine card — currently employed' : `Genuine card — no longer active (${d.status})`}</span>
              </div>

              {/* Work */}
              <dl className="mt-4 space-y-2.5 text-sm">
                <Row icon={Briefcase} km="មុខតំណែង" en="Position" value={[d.position_km, d.position_en].filter(Boolean).join(' · ') || '—'} />
                <Row icon={Building2} km="ផ្នែក" en="Department" value={d.department || '—'} />
                <Row icon={Users} km="ក្រុម" en="Crew" value={d.crew ? (
                  <span>
                    {d.crew.code} · {d.crew.name}
                    {d.crew.role === 'FOREMAN' && <span className="ml-1.5 inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-700"><Crown className="size-3" /><span className="font-khmer">មេក្រុម</span></span>}
                    {d.crew.project && <span className="block text-xs font-normal text-slate-500">{d.crew.project}</span>}
                  </span>
                ) : <span className="font-khmer font-normal text-slate-400">មិនទាន់នៅក្នុងក្រុម</span>} />
              </dl>

              <div className="mt-4">
                <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-slate-500"><Wrench className="size-4 text-navy-700" /><span className="font-khmer">ជំនាញ</span> · Skills</div>
                {skills.length ? (
                  <div className="flex flex-wrap gap-1.5">
                    {skills.map((s) => (
                      <span key={s.code} className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-navy-800 ring-1 ring-blue-100">
                        <span>{s.emoji}</span><span className="font-khmer">{s.km}</span><span className="font-normal text-slate-500">· {s.en}</span>
                      </span>
                    ))}
                  </div>
                ) : <p className="font-khmer text-sm text-slate-400">មិនទាន់កំណត់ជំនាញ</p>}
              </div>

              <p className="mt-5 text-center text-xs text-slate-400">
                <span className="font-khmer">ប្រៀបធៀបរូប និងលេខកូដជាមួយកាតនៅមុខអ្នក។</span> Compare the photo and code with the card in front of you.
              </p>
            </>
          )}
        </div>
      </motion.div>
    </div>
  );
}

function Row({ icon: Icon, km, en, value }) {
  return (
    <div className="flex items-start gap-3 border-b border-dashed border-slate-200 pb-2">
      <Icon className="mt-0.5 size-4 shrink-0 text-navy-700" />
      <dt className="w-24 shrink-0 text-slate-500"><span className="font-khmer">{km}</span><span className="block text-[10px]">{en}</span></dt>
      <dd className="min-w-0 flex-1 font-semibold text-slate-800">{value}</dd>
    </div>
  );
}
