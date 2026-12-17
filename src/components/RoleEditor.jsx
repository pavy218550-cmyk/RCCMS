import { Fragment, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  LayoutDashboard, Users, FileText, CalendarCheck, Clock4, HandCoins, Wallet, Construction, Truck, Fuel, Wrench, Receipt, TrendingUp,
  BarChart3, ScanLine, ShieldCheck, Settings, ScrollText, ArrowLeftRight, Plus, Lock, Pencil, Trash2, RotateCcw, Save, Undo2, Globe2,
  FolderKanban, AlertTriangle, ClipboardSignature, Boxes, Building2, Check, UserRound, Info, Palmtree, UsersRound, ClipboardList, ShieldAlert, Megaphone,
} from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { MODULE_INFO } from '../../shared/modules.js';
import { Button, Card, ConfirmDialog, ErrorBox, Field, Input, Loading, Modal, Select, Textarea, cx, useToast } from './ui.jsx';

// ---------- vocabulary (EN, KM) ----------
const MOD = {
  dashboard: [LayoutDashboard, 'Dashboard', 'ផ្ទាំងគ្រប់គ្រង', 'Company KPIs and charts', 'តួលេខ និងក្រាហ្វសង្ខេបរបស់ក្រុមហ៊ុន'],
  employees: [Users, 'Employees', 'បុគ្គលិក', 'Employee records and profiles', 'ព័ត៌មាន និងប្រវត្តិរូបបុគ្គលិក'],
  customers: [Building2, 'Customers', 'អតិថិជន', 'Project owners and clients, by type', 'ម្ចាស់គម្រោង និងអតិថិជន តាមប្រភេទ'],
  recruitment: [ClipboardSignature, 'Job applications', 'ពាក្យស្នើសុំការងារ', 'Applicants, interviews, hiring', 'បេក្ខជន ការសម្ភាសន៍ និងការជ្រើសរើស'],
  documents: [FileText, 'Documents', 'ឯកសារ', 'ID cards, contracts, licenses', 'អត្តសញ្ញាណប័ណ្ណ កិច្ចសន្យា ប័ណ្ណបើកបរ'],
  attendance: [CalendarCheck, 'Attendance', 'វត្តមាន', 'Daily check-in / check-out', 'ការចូល-ចេញធ្វើការប្រចាំថ្ងៃ'],
  workorders: [ClipboardList, 'Work orders', 'ការងារចាត់ឱ្យក្រុម', 'Jobs given to crews and their progress', 'ការងារចាត់ឱ្យក្រុម និងវឌ្ឍនភាព'],
  safety: [ShieldAlert, 'Site safety', 'សុវត្ថិភាពការដ្ឋាន', 'Accidents, near misses, investigations', 'គ្រោះថ្នាក់ ហេតុការណ៍ជិតកើត និងការស៊ើបអង្កេត'],
  announcements: [Megaphone, 'Notice board', 'សេចក្តីជូនដំណឹង', 'Post notices for staff or one site', 'ផ្សាយសេចក្តីជូនដំណឹងដល់បុគ្គលិក ឬការដ្ឋានមួយ'],
  crews: [UsersRound, 'Work crews', 'ក្រុមការងារ', 'Crews, foremen, crew payouts', 'ក្រុម មេការ និងការបើកលុយឱ្យក្រុម'],
  leave: [Palmtree, 'Leave requests', 'សុំច្បាប់', 'Annual, sick and special leave', 'ច្បាប់ប្រចាំឆ្នាំ ច្បាប់ឈឺ និងច្បាប់ពិសេស'],
  overtime: [Clock4, 'Overtime', 'ម៉ោងបន្ថែម', 'Overtime requests', 'សំណើម៉ោងបន្ថែម'],
  loans: [HandCoins, 'Loans', 'ប្រាក់ខ្ចី', 'Employee loans and advances', 'ប្រាក់ខ្ចី និងបុរេប្រទាន'],
  payroll: [Wallet, 'Payroll', 'ប្រាក់ខែ', 'Monthly payroll workflow', 'ដំណើរការបើកប្រាក់ខែប្រចាំខែ'],
  projects: [Construction, 'Projects & map', 'គម្រោង និងផែនទី', 'Projects, road alignment, work sites', 'គម្រោង ខ្សែផ្លូវ និងទីតាំងការងារ'],
  vehicles: [Truck, 'Vehicles & equipment', 'យានយន្ត និងគ្រឿងចក្រ', 'Fleet register', 'បញ្ជីគ្រឿងចក្រ'],
  fuel: [Fuel, 'Fuel', 'ប្រេងឥន្ធនៈ', 'Fuel log', 'កំណត់ត្រាចាក់ប្រេង'],
  maintenance: [Wrench, 'Maintenance', 'ថែទាំ', 'Service and repairs', 'ការថែទាំ និងជួសជុល'],
  expenses: [Receipt, 'Expenses', 'ចំណាយ', 'Company and project expenses', 'ចំណាយក្រុមហ៊ុន និងគម្រោង'],
  income: [TrendingUp, 'Income', 'ចំណូល', 'Client payments', 'ការទូទាត់ពីម្ចាស់គម្រោង'],
  reports: [BarChart3, 'Reports', 'របាយការណ៍', 'All reports', 'របាយការណ៍ទាំងអស់'],
  scanner: [ScanLine, 'Document scanner (OCR)', 'ស្កេនឯកសារ (OCR)', 'Scan receipts and IDs', 'ស្កេនវិក្កយបត្រ និងអត្តសញ្ញាណប័ណ្ណ'],
  users: [ShieldCheck, 'Users & roles', 'អ្នកប្រើ និងតួនាទី', 'Logins and permissions', 'គណនីចូលប្រព័ន្ធ និងសិទ្ធិ'],
  settings: [Settings, 'Settings', 'ការកំណត់', 'Company, rates, positions', 'ក្រុមហ៊ុន អត្រា តួនាទី'],
  exchange: [ArrowLeftRight, 'Exchange rate', 'អត្រាប្តូរប្រាក់', 'USD ↔ KHR rate', 'អត្រា USD ↔ KHR'],
  audit: [ScrollText, 'Audit logs', 'កំណត់ត្រាសវនកម្ម', 'Who did what and when', 'នរណាធ្វើអ្វី និងពេលណា'],
};
const GROUPS = [
  ['main', 'General', 'ទូទៅ', ['dashboard']],
  ['hr', 'People', 'ធនធានមនុស្ស', ['employees', 'recruitment', 'documents', 'attendance', 'crews', 'leave', 'overtime', 'loans', 'payroll']],
  ['ops', 'Operations', 'ប្រតិបត្តិការ', ['projects', 'customers', 'workorders', 'safety', 'vehicles', 'fuel', 'maintenance']],
  ['fin', 'Finance', 'ហិរញ្ញវត្ថុ', ['expenses', 'income', 'reports', 'exchange']],
  ['sys', 'System', 'ប្រព័ន្ធ', ['scanner', 'announcements', 'users', 'settings', 'audit']],
];
// Any module the server knows that is not in a group above (a future module) is shown under "Other" by itself.
const groupsFor = (modules) => {
  const placed = new Set(GROUPS.flatMap((g) => g[3]));
  const extra = Object.keys(modules || {}).filter((m) => !placed.has(m));
  return extra.length ? [...GROUPS, ['other', 'Other', 'ផ្សេងៗ', extra]] : GROUPS;
};
const ACT = {
  view: ['View', 'មើល'], edit: ['Create & edit', 'បង្កើត / កែ'], approve: ['Approve', 'អនុម័ត'], export: ['Export', 'នាំចេញ'],
  salary: ['See salaries', 'មើលប្រាក់ខែ'], review: ['Accounting review', 'ពិនិត្យគណនេយ្យ'], pay: ['Mark as paid', 'បញ្ជាក់បានបង់'],
  cancel: ['Cancel', 'លុបចោល'], map: ['Edit map & sites', 'កែផែនទី/ទីតាំង'], roles: ['Manage roles', 'គ្រប់គ្រងតួនាទី'], restricted: ['Open restricted', 'បើកឯកសារកម្រិតខ្ពស់'],
};
// Extra explanation for actions whose meaning depends on the module.
const HINT = {
  'crews.approve': ['Approve or reject crew payouts. Nobody can approve a payout they asked for, and a foreman never approves their own crew\'s payout.', 'អនុម័ត ឬបដិសេធការបើកលុយឱ្យក្រុម។ អ្នកស្នើមិនអាចអនុម័តខ្លួនឯង ហើយមេការមិនអាចអនុម័តលុយក្រុមខ្លួនឯងទេ។'],
  'crews.edit': ['Create crews, choose the foreman and members. Foremen run their own crew without this.', 'បង្កើតក្រុម ជ្រើសមេការ និងកូនក្រុម។ មេការគ្រប់គ្រងក្រុមខ្លួនឯងបាន ដោយមិនចាំបាច់មានសិទ្ធិនេះ។'],
  'safety.view': ['See every incident report. Anyone can report an incident and see the ones they reported, without this.', 'មើលរបាយការណ៍គ្រោះថ្នាក់ទាំងអស់។ អ្នកណាក៏អាចរាយការណ៍ និងមើលរបាយការណ៍ខ្លួនឯងបាន ដោយគ្មានសិទ្ធិនេះ។'],
  'workorders.edit': ['Give jobs to crews, close or cancel them. Foremen update progress on their own crew’s jobs without this.', 'ចាត់ការងារឱ្យក្រុម បិទ ឬលុបចោល។ មេការកែវឌ្ឍនភាពការងារក្រុមខ្លួនឯងបាន ដោយគ្មានសិទ្ធិនេះ។'],
  'documents.restricted': ['Open documents marked “Restricted”. Documents marked “Private” can only be opened by the employee they belong to.', 'បើកឯកសារដែលកំណត់ «កម្រិតខ្ពស់»។ ឯកសារ «ឯកជន» មានតែម្ចាស់ខ្លួនឯងទេដែលបើកបាន។'],
  'employees.salary': ['Salary, allowances and bank details are hidden without this.', 'បើគ្មានសិទ្ធិនេះ មិនឃើញប្រាក់ខែ ប្រាក់ឧបត្ថម្ភ និងគណនីធនាគារទេ។'],
  'payroll.edit': ['Generate the payroll and submit it for review.', 'គណនាប្រាក់ខែ និងបញ្ជូនទៅពិនិត្យ។'],
  'payroll.review': ['Accountant check after HR. The same person cannot review what they prepared.', 'គណនេយ្យករពិនិត្យបន្ទាប់ពី HR។ អ្នករៀបចំមិនអាចពិនិត្យខ្លួនឯងបានទេ។'],
  'payroll.approve': ['Final approval and locking of payroll.', 'អនុម័តចុងក្រោយ និងចាក់សោប្រាក់ខែ។'],
  'payroll.pay': ['Record that salaries were paid out.', 'កត់ត្រាថាបានបើកប្រាក់ខែរួច។'],
  'payroll.cancel': ['Cancel a payroll period (kept in history, never deleted).', 'លុបចោលប្រាក់ខែមួយខែ (នៅតែរក្សាក្នុងប្រវត្តិ មិនលុបចេញ)។'],
  'projects.map': ['Draw the road on the map and add work sites (bridges, culverts, camps…).', 'គូសខ្សែផ្លូវលើផែនទី និងបន្ថែមទីតាំងការងារ (ស្ពាន លូ ជំរុំ…)។'],
  'users.roles': ['Create roles and change what every role may do. Give only to trusted people.', 'បង្កើតតួនាទី និងកែសិទ្ធិគ្រប់តួនាទី។ ផ្តល់តែអ្នកដែលទុកចិត្ត។'],
  'users.edit': ['Create logins and reset passwords.', 'បង្កើតគណនី និងប្តូរពាក្យសម្ងាត់។'],
  'leave.approve': ['Approve or reject leave; approved days are written into attendance.', 'អនុម័ត ឬបដិសេធច្បាប់ — ថ្ងៃដែលអនុម័តត្រូវកត់ក្នុងវត្តមាន។'],
  'audit.view': ['See the full history of changes in the system.', 'មើលប្រវត្តិការកែប្រែទាំងអស់ក្នុងប្រព័ន្ធ។'],
};
const SENSITIVE = new Set(['payroll.approve', 'payroll.pay', 'payroll.cancel', 'users.edit', 'users.roles', 'settings.edit', 'employees.salary', 'expenses.approve', 'audit.view']);
const COLORS = ['#172b4d', '#2563eb', '#0891b2', '#16a34a', '#f59e0b', '#ea580c', '#dc2626', '#9333ea', '#64748b'];

