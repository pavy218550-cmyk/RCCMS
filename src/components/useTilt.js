import { useCallback, useRef } from 'react';

/**
 * Mouse-tracking 3D tilt for cards. Put the returned `outer` ref + handlers on the element the pointer
 * moves over, the `inner` ref on the child that should rotate (parent needs perspective + the child
 * transform-style: preserve-3d), and optionally the `glareRef` on a full-bleed overlay for a moving
 * sheen. Transforms are written straight to the DOM (no re-render per mousemove) and the effect is
 * skipped on touch, when the OS asks for reduced motion, and when the super-admin turns animations off.
 */
export function useTilt({ max = 9, scale = 1.02 } = {}) {
  const outer = useRef(null);
  const inner = useRef(null);
  const glareRef = useRef(null);
  const raf = useRef(0);

  const enabled = () => {
    if (typeof window === 'undefined') return false;
    if (document.documentElement.classList.contains('no-anim')) return false;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
    if (window.matchMedia?.('(hover: none)').matches) return false;
    return true;
  };

  const onPointerMove = useCallback((e) => {
    if (!enabled() || !outer.current || !inner.current) return;
    const r = outer.current.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width;
    const py = (e.clientY - r.top) / r.height;
    const rx = (0.5 - py) * 2 * max;
    const ry = (px - 0.5) * 2 * max;
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => {
      if (inner.current) inner.current.style.transform = `rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) scale(${scale})`;
      if (glareRef.current) {
        glareRef.current.style.opacity = '1';
        glareRef.current.style.background = `radial-gradient(circle at ${(px * 100).toFixed(0)}% ${(py * 100).toFixed(0)}%, rgba(255,255,255,.30), transparent 48%)`;
      }
    });
  }, [max, scale]);

  const onPointerLeave = useCallback(() => {
    cancelAnimationFrame(raf.current);
    if (inner.current) inner.current.style.transform = '';
    if (glareRef.current) glareRef.current.style.opacity = '0';
  }, []);

  return { outer, inner, glareRef, onPointerMove, onPointerLeave };
}
