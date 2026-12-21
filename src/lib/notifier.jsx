import { useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import { usePrefs, ding } from './prefs.jsx';
import { useToast } from '../components/ui.jsx';

/** Ask the browser for permission to show OS notifications (once). Call from a user gesture. */
export function ensureNotifyPermission() {
  try {
    if (typeof Notification === 'undefined') return;
    if (Notification.permission === 'default') Notification.requestPermission().catch(() => {});
  } catch { /* unsupported */ }
}

export function canOsNotify() {
  try { return typeof Notification !== 'undefined' && Notification.permission === 'granted'; } catch { return false; }
}

function toHref(link) {
  if (!link) return null;
  // GitHub Pages build serves under a sub-path with HashRouter.
  return import.meta.env.BASE_URL && import.meta.env.BASE_URL !== '/' ? '#' + link : link;
}

/** Show an OS/desktop notification — only while the tab is hidden (an in-app toast covers the focused case). */
export function osNotify({ title, body, link }) {
  try {
    if (!canOsNotify() || !document.hidden) return;
    const n = new Notification(title || 'RCCMS', { body: body || '', icon: '/brand/logo-mark.png', tag: 'rccms-notify', renotify: true });
    n.onclick = () => { try { window.focus(); const h = toHref(link); if (h) window.location.assign(h); } catch { /* ignore */ } n.close(); };
  } catch { /* ignore */ }
}

/**
 * Poll /notifications and, when a new one arrives, play a sound, show an in-app toast,
 * and (while the tab is in the background) raise an OS notification. Works for every
 * signed-in user — staff and customers alike — because the server files notification
 * rows for both. Returns the bell state so a header can render a badge/dropdown.
 */
export function useNotifications({ interval = 30000, sound: soundProp } = {}) {
  const prefs = usePrefs();
  const sound = soundProp != null ? soundProp : prefs.notify_sound;
  const toast = useToast();
  const [data, setData] = useState({ rows: [], unread: 0 });
  const last = useRef(null);

  useEffect(() => {
    let live = true;
    const load = () => api.get('/notifications').then((d) => {
      if (!live || !d) return;
      if (last.current != null && d.unread > last.current) {
        const fresh = (d.rows || []).find((x) => x.is_read === 'N');
        if (sound) ding();
        if (fresh) {
          toast?.info?.(fresh.title ? `🔔 ${fresh.title}` : (fresh.message || 'New notification'));
          osNotify({ title: fresh.title || 'RCCMS', body: fresh.message || '', link: fresh.link });
        }
      }
      last.current = d.unread;
      setData(d);
    }).catch(() => {});
    load();
    const id = setInterval(load, interval);
    const onVis = () => { if (!document.hidden) load(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { live = false; clearInterval(id); document.removeEventListener('visibilitychange', onVis); };
  }, [sound, interval]); // eslint-disable-line react-hooks/exhaustive-deps

  const markAllRead = async () => {
    try { await api.post('/notifications/read-all'); } catch { /* ignore */ }
    last.current = 0;
    setData((d) => ({ ...d, unread: 0, rows: (d.rows || []).map((r) => ({ ...r, is_read: 'Y' })) }));
  };
  const reload = () => api.get('/notifications').then((d) => { if (d) { last.current = d.unread; setData(d); } }).catch(() => {});

  return { ...data, markAllRead, reload };
}
