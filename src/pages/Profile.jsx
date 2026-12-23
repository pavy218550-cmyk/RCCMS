import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Camera, ImagePlus, Trash2, Save, UserRound, Phone, Mail, ShieldCheck, KeyRound, LogOut, MonitorSmartphone, Languages,
  Palette, IdCard, ChevronRight, CheckCircle2, SlidersHorizontal, Printer, CreditCard, PenLine, ScanFace,
} from 'lucide-react';
import SignaturePad from '../components/SignaturePad.jsx';
import { api, setToken } from '../lib/api.js';
import { useAuth, useRoleLabel } from '../lib/auth.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { Avatar, Button, Card, ConfirmDialog, Field, Input, Modal, useToast, cx } from '../components/ui.jsx';
import CropBox from '../components/CropBox.jsx';
import { KhqrCard } from '../components/Khqr.jsx';
import { buildKhqr, BAKONG_ID } from '../../shared/khqr.js';
import PasswordField, { isStrongPassword } from '../components/PasswordField.jsx';
import LangSwitch from '../components/LangSwitch.jsx';
import ThemeToggle from '../components/ThemeToggle.jsx';
import InstallButton from '../components/InstallButton.jsx';
import { FlipCard, useCardPrinter } from '../components/EmployeeCard.jsx';
import { useAsync } from '../components/ui.jsx';
import SecurityPhoto from '../components/SecurityPhoto.jsx';
import FaceEnroll from '../components/FaceEnroll.jsx';
import GoogleLink from '../components/GoogleLink.jsx';

const loadImage = (file) => new Promise((resolve, reject) => {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => resolve({ img, url });
  img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('bad image')); };
  img.src = url;
});

/** Square crop → 512×512 JPEG, so even a 10 MB phone photo uploads as ~60 KB. */
const renderAvatar = (img, c) => new Promise((resolve) => {
  const size = 512;
  const cv = document.createElement('canvas');
  cv.width = size; cv.height = size;
  const g = cv.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, c.x * img.naturalWidth, c.y * img.naturalHeight, c.w * img.naturalWidth, c.h * img.naturalHeight, 0, 0, size, size);
  cv.toBlob(resolve, 'image/jpeg', 0.9);
});

const centeredSquare = (img) => {
  const side = Math.min(img.naturalWidth, img.naturalHeight) * 0.86;
  const w = side / img.naturalWidth, h = side / img.naturalHeight;
  return { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
};

function Section({ icon: Icon, tone, title, subtitle, children, delay = 0 }) {
  return (
    <Card className="overflow-hidden" padded={false}>
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay }}>
        <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-4">
          <span className={cx('icon-tile grid size-10 place-items-center rounded-xl text-white shadow-md', tone)}><Icon className="size-5" /></span>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-navy-800">{title}</h2>
            {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
          </div>
        </div>
        <div className="p-5">{children}</div>
      </motion.div>
    </Card>
  );
}

