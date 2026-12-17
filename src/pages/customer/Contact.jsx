import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Phone, Mail, MapPin, Clock, Send, MessageSquarePlus } from 'lucide-react';
import { useI18n } from '../../lib/i18n.jsx';
import { useAuth } from '../../lib/auth.jsx';
import { api } from '../../lib/api.js';
import { Card, Button, Field, Input, Textarea, useToast, cx } from '../../components/ui.jsx';

export default function Contact() {
  const { lang } = useI18n();
  const { company } = useAuth();
  const km = lang === 'km';
  const T = (en, k) => (km ? k : en);
  const toast = useToast();
  const navigate = useNavigate();
  const [form, setForm] = useState({ subject: '', body: '' });
  const [busy, setBusy] = useState(false);

  const send = async () => {
    if (form.subject.trim().length < 2 || form.body.trim().length < 2) { toast.error(T('Please fill in both fields', 'សូមបំពេញទាំងពីរ')); return; }
    setBusy(true);
    try {
      const r = await api.post('/portal/threads', { subject: form.subject.trim(), body: form.body.trim() });
      toast.success(T('Message sent — we will reply soon', 'បានផ្ញើ — យើងនឹងឆ្លើយតបឆាប់ៗ'));
      navigate(`/inbox/${r.id}`);
    } catch (e) { toast.error(e.message || 'Error'); } finally { setBusy(false); }
  };

  const rows = [
    company?.company_phone && { icon: Phone, label: T('Phone', 'ទូរស័ព្ទ'), value: company.company_phone, href: `tel:${company.company_phone}`, tone: 'from-emerald-500 to-teal-600' },
    company?.company_email && { icon: Mail, label: T('E-mail', 'អ៊ីមែល'), value: company.company_email, href: `mailto:${company.company_email}`, tone: 'from-blue-500 to-indigo-600' },
    company?.company_address && { icon: MapPin, label: T('Address', 'អាសយដ្ឋាន'), value: company.company_address, tone: 'from-rose-500 to-pink-600' },
    (company?.work_start || company?.work_end) && { icon: Clock, label: T('Working hours', 'ម៉ោងធ្វើការ'), value: `${company.work_start || ''} – ${company.work_end || ''}`, tone: 'from-amber-500 to-orange-600' },
  ].filter(Boolean);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold text-navy-800">{T('Contact us', 'ទំនាក់ទំនងយើង')}</h1>
        <p className="text-sm text-slate-500">{T('Reach us directly, or send a message to start a negotiation.', 'ទាក់ទងដោយផ្ទាល់ ឬផ្ញើសារដើម្បីចាប់ផ្តើមចរចា។')}</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-3">
          {rows.length === 0 && <Card><p className="text-sm text-slate-500">{T('Contact details will appear here.', 'ព័ត៌មានទំនាក់ទំនងនឹងបង្ហាញនៅទីនេះ។')}</p></Card>}
          {rows.map((r) => {
            const content = (
              <div className="flex items-center gap-3">
                <div className={cx('grid size-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-white', r.tone)}><r.icon className="size-5" /></div>
                <div className="min-w-0">
                  <div className="text-xs font-bold uppercase tracking-wide text-slate-400">{r.label}</div>
                  <div className="truncate font-bold text-navy-800">{r.value}</div>
                </div>
              </div>
            );
            return r.href
              ? <a key={r.label} href={r.href} className="block rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:shadow-md">{content}</a>
              : <div key={r.label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">{content}</div>;
          })}
        </div>

        <Card title={T('Send us a message', 'ផ្ញើសារមកយើង')} icon={MessageSquarePlus}>
          <div className="space-y-3">
            <Field label={T('Subject', 'ប្រធានបទ')} required><Input value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} maxLength={240} placeholder={T('e.g. Road project enquiry', 'ឧ. សាកសួរគម្រោងផ្លូវ')} /></Field>
            <Field label={T('Message', 'សារ')} required><Textarea rows={5} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} maxLength={2000} /></Field>
            <div className="flex justify-end"><Button onClick={send} loading={busy} icon={Send}>{T('Send message', 'ផ្ញើសារ')}</Button></div>
          </div>
        </Card>
      </div>
    </div>
  );
}
