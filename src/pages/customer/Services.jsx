import { useMemo, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Tags, MessageSquarePlus, Wrench, ArrowRight, Search, X, Plus, Check, FileText } from 'lucide-react';
import { useI18n } from '../../lib/i18n.jsx';
import { api } from '../../lib/api.js';
import { useAsync, Loading, Empty, Modal, Button, Field, Input, Textarea, useToast, cx } from '../../components/ui.jsx';
import { useQuote } from '../../lib/portal.js';

const money = (v) => (v == null ? null : '$' + Number(v).toLocaleString('en-US'));
const priceRange = (a, b) => {
  if (a == null && b == null) return null;
  if (a != null && b != null && a !== b) return `${money(a)} – ${money(b)}`;
  return money(a ?? b);
};
const TINTS = ['bg-sky-50 text-sky-700', 'bg-amber-50 text-amber-700', 'bg-emerald-50 text-emerald-700', 'bg-violet-50 text-violet-700', 'bg-rose-50 text-rose-700', 'bg-blue-50 text-blue-700'];

export default function Services() {
  const { lang } = useI18n();
  const km = lang === 'km';
  const toast = useToast();
  const navigate = useNavigate();
  const quote = useQuote();
  const { data, loading } = useAsync(() => api.get('/portal/services'), []);
  const items = data || [];
  const T = (en, k) => (km ? k : en);

  const [q, setQ] = useState('');
  const [ask, setAsk] = useState(null);
  const [form, setForm] = useState({ subject: '', body: '' });
  const [busy, setBusy] = useState(false);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return items;
    return items.filter((s) => [s.name_en, s.name_km, s.desc_en, s.desc_km].filter(Boolean).some((x) => String(x).toLowerCase().includes(term)));
  }, [items, q]);

  const open = (svc) => {
    setForm({ subject: svc?.id ? `${T('Quote for', 'សុំតម្លៃ')} ${km ? svc.name_km : (svc.name_en || svc.name_km)}` : '', body: '' });
    setAsk(svc || {});
  };
  const send = async () => {
    if (form.subject.trim().length < 2 || form.body.trim().length < 2) { toast.error(T('Please fill in both fields', 'សូមបំពេញទាំងពីរ')); return; }
    setBusy(true);
    try {
      const r = await api.post('/portal/threads', { subject: form.subject.trim(), body: form.body.trim(), service_id: ask?.id || null });
      setAsk(null);
      toast.success(T('Message sent — we will reply soon', 'បានផ្ញើ — យើងនឹងឆ្លើយតបឆាប់ៗ'));
      navigate(`/inbox/${r.id}`);
    } catch (e) { toast.error(e.message || 'Error'); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-6 pb-16">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="grid size-11 place-items-center rounded-2xl bg-amber-100 text-amber-700"><Tags className="size-6" /></div>
          <div>
            <h1 className="text-xl font-extrabold text-navy-800">{T('Services & indicative prices', 'សេវា និងតម្លៃប៉ាន់ស្មាន')}</h1>
            <p className="text-sm text-slate-500">{T('Add services to a quote, or message us to negotiate.', 'បន្ថែមសេវាទៅបញ្ជីតម្លៃ ឬផ្ញើសារដើម្បីចរចា។')}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 shadow-sm sm:w-72">
          <Search className="size-4 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={T('Search services...', 'ស្វែងរកសេវា...')} className="h-10 flex-1 bg-transparent text-sm outline-none" />
          {q && <button type="button" onClick={() => setQ('')} className="text-slate-400 hover:text-slate-600"><X className="size-4" /></button>}
        </div>
      </div>

      {loading ? <Loading rows={5} /> : filtered.length === 0 ? (
        <Empty icon={Tags} title={items.length === 0 ? T('No services listed yet', 'មិនទាន់មានសេវា') : T('No services match', 'គ្មានសេវាត្រូវនឹង')} />
      ) : (
        <div className="grid gap-5 sm:grid-cols-2">
          {filtered.map((s, idx) => {
            const inCart = quote.has(s.id);
            return (
              <article key={s.id} className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:shadow-lg">
                <div className="flex items-start gap-3">
                  <div className={cx('grid size-11 shrink-0 place-items-center overflow-hidden rounded-xl', TINTS[idx % TINTS.length])}>
                    {s.image_url ? <img src={s.image_url} alt="" className="size-11 rounded-xl object-cover" /> : <Wrench className="size-5" />}
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-extrabold text-navy-800">{km ? s.name_km : (s.name_en || s.name_km)}</h3>
                    {(km ? s.desc_km : (s.desc_en || s.desc_km)) && <p className="mt-0.5 text-sm text-slate-500">{km ? s.desc_km : (s.desc_en || s.desc_km)}</p>}
                  </div>
                </div>
                <div className="mt-4 flex items-end justify-between gap-3">
                  <div>
                    {priceRange(s.price_from, s.price_to) ? (<>
                      <div className="text-lg font-black text-amber-600">{priceRange(s.price_from, s.price_to)}</div>
                      {(km ? s.unit_km : s.unit_en) && <div className="text-xs font-semibold text-slate-400">{km ? s.unit_km : s.unit_en}</div>}
                    </>) : <div className="text-sm font-bold text-slate-400">{T('Price on request', 'តម្លៃតាមការសាកសួរ')}</div>}
                  </div>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => quote.toggle(s)} className={cx('inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-bold ring-1 transition', inCart ? 'bg-emerald-50 text-emerald-700 ring-emerald-200' : 'bg-white text-slate-600 ring-slate-200 hover:bg-slate-50')}>
                      {inCart ? <><Check className="size-3.5" />{T('Added', 'បានបន្ថែម')}</> : <><Plus className="size-3.5" />{T('Quote', 'សុំតម្លៃ')}</>}
                    </button>
                    <Button size="sm" icon={MessageSquarePlus} onClick={() => open(s)}>{T('Negotiate', 'ចរចា')}</Button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <div className="rounded-2xl border border-dashed border-amber-300 bg-amber-50/60 p-5 text-center">
        <p className="text-sm font-semibold text-navy-800">{T('Not sure which one? Tell us what you need.', 'មិនច្បាស់ជ្រើសមួយណា? ប្រាប់យើងពីអ្វីដែលអ្នកត្រូវការ។')}</p>
        <button type="button" onClick={() => open(null)} className="mt-3 inline-flex items-center gap-2 rounded-xl bg-navy-800 px-4 py-2.5 text-sm font-extrabold text-white transition hover:bg-navy-900">{T('Send a general enquiry', 'ផ្ញើសំណួរទូទៅ')}<ArrowRight className="size-4" /></button>
      </div>

      {/* sticky quote bar */}
      {quote.count > 0 && (
        <div className="fixed inset-x-0 bottom-16 z-30 px-4 lg:bottom-6">
          <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 rounded-2xl bg-navy-800 px-4 py-3 text-white shadow-2xl ring-1 ring-white/10">
            <div className="flex items-center gap-2 text-sm font-bold"><FileText className="size-5 text-amber-400" />{quote.count} {T('in your quote list', 'ក្នុងបញ្ជីតម្លៃ')}</div>
            <Link to="/quote" className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-sm font-extrabold text-navy-900 transition hover:bg-amber-300">{T('Review & send', 'ពិនិត្យ និងផ្ញើ')}<ArrowRight className="size-4" /></Link>
          </div>
        </div>
      )}

      <Modal open={!!ask} onClose={() => !busy && setAsk(null)} title={T('Start a negotiation', 'ចាប់ផ្តើមចរចា')}
        footer={<><Button variant="ghost" onClick={() => setAsk(null)} disabled={busy}>{T('Cancel', 'បោះបង់')}</Button><Button onClick={send} loading={busy} icon={MessageSquarePlus}>{T('Send', 'ផ្ញើ')}</Button></>}>
        <div className="space-y-3">
          <Field label={T('Subject', 'ប្រធានបទ')} required>
            <Input value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} placeholder={T('e.g. 5 km asphalt road in Kandal', 'ឧ. ផ្លូវកៅស៊ូ ៥គម នៅកណ្តាល')} maxLength={240} />
          </Field>
          <Field label={T('Your message', 'សាររបស់អ្នក')} required hint={T('Tell us the location, length, timing and anything else.', 'ប្រាប់ទីតាំង ប្រវែង ពេលវេលា និងព័ត៌មានផ្សេងៗ។')}>
            <Textarea rows={5} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} maxLength={2000} />
          </Field>
        </div>
      </Modal>
    </div>
  );
}
