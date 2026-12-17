import { useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Marker, Polyline, Popup, Tooltip } from 'react-leaflet';
import { MapPin, Route, Plus, Crosshair, Undo2, Trash2, X, Save, Pencil, Navigation, Focus, Ruler } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useI18n, useEnum } from '../../lib/i18n.jsx';
import { date, num } from '../../lib/format.js';
import { Badge, Button, Card, ConfirmDialog, Progress, cx, useToast } from '../ui.jsx';
import {
  AutoResize, BaseMap, ClickCatcher, FitTo, KH_CENTER, LocateButton, PlaceSearch, SiteGlyph, STATUS_COLOR, TYPE_COLOR,
  crossIcon, insideCambodia, lengthKm, midpoint, projectPin, sitePin, toLatLngs, vertexIcon,
} from './MapKit.jsx';
import SiteModal from './SiteModal.jsx';

/** Road casing + yellow centre line, like a road on a printed map. */
export function RoadLine({ positions, dim = false, onClick }) {
  if (!positions || positions.length < 2) return null;
  const h = onClick ? { click: onClick } : undefined;
  return (
    <>
      <Polyline positions={positions} pathOptions={{ color: '#172b4d', weight: 10, opacity: dim ? 0.35 : 0.85, lineCap: 'round', lineJoin: 'round' }} eventHandlers={h} />
      <Polyline positions={positions} pathOptions={{ color: '#f59e0b', weight: 5, opacity: dim ? 0.5 : 1, lineCap: 'round', lineJoin: 'round' }} eventHandlers={h} />
      <Polyline positions={positions} pathOptions={{ color: '#fff', weight: 1.5, opacity: dim ? 0.4 : 0.9, dashArray: '8 10' }} interactive={false} />
    </>
  );
}

