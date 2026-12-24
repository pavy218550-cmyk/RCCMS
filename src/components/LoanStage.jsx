// Where a loan request is: asked → approved → paid out (money sent = "borrowed") → repaid.
// "Borrowed" only shows once the money was actually paid out (Bakong QR or cash), not merely approved.
import { Check, Clock, Banknote, HandCoins, X } from 'lucide-react';
import { cx } from './ui.jsx';

export function loanStage(l) {
  if (l.status === 'REJECTED' || l.status === 'CANCELLED') return 'closed';
  if (l.status === 'PENDING') return 'asked';
  if (l.status === 'PAID') return 'repaid';
  if (l.status === 'ACTIVE' && !l.disbursed_at) return 'approved';
  return 'borrowed';
}

const LABEL = {
  asked: ['Awaiting approval', 'រង់ចាំអនុម័ត', 'bg-slate-100 text-slate-600', Clock],
  approved: ['Approved · awaiting payout', 'អនុម័ត · រង់ចាំបើកលុយ', 'bg-amber-100 text-amber-800', Banknote],
  borrowed: ['Borrowed', 'បានខ្ចី', 'bg-emerald-100 text-emerald-700', Check],
  repaid: ['Fully repaid', 'សងរួចរាល់', 'bg-blue-100 text-blue-700', HandCoins],
  closed: ['Not approved / cancelled', 'មិនអនុម័ត / លុបចោល', 'bg-red-50 text-red-600', X],
};

export function LoanStageBadge({ loan, km }) {
  const [en, kh, tone, Icon] = LABEL[loanStage(loan)];
  return (
    <span className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-extrabold', tone)}>
      <Icon className="size-3.5" />{km ? kh : en}
    </span>
  );
}

/** Four dots: asked → approved → borrowed → repaid. */
export function LoanSteps({ loan, km }) {
  const stage = loanStage(loan);
  if (stage === 'closed') return null;
  const order = ['asked', 'approved', 'borrowed', 'repaid'];
  const at = order.indexOf(stage);
  const names = km ? ['ស្នើ', 'អនុម័ត', 'បានខ្ចី', 'សងរួច'] : ['Asked', 'Approved', 'Borrowed', 'Repaid'];
  return (
    <div className="mt-2 flex items-center">
      {order.map((s, i) => (
        <div key={s} className={cx('flex items-center', i < order.length - 1 && 'flex-1')}>
          <div className="flex flex-col items-center gap-0.5">
            <span className={cx('grid size-5 place-items-center rounded-full text-[10px] font-black transition',
              i < at || (i === at && s !== 'asked' && s !== 'approved') ? 'bg-emerald-500 text-white' : i === at ? 'bg-amber-400 text-navy-900 ring-4 ring-amber-100' : 'bg-slate-200 text-slate-400')}>
              {i < at || (i === at && (s === 'borrowed' || s === 'repaid')) ? <Check className="size-3" /> : i + 1}
            </span>
            <span className={cx('text-[10px] font-semibold', i <= at ? 'text-navy-800' : 'text-slate-400')}>{names[i]}</span>
          </div>
          {i < order.length - 1 && <span className={cx('mx-1 mb-3.5 h-0.5 flex-1 rounded', i < at ? 'bg-emerald-400' : 'bg-slate-200')} />}
        </div>
      ))}
    </div>
  );
}