const sameSet = (a, b) => a.size === b.size && [...a].every((x) => b.has(x));

export default function RoleEditor({ data, reload }) {
  const { user: me, can } = useAuth();
  const { lang } = useI18n();
  const km = lang === 'km';
  const L = (pair) => (km ? pair[1] : pair[0]);
  const toast = useToast();
  const [sel, setSel] = useState(null);
  const [draft, setDraft] = useState(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [roleForm, setRoleForm] = useState(null);
  const [del, setDel] = useState(null);
  const [view, setView] = useState('matrix');
  const manage = can('users', 'roles');

  const roles = useMemo(() => data?.roles || [], [data]);
  const role = roles.find((r) => r.code === sel) || roles[0];
  const saved = useMemo(() => new Set(role ? data.matrix[role.code] || [] : []), [role, data]);
  useEffect(() => { setDraft(new Set(saved)); setError(null); }, [saved]);
  const [mdraft, setMdraft] = useState({});
  useEffect(() => { if (data) setMdraft(Object.fromEntries(data.roles.map((r) => [r.code, new Set(data.matrix[r.code] || [])]))); }, [data]);

  if (!data) return <Loading />;
  const locked = role.code === 'SUPER_ADMIN';
  const ownRole = role.code === me.role;
  const readOnly = !manage || locked || ownRole;
  // Nobody can change Super Admin or their own role, and only a Super Admin may hand out permissions they do not hold themselves.
  const editable = (code, k) => manage && code !== 'SUPER_ADMIN' && code !== me.role && (me.role === 'SUPER_ADMIN' || can(...k.split('.')));
  const mDirty = roles.filter((r) => r.code !== 'SUPER_ADMIN' && mdraft[r.code] && !sameSet(mdraft[r.code], new Set(data.matrix[r.code] || [])));
  const dirty = view === 'matrix' ? mDirty.length > 0 : !sameSet(draft, saved);
  const def = data.defaults?.[role.code];
  const name = (r) => (km ? r.name_km || r.name_en : r.name_en || r.name_km);
  const desc = (r) => (km ? r.description_km || r.description_en : r.description_en || r.description_km);

  const toggle = (mod, act) => {
    if (readOnly || !editable(role.code, `${mod}.${act}`)) return;
    setDraft((d) => {
      const n = new Set(d); const k = `${mod}.${act}`;
      if (n.has(k)) {
        n.delete(k);
        if (act === 'view') for (const a of data.modules[mod]) n.delete(`${mod}.${a}`); // no view → nothing else
      } else { n.add(k); n.add(`${mod}.view`); }
      return n;
    });
  };
  const setModule = (mod, on) => {
    if (readOnly) return;
    setDraft((d) => { const n = new Set(d); for (const a of data.modules[mod]) { if (!editable(role.code, `${mod}.${a}`)) continue; on ? n.add(`${mod}.${a}`) : n.delete(`${mod}.${a}`); } return n; });
  };
  const save = async () => {
    setBusy(true); setError(null);
    try {
      if (view === 'matrix') {
        for (const r of mDirty) await api.put(`/users/roles/${r.code}/permissions`, { keys: [...mdraft[r.code]] });
        toast.success(km ? `បានរក្សាទុកសិទ្ធិ ${mDirty.length} តួនាទី — មានប្រសិទ្ធភាពភ្លាមៗ` : `Saved ${mDirty.length} role(s) — effective immediately`);
        await reload(); return;
      }
      await api.put(`/users/roles/${role.code}/permissions`, { keys: [...draft] });
      toast.success(km ? 'បានរក្សាទុកសិទ្ធិ — មានប្រសិទ្ធភាពភ្លាមៗ' : 'Permissions saved — effective immediately');
      await reload();
    } catch (e) { setError(e); } finally { setBusy(false); }
  };
  const total = Object.values(data.modules).reduce((s, a) => s + a.length, 0);

  const tabBar = (
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex rounded-xl bg-slate-100 p-1 text-sm font-semibold">
        {[['matrix', km ? 'តារាងគ្រីសសិទ្ធិ (គ្រប់តួនាទី)' : 'Tick grid (all roles)'], ['edit', km ? 'កែតាមតួនាទីមួយៗ' : 'One role in detail']].map(([v, l]) => (
          <button key={v} onClick={() => setView(v)} className={cx('rounded-lg px-3 py-1.5 transition', view === v ? 'bg-white text-navy-800 shadow-sm' : 'text-slate-500')}>{l}</button>
        ))}
      </div>
      {manage && view === 'matrix' && <Button size="sm" icon={Plus} className="ml-auto" onClick={() => setRoleForm({ isNew: true, code: '', name_en: '', name_km: '', description_en: '', description_km: '', color: '#0891b2', data_scope: 'ALL', copy_from: 'EMPLOYEE' })}>{km ? 'តួនាទីថ្មី' : 'New role'}</Button>}
    </div>
  );

  return (
    <div className="space-y-4">
    {tabBar}
    {view === 'matrix' ? (<>{error && <ErrorBox error={error} />}<Matrix data={data} km={km} name={name} total={total} mdraft={mdraft} setMdraft={setMdraft} editable={editable} L={L} /></>) : (
    <div className="grid gap-4 xl:grid-cols-[320px_1fr]">
      {/* ---------- role list ---------- */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <div className="text-xs font-bold uppercase tracking-wide text-slate-500">{km ? 'តួនាទី' : 'Roles'} · {roles.length}</div>
          {manage && <Button size="sm" icon={Plus} onClick={() => setRoleForm({ isNew: true, code: '', name_en: '', name_km: '', description_en: '', description_km: '', color: '#0891b2', data_scope: 'ALL', copy_from: 'EMPLOYEE' })}>{km ? 'តួនាទីថ្មី' : 'New role'}</Button>}
        </div>
        {roles.map((r, i) => {
          const active = r.code === role.code;
          const n = r.code === 'SUPER_ADMIN' ? total : (data.matrix[r.code] || []).length;
          return (
            <motion.button key={r.code} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.03 }}
              onClick={() => { if (dirty && !window.confirm(km ? 'បោះបង់ការកែប្រែដែលមិនទាន់រក្សាទុក?' : 'Discard unsaved changes?')) return; setSel(r.code); setView('edit'); }}
              className={cx('focus-ring relative w-full overflow-hidden rounded-2xl border bg-white p-3.5 text-left transition',
                active ? 'border-transparent shadow-lg ring-2' : 'border-slate-200 hover:border-slate-300 hover:shadow-sm')}
              style={active ? { '--tw-ring-color': r.color || '#f59e0b' } : undefined}>
              <span className="absolute inset-y-0 left-0 w-1" style={{ background: r.color || '#94a3b8' }} />
              <div className="flex items-start gap-3 pl-1">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl text-white shadow-sm" style={{ background: r.color || '#64748b' }}>
                  {r.code === 'SUPER_ADMIN' ? <Lock className="size-[18px]" /> : <ShieldCheck className="size-[18px]" />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-bold text-navy-800">{name(r)}</span>
                    {r.is_system !== 'Y' && <span className="rounded bg-cyan-50 px-1.5 text-[10px] font-bold text-cyan-700">{km ? 'ផ្ទាល់ខ្លួន' : 'CUSTOM'}</span>}
                  </div>
                  <div className="mt-0.5 line-clamp-2 text-xs text-slate-500">{desc(r) || r.code}</div>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-600"><UserRound className="size-3" />{r.user_count}</span>
                    <span className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold', r.data_scope === 'OWN_PROJECTS' ? 'bg-amber-50 text-amber-700' : 'bg-green-50 text-green-700')}>
                      {r.data_scope === 'OWN_PROJECTS' ? <FolderKanban className="size-3" /> : <Globe2 className="size-3" />}
                      {r.data_scope === 'OWN_PROJECTS' ? (km ? 'គម្រោងខ្លួន' : 'Own projects') : (km ? 'ទាំងអស់' : 'All data')}
                    </span>
                    <span className="ml-auto font-semibold text-slate-400">{n}/{total}</span>
                  </div>
                </div>
              </div>
            </motion.button>
          );
        })}
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white/60 p-3.5 text-xs leading-relaxed text-slate-500">
          <Info className="mb-1 size-4 text-blue-500" />
          {km ? 'សិទ្ធិទាំងអស់ត្រូវបានត្រួតពិនិត្យនៅលើម៉ាស៊ីនមេ (Server) គ្រប់សំណើ — មិនមែនគ្រាន់តែលាក់ប៊ូតុងទេ។ ការផ្លាស់ប្តូរមានប្រសិទ្ធភាពភ្លាមៗ ហើយត្រូវកត់ត្រាក្នុងសវនកម្ម។'
            : 'Every permission is checked by the server on every request — not just by hiding buttons. Changes take effect immediately and are written to the audit log.'}
        </div>
      </div>

      {/* ---------- editor ---------- */}
      <div className="min-w-0 space-y-4">
        <Card padded={false} className="overflow-hidden">
          <div className="relative p-5" style={{ background: `linear-gradient(120deg, ${role.color || '#172b4d'}18, transparent 60%)` }}>
            <div className="flex flex-wrap items-start gap-4">
              <span className="grid size-14 place-items-center rounded-2xl text-white shadow-lg" style={{ background: role.color || '#172b4d' }}>
                {locked ? <Lock className="size-6" /> : <ShieldCheck className="size-6" />}
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="text-xl font-extrabold text-navy-800">{name(role)}</h2>
                <div className="text-xs font-mono text-slate-400">{role.code}</div>
                <p className="mt-1 max-w-2xl text-sm text-slate-600">{desc(role)}</p>
              </div>
              <div className="flex gap-2">
                {manage && <Button variant="outline" size="sm" icon={Pencil} onClick={() => setRoleForm({ ...role, description_en: role.description_en || '', description_km: role.description_km || '' })}>{km ? 'ព័ត៌មានតួនាទី' : 'Role details'}</Button>}
                {manage && role.is_system !== 'Y' && <Button variant="outline" size="sm" icon={Trash2} className="!text-red-600" disabled={role.user_count > 0}
                  title={role.user_count > 0 ? (km ? 'ផ្លាស់អ្នកប្រើទៅតួនាទីផ្សេងសិន' : 'Move its users to another role first') : ''} onClick={() => setDel(role)} />}
              </div>
            </div>
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              <ScopeCard active={role.data_scope !== 'OWN_PROJECTS'} icon={Globe2} km={km}
                title={km ? 'មើលទិន្នន័យទាំងអស់' : 'All company data'}
                text={km ? 'ឃើញទិន្នន័យគ្រប់គម្រោង តាមសិទ្ធិដែលបានផ្តល់។' : 'Sees records of every project, within the permissions below.'} />
              <ScopeCard active={role.data_scope === 'OWN_PROJECTS'} icon={FolderKanban} km={km}
                title={km ? 'តែគម្រោងរបស់ខ្លួន' : 'Own projects only'}
                text={km ? 'ឃើញតែគម្រោងដែលខ្លួនជាប្រធាន ឬត្រូវបានចាត់តាំង (វត្តមាន ប្រេង ចំណាយ…)។' : 'Only projects they manage or are assigned to (attendance, fuel, expenses…).'} />
            </div>
          </div>
          {(locked || ownRole || !manage) && (
            <div className="flex items-center gap-2 border-t border-amber-200 bg-amber-50 px-5 py-2.5 text-xs font-medium text-amber-800">
              <Lock className="size-3.5 shrink-0" />
              {locked ? (km ? 'អ្នកគ្រប់គ្រងជាន់ខ្ពស់មានសិទ្ធិពេញលេញជានិច្ច ហើយមិនអាចកាត់បន្ថយបានទេ — ដើម្បីការពារកុំឲ្យចាក់សោប្រព័ន្ធខ្លួនឯង។' : 'Super Admin always has every permission and cannot be restricted, so nobody can lock the company out.')
                : ownRole ? (km ? 'អ្នកមិនអាចកែសិទ្ធិតួនាទីរបស់ខ្លួនឯងបានទេ។' : 'You cannot change the permissions of your own role.')
                  : (km ? 'អ្នកអាចមើលបាន ប៉ុន្តែមិនអាចកែបានទេ (ត្រូវការសិទ្ធិ “គ្រប់គ្រងតួនាទី”)។' : 'Read-only: changing permissions needs the “Manage roles” permission.')}
            </div>
          )}
        </Card>

        <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-slate-500">{draft.size}/{total} {km ? 'សិទ្ធិ' : 'permissions'}</span>
          {!readOnly && def && !sameSet(draft, new Set(def)) && (
            <Button size="sm" variant="ghost" icon={RotateCcw} className="ml-auto" onClick={() => setDraft(new Set(def))}>{km ? 'កំណត់តាមលំនាំដើម' : 'Reset to default'}</Button>
          )}
        </div>

        {error && <ErrorBox error={error} />}

        {(
          <div className="space-y-4">
            {groupsFor(data.modules).map(([g, en, kh, mods]) => (
              <Card key={g} padded={false}>
                <div className="border-b border-slate-100 px-5 py-2.5 text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">{km ? kh : en}</div>
                <div className="divide-y divide-slate-100">
                  {mods.filter((m) => data.modules[m]).map((m) => {
                    const [Icon, mEn, mKm, dEn, dKm] = MOD[m] || [Boxes, MODULE_INFO[m]?.en || m, MODULE_INFO[m]?.km || m, '', ''];
                    const acts = data.modules[m];
                    const on = acts.filter((a) => (locked || draft.has(`${m}.${a}`)));
                    const all = on.length === acts.length;
                    return (
                      <div key={m} className="flex flex-col gap-3 px-5 py-3.5 lg:flex-row lg:items-center">
                        <div className="flex min-w-0 items-center gap-3 lg:w-64 lg:shrink-0">
                          <span className={cx('grid size-9 shrink-0 place-items-center rounded-xl transition', on.length ? 'bg-navy-800 text-brand' : 'bg-slate-100 text-slate-400')}><Icon className="size-[18px]" /></span>
                          <div className="min-w-0">
                            <div className="truncate text-sm font-bold text-navy-800">{km ? mKm : mEn}</div>
                            <div className="truncate text-xs text-slate-500">{km ? dKm : dEn}</div>
                          </div>
                        </div>
                        <div className="flex flex-1 flex-wrap items-center gap-1.5">
                          {acts.map((a) => {
                            const k = `${m}.${a}`; const checked = locked || draft.has(k);
                            const changed = !locked && draft.has(k) !== saved.has(k);
                            const hint = HINT[k];
                            return (
                              <button key={a} type="button" disabled={readOnly || !editable(role.code, k)} onClick={() => toggle(m, a)} aria-pressed={checked}
                                title={hint ? L(hint) : undefined}
                                className={cx('focus-ring group relative inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition',
                                  checked ? (SENSITIVE.has(k) ? 'border-amber-300 bg-amber-50 text-amber-800' : 'border-green-300 bg-green-50 text-green-800')
                                    : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300',
                                  readOnly ? 'cursor-default' : 'active:scale-95', changed && 'ring-2 ring-blue-400/60')}>
                                <span className={cx('grid size-4 place-items-center rounded transition', checked ? (SENSITIVE.has(k) ? 'bg-amber-500 text-white' : 'bg-green-600 text-white') : 'border border-slate-300')}>
                                  {checked && <Check className="size-3" strokeWidth={3} />}
                                </span>
                                {L(ACT[a] || [a, a])}
                                {SENSITIVE.has(k) && <AlertTriangle className="size-3 text-amber-500" />}
                              </button>
                            );
                          })}
                        </div>
                        {!readOnly && acts.length > 1 && (
                          <button onClick={() => setModule(m, !all)} className="self-start text-xs font-semibold text-blue-600 hover:underline lg:self-center">
                            {all ? (km ? 'ដកទាំងអស់' : 'None') : (km ? 'ទាំងអស់' : 'All')}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </Card>
            ))}
            <div className="flex flex-wrap gap-4 px-1 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded bg-green-600" />{km ? 'បានផ្តល់សិទ្ធិ' : 'Granted'}</span>
              <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded bg-amber-500" /><AlertTriangle className="size-3 text-amber-500" />{km ? 'សិទ្ធិរសើប — ផ្តល់ដោយប្រុងប្រយ័ត្ន' : 'Sensitive — grant with care'}</span>
              <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded ring-2 ring-blue-400/60" />{km ? 'មិនទាន់រក្សាទុក' : 'Unsaved change'}</span>
              <span>{km ? 'ការផ្តល់សិទ្ធិណាមួយ នឹងផ្តល់សិទ្ធិ “មើល” ដោយស្វ័យប្រវត្តិ។' : 'Granting any action also grants “View”.'}</span>
            </div>
          </div>
        )}
      </div>

    </div>
    )}

      {/* ---------- sticky save bar ---------- */}
      <AnimatePresence>
        {dirty && (view === 'matrix' || !readOnly) && (
          <motion.div initial={{ y: 80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 80, opacity: 0 }}
            className="fixed inset-x-3 bottom-4 z-40 mx-auto flex max-w-xl items-center gap-3 rounded-2xl bg-navy-800 px-4 py-3 text-white shadow-2xl lg:left-[276px]">
            <span className="size-2.5 animate-pulse rounded-full bg-brand" />
            <span className="flex-1 text-sm">{view === 'matrix' ? (km ? `មានការកែប្រែ ${mDirty.length} តួនាទី៖ ${mDirty.map(name).join(', ')}` : `Unsaved changes to ${mDirty.length} role(s): ${mDirty.map(name).join(', ')}`) : (km ? `មានការកែប្រែសិទ្ធិ “${name(role)}”` : `Unsaved changes to “${name(role)}”`)}</span>
            <Button size="sm" variant="ghost" icon={Undo2} className="!text-slate-200 hover:!bg-white/10" onClick={() => (view === 'matrix' ? setMdraft(Object.fromEntries(data.roles.map((r) => [r.code, new Set(data.matrix[r.code] || [])]))) : setDraft(new Set(saved)))}>{km ? 'បោះបង់' : 'Discard'}</Button>
            <Button size="sm" icon={Save} loading={busy} onClick={save}>{km ? 'រក្សាទុក' : 'Save'}</Button>
          </motion.div>
        )}
      </AnimatePresence>

      <RoleForm form={roleForm} setForm={setRoleForm} roles={roles} km={km} name={name}
        onSaved={async (code) => { await reload(); if (code) setSel(code); }} />
      <ConfirmDialog open={!!del} onClose={() => setDel(null)} tone="danger" title={km ? 'លុបតួនាទី' : 'Delete role'}
        message={km ? `លុបតួនាទី “${del && name(del)}”? សកម្មភាពនេះត្រូវកត់ត្រាក្នុងសវនកម្ម។` : `Delete the role “${del && name(del)}”? This is recorded in the audit log.`}
        onConfirm={async () => { await api.del(`/users/roles/${del.code}`); toast.success(km ? 'បានលុប' : 'Deleted'); setSel(null); await reload(); }} />
    </div>
  );
}

function ScopeCard({ active, icon: Icon, title, text }) {
  return (
    <div className={cx('flex gap-3 rounded-xl border p-3 transition', active ? 'border-navy-800 bg-white shadow-sm' : 'border-slate-200 bg-white/50 opacity-60')}>
      <Icon className={cx('mt-0.5 size-5 shrink-0', active ? 'text-brand-dark' : 'text-slate-400')} />
      <div><div className="flex items-center gap-1.5 text-sm font-bold text-navy-800">{title}{active && <Check className="size-4 text-green-600" />}</div><div className="text-xs text-slate-500">{text}</div></div>
    </div>
  );
}

/** Every role side by side: tick a box to grant, untick to remove. Saved together with one button. */
function Matrix({ data, km, name, total, mdraft, setMdraft, editable, L }) {
  const toggle = (code, m, a) => {
    if (!editable(code, `${m}.${a}`)) return;
    setMdraft((all) => {
      const n = new Set(all[code]); const k = `${m}.${a}`;
      if (n.has(k)) { n.delete(k); if (a === 'view') for (const x of data.modules[m]) n.delete(`${m}.${x}`); }
      else { n.add(k); n.add(`${m}.view`); }
      return { ...all, [code]: n };
    });
  };
  return (
    <Card padded={false}>
      <div className="scroll-thin-light max-h-[70vh] overflow-auto">
        <table className="w-full min-w-[820px] border-separate border-spacing-0 text-sm">
          <thead className="sticky top-0 z-20">
            <tr className="text-[11px] font-bold text-slate-500">
              <th className="sticky left-0 z-10 border-b border-slate-200 bg-slate-50 px-4 py-3 text-left">{km ? 'សិទ្ធិ' : 'Permission'}</th>
              {data.roles.map((r) => (
                <th key={r.code} className="border-b border-slate-200 bg-slate-50 px-2 py-2 text-center">
                  <div className="mx-auto flex w-24 flex-col items-center gap-1">
                    <span className="grid size-7 place-items-center rounded-lg text-white shadow-sm" style={{ background: r.color || '#64748b' }}>
                      {r.code === 'SUPER_ADMIN' ? <Lock className="size-3.5" /> : <ShieldCheck className="size-3.5" />}
                    </span>
                    <span className="line-clamp-2 leading-tight text-navy-800">{name(r)}</span>
                    <span className="font-medium text-slate-400">{r.code === 'SUPER_ADMIN' ? total : mdraft[r.code]?.size ?? 0}/{total}</span>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {groupsFor(data.modules).map(([g, en, kh, mods]) => (
              <Fragment key={g}>
                <tr><td colSpan={data.roles.length + 1} className="sticky left-0 bg-navy-800/[0.04] px-4 py-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">{km ? kh : en}</td></tr>
                {mods.filter((m) => data.modules[m]).map((m) => {
                  const [Icon, mEn, mKm] = MOD[m] || [Boxes, MODULE_INFO[m]?.en || m, MODULE_INFO[m]?.km || m];
                  return data.modules[m].map((a, i) => {
                    const k = `${m}.${a}`;
                    return (
                      <tr key={k} className="group hover:bg-amber-50/40">
                        <td className={cx('sticky left-0 z-10 bg-white px-4 py-1.5 group-hover:bg-amber-50', i === 0 && 'border-t border-slate-100')}>
                          <div className="flex items-center gap-2.5">
                            {i === 0 ? <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-navy-800 text-brand"><Icon className="size-3.5" /></span> : <span className="w-7 shrink-0" />}
                            <div className="min-w-0">
                              {i === 0 && <div className="truncate text-[13px] font-bold text-navy-800">{km ? mKm : mEn}</div>}
                              <div className="flex items-center gap-1 text-xs text-slate-500" title={HINT[k] ? L(HINT[k]) : undefined}>
                                {L(ACT[a] || [a, a])}{SENSITIVE.has(k) && <AlertTriangle className="size-3 text-amber-500" />}
                              </div>
                            </div>
                          </div>
                        </td>
                        {data.roles.map((r) => {
                          const sa = r.code === 'SUPER_ADMIN';
                          const on = sa || mdraft[r.code]?.has(k);
                          const was = sa || (data.matrix[r.code] || []).includes(k);
                          const can = editable(r.code, k);
                          return (
                            <td key={r.code} className={cx('px-2 py-1.5 text-center', i === 0 && 'border-t border-slate-100')}>
                              <button type="button" role="checkbox" aria-checked={!!on} disabled={!can} onClick={() => toggle(r.code, m, a)}
                                aria-label={`${name(r)} – ${L(ACT[a] || [a, a])}`}
                                className={cx('focus-ring mx-auto grid size-7 place-items-center rounded-lg border-2 transition',
                                  on ? 'border-transparent text-white shadow-sm' : 'border-slate-300 bg-white',
                                  can ? 'hover:scale-110 active:scale-95' : 'cursor-not-allowed opacity-60',
                                  on !== was && 'ring-2 ring-blue-400 ring-offset-1')}
                                style={on ? { background: SENSITIVE.has(k) ? '#f59e0b' : (r.color || '#16a34a') } : undefined}>
                                {on && <Check className="size-4" strokeWidth={3.5} />}
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  });
                })}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-4 border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1.5"><Check className="size-3.5 text-green-600" />{km ? 'គ្រីស = ផ្តល់សិទ្ធិ · ដកគ្រីស = ដកសិទ្ធិ' : 'Tick = granted · untick = removed'}</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded bg-amber-500" />{km ? 'សិទ្ធិរសើប' : 'Sensitive'}</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded ring-2 ring-blue-400" />{km ? 'មិនទាន់រក្សាទុក' : 'Unsaved'}</span>
        <span className="inline-flex items-center gap-1.5"><Lock className="size-3" />{km ? 'ប្រអប់ព្រាលៗ = មិនអាចកែ (Super Admin, តួនាទីខ្លួនឯង ឬសិទ្ធិដែលអ្នកមិនមាន)' : 'Faded = locked (Super Admin, your own role, or a permission you do not hold)'}</span>
      </div>
    </Card>
  );
}

function RoleForm({ form, setForm, roles, km, name, onSaved }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  useEffect(() => setError(null), [form?.code, form?.isNew]);
  if (!form) return <Modal open={false} />;
  const set = (k) => (e) => setForm((s) => ({ ...s, [k]: e?.target ? e.target.value : e }));
  const sa = form.code === 'SUPER_ADMIN';
  const submit = async () => {
    setBusy(true); setError(null);
    const body = { name_en: form.name_en, name_km: form.name_km, description_en: form.description_en || null, description_km: form.description_km || null, color: form.color, data_scope: form.data_scope };
    try {
      if (form.isNew) await api.post('/users/roles', { ...body, code: form.code, copy_from: form.copy_from || null });
      else await api.put(`/users/roles/${form.code}`, body);
      toast.success(km ? 'បានរក្សាទុក' : 'Saved'); const c = form.isNew ? form.code.toUpperCase() : form.code; setForm(null); await onSaved(c);
    } catch (e) { setError(e); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={() => setForm(null)} size="md" title={form.isNew ? (km ? 'បង្កើតតួនាទីថ្មី' : 'New role') : `${km ? 'កែតួនាទី' : 'Edit role'} · ${form.code}`}
      footer={<><Button variant="outline" onClick={() => setForm(null)}>{km ? 'បោះបង់' : 'Cancel'}</Button><Button loading={busy} onClick={submit}>{km ? 'រក្សាទុក' : 'Save'}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        {error && <div className="sm:col-span-2"><ErrorBox error={error} /></div>}
        {form.isNew && <Field label={km ? 'កូដតួនាទី' : 'Role code'} required hint={km ? 'អក្សរអង់គ្លេសធំ លេខ ឬ _ ឧ. SITE_ENGINEER' : 'Capitals, digits or _, e.g. SITE_ENGINEER'} className="sm:col-span-2">
          <Input value={form.code} onChange={(e) => setForm((s) => ({ ...s, code: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '') }))} placeholder="SITE_ENGINEER" className="font-mono" /></Field>}
        <Field label={km ? 'ឈ្មោះ (អង់គ្លេស)' : 'Name (English)'} required><Input value={form.name_en} onChange={set('name_en')} placeholder="Site Engineer" /></Field>
        <Field label={km ? 'ឈ្មោះ (ខ្មែរ)' : 'Name (Khmer)'} required><Input value={form.name_km} onChange={set('name_km')} placeholder="វិស្វករការដ្ឋាន" className="font-khmer" /></Field>
        <Field label={km ? 'ការពិពណ៌នា (អង់គ្លេស)' : 'Description (English)'}><Textarea rows={2} value={form.description_en} onChange={set('description_en')} /></Field>
        <Field label={km ? 'ការពិពណ៌នា (ខ្មែរ)' : 'Description (Khmer)'}><Textarea rows={2} value={form.description_km} onChange={set('description_km')} className="font-khmer" /></Field>
        <div className="sm:col-span-2">
          <span className="mb-1.5 block text-xs font-semibold text-slate-600">{km ? 'ពណ៌' : 'Colour'}</span>
          <div className="flex flex-wrap items-center gap-2">
            {COLORS.map((c) => <button key={c} type="button" onClick={() => set('color')(c)} aria-label={c}
              className={cx('size-8 rounded-full transition', form.color === c ? 'ring-2 ring-offset-2' : 'hover:scale-110')} style={{ background: c, '--tw-ring-color': c }} />)}
            <input type="color" value={form.color || '#2563eb'} onChange={set('color')} className="size-8 cursor-pointer rounded-full border-0 bg-transparent p-0" />
          </div>
        </div>
        <div className="sm:col-span-2">
          <span className="mb-1.5 block text-xs font-semibold text-slate-600">{km ? 'វិសាលភាពទិន្នន័យ' : 'Data scope'}</span>
          <div className="grid gap-2 sm:grid-cols-2">
            {[['ALL', Globe2, km ? 'ទិន្នន័យទាំងអស់' : 'All company data', km ? 'ឃើញគ្រប់គម្រោង' : 'Every project'],
              ['OWN_PROJECTS', FolderKanban, km ? 'តែគម្រោងរបស់ខ្លួន' : 'Own projects only', km ? 'គម្រោងដែលជាប្រធាន ឬត្រូវបានចាត់តាំង' : 'Projects they manage or are assigned to']].map(([v, Icon, t, d]) => (
              <button key={v} type="button" disabled={sa && v !== 'ALL'} onClick={() => set('data_scope')(v)}
                className={cx('flex gap-3 rounded-xl border-2 p-3 text-left transition disabled:opacity-40', form.data_scope === v ? 'border-brand bg-brand-light' : 'border-slate-200 hover:border-slate-300')}>
                <Icon className="mt-0.5 size-5 shrink-0 text-navy-800" /><div><div className="text-sm font-bold text-navy-800">{t}</div><div className="text-xs text-slate-500">{d}</div></div>
              </button>
            ))}
          </div>
        </div>
        {form.isNew && <Field label={km ? 'ចម្លងសិទ្ធិពីតួនាទី' : 'Start with the permissions of'} className="sm:col-span-2" hint={km ? 'អាចកែតម្រូវបានក្រោយ' : 'You can fine-tune them afterwards'}>
          <Select value={form.copy_from || ''} onChange={set('copy_from')} placeholder={km ? '— គ្មាន (មើលផ្ទាំងគ្រប់គ្រងប៉ុណ្ណោះ) —' : '— Nothing (dashboard only) —'}
            options={roles.filter((r) => r.code !== 'SUPER_ADMIN').map((r) => ({ value: r.code, label: name(r) }))} /></Field>}
      </div>
    </Modal>
  );
}
