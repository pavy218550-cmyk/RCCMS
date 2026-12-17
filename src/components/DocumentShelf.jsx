// Cards for stored documents (ID cards, licences, contracts…) with privacy, preview, upload and "who opened it".
// Used by the Document store page (my documents / one employee's documents) and the employee profile.
// The server decides who may open what; locked rows arrive without any details.
import { useEffect, useState } from 'react';
import {
  IdCard, BookUser, Car, FileSignature, GraduationCap, HeartPulse, Landmark, ShieldCheck, Image as ImageIcon, FileText,
  Lock, Users, ShieldAlert, Eye, Pencil, Trash2, History, Upload, Plane, Baby, FileUser, Receipt, CalendarClock, Paperclip, Camera, X,
} from 'lucide-react';
import CameraCapture from './CameraCapture.jsx';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useI18n, useEnum } from '../lib/i18n.jsx';
import { date, dateTime } from '../lib/format.js';
import { Badge, Button, ConfirmDialog, Empty, Field, Input, Modal, Select, Textarea, cx, useToast } from './ui.jsx';

export const PERSONAL_TYPES = ['NATIONAL_ID', 'FOREIGN_ID', 'PASSPORT', 'DRIVING_LICENSE', 'FAMILY_BOOK', 'BIRTH_CERTIFICATE', 'CV',
  'CERTIFICATE', 'MEDICAL', 'CONTRACT', 'BANK_BOOK', 'POLICE_RECORD', 'PHOTO', 'OTHER'];
const TYPE_ICON = {
  NATIONAL_ID: IdCard, FOREIGN_ID: IdCard, PASSPORT: Plane, DRIVING_LICENSE: Car, FAMILY_BOOK: BookUser, BIRTH_CERTIFICATE: Baby,
  CV: FileUser, CERTIFICATE: GraduationCap, MEDICAL: HeartPulse, CONTRACT: FileSignature, BANK_BOOK: Landmark, POLICE_RECORD: ShieldCheck,
  PHOTO: ImageIcon, FUEL_RECEIPT: Receipt, MAINTENANCE_INVOICE: Receipt, EXPENSE_RECEIPT: Receipt, OTHER: FileText,
};
export const PRIVACY_META = {
  STAFF: { icon: Users, tone: 'blue', en: 'Me + HR & admin', km: 'ខ្ញុំ + HR និងអ្នកគ្រប់គ្រង' },
  RESTRICTED: { icon: ShieldAlert, tone: 'amber', en: 'Me + restricted roles only', km: 'ខ្ញុំ + តួនាទីកម្រិតខ្ពស់ប៉ុណ្ណោះ' },
  PRIVATE: { icon: Lock, tone: 'red', en: 'Only the employee', km: 'តែម្ចាស់ឯកសារប៉ុណ្ណោះ' },
};

export function PrivacyBadge({ value }) {
  const { lang } = useI18n();
  const label = useEnum();
  const m = PRIVACY_META[value] || PRIVACY_META.STAFF;
  return <Badge tone={m.tone} dot={false} className="gap-1"><m.icon className="size-3" />{label(value)}<span className="sr-only">{lang === 'km' ? m.km : m.en}</span></Badge>;
}

/** Radio cards to choose who may open a document. */
function PrivacyPicker({ value, onChange, options }) {
  const { lang } = useI18n();
  const label = useEnum();
  const km = lang === 'km';
  return (
    <div className="grid gap-2 sm:grid-cols-3">
      {options.map((p) => {
        const m = PRIVACY_META[p];
        return (
          <button type="button" key={p} onClick={() => onChange(p)}
            className={cx('rounded-xl p-2.5 text-left ring-1 transition', value === p ? 'bg-brand/15 ring-2 ring-brand' : 'bg-white/60 ring-slate-200 hover:ring-brand/60')}>
            <span className="flex items-center gap-1.5 text-sm font-bold text-navy-800"><m.icon className="size-4" />{label(p)}</span>
            <span className="mt-0.5 block text-[11px] leading-snug text-slate-500">{km ? m.km : m.en}</span>
          </button>
        );
      })}
    </div>
  );
}