/** Draw and save a personal signature, reused on documents (e.g. the registration letter). */
function SignatureSection({ km }) {
  const toast = useToast();
  const sig = useAsync(() => api.get('/auth/signature'), []);
  const [drawn, setDrawn] = useState(null);
  const [redraw, setRedraw] = useState(false);
  const [busy, setBusy] = useState(false);
  const has = !!sig.data?.image;

  const saveSig = async () => {
    if (!drawn) return;
    setBusy(true);
    try { await api.put('/auth/signature', { image: drawn }); setDrawn(null); setRedraw(false); await sig.reload(); toast.success(km ? 'បានរក្សាទុកហត្ថលេខា' : 'Signature saved'); }
    catch (err) { toast.error(err.details?.[0]?.message || err.message); } finally { setBusy(false); }
  };
  const removeSig = async () => {
    setBusy(true);
    try { await api.del('/auth/signature'); setRedraw(false); await sig.reload(); toast.success(km ? 'បានលុបហត្ថលេខា' : 'Signature removed'); }
    catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };

  return (
    <Section icon={PenLine} tone="bg-gradient-to-br from-navy-600 to-navy-900 !text-brand" title={km ? 'ហត្ថលេខា' : 'My signature'}
      subtitle={km ? 'គូរម្តង រួចប្រើឡើងវិញលើឯកសារ (ឧ. លិខិតចុះឈ្មោះ)' : 'Draw once, then reuse it on documents (e.g. the registration letter)'} delay={0.06}>
      {has && !redraw ? (
        <div className="space-y-3">
          <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-slate-50 p-4">
            <img src={sig.data.image} alt="signature" className="max-h-28" />
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button size="sm" variant="outline" icon={PenLine} onClick={() => setRedraw(true)}>{km ? 'គូរឡើងវិញ' : 'Redraw'}</Button>
            <Button size="sm" variant="danger" icon={Trash2} loading={busy} onClick={removeSig}>{km ? 'លុប' : 'Remove'}</Button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <SignaturePad onChange={setDrawn} label={km ? 'ចុះហត្ថលេខានៅទីនេះ' : 'Sign here'} />
          <div className="flex flex-wrap justify-end gap-2">
            {has && <Button size="sm" variant="ghost" onClick={() => { setRedraw(false); setDrawn(null); }}>{km ? 'បោះបង់' : 'Cancel'}</Button>}
            <Button size="sm" icon={Save} loading={busy} disabled={!drawn} onClick={saveSig}>{km ? 'រក្សាទុកហត្ថលេខា' : 'Save signature'}</Button>
          </div>
        </div>
      )}
    </Section>
  );
}

