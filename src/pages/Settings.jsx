import { useEffect, useRef, useState } from 'react';
import { Settings as SettingsIcon, Building2, Clock, Banknote, ArrowLeftRight, Briefcase, Save, Plus, Tags, Palette, Upload, RotateCcw, Sparkles } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { date, dateTime, todayKH } from '../lib/format.js';
import { applyBranding, DEFAULT_ACCENT, DEFAULT_DARK, FONT_LABELS } from '../lib/branding.js';
import { SimpleTable } from '../components/DataTable.jsx';
import { TypeManager } from '../components/CustomerWidgets.jsx';
import { Button, Card, ErrorBox, Field, Input, Loading, PageHeader, Select, Tabs, Textarea, cx, useAsync, useToast } from '../components/ui.jsx';

const GROUPS = {
  company: { icon: Building2, en: 'Company', km: 'ក្រុមហ៊ុន', keys: [
    ['company_name_en', 'Company name (English)'], ['company_name_km', 'Company name (Khmer)'], ['company_address', 'Address', 'textarea'],
    ['company_phone', 'Phone'], ['company_email', 'E-mail'], ['company_registration', 'Registration / VAT TIN'], ['company_logo', 'Logo URL'],
    ['public_url', 'Public web address (printed in QR codes, e.g. https://rccms.example.com)'],
    ['default_language', 'Default language', 'select', [['km', 'ខ្មែរ'], ['en', 'English']]], ['default_currency', 'Default currency', 'select', [['USD', 'USD'], ['KHR', 'KHR']]]] },
  work: { icon: Clock, en: 'Working time & attendance', km: 'ម៉ោងធ្វើការ', keys: [
    ['work_start', 'Work starts', 'time'], ['work_end', 'Work ends', 'time'], ['lunch_break_minutes', 'Lunch break (minutes)', 'number'],
    ['late_grace_minutes', 'Late grace period (minutes)', 'number'], ['work_days', 'Working days (e.g. MON,TUE,…)'], ['qr_rotation_seconds', 'Site QR changes every … seconds (5 – 3600)', 'number'], ['attendance_require_location', 'Location (GPS) must be on to scan attendance', 'select', [['true', 'Yes (recommended)'], ['false', 'No']]], ['attendance_radius_m', 'Scan only within … metres of the site (0 = anywhere)', 'number'],
    ['min_shift_minutes', 'Minimum minutes between check-in and check-out', 'number']] },
  payroll: { icon: Banknote, en: 'Payroll', km: 'ប្រាក់ខែ', keys: [
    ['working_days_per_month', 'Working days per month', 'number'], ['standard_hours_per_day', 'Standard hours per day', 'number'],
    ['overtime_multiplier', 'Overtime multiplier', 'number'], ['overtime_multiplier_holiday', 'Holiday overtime multiplier', 'number'], ['payroll_day', 'Pay day of month', 'number'],
    ['payslip_signatory', 'Payslip signatory'], ['pdf_footer', 'Payslip footer', 'textarea'],
    ['allow_self_approval', 'Allow creators to approve their own entries', 'select', [['false', 'No (recommended)'], ['true', 'Yes — exception']]]] },
};

