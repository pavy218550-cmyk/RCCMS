// For the worker: once a loan request is approved, show their own Bakong KHQR for exactly that amount, so the
// accountant can scan it and send the money. The loan only shows as "Borrowed" after the accountant confirms.
import { useState } from 'react';
import { QrCode } from 'lucide-react';
import { useAuth } from '../lib/auth.jsx';
import { buildKhqr } from '../../shared/khqr.js';
import { KhqrCard } from './Khqr.jsx';
import { Button, Modal } from './ui.jsx';
import { money } from '../lib/format.js';

export default function MyLoanQr({ loan, km }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const bakong = user?.bakong;
  let qr = null;
  if (bakong) {
    try { qr = buildKhqr({ bakongId: bakong, name: user.name, amount: Number(loan.principal), currency: loan.currency === 'KHR' ? 'KHR' : 'USD', bill: loan.loan_no, purpose: `Loan ${loan.loan_no}` }); }
    catch { qr = null; }
  }
  return (
    <>
      <Button size="sm" variant="outline" icon={QrCode} className="mt-2 w-full justify-center" onClick={() => setOpen(true)}>
        {km ? `QR ទទួលប្រាក់ ${money(loan.principal, loan.currency)}` : `My QR to receive ${money(loan.principal, loan.currency)}`}
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} size="sm" title={`${loan.loan_no} · ${money(loan.principal, loan.currency)}`}>
        {qr ? (
          <div className="space-y-3">
            <KhqrCard qr={qr} name={user.name} amount={Number(loan.principal)} currency={loan.currency} sub={loan.loan_no} />
            <p className="text-center text-xs text-slate-500">{km ? 'បង្ហាញ QR នេះទៅគណនេយ្យករ ដើម្បីបាញ់លុយចូលគណនីរបស់អ្នក។ ពេលគេបញ្ជាក់ ស្ថានភាពនឹងប្តូរជា «បានខ្ចី»។' : 'Show this QR to the accountant to receive the money. When they confirm, the status changes to "Borrowed".'}</p>
          </div>
        ) : (
          <p className="rounded-xl bg-amber-50 p-3 text-center text-sm font-semibold text-amber-800">
            {km ? 'សូមបញ្ចូលគណនី Bakong របស់អ្នកក្នុង Profile ជាមុនសិន (ឧ. sok_dara@aclb)។' : 'Add your Bakong account in your Profile first (e.g. sok_dara@aclb).'}
          </p>
        )}
      </Modal>
    </>
  );
}
