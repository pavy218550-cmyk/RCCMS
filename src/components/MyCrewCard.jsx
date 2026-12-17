// "My portal" card: a foreman gets a shortcut to run their crew; a crew member sees their crew and crew money.
import { useNavigate } from 'react-router-dom';
import { UsersRound, ChevronRight } from 'lucide-react';
import { api } from '../lib/api.js';
import { useI18n } from '../lib/i18n.jsx';
import { MemberCrewCard } from './crews.jsx';
import { Card, useAsync } from './ui.jsx';

export default function MyCrewCard() {
  const { lang } = useI18n();
  const km = lang === 'km';
  const navigate = useNavigate();
  const q = useAsync(() => api.get('/crews/mine'), []);
  const d = q.data;
  if (!d) return null;
  if (d.crew) {
    const am = d.members.filter((m) => m.am_in).length;
    const open = d.payouts.filter((p) => ['SUBMITTED', 'APPROVED'].includes(p.status)).length;
    return (
      <Card padded={false}>
        <button onClick={() => navigate('/crew')} className="flex w-full items-center gap-3 p-4 text-left">
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-navy-600 to-navy-900 text-brand"><UsersRound className="size-6" /></span>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-extrabold text-navy-800">{km ? 'ក្រុមរបស់ខ្ញុំ' : 'My crew'} · {d.crew.name}</span>
            <span className="block truncate text-sm text-slate-500">
              {km ? `មកព្រឹកនេះ ${am}/${d.members.length} នាក់` : `${am}/${d.members.length} here this morning`}{open ? (km ? ` · លុយកំពុងដំណើរការ ${open}` : ` · ${open} payout(s) open`) : ''}
            </span>
          </span>
          <ChevronRight className="size-5 text-slate-400" />
        </button>
      </Card>
    );
  }
  return <MemberCrewCard member_of={d.member_of} received={d.received} />;
}
