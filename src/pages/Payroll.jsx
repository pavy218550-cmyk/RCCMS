import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Banknote, Calculator, ChevronRight, Users, AlertTriangle } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { display, monthLabel, thisMonth } from '../lib/format.js';
import { Badge, Button, Card, Empty, ErrorBox, Field, Input, Loading, Modal, PageHeader, useAsync, useToast } from '../components/ui.jsx';

export const STEPS = ['DRAFT', 'REVIEW', 'APPROVED', 'LOCKED', 'PAID'];

export function Stepper({ status, compact }) {
  const idx = STEPS.indexOf(status);
  return (
    <div className="flex items-center gap-1">
      {STEPS.map((s, i) => (
        <div key={s} className="flex flex-1 items-center gap-1">
          <motion.div initial={{ scale: 0.6 }} animate={{ scale: 1 }} transition={{ delay: i * 0.05 }}
            className={`grid shrink-0 place-items-center rounded-full font-bold ${compact ? 'size-5 text-[9px]' : 'size-7 text-xs'} ${status === 'CANCELLED' ? 'bg-slate-200 text-slate-400' : i < idx ? 'bg-ok text-white' : i === idx ? 'bg-brand text-navy-800 ring-4 ring-amber-100' : 'bg-slate-100 text-slate-400'}`}>
            {i + 1}
          </motion.div>
          {!compact && <span className={`hidden text-xs font-semibold md:inline ${i <= idx ? 'text-navy-800' : 'text-slate-400'}`}>{s}</span>}
          {i < STEPS.length - 1 && <div className={`h-0.5 flex-1 rounded ${i < idx && status !== 'CANCELLED' ? 'bg-ok' : 'bg-slate-200'}`} />}
        </div>
      ))}
    </div>
  );
}

export default function Payroll() {
  const { can, currency, rate } = useAuth();
  const { t, lang } = useI18n();
  const km = lang === 'km';
  const navigate = useNavigate();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const { data, error, loading, reload } = useAsync(() => api.get('/payroll/periods'), []);
  const [gen, setGen] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (params.get('new') && can('payroll', 'edit')) { setGen({ month: thisMonth() }); params.delete('new'); setParams(params, { replace: true }); } // eslint-disable-next-line
  }, []);

  const generate = async () => {
    setBusy(true);
    try {
      const r = await api.post('/payroll/periods', { period_month: gen.month });
      toast.success(km ? 'បានគណនាប្រាក់ខែ' : 'Payroll generated');
      navigate(`/payroll/${r.id}`);
    } catch (e) { setGen((g) => ({ ...g, error: e })); } finally { setBusy(false); }
  };

  const rows = data?.rows || [];
  return (
    <>
      <PageHeader icon={Banknote} title={t('payroll')}
        subtitle={km ? 'ព្រាង → ពិនិត្យ → អនុម័ត → ចាក់សោ → បានបង់' : 'Draft → Review → Approved → Locked → Paid. Locked payroll can never be edited.'}
        actions={can('payroll', 'edit') && <Button icon={Calculator} onClick={() => setGen({ month: thisMonth() })}>{t('generatePayroll')}</Button>} />
      {error && <ErrorBox error={error} onRetry={reload} />}
      {loading && !data ? <Loading rows={5} /> : !rows.length ? <Card><Empty icon={Banknote} /></Card> : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((p, i) => (
            <motion.button key={p.id} onClick={() => navigate(`/payroll/${p.id}`)} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}
              whileHover={{ y: -4 }} className="group rounded-2xl glass-card p-5 text-left shadow-sm transition hover:shadow-lg">
              <div className="mb-3 flex items-start justify-between">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wide text-slate-400">{t('payroll')}</div>
                  <div className="text-xl font-extrabold text-navy-800">{monthLabel(p.period_month, lang)}</div>
                </div>
                <Badge status={p.status} />
              </div>
              <Stepper status={p.status} compact />
              <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                <div><div className="text-[11px] text-slate-500">{t('gross')}</div><div className="font-bold text-slate-700">{display(p.gross_usd, currency, rate)}</div></div>
                <div><div className="text-[11px] text-slate-500">{t('net')}</div><div className="font-bold text-green-700">{display(p.net_usd, currency, rate)}</div></div>
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
                <span className="flex items-center gap-1"><Users className="size-3.5" />{p.employees}</span>
                {Number(p.flagged_count) > 0 && <span className="flex items-center gap-1 text-amber-600"><AlertTriangle className="size-3.5" />{p.flagged_count} {km ? 'ត្រូវពិនិត្យ' : 'flagged'}</span>}
                <span>1 USD = {Number(p.exchange_rate).toLocaleString()} ៛</span>
                <ChevronRight className="size-4 transition group-hover:translate-x-1" />
              </div>
            </motion.button>
          ))}
        </div>
      )}
      <Modal open={!!gen} onClose={() => setGen(null)} size="sm" title={t('generatePayroll')}
        footer={<><Button variant="outline" onClick={() => setGen(null)}>{t('cancel')}</Button><Button loading={busy} icon={Calculator} onClick={generate}>{km ? 'គណនា' : 'Generate'}</Button></>}>
        {gen && <div className="space-y-3">
          {gen.error && <ErrorBox error={gen.error} />}
          <Field label={km ? 'ខែ' : 'Month'} required><Input type="month" value={gen.month} onChange={(e) => setGen((g) => ({ ...g, month: e.target.value }))} /></Field>
          <p className="text-xs text-slate-500">{km
            ? 'ប្រព័ន្ធប្រើប្រាក់ខែគោល ម៉ោងបន្ថែមដែលបានអនុម័ត ប្រាក់ឧបត្ថម្ភ និងប្រាក់ខ្ចីសកម្ម ព្រមទាំងអត្រាប្តូរប្រាក់បច្ចុប្បន្ន។'
            : 'Uses each active employee\'s basic salary, approved overtime, allowances and active loans, plus today\'s stored exchange rate. Employees who joined mid-month are prorated and flagged for review.'}</p>
        </div>}
      </Modal>
    </>
  );
}
