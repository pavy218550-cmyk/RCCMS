import { useState } from 'react';
import { History, Eye } from 'lucide-react';
import { useAuth } from '../lib/auth.jsx';
import { api } from '../lib/api.js';
import { useI18n } from '../lib/i18n.jsx';
import { dateTime } from '../lib/format.js';
import { DataTable } from '../components/DataTable.jsx';
import { Badge, Button, Input, Modal, PageHeader, Select } from '../components/ui.jsx';

const TABLES = ['employees', 'employee_documents', 'attendance', 'overtime_records', 'employee_loans', 'payroll_periods', 'payrolls', 'vehicles', 'fuel_records',
  'maintenance_records', 'projects', 'project_assignments', 'expenses', 'income_records', 'users', 'company_settings', 'exchange_rates', 'ocr_results', 'reports', 'auth'];
const tone = (a) => (/DELETE|REJECT|CANCEL|FAIL|LOCKOUT/.test(a) ? 'red' : /APPROV|VERIF|LOCK|PAY/.test(a) ? 'green' : /CREATE|UPLOAD|GENERATE/.test(a) ? 'blue' : /LOGIN|LOGOUT/.test(a) ? 'purple' : /EXPORT|VIEW/.test(a) ? 'slate' : 'amber');
const pretty = (s) => { if (!s) return '—'; try { return JSON.stringify(JSON.parse(s), null, 2); } catch { return s; } };

export default function AuditLogs() {
  const { lang } = useI18n();
  const { can } = useAuth();
  const km = lang === 'km';
  const [table, setTable] = useState('');
  const [action, setAction] = useState('');
  const [view, setView] = useState(null);
  const columns = [
    { key: 'created_at', label: km ? 'ពេលវេលា' : 'Time', exportValue: (r) => r.created_at, render: (r) => <span className="whitespace-nowrap text-xs">{dateTime(r.created_at, lang)}</span> },
    { key: 'user_email', label: km ? 'អ្នកប្រើ' : 'User', render: (r) => <span className="text-xs font-semibold">{r.user_email || 'system'}</span> },
    { key: 'action', label: km ? 'សកម្មភាព' : 'Action', render: (r) => <Badge tone={tone(r.action)} dot={false}>{r.action}</Badge> },
    { key: 'table_name', label: km ? 'តារាង' : 'Table', render: (r) => <span className="font-mono text-xs">{r.table_name}</span> },
    { key: 'record_id', label: 'Record', render: (r) => <span className="font-mono text-[11px] text-slate-500">{r.record_id?.slice(0, 16)}</span> },
    { key: 'ip_address', label: 'IP', render: (r) => <span className="font-mono text-[11px] text-slate-400">{r.ip_address}</span> },
    { key: 'old_values', label: '', export: true, render: (r) => (r.old_values || r.new_values) && <Button size="sm" variant="ghost" icon={Eye} onClick={(e) => { e.stopPropagation(); setView(r); }} aria-label="Details" /> },
    { key: 'new_values', label: 'New', hidden: true },
  ];
  return (
    <>
      <PageHeader icon={History} title={km ? 'កំណត់ត្រាសវនកម្ម' : 'Audit Logs'} subtitle={km ? 'កំណត់ត្រាមិនអាចកែប្រែ ឬលុបបាន' : 'Append-only: the database rejects any update or delete of these records.'} />
      <DataTable columns={columns} exportName={can('audit', 'export') ? 'Audit_Log' : undefined} pageSize={25} onRowClick={(r) => setView(r)}
        fetcher={(p) => api.get('/audit-logs', p)} filterValues={{ table, action }}
        filters={<>
          <Select className="w-52" placeholder={km ? 'តារាងទាំងអស់' : 'All tables'} value={table} onChange={(e) => setTable(e.target.value)} options={TABLES.map((x) => ({ value: x, label: x }))} />
          <Input className="w-44" placeholder={km ? 'សកម្មភាព…' : 'Action starts with…'} value={action} onChange={(e) => setAction(e.target.value)} />
        </>} />
      <Modal open={!!view} onClose={() => setView(null)} size="lg" title={view ? `${view.action} · ${view.table_name}` : ''}>
        {view && <div className="space-y-3 text-sm">
          <div className="text-xs text-slate-500">{dateTime(view.created_at, lang)} · {view.user_email} · {view.ip_address} · <span className="font-mono">{view.record_id}</span></div>
          <div className="grid gap-3 md:grid-cols-2">
            <div><div className="mb-1 text-xs font-bold text-red-600">{km ? 'មុន' : 'Before'}</div><pre className="max-h-96 overflow-auto rounded-xl bg-red-50/50 p-3 text-[11px]">{pretty(view.old_values)}</pre></div>
            <div><div className="mb-1 text-xs font-bold text-green-700">{km ? 'ក្រោយ' : 'After'}</div><pre className="max-h-96 overflow-auto rounded-xl bg-green-50/50 p-3 text-[11px]">{pretty(view.new_values)}</pre></div>
          </div>
        </div>}
      </Modal>
    </>
  );
}
