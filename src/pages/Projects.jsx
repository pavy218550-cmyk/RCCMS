import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { FolderKanban, Plus, MapPin, MapPinned, Users, Truck, Search, Route } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useI18n, useEnum } from '../lib/i18n.jsx';
import { D, date, display, num } from '../lib/format.js';
import { empOpts, enumOpts, custOpts, CURRENCIES } from '../lib/options.js';
import { useEntityModal } from '../components/CrudPage.jsx';
import { Avatar, Badge, Button, Card, Empty, ErrorBox, Input, Loading, PageHeader, Progress, Tabs, cx, useAsync } from '../components/ui.jsx';

const LocationPicker = lazy(() => import('../components/map/LocationPicker.jsx'));

export const PROJECT_STATUS = ['PLANNING', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'CANCELLED'];
const COVERS = ['/equipment/roadwork.jpg', '/equipment/paver.jpg', '/equipment/grader.jpg', '/equipment/roller.jpg', '/equipment/excavator2.jpg'];
export const projectCover = (p) => p.photo_url || COVERS[(parseInt(String(p.code).slice(-3), 10) || 0) % COVERS.length];

export function projectFields(km, label, isPM) {
  return [
    { name: 'name', label: km ? 'ឈ្មោះគម្រោង (EN)' : 'Project name', required: true, span: 2 },
    { name: 'name_km', label: km ? 'ឈ្មោះគម្រោង (ខ្មែរ)' : 'Name in Khmer', span: 2 },
    { name: 'customer_id', label: km ? 'អតិថិជន (ម្ចាស់គម្រោង)' : 'Customer (owner)', type: 'select', optionsFrom: custOpts, hint: km ? 'ជ្រើសពីបញ្ជីអតិថិជន — ឈ្មោះចូលដោយខ្លួនឯង' : 'From the customer list — fills the client name' },
    { name: 'client', label: km ? 'ម្ចាស់គម្រោង (បើមិនមានក្នុងបញ្ជី)' : 'Client / owner (if not in the list)' },
    { name: 'status', label: km ? 'ស្ថានភាព' : 'Status', type: 'select', required: true, options: enumOpts(PROJECT_STATUS, label) },
    { name: 'province', label: km ? 'ខេត្ត' : 'Province' },
    { name: 'location', label: km ? 'ទីតាំង' : 'Location' },
    { name: '_map', type: 'custom', readOnly: true, span: 2, label: km ? 'ទីតាំងលើផែនទី' : 'Location on the map',
      hint: km ? 'ខ្សែផ្លូវ និងទីតាំងការងារ (ស្ពាន លូ…) អាចគូសនៅទំព័រគម្រោង' : 'Draw the road and add work sites (bridges, culverts…) on the project page',
      render: ({ values, setValues }) => (
        <Suspense fallback={<div className="h-72 animate-pulse rounded-xl bg-slate-100" />}>
          <LocationPicker lat={values.latitude} lng={values.longitude} onChange={(la, ln) => setValues((v) => ({ ...v, latitude: la, longitude: ln }))} />
        </Suspense>
      ) },
    { name: 'latitude', label: 'Latitude', type: 'number', step: '0.000001', min: -90 },
    { name: 'longitude', label: 'Longitude', type: 'number', step: '0.000001', min: -180 },
    { name: 'road_length_km', label: km ? 'ប្រវែងផ្លូវ (គ.ម)' : 'Road length (km)', type: 'number', step: '0.01' },
    ...(isPM ? [] : [{ name: 'manager_id', label: km ? 'ប្រធានគម្រោង' : 'Project manager', type: 'select', optionsFrom: empOpts }]),
    { name: 'start_date', label: km ? 'ថ្ងៃចាប់ផ្តើម' : 'Start date', type: 'date' },
    { name: 'expected_end_date', label: km ? 'ថ្ងៃបញ្ចប់គ្រោង' : 'Expected end', type: 'date' },
    { name: 'budget', label: km ? 'ថវិកា' : 'Budget', type: 'money', required: true },
    { name: 'currency', label: km ? 'រូបិយប័ណ្ណ' : 'Currency', type: 'select', required: true, options: CURRENCIES },
    { name: 'planned_progress', label: km ? 'វឌ្ឍនភាពគ្រោង (%)' : 'Planned progress (%)', type: 'number', max: 100 },
    { name: 'progress', label: km ? 'វឌ្ឍនភាពជាក់ស្តែង (%)' : 'Actual progress (%)', type: 'number', max: 100 },
    { name: 'description', label: km ? 'ការពិពណ៌នា' : 'Description', type: 'textarea', span: 2 },
  ];
}

