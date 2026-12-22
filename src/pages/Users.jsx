import { useState } from 'react';
import { ShieldCheck, Plus, Pencil, KeyRound, Lock, Unlink, Users as UsersIcon, KeySquare, UserCheck, Clock } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useI18n, useEnum } from '../lib/i18n.jsx';
import { dateTime } from '../lib/format.js';
import { empOpts, enumOpts } from '../lib/options.js';
import { SimpleTable } from '../components/DataTable.jsx';
import RoleEditor from '../components/RoleEditor.jsx';
import PasswordField, { isStrongPassword } from '../components/PasswordField.jsx';
import { Avatar, Badge, Button, Card, ConfirmDialog, ErrorBox, Field, Input, Loading, Modal, PageHeader, Select, Tabs, useAsync, useToast } from '../components/ui.jsx';

const GoogleG = () => <svg viewBox="0 0 48 48" className="size-3.5"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.9 6.1C12.5 13.6 17.8 9.5 24 9.5z" /><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.6 5.9c4.4-4.1 7-10.1 7-17.6z" /><path fill="#FBBC05" d="M10.6 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.7 10.7l7.9-6.1z" /><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.9 2.3-8.3 2.3-6.2 0-11.5-4.1-13.4-9.8l-7.9 6.1C6.6 42.6 14.6 48 24 48z" /></svg>;

