import { useI18n } from '../lib/i18n.jsx';
import { money } from '../lib/format.js';
import { Avatar } from './ui.jsx';

/** Employee name cell: avatar + localized name + code. */
export function EmpCell({ row, sub }) {
  const { lang } = useI18n();
  return (
    <div className="flex items-center gap-2.5">
      <Avatar name={row.name_en || ''} src={row.photo_url} size={32} />
      <div className="min-w-0">
        <div className="truncate font-semibold text-slate-800">{lang === 'km' ? row.name_km || row.name_en : row.name_en}</div>
        <div className="font-mono text-[11px] text-slate-400">{sub ?? row.emp_code}</div>
      </div>
    </div>
  );
}

export const empColumn = (label) => ({
  key: 'name_en', label, sortable: true, exportValue: (r) => `${r.emp_code} ${r.name_en}`, render: (r) => <EmpCell row={r} />,
});

/** Money column in the record's own currency. */
export const moneyColumn = (key, label, currencyKey = 'currency', extra = {}) => ({
  key, label, align: 'right', type: 'money', sortable: true,
  render: (r) => <span className="font-semibold tabular-nums">{money(r[key], r[currencyKey] || 'USD')}</span>, ...extra,
});
