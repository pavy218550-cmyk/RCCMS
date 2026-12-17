import 'leaflet/dist/leaflet.css';
import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { MapContainer, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import { Layers, LocateFixed, Loader2, Satellite, Map as MapIcon, Search, X } from 'lucide-react';
import { cx } from '../ui.jsx';

// ---------------- constants ----------------
export const KH_CENTER = [12.55, 104.95];
export const KH_ZOOM = 7;
export const KH_BOUNDS = { minLat: 9.5, maxLat: 14.8, minLng: 102.3, maxLng: 107.7 };
export const insideCambodia = (lat, lng) => lat >= KH_BOUNDS.minLat && lat <= KH_BOUNDS.maxLat && lng >= KH_BOUNDS.minLng && lng <= KH_BOUNDS.maxLng;

const OSM_ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors';
const ESRI_ATTR = 'Imagery &copy; <a href="https://www.esri.com" target="_blank" rel="noreferrer">Esri</a>, Maxar, Earthstar Geographics';

export const SITE_TYPES = ['ROAD_SECTION', 'BRIDGE', 'CULVERT', 'DRAINAGE', 'INTERSECTION', 'CAMP', 'QUARRY', 'BATCH_PLANT', 'STOCKPILE', 'OTHER'];
export const SITE_STATUS = ['PLANNED', 'IN_PROGRESS', 'DONE', 'ON_HOLD', 'CANCELLED'];

// Small hand-drawn glyphs (24×24, stroke) so the pins need no image files.
const GLYPH = {
  ROAD_SECTION: '<path d="M5 20 9 4"/><path d="M19 20 15 4"/><path d="M12 5v2M12 11v2M12 17v2"/>',
  BRIDGE: '<path d="M2 17h20"/><path d="M4 17v-3a8 8 0 0 1 16 0v3"/><path d="M8 17v-6M12 17V9M16 17v-6"/>',
  CULVERT: '<path d="M3 19h18"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2.5"/>',
  DRAINAGE: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/><path d="M9 15a3 3 0 0 0 3 3"/>',
  INTERSECTION: '<path d="M12 2v20M2 12h20"/><circle cx="12" cy="12" r="3"/>',
  CAMP: '<path d="M2 20 12 4l10 16z"/><path d="M12 20 9 14h6z"/>',
  QUARRY: '<path d="m2 20 7-12 4 6 3-4 6 10z"/><path d="M9 8 7 5"/>',
  BATCH_PLANT: '<path d="M3 21V11l5 3v-3l5 3V5h4l1 16z"/><path d="M15 2v3"/>',
  STOCKPILE: '<path d="M2 20c3-7 6-11 10-11s7 4 10 11z"/><path d="M8 20c1-3 2-5 4-5s3 2 4 5"/>',
  OTHER: '<path d="M5 22V3"/><path d="M5 4h13l-3 4 3 4H5"/>',
};
export const TYPE_COLOR = {
  ROAD_SECTION: '#475569', BRIDGE: '#7c3aed', CULVERT: '#0891b2', DRAINAGE: '#2563eb', INTERSECTION: '#db2777',
  CAMP: '#16a34a', QUARRY: '#a16207', BATCH_PLANT: '#ea580c', STOCKPILE: '#78716c', OTHER: '#334155',
};
export const STATUS_COLOR = { PLANNED: '#64748b', IN_PROGRESS: '#2563eb', DONE: '#16a34a', ON_HOLD: '#f59e0b', CANCELLED: '#dc2626' };

export const glyphSvg = (type, size = 16, color = 'currentColor') =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${GLYPH[type] || GLYPH.OTHER}</svg>`;

/** Icon for a React list (same glyph as on the map). */
export function SiteGlyph({ type, className = 'size-4', color }) {
  return <span className={cx('inline-grid place-items-center', className)} style={color ? { color } : undefined} dangerouslySetInnerHTML={{ __html: glyphSvg(type, '100%') }} />;
}

const iconCache = new Map();
/** Teardrop pin: fill = work type, ring = status. */
export function sitePin(type, status, selected = false) {
  const key = `${type}|${status}|${selected}`;
  if (iconCache.has(key)) return iconCache.get(key);
  const c = TYPE_COLOR[type] || TYPE_COLOR.OTHER;
  const s = STATUS_COLOR[status] || '#64748b';
  const icon = L.divIcon({
    className: 'rc-pin-wrap',
    html: `<div class="rc-pin ${status === 'IN_PROGRESS' ? 'rc-pin--live' : ''} ${selected ? 'rc-pin--sel' : ''} ${status === 'CANCELLED' ? 'rc-pin--off' : ''}" style="--c:${c};--s:${s}">
      <div class="rc-pin__body">${glyphSvg(type, 16, '#fff')}</div>
      ${status === 'DONE' ? '<span class="rc-pin__done">✓</span>' : ''}</div>`,
    iconSize: [34, 42], iconAnchor: [17, 40], popupAnchor: [0, -36], tooltipAnchor: [14, -26],
  });
  iconCache.set(key, icon);
  return icon;
}

/** Project marker: rounded label with the project code. */
export function projectPin(code, status, selected = false) {
  const color = { ACTIVE: '#f59e0b', PLANNING: '#9333ea', ON_HOLD: '#f97316', COMPLETED: '#16a34a', CANCELLED: '#64748b' }[status] || '#f59e0b';
  return L.divIcon({
    className: 'rc-pin-wrap',
    html: `<div class="rc-proj ${selected ? 'rc-proj--sel' : ''}" style="--c:${color}"><span class="rc-proj__dot"></span>${String(code || '').replace(/[<>&"]/g, '')}</div>`,
    iconSize: null, iconAnchor: [14, 30], popupAnchor: [20, -28],
  });
}

export const vertexIcon = L.divIcon({ className: 'rc-vertex', iconSize: [14, 14], iconAnchor: [7, 7] });
export const crossIcon = L.divIcon({ className: 'rc-pin-wrap', html: '<div class="rc-target"></div>', iconSize: [30, 30], iconAnchor: [15, 15] });

// ---------------- geometry ----------------
const R = 6371.0088;
const rad = (d) => (d * Math.PI) / 180;
/** Length of a polyline of [lat, lng] points, in km. */
export function lengthKm(points = []) {
  let km = 0;
  for (let i = 1; i < points.length; i += 1) {
    const [a1, o1] = points[i - 1]; const [a2, o2] = points[i];
    const h = Math.sin(rad(a2 - a1) / 2) ** 2 + Math.cos(rad(a1)) * Math.cos(rad(a2)) * Math.sin(rad(o2 - o1) / 2) ** 2;
    km += 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  return km;
}
/** Point halfway along a polyline. */
export function midpoint(points = []) {
  if (!points.length) return null;
  const half = lengthKm(points) / 2; let acc = 0;
  for (let i = 1; i < points.length; i += 1) {
    const seg = lengthKm([points[i - 1], points[i]]);
    if (acc + seg >= half) { const f = seg ? (half - acc) / seg : 0; return [points[i - 1][0] + (points[i][0] - points[i - 1][0]) * f, points[i - 1][1] + (points[i][1] - points[i - 1][1]) * f]; }
    acc += seg;
  }
  return points[points.length - 1];
}
/** API route ([lng, lat]) → Leaflet ([lat, lng]) */
export const toLatLngs = (route) => (Array.isArray(route) ? route.map(([lng, lat]) => [lat, lng]) : []);

// ---------------- base map ----------------
export function BaseMap({ center = KH_CENTER, zoom = KH_ZOOM, className, children, overlay, scrollZoom = false, mapRef, layer: layerProp, onLayer }) {
  const [own, setOwn] = useState(() => localStorage.getItem('rccms.mapLayer') || 'street');
  const layer = layerProp || own;
  const setLayer = (l) => { localStorage.setItem('rccms.mapLayer', l); (onLayer || setOwn)(l); };
  return (
    <div className={cx('relative isolate overflow-hidden', className)}>
      <MapContainer center={center} zoom={zoom} scrollWheelZoom={scrollZoom} className="size-full" ref={mapRef} attributionControl worldCopyJump={false} maxZoom={19}>
        {layer === 'satellite' ? (
          <>
            <TileLayer key="sat" url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}" attribution={ESRI_ATTR} maxZoom={19} maxNativeZoom={18} />
            <TileLayer key="lbl" url="https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}" maxZoom={19} maxNativeZoom={18} opacity={0.9} />
          </>
        ) : (
          <TileLayer key="osm" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution={OSM_ATTR} maxZoom={19} />
        )}
        {children}
      </MapContainer>
      <div className="pointer-events-none absolute inset-x-2 top-2 z-[1000] flex items-start justify-end gap-2">
        <div className="pointer-events-auto flex items-start gap-2">{overlay}</div>
        <LayerToggle layer={layer} setLayer={setLayer} />
      </div>
    </div>
  );
}

function LayerToggle({ layer, setLayer }) {
  const km = document.documentElement.lang === 'km';
  return (
    <div className="pointer-events-auto flex overflow-hidden rounded-xl bg-white/95 p-0.5 text-xs font-semibold shadow-lg ring-1 ring-black/5 backdrop-blur" role="radiogroup" aria-label="Map layer">
      {[['street', MapIcon, km ? 'ផ្លូវ' : 'Street'], ['satellite', Satellite, km ? 'ផ្កាយរណប' : 'Satellite']].map(([v, Icon, l]) => (
        <button key={v} type="button" role="radio" aria-checked={layer === v} onClick={() => setLayer(v)}
          className={cx('flex items-center gap-1.5 rounded-[10px] px-2.5 py-1.5 transition', layer === v ? 'bg-navy-800 text-white' : 'text-slate-600 hover:bg-slate-100')}>
          <Icon className="size-3.5" /><span className="hidden sm:inline">{l}</span>
        </button>
      ))}
    </div>
  );
}
export { Layers };

/** Fit the map to points whenever `fitKey` changes. */
export function FitTo({ points, fitKey, maxZoom = 15, padding = 40 }) {
  const map = useMap();
  useEffect(() => {
    const pts = (points || []).filter((p) => p && Number.isFinite(p[0]) && Number.isFinite(p[1]));
    if (!pts.length) return;
    if (pts.length === 1) map.setView(pts[0], Math.min(maxZoom, 14));
    else map.fitBounds(L.latLngBounds(pts), { padding: [padding, padding], maxZoom });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey, map]);
  return null;
}

/** Calls onClick(latlng) for map clicks (not marker clicks). */
export function ClickCatcher({ onClick, cursor = 'crosshair' }) {
  const map = useMapEvents({ click: (e) => onClick?.(e.latlng) });
  useEffect(() => {
    const el = map.getContainer();
    if (onClick) { el.style.cursor = cursor; map.doubleClickZoom.disable(); }
    return () => { el.style.cursor = ''; map.doubleClickZoom.enable(); };
  }, [map, onClick, cursor]);
  return null;
}

/** Keeps Leaflet's size in sync when its container is resized (modals, tabs). */
export function AutoResize() {
  const map = useMap();
  useEffect(() => {
    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(map.getContainer());
    return () => ro.disconnect();
  }, [map]);
  return null;
}

// ---------------- place search (OpenStreetMap Nominatim, Cambodia only) ----------------
export function PlaceSearch({ onPick, className }) {
  const km = document.documentElement.lang === 'km';
  const [q, setQ] = useState('');
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const timer = useRef();
  useEffect(() => {
    clearTimeout(timer.current);
    if (q.trim().length < 3) { setRes(null); return undefined; }
    timer.current = setTimeout(async () => {
      setBusy(true);
      try {
        const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=kh&limit=6&accept-language=${km ? 'km,en' : 'en,km'}&q=${encodeURIComponent(q.trim())}`;
        const r = await fetch(url, { headers: { Accept: 'application/json' } });
        setRes(r.ok ? await r.json() : []);
      } catch { setRes([]); } finally { setBusy(false); }
    }, 600); // be gentle with the free service (max ~1 request/second)
    return () => clearTimeout(timer.current);
  }, [q, km]);
  return (
    <div className={cx('relative w-64 max-w-[70vw]', className)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={km ? 'ស្វែងរកទីកន្លែង…' : 'Search a place…'}
        onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }}
        className="h-9 w-full rounded-xl border-0 bg-white/95 pl-9 pr-8 text-sm shadow-lg ring-1 ring-black/5 outline-none backdrop-blur focus:ring-2 focus:ring-brand" />
      {busy ? <Loader2 className="absolute right-2.5 top-1/2 size-4 -translate-y-1/2 animate-spin text-slate-400" />
        : q && <button type="button" onClick={() => setQ('')} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700" aria-label="Clear"><X className="size-4" /></button>}
      {res && (
        <ul className="absolute inset-x-0 top-11 max-h-72 overflow-auto rounded-xl bg-white py-1 text-sm shadow-2xl ring-1 ring-black/5">
          {res.length ? res.map((r) => (
            <li key={r.place_id}>
              <button type="button" className="block w-full px-3 py-2 text-left hover:bg-slate-50"
                onClick={() => { onPick({ lat: Number(r.lat), lng: Number(r.lon), name: r.display_name, bbox: r.boundingbox?.map(Number) }); setRes(null); setQ(r.name || q); }}>
                <div className="truncate font-semibold text-slate-800">{r.name || r.display_name.split(',')[0]}</div>
                <div className="truncate text-xs text-slate-500">{r.display_name}</div>
              </button>
            </li>
          )) : <li className="px-3 py-2 text-slate-400">{km ? 'រកមិនឃើញ' : 'No match in Cambodia'}</li>}
          <li className="border-t border-slate-100 px-3 pt-1 text-[10px] text-slate-400">© OpenStreetMap Nominatim</li>
        </ul>
      )}
    </div>
  );
}

/** "My location" button using the device GPS (needs HTTPS or localhost). */
export function LocateButton({ onLocate }) {
  const km = document.documentElement.lang === 'km';
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const go = () => {
    if (!navigator.geolocation) { setErr('GPS not available'); return; }
    setBusy(true); setErr('');
    navigator.geolocation.getCurrentPosition(
      (p) => { setBusy(false); onLocate({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }); },
      (e) => { setBusy(false); setErr(e.code === 1 ? (km ? 'មិនបានអនុញ្ញាត GPS' : 'Location permission denied') : (km ? 'រកទីតាំងមិនឃើញ' : 'Could not get location')); },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 },
    );
  };
  return (
    <div className="relative">
      <button type="button" onClick={go} title={km ? 'ទីតាំងខ្ញុំ (GPS)' : 'My location (GPS)'}
        className="grid size-9 place-items-center rounded-xl bg-white/95 text-navy-800 shadow-lg ring-1 ring-black/5 backdrop-blur hover:bg-white">
        {busy ? <Loader2 className="size-4 animate-spin" /> : <LocateFixed className="size-4" />}
      </button>
      {err && <div className="absolute right-0 top-11 whitespace-nowrap rounded-lg bg-red-600 px-2 py-1 text-[11px] font-semibold text-white shadow">{err}</div>}
    </div>
  );
}

/** Imperative fly-to helper for children of the map. */
export function useFly() {
  const map = useMap();
  return (lat, lng, z = 15) => map.flyTo([lat, lng], z, { duration: 0.8 });
}
