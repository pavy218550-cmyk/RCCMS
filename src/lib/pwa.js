// Install RCCMS as an app (phone home screen / computer desktop) and register the service worker.
import { useEffect, useState } from 'react';

let deferred = null; // the browser's install prompt, kept until the person clicks "Install"
const listeners = new Set();
const emit = () => listeners.forEach((f) => f());

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; emit(); });
  window.addEventListener('appinstalled', () => { deferred = null; emit(); });
}

/** Register the service worker (built site only: the dev server must never be cached). */
export function registerServiceWorker() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  // The service worker caches with root-absolute paths, so it only works when the site is at '/'.
  // On a sub-path host (GitHub Pages /<repo>/) skip it to avoid a broken cache.
  if (import.meta.env.BASE_URL !== '/') return;
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => { /* not installable here */ }); });
}

const standalone = () => window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;

/**
 * { canInstall, installed, ios, install() }
 * canInstall: Chrome / Edge / Android offered installation. ios: Safari, where it is "Share → Add to Home Screen".
 */
export function useInstall() {
  const [, force] = useState(0);
  useEffect(() => { const f = () => force((n) => n + 1); listeners.add(f); return () => listeners.delete(f); }, []);
  const installed = standalone();
  return {
    installed,
    canInstall: !!deferred && !installed,
    ios: isIos() && !installed,
    async install() {
      if (!deferred) return false;
      deferred.prompt();
      const { outcome } = await deferred.userChoice;
      deferred = null; emit();
      return outcome === 'accepted';
    },
  };
}
