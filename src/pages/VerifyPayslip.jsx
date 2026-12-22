import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ShieldCheck, ShieldX } from 'lucide-react';
import { BrandMark } from '../components/brand.jsx';
import { Spinner } from '../components/ui.jsx';
import { apiUrl } from '../lib/api.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Public page: confirms a payslip was issued by the company. Never shows salary amounts.
export default function VerifyPayslip() {
  const { token } = useParams();
  const [state, setState] = useState({ loading: true });
  useEffect(() => {
    fetch(apiUrl(`/api/public/verify/payslip/${encodeURIComponent(token)}`))
      .then(async (r) => setState({ loading: false, data: r.status === 429 ? { valid: false, limited: true } : await r.json().catch(() => ({ valid: false })) }))
      .catch(() => setState({ loading: false, data: { valid: false } }));
  }, [token]);
  const d = state.data;
  const period = d?.period ? `${MONTHS[Number(d.period.slice(5, 7)) - 1]} ${d.period.slice(0, 4)}` : '';
  return (
    <div className="nav-dark grid min-h-screen place-items-center bg-gradient-to-br from-navy-900 via-navy-800 to-navy-700 p-4">
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl">
        <div className="flex items-center gap-3 bg-navy-900 px-6 py-4 text-white">
          <BrandMark className="h-9 w-auto" />
          <div><div className="text-sm font-bold">Payslip verification</div><div className="font-khmer text-xs text-slate-300">ការផ្ទៀងផ្ទាត់បង្កាន់ដៃប្រាក់ខែ</div></div>
        </div>
        <div className="p-6">
          {state.loading ? <div className="grid place-items-center py-10"><Spinner className="size-8" /></div> : d?.valid ? (
            <>
              <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring' }} className="mx-auto mb-4 grid size-20 place-items-center rounded-full bg-green-100 text-green-600"><ShieldCheck className="size-10" /></motion.div>
              <h1 className="text-center text-xl font-extrabold text-green-700">Authentic payslip</h1>
              <p className="mb-5 text-center font-khmer text-sm text-green-700">បង្កាន់ដៃនេះត្រឹមត្រូវ</p>
              <dl className="space-y-2 text-sm">
                {[['Issued by', d.company], ['Payslip no.', d.payslip_no], ['Period', period], ['Employee', `${d.employee_name} (${d.employee_code})`], ['Status', d.status]].map(([k, v]) => (
                  <div key={k} className="flex justify-between border-b border-dashed border-slate-200 py-1.5"><dt className="text-slate-500">{k}</dt><dd className="font-semibold text-slate-800">{v}</dd></div>
                ))}
              </dl>
              <p className="mt-5 text-center text-xs text-slate-400">Salary amounts are never shown here. Compare the payslip number with the printed document.</p>
            </>
          ) : (
            <>
              <div className="mx-auto mb-4 grid size-20 place-items-center rounded-full bg-red-100 text-red-600"><ShieldX className="size-10" /></div>
              <h1 className="text-center text-xl font-extrabold text-red-700">{d?.limited ? 'Too many checks — try again in a minute' : 'Not a valid payslip'}</h1>
              <p className="mt-2 text-center font-khmer text-sm text-red-600">មិនមែនជាបង្កាន់ដៃត្រឹមត្រូវទេ</p>
              <p className="mt-4 text-center text-xs text-slate-500">This code was not issued by the company. The document may be altered or forged.</p>
            </>
          )}
        </div>
      </motion.div>
    </div>
  );
}
