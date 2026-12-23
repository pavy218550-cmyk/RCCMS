import { useRef, useState } from 'react';
import { ImagePlus, Trash2 } from 'lucide-react';
import { useAuth } from '../lib/auth.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { api } from '../lib/api.js';
import { Avatar, Button, useToast } from './ui.jsx';

// Load a File into an <img> so we can draw it on a canvas.
function loadImg(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = (e) => { URL.revokeObjectURL(url); reject(e); };
    img.src = url;
  });
}

// Centre-crop to a square and shrink to 512px JPEG, so even a 10 MB phone photo uploads as ~60 KB.
async function toSquareJpeg(file, size = 512) {
  const img = await loadImg(file);
  const s = Math.min(img.naturalWidth, img.naturalHeight);
  const sx = (img.naturalWidth - s) / 2;
  const sy = (img.naturalHeight - s) / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size; canvas.height = size;
  canvas.getContext('2d').drawImage(img, sx, sy, s, s, 0, 0, size, size);
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
}

/**
 * Profile photo (avatar) for ANY signed-in user — customer or staff.
 * Uploads to POST /auth/avatar (requireAuth) and refreshes the auth context so the
 * header and menus show the new photo immediately. Remove calls DELETE /auth/avatar.
 */
export default function AvatarUpload({ size = 84 }) {
  const { user, reload } = useAuth();
  const { lang } = useI18n();
  const km = lang === 'km';
  const T = (en, k) => (km ? k : en);
  const toast = useToast();
  const fileRef = useRef(null);
  const [busy, setBusy] = useState(false);

  const pick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.type && !file.type.startsWith('image/')) { toast.error(T('Please choose an image', 'សូមជ្រើសរូបភាព')); return; }
    setBusy(true);
    try {
      const blob = await toSquareJpeg(file);
      const fd = new FormData();
      fd.append('file', blob, 'avatar.jpg');
      await api.post('/auth/avatar', fd);
      await reload();
      toast.success(T('Profile photo updated', 'បានប្តូររូបប្រវត្តិរូប'));
    } catch (err) { toast.error(err.message || 'Error'); } finally { setBusy(false); }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await api.del('/auth/avatar');
      await reload();
      toast.success(T('Photo removed', 'បានលុបរូប'));
    } catch (err) { toast.error(err.message || 'Error'); } finally { setBusy(false); }
  };

  return (
    <div className="flex items-center gap-4">
      <div className="relative shrink-0">
        <Avatar name={user?.name || ''} src={user?.photo} size={size} className="!ring-4 !ring-amber-100" />
        <button type="button" onClick={() => fileRef.current?.click()} disabled={busy}
          className="absolute -bottom-1 -right-1 grid size-8 place-items-center rounded-full bg-amber-400 text-neutral-900 shadow ring-2 ring-white transition hover:bg-amber-300 disabled:opacity-60"
          aria-label={T('Change photo', 'ប្តូររូប')}>
          <ImagePlus className="size-4" />
        </button>
      </div>
      <div className="min-w-0">
        <div className="text-sm font-bold text-navy-800">{T('Profile photo', 'រូបប្រវត្តិរូប')}</div>
        <p className="mt-0.5 text-xs text-slate-500">{T('A square photo looks best. Shown on your account and messages.', 'រូបការេមើលទៅល្អបំផុត។ បង្ហាញលើគណនី និងសារ។')}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button size="sm" icon={ImagePlus} onClick={() => fileRef.current?.click()} loading={busy}>{T('Upload', 'ផ្ទុកឡើង')}</Button>
          {user?.hasAvatar && <Button size="sm" variant="ghost" icon={Trash2} onClick={remove} disabled={busy}>{T('Remove', 'លុប')}</Button>}
        </div>
      </div>
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={pick} />
    </div>
  );
}
