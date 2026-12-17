// Super Admin → Features: turn behaviour on/off and tune limits without touching code.
// Definitions live in /shared/features.js; the server stores the values and enforces every one of them.
import { useEffect, useMemo, useState } from 'react';
import { Bell, KeyRound, KeySquare, LayoutGrid, RotateCcw, Save, Settings, ShieldCheck, ToggleRight, Users, Wallet } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { FEATURES, FEATURE_GROUPS } from '../../shared/features.js';
import { Badge, Button, Card, ErrorBox, Loading, PageHeader, cx, useAsync, useToast } from '../components/ui.jsx';

const ICONS = { ShieldCheck, Users, Wallet, Bell, Settings, LayoutGrid };

function Switch({ on, onChange, disabled }) {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={() => onChange(!on)}
      className={cx('focus-ring relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition', on ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600', disabled && 'opacity-50')}>
      <span className={cx('inline-block size-5 rounded-full bg-white shadow transition', on ? 'translate-x-6' : 'translate-x-1')} />
    </button>
  );
}

export default function Features() {
  const { user } = useAuth();
  const { lang } = useI18n();
  const km = lang === 'km';
  const toast = useToast();
  const q = useAsync(() => (user?.role === 'SUPER_ADMIN' ? api.get('/features/admin') : Promise.reject(Object.assign(new Error('Only the Super Admin'), { status: 403 }))), []);
  const [draft, setDraft] = useState({});
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (q.data) setDraft(q.data.values); }, [q.data]);
  const changed = useMemo(() => Object.keys(draft).filter((k) => q.data && draft[k] !== q.data.values[k]), [draft, q.data]);

  if (q.error) return <ErrorBox error={q.error} onRetry={q.reload} />;
  if (!q.data) return <Loading rows={8} />;
  const L = (o, a = 'en', b = 'km') => (km ? o[b] || o[a] : o[a]);

  const save = async () => {
    const body = Object.fromEntries(changed.map((k) => [k, draft[k]]));
    setBusy(true);
    try { await api.put('/features', body); toast.success(km ? `បានរក្សាទុក ${changed.length} ការផ្លាស់ប្ដូរ` : `Saved ${changed.length} change(s)`); q.reload(); }
    catch (e) { toast.error(e); } finally { setBusy(false); }
  };

  return (
    <div className="mx-auto max-w-4xl pb-24">
      <PageHeader icon={ToggleRight} title={km ? 'មុខងារ និងការបិទបើក' : 'Features & switches'}
        subtitle={km ? 'បិទ/បើកមុខងារ និងកំណត់ដែនកំណត់ ដោយមិនចាំបាច់កែកូដ។ ការផ្លាស់ប្ដូរមានប្រសិទ្ធភាពក្នុងរយៈពេល ៣០ វិនាទី ហើយត្រូវបានកត់ត្រាក្នុងកំណត់ត្រាសវនកម្ម។'
          : 'Turn features on/off and set limits without changing code. Changes apply within 30 seconds and are written to the audit log.'} />

      <div className="space-y-5">
        {FEATURE_GROUPS.map((g) => {
          const Icon = ICONS[g.icon] || Settings;
          const items = FEATURES.filter((f) => f.group === g.key);
          if (g.key === 'modules') return (
            <Card key={g.key} title={L(g)} icon={Icon}>
              <p className="mb-3 text-xs text-slate-500">{L(g, 'den', 'dkm')}</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {items.map((f) => {
                  const v = !!draft[f.key];
                  const dirty = changed.includes(f.key);
                  return (
                    <div key={f.key} className={cx('flex items-center gap-3 rounded-xl border px-3 py-2', dirty ? 'border-amber-300 bg-amber-50/60' : v ? 'border-slate-200' : 'border-slate-200 bg-slate-50')}>
                      <span className={cx('min-w-0 flex-1 truncate text-sm font-semibold', v ? 'text-navy-800' : 'text-slate-400 line-through')}>{L(f)}</span>
                      <Switch on={v} onChange={(x) => setDraft((d) => ({ ...d, [f.key]: x }))} />
                    </div>
                  );
                })}
              </div>
              <Link to="/users?tab=roles" className="mt-4 flex items-center gap-3 rounded-xl bg-navy-800/[0.04] px-4 py-3 text-sm transition hover:bg-navy-800/[0.08]">
                <KeySquare className="size-5 shrink-0 text-navy-800" />
                <span className="min-w-0 flex-1"><span className="block font-semibold text-navy-800">{km ? 'កំណត់ថាតួនាទីណាឃើញម៉ឺនុយណា' : 'Choose which role sees which menu'}</span>
                  <span className="block text-xs text-slate-500">{km ? 'អ្នកប្រើ និងតួនាទី → តួនាទី និងសិទ្ធិ៖ ចុចបើក/បិទសិទ្ធិនីមួយៗតាមតួនាទី ដោយមិនចាំបាច់កែកូដ' : 'Users → Roles & permissions: switch each permission on or off per role, no code needed'}</span></span>
                <span className="text-slate-400">→</span>
              </Link>
            </Card>
          );
          return (
            <Card key={g.key} title={L(g)} icon={Icon} padded={false}>
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {items.map((f) => {
                  const v = draft[f.key];
                  const dirty = changed.includes(f.key);
                  const envMissing = f.needsEnv && !q.data.env[f.needsEnv];
                  return (
                    <li key={f.key} className={cx('flex flex-wrap items-start gap-4 px-5 py-4', dirty && 'bg-amber-50/60 dark:bg-amber-500/5')}>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-navy-800">
                          {L(f)}
                          {dirty && <Badge tone="amber" dot={false}>{km ? 'មិនទាន់រក្សាទុក' : 'unsaved'}</Badge>}
                          {f.type === 'bool' && v !== f.def && !dirty && <Badge tone="blue" dot={false}>{km ? 'ខុសពីលំនាំដើម' : 'changed from default'}</Badge>}
                        </div>
                        {(f.den || f.dkm) && <p className="mt-0.5 text-xs text-slate-500">{L(f, 'den', 'dkm')}</p>}
                        {envMissing && <p className="mt-1 flex items-center gap-1 text-xs font-semibold text-amber-700"><KeyRound className="size-3.5" />{km ? `ត្រូវដាក់ ${f.needsEnv} ក្នុង server/.env ទើបដំណើរការ` : `Needs ${f.needsEnv} in server/.env to work`}</p>}
                      </div>
                      {f.type === 'bool' && <Switch on={!!v} onChange={(x) => setDraft((d) => ({ ...d, [f.key]: x }))} />}
                      {f.type === 'number' && (
                        <label className="flex items-center gap-2 text-sm">
                          <input type="number" className="input w-24 text-right" min={f.min} max={f.max} step={1} value={v ?? ''}
                            onChange={(e) => { const n = Math.round(Number(e.target.value)); setDraft((d) => ({ ...d, [f.key]: Number.isFinite(n) ? Math.min(f.max, Math.max(f.min, n)) : f.def })); }} />
                          <span className="text-slate-500">{f.unit ? L(f.unit) : ''}</span>
                          <span className="text-[11px] text-slate-400">({f.min}–{f.max})</span>
                        </label>
                      )}
                      {f.type === 'text' && (
                        <textarea className="input min-h-20 w-full" maxLength={f.max || 300} value={v ?? ''} onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value }))} />
                      )}
                    </li>
                  );
                })}
              </ul>
            </Card>
          );
        })}
      </div>

      {changed.length > 0 && (
        <div className="fixed inset-x-0 bottom-4 z-30 mx-auto flex w-fit items-center gap-3 rounded-2xl bg-navy-800 px-4 py-3 text-sm text-white shadow-2xl">
          <span>{km ? `${changed.length} ការផ្លាស់ប្ដូរមិនទាន់រក្សាទុក` : `${changed.length} unsaved change(s)`}</span>
          <Button size="sm" variant="ghost" icon={RotateCcw} className="!text-white" onClick={() => setDraft(q.data.values)}>{km ? 'មិនយក' : 'Discard'}</Button>
          <Button size="sm" icon={Save} loading={busy} onClick={save}>{km ? 'រក្សាទុក' : 'Save'}</Button>
        </div>
      )}
    </div>
  );
}