export default function UsersPage() {
  const { user: me, can, lookups, refreshLookups } = useAuth();
  const { t, lang } = useI18n();
  const km = lang === 'km';
  const label = useEnum();
  const toast = useToast();
  const [tab, setTab] = useState(() => (new URLSearchParams(window.location.search).get('tab') === 'roles' ? 'roles' : 'users'));
  const list = useAsync(() => api.get('/users'), []);
  const roles = useAsync(() => api.get('/users/roles'), []);
  const [form, setForm] = useState(null);
  const [unlink, setUnlink] = useState(null);
  const editable = can('users', 'edit');
  const roleList = roles.data?.roles || lookups?.roles || [];

  const save = async () => {
    const { id, error, ...body } = form;
    if (!body.password) delete body.password;
    if (!body.employee_id) body.employee_id = null;
    try {
      if (id) await api.put(`/users/${id}`, body); else await api.post('/users', body);
      toast.success(id ? 'Saved' : (km ? 'បានបង្កើតអ្នកប្រើ' : 'User created')); setForm(null); list.reload();
    } catch (e) { setForm((s) => ({ ...s, error: e })); }
  };

  return (
    <>
      <PageHeader icon={ShieldCheck} title={t('users')} subtitle={km ? 'គណនីចូលប្រព័ន្ធ តួនាទី និងកំណត់ថាតួនាទីនីមួយៗអាចធ្វើអ្វីបានខ្លះ' : 'Logins, roles and exactly what each role may do. The server enforces every permission.'}
        actions={editable && tab === 'users' && <Button icon={Plus} onClick={() => setForm({ email: '', full_name: '', role_code: 'EMPLOYEE', employee_id: '', status: 'ACTIVE', password: '' })}>{t('add')}</Button>} />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'users', icon: UsersIcon, label: km ? 'អ្នកប្រើ' : 'Users', count: list.data?.rows.length }, { value: 'roles', icon: KeySquare, label: km ? 'តួនាទី និងសិទ្ធិ' : 'Roles & permissions', count: roles.data?.roles.length }]} />
      {tab === 'users' && <UserStats rows={list.data?.rows} km={km} />}
      {tab === 'users' ? (
        <Card padded={false}>
          {list.error && <div className="p-4"><ErrorBox error={list.error} /></div>}
          {list.loading && !list.data ? <div className="p-5"><Loading /></div> : (
            <SimpleTable rows={list.data?.rows} columns={[
              { key: 'full_name', label: km ? 'ឈ្មោះ' : 'Name', render: (u) => <div className="flex items-center gap-2.5"><Avatar name={u.full_name} size={34} /><div><div className="font-semibold">{u.full_name}</div><div className="text-xs text-slate-500">{u.email}</div></div></div> },
              { key: 'role_code', label: km ? 'តួនាទី' : 'Role', render: (u) => { const c = roleList.find((r) => r.code === u.role_code)?.color || '#64748b'; return <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 tint text-[11px] font-semibold" style={{ '--c': c }}><span className="size-1.5 rounded-full" style={{ background: c }} />{km ? u.role_name_km : u.role_name}</span>; } },
              { key: 'employee_name', label: t('employee'), render: (u) => u.emp_code ? <span className="text-xs">{u.emp_code} · {u.employee_name}</span> : <span className="text-xs text-slate-400">—</span> },
              { key: 'sign_in', label: km ? 'ការចូល' : 'Sign-in', render: (u) => <div className="flex items-center gap-1.5">
                {u.has_password === 'Y' && <span title="Password" className="grid size-6 place-items-center rounded-md bg-slate-100"><KeyRound className="size-3.5 text-slate-600" /></span>}
                {u.google_linked === 'Y' && <span title="Google linked" className="grid size-6 place-items-center rounded-md bg-slate-100"><GoogleG /></span>}
                {u.locked === 'Y' && <Badge tone="red"><Lock className="size-3" />Locked</Badge>}</div> },
              { key: 'status', label: t('status'), render: (u) => <Badge status={u.status} /> },
              { key: 'last_login_at', label: km ? 'ចូលចុងក្រោយ' : 'Last sign-in', render: (u) => <span className="text-xs text-slate-500">{u.last_login_at ? dateTime(u.last_login_at, lang) : '—'}</span> },
              { key: '_a', label: '', render: (u) => editable && <div className="flex justify-end gap-1">
                {u.google_linked === 'Y' && <Button size="sm" variant="ghost" icon={Unlink} title="Unlink Google" onClick={() => setUnlink(u)} />}
                <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setForm({ id: u.id, email: u.email, full_name: u.full_name, role_code: u.role_code, employee_id: u.employee_id || '', status: u.status, password: '' })} /></div> },
            ]} />
          )}
        </Card>
      ) : roles.error ? <ErrorBox error={roles.error} onRetry={roles.reload} /> : <RoleEditor data={roles.data} reload={async () => { await Promise.all([roles.reload(), list.reload(), refreshLookups()]); }} />}

      <Modal open={!!form} onClose={() => setForm(null)} size="md" title={form?.id ? t('edit') : (km ? 'បង្កើតអ្នកប្រើ' : 'New user')}
        footer={<><Button variant="outline" onClick={() => setForm(null)}>{t('cancel')}</Button><Button onClick={save} disabled={!!form?.password && !isStrongPassword(form.password, { email: form.email, name: form.full_name })}>{t('save')}</Button></>}>
        {form && <div className="grid gap-4 sm:grid-cols-2">
          {form.error && <div className="sm:col-span-2"><ErrorBox error={form.error} /></div>}
          <Field label={t('email')} required className="sm:col-span-2" hint={km ? 'ប្រើអ៊ីមែលនេះសម្រាប់ Google Sign-In ផងដែរ' : 'Google Sign-In works only for e-mails registered here'}>
            <Input type="email" value={form.email} onChange={(e) => setForm((s) => ({ ...s, email: e.target.value }))} /></Field>
          <Field label={km ? 'ឈ្មោះពេញ' : 'Full name'} required className="sm:col-span-2"><Input value={form.full_name} onChange={(e) => setForm((s) => ({ ...s, full_name: e.target.value }))} /></Field>
          <Field label={km ? 'តួនាទី' : 'Role'} required><Select value={form.role_code} disabled={form.id === me.id} onChange={(e) => setForm((s) => ({ ...s, role_code: e.target.value }))} options={roleList.filter((r) => r.code !== 'SUPER_ADMIN' || me.role === 'SUPER_ADMIN' || form.role_code === 'SUPER_ADMIN').map((r) => ({ value: r.code, label: (km ? r.name_km : r.name_en) + (r.data_scope === 'OWN_PROJECTS' ? (km ? ' · គម្រោងខ្លួន' : ' · own projects') : '') }))} /></Field>
          <Field label={t('status')}><Select value={form.status} disabled={form.id === me.id} onChange={(e) => setForm((s) => ({ ...s, status: e.target.value }))} options={enumOpts(['ACTIVE', 'DISABLED'], label)} /></Field>
          <Field label={km ? 'ភ្ជាប់ទៅបុគ្គលិក' : 'Linked employee'} className="sm:col-span-2" hint={km ? 'ចាំបាច់សម្រាប់ស្កេនវត្តមាន និងមើលបង្កាន់ដៃ' : 'Needed for QR attendance and the employee portal'}>
            <Select value={form.employee_id} placeholder="—" onChange={(e) => setForm((s) => ({ ...s, employee_id: e.target.value }))} options={empOpts(lookups || {})} /></Field>
          <PasswordField className="sm:col-span-2" generate email={form.email} name={form.full_name} value={form.password}
            onChange={(v) => setForm((s) => ({ ...s, password: v }))}
            label={form.id ? (km ? 'ពាក្យសម្ងាត់ថ្មី (ទុកទទេ = មិនប្តូរ)' : 'New password (blank = unchanged)') : (km ? 'ពាក្យសម្ងាត់ (ទុកទទេ = Google ប៉ុណ្ណោះ)' : 'Password (blank = Google sign-in only)')}
            hint={km ? 'ត្រូវតែរឹងមាំ៖ អក្សរតូច អក្សរធំ លេខ និងសញ្ញា។ ការប្តូរនឹងចាកចេញពីគ្រប់ឧបករណ៍។' : 'Must be strong: small and capital letters, a number and a symbol. Changing it signs the user out everywhere.'} />
        </div>}
      </Modal>
      <ConfirmDialog open={!!unlink} onClose={() => setUnlink(null)} title="Unlink Google" message={`${unlink?.email}: the Google account will be unlinked and current sessions ended.`}
        onConfirm={async () => { await api.post(`/users/${unlink.id}/unlink-google`); toast.success('Unlinked'); list.reload(); }} />
    </>
  );
}

