import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { FileText, Minus, Plus, Trash2, ArrowRight, Send, ShoppingBag, Wrench } from 'lucide-react';
import { useI18n } from '../../lib/i18n.jsx';
import { api } from '../../lib/api.js';
import { Button, Field, Input, Textarea, Empty, useToast, cx } from '../../components/ui.jsx';
import { useQuote } from '../../lib/portal.js';

const money = (v) => '$' + Number(v || 0).toLocaleString('en-US');

export default function Quote() {
  const { lang } = useI18n();
  const km = lang === 'km';
  const T = (en, k) => (km ? k : en);
  const toast = useToast();
  const navigate = useNavigate();
  const quote = useQuote();
  const [note, setNote] = useState('');
  const [subject, setSubject] = useState('');
  const [busy, setBusy] = useState(false);

  const priceOf = (x) => {
    const m = (v) => '$' + Number(v).toLocaleString('en-US');
    if (x.price_from == null && x.price_to == null) return km ? 'តាមការសាកសួរ' : 'On request';
    if (x.price_from != null && x.price_to != null && x.price_from !== x.price_to) return `${m(x.price_from)} – ${m(x.price_to)}`;
    return m(x.price_from ?? x.price_to);
  };

  const send = async () => {
    if (quote.count === 0) return;
    setBusy(true);
    const lines = quote.items.map((x, i) => {
      const name = km ? (x.name_km || x.name_en) : (x.name_en || x.name_km);
      const unit = km ? x.unit_km : x.unit_en;
      return `${i + 1}. ${name} × ${x.qty}${unit ? ` (${unit})` : ''} — ${priceOf(x)}`;
    }).join('\n');
    const body = `${T('Quote request', 'សំណើសុំតម្លៃ')}:\n\n${lines}\n\n${T('Estimated subtotal', 'តម្លៃសរុបប៉ាន់ស្មាន')}: ~${money(quote.estimate)}${note.trim() ? `\n\n${T('Notes', 'កំណត់សម្គាល់')}: ${note.trim()}` : ''}`;
    try {
      const r = await api.post('/portal/threads', { subject: (subject.trim() || T('Quote request', 'សំណើសុំតម្លៃ')).slice(0, 240), body });
      quote.clear();
      toast.success(T('Quote sent — we will reply soon', 'បានផ្ញើសំណើ — យើងនឹងឆ្លើយតបឆាប់ៗ'));
      navigate(`/inbox/${r.id}`);
    } catch (e) { toast.error(e.message || 'Error'); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <div className="grid size-11 place-items-center rounded-2xl bg-violet-100 text-violet-700"><FileText className="size-6" /></div>
        <div>
          <h1 className="text-xl font-extrabold text-navy-800">{T('Request a quote', 'សំណើសុំតម្លៃ')}</h1>
          <p className="text-sm text-slate-500">{T('Build a list of services and send it to our team in one message.', 'បង្កើតបញ្ជីសេវា ហើយផ្ញើទៅក្រុមយើងក្នុងសារតែមួយ។')}</p>
        </div>
      </div>

      {quote.count === 0 ? (
        <Empty icon={ShoppingBag} title={T('Your quote list is empty', 'បញ្ជីសុំតម្លៃទទេ')}
          hint={T('Add services from the Services page to build a quote request.', 'បន្ថែមសេវាពីទំព័រសេវា ដើម្បីបង្កើតសំណើ។')}
          action={<Link to="/services" className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-extrabold text-white transition hover:bg-amber-600">{T('Browse services', 'មើលសេវា')}<ArrowRight className="size-4" /></Link>} />
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-3 lg:col-span-2">
            {quote.items.map((x) => (
              <div key={x.id} className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-700"><Wrench className="size-5" /></div>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-extrabold text-navy-800">{km ? (x.name_km || x.name_en) : (x.name_en || x.name_km)}</div>
                  <div className="text-sm font-semibold text-amber-600">{priceOf(x)} {(km ? x.unit_km : x.unit_en) && <span className="text-xs font-semibold text-slate-400">· {km ? x.unit_km : x.unit_en}</span>}</div>
                </div>
                <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
                  <button type="button" onClick={() => quote.setQty(x.id, x.qty - 1)} className="grid size-7 place-items-center rounded-lg bg-white text-slate-600 shadow-sm hover:bg-slate-50"><Minus className="size-3.5" /></button>
                  <span className="w-7 text-center text-sm font-bold text-navy-800">{x.qty}</span>
                  <button type="button" onClick={() => quote.setQty(x.id, x.qty + 1)} className="grid size-7 place-items-center rounded-lg bg-white text-slate-600 shadow-sm hover:bg-slate-50"><Plus className="size-3.5" /></button>
                </div>
                <button type="button" onClick={() => quote.remove(x.id)} className="grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-500" aria-label="remove"><Trash2 className="size-4" /></button>
              </div>
            ))}
            <button type="button" onClick={quote.clear} className="text-sm font-semibold text-slate-400 hover:text-rose-500">{T('Clear list', 'សម្អាតបញ្ជី')}</button>
          </div>

          <div className="space-y-4">
            <div className="rounded-2xl bg-navy-800 p-5 text-white shadow-lg">
              <div className="text-sm font-semibold text-slate-300">{T('Estimated subtotal', 'តម្លៃសរុបប៉ាន់ស្មាន')}</div>
              <div className="mt-1 text-3xl font-black text-amber-400">~{money(quote.estimate)}</div>
              <p className="mt-2 text-[11px] text-slate-400">{T('Indicative only. Final price is confirmed after review and is negotiable.', 'ជាការប៉ាន់ស្មាន។ តម្លៃពិតបញ្ជាក់ក្រោយពិនិត្យ ហើយអាចចរចា។')}</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="space-y-3">
                <Field label={T('Subject (optional)', 'ប្រធានបទ (ស្រេចចិត្ត)')}><Input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={240} placeholder={T('e.g. Road + drainage package', 'ឧ. កញ្ចប់ផ្លូវ + លូ')} /></Field>
                <Field label={T('Notes for our team', 'កំណត់សម្គាល់សម្រាប់ក្រុម')}><Textarea rows={4} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1500} placeholder={T('Location, timeline, site details...', 'ទីតាំង ពេលវេលា ព័ត៌មានទីតាំង...')} /></Field>
                <Button className="w-full" icon={Send} loading={busy} onClick={send}>{T('Send quote request', 'ផ្ញើសំណើសុំតម្លៃ')}</Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