export default function Profile() {
  const { user, reload, logout } = useAuth();
  const { lang } = useI18n();
  const km = lang === 'km';
  const roleLabel = useRoleLabel();
  const toast = useToast();
  const navigate = useNavigate();
  const fileRef = useRef(null);
  const camRef = useRef(null);

  const [form, setForm] = useState({ full_name: user.name || '', name_km: user.nameKm || '', phone: user.phone || '', bakong_id: user.bakong || '' });
  const [saving, setSaving] = useState(false);
  const [photo, setPhoto] = useState(null); // { img, url, crop }
  const [uploading, setUploading] = useState(false);
  const [removeAsk, setRemoveAsk] = useState(false);
  const [pw, setPw] = useState({ current: '', next: '', again: '' });
  const [em, setEm] = useState(null); // change e-mail dialog
  const changeEmail = async () => {
    try {
      const r = await api.post('/auth/change-email', em);
      setToken(r.token, !!localStorage.getItem('rccms.token'));
      setEm(null); await reload();
      toast.success(km ? `បានប្តូរអ៊ីមែលទៅ ${r.email} — ពេលក្រោយ ចូលដោយអ៊ីមែលថ្មីនេះ` : `E-mail changed to ${r.email} — use it next time you sign in`);
    } catch (err) { toast.error(err.details?.[0]?.message || err.message); }
  };
  const [pwBusy, setPwBusy] = useState(false);
  const [allAsk, setAllAsk] = useState(false);

  useEffect(() => { setForm({ full_name: user.name || '', name_km: user.nameKm || '', phone: user.phone || '', bakong_id: user.bakong || '' }); }, [user.name, user.nameKm, user.phone, user.bakong]);
  useEffect(() => { if (window.location.hash === '#password') setTimeout(() => document.getElementById('password')?.scrollIntoView({ behavior: 'smooth' }), 350); }, []);
  useEffect(() => () => photo && URL.revokeObjectURL(photo.url), [photo]);

  const bakongBad = !!form.bakong_id && !BAKONG_ID.test(form.bakong_id.trim());
  const dirty = form.full_name !== (user.name || '') || form.name_km !== (user.nameKm || '') || form.phone !== (user.phone || '') || form.bakong_id.trim() !== (user.bakong || '');
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const pick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.type && !file.type.startsWith('image/')) { toast.error(km ? 'សូមជ្រើសរូបភាព' : 'Please choose an image'); return; }
    try {
      const { img, url } = await loadImage(file);
      setPhoto({ img, url, crop: centeredSquare(img) });
    } catch { toast.error(km ? 'មិនអាចបើករូបនេះបានទេ' : 'This image could not be opened'); }
  };

  const upload = async () => {
    setUploading(true);
    try {
      const blob = await renderAvatar(photo.img, photo.crop);
      const fd = new FormData();
      fd.append('file', blob, 'avatar.jpg');
      await api.post('/auth/avatar', fd);
      await reload();
      setPhoto(null);
      toast.success(km ? 'បានប្តូររូបប្រវត្តិរូប' : 'Profile photo updated');
    } catch (err) { toast.error(err.message); } finally { setUploading(false); }
  };

  const removePhoto = async () => {
    await api.del('/auth/avatar');
    await reload();
    setRemoveAsk(false);
    toast.success(km ? 'បានលុបរូប' : 'Photo removed');
  };

  const save = async () => {
    setSaving(true);
    try {
      await api.put('/auth/profile', { full_name: form.full_name, name_km: form.name_km || null, phone: form.phone || null, bakong_id: form.bakong_id.trim() || null });
      await reload();
      toast.success(km ? 'បានរក្សាទុកព័ត៌មាន' : 'Profile saved');
    } catch (err) { toast.error(err.details?.[0]?.message || err.message); } finally { setSaving(false); }
  };

  const changePw = async () => {
    if (pw.next !== pw.again) { toast.error(km ? 'ពាក្យសម្ងាត់ថ្មីទាំងពីរមិនដូចគ្នា' : 'The new passwords do not match'); return; }
    setPwBusy(true);
    try {
      const r = await api.post('/auth/change-password', { current: pw.current, next: pw.next });
      setToken(r.token, !!localStorage.getItem('rccms.token'));
      setPw({ current: '', next: '', again: '' });
      toast.success(km ? 'បានប្តូរពាក្យសម្ងាត់ ឧបករណ៍ផ្សេងទៀតត្រូវបានចាកចេញ' : 'Password changed. Other devices were signed out.');
    } catch (err) { toast.error(err.details?.[0]?.message || err.message); } finally { setPwBusy(false); }
  };

  const logoutAll = async () => {
    await api.post('/auth/logout-all');
    logout();
  };

  const displayName = km ? (user.nameKm || user.name) : user.name;
  const pwOk = isStrongPassword(pw.next, { email: user?.email, name: user?.name });

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      {/* Hero */}
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
        className="nav-dark relative overflow-hidden rounded-3xl hero-grad p-6 text-white shadow-xl shadow-navy-900/20 sm:p-8">
        <div className="pointer-events-none absolute -right-16 -top-20 size-72 rounded-full bg-brand/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-10 size-64 rounded-full bg-sky-400/20 blur-3xl" />
        <div className="road-stripe absolute inset-x-0 bottom-0 h-1.5 opacity-80" />
        <div className="relative flex flex-col items-center gap-5 text-center sm:flex-row sm:text-left">
          <div className="relative">
            <motion.div whileHover={{ scale: 1.03 }} className="rounded-full bg-gradient-to-br from-amber-300 via-brand to-orange-500 p-1 shadow-2xl shadow-amber-500/30">
              <Avatar name={user.name} src={user.photo} size={116} className="!ring-4 !ring-navy-800" />
            </motion.div>
            <button type="button" onClick={() => fileRef.current?.click()} aria-label={km ? 'ប្តូររូប' : 'Change photo'}
              className="focus-ring absolute bottom-1 right-1 grid size-10 place-items-center rounded-full bg-brand text-navy-900 shadow-lg ring-4 ring-navy-800 transition hover:scale-110">
              <Camera className="size-5" />
            </button>
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-amber-300">{km ? 'ប្រវត្តិរូបរបស់ខ្ញុំ' : 'My profile'}</p>
            <h1 className="mt-1 text-2xl font-extrabold sm:text-3xl">{displayName}</h1>
            {km && user.nameKm && <p className="text-sm text-white/70">{user.name}</p>}
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2 sm:justify-start">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-bold ring-1 ring-white/20"><ShieldCheck className="size-3.5 text-amber-300" />{roleLabel(user.role)}</span>
              {user.empCode && <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-bold ring-1 ring-white/20"><IdCard className="size-3.5 text-amber-300" />{user.empCode}</span>}
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-medium ring-1 ring-white/20"><Mail className="size-3.5 text-amber-300" />{user.email}</span>
            </div>
          </div>
          <div className="flex w-full flex-col gap-2 sm:w-auto">
            <Button size="lg" icon={ImagePlus} onClick={() => fileRef.current?.click()}>{km ? 'ជ្រើសរូបថត' : 'Choose photo'}</Button>
            <Button size="lg" variant="glass" icon={Camera} className="sm:hidden" onClick={() => camRef.current?.click()}>{km ? 'ថតរូបឥឡូវ' : 'Take a photo'}</Button>
            {user.hasAvatar && <Button variant="glass" icon={Trash2} onClick={() => setRemoveAsk(true)}>{km ? 'លុបរូប' : 'Remove photo'}</Button>}
          </div>
        </div>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={pick} />
        <input ref={camRef} type="file" accept="image/*" capture="user" hidden onChange={pick} />
      </motion.div>

      <div className="grid gap-5 lg:grid-cols-5">
        <div className="space-y-5 lg:col-span-3">
          <Section icon={UserRound} tone="bg-gradient-to-br from-navy-600 to-navy-900 !text-brand" title={km ? 'ព័ត៌មានផ្ទាល់ខ្លួន' : 'Personal details'}
            subtitle={km ? 'ឈ្មោះ និងលេខទូរស័ព្ទដែលបង្ហាញក្នុងប្រព័ន្ធ' : 'The name and phone shown across the system'}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={km ? 'ឈ្មោះជាអក្សរខ្មែរ' : 'Name in Khmer'}><Input value={form.name_km} onChange={set('name_km')} placeholder="ឧ. សុខ ដារា" className="font-khmer" /></Field>
              <Field label={km ? 'ឈ្មោះជាអក្សរឡាតាំង' : 'Name in Latin letters'} required><Input value={form.full_name} onChange={set('full_name')} placeholder="Sok Dara" /></Field>
              <Field label={km ? 'លេខទូរស័ព្ទ' : 'Phone'}>
                <div className="relative"><Phone className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                  <Input value={form.phone} onChange={set('phone')} inputMode="tel" placeholder="012 345 678" className="pl-9" /></div>
              </Field>
              <Field label={km ? 'អ៊ីមែលសម្រាប់ចូល' : 'Sign-in e-mail'}>
                <div className="flex gap-2">
                  <div className="relative flex-1"><Mail className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                    <Input value={user.email} disabled className="pl-9" /></div>
                  <Button type="button" variant="outline" onClick={() => setEm({ email: '', password: '' })}>{km ? 'ប្តូរ' : 'Change'}</Button>
                </div>
              </Field>
              <Field className="sm:col-span-2" label={km ? 'គណនី Bakong (សម្រាប់ QR ទទួលប្រាក់)' : 'Bakong account (for your receive QR)'}
                hint={km ? 'ឈ្មោះ@ធនាគារ ឧ. sok_dara@aclb — បើកក្នុង app ធនាគារ → ការកំណត់ KHQR' : 'name@bank, e.g. sok_dara@aclb — find it in your bank app under KHQR settings'}
                error={bakongBad ? (km ? 'ទម្រង់មិនត្រឹមត្រូវ (ត្រូវជា name@bank)' : 'Invalid format (must be name@bank)') : undefined}>
                <div className="relative"><CreditCard className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                  <Input value={form.bakong_id} onChange={set('bakong_id')} placeholder="sok_dara@aclb" autoCapitalize="none" spellCheck={false} className="pl-9" /></div>
              </Field>
            </div>
            {user.employeeId && (
              <p className="mt-3 rounded-xl bg-blue-50 px-3 py-2 text-xs text-blue-700">
                {km ? 'ការកែនៅទីនេះប្តូរតែឈ្មោះគណនីរបស់អ្នក។ ព័ត៌មានបុគ្គលិក (អត្តសញ្ញាណប័ណ្ណ ប្រាក់ខែ…) ត្រូវកែដោយ HR។'
                  : 'This changes your login profile only. Employee records (ID card, salary…) are updated by HR.'}
              </p>
            )}
            <div className="mt-5 flex justify-end">
              <Button icon={Save} loading={saving} disabled={!dirty || form.full_name.trim().length < 2 || bakongBad} onClick={save}>{km ? 'រក្សាទុក' : 'Save changes'}</Button>
            </div>
          </Section>

          <div id="password" className="scroll-mt-24" />
          <Section icon={KeyRound} tone="bg-gradient-to-br from-navy-600 to-navy-900 !text-brand" title={km ? 'ប្តូរពាក្យសម្ងាត់' : 'Change password'}
            subtitle={km ? 'យ៉ាងតិច ១០ តួ មានអក្សរតូច អក្សរធំ លេខ និងសញ្ញា' : 'At least 10 characters with small and capital letters, a number and a symbol'} delay={0.05}>
            <div className="grid items-start gap-4 sm:grid-cols-3">
              <Field label={km ? 'ពាក្យសម្ងាត់បច្ចុប្បន្ន' : 'Current password'}><Input type="password" value={pw.current} onChange={(e) => setPw((s) => ({ ...s, current: e.target.value }))} autoComplete="current-password" /></Field>
              <PasswordField label={km ? 'ពាក្យសម្ងាត់ថ្មី' : 'New password'} generate email={user?.email} name={user?.name} value={pw.next} onChange={(v) => setPw((s) => ({ ...s, next: v }))} />
              <Field label={km ? 'វាយម្តងទៀត' : 'Repeat'}><Input type="password" value={pw.again} onChange={(e) => setPw((s) => ({ ...s, again: e.target.value }))} autoComplete="new-password" /></Field>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <span className={cx('inline-flex items-center gap-1.5 text-xs font-semibold', pwOk ? 'text-green-600' : 'text-slate-400')}>
                <CheckCircle2 className="size-4" />{km ? 'ពាក្យសម្ងាត់រឹងមាំ' : 'Strong enough'}
              </span>
              <Button variant="navy" icon={KeyRound} loading={pwBusy} disabled={!pwOk || !pw.again} onClick={changePw}>{km ? 'ប្តូរពាក្យសម្ងាត់' : 'Change password'}</Button>
            </div>
          </Section>

          <SignatureSection km={km} />
        </div>

        <div className="space-y-5 lg:col-span-2">
          {user.employeeId && <MyIdCard km={km} />}
          <Section icon={CreditCard} tone="bg-gradient-to-br from-rose-500 to-red-700" title={km ? 'QR ទទួលប្រាក់ (Bakong)' : 'My receive QR (Bakong)'}
            subtitle={km ? 'បង្ហាញ QR នេះ ឲ្យគេស្កេនផ្ទេរប្រាក់មកអ្នក' : 'Show this QR so anyone can scan and pay you'} delay={0.07}>
            {user.bakong ? (() => {
              let qr = null; try { qr = buildKhqr({ bakongId: user.bakong, name: user.name || 'Receiver' }); } catch { qr = null; }
              return qr
                ? <div className="flex flex-col items-center gap-2"><KhqrCard qr={qr} name={km ? (user.nameKm || user.name) : user.name} amount={null} sub={user.bakong} /><p className="text-xs text-slate-400">{km ? 'អ្នកបង់ប្រាក់វាយចំនួនទឹកប្រាក់ដោយខ្លួនឯង' : 'The payer types the amount'}</p></div>
                : <p className="text-sm text-slate-500">{km ? 'គណនី Bakong មិនត្រឹមត្រូវ' : 'The Bakong account looks invalid'}</p>;
            })() : (
              <div className="rounded-xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">
                {km ? 'បញ្ចូលគណនី Bakong របស់អ្នកខាងឆ្វេង រួចរក្សាទុក ដើម្បីបង្ហាញ QR ទទួលប្រាក់។' : 'Add your Bakong account on the left and save to show your receive QR.'}
              </div>
            )}
          </Section>
          <Section icon={Palette} tone="bg-gradient-to-br from-amber-300 to-brand !text-navy-900" title={km ? 'ការបង្ហាញ' : 'Appearance'} delay={0.08}>
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-sm font-semibold text-slate-700"><Languages className="size-4 text-slate-400" />{km ? 'ភាសា' : 'Language'}</span>
                <LangSwitch />
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-sm font-semibold text-slate-700"><Palette className="size-4 text-slate-400" />{km ? 'ផ្ទៃភ្លឺ / ងងឹត' : 'Light / dark'}</span>
                <ThemeToggle />
              </div>
              <div className="border-t border-slate-100 pt-3">
                <p className="mb-2 text-xs text-slate-500">{km ? 'ដំឡើង RCCMS ជាកម្មវិធីលើទូរស័ព្ទ ឬកុំព្យូទ័រ — បើកលឿន និងមានរូបតំណាងផ្ទាល់ខ្លួន។' : 'Install RCCMS as an app on your phone or computer — faster, with its own icon.'}</p>
                <InstallButton full className="w-full justify-center" />
              </div>
            </div>
          </Section>

          {user.employeeId && (
            <button type="button" onClick={() => navigate('/my')}
              className="group flex w-full items-center gap-3 rounded-2xl bg-gradient-to-r from-navy-600 to-navy-900 p-4 text-left text-white shadow-lg shadow-navy-900/25 transition hover:-translate-y-0.5">
              <span className="grid size-11 place-items-center rounded-xl bg-brand text-navy-900"><IdCard className="size-6" /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-bold">{km ? 'ផ្ទាំងបុគ្គលិករបស់ខ្ញុំ' : 'My employee portal'}</span>
                <span className="block text-xs text-white/80">{km ? 'វត្តមាន ប្រាក់ខែ ច្បាប់ និងកាត QR' : 'Attendance, payslips, leave and QR card'}</span>
              </span>
              <ChevronRight className="size-5 transition group-hover:translate-x-1" />
            </button>
          )}

          <Section icon={ShieldCheck} tone="bg-gradient-to-br from-red-500 to-rose-700" title={km ? 'ការការពារពេលចូល' : 'Sign-in protection'} delay={0.085}>
            <SecurityPhoto />
          </Section>

          <Section icon={ScanFace} tone="bg-gradient-to-br from-amber-500 to-orange-600" title={km ? 'ចូលដោយមុខ' : 'Face Login'} delay={0.09}>
            <FaceEnroll />
          </Section>

          <GoogleLink />

          <button type="button" onClick={() => navigate('/preferences')}
            className="group flex w-full items-center gap-3 rounded-2xl bg-gradient-to-r from-sky-500 to-blue-700 p-4 text-left text-white shadow-lg shadow-blue-900/20 transition hover:-translate-y-0.5">
            <span className="grid size-11 place-items-center rounded-xl bg-white/20"><SlidersHorizontal className="size-6" /></span>
            <span className="min-w-0 flex-1">
              <span className="block font-bold">{km ? 'ការកំណត់ផ្ទាល់ខ្លួន' : 'My settings'}</span>
              <span className="block text-xs text-white/80">{km ? 'សុវត្ថិភាព ការជូនដំណឹង ពុម្ពអក្សរ ម៉ឺនុយ ប្លង់ទំព័រ' : 'Security, notifications, font, menu, page layouts'}</span>
            </span>
            <ChevronRight className="size-5 transition group-hover:translate-x-1" />
          </button>

          <Section icon={MonitorSmartphone} tone="bg-gradient-to-br from-slate-600 to-navy-800" title={km ? 'គណនី និងឧបករណ៍' : 'Account & devices'} delay={0.1}>
            <div className="space-y-2.5">
              <Button variant="outline" className="w-full" icon={MonitorSmartphone} onClick={() => setAllAsk(true)}>{km ? 'ចាកចេញពីគ្រប់ឧបករណ៍' : 'Sign out on all devices'}</Button>
              <Button variant="danger" className="w-full" icon={LogOut} onClick={logout}>{km ? 'ចាកចេញ' : 'Sign out'}</Button>
            </div>
          </Section>
        </div>
      </div>

      <Modal open={!!photo} onClose={() => setPhoto(null)} title={km ? 'កាត់រូបប្រវត្តិរូប' : 'Crop your photo'} size="md"
        footer={<><Button variant="outline" onClick={() => setPhoto(null)}>{km ? 'បោះបង់' : 'Cancel'}</Button><Button icon={Save} loading={uploading} onClick={upload}>{km ? 'រក្សាទុករូប' : 'Save photo'}</Button></>}>
        {photo && (
          <div className="space-y-4">
            <p className="text-sm text-slate-500">{km ? 'អូសជ្រុងដើម្បីពង្រីក/បង្រួម ហើយអូសកណ្តាលដើម្បីផ្លាស់ទី' : 'Drag a corner to resize, drag the middle to move'}</p>
            <div className="rounded-2xl bg-slate-900 p-3">
              <CropBox src={photo.url} value={photo.crop} aspect={1} round onChange={(crop) => setPhoto((p) => ({ ...p, crop }))} />
            </div>
          </div>
        )}
      </Modal>
      <Modal open={!!em} onClose={() => setEm(null)} size="sm" title={km ? 'ប្តូរអ៊ីមែលសម្រាប់ចូល' : 'Change sign-in e-mail'}
        footer={<><Button variant="outline" onClick={() => setEm(null)}>{km ? 'បោះបង់' : 'Cancel'}</Button><Button icon={Save} disabled={!em?.email || !em?.password} onClick={changeEmail}>{km ? 'ប្តូរ' : 'Change'}</Button></>}>
        {em && <div className="space-y-3">
          <p className="text-xs text-slate-500">{km ? 'អ៊ីមែលបច្ចុប្បន្ន៖ ' : 'Current: '}<b>{user.email}</b>. {km ? 'ឧបករណ៍ផ្សេងទៀតនឹងត្រូវចាកចេញ ហើយការភ្ជាប់ Google ចាស់ត្រូវដកចេញ។' : 'Other devices are signed out and an old Google link is removed.'}</p>
          <Field label={km ? 'អ៊ីមែលថ្មី' : 'New e-mail'} required><Input type="email" value={em.email} onChange={(e) => setEm((s) => ({ ...s, email: e.target.value }))} placeholder="name@company.com" /></Field>
          <Field label={km ? 'ពាក្យសម្ងាត់បច្ចុប្បន្ន (ដើម្បីបញ្ជាក់)' : 'Current password (to confirm)'} required><Input type="password" value={em.password} onChange={(e) => setEm((s) => ({ ...s, password: e.target.value }))} autoComplete="current-password" /></Field>
        </div>}
      </Modal>
      <ConfirmDialog open={removeAsk} onClose={() => setRemoveAsk(false)} onConfirm={removePhoto} tone="danger"
        title={km ? 'លុបរូបប្រវត្តិរូប?' : 'Remove profile photo?'} message={km ? 'អក្សរកាត់ឈ្មោះនឹងបង្ហាញជំនួសវិញ' : 'Your initials will be shown instead.'} confirmLabel={km ? 'លុប' : 'Remove'} />
      <ConfirmDialog open={allAsk} onClose={() => setAllAsk(false)} onConfirm={logoutAll}
        title={km ? 'ចាកចេញពីគ្រប់ឧបករណ៍?' : 'Sign out everywhere?'} message={km ? 'ទូរស័ព្ទ និងកុំព្យូទ័រទាំងអស់ដែលបាន login នឹងត្រូវចាកចេញ រួមទាំងឧបករណ៍នេះ' : 'Every phone and computer signed in to this account will be signed out, including this one.'} confirmLabel={km ? 'ចាកចេញ' : 'Sign out'} />
    </div>
  );
}

/** My own ID card (front / back), printable. Card data comes from /me/card (no salary or ID numbers). */
function MyIdCard({ km }) {
  const { company } = useAuth();
  const q = useAsync(() => api.get('/me/card'), []);
  const printer = useCardPrinter(company);
  const [back, setBack] = useState(false);
  const e = q.data;
  if (!e) return null;
  return (
    <Section icon={CreditCard} tone="bg-gradient-to-br from-amber-300 to-brand !text-navy-900" title={km ? 'កាតបុគ្គលិករបស់ខ្ញុំ' : 'My ID card'}
      subtitle={km ? 'ចុចលើកាតដើម្បីមើលខាងក្រោយ' : 'Tap the card to see the back'} delay={0.06}>
      <div className="flex justify-center"><FlipCard e={e} company={company} scale={0.9} flipped={back} onFlip={setBack} /></div>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <Button variant="outline" icon={Printer} onClick={() => printer.print([e], 'a4')}>A4</Button>
        <Button variant="outline" icon={CreditCard} onClick={() => printer.print([e], 'card')}>{km ? 'ម៉ាស៊ីនកាត' : 'Card printer'}</Button>
      </div>
      {printer.node}
    </Section>
  );
}
