// Link / unlink a Google account to your own sign-in, from inside the app. Once linked, you can use the
// "Sign in with Google" button on the login page. Unlinking is refused if you have no password (so you keep a way in).
// Renders nothing (not even a card) when Google Sign-In is not configured on the server.
import { useState } from 'react';
import { GoogleOAuthProvider, GoogleLogin } from '@react-oauth/google';
import { CheckCircle2, Link2, Unlink } from 'lucide-react';
import { api } from '../lib/api.js';
import { useI18n } from '../lib/i18n.jsx';
import { Button, Card, cx, useAsync, useToast } from './ui.jsx';

export default function GoogleLink({ bare = false }) {
  const { lang } = useI18n();
  const km = lang === 'km';
  const toast = useToast();
  const q = useAsync(() => api.get('/auth/google-link'), []);
  const [busy, setBusy] = useState(false);
  const d = q.data;
  if (!d || !d.available) return null;

  const link = async (cred) => {
    setBusy(true);
    try {
      const r = await api.post('/auth/google-link', { credential: cred.credential });
      toast.success(km ? `បានភ្ជាប់ Google (${r.google_email})` : `Linked Google (${r.google_email})`);
      q.reload();
    } catch (e) { toast.error(e.details?.[0]?.message || e.message); } finally { setBusy(false); }
  };
  const unlink = async () => {
    if (!d.has_password) { toast.error(km ? 'សូមកំណត់ពាក្យសម្ងាត់ជាមុនសិន មិនដូច្នោះអ្នកនឹងចូលមិនបាន' : 'Set a password first, or you will not be able to sign in'); return; }
    setBusy(true);
    try { await api.del('/auth/google-link'); toast.success(km ? 'បានដកការភ្ជាប់ Google' : 'Google unlinked'); q.reload(); }
    catch (e) { toast.error(e); } finally { setBusy(false); }
  };

  const body = (
    <div className="space-y-3">
      <p className="text-xs text-slate-500">{km
        ? 'ភ្ជាប់គណនី Google របស់អ្នក ដើម្បីចូលប្រព័ន្ធដោយ «Sign in with Google» ដោយមិនបាច់វាយពាក្យសម្ងាត់។'
        : 'Link your Google account to sign in with "Sign in with Google" — no password to type.'}</p>
      <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3">
        <span className="flex min-w-0 items-center gap-2 text-sm">
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-white shadow ring-1 ring-slate-200 text-sm font-bold text-[#4285F4]">G</span>
          <span className="min-w-0">
            <span className="block font-semibold text-navy-800">Google</span>
            <span className={cx('block truncate text-xs', d.linked ? 'text-emerald-600' : 'text-slate-400')}>
              {d.linked ? (km ? `បានភ្ជាប់ · ${d.email}` : `Linked · ${d.email}`) : (km ? 'មិនទាន់ភ្ជាប់' : 'Not linked')}
            </span>
          </span>
        </span>
        {d.linked
          ? <Button size="sm" variant="outline" icon={Unlink} loading={busy} onClick={unlink} className="text-red-600">{km ? 'ដក' : 'Unlink'}</Button>
          : <span className="shrink-0">{busy ? <Button size="sm" loading icon={Link2}>{km ? 'កំពុង…' : '…'}</Button>
            : d.clientId
              ? <GoogleOAuthProvider clientId={d.clientId}><GoogleLogin onSuccess={link} onError={() => toast.error(km ? 'ការភ្ជាប់ Google ត្រូវបានបោះបង់' : 'Google linking was cancelled')} text="signin" shape="pill" width="140" locale={lang} /></GoogleOAuthProvider>
              : <span className="text-xs text-slate-400">—</span>}</span>}
      </div>
      {d.linked && (
        <p className="flex items-center gap-1.5 text-xs text-emerald-600"><CheckCircle2 className="size-3.5" />{km ? 'ឥឡូវអាចចូលដោយ Google បាន' : 'You can now sign in with Google'}</p>
      )}
    </div>
  );

  if (bare) return body;
  return <Card title={km ? 'ចូលដោយ Google' : 'Sign in with Google'} icon={Link2}>{body}</Card>;
}