const expiryTone = (d) => {
  if (!d) return null;
  const days = Math.round((new Date(d) - new Date()) / 864e5);
  return days < 0 ? ['red', days] : days <= 60 ? ['amber', days] : null;
};

// Card-shaped documents get the card guide in the camera; everything else the A4 guide.
const CARD_TYPES = new Set(['NATIONAL_ID', 'FOREIGN_ID', 'DRIVING_LICENSE', 'BANK_BOOK']);

/** Cut the camera photo down to the guide frame (crop is in 0..1 fractions of the photo). */
async function cropToGuide(file, crop) {
  if (!crop) return file;
  const bmp = await createImageBitmap(file);
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * crop.w); c.height = Math.round(bmp.height * crop.h);
  c.getContext('2d').drawImage(bmp, Math.round(bmp.width * crop.x), Math.round(bmp.height * crop.y), c.width, c.height, 0, 0, c.width, c.height);
  bmp.close?.();
  const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.92));
  return new File([blob], file.name, { type: 'image/jpeg' });
}

/** Thumbnail of the chosen or photographed file, so the person sees what will be stored. */
function FilePreview({ file, onClear, km }) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    if (!file || !file.type.startsWith('image/')) { setUrl(null); return undefined; }
    const u = URL.createObjectURL(file); setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  if (!file) return null;
  return (
    <div className="mt-2 flex items-center gap-3 rounded-xl border border-green-200 bg-green-50 p-2">
      {url ? <img src={url} alt="" className="h-14 w-20 rounded-lg object-cover ring-1 ring-black/10" /> : <FileText className="size-8 text-green-700" />}
      <span className="min-w-0 flex-1 truncate text-xs text-green-800">{file.name} · {(file.size / 1024).toFixed(0)} KB</span>
      <Button size="sm" variant="ghost" icon={X} onClick={onClear} aria-label={km ? 'ដកចេញ' : 'Remove'} />
    </div>
  );
}

/**
 * mode 'mine'  — the signed-in employee's own documents (upload to /documents/mine, any privacy).
 * mode 'staff' — one employee's documents seen by HR/admin (upload to /documents with employee_id).
 */
