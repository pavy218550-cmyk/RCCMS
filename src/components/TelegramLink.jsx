// "My page" card: link my Telegram to the company bot, so I can chat with HR and ask about my work there.
import { useState } from 'react';
import { Bell, Send, Link2, Unlink, MessageCircle } from 'lucide-react';
import { api } from '../lib/api.js';
import { useI18n } from '../lib/i18n.jsx';
import { Button, Card, ConfirmDialog, useAsync, useToast } from './ui.jsx';

export default function TelegramLink() {
  const { lang } = useI18n();
  const km = lang === 'km';
  const toast = useToast();
  const st = useAsync(() => api.get('/me/telegram'), []);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const d = st.data;
  if (!d) return null;

  const link = async () => {
    setBusy(true);
    try {
      const r = await api.post('/me/telegram/link');
      window.open(r.url, '_blank', 'noopener');
      toast.success(km ? 'ចុច «Start» ក្នុង Telegram ដើម្បីភ្ជាប់' : 'Press "Start" in Telegram to finish');
      setTimeout(st.reload, 8000);
    } catch (e) { toast.error(e); } finally { setBusy(false); }
  };
  const unlink = async () => { await api.delete('/me/telegram'); toast.success(km ? 'បានផ្ដាច់' : 'Unlinked'); st.reload(); };

  const features = km
    ? ['💬 ឆាតជាមួយ HR', '👤 ព័ត៌មានខ្ញុំ', '🕐 វត្តមាន', '🌴 ច្បាប់ឈប់', '💰 ប្រាក់ខែ', '🔔 ការជូនដំណឹង']
    : ['💬 Chat with HR', '👤 My info', '🕐 Attendance', '🌴 Leave', '💰 Pay', '🔔 Notifications'];

  return (
    <Card title={km ? 'ឆាតជាមួយ Telegram bot' : 'Chat on Telegram'} icon={MessageCircle}
      subtitle={d.bot ? `@${d.bot}` : (km ? 'Bot មិនទាន់ដំណើរការ' : 'Bot not set up yet')}>
      <div className="flex flex-wrap items-center gap-4">
        <div className="grid size-14 shrink-0 place-items-center rounded-2xl bg-[#229ED9] text-white shadow-lg"><Send className="size-7 -translate-x-0.5" /></div>
        <div className="min-w-[14rem] flex-1">
          {d.linked ? (
            <>
              <div className="font-semibold text-green-700">✅ {km ? 'បានភ្ជាប់' : 'Linked'}{d.tg_username ? ` · ${d.tg_username}` : ''}</div>
              <p className="text-sm text-slate-500">{km ? 'បើក Telegram ហើយសរសេរទៅ bot — សារទៅដល់ HR ហើយចម្លើយមកវិញនៅទីនោះ។' : 'Open Telegram and write to the bot — messages reach HR and answers come back there.'}</p>
            </>
          ) : (
            <p className="text-sm text-slate-600">{km ? 'ភ្ជាប់ Telegram របស់អ្នក ដើម្បីឆាតជាមួយ HR និងមើលព័ត៌មានការងារពីទូរស័ព្ទ។' : 'Link your Telegram to chat with HR and check your work info from your phone.'}</p>
          )}
          <div className="mt-2 flex flex-wrap gap-1.5">
            {features.map((f) => <span key={f} className="rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-medium text-sky-800 ring-1 ring-sky-100">{f}</span>)}
          </div>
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
      {d.notify_bot && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-amber-50 px-3 py-2.5 ring-1 ring-amber-200">
          <Bell className="size-5 shrink-0 text-amber-600" />
          <div className="min-w-[12rem] flex-1 text-sm">
            <div className="font-semibold text-navy-800">{km ? 'Bot ជូនដំណឹង' : 'Notification bot'} · @{d.notify_bot}</div>
            <div className="text-xs text-slate-600">{d.notify_on
              ? (km ? '✅ ការជូនដំណឹង (ប្រាក់ខែ ច្បាប់ ការអនុម័ត…) មកតាម bot នេះ' : '✅ Your notifications (pay, leave, approvals…) arrive through this bot')
              : (km ? 'ចុច «Start» ក្នុង bot នេះ ដើម្បីទទួលការជូនដំណឹងដាច់ដោយឡែកពីការឆាត' : 'Press "Start" in this bot to get notifications apart from the chat')}</div>
          </div>
          <Button size="sm" variant={d.notify_on ? 'outline' : 'primary'} icon={Bell} disabled={!d.linked}
            onClick={() => { window.open(`https://t.me/${d.notify_bot}?start=on`, '_blank', 'noopener'); setTimeout(st.reload, 8000); }}>
            {d.linked ? (d.notify_on ? (km ? 'បើក' : 'Open') : 'Start') : (km ? 'ភ្ជាប់ខាងលើសិន' : 'Link above first')}</Button>
        </div>
      )}
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} title={km ? 'ផ្ដាច់ Telegram?' : 'Unlink Telegram?'}
        message={km ? 'Bot នឹងលែងផ្ញើការជូនដំណឹង ហើយអ្នកមិនអាចឆាតជាមួយ HR តាម Telegram ទៀតទេ។' : 'The bot will stop sending notifications and you can no longer chat with HR there.'}
        tone="danger" onConfirm={unlink} />
    </Card>
  );
}