export function SitePopup({ s, km, label, onEdit, showProject }) {
  return (
    <div className="w-60">
      <div className="mb-1 flex items-center gap-2">
        <span className="grid size-7 shrink-0 place-items-center rounded-lg text-white" style={{ background: TYPE_COLOR[s.site_type] }}><SiteGlyph type={s.site_type} className="size-4" /></span>
        <div className="min-w-0">
          <div className="truncate font-bold text-navy-800">{km && s.name_km ? s.name_km : s.name}</div>
          <div className="text-[11px] text-slate-500">{label(s.site_type)}{s.chainage ? ` · ${s.chainage}` : ''}</div>
        </div>
      </div>
      {showProject && <div className="mb-1 text-[11px] font-semibold text-blue-700">{s.project_code} · {s.project_name}</div>}
      <div className="my-2 flex items-center gap-2"><Badge status={s.status === 'DONE' ? 'COMPLETED' : s.status} className="!text-[10px]">{label(s.status)}</Badge><span className="text-xs font-bold text-slate-700">{Number(s.progress)}%</span></div>
      <Progress value={Number(s.progress)} tone={s.status === 'DONE' ? 'bg-ok' : 'bg-brand'} height="h-1.5" />
      {s.description && <p className="mt-2 line-clamp-3 text-xs text-slate-600">{s.description}</p>}
      <div className="mt-2 space-y-0.5 text-[11px] text-slate-500">
        {(s.planned_start || s.planned_end) && <div>{km ? 'ផែនការ' : 'Plan'}: {date(s.planned_start, km ? 'km' : 'en')} → {date(s.planned_end, km ? 'km' : 'en')}</div>}
        {s.responsible_name && <div>{km ? 'អ្នកទទួលខុសត្រូវ' : 'Responsible'}: <b>{km && s.responsible_name_km ? s.responsible_name_km : s.responsible_name}</b></div>}
        <div className="font-mono">{Number(s.latitude).toFixed(5)}, {Number(s.longitude).toFixed(5)}</div>
      </div>
      <div className="mt-2 flex gap-1.5">
        <a href={`https://www.google.com/maps/dir/?api=1&destination=${s.latitude},${s.longitude}`} target="_blank" rel="noreferrer"
          className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"><Navigation className="size-3" />{km ? 'ទៅទីនេះ' : 'Directions'}</a>
        {onEdit && <button onClick={onEdit} className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-200"><Pencil className="size-3" />{km ? 'កែ' : 'Edit'}</button>}
      </div>
    </div>
  );
}

export default function ProjectMap({ project: p, sites = [], canEdit, onChanged }) {
  const { lang } = useI18n();
  const km = lang === 'km';
  const label = useEnum();
  const toast = useToast();
  const mapRef = useRef(null);
  const [mode, setMode] = useState(null); // null | 'route' | 'center' | 'site'
  const [draft, setDraft] = useState([]);
  const [useLen, setUseLen] = useState(true);
  const [center, setCenter] = useState(null);
  const [siteForm, setSiteForm] = useState(null);
  const [selected, setSelected] = useState(null);
  const [del, setDel] = useState(null);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState('');

  const route = useMemo(() => toLatLngs(p.route), [p.route]);
  const hasCenter = p.latitude != null && p.longitude != null;
  const pc = hasCenter ? [Number(p.latitude), Number(p.longitude)] : midpoint(route);
  const fitPts = useMemo(() => [...route, ...sites.map((s) => [Number(s.latitude), Number(s.longitude)]), ...(hasCenter ? [[Number(p.latitude), Number(p.longitude)]] : [])],
    [route, sites, hasCenter, p.latitude, p.longitude]);
  const draftKm = lengthKm(draft);
  const shownSites = sites.filter((s) => !filter || s.status === filter);
  const counts = sites.reduce((a, s) => ({ ...a, [s.status]: (a[s.status] || 0) + 1 }), {});

  const start = (m) => {
    setSelected(null);
    if (m === 'route') { setDraft(route); setUseLen(true); }
    if (m === 'center') setCenter(pc);
    setMode(m);
  };
  const map = () => mapRef.current;
  const saveMap = async (body) => {
    setBusy(true);
    try {
      await api.put(`/projects/${p.id}/map`, { map_zoom: Math.round(map()?.getZoom() || 12), ...body });
      toast.success(km ? 'បានរក្សាទុកផែនទី' : 'Map saved'); setMode(null); onChanged?.();
    } catch (e) { toast.error(e); } finally { setBusy(false); }
  };
  const saveRoute = () => {
    const body = { route: draft.length >= 2 ? draft.map(([la, ln]) => [Number(ln.toFixed(6)), Number(la.toFixed(6))]) : null };
    if (draft.length >= 2 && useLen) body.road_length_km = Number(draftKm.toFixed(2));
    if (!hasCenter && draft.length >= 2) { const m = midpoint(draft); body.latitude = Number(m[0].toFixed(6)); body.longitude = Number(m[1].toFixed(6)); }
    return saveMap(body);
  };
  const onMapClick = (ll) => {
    if (mode === 'route') setDraft((d) => [...d, [ll.lat, ll.lng]]);
    else if (mode === 'center') setCenter([ll.lat, ll.lng]);
    else if (mode === 'site') {
      if (!insideCambodia(ll.lat, ll.lng)) { toast.error(km ? 'សូមជ្រើសទីតាំងក្នុងប្រទេសកម្ពុជា' : 'Pick a location inside Cambodia'); return; }
      setSiteForm({ project_id: p.id, latitude: ll.lat.toFixed(6), longitude: ll.lng.toFixed(6) }); setMode(null);
    }
  };
  const fly = (s) => { setSelected(s.id); map()?.flyTo([Number(s.latitude), Number(s.longitude)], 16, { duration: 0.8 }); };
  const goTo = ({ lat, lng }) => map()?.flyTo([lat, lng], 15, { duration: 0.8 });

  const HELP = {
    route: km ? 'ចុចលើផែនទីតាមបណ្តោយផ្លូវ ដើម្បីគូសខ្សែផ្លូវ។ អូសចំណុចដើម្បីកែ ចុចពីរដងលើចំណុចដើម្បីលុប។' : 'Click along the road to draw it. Drag a point to adjust it, double-click a point to remove it.',
    center: km ? 'ចុចលើផែនទី ឬអូសសញ្ញាដើម្បីកំណត់ទីតាំងគម្រោង។' : 'Click the map or drag the marker to set the project location.',
    site: km ? 'ចុចលើកន្លែងដែលត្រូវសាងសង់ (ស្ពាន លូ ជំរុំ…)។' : 'Click where the work must be done (bridge, culvert, camp…).',
  };

  return (
    <Card padded={false} className="overflow-hidden xl:col-span-2"
      title={km ? 'ផែនទីគម្រោង និងទីតាំងការងារ' : 'Project map & work sites'} icon={MapPin}
      subtitle={[p.road_length_km && `${num(p.road_length_km, 1)} km`, `${sites.length} ${km ? 'ទីតាំង' : 'sites'}`].filter(Boolean).join(' · ')}
      action={canEdit && !mode && (
        <div className="flex flex-wrap justify-end gap-1.5 pr-5 pt-5">
          <Button size="sm" variant="outline" icon={Route} onClick={() => start('route')}>{route.length ? (km ? 'កែខ្សែផ្លូវ' : 'Edit road') : (km ? 'គូសខ្សែផ្លូវ' : 'Draw road')}</Button>
          <Button size="sm" variant="outline" icon={Crosshair} onClick={() => start('center')}>{km ? 'ទីតាំងគម្រោង' : 'Set location'}</Button>
          <Button size="sm" icon={Plus} onClick={() => start('site')}>{km ? 'បន្ថែមទីតាំង' : 'Add site'}</Button>
        </div>
      )}>
      <div className="relative">
        <BaseMap className="h-[440px] border-y border-slate-100" mapRef={mapRef} center={pc || KH_CENTER} zoom={pc ? (p.map_zoom || 12) : 7} scrollZoom={!!mode}
          overlay={<><PlaceSearch onPick={goTo} /><LocateButton onLocate={(l) => { goTo(l); if (mode === 'center') setCenter([l.lat, l.lng]); }} /></>}>
          <AutoResize />
          <FitTo points={fitPts} fitKey={p.id} maxZoom={p.map_zoom || 14} />
          {mode && <ClickCatcher onClick={onMapClick} />}

          {mode === 'route' ? (
            <>
              {draft.length > 1 && <Polyline positions={draft} pathOptions={{ color: '#f59e0b', weight: 5, dashArray: '10 8' }} />}
              {draft.map((pt, i) => (
                <Marker key={`${i}-${pt[0]}-${pt[1]}`} position={pt} icon={vertexIcon} draggable
                  eventHandlers={{
                    dragend: (e) => { const ll = e.target.getLatLng(); setDraft((d) => d.map((x, j) => (j === i ? [ll.lat, ll.lng] : x))); },
                    dblclick: () => setDraft((d) => d.filter((_, j) => j !== i)),
                  }}>
                  {(i === 0 || i === draft.length - 1) && <Tooltip direction="top" offset={[0, -8]} permanent>{i === 0 ? (km ? 'ចាប់ផ្តើម' : 'Start') : (km ? 'ចុង' : 'End')}</Tooltip>}
                </Marker>
              ))}
            </>
          ) : <RoadLine positions={route} dim={mode === 'site'} />}

          {mode === 'center' && center && (
            <Marker position={center} icon={crossIcon} draggable eventHandlers={{ dragend: (e) => { const ll = e.target.getLatLng(); setCenter([ll.lat, ll.lng]); } }} />
          )}
          {mode !== 'center' && pc && (
            <Marker position={pc} icon={projectPin(p.code, p.status)}>
              <Popup><div className="font-bold text-navy-800">{km && p.name_km ? p.name_km : p.name}</div><div className="text-xs text-slate-500">{p.code} · {Number(p.progress)}%</div></Popup>
            </Marker>
          )}
          {mode !== 'route' && shownSites.map((s) => (
            <Marker key={s.id} position={[Number(s.latitude), Number(s.longitude)]} icon={sitePin(s.site_type, s.status, selected === s.id)}
              eventHandlers={{ click: () => setSelected(s.id) }}>
              <Tooltip direction="right" offset={[6, -18]}>{km && s.name_km ? s.name_km : s.name}</Tooltip>
              <Popup><SitePopup s={s} km={km} label={label} onEdit={canEdit ? () => setSiteForm(s) : null} /></Popup>
            </Marker>
          ))}
        </BaseMap>

        {/* legend */}
        {!mode && sites.length > 0 && (
          <div className="pointer-events-none absolute bottom-6 left-2 z-[1000] hidden rounded-xl bg-white/95 px-3 py-2 text-[11px] shadow-lg ring-1 ring-black/5 sm:block">
            {Object.entries(STATUS_COLOR).filter(([k]) => counts[k]).map(([k, c]) => (
              <div key={k} className="flex items-center gap-1.5"><span className="size-2.5 rounded-full border-2" style={{ borderColor: c }} />{label(k)} <b className="ml-auto pl-2">{counts[k]}</b></div>
            ))}
          </div>
        )}

        {/* editing bar */}
        <AnimatePresence>
          {mode && (
            <motion.div initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 30, opacity: 0 }}
              className="absolute inset-x-3 bottom-3 z-[1000] mx-auto flex max-w-3xl flex-wrap items-center gap-2 rounded-2xl bg-navy-800/95 p-3 text-white shadow-2xl backdrop-blur">
              <div className="min-w-[200px] flex-1 text-xs leading-relaxed text-slate-200">{HELP[mode]}</div>
              {mode === 'route' && (
                <>
                  <span className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-xs font-bold"><Ruler className="size-3.5 text-brand" />{draftKm.toFixed(2)} km · {draft.length} {km ? 'ចំណុច' : 'pts'}</span>
                  <label className="inline-flex items-center gap-1.5 text-xs"><input type="checkbox" checked={useLen} onChange={(e) => setUseLen(e.target.checked)} className="accent-amber-500" />{km ? 'ប្រើជាប្រវែងផ្លូវ' : 'Use as road length'}</label>
                  <Button size="sm" variant="ghost" icon={Undo2} className="!text-white hover:!bg-white/10" disabled={!draft.length} onClick={() => setDraft((d) => d.slice(0, -1))}>{km ? 'ថយ' : 'Undo'}</Button>
                  <Button size="sm" variant="ghost" icon={Trash2} className="!text-white hover:!bg-white/10" disabled={!draft.length} onClick={() => setDraft([])}>{km ? 'សម្អាត' : 'Clear'}</Button>
                </>
              )}
              <Button size="sm" variant="ghost" icon={X} className="!text-white hover:!bg-white/10" onClick={() => setMode(null)}>{km ? 'បោះបង់' : 'Cancel'}</Button>
              {mode === 'route' && <Button size="sm" icon={Save} loading={busy} disabled={draft.length === 1} onClick={saveRoute}>{km ? 'រក្សាទុក' : 'Save road'}</Button>}
              {mode === 'center' && <Button size="sm" icon={Save} loading={busy} disabled={!center} onClick={() => saveMap({ latitude: Number(center[0].toFixed(6)), longitude: Number(center[1].toFixed(6)) })}>{km ? 'រក្សាទុក' : 'Save location'}</Button>}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* sites list */}
      <div className="p-4">
        <div className="mb-2 flex flex-wrap items-center gap-1.5">
          {['', 'PLANNED', 'IN_PROGRESS', 'DONE', 'ON_HOLD'].map((st) => (
            <button key={st || 'all'} onClick={() => setFilter(st)}
              className={cx('rounded-full px-2.5 py-1 text-xs font-semibold transition', filter === st ? 'bg-navy-800 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200')}>
              {st ? label(st) : (km ? 'ទាំងអស់' : 'All')} <span className="opacity-70">{st ? counts[st] || 0 : sites.length}</span>
            </button>
          ))}
          {pc && <a className="ml-auto text-xs font-semibold text-blue-600 hover:underline" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${pc[0]},${pc[1]}`}>{km ? 'បើកផ្លូវក្នុង Google Maps →' : 'Directions in Google Maps →'}</a>}
        </div>
        {shownSites.length ? (
          <ul className="grid gap-2 md:grid-cols-2">
            {shownSites.map((s) => (
              <li key={s.id} className={cx('group flex items-center gap-3 rounded-xl border p-2.5 transition', selected === s.id ? 'border-brand bg-brand-light/50' : 'border-slate-100 hover:border-slate-300')}>
                <span className="grid size-9 shrink-0 place-items-center rounded-xl text-white shadow-sm" style={{ background: TYPE_COLOR[s.site_type], boxShadow: `inset 0 0 0 2px ${STATUS_COLOR[s.status]}` }}><SiteGlyph type={s.site_type} /></span>
                <button className="min-w-0 flex-1 text-left" onClick={() => fly(s)}>
                  <div className="truncate text-sm font-semibold text-slate-800">{km && s.name_km ? s.name_km : s.name}</div>
                  <div className="flex items-center gap-2 text-[11px] text-slate-500">
                    <span>{label(s.site_type)}</span>{s.chainage && <span className="font-mono">{s.chainage}</span>}
                    <span className="ml-auto inline-flex items-center gap-1 font-semibold" style={{ color: STATUS_COLOR[s.status] }}><span className="size-1.5 rounded-full" style={{ background: STATUS_COLOR[s.status] }} />{label(s.status)} · {Number(s.progress)}%</span>
                  </div>
                  <Progress value={Number(s.progress)} tone={s.status === 'DONE' ? 'bg-ok' : 'bg-brand'} height="h-1" className="mt-1" />
                </button>
                <div className="flex shrink-0 flex-col gap-0.5 opacity-60 transition group-hover:opacity-100">
                  <button title={km ? 'មើលលើផែនទី' : 'Show on map'} onClick={() => fly(s)} className="rounded p-1 text-slate-500 hover:bg-slate-100"><Focus className="size-3.5" /></button>
                  {canEdit && <button title={km ? 'កែ' : 'Edit'} onClick={() => setSiteForm(s)} className="rounded p-1 text-slate-500 hover:bg-slate-100"><Pencil className="size-3.5" /></button>}
                  {canEdit && s.status === 'PLANNED' && <button title={km ? 'លុប' : 'Delete'} onClick={() => setDel(s)} className="rounded p-1 text-red-500 hover:bg-red-50"><Trash2 className="size-3.5" /></button>}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-6 text-center text-sm text-slate-400">
            {sites.length ? (km ? 'គ្មានទីតាំងក្នុងស្ថានភាពនេះ' : 'No sites with this status') : (km ? 'មិនទាន់មានទីតាំងការងារ។ ចុច “បន្ថែមទីតាំង” រួចចុចលើផែនទី។' : 'No work sites yet. Press “Add site” and click on the map.')}
          </p>
        )}
      </div>

      <SiteModal site={siteForm} onClose={() => setSiteForm(null)} onSaved={() => onChanged?.()} />
      <ConfirmDialog open={!!del} onClose={() => setDel(null)} tone="danger" title={km ? 'លុបទីតាំង' : 'Delete work site'}
        message={km ? `លុប “${del?.name_km || del?.name}”? (អាចលុបបានតែទីតាំងដែលនៅ “គ្រោងទុក” ប៉ុណ្ណោះ)` : `Delete “${del?.name}”? Only planned sites can be deleted; others should be set to Cancelled.`}
        onConfirm={async () => { await api.del(`/projects/sites/${del.id}`); toast.success(km ? 'បានលុប' : 'Deleted'); onChanged?.(); }} />
    </Card>
  );
}
