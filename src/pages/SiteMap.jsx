import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Marker, Popup, Tooltip } from 'react-leaflet';
import { MapPinned, Search, ChevronRight, Construction, Route, Plus, X, Users, Truck, ExternalLink } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useI18n, useEnum } from '../lib/i18n.jsx';
import { num } from '../lib/format.js';
import { Badge, Button, Card, ErrorBox, Loading, PageHeader, Progress, Select, cx, useAsync, useToast } from '../components/ui.jsx';
import {
  AutoResize, BaseMap, ClickCatcher, FitTo, KH_CENTER, KH_ZOOM, LocateButton, PlaceSearch, SITE_STATUS, SITE_TYPES, STATUS_COLOR, SiteGlyph, TYPE_COLOR,
  insideCambodia, lengthKm, midpoint, projectPin, sitePin, toLatLngs,
} from '../components/map/MapKit.jsx';
import { RoadLine, SitePopup } from '../components/map/ProjectMap.jsx';
import SiteModal from '../components/map/SiteModal.jsx';

export default function SiteMap() {
  const { can } = useAuth();
  const { t, lang } = useI18n();
  const km = lang === 'km';
  const label = useEnum();
  const toast = useToast();
  const navigate = useNavigate();
  const { data, error, loading, reload } = useAsync(() => api.get('/projects/map/overview'), []);
  const mapRef = useRef(null);
  const markers = useRef({});
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [type, setType] = useState('');
  const [active, setActive] = useState(null);
  const [selSite, setSelSite] = useState(null);
  const [adding, setAdding] = useState(false);
  const [siteForm, setSiteForm] = useState(null);
  const canMap = can('projects', 'map');

  const projects = useMemo(() => (data?.projects || []).map((p) => {
    const route = toLatLngs(p.route);
    const center = p.latitude != null && p.longitude != null ? [Number(p.latitude), Number(p.longitude)] : midpoint(route);
    return { ...p, ll: route, center, mapped: lengthKm(route) };
  }), [data]);
  const sites = useMemo(() => (data?.sites || []).filter((s) => (!status || s.status === status) && (!type || s.site_type === type)), [data, status, type]);
  const shown = projects.filter((p) => !q || `${p.code} ${p.name} ${p.name_km || ''} ${p.province || ''}`.toLowerCase().includes(q.toLowerCase()));
  const shownIds = new Set(shown.map((p) => p.id));
  const visibleSites = sites.filter((s) => shownIds.has(s.project_id));
  const allPts = useMemo(() => projects.flatMap((p) => [...p.ll, ...(p.center ? [p.center] : [])]).concat((data?.sites || []).map((s) => [Number(s.latitude), Number(s.longitude)])), [projects, data]);
  const stats = (data?.sites || []).reduce((a, s) => ({ ...a, [s.status]: (a[s.status] || 0) + 1 }), {});
  const totalKm = projects.reduce((s, p) => s + p.mapped, 0);

  const map = () => mapRef.current;
  const focusProject = (p) => {
    setActive(p.id); setSelSite(null);
    const pts = [...p.ll, ...(p.center ? [p.center] : []), ...(data.sites || []).filter((s) => s.project_id === p.id).map((s) => [Number(s.latitude), Number(s.longitude)])];
    if (pts.length > 1) map()?.flyToBounds(pts, { padding: [50, 50], maxZoom: 14, duration: 0.8 });
    else if (pts.length) map()?.flyTo(pts[0], 13, { duration: 0.8 });
  };
  const focusSite = (s) => {
    setSelSite(s.id); setActive(s.project_id);
    map()?.flyTo([Number(s.latitude), Number(s.longitude)], 16, { duration: 0.8 });
    setTimeout(() => markers.current[s.id]?.openPopup(), 850);
  };
  const activeProject = projects.find((p) => p.id === active);

  if (loading && !data) return <Loading rows={8} />;
  if (error) return <ErrorBox error={error} onRetry={reload} />;

  return (
    <>
      <PageHeader icon={MapPinned} title={t('siteMap')}
        subtitle={km ? 'ទីតាំងគម្រោង ខ្សែផ្លូវ និងការងារដែលត្រូវធ្វើ លើផែនទីពិត' : 'Every project, road alignment and the work to be done, on a real map'} />

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label={km ? 'គម្រោង' : 'Projects'} value={projects.length} icon={Construction} color="#172b4d" />
        <Stat label={km ? 'ផ្លូវលើផែនទី' : 'Road mapped'} value={`${num(totalKm, 1)} km`} icon={Route} color="#f59e0b" />
        {['PLANNED', 'IN_PROGRESS', 'DONE'].map((s) => <Stat key={s} label={label(s)} value={stats[s] || 0} color={STATUS_COLOR[s]} onClick={() => setStatus((x) => (x === s ? '' : s))} active={status === s} />)}
      </div>

      <div className="grid gap-4 lg:grid-cols-[340px_1fr]">
        {/* sidebar */}
        <Card padded={false} className="flex max-h-[calc(100vh-250px)] min-h-[520px] flex-col overflow-hidden">
          <div className="space-y-2 border-b border-slate-100 p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={km ? 'ស្វែងរកគម្រោង ខេត្ត…' : 'Search project, province…'} className="input pl-9" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Select value={status} onChange={(e) => setStatus(e.target.value)} placeholder={km ? 'គ្រប់ស្ថានភាព' : 'All statuses'} options={SITE_STATUS.map((v) => ({ value: v, label: label(v) }))} />
              <Select value={type} onChange={(e) => setType(e.target.value)} placeholder={km ? 'គ្រប់ប្រភេទ' : 'All types'} options={SITE_TYPES.map((v) => ({ value: v, label: label(v) }))} />
            </div>
          </div>
          <ul className="scroll-thin-light flex-1 overflow-y-auto p-2">
            {shown.map((p) => {
              const ps = sites.filter((s) => s.project_id === p.id);
              const open = active === p.id;
              return (
                <li key={p.id} className="mb-1.5">
                  <button onClick={() => (open ? setActive(null) : focusProject(p))}
                    className={cx('w-full rounded-xl border p-3 text-left transition', open ? 'border-brand bg-brand-light/40 shadow-sm' : 'border-slate-100 hover:border-slate-300')}>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] font-bold text-amber-700">{p.code}</span>
                      <Badge status={p.status} className="!text-[10px]" />
                      <ChevronRight className={cx('ml-auto size-4 text-slate-400 transition', open && 'rotate-90')} />
                    </div>
                    <div className="mt-0.5 line-clamp-2 text-sm font-bold text-navy-800">{km && p.name_km ? p.name_km : p.name}</div>
                    <div className="mt-1 flex items-center gap-3 text-[11px] text-slate-500">
                      <span>{p.province}</span>
                      {p.mapped > 0 && <span className="inline-flex items-center gap-0.5"><Route className="size-3" />{num(p.mapped, 1)} km</span>}
                      <span className="ml-auto">{ps.length} {km ? 'ទីតាំង' : 'sites'}</span>
                    </div>
                    <Progress value={Number(p.progress)} height="h-1" className="mt-1.5" />
                  </button>
                  {open && (
                    <ul className="ml-3 mt-1 space-y-0.5 border-l-2 border-amber-200 pl-2">
                      {ps.map((s) => (
                        <li key={s.id}>
                          <button onClick={() => focusSite(s)} className={cx('flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition', selSite === s.id ? 'bg-navy-800 text-white' : 'hover:bg-slate-100')}>
                            <span className="grid size-6 shrink-0 place-items-center rounded-md text-white" style={{ background: TYPE_COLOR[s.site_type] }}><SiteGlyph type={s.site_type} className="size-3.5" /></span>
                            <span className="min-w-0 flex-1 truncate font-medium">{km && s.name_km ? s.name_km : s.name}</span>
                            <span className="size-2 shrink-0 rounded-full" style={{ background: STATUS_COLOR[s.status] }} title={label(s.status)} />
                          </button>
                        </li>
                      ))}
                      {!ps.length && <li className="px-2 py-1.5 text-xs text-slate-400">{km ? 'គ្មានទីតាំង' : 'No sites match'}</li>}
                      <li className="flex gap-3 px-2 py-1.5 text-xs">
                        <Link to={`/projects/${p.id}`} className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:underline"><ExternalLink className="size-3" />{km ? 'បើកគម្រោង' : 'Open project'}</Link>
                      </li>
                    </ul>
                  )}
                </li>
              );
            })}
            {!shown.length && <li className="py-10 text-center text-sm text-slate-400">{t('noData')}</li>}
          </ul>
        </Card>

        {/* map */}
        <Card padded={false} className="relative min-h-[520px] overflow-hidden">
          <BaseMap className="h-[calc(100vh-250px)] min-h-[520px]" mapRef={mapRef} center={KH_CENTER} zoom={KH_ZOOM} scrollZoom
            overlay={<>
              <PlaceSearch onPick={(p) => map()?.flyTo([p.lat, p.lng], 14, { duration: 0.8 })} />
              <LocateButton onLocate={(p) => map()?.flyTo([p.lat, p.lng], 15, { duration: 0.8 })} />
            </>}>
            <AutoResize />
            <FitTo points={allPts} fitKey={data ? 'loaded' : 'none'} maxZoom={12} />
            {adding && activeProject && <ClickCatcher onClick={(ll) => {
              if (!insideCambodia(ll.lat, ll.lng)) { toast.error(km ? 'សូមជ្រើសទីតាំងក្នុងប្រទេសកម្ពុជា' : 'Pick a location inside Cambodia'); return; }
              setSiteForm({ project_id: activeProject.id, latitude: ll.lat.toFixed(6), longitude: ll.lng.toFixed(6) }); setAdding(false);
            }} />}
            {shown.map((p) => <RoadLine key={p.id} positions={p.ll} dim={active && active !== p.id} onClick={() => focusProject(p)} />)}
            {shown.filter((p) => p.center).map((p) => (
              <Marker key={p.id} position={p.center} icon={projectPin(p.code, p.status, active === p.id)} zIndexOffset={-100}>
                <Popup>
                  <div className="w-60">
                    <div className="font-mono text-[11px] font-bold text-amber-700">{p.code}</div>
                    <div className="font-bold text-navy-800">{km && p.name_km ? p.name_km : p.name}</div>
                    <div className="text-xs text-slate-500">{[p.location, p.province].filter(Boolean).join(', ')}</div>
                    <div className="my-2 flex items-center justify-between text-xs"><Badge status={p.status} /><b>{Number(p.progress)}%</b></div>
                    <Progress value={Number(p.progress)} height="h-1.5" />
                    <div className="mt-2 flex gap-3 text-[11px] text-slate-500">
                      <span className="inline-flex items-center gap-1"><Users className="size-3" />{p.team_size}</span>
                      <span className="inline-flex items-center gap-1"><Truck className="size-3" />{p.equipment_count}</span>
                      {p.road_length_km && <span className="inline-flex items-center gap-1"><Route className="size-3" />{num(p.road_length_km, 1)} km</span>}
                    </div>
                    {p.manager_name && <div className="mt-1 text-[11px] text-slate-500">{km ? 'ប្រធាន' : 'Manager'}: <b>{p.manager_name}</b></div>}
                    <button onClick={() => navigate(`/projects/${p.id}`)} className="mt-2 w-full rounded-lg bg-navy-800 py-1.5 text-xs font-semibold text-white hover:bg-navy-700">{km ? 'មើលគម្រោង →' : 'Open project →'}</button>
                  </div>
                </Popup>
              </Marker>
            ))}
            {visibleSites.map((s) => (
              <Marker key={s.id} position={[Number(s.latitude), Number(s.longitude)]} icon={sitePin(s.site_type, s.status, selSite === s.id)}
                ref={(m) => { if (m) markers.current[s.id] = m; }} eventHandlers={{ click: () => { setSelSite(s.id); setActive(s.project_id); } }}>
                <Tooltip direction="right" offset={[6, -18]}>{km && s.name_km ? s.name_km : s.name}</Tooltip>
                <Popup><SitePopup s={s} km={km} label={label} showProject onEdit={canMap ? () => setSiteForm(s) : null} /></Popup>
              </Marker>
            ))}
          </BaseMap>

          {/* add-site bar */}
          {canMap && (
            <div className="absolute bottom-6 right-3 z-[1000] flex max-w-[90%] items-center gap-2">
              {adding ? (
                <div className="flex items-center gap-2 rounded-2xl bg-navy-800/95 px-3 py-2 text-xs text-white shadow-2xl">
                  <span>{km ? `ចុចលើផែនទីដើម្បីបន្ថែមទីតាំងទៅ ${activeProject?.code}` : `Click the map to add a site to ${activeProject?.code}`}</span>
                  <Button size="sm" variant="ghost" icon={X} className="!text-white hover:!bg-white/10" onClick={() => setAdding(false)} />
                </div>
              ) : (
                <Button icon={Plus} disabled={!activeProject} className="shadow-xl" title={!activeProject ? (km ? 'ជ្រើសគម្រោងសិន' : 'Select a project first') : ''}
                  onClick={() => setAdding(true)}>{activeProject ? `${km ? 'បន្ថែមទីតាំង' : 'Add site'} · ${activeProject.code}` : (km ? 'ជ្រើសគម្រោង ដើម្បីបន្ថែមទីតាំង' : 'Select a project to add a site')}</Button>
              )}
            </div>
          )}

          {/* legend */}
          <div className="pointer-events-none absolute bottom-6 left-2 z-[1000] hidden max-w-[260px] rounded-xl bg-white/95 p-2.5 text-[11px] shadow-lg ring-1 ring-black/5 md:block">
            <div className="mb-1 font-bold text-slate-600">{km ? 'ប្រភេទការងារ' : 'Work type'}</div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-1">
              {SITE_TYPES.filter((k) => (data.sites || []).some((s) => s.site_type === k)).map((k) => (
                <span key={k} className="flex items-center gap-1.5 truncate"><span className="grid size-4 place-items-center rounded text-white" style={{ background: TYPE_COLOR[k] }}><SiteGlyph type={k} className="size-3" /></span>{label(k)}</span>
              ))}
            </div>
            <div className="mt-1.5 flex flex-wrap gap-x-2.5 gap-y-1 border-t border-slate-100 pt-1.5">
              {SITE_STATUS.map((k) => <span key={k} className="flex items-center gap-1"><span className="size-2.5 rounded-full border-2" style={{ borderColor: STATUS_COLOR[k] }} />{label(k)}</span>)}
            </div>
          </div>
        </Card>
      </div>

      <SiteModal site={siteForm} onClose={() => setSiteForm(null)} onSaved={() => reload()} />
    </>
  );
}

function Stat({ label, value, icon: Icon, color, onClick, active }) {
  const Comp = onClick ? 'button' : 'div';
  return (
    <Comp onClick={onClick} className={cx('flex items-center gap-3 rounded-2xl border bg-white p-3 text-left shadow-[0_2px_10px_rgba(23,43,77,0.04)] transition', active ? 'border-brand ring-2 ring-brand/30' : 'border-slate-200/80', onClick && 'hover:border-slate-300')}>
      <span className="grid size-10 shrink-0 place-items-center rounded-xl text-white" style={{ background: color }}>{Icon ? <Icon className="size-5" /> : <span className="size-3 rounded-full bg-white" />}</span>
      <div className="min-w-0"><div className="truncate text-xs font-semibold text-slate-500">{label}</div><div className="text-xl font-extrabold text-navy-800">{value}</div></div>
    </Comp>
  );
}
