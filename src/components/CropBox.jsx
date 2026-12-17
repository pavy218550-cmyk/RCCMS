import { useRef } from 'react';

const MIN = 0.06;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * Free-form crop: drag the corners or edges, or drag inside the box to move it. Works with mouse and touch.
 * `value` / `onChange` use fractions of the image: { x, y, w, h } in 0..1.
 * `aspect` (optional, width / height in pixels, e.g. 1 for a profile photo) locks the shape; then only the corners resize.
 */
export default function CropBox({ src, value, onChange, aspect, round = false, className = '' }) {
  const wrap = useRef(null);
  const drag = useRef(null);

  const down = (mode) => (e) => {
    e.preventDefault(); e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = { mode, sx: e.clientX, sy: e.clientY, start: { ...value }, rect: wrap.current.getBoundingClientRect() };
  };
  const move = (e) => {
    const d = drag.current; if (!d) return;
    const dx = (e.clientX - d.sx) / d.rect.width, dy = (e.clientY - d.sy) / d.rect.height;
    const s = d.start; let { x, y, w, h } = s;
    if (d.mode === 'move') { x = clamp(s.x + dx, 0, 1 - s.w); y = clamp(s.y + dy, 0, 1 - s.h); }
    else {
      if (d.mode.includes('w')) { x = clamp(s.x + dx, 0, s.x + s.w - MIN); w = s.x + s.w - x; }
      if (d.mode.includes('e')) { w = clamp(s.w + dx, MIN, 1 - s.x); }
      if (d.mode.includes('n')) { y = clamp(s.y + dy, 0, s.y + s.h - MIN); h = s.y + s.h - y; }
      if (d.mode.includes('s')) { h = clamp(s.h + dy, MIN, 1 - s.y); }
    }
    if (aspect && d.mode !== 'move') {
      // Keep the pixel ratio: h (fraction) = w * (imgW / imgH) / aspect. Anchor the corner opposite the one dragged.
      const k = d.rect.width / d.rect.height / aspect;
      const right = s.x + s.w, bottom = s.y + s.h;
      const maxW = Math.min(d.mode.includes('w') ? right : 1 - s.x, (d.mode.includes('n') ? bottom : 1 - s.y) / k);
      w = clamp(w, MIN, maxW); h = w * k;
      x = d.mode.includes('w') ? right - w : s.x;
      y = d.mode.includes('n') ? bottom - h : s.y;
    }
    onChange({ x, y, w, h });
  };
  const up = () => { drag.current = null; };

  const pct = (v) => `${v * 100}%`;
  const handle = (mode, style, cls) => (
    <div onPointerDown={down(mode)} style={style}
      className={`absolute z-10 grid place-items-center ${cls}`}>
      <span className={mode.length === 2 ? 'size-4 rounded-full border-[3px] border-white bg-brand shadow-[0_1px_6px_rgba(0,0,0,.6)] sm:size-3.5'
        : (mode === 'n' || mode === 's') ? 'h-1.5 w-8 rounded-full bg-white shadow-[0_1px_4px_rgba(0,0,0,.6)]' : 'h-8 w-1.5 rounded-full bg-white shadow-[0_1px_4px_rgba(0,0,0,.6)]'} />
    </div>
  );

  return (
    <div className={`flex justify-center ${className}`}>
      <div ref={wrap} className="relative inline-block touch-none select-none" onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <img src={src} alt="" draggable="false" className="block max-h-[460px] max-w-full" />
        {/* darkened area outside the crop, clipped to the image */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute" style={{ left: pct(value.x), top: pct(value.y), width: pct(value.w), height: pct(value.h), boxShadow: '0 0 0 9999px rgba(8,15,30,.62)', borderRadius: round ? '50%' : 0 }} />
        </div>
        <div onPointerDown={down('move')} className="absolute cursor-move outline outline-2 outline-brand"
          style={{ left: pct(value.x), top: pct(value.y), width: pct(value.w), height: pct(value.h) }}>
          {/* rule-of-thirds guides */}
          <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
            {Array.from({ length: 9 }).map((_, i) => <div key={i} className="border border-white/25" />)}
          </div>
          {handle('nw', { left: -14, top: -14, width: 28, height: 28 }, 'cursor-nwse-resize')}
          {handle('ne', { right: -14, top: -14, width: 28, height: 28 }, 'cursor-nesw-resize')}
          {handle('sw', { left: -14, bottom: -14, width: 28, height: 28 }, 'cursor-nesw-resize')}
          {handle('se', { right: -14, bottom: -14, width: 28, height: 28 }, 'cursor-nwse-resize')}
          {!aspect && handle('n', { left: '50%', top: -12, width: 44, height: 24, marginLeft: -22 }, 'cursor-ns-resize')}
          {!aspect && handle('s', { left: '50%', bottom: -12, width: 44, height: 24, marginLeft: -22 }, 'cursor-ns-resize')}
          {!aspect && handle('w', { top: '50%', left: -12, height: 44, width: 24, marginTop: -22 }, 'cursor-ew-resize')}
          {!aspect && handle('e', { top: '50%', right: -12, height: 44, width: 24, marginTop: -22 }, 'cursor-ew-resize')}
        </div>
      </div>
    </div>
  );
}
