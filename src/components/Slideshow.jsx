import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { cx } from './ui.jsx';

/** Real photos of the fleet and sites (public/equipment, see CREDITS.md). */
export const FLEET_SLIDES = [
  { src: '/equipment/roadwork.jpg', en: ['Building better roads', 'Grading and paving across Cambodia'], km: ['សាងសង់ផ្លូវឲ្យកាន់តែល្អ', 'ការពង្រាប និងចាក់កៅស៊ូទូទាំងកម្ពុជា'] },
  { src: '/equipment/excavator.jpg', en: ['Excavators on site', 'Earthworks, trenching and loading'], km: ['អេស្កាវ៉ាទ័រនៅការដ្ឋាន', 'ជីកដី ជីកប្រឡាយ និងលើកដាក់'] },
  { src: '/equipment/paver.jpg', en: ['Asphalt paving', 'Smooth, durable surfaces'], km: ['ចាក់កៅស៊ូ', 'ផ្ទៃផ្លូវរលោង និងធន់'] },
  { src: '/equipment/roller.jpg', en: ['Compaction', 'Rollers for a solid base'], km: ['បង្ហាប់ដី', 'ម៉ាស៊ីនកិនសម្រាប់គ្រឹះរឹងមាំ'] },
  { src: '/equipment/grader.jpg', en: ['Motor graders', 'Shaping every kilometre'], km: ['ម៉ាស៊ីនពង្រាប', 'រៀបចំរាងផ្លូវគ្រប់គីឡូម៉ែត្រ'] },
  { src: '/equipment/dumptruck.jpg', en: ['Haulage', 'Dump trucks moving material daily'], km: ['ដឹកជញ្ជូន', 'ឡានចាក់ដឹកសម្ភារៈរាល់ថ្ងៃ'] },
  { src: '/equipment/crane.jpg', en: ['Lifting', 'Truck-mounted crane for bridges and culverts'], km: ['លើកសម្ភារៈធ្ងន់', 'ឡានស្ទូចសម្រាប់ស្ពាន និងលូ'] },
  { src: '/equipment/mixer.jpg', en: ['Concrete', 'Fresh concrete delivered to site'], km: ['បេតុង', 'ដឹកបេតុងស្រស់ដល់ការដ្ឋាន'] },
];

// Each slide drifts in a different direction so it never feels repetitive. Scale always leaves room for the pan (no edges show).
const MOTIONS = [
  { from: { scale: 1.18, x: '-3%', y: '-2%' }, to: { scale: 1.08, x: '2%', y: '1%' } },
  { from: { scale: 1.08, x: '2%', y: '2%' }, to: { scale: 1.2, x: '-2%', y: '-1%' } },
  { from: { scale: 1.2, x: '3%', y: '0%' }, to: { scale: 1.08, x: '-3%', y: '0%' } },
  { from: { scale: 1.08, x: '0%', y: '-3%' }, to: { scale: 1.16, x: '0%', y: '2%' } },
];

/**
 * Video-like slideshow: crossfade + slow zoom/pan (Ken Burns), animated captions, story-style progress bars.
 * Pauses on hover, swipe on phones, arrows on desktop. Respects "reduce motion".
 * slides: [{ src, en:[title, subtitle], km:[title, subtitle] }] — or { src, video: '/media/x.mp4' } for a real clip.
 */
