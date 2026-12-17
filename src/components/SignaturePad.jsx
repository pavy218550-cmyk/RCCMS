// Draw a signature with a finger, stylus or mouse. Gives a transparent PNG (data URL) through onChange, or null when empty.
import { useEffect, useRef, useState } from 'react';
import { Eraser } from 'lucide-react';
import { Button } from './ui.jsx';

export default function SignaturePad({ onChange, height = 180, label }) {
  const ref = useRef(null);
  const drawing = useRef(false);
  const last = useRef(null);
  const ink = useRef(false); // read in handlers, which may run before a re-render
  const [empty, setEmpty] = useState(true);

  useEffect(() => {
    const c = ref.current;
    const fit = () => {
      const r = c.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      c.width = r.width * dpr; c.height = r.height * dpr;
      const g = c.getContext('2d');
      g.scale(dpr, dpr); g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#0b2a6b';
      ink.current = false; setEmpty(true); onChange?.(null);
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const pos = (e) => { const r = ref.current.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, p: e.pressure || 0.5 }; };
  const down = (e) => { e.preventDefault(); ref.current.setPointerCapture(e.pointerId); drawing.current = true; last.current = pos(e); };
  const move = (e) => {
    if (!drawing.current) return;
    const g = ref.current.getContext('2d');
    const p = pos(e);
    g.lineWidth = 1.6 + p.p * 2.2;
    g.beginPath(); g.moveTo(last.current.x, last.current.y); g.lineTo(p.x, p.y); g.stroke();
    last.current = p;
    if (!ink.current) { ink.current = true; setEmpty(false); }
  };
  const up = () => {
    if (!drawing.current) return;
    drawing.current = false;
    if (ink.current) onChange?.(ref.current.toDataURL('image/png'));
  };
  const clear = () => {
    const c = ref.current;
    c.getContext('2d').clearRect(0, 0, c.width, c.height);
    ink.current = false; setEmpty(true); onChange?.(null);
  };

  return (
    <div>
      <div className="relative overflow-hidden rounded-xl border-2 border-dashed border-slate-300 bg-white">
        <canvas ref={ref} style={{ height, touchAction: 'none' }} className="block w-full cursor-crosshair"
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={up} onPointerCancel={up} />
        <div className="pointer-events-none absolute inset-x-6 bottom-8 border-b border-slate-300" />
        {empty && <div className="pointer-events-none absolute inset-0 grid place-items-center text-sm text-slate-400">{label || '✍️'}</div>}
      </div>
      <div className="mt-1.5 flex justify-end"><Button size="sm" variant="ghost" icon={Eraser} onClick={clear}>Clear · លុប</Button></div>
    </div>
  );
}
