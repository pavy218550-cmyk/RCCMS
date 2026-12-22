// Renders a portal-chat message attachment: an image, a voice clip, a downloadable file, or a shared location (map).
import { Download, FileText, MapPin, ExternalLink, Mic } from 'lucide-react';
import { cx } from './ui.jsx';

export const fmtSize = (n) => (n == null ? '' : n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`);

export default function ChatAttachment({ m, mine, T }) {
  if (m.kind === 'VOICE' && m.attach_url) {
    return (
      <div className={cx('flex items-center gap-2.5 rounded-xl px-2.5 py-2', mine ? 'bg-white/10' : 'bg-slate-50 ring-1 ring-slate-200')}>
        <span className={cx('grid size-9 shrink-0 place-items-center rounded-full', mine ? 'bg-white/20 text-white' : 'bg-blue-100 text-blue-600')}><Mic className="size-[18px]" /></span>
        <audio controls preload="metadata" src={m.attach_url} className="h-9 w-48 max-w-[55vw]">
          <a href={m.attach_url}>{T('Voice message', 'សារសំឡេង')}</a>
        </audio>
      </div>
    );
  }
  if (m.kind === 'IMAGE' && m.attach_url) {
    return (
      <a href={m.attach_url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-xl ring-1 ring-black/5">
        <img src={m.attach_url} alt={m.attach_name || ''} loading="lazy" className="max-h-64 w-full max-w-xs object-cover" />
      </a>
    );
  }
  if (m.kind === 'FILE' && m.attach_url) {
    return (
      <a href={m.attach_url} target="_blank" rel="noreferrer" download={m.attach_name || true}
        className={cx('flex items-center gap-3 rounded-xl px-3 py-2.5 ring-1 transition', mine ? 'bg-white/10 ring-white/20 hover:bg-white/20' : 'bg-slate-50 ring-slate-200 hover:bg-slate-100')}>
        <span className={cx('grid size-9 shrink-0 place-items-center rounded-lg', mine ? 'bg-white/20 text-white' : 'bg-blue-100 text-blue-600')}><FileText className="size-5" /></span>
        <span className="min-w-0 flex-1">
          <span className={cx('block max-w-[180px] truncate text-sm font-bold', mine ? 'text-white' : 'text-navy-800')}>{m.attach_name || T('File', 'ឯកសារ')}</span>
          <span className={cx('text-[11px]', mine ? 'text-white/70' : 'text-slate-400')}>{fmtSize(m.attach_size)}</span>
        </span>
        <Download className={cx('size-4 shrink-0', mine ? 'text-white/80' : 'text-slate-400')} />
      </a>
    );
  }
  if (m.kind === 'LOCATION' && m.lat != null && m.lng != null) {
    const d = 0.008;
    const bbox = `${m.lng - d}%2C${m.lat - d}%2C${m.lng + d}%2C${m.lat + d}`;
    return (
      <div className="overflow-hidden rounded-xl ring-1 ring-black/5">
        <iframe title="map" className="h-40 w-64 max-w-full border-0 bg-white" loading="lazy"
          src={`https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${m.lat}%2C${m.lng}`} />
        <a href={`https://www.google.com/maps?q=${m.lat},${m.lng}`} target="_blank" rel="noreferrer"
          className={cx('flex items-center justify-center gap-1.5 py-2 text-xs font-bold', mine ? 'bg-white/10 text-white hover:bg-white/20' : 'bg-slate-50 text-blue-600 hover:bg-slate-100')}>
          <MapPin className="size-3.5" />{T('Open in Maps', 'បើកក្នុងផែនទី')}<ExternalLink className="size-3" />
        </a>
      </div>
    );
  }
  return null;
}
