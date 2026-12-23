// Dashboard card: the latest messages customers sent through the portal chat, unread first, so staff see
// them as soon as they sign in. Refreshes every 30 s. Shown only to roles that may open the customer portal.
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { MessagesSquare, ArrowRight } from 'lucide-react';
import { api } from '../lib/api.js';
import { ago } from '../lib/format.js';
import { Card, Avatar, cx } from './ui.jsx';

export default function CustomerMessagesCard({ km, lang }) {
  const navigate = useNavigate();
  const [threads, setThreads] = useState(null);

  useEffect(() => {
    let live = true;
    const load = () => api.get('/portal/threads').then((t) => live && setThreads(t || [])).catch(() => live && setThreads([]));
    load();
    const id = setInterval(load, 30000);
    return () => { live = false; clearInterval(id); };
  }, []);

  const list = (threads || []).slice().sort((a, b) => (Number(b.unread) > 0) - (Number(a.unread) > 0) || String(b.last_at).localeCompare(String(a.last_at))).slice(0, 6);
  const unread = (threads || []).reduce((n, t) => n + (Number(t.unread) || 0), 0);
  const open = (id) => navigate(id ? `/portal?thread=${encodeURIComponent(id)}` : '/portal');

  return (
    <Card title={km ? 'សារពីអតិថិជន' : 'Customer messages'} icon={MessagesSquare}
      subtitle={unread ? (km ? `${unread} សារមិនទាន់អាន` : `${unread} unread`) : undefined}
      action={<button type="button" onClick={() => open()} className="text-xs font-semibold text-brand-dark hover:underline">{km ? 'មើលទាំងអស់' : 'View all'} →</button>}>
      {threads === null ? (
        <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-14 rounded-xl" />)}</div>
      ) : list.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-500">{km ? 'មិនទាន់មានសារពីអតិថិជន' : 'No customer messages yet'}</p>
      ) : (
        <ul className="grid gap-2 md:grid-cols-2">
          {list.map((t, i) => {
            const n = Number(t.unread) || 0;
            return (
              <motion.li key={t.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
                <button type="button" onClick={() => open(t.id)}
                  className={cx('group flex w-full items-center gap-3 rounded-xl border p-2.5 text-left transition hover:-translate-y-0.5 hover:shadow-md',
                    n ? 'border-amber-300 bg-amber-50/70' : 'border-slate-100 bg-white hover:border-slate-200')}>
                  <Avatar name={t.customer_name || ""} size={36} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate text-sm font-bold text-navy-800">{t.customer_name}</span>
                      <span className="ml-auto shrink-0 text-[11px] text-slate-400">{ago(t.last_at, lang)}</span>
                    </span>
                    <span className="block truncate text-xs text-slate-500">{t.subject || (km ? t.service_km : t.service_en) || '—'}</span>
                  </span>
                  {n > 0 ? <span className="grid min-w-6 place-items-center rounded-full bg-red-500 px-1.5 text-[11px] font-extrabold text-white">{n}</span>
                    : <ArrowRight className="size-4 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-slate-500" />}
                </button>
              </motion.li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
