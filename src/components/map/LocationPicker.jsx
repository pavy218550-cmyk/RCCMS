import { useRef } from 'react';
import { Marker } from 'react-leaflet';
import { MapPinned, Trash2 } from 'lucide-react';
import { AutoResize, BaseMap, ClickCatcher, KH_CENTER, KH_ZOOM, LocateButton, PlaceSearch, crossIcon } from './MapKit.jsx';

/** Pick a point on a real map: click, drag the marker, search a place, or use GPS. */
export default function LocationPicker({ lat, lng, onChange, height = 'h-72' }) {
  const km = document.documentElement.lang === 'km';
  const mapRef = useRef(null);
  const has = lat !== '' && lng !== '' && lat != null && lng != null && Number.isFinite(Number(lat)) && Number.isFinite(Number(lng));
  const pos = has ? [Number(lat), Number(lng)] : null;
  const set = (a, b, fly) => {
    onChange(a.toFixed(6), b.toFixed(6));
    if (fly) mapRef.current?.flyTo([a, b], Math.max(mapRef.current.getZoom(), 14), { duration: 0.7 });
  };
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200">
      <BaseMap className={height} mapRef={mapRef} center={pos || KH_CENTER} zoom={pos ? 13 : KH_ZOOM} scrollZoom
        overlay={<><PlaceSearch onPick={(p) => set(p.lat, p.lng, true)} className="w-52" /><LocateButton onLocate={(p) => set(p.lat, p.lng, true)} /></>}>
        <AutoResize />
        <ClickCatcher onClick={(ll) => set(ll.lat, ll.lng)} />
        {pos && <Marker position={pos} icon={crossIcon} draggable eventHandlers={{ dragend: (e) => { const ll = e.target.getLatLng(); set(ll.lat, ll.lng); } }} />}
      </BaseMap>
      <div className="flex items-center gap-2 bg-slate-50 px-3 py-2 text-xs text-slate-500">
        <MapPinned className="size-4 shrink-0 text-brand-dark" />
        <span className="flex-1">{pos ? <span className="font-mono text-slate-700">{pos[0].toFixed(6)}, {pos[1].toFixed(6)}</span>
          : (km ? 'ចុចលើផែនទី ស្វែងរកឈ្មោះកន្លែង ឬប្រើ GPS ដើម្បីកំណត់ទីតាំង' : 'Click the map, search a place or use GPS to set the location')}</span>
        {pos && <button type="button" onClick={() => onChange('', '')} className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-semibold text-red-600 hover:bg-red-50"><Trash2 className="size-3.5" />{km ? 'លុប' : 'Clear'}</button>}
      </div>
    </div>
  );
}