export default function Projects() {
  const { can, user, currency, rate } = useAuth();
  const { t, lang } = useI18n();
  const km = lang === 'km';
  const label = useEnum();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState('ACTIVE');
  const [q, setQ] = useState('');
  const { data, error, loading, reload } = useAsync(() => api.get('/projects', { all: '1' }), []);
  const modal = useEntityModal({ endpoint: '/projects', fields: projectFields(km, label, !!user.ownOnly), onSaved: (r) => (r?.id ? navigate(`/projects/${r.id}`) : reload()),
    titleNew: t('createProject'), titleEdit: t('edit'), defaults: { status: 'PLANNING', currency: 'USD', progress: '0', planned_progress: '0' } });

  useEffect(() => { if (params.get('new') && can('projects', 'edit')) { modal.openNew(); params.delete('new'); setParams(params, { replace: true }); } // eslint-disable-next-line
  }, []);

  const all = data?.rows || [];
  const rows = useMemo(() => all.filter((p) => (tab === 'ALL' || p.status === tab) && (!q || `${p.code} ${p.name} ${p.name_km} ${p.province} ${p.client}`.toLowerCase().includes(q.toLowerCase()))), [all, tab, q]);
  const count = (s) => all.filter((p) => p.status === s).length;

  return (
    <>
      <PageHeader icon={FolderKanban} title={t('projects')} subtitle={km ? 'គម្រោងសាងសង់ និងជួសជុលផ្លូវ' : 'Road construction and rehabilitation projects'}
        actions={<><Button variant="outline" icon={MapPinned} onClick={() => navigate('/map')}>{t('siteMap')}</Button>{can('projects', 'edit') && <Button icon={Plus} onClick={() => modal.openNew()}>{t('createProject')}</Button>}</>} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="flex-1"><Tabs value={tab} onChange={setTab} tabs={[...['ACTIVE', 'PLANNING', 'ON_HOLD', 'COMPLETED'].map((s) => ({ value: s, label: label(s), count: count(s) })), { value: 'ALL', label: t('all'), count: all.length }]} /></div>
        <div className="relative mb-4 w-full sm:w-64"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" /><Input className="pl-9" placeholder={t('search')} value={q} onChange={(e) => setQ(e.target.value)} /></div>
      </div>
      {error && <ErrorBox error={error} onRetry={reload} />}
      {loading && !data ? <Loading rows={6} /> : !rows.length ? <Card><Empty icon={FolderKanban} /></Card> : (
        <div className="grid gap-5 md:grid-cols-2 2xl:grid-cols-3">
          {rows.map((p, i) => {
            const budget = p.currency === 'KHR' ? D(p.budget).div(rate) : D(p.budget);
            const usedPct = budget.gt(0) ? D(p.spent_usd).div(budget).mul(100).toNumber() : 0;
            const behind = Number(p.planned_progress) - Number(p.progress);
            return (
              <motion.article key={p.id} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }} whileHover={{ y: -5 }}
                onClick={() => navigate(`/projects/${p.id}`)} className="group cursor-pointer overflow-hidden rounded-2xl glass-card shadow-sm transition hover:shadow-xl">
                <div className="relative h-40 overflow-hidden">
                  <img src={projectCover(p)} alt="" loading="lazy" className="h-full w-full object-cover transition duration-700 group-hover:scale-110" />
                  <div className="absolute inset-0 bg-gradient-to-t from-navy-950/90 via-navy-900/30 to-transparent" />
                  <div className="road-stripe absolute inset-x-0 bottom-0 h-1 opacity-80" />
                  <div className="absolute left-4 top-3 flex gap-2"><Badge status={p.status} className="bg-white/95" />{behind > 5 && p.status === 'ACTIVE' && <Badge tone="red" className="bg-white/95">{km ? 'យឺតពីផែនការ' : 'Behind plan'}</Badge>}</div>
                  <div className="absolute bottom-3 left-4 right-4 text-white">
                    <div className="font-mono text-[11px] text-amber-300">{p.code}</div>
                    <h3 className="line-clamp-1 text-lg font-bold leading-tight">{km && p.name_km ? p.name_km : p.name}</h3>
                    <div className="flex items-center gap-1 text-xs text-slate-200"><MapPin className="size-3" />{p.province || p.location || '—'}{p.road_length_km && <><Route className="ml-2 size-3" />{num(p.road_length_km, 1)} km</>}</div>
                  </div>
                </div>
                <div className="space-y-3 p-4">
                  <div>
                    <div className="mb-1 flex justify-between text-xs"><span className="font-semibold text-slate-600">{t('projectProgress')}</span><span className="font-bold text-navy-800">{Number(p.progress)}% <span className="font-normal text-slate-400">/ {Number(p.planned_progress)}% {t('plan').toLowerCase()}</span></span></div>
                    <div className="relative"><Progress value={Number(p.progress)} tone="bg-gradient-to-r from-brand to-amber-500" height="h-2.5" />
                      <div className="absolute top-[-3px] h-4 w-0.5 rounded bg-navy-800" style={{ left: `${Math.min(100, Number(p.planned_progress))}%` }} title={t('plan')} /></div>
                  </div>
                  <div>
                    <div className="mb-1 flex justify-between text-xs"><span className="text-slate-500">{km ? 'ថវិកាបានប្រើ' : 'Budget used'}</span><span className={cx('font-semibold', usedPct > 90 ? 'text-red-600' : 'text-slate-700')}>{display(p.spent_usd, currency, rate, { compact: true })} / {display(budget.toNumber(), currency, rate, { compact: true })}</span></div>
                    <Progress value={usedPct} tone={usedPct > 90 ? 'bg-bad' : 'bg-navy-600'} height="h-1.5" />
                  </div>
                  <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
                    <div className="flex items-center gap-2">{p.manager_name && <><Avatar name={p.manager_name} size={24} /><span className="font-medium text-slate-700">{km ? p.manager_name_km : p.manager_name}</span></>}</div>
                    <div className="flex items-center gap-3"><span className="flex items-center gap-1"><Users className="size-3.5" />{p.team_size}</span><span className="flex items-center gap-1"><Truck className="size-3.5" />{p.equipment_count}</span></div>
                  </div>
                  {p.expected_end_date && <div className="text-[11px] text-slate-400">{date(p.start_date, lang)} → {date(p.expected_end_date, lang)}</div>}
                </div>
              </motion.article>
            );
          })}
        </div>
      )}
      {modal.modal}
    </>
  );
}