export default function Slideshow({ slides = FLEET_SLIDES, lang = 'km', interval = 5500, className = '', children, captions = true, controls = true, progress = true, rounded = 'rounded-3xl' }) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const [tick, setTick] = useState(0); // restarts the progress bar
  const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const n = slides.length;
  const go = useCallback((d) => { setI((x) => (x + d + n) % n); setTick((t) => t + 1); }, [n]);
  const timer = useRef(null);
  useEffect(() => {
    if (paused || n < 2) return undefined;
    timer.current = setTimeout(() => go(1), interval);
    return () => clearTimeout(timer.current);
  }, [i, paused, interval, go, n, tick]);
  // Preload the next photo so the crossfade never shows a blank frame.
  useEffect(() => { const nx = slides[(i + 1) % n]; if (nx?.src) { const im = new Image(); im.src = nx.src; } }, [i, n, slides]);

  const s = slides[i];
  const m = MOTIONS[i % MOTIONS.length];
  const cap = lang === 'km' ? s.km : s.en;
  return (
    <div className={cx('group/slide relative isolate overflow-hidden bg-black', rounded, className)}
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      <AnimatePresence initial={false}>
        <motion.div key={i} className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 1.1, ease: 'easeInOut' }}
          drag={n > 1 ? 'x' : false} dragConstraints={{ left: 0, right: 0 }} dragElastic={0.2}
          onDragEnd={(_, info) => { if (info.offset.x < -60) go(1); else if (info.offset.x > 60) go(-1); }}>
          {s.video ? (
            <video src={s.video} poster={s.src} className="size-full object-cover" autoPlay muted loop playsInline />
          ) : (
            <motion.img src={s.src} alt="" draggable={false} className="size-full select-none object-cover"
              initial={reduce ? false : m.from} animate={reduce ? undefined : m.to} transition={{ duration: interval / 1000 + 1.2, ease: 'linear' }} />
          )}
        </motion.div>
      </AnimatePresence>

      {/* readable overlay */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-black/10" />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/50 via-transparent to-transparent" />

      {captions && cap && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 p-5 pb-9 sm:p-7 sm:pb-11">
          <AnimatePresence mode="wait">
            <motion.div key={i} initial="h" animate="s" exit="x" variants={{ h: {}, s: { transition: { staggerChildren: 0.12, delayChildren: 0.25 } }, x: {} }}>
              <motion.div variants={{ h: { width: 0 }, s: { width: 48 }, x: { opacity: 0 } }} className="mb-3 h-1 rounded-full bg-brand" />
              <motion.h3 variants={{ h: { opacity: 0, y: 18 }, s: { opacity: 1, y: 0 }, x: { opacity: 0, y: -10 } }}
                className="font-display text-xl font-extrabold text-white drop-shadow sm:text-3xl">{cap[0]}</motion.h3>
              <motion.p variants={{ h: { opacity: 0, y: 14 }, s: { opacity: 1, y: 0 }, x: { opacity: 0 } }}
                className="mt-1 max-w-md text-sm text-white/85 sm:text-base">{cap[1]}</motion.p>
            </motion.div>
          </AnimatePresence>
        </div>
      )}

      {children && <div className="absolute inset-0">{children}</div>}

      {progress && n > 1 && (
        <div className="absolute inset-x-4 bottom-3 flex gap-1.5 sm:inset-x-6 sm:bottom-4">
          {slides.map((_, k) => (
            <button key={k} type="button" aria-label={`${k + 1}`} onClick={() => { setI(k); setTick((t) => t + 1); }} className="h-1 flex-1 overflow-hidden rounded-full bg-white/25">
              {k < i && <span className="block h-full w-full bg-white/90" />}
              {k === i && <motion.span key={`${tick}-${i}`} className="block h-full bg-brand" initial={{ width: '0%' }} animate={{ width: paused ? undefined : '100%' }} transition={{ duration: interval / 1000, ease: 'linear' }} />}
            </button>
          ))}
        </div>
      )}

      {controls && n > 1 && (
        <div className="absolute right-3 top-3 flex gap-1.5 opacity-0 transition group-hover/slide:opacity-100">
          <button type="button" onClick={() => go(-1)} aria-label="Previous" className="grid size-9 place-items-center rounded-full bg-black/40 text-white backdrop-blur hover:bg-black/60"><ChevronLeft className="size-5" /></button>
          <button type="button" onClick={() => setPaused((p) => !p)} aria-label={paused ? 'Play' : 'Pause'} className="grid size-9 place-items-center rounded-full bg-black/40 text-white backdrop-blur hover:bg-black/60">{paused ? <Play className="size-4" /> : <Pause className="size-4" />}</button>
          <button type="button" onClick={() => go(1)} aria-label="Next" className="grid size-9 place-items-center rounded-full bg-black/40 text-white backdrop-blur hover:bg-black/60"><ChevronRight className="size-5" /></button>
        </div>
      )}
    </div>
  );
}
