// Public document check (no login): /verify-doc?no=IVP-2026-0004&code=123456 (from the QR) or typed by hand.
// Works for the interview-pass certificate and printed crew expense statements.
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { BadgeCheck, FileSearch, ShieldAlert, ShieldX, Clock } from 'lucide-react';
import { api } from '../lib/api.js';
import { useI18n } from '../lib/i18n.jsx';
import { BrandMark } from '../components/brand.jsx';
import LangSwitch from '../components/LangSwitch.jsx';
import { SkillChips } from '../components/SkillPicker.jsx';
import { Button, Field, Input } from '../components/ui.jsx';

const KIND = { INTERVIEW_PASS: ['Interview pass certificate', 'លិខិតបញ្ជាក់ការជាប់សម្ភាសន៍'], CREW_STATEMENT: ['Crew expense statement', 'របាយការណ៍ចំណាយក្រុម'] };
const CAT = { WAGES: ['Crew wages', 'ប្រាក់ឈ្នួលក្រុម'], SALARY: ['Salaries', 'ប្រាក់ខែ'], FUEL: ['Fuel', 'ប្រេងឥន្ធនៈ'], MAINTENANCE: ['Maintenance', 'ជួសជុល'], OTHER: ['Other expenses', 'ចំណាយផ្សេងៗ'] };
const usd = (n) => `$${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function VerifyDoc() {
  const [sp, setSp] = useSearchParams();
  const { lang } = useI18n();
  const km = lang === 'km';
  const L = (en, kh) => (km ? kh : en);
  const [no, setNo] = useState(sp.get('no') || '');
  const [code, setCode] = useState(sp.get('code') || '');
  const [res, setRes] = useState(null); // { ok, data } | { ok:false, error }
  const [busy, setBusy] = useState(false);
  const fmt = (d) => (d ? new Date(d).toLocaleDateString(km ? 'km-KH' : 'en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');

  const check = async (n = no, c = code) => {
    setBusy(true);
    try { setRes({ ok: true, data: await api.get(`/public/verify-doc?no=${encodeURIComponent(n.trim())}&code=${encodeURIComponent(c.replace(/\s/g, ''))}`) }); }
    catch (e) { setRes({ ok: false, error: e.status === 429 ? e.message : null }); }
    finally { setBusy(false); }
  };
  useEffect(() => { if (sp.get('no') && sp.get('code')) check(sp.get('no'), sp.get('code')); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const d = res?.ok ? res.data : null;
  const valid = d?.status === 'VALID';
  const fx = d?.facts || {};
  return (
    <div className="app-bg min-h-screen pb-10">
      <header className="flex items-center gap-3 px-4 py-4 sm:px-8">
        <Link to="/"><BrandMark className="h-10 w-auto" /></Link>
        <div className="flex-1 font-extrabold text-navy-800">{L('Verify a document', 'ផ្ទៀងផ្ទាត់ឯកសារ')}</div>
        <LangSwitch />
      </header>
      <main className="mx-auto max-w-xl space-y-4 px-4">
        <form className="glass-card rounded-3xl p-5" onSubmit={(e) => { e.preventDefault(); setSp({ no: no.trim(), code }); check(); }}>
          <div className="mb-3 flex items-center gap-3">
            <span className="grid size-11 place-items-center rounded-2xl bg-navy-800 text-white"><FileSearch className="size-5" /></span>
            <p className="text-sm text-slate-600">{L('Type the document number and the 6-digit verification code printed in the verification box, or scan its QR code.', 'វាយលេខឯកសារ និងលេខកូដផ្ទៀងផ្ទាត់ ៦ ខ្ទង់ ដែលមាននៅក្នុងប្រអប់ផ្ទៀងផ្ទាត់ ឬស្កេន QR របស់វា។')}</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-[1fr,10rem]">
            <Field label={L('Document number', 'លេខឯកសារ')}><Input value={no} onChange={(e) => setNo(e.target.value.toUpperCase())} placeholder="IVP-2026-0004" className="font-mono" /></Field>
            <Field label={L('Verification code', 'លេខកូដផ្ទៀងផ្ទាត់')}><Input value={code} onChange={(e) => setCode(e.target.value.replace(/[^\d ]/g, '').slice(0, 7))} inputMode="numeric" placeholder="000 000" className="font-mono tracking-widest" /></Field>
          </div>
          <Button type="submit" className="mt-3 w-full" loading={busy} disabled={!no.trim() || code.replace(/\D/g, '').length !== 6}>{L('Check', 'ពិនិត្យ')}</Button>
        </form>

        {res && !res.ok && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex gap-3 rounded-3xl bg-red-50 p-5 text-red-800 ring-1 ring-red-200">
            <ShieldX className="size-8 shrink-0" />
            <div><div className="font-extrabold">{L('Not verified', 'មិនត្រឹមត្រូវ')}</div>
              <div className="text-sm">{res.error || L('No document matches this number and code. The paper may be altered or fake.', 'គ្មានឯកសារណាត្រូវនឹងលេខ និងកូដនេះទេ។ ឯកសារនេះអាចត្រូវបានកែប្រែ ឬក្លែងក្លាយ។')}</div></div>
          </motion.div>
        )}

        {d && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="glass-card overflow-hidden rounded-3xl">
            <div className={valid ? 'bg-gradient-to-br from-green-500 to-emerald-600 p-5 text-white' : 'bg-gradient-to-br from-amber-500 to-orange-600 p-5 text-white'}>
              <div className="flex items-center gap-3">
                {valid ? <BadgeCheck className="size-10" /> : d.status === 'EXPIRED' ? <Clock className="size-10" /> : <ShieldAlert className="size-10" />}
                <div>
                  <div className="text-lg font-extrabold">{valid ? L('Genuine document', 'ឯកសារពិតប្រាកដ') : d.status === 'EXPIRED' ? L('Genuine, but expired', 'ឯកសារពិត ប៉ុន្តែផុតកំណត់') : L('Revoked — no longer valid', 'ត្រូវបានលុបចោល — លែងមានសុពលភាព')}</div>
                  <div className="text-sm text-white/85">{KIND[d.kind]?.[km ? 1 : 0]} · <span className="font-mono">{d.doc_no}</span></div>
                </div>
              </div>
            </div>
            <dl className="grid grid-cols-[auto,1fr] gap-x-4 gap-y-2 p-5 text-sm">
              <dt className="text-slate-500">{L('Issued by', 'ចេញដោយ')}</dt><dd className="font-semibold">{km ? fx.company_km || fx.company_en : fx.company_en || fx.company_km}</dd>
              {d.kind === 'INTERVIEW_PASS' && <>
                <dt className="text-slate-500">{L('Name', 'ឈ្មោះ')}</dt><dd className="font-semibold">{fx.name}{fx.name_en ? ` / ${fx.name_en}` : ''}</dd>
                <dt className="text-slate-500">{L('Application', 'ពាក្យ')}</dt><dd className="font-mono">{fx.app_no}</dd>
                <dt className="text-slate-500">{L('Result', 'លទ្ធផល')}</dt><dd className="font-bold text-green-700">✅ {L('Passed the interview', 'ជាប់សម្ភាសន៍')}</dd>
                <dt className="text-slate-500">{L('Date', 'កាលបរិច្ឆេទ')}</dt><dd>{fmt(fx.passed_at)}</dd>
                {fx.skills?.length > 0 && <><dt className="text-slate-500">{L('Skills', 'ជំនាញ')}</dt><dd><SkillChips value={fx.skills} /></dd></>}
              </>}
              {d.kind === 'CREW_STATEMENT' && <>
                <dt className="text-slate-500">{L('Crew', 'ក្រុម')}</dt><dd className="font-semibold">{fx.crew_code} · {fx.crew_name}</dd>
                {fx.project && <><dt className="text-slate-500">{L('Project', 'គម្រោង')}</dt><dd>{fx.project}</dd></>}
                <dt className="text-slate-500">{L('Period', 'រយៈពេល')}</dt><dd>{fmt(fx.from)} – {fmt(fx.to)}</dd>
                {Object.entries(fx.by_category || {}).filter(([, v]) => v).flatMap(([k, v]) => [<dt key={`k${k}`} className="text-slate-500">{CAT[k]?.[km ? 1 : 0] || k}</dt>, <dd key={`v${k}`} className="font-mono">{usd(v)}</dd>])}
                {fx.machines?.length > 0 && <><dt className="text-slate-500">{L('Machines', 'គ្រឿងចក្រ')}</dt><dd className="space-y-0.5">{fx.machines.map((m) => <div key={m.code} className="flex justify-between gap-2"><span>🚜 {m.code === 'SHARED' ? L('Crew fuel', 'ប្រេងរួម') : `${m.code} ${m.name || ''}`}</span><span className="font-mono">{usd(m.total)}</span></div>)}</dd></>}
                <dt className="font-bold text-slate-700">{L('Total', 'សរុប')}</dt><dd className="font-mono text-base font-extrabold text-navy-800">{usd(fx.total)} <span className="text-xs font-normal text-slate-500">({fx.lines} {L('lines', 'បន្ទាត់')})</span></dd>
              </>}
              <dt className="text-slate-500">{L('Issued', 'ថ្ងៃចេញ')}</dt><dd>{fmt(d.issued_at)}</dd>
              <dt className="text-slate-500">{L('Valid until', 'មានសុពលភាពដល់')}</dt><dd>{fmt(d.expires_at)}</dd>
            </dl>
            <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">{L('Compare these details with the paper. If anything differs, the paper was changed.', 'សូមប្រៀបធៀបព័ត៌មាននេះជាមួយឯកសារក្រដាស។ បើខុសគ្នា មានន័យថាឯកសារត្រូវបានកែប្រែ។')} · {L('Checked', 'បានពិនិត្យ')} {d.checks}×</p>
          </motion.div>
        )}
      </main>
    </div>
  );
}

/** The verification box printed on documents (like a bank statement's): number, code, QR to /verify-doc. */
export function VerifyBox({ docNo, code, expires, km, className = '' }) {
  const url = `${window.location.origin}/verify-doc?no=${encodeURIComponent(docNo)}&code=${code}`;
  const L = (en, kh) => (km ? kh : en);
  return (
    <div className={`overflow-hidden rounded-xl border-2 border-navy-800 bg-white text-slate-700 ${className}`}>
      <div className="flex items-center gap-2 bg-navy-800 px-3 py-2 text-white">
        <BadgeCheck className="size-6 shrink-0" />
        <div className="leading-tight"><div className="text-sm font-extrabold">{L('Document verification', 'ការផ្ទៀងផ្ទាត់ឯកសារ')}</div>
          {expires && <div className="text-[11px] text-white/80">{L('Expires on', 'ផុតកំណត់')}: {new Date(expires).toLocaleDateString('en-GB')}</div>}</div>
      </div>
      <div className="p-3 text-xs">
        <div>{L('Visit', 'ចូលទៅ')} <span className="font-semibold underline">{window.location.host}/verify-doc</span> {L('and enter:', 'ហើយបញ្ចូល៖')}</div>
        <ul className="mt-1 space-y-0.5">
          <li>▪ {L('Document no.', 'លេខឯកសារ')}: <b className="font-mono text-navy-800">{docNo}</b></li>
          <li>▪ {L('Verification code', 'លេខកូដផ្ទៀងផ្ទាត់')}: <b className="font-mono text-navy-800">{code.slice(0, 3)} {code.slice(3)}</b></li>
        </ul>
        <div className="my-2 flex items-center gap-2 text-[10px] text-slate-400"><span className="h-px flex-1 bg-slate-300" />{L('or', 'ឬ')}<span className="h-px flex-1 bg-slate-300" /></div>
        <div className="flex items-center gap-3">
          <QR value={url} />
          <span>{L('Scan this QR code with any phone camera', 'ស្កេន QR នេះដោយកាមេរ៉ាទូរស័ព្ទណាមួយ')}</span>
        </div>
      </div>
    </div>
  );
}

function QR({ value }) {
  const [C, setC] = useState(null);
  useEffect(() => { import('qrcode.react').then((m) => setC(() => m.QRCodeSVG)); }, []);
  return C ? <C value={value} size={72} level="M" marginSize={0} className="shrink-0" /> : <div className="size-[72px] shrink-0 rounded bg-slate-100" />;
}
