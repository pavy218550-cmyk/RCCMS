// Customer-side Telegram link: self-signup accounts have no employee record, so they link through the
// user-keyed endpoints (/auth/user-telegram*). Linking is what lets them turn on Sign-in protection —
// the "someone signed in" alerts are delivered to this chat.
import { useState } from 'react';
import { Send, Link2, Unlink, ShieldCheck } from 'lucide-react';
import { api } from '../lib/api.js';
import { useI18n } from '../lib/i18n.jsx';
import { Button, Card, ConfirmDialog, useAsync, useToast } from './ui.jsx';

export default function UserTelegramLink({ onChange }) {
  const { lang } = useI18n();
  const km = lang === 'km';
  const toast = useToast();
  const st = useAsync(() => api.get('/auth/user-telegram'), []);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const d = st.data;
  if (!d) return null;

  const reload = () => { st.reload(); onChange?.(); };
  const link = async () => {
    setBusy(true);
    try {
      const r = await api.post('/auth/user-telegram/link');
      window.open(r.url, '_blank', 'noopener');
      toast.success(km ? 'ចុច «Start» ក្នុង Telegram ដើម្បីភ្ជាប់' : 'Press "Start" in Telegram to finish');
      setTimeout(reload, 8000);
    } catch (e) { toast.error(e); } finally { setBusy(false); }
  };
  const unlink = async () => { await api.delete('/auth/user-telegram'); toast.success(km ? 'បានផ្ដាច់' : 'Unlinked'); reload(); };

  return (
    <Card title={km ? 'ភ្ជាប់ Telegram' : 'Telegram'} icon={Send}
      subtitle={d.bot ? `@${d.bot}` : (km ? 'Bot មិនទាន់ដំណើរការ' : 'Bot not set up yet')}>
      <div className="flex flex-wrap items-center gap-4">
        <div className="grid size-14 shrink-0 place-items-center rounded-2xl bg-[#229ED9] text-white shadow-lg"><Send className="size-7 -translate-x-0.5" /></div>
        <div className="min-w-[14rem] flex-1">
          {d.linked ? (
            <>
              <div className="font-semibold text-green-700">✅ {km ? 'បានភ្ជាប់' : 'Linked'}{d.tg_username ? ` · ${d.tg_username}` : ''}</div>
              <p className="text-sm text-slate-500">{km ? 'ឥឡូវអ្នកអាចបើកការការពារពេលចូលខាងក្រោម — ការជូនដំណឹងមកដល់ Telegram នេះ។' : 'You can now turn on Sign-in protection below — alerts arrive on this Telegram.'}</p>
            </>
          ) : (
            <p className="flex items-start gap-1.5 text-sm text-slate-600"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-amber-500" />{km ? 'ភ្ជាប់ Telegram របស់អ្នកជាមុនសិន ទើបអាចបើកការការពារពេលចូល (ផ្ញើរូប/ទីតាំងអ្នកចូល មកទូរស័ព្ទអ្នក)។' : 'Link your Telegram first to enable Sign-in protection (the sign-in photo/place is sent to your phone).'}</p>
          )}
        </div>
        <div className="flex gap-2">
          {d.linked ? (
            <>
              {d.bot && <Button variant="outline" icon={Send} onClick={() => window.open(`https://t.me/${d.bot}`, '_blank', 'noopener')}>{km ? 'បើក' : 'Open'}</Button>}
              <Button variant="ghost" icon={Unlink} onClick={() => setConfirm(true)}>{km ? 'ផ្ដាច់' : 'Unlink'}</Button>
            </>
          ) : <Button icon={Link2} loading={busy} disabled={!d.bot} onClick={link}>{km ? 'ភ្ជាប់ Telegram' : 'Link Telegram'}</Button>}
        </div>
      </div>
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} title={km ? 'ផ្ដាច់ Telegram?' : 'Unlink Telegram?'}
        message={km ? 'ការការពារពេលចូលនឹងត្រូវបិទ ព្រោះគ្មានកន្លែងផ្ញើការជូនដំណឹងទៀតទេ។' : 'Sign-in protection will be turned off because there is nowhere left to send the alerts.'}
        tone="danger" onConfirm={unlink} />
    </Card>
  );
}