export default function SettingsPage() {
  const { can, user, reload: reloadAuth } = useAuth();
  const { lang } = useI18n();
  const km = lang === 'km';
  const toast = useToast();
  const [tab, setTab] = useState('company');
  const s = useAsync(() => api.get('/settings'), []);
  const [vals, setVals] = useState({});
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (s.data) setVals(s.data); }, [s.data]);
  const editable = can('settings', 'edit');

  const saveGroup = async (g) => {
    setBusy(true);
    try {
      const body = Object.fromEntries(GROUPS[g].keys.map(([k]) => [k, String(vals[k] ?? '')]));
      await api.put('/settings', body);
      toast.success(km ? 'បានរក្សាទុក' : 'Settings saved'); s.reload(); reloadAuth();
    } catch (e) { toast.error(e); } finally { setBusy(false); }
  };

  return (
    <>
      <PageHeader icon={SettingsIcon} title={km ? 'ការកំណត់' : 'Settings'} subtitle={km ? 'ការកំណត់ក្រុមហ៊ុន ប្រាក់ខែ និងអត្រាប្តូរប្រាក់' : 'Company, working time, payroll rules and exchange rates. Every change is audited.'} />
      <Tabs value={tab} onChange={setTab} tabs={[...Object.entries(GROUPS).map(([k, g]) => ({ value: k, label: km ? g.km : g.en, icon: g.icon })),
        { value: 'rates', label: km ? 'អត្រាប្តូរប្រាក់' : 'Exchange rates', icon: ArrowLeftRight }, { value: 'positions', label: km ? 'តួនាទី' : 'Positions', icon: Briefcase }, { value: 'types', label: km ? 'ប្រភេទ និងចំណាត់ថ្នាក់' : 'Types & categories', icon: Tags },
        ...(user?.role === 'SUPER_ADMIN' ? [{ value: 'appearance', label: km ? 'រូបរាង' : 'Appearance', icon: Palette }] : [])]} />
      {s.error && <ErrorBox error={s.error} />}
      {tab === 'appearance' ? <Appearance km={km} onSaved={() => { s.reload(); reloadAuth(); }} />
        : tab === 'rates' ? <Rates /> : tab === 'positions' ? <Positions /> : tab === 'types' ? <TypesTab km={km} /> : s.loading && !s.data ? <Loading /> : (
        <Card>
          <div className="grid gap-4 md:grid-cols-2">
            {GROUPS[tab].keys.map(([k, l, type, opts]) => (
              <Field key={k} label={l} className={type === 'textarea' ? 'md:col-span-2' : ''}>
                {type === 'select' ? <Select disabled={!editable} value={vals[k] ?? ''} onChange={(e) => setVals((v) => ({ ...v, [k]: e.target.value }))} options={opts.map(([value, label]) => ({ value, label }))} />
                  : type === 'textarea' ? <Textarea disabled={!editable} value={vals[k] ?? ''} onChange={(e) => setVals((v) => ({ ...v, [k]: e.target.value }))} />
                    : <Input disabled={!editable} type={type || 'text'} step="any" value={vals[k] ?? ''} onChange={(e) => setVals((v) => ({ ...v, [k]: e.target.value }))} />}
              </Field>
            ))}
          </div>
          {tab === 'payroll' && vals.allow_self_approval === 'true' && <p className="mt-4 rounded-xl bg-red-50 p-3 text-xs text-red-700">{km ? 'ការអនុញ្ញាតនេះបន្ថយការគ្រប់គ្រងផ្ទៃក្នុង' : 'Warning: allowing self-approval weakens segregation of duties. Use only if the company has a single approver.'}</p>}
          {editable && <div className="mt-5 flex justify-end border-t border-slate-100 pt-4"><Button icon={Save} loading={busy} onClick={() => saveGroup(tab)}>{km ? 'រក្សាទុក' : 'Save'}</Button></div>}
        </Card>
      )}
    </>
  );
}

// Quick accent + dark colour pairs a super admin can apply in one tap.
const PRESETS = [
  ['#f5b100', '#141414'], ['#2563eb', '#0f172a'], ['#16a34a', '#0b2e1a'],
  ['#e11d48', '#1f1115'], ['#9333ea', '#160f1f'], ['#0891b2', '#07222a'],
];

function ColorField({ label, value, onChange }) {
  return (
    <Field label={label}>
      <div className="flex items-center gap-2">
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="h-10 w-12 shrink-0 cursor-pointer rounded-lg border border-slate-200 bg-white p-1" />
        <Input value={value} onChange={(e) => onChange(e.target.value)} className="font-mono" />
      </div>
    </Field>
  );
}