/** A quick count of the people who use the system, from the loaded user list. */
function UserStats({ rows, km }) {
  if (!rows) return null;
  const now = Date.now();
  const DAY = 86400000;
  const signedIn = rows.filter((u) => u.last_login_at).length;
  const active = rows.filter((u) => u.status === 'ACTIVE').length;
  const recent = rows.filter((u) => u.last_login_at && now - new Date(u.last_login_at).getTime() < 7 * DAY).length;
  const cards = [
    { icon: UsersIcon, c: '#2563eb', label: km ? 'អ្នកប្រើសរុប' : 'Total users', value: rows.length, sub: km ? `${active} សកម្ម` : `${active} active` },
    { icon: UserCheck, c: '#16a34a', label: km ? 'បានចូលប្រើ' : 'Have signed in', value: signedIn, sub: km ? `${rows.length - signedIn} មិនទាន់ចូល` : `${rows.length - signedIn} never` },
    { icon: Clock, c: '#9333ea', label: km ? 'ចូលក្នុង ៧ ថ្ងៃ' : 'Active in 7 days', value: recent, sub: km ? 'ថ្មីៗ' : 'recently' },
  ];
  return (
    <div className="mb-4 grid gap-3 sm:grid-cols-3">
      {cards.map((s) => (
        <div key={s.label} className="flex items-center gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-100">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl" style={{ background: `${s.c}1a`, color: s.c }}><s.icon className="size-5" /></span>
          <div className="min-w-0">
            <div className="text-2xl font-black leading-none tabular-nums text-slate-800">{s.value}</div>
            <div className="mt-1 truncate text-xs font-semibold text-slate-500">{s.label} · <span className="font-normal text-slate-400">{s.sub}</span></div>
          </div>
        </div>
      ))}
    </div>
  );
}
