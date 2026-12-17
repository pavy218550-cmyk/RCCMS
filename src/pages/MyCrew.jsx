// "My crew": the foreman runs their crew here — attendance by card scan, asking for crew money and handing it out.
// A crew member sees who leads their crew and the money they received.
import { UsersRound, Construction, UserRound } from 'lucide-react';
import { api } from '../lib/api.js';
import { useI18n } from '../lib/i18n.jsx';
import { CrewWorkspace, MemberCrewCard } from '../components/crews.jsx';
import { Badge, Empty, ErrorBox, Loading, PageHeader, useAsync } from '../components/ui.jsx';

export default function MyCrew() {
  const { lang, t } = useI18n();
  const km = lang === 'km';
  const q = useAsync(() => api.get('/crews/mine'), []);
  if (q.error) return <ErrorBox error={q.error} onRetry={q.reload} />;
  if (!q.data) return <Loading rows={6} />;
  const d = q.data;
  return (
    <div className="space-y-5">
      <PageHeader icon={UsersRound} title={t('myCrew')}
        subtitle={d.crew ? `${d.crew.name} · ${d.crew.code}${d.crew.project_name ? ` · ${d.crew.project_name}` : ''}` : (km ? 'ក្រុមការងារដែលអ្នកនៅ' : 'The crew you work in')} />
      {d.crew ? (
        <>
          <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
            <Badge tone="amber" dot={false} className="!px-3 !py-1 !text-sm"><UserRound className="size-4" />{km ? 'អ្នកជាមេការ និងជាអ្នកកាន់ក្រុមនេះ' : 'You lead and hold this crew'}</Badge>
            {d.crew.project_name && <span className="inline-flex items-center gap-1.5"><Construction className="size-4" />{d.crew.project_code} · {d.crew.project_name}</span>}
          </div>
          <CrewWorkspace data={d} reload={q.reload} />
        </>
      ) : d.member_of || d.received?.length ? (
        <MemberCrewCard member_of={d.member_of} received={d.received} />
      ) : (
        <Empty icon={UsersRound} title={km ? 'អ្នកមិនទាន់នៅក្នុងក្រុមណាទេ' : 'You are not in a crew yet'} hint={km ? 'HR ឬអ្នកគ្រប់គ្រងដាក់បុគ្គលិកចូលក្រុម' : 'HR or a manager puts people in crews'} />
      )}
    </div>
  );
}