// Super admin restyles the whole app — logo, colours, animations — with no code change.
function Appearance({ km, onSaved }) {
  const { company } = useAuth();
  const toast = useToast();
  const T = (en, k) => (km ? k : en);
  const fileRef = useRef(null);
  const companyRef = useRef(company);
  companyRef.current = company;
  const [accent, setAccent] = useState(company?.brand_color || DEFAULT_ACCENT);
  const [dark, setDark] = useState(company?.nav_color || DEFAULT_DARK);
  const [motion, setMotion] = useState(company?.ui_motion === 'off' ? 'off' : 'on');
  const [font, setFont] = useState(company?.ui_font || 'battambang');
  const [logo, setLogo] = useState(company?.company_logo || null);
  const [busy, setBusy] = useState(false);

  // Live preview while editing; put the saved look back when leaving without saving.
  useEffect(() => { applyBranding({ brand_color: accent, nav_color: dark, ui_motion: motion, ui_font: font }); }, [accent, dark, motion, font]);
  useEffect(() => () => applyBranding(companyRef.current), []);

  const save = async () => {
    setBusy(true);
    try { await api.put('/settings', { brand_color: accent, nav_color: dark, ui_motion: motion, ui_font: font }); toast.success(T('Appearance saved', 'បានរក្សាទុករូបរាង')); onSaved?.(); }
    catch (e) { toast.error(e); } finally { setBusy(false); }
  };
  const reset = () => { setAccent(DEFAULT_ACCENT); setDark(DEFAULT_DARK); setMotion('on'); setFont('battambang'); };
  const uploadLogo = async (e) => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    if (f.size > 2 * 1024 * 1024) { toast.error(T('Image too large (max 2 MB)', 'រូបធំពេក (អតិបរមា ២MB)')); return; }
    setBusy(true);
    try { const fd = new FormData(); fd.append('file', f); const r = await api.post('/settings/logo', fd); setLogo(r.company_logo); toast.success(T('Logo updated', 'បានប្ដូរ logo')); onSaved?.(); }
    catch (err) { toast.error(err); } finally { setBusy(false); }
  };
  const removeLogo = async () => {
    setBusy(true);
    try { await api.del('/settings/logo'); setLogo(null); toast.success(T('Logo reset to default', 'បាន reset logo')); onSaved?.(); }
    catch (err) { toast.error(err); } finally { setBusy(false); }
  };

  return (
    <Card>
      <div className="space-y-7">
        <div>
          <h3 className="mb-2 text-sm font-extrabold text-navy-800">{T('Logo', 'និមិត្តសញ្ញា (Logo)')}</h3>
          <div className="flex items-center gap-4">
            <div className="grid size-16 shrink-0 place-items-center rounded-2xl bg-navy-900 p-2">
              <img src={logo || '/brand/mark.png'} alt="" className="max-h-full max-w-full object-contain" />
            </div>
            <div className="flex flex-wrap gap-2">
              <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden onChange={uploadLogo} />
              <Button size="sm" icon={Upload} loading={busy} onClick={() => fileRef.current?.click()}>{T('Upload logo', 'ផ្ទុក logo')}</Button>
              {logo && <Button size="sm" variant="outline" icon={RotateCcw} onClick={removeLogo}>{T('Use default', 'ប្រើលំនាំដើម')}</Button>}
            </div>
          </div>
          <p className="mt-2 text-xs text-slate-400">{T('PNG, JPG, WebP or SVG (max 2 MB). A square logo on a transparent background looks best.', 'PNG, JPG, WebP ឬ SVG (អតិបរមា ២MB)។ រូបការេផ្ទៃថ្លា ស្អាតបំផុត។')}</p>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <ColorField label={T('Accent colour', 'ពណ៌សំខាន់')} value={accent} onChange={setAccent} />
          <ColorField label={T('Dark colour (sidebar & footer)', 'ពណ៌ខ្មៅ (sidebar និង footer)')} value={dark} onChange={setDark} />
        </div>

        <div>
          <div className="mb-2 flex items-center gap-1.5 text-sm font-extrabold text-navy-800"><Sparkles className="size-4 text-amber-500" />{T('Quick themes', 'ឈុតពណ៌រហ័ស')}</div>
          <div className="flex flex-wrap gap-2">
            {PRESETS.map(([a, d]) => (
              <button key={a} type="button" onClick={() => { setAccent(a); setDark(d); }}
                className={cx('flex items-center gap-1 rounded-full border p-1 pr-2.5 transition hover:border-slate-300', accent.toLowerCase() === a ? 'border-navy-800 ring-2 ring-navy-800/15' : 'border-slate-200')}>
                <span className="size-6 rounded-full ring-1 ring-black/5" style={{ background: a }} />
                <span className="size-3.5 rounded-full ring-1 ring-black/5" style={{ background: d }} />
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={T('Font', 'ពុម្ពអក្សរ (Font)')}>
            <Select value={font} onChange={(e) => setFont(e.target.value)}
              options={Object.entries(FONT_LABELS).map(([k, v]) => ({ value: k, label: km ? v.km : v.en }))} />
            <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-base text-navy-800">
              {T('The quick brown fox — 1234', 'អក្សរខ្មែរ គំរូ ១២៣៤ ABC')}
            </div>
          </Field>
          <Field label={T('Animations', 'ចលនា (Animations)')}>
            <Select value={motion} onChange={(e) => setMotion(e.target.value)} options={[{ value: 'on', label: T('On', 'បើក') }, { value: 'off', label: T('Off (calm, faster)', 'បិទ (ស្ងប់, លឿន)') }]} />
          </Field>
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <Button variant="ghost" icon={RotateCcw} onClick={reset}>{T('Reset colours', 'ពណ៌ដើម')}</Button>
          <Button icon={Save} loading={busy} onClick={save}>{T('Save', 'រក្សាទុក')}</Button>
        </div>
      </div>
    </Card>
  );
}

function Rates() {
  const { can, reload } = useAuth();
  const { lang } = useI18n();
  const km = lang === 'km';
  const toast = useToast();
  const list = useAsync(() => api.get('/settings/exchange-rates'), []);
  const [f, setF] = useState({ rate_date: todayKH(), usd_to_khr: '', source: 'National Bank of Cambodia' });
  const add = async () => {
    try { await api.post('/settings/exchange-rates', { ...f, usd_to_khr: Number(f.usd_to_khr) }); toast.success('Rate saved'); setF((s) => ({ ...s, usd_to_khr: '' })); list.reload(); reload(); }
    catch (e) { toast.error(e); }
  };
  return (
    <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
      {can('exchange', 'edit') && (
        <Card title={km ? 'កំណត់អត្រាថ្មី' : 'Set a new rate'} icon={ArrowLeftRight} className="h-fit">
          <div className="space-y-3">
            <Field label={km ? 'កាលបរិច្ឆេទ' : 'Date'}><Input type="date" value={f.rate_date} onChange={(e) => setF((s) => ({ ...s, rate_date: e.target.value }))} /></Field>
            <Field label="1 USD = ? KHR" required><Input type="number" min="1000" max="10000" value={f.usd_to_khr} onChange={(e) => setF((s) => ({ ...s, usd_to_khr: e.target.value }))} placeholder="4050" /></Field>
            <Field label={km ? 'ប្រភព' : 'Source'}><Input value={f.source} onChange={(e) => setF((s) => ({ ...s, source: e.target.value }))} /></Field>
            <Button className="w-full" icon={Plus} disabled={!f.usd_to_khr} onClick={add}>{km ? 'រក្សាទុក' : 'Save rate'}</Button>
            <p className="text-[11px] text-slate-400">{km ? 'ប្រតិបត្តិការចាស់រក្សាអត្រាដែលបានប្រើពេលនោះ' : 'Each transaction keeps the rate it was recorded with; changing the rate never rewrites history.'}</p>
          </div>
        </Card>
      )}
      <Card padded={false}>
        {list.loading ? <div className="p-5"><Loading /></div> : <SimpleTable rows={list.data?.rows} columns={[
          { key: 'rate_date', label: km ? 'កាលបរិច្ឆេទ' : 'Date', render: (r) => date(r.rate_date, lang) },
          { key: 'usd_to_khr', label: '1 USD', align: 'right', render: (r) => <b>{Number(r.usd_to_khr).toLocaleString()} ៛</b> },
          { key: 'source', label: km ? 'ប្រភព' : 'Source' }, { key: 'set_by_name', label: km ? 'កំណត់ដោយ' : 'Set by', render: (r) => r.set_by_name || 'System' },
          { key: 'created_at', label: km ? 'ពេលវេលា' : 'Recorded', render: (r) => <span className="text-xs text-slate-500">{dateTime(r.created_at, lang)}</span> },
        ]} />}
      </Card>
    </div>
  );
}

function Positions() {
  const { can, lookups, refreshLookups } = useAuth();
  const { lang } = useI18n();
  const km = lang === 'km';
  const toast = useToast();
  const [f, setF] = useState({ name_en: '', name_km: '', department: '' });
  const add = async () => {
    try { await api.post('/lookups/positions', f); toast.success('Position added'); setF({ name_en: '', name_km: '', department: f.department }); refreshLookups(); }
    catch (e) { toast.error(e); }
  };
  return (
    <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
      {can('employees', 'edit') && (
        <Card title={km ? 'បន្ថែមតួនាទី' : 'Add position'} icon={Plus} className="h-fit">
          <div className="space-y-3">
            <Field label="Name (English)" required><Input value={f.name_en} onChange={(e) => setF((s) => ({ ...s, name_en: e.target.value }))} /></Field>
            <Field label="ឈ្មោះ (ខ្មែរ)"><Input value={f.name_km} onChange={(e) => setF((s) => ({ ...s, name_km: e.target.value }))} /></Field>
            <Field label={km ? 'ផ្នែក' : 'Department'} required><Input list="depts" value={f.department} onChange={(e) => setF((s) => ({ ...s, department: e.target.value }))} />
              <datalist id="depts">{[...new Set((lookups?.positions || []).map((p) => p.department))].map((d) => <option key={d} value={d} />)}</datalist></Field>
            <Button className="w-full" disabled={!f.name_en || !f.department} onClick={add}>{km ? 'បន្ថែម' : 'Add'}</Button>
          </div>
        </Card>
      )}
      <Card padded={false}>
        <SimpleTable rows={lookups?.positions} columns={[{ key: 'department', label: km ? 'ផ្នែក' : 'Department', render: (r) => <span className="text-xs font-semibold text-slate-500">{r.department}</span> },
          { key: 'name_en', label: 'Position' }, { key: 'name_km', label: 'តួនាទី' }]} />
      </Card>
    </div>
  );
}

/** Settings → Types & categories: every list that groups records (customer type, and any list added later). */
function TypesTab({ km }) {
  const [open, setOpen] = useState(false);
  const q = useAsync(() => api.get('/types'), [open]);
  return (
    <Card title={km ? 'ប្រភេទ និងចំណាត់ថ្នាក់' : 'Types & categories'} icon={Tags}
      action={<Button size="sm" icon={Tags} onClick={() => setOpen(true)}>{km ? 'គ្រប់គ្រង' : 'Manage'}</Button>}>
      <p className="mb-4 text-sm text-slate-500">{km ? 'បង្កើតរបៀបចាត់ក្រុមថ្មីបានដោយមិនចាំបាច់សរសេរកូដ៖ បញ្ជីនីមួយៗក្លាយជាប្រអប់ជ្រើសក្នុងទម្រង់ ហើយមានការរាប់ចំនួនដោយខ្លួនឯង។'
        : 'Add new ways of grouping without code: each list becomes a drop-down on the form and gets its own count by itself.'}</p>
      {q.data ? (
        <div className="grid gap-3 md:grid-cols-2">
          {q.data.lists.map((l) => (
            <div key={l.list_key} className="rounded-xl border border-slate-200 p-3">
              <div className="mb-2 text-sm font-bold text-navy-800">{km ? l.name_km || l.name_en : l.name_en} <span className="text-xs font-medium text-slate-400">· {km ? q.data.targets[l.applies_to]?.km : q.data.targets[l.applies_to]?.en}</span></div>
              <div className="flex flex-wrap gap-1.5">
                {l.items.filter((i) => i.active === 'Y').map((i) => <span key={i.id} className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold tint" style={{ '--c': i.color }}><span className="size-1.5 rounded-full" style={{ background: i.color }} />{km ? i.name_km || i.name_en : i.name_en} · {i.used}</span>)}
              </div>
            </div>
          ))}
        </div>
      ) : <Loading />}
      <TypeManager open={open} onClose={() => setOpen(false)} />
    </Card>
  );
}
