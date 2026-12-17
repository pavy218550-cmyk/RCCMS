// Client-side exports from data the server already authorised for this user.
const cell = (row, col) => {
  const v = col.exportValue ? col.exportValue(row) : row[col.key];
  return v == null ? '' : v;
};

export async function exportRows(rows, columns, name, type = 'xlsx') {
  const cols = columns.filter((c) => c.key && c.export !== false);
  const stamp = new Date().toISOString().slice(0, 10);
  const file = `${name.replace(/[^\w-]+/g, '_')}_${stamp}`;
  if (type === 'csv') {
    const esc = (v) => { const s = String(v); return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s; };
    const csv = [cols.map((c) => esc(c.label)).join(','), ...rows.map((r) => cols.map((c) => esc(cell(r, c))).join(','))].join('\r\n');
    download(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }), `${file}.csv`);
    return;
  }
  const XLSX = await import('xlsx');
  const data = [cols.map((c) => c.label), ...rows.map((r) => cols.map((c) => {
    const v = cell(r, c);
    return ['money', 'number', 'khr'].includes(c.type) && v !== '' ? Number(v) : v;
  }))];
  const ws = XLSX.utils.aoa_to_sheet(data);
  ws['!cols'] = cols.map((c) => ({ wch: Math.min(40, Math.max(10, String(c.label).length + 4)) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 30));
  XLSX.writeFile(wb, `${file}.xlsx`);
}

export function download(blob, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
