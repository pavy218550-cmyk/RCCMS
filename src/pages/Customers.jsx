// Customers (project owners / clients), grouped by any number of lists ("Customer type", and whatever the company adds later).
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Building2, Tags, Users, FolderKanban } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { money } from '../lib/format.js';
import { CrudPage } from '../components/CrudPage.jsx';
import { Arrange } from '../components/Arrange.jsx';
import { TypeCountCard, TypeManager } from '../components/CustomerWidgets.jsx';
import { Badge, Button, ErrorBox, Loading, StatCard, useAsync } from '../components/ui.jsx';

export default function CustomersPage() {
  const { can } = useAuth();
  const { lang } = useI18n();
  const km = lang === 'km';
  const [params, setParams] = useSearchParams();
  const sum = useAsync(() => api.get('/customers-summary'), []);
  const [types, setTypes] = useState(false);
  const [listKey, setListKey] = useState(0);
  const typeFilter = params.get('type') || '';
  const pick = (id) => { if (id) params.set('type', id); else params.delete('type'); setParams(params, { replace: true }); setListKey((k) => k + 1); };
  const reloadAll = () => { sum.reload(); setListKey((k) => k + 1); };

  if (sum.error) return <ErrorBox error={sum.error} onRetry={sum.reload} />;
  if (!sum.data) return <Loading rows={6} />;
  const lists = sum.data.lists;
  const items = Object.fromEntries(lists.flatMap((l) => l.items.map((i) => [i.id, i])));
  const nm = (x) => (km ? x.name_km || x.name_en : x.name_en);

  const columns = [
    { key: 'customer_no', label: '#', sortable: true, render: (r) => <span className="font-mono text-xs font-semibold">{r.customer_no}</span> },
    { key: 'name', label: km ? 'ឈ្មោះ' : 'Name', sortable: true, render: (r) => (
      <div className="flex items-center gap-2.5">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-navy-800 text-brand"><Building2 className="size-4" /></span>
        <div className="min-w-0"><div className="truncate font-semibold">{km && r.name_km ? r.name_km : r.name}</div>{r.contact_person && <div className="truncate text-[11px] text-slate-400">{r.contact_person}</div>}</div>
      </div>) },
    { key: 'types', label: km ? 'ប្រភេទ' : 'Type', exportValue: (r) => lists.map((l) => items[r[`t_${l.list_key}`]]?.name_en).filter(Boolean).join(', '),
      render: (r) => <div className="flex flex-wrap gap-1">{lists.map((l) => { const it = items[r[`t_${l.list_key}`]]; return it ? (
        <span key={l.list_key} className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold tint" style={{ '--c': it.color }}><span className="size-1.5 rounded-full" style={{ background: it.color }} />{nm(it)}</span>) : null; })}</div> },
    { key: 'phone', label: km ? 'ទូរស័ព្ទ' : 'Phone', render: (r) => <span className="text-xs">{r.phone || '—'}</span> },
    { key: 'province', label: km ? 'ខេត្ត' : 'Province', render: (r) => <span className="text-xs">{r.province || '—'}</span> },
    { key: 'project_count', label: km ? 'គម្រោង' : 'Projects', align: 'right', type: 'number', sortable: true },
    ...(can('income') ? [{ key: 'income_usd', label: km ? 'ចំណូល' : 'Income', align: 'right', render: (r) => <span className="tabular-nums">{money(r.income_usd)}</span> }] : []),
    { key: 'status', label: km ? 'ស្ថានភាព' : 'Status', render: (r) => <Badge status={r.status} /> },
  ];
  const fields = [
    { name: 'name', label: km ? 'ឈ្មោះ (អង់គ្លេស ឬខ្មែរ)' : 'Name', required: true, span: 2 },
    { name: 'name_km', label: km ? 'ឈ្មោះខ្មែរ' : 'Name in Khmer' },
    // One drop-down per list that classifies customers — a list added in "Types" appears here by itself.
    ...lists.map((l) => ({ name: `t_${l.list_key}`, label: nm(l), type: 'select', required: l.required === 'Y',
      options: l.items.filter((i) => i.active === 'Y').map((i) => ({ value: i.id, label: nm(i) })) })),
    { name: 'contact_person', label: km ? 'អ្នកទំនាក់ទំនង' : 'Contact person' },
    { name: 'phone', label: km ? 'ទូរស័ព្ទ' : 'Phone' },
    { name: 'email', label: 'Email', type: 'email' },
    { name: 'province', label: km ? 'ខេត្ត' : 'Province' },
    { name: 'address', label: km ? 'អាសយដ្ឋាន' : 'Address', span: 2 },
    { name: 'tax_id', label: km ? 'លេខអត្តសញ្ញាណកម្មសារពើពន្ធ' : 'Tax ID (VATTIN)' },
    { name: 'status', label: km ? 'ស្ថានភាព' : 'Status', type: 'select', required: true, options: [{ value: 'ACTIVE', label: km ? 'សកម្ម' : 'Active' }, { value: 'INACTIVE', label: km ? 'ឈប់' : 'Inactive' }] },
    { name: 'note', label: km ? 'កំណត់សម្គាល់' : 'Note', type: 'textarea', span: 2 },
  ];

  const boxes = [
    { key: 'totals', en: 'Totals', km: 'សរុប', size: 'full', node: (
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard icon={Users} tone="blue" label={km ? 'អតិថិជនសរុប' : 'All customers'} value={sum.data.total} sub={`${sum.data.active} ${km ? 'សកម្ម' : 'active'}`} />
        <StatCard icon={FolderKanban} tone="green" label={km ? 'គម្រោងមានអតិថិជន' : 'Projects with a customer'} value={sum.data.linked_projects} sub={`${sum.data.unlinked_projects} ${km ? 'មិនទាន់ភ្ជាប់' : 'not linked yet'}`} />
        <StatCard icon={Tags} tone="amber" label={km ? 'បញ្ជីចំណាត់ថ្នាក់' : 'Ways of grouping'} value={lists.length} sub={lists.map(nm).join(' · ')} />
      </div>) },
    // One count card per list.
    ...lists.map((l) => ({ key: `list_${l.list_key}`, en: l.name_en, km: l.name_km, size: 'third',
      node: <TypeCountCard list={l} total={sum.data.total} km={km} active={typeFilter} onPick={pick} /> })),
    { key: 'list', en: 'Customer list', km: 'បញ្ជីអតិថិជន', size: 'full', node: (
      <CrudPage key={listKey} icon={Building2} title={km ? 'អតិថិជន' : 'Customers'} module="customers" endpoint="/customers" exportName="Customers"
        subtitle={typeFilter && items[typeFilter] ? `${km ? 'បង្ហាញតែ' : 'Showing only'}: ${nm(items[typeFilter])}` : (km ? 'ម្ចាស់គម្រោង និងអតិថិជន — ចុចប្រភេទខាងលើដើម្បីច្រោះ' : 'Project owners and clients — click a type above to filter')}
        columns={columns} fields={fields} newLabel={km ? 'អតិថិជនថ្មី' : 'New customer'}
        defaults={() => ({ status: 'ACTIVE' })}
        headerActions={() => (can('customers', 'edit') || can('settings', 'edit')) && <Button variant="outline" icon={Tags} onClick={() => setTypes(true)}>{km ? 'ប្រភេទ' : 'Types'}</Button>}
        filters={[
          { name: 'type', label: km ? 'ប្រភេទ' : 'Type', default: typeFilter, options: lists.flatMap((l) => l.items.map((i) => ({ value: i.id, label: `${nm(l)}: ${nm(i)}` }))) },
          { name: 'status', label: km ? 'ស្ថានភាព' : 'Status', options: [{ value: 'ACTIVE', label: km ? 'សកម្ម' : 'Active' }, { value: 'INACTIVE', label: km ? 'ឈប់' : 'Inactive' }] },
        ]} />) },
  ];

  return (
    <>
      <Arrange id="customers" boxes={boxes} />
      <TypeManager open={types} onClose={() => setTypes(false)} appliesTo="customers" onChanged={reloadAll} />
    </>
  );
}
