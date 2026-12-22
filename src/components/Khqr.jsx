// Bakong KHQR card: the QR an accountant scans with the company's bank app to pay one person's salary.
// Drawn in the usual KHQR card shape (red header, name, amount, QR with the currency mark in the middle).
import { QRCodeSVG } from 'qrcode.react';
import { buildKhqr } from '../../shared/khqr.js';
import { cx } from './ui.jsx';

/** KHQR text for a payroll line, or null with the reason when it cannot be made. */
export function payrollKhqr(line, period) {
  if (!line.bakong_id) return { error: 'NO_ID' };
  if (!(Number(line.net_salary) > 0)) return { error: 'NO_AMOUNT' };
  try {
    return {
      qr: buildKhqr({
        bakongId: line.bakong_id, name: line.name_en, amount: Number(line.net_salary), currency: line.currency === 'KHR' ? 'KHR' : 'USD',
        bill: line.payslip_no || `${line.emp_code}-${period.period_month}`, purpose: `Salary ${period.period_month}`,
      }),
    };
  } catch (e) { return { error: 'BAD_ID', message: e.message }; }
}

const fmt = (amount, currency) => (currency === 'KHR'
  ? `${Math.round(Number(amount)).toLocaleString('en-US')}`
  : Number(amount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

export function KhqrCard({ qr, name, amount, currency = 'USD', sub, className, size = 200 }) {
  const usd = currency !== 'KHR';
  const anyAmount = amount == null || !(Number(amount) > 0); // a receive QR where the payer types the amount
  return (
    <div className={cx('mx-auto w-[260px] overflow-hidden rounded-2xl bg-white text-slate-900 shadow-lg ring-1 ring-slate-200 print:break-inside-avoid print:shadow-none', className)}>
      <div className="relative flex h-12 items-center justify-center bg-[#E1232E]">
        <span className="text-xl font-black tracking-wider text-white">KHQR</span>
        <span className="absolute -bottom-3 right-0 size-6 bg-[#E1232E] [clip-path:polygon(100%_0,0_0,100%_100%)]" />
      </div>
      <div className="px-6 pb-3 pt-4">
        <div className="truncate text-sm text-slate-600">{name}</div>
        <div className="mt-0.5 flex items-baseline gap-1.5">
          {anyAmount
            ? <span className="text-lg font-bold text-slate-700">Any amount · តាមចិត្ត</span>
            : <><span className="text-2xl font-extrabold tabular-nums">{fmt(amount, currency)}</span><span className="text-sm font-semibold text-slate-500">{usd ? 'USD' : 'KHR'}</span></>}
        </div>
        {sub && <div className="truncate text-[11px] text-slate-400">{sub}</div>}
      </div>
      <div className="border-t border-dashed border-slate-300" />
      <div className="grid place-items-center p-5">
        <QRCodeSVG value={qr} size={size} level="M" marginSize={0}
          imageSettings={{ src: usd ? CURRENCY_MARK.usd : CURRENCY_MARK.khr, height: size * 0.17, width: size * 0.17, excavate: true }} />
      </div>
    </div>
  );
}

// The round black currency mark in the middle of a KHQR.
const mark = (text) => `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle cx="20" cy="20" r="19" fill="#000" stroke="#fff" stroke-width="2"/><text x="20" y="27.5" font-family="Arial,sans-serif" font-weight="700" font-size="22" fill="#fff" text-anchor="middle">${text}</text></svg>`)}`;
const CURRENCY_MARK = { usd: mark('$'), khr: mark('៛') };