export default function DocumentShelf({ rows = [], mode = 'staff', employeeId, onChange, emptyHint }) {
  const { can, user } = useAuth();
  const { t, lang } = useI18n();
  const label = useEnum();
  const km = lang === 'km';
  const toast = useToast();
  const [preview, setPreview] = useState(null);
  const [form, setForm] = useState(null); // upload (no id) or edit (id)
  const [busy, setBusy] = useState(false);
  const [del, setDel] = useState(null);
  const [log, setLog] = useState(null);
  const [cam, setCam] = useState(false);

  const staffUpload = mode === 'staff' && can('documents', 'edit') && employeeId;
  const canUpload = mode === 'mine' ? !!user?.employeeId : staffUpload;
  const privacyOptions = (doc) => {
    const mine = mode === 'mine' || (doc && doc.mine);
    if (mine) return ['PRIVATE', 'RESTRICTED', 'STAFF'];
    return can('documents', 'restricted') ? ['STAFF', 'RESTRICTED'] : ['STAFF'];
  };

  const open = async (doc) => {
    if (doc.has_file === 'N') { toast.info(km ? 'ឯកសារនេះមានតែច្បាប់ក្រដាស — គ្មានឯកសារស្កេន' : 'Paper copy only — no scan attached'); return; }
    try { const r = await api.get(`/documents/${doc.id}/link`); setPreview({ url: r.url, doc }); } catch (e) { toast.error(e); }
  };
  const showLog = async (doc) => {
    try { const r = await api.get(`/documents/${doc.id}/access-log`); setLog({ doc, rows: r.rows }); } catch (e) { toast.error(e); }
  };
  const startUpload = () => setForm({ doc_type: 'NATIONAL_ID', privacy: mode === 'mine' ? 'PRIVATE' : 'STAFF' });
  const startEdit = (d) => setForm({ id: d.id, doc_type: d.doc_type, title: d.title || '', doc_number: d.doc_number || '', issue_date: d.issue_date?.slice(0, 10) || '',
    expiry_date: d.expiry_date?.slice(0, 10) || '', notes: d.notes || '', privacy: d.privacy, mine: d.mine });

  const save = async () => {
    setBusy(true);
    try {
      if (form.id) {
        const { id, mine, ...body } = form;
        Object.keys(body).forEach((k) => body[k] === '' && delete body[k]);
        await api.put(`/documents/${id}`, body);
        toast.success(t('saved'));
      } else {
        if (!form.file) { toast.error(km ? 'សូមជ្រើសឯកសារ' : 'Choose a file'); return; }
        const f = new FormData();
        f.append('file', form.file);
        ['doc_type', 'title', 'doc_number', 'issue_date', 'expiry_date', 'notes', 'privacy'].forEach((k) => form[k] && f.append(k, form[k]));
        if (mode === 'staff') f.append('employee_id', employeeId);
        await api(mode === 'mine' ? '/documents/mine' : '/documents', { method: 'POST', body: f });
        toast.success(km ? 'បានរក្សាទុកឯកសារ (បានអ៊ិនគ្រីប)' : 'Document stored (encrypted)');
      }
      setForm(null); onChange?.();
    } catch (e) { toast.error(e); } finally { setBusy(false); }
  };

  const set = (k) => (e) => setForm((s) => ({ ...s, [k]: e?.target ? e.target.value : e }));

  return (
    <>
      {canUpload && (
        <div className="mb-3 flex justify-end">
          <Button size="sm" icon={Upload} onClick={startUpload}>{km ? 'បញ្ចូលឯកសារ' : 'Add document'}</Button>
        </div>
      )}
      {!rows.length ? <Empty icon={Paperclip} title={km ? 'មិនទាន់មានឯកសារ' : 'No documents yet'} hint={emptyHint} /> : (
        <div className="grid items-start gap-3 sm:grid-cols-2 2xl:grid-cols-3">
          {rows.map((d) => {
            if (d.locked) {
              return (
                <div key={d.id} className="flex items-center gap-3 rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-3.5">
                  <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-slate-200 text-slate-500"><Lock className="size-5" /></span>
                  <div className="min-w-0">
                    <div className="font-bold text-slate-600">{d.privacy === 'PRIVATE' ? (km ? 'ឯកសារឯកជន' : 'Private document') : (km ? 'ឯកសារកម្រិតខ្ពស់' : 'Restricted document')}</div>
                    <div className="text-xs text-slate-400">{d.privacy === 'PRIVATE'
                      ? (km ? 'មានតែម្ចាស់ឯកសារទេដែលអាចបើកបាន' : 'Only the employee can open it')
                      : (km ? 'ត្រូវការសិទ្ធិ «កម្រិតខ្ពស់» ដើម្បីបើក' : 'Needs the “restricted” permission')}</div>
                  </div>
                </div>
              );
            }
            const Icon = TYPE_ICON[d.doc_type] || FileText;
            const exp = expiryTone(d.expiry_date);
            const canEdit = d.mine || (can('documents', 'edit') && mode === 'staff');
            const canDelete = d.mine && d.uploaded_by === user?.id && PERSONAL_TYPES.includes(d.doc_type);
            return (
              <div key={d.id} className="glass-card group flex flex-col rounded-2xl p-3.5">
                <div className="flex items-start gap-3">
                  <button onClick={() => open(d)} className="grid size-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-navy-600 to-navy-900 text-brand shadow transition group-hover:scale-105" aria-label={km ? 'បើកមើល' : 'Open'}>
                    <Icon className="size-5" />
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-bold text-navy-800" title={d.title}>{d.title || label(d.doc_type)}</div>
                    <div className="truncate text-xs text-slate-500">{label(d.doc_type)}{d.doc_number ? <> · <span className="font-mono">{d.doc_number}</span></> : null}</div>
                  </div>
                  <PrivacyBadge value={d.privacy} />
                </div>
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                  {d.expiry_date && (
                    <span className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5', exp ? (exp[0] === 'red' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800') : 'bg-slate-100')}>
                      <CalendarClock className="size-3" />{exp && exp[1] < 0 ? (km ? 'ផុតកំណត់' : 'Expired') : (km ? 'ផុត' : 'Expires')} {date(d.expiry_date, lang)}
                    </span>
                  )}
                  {d.has_file === 'Y' ? (
                    d.encrypted === 'Y' && <span className="inline-flex items-center gap-1 rounded-full bg-green-100 px-2 py-0.5 text-green-700"><ShieldCheck className="size-3" />{km ? 'អ៊ិនគ្រីប' : 'Encrypted'}</span>
                  ) : <span className="rounded-full bg-slate-100 px-2 py-0.5">{km ? 'ច្បាប់ក្រដាស' : 'Paper copy'}</span>}
                  {d.uploaded_by_name && <span className="truncate">{km ? 'ដាក់ដោយ' : 'by'} {d.uploaded_by_name}</span>}
                </div>
                {d.notes && <p className="mt-1.5 line-clamp-2 text-xs text-slate-500">{d.notes}</p>}
                <div className="mt-3 flex items-center gap-1 border-t border-slate-100 pt-2">
                  <Button size="sm" variant="ghost" icon={Eye} onClick={() => open(d)} disabled={d.has_file === 'N'}>{km ? 'មើល' : 'View'}</Button>
                  <Button size="sm" variant="ghost" icon={History} onClick={() => showLog(d)}>{km ? 'អ្នកបើកមើល' : 'Who opened'}</Button>
                  <span className="flex-1" />
                  {canEdit && <Button size="sm" variant="ghost" icon={Pencil} onClick={() => startEdit(d)} aria-label={t('edit')} />}
                  {canDelete && <Button size="sm" variant="ghost" icon={Trash2} className="!text-red-600" onClick={() => setDel(d)} aria-label={km ? 'លុប' : 'Delete'} />}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal open={!!form} onClose={() => setForm(null)} size="lg" title={form?.id ? (km ? 'កែឯកសារ' : 'Edit document') : (km ? 'បញ្ចូលឯកសារ' : 'Add a document')}
        footer={<><Button variant="outline" onClick={() => setForm(null)}>{t('cancel')}</Button><Button loading={busy} onClick={save}>{t('save')}</Button></>}>
        {form && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <span className="mb-1 block text-xs font-semibold text-slate-600">{km ? 'អ្នកណាអាចបើកមើលបាន?' : 'Who can open it?'}</span>
              <PrivacyPicker value={form.privacy} onChange={set('privacy')} options={privacyOptions(form.id ? form : null)} />
            </div>
            <Field label={km ? 'ប្រភេទឯកសារ' : 'Type'} required><Select value={form.doc_type} onChange={set('doc_type')} options={PERSONAL_TYPES.map((v) => ({ value: v, label: label(v) }))} /></Field>
            <Field label={km ? 'ចំណងជើង' : 'Title'}><Input value={form.title || ''} onChange={set('title')} maxLength={200} /></Field>
            <Field label={km ? 'លេខឯកសារ' : 'Document number'}><Input value={form.doc_number || ''} onChange={set('doc_number')} maxLength={60} /></Field>
            <Field label={km ? 'ថ្ងៃចេញ' : 'Issued'}><Input type="date" value={form.issue_date || ''} onChange={set('issue_date')} /></Field>
            <Field label={km ? 'ថ្ងៃផុតកំណត់' : 'Expires'}><Input type="date" value={form.expiry_date || ''} onChange={set('expiry_date')} /></Field>
            {!form.id && (
              <Field label={km ? 'ឯកសារ (JPG, PNG, WEBP, PDF · អតិបរមា 8 MB)' : 'File (JPG, PNG, WEBP, PDF · max 8 MB)'} required>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Button type="button" icon={Camera} onClick={() => setCam(true)} className="shrink-0">{km ? 'ថតរូប / ស្កេន' : 'Take photo / scan'}</Button>
                  <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="input min-w-0 flex-1"
                    onChange={(e) => setForm((s) => ({ ...s, file: e.target.files?.[0] }))} />
                </div>
                <FilePreview file={form.file} km={km} onClear={() => setForm((s) => ({ ...s, file: undefined }))} />
              </Field>
            )}
            <Field label={km ? 'កំណត់សម្គាល់' : 'Notes'} className="sm:col-span-2"><Textarea value={form.notes || ''} onChange={set('notes')} maxLength={500} /></Field>
            <p className="flex items-start gap-1.5 text-xs text-slate-500 sm:col-span-2"><ShieldCheck className="mt-px size-4 shrink-0 text-green-600" />
              {km ? 'ឯកសារត្រូវបានអ៊ិនគ្រីបពេលរក្សាទុក ហើយរាល់ការបើកមើលត្រូវបានកត់ត្រា។' : 'Files are encrypted when stored, and every opening is recorded.'}</p>
          </div>
        )}
      </Modal>

      <CameraCapture open={cam} onClose={() => setCam(false)} shape={CARD_TYPES.has(form?.doc_type) ? 'card' : 'doc'}
        title={form ? label(form.doc_type) : ''}
        hint={km ? 'ដាក់ឯកសារលើផ្ទៃងងឹត ហើយថតត្រង់ពីលើ' : 'Lay the document on a dark surface and shoot straight from above'}
        onCapture={async (f, crop) => {
          setCam(false);
          let file = f;
          try { file = await cropToGuide(f, crop); } catch { /* keep the full photo */ }
          setForm((s) => (s ? { ...s, file } : s));
        }} />

      <Modal open={!!preview} onClose={() => setPreview(null)} title={preview?.doc.title || label(preview?.doc.doc_type)} size="lg">
        {preview && (preview.doc.mime_type === 'application/pdf'
          ? <iframe title="document" src={preview.url} className="h-[70vh] w-full rounded-lg" />
          : <img src={preview.url} alt="" className="mx-auto max-h-[70vh] rounded-lg" />)}
        <p className="mt-2 text-center text-xs text-slate-400">{km ? 'ឯកសារឯកជន · តំណផុតកំណត់ក្នុង ៥ នាទី · ការបើកនេះត្រូវបានកត់ត្រា' : 'Private file · link expires in 5 minutes · this opening was recorded'}</p>
      </Modal>

      <Modal open={!!log} onClose={() => setLog(null)} title={km ? 'អ្នកដែលបានបើក ឬកែឯកសារនេះ' : 'Who opened or changed this document'}>
        {log && (log.rows.length ? (
          <ul className="divide-y divide-slate-100 text-sm">
            {log.rows.map((a, i) => (
              <li key={i} className="flex items-center justify-between gap-3 py-2">
                <span><b className="text-navy-800">{a.full_name || a.email || '—'}</b> <span className="text-xs text-slate-400">{a.role_code}</span></span>
                <span className="text-right text-xs text-slate-500">{ACTION_LABEL(a.action, km)}<br />{dateTime(a.created_at, lang)}</span>
              </li>
            ))}
          </ul>
        ) : <Empty title={km ? 'មិនទាន់មាននរណាបើកមើលទេ' : 'Nobody has opened it yet'} />)}
      </Modal>

      <ConfirmDialog open={!!del} onClose={() => setDel(null)} tone="danger" title={km ? 'លុបឯកសារនេះ?' : 'Delete this document?'}
        message={km ? 'ឯកសារនឹងត្រូវលុបជាអចិន្ត្រៃយ៍ (ការលុបត្រូវបានកត់ត្រា)។' : 'The file is deleted for good (the deletion is recorded).'}
        onConfirm={async () => { try { await api.del(`/documents/${del.id}`); toast.success(km ? 'បានលុប' : 'Deleted'); onChange?.(); } catch (e) { toast.error(e); throw e; } }} />
    </>
  );
}

export const ACTION_LABEL = (a, km) => ({
  DOC_VIEW: km ? 'បានបើកមើល' : 'Opened', UPLOAD: km ? 'បានដាក់ចូល' : 'Uploaded', UPDATE: km ? 'បានកែ' : 'Edited',
  DOC_PRIVACY: km ? 'បានប្តូរសិទ្ធិមើល' : 'Changed who can see it', DOC_DELETE: km ? 'បានលុប' : 'Deleted',
}[a] || a);
