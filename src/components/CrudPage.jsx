import { useEffect, useMemo, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { Plus, Pencil, CheckCircle2, XCircle } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { todayKH } from '../lib/format.js';
import { DataTable } from './DataTable.jsx';
import { VehiclePicker } from './VehiclePicker.jsx';
import { Button, ConfirmDialog, ErrorBox, Field, Input, Modal, PageHeader, Select, Textarea, useToast, cx } from './ui.jsx';

/**
 * Generic form built from field definitions.
 * field: { name, label, type: text|number|money|date|time|select|textarea|email|custom (render, readOnly), options | optionsFrom(lookups), required, span, hint, step, disabled(values) }
 */
export function EntityForm({ fields, values, setValues, errors = {} }) {
  const { lookups } = useAuth();
  const set = (k, v) => setValues((s) => ({ ...s, [k]: v }));
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {fields.map((f) => {
        if (f.hidden?.(values)) return null;
        if (f.type === 'custom') {
          // Free-form widget (e.g. a map). Not a <label>, so clicks inside it do not focus other inputs.
          return (
            <div key={f.name} className={cx(f.span === 2 && 'sm:col-span-2')}>
              {f.label && <span className="mb-1 block text-xs font-semibold text-slate-600">{f.label}</span>}
              {f.render({ values, set, setValues })}
              {f.hint && <span className="mt-1 block text-xs text-slate-400">{f.hint}</span>}
            </div>
          );
        }
        if (f.type === 'vehicle') {
          // Plate search + info card. A <div>, not a <label>: the card must not forward clicks to the input.
          return (
            <div key={f.name} className={cx(f.span === 2 && 'sm:col-span-2')}>
              <span className="mb-1 block text-xs font-semibold text-slate-600">{f.label}{f.required && <span className="text-bad"> *</span>}</span>
              <VehiclePicker value={values[f.name] || ''} required={f.required} disabled={f.disabled?.(values)} filter={f.filter}
                onChange={(id, v) => setValues((s) => ({ ...s, [f.name]: id, ...(f.onPick ? f.onPick(v, s) : {}) }))} />
              {errors[f.name] ? <span className="mt-1 block text-xs text-bad">{errors[f.name]}</span> : f.hint ? <span className="mt-1 block text-xs text-slate-400">{f.hint}</span> : null}
            </div>
          );
        }
        const opts = f.optionsFrom ? f.optionsFrom(lookups || {}, values) : f.options;
        const common = { value: values[f.name] ?? '', onChange: (e) => set(f.name, e.target.value), required: f.required, disabled: f.disabled?.(values) };
        let input;
        if (f.type === 'select') input = <Select options={opts || []} placeholder={f.required ? undefined : '—'} {...common} />;
        else if (f.type === 'textarea') input = <Textarea {...common} />;
        else if (f.type === 'money' || f.type === 'number') input = <Input type="number" step={f.step || (f.type === 'money' ? '0.01' : 'any')} min={f.min ?? 0} inputMode="decimal" {...common} />;
        else input = <Input type={f.type || 'text'} {...common} />;
        return (
          <Field key={f.name} label={f.label} required={f.required} error={errors[f.name]} hint={f.hint} className={cx(f.span === 2 && 'sm:col-span-2')}>
            {input}
          </Field>
        );
      })}
    </div>
  );
}

/** Convert form strings to the types the API expects; blank → null. */
export function cleanValues(fields, values) {
  const out = {};
  for (const f of fields) {
    if (f.hidden?.(values) || f.readOnly) continue;
    let v = values[f.name];
    if (v === '' || v === undefined) v = f.type === 'select' || f.type === 'vehicle' || f.type === 'date' || f.type === 'time' ? null : (f.type === 'money' || f.type === 'number') ? undefined : null;
    else if (f.type === 'money' || f.type === 'number') v = Number(v);
    if (v !== undefined) out[f.name] = v;
  }
  return out;
}

/**
 * `top({ values, setValues, editing })` renders above the form (e.g. a scan button);
 * `beforeSave(body, editing)` may be async and returns the body (e.g. upload a file first and send its id);
 * `afterSave(saved, { editing, values })` runs after a successful save, before the modal closes (e.g. attach a document).
 */
export function useEntityModal({ endpoint, fields, defaults = {}, onSaved, titleNew, titleEdit, transform, beforeSave, top, afterSave, onClose }) {
  const toast = useToast();
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [values, setValues] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const openNew = (preset = {}) => {
    const d = typeof defaults === 'function' ? defaults() : defaults;
    setEditing(null); setValues({ ...d, ...preset }); setError(null); setOpen(true);
  };
  const openEdit = (row) => {
    const v = {};
    for (const f of fields) v[f.name] = row[f.name] == null ? '' : String(row[f.name]);
    setEditing(row); setValues(v); setError(null); setOpen(true);
  };
  const submit = async (e) => {
    e?.preventDefault();
    setBusy(true); setError(null);
    try {
      let body = cleanValues(fields, values);
      if (transform) body = transform(body, editing);
      if (beforeSave) body = await beforeSave(body, editing);
      const saved = editing ? await api.put(`${endpoint}/${editing.id}`, body) : await api.post(endpoint, body);
      if (afterSave) await afterSave(saved, { editing, values });
      toast.success(editing ? t('saved') : t('created'));
      setOpen(false);
      onSaved?.(saved);
    } catch (err) { setError(err); } finally { setBusy(false); }
  };
  const fieldErrors = Object.fromEntries((error?.details || []).map((d) => [d.field, d.message]));
  const modal = (
    <Modal open={open} onClose={() => { setOpen(false); onClose?.(); }} title={editing ? titleEdit : titleNew} size="lg"
      footer={<><Button variant="outline" onClick={() => { setOpen(false); onClose?.(); }}>{t('cancel')}</Button><Button loading={busy} onClick={submit}>{t('save')}</Button></>}>
      <form onSubmit={submit} className="space-y-4">
        {error && !error.details && <ErrorBox error={error} />}
        {top?.({ values, setValues, editing })}
        <EntityForm fields={fields} values={values} setValues={setValues} errors={fieldErrors} />
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  );
  return { openNew, openEdit, modal };
}

/** Approve / reject buttons for rows with status PENDING. */
export function ApprovalButtons({ row, endpoint, onDone, module }) {
  const { can, user } = useAuth();
  const toast = useToast();
  const { t, lang } = useI18n();
  const km = lang === 'km';
  const [dlg, setDlg] = useState(null);
  if (row.status !== 'PENDING' || !can(module, 'approve')) return null;
  const own = row.created_by && row.created_by === user.id;
  const act = async (decision, reason) => {
    try { await api.post(`${endpoint}/${row.id}/${decision}`, { reason }); toast.success(decision === 'approve' ? (km ? 'បានអនុម័ត' : 'Approved') : (km ? 'បានបដិសេធ' : 'Rejected')); onDone?.(); }
    catch (e) { toast.error(e); throw e; }
  };
  return (
    <span className="inline-flex gap-1" onClick={(e) => e.stopPropagation()}>
      <Button size="sm" variant="success" icon={CheckCircle2} disabled={own} title={own ? (km ? 'អ្នកមិនអាចអនុម័តអ្វីដែលខ្លួនឯងបញ្ចូលបានទេ' : 'You cannot approve your own entry') : ''} onClick={() => setDlg('approve')}>{t('approve')}</Button>
      <Button size="sm" variant="outline" icon={XCircle} onClick={() => setDlg('reject')} className="text-red-600" />
      <ConfirmDialog open={!!dlg} onClose={() => setDlg(null)} title={dlg === 'approve' ? t('approve') : t('reject')}
        message={dlg === 'approve' ? (km ? 'បញ្ជាក់ការអនុម័ត។ សកម្មភាពនេះត្រូវកត់ត្រាក្នុងសវនកម្ម។' : 'Confirm approval. This action is recorded in the audit log.') : (km ? 'សូមសរសេរមូលហេតុនៃការបដិសេធ។' : 'Give a reason for rejecting this entry.')}
        tone={dlg === 'approve' ? 'success' : 'danger'} withReason={dlg === 'reject'} reasonRequired={dlg === 'reject'} onConfirm={(r) => act(dlg, r)} />
    </span>
  );
}

/** A full list page: header + filters + table + create/edit modal. */
export function CrudPage({ icon, title, subtitle, endpoint, module, columns, fields, defaults, filters = [], exportName, onRowClick, canEditRow, extraActions, headerActions, approval = false, newLabel }) {
  const { can } = useAuth();
  const { t } = useI18n();
  const [reloadKey, setReloadKey] = useState(0);
  const [fv, setFv] = useState(() => Object.fromEntries(filters.map((f) => [f.name, f.default ?? ''])));
  const reload = () => setReloadKey((k) => k + 1);
  const modal = useEntityModal({ endpoint, fields: fields || [], defaults, onSaved: reload, titleNew: `${t('new')} – ${title}`, titleEdit: `${t('edit')} – ${title}` });
  const { lookups } = useAuth();
  const editable = fields && can(module, 'edit');
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  useEffect(() => {
    if (params.get('new') && editable) { modal.openNew(location.state?.prefill || {}); params.delete('new'); setParams(params, { replace: true }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editable]);

  const cols = useMemo(() => {
    const extra = [];
    if (approval || editable || extraActions) {
      extra.push({
        key: '_actions', label: t('actions'), export: false, align: 'right',
        render: (row) => (
          <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
            {extraActions?.(row, reload)}
            {approval && <ApprovalButtons row={row} endpoint={endpoint} module={module} onDone={reload} />}
            {editable && (!canEditRow || canEditRow(row)) && <Button size="sm" variant="ghost" icon={Pencil} onClick={() => modal.openEdit(row)} aria-label={t('edit')} />}
          </div>
        ),
      });
    }
    return [...columns, ...extra];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [columns, editable, approval, reloadKey]);

  return (
    <>
      <PageHeader icon={icon} title={title} subtitle={subtitle}
        actions={<>{headerActions?.(reload)}{editable && <Button icon={Plus} onClick={() => modal.openNew()}>{newLabel || t('add')}</Button>}</>} />
      <DataTable columns={cols} reloadKey={reloadKey} exportName={can(module, 'export') ? (exportName || title) : undefined} onRowClick={onRowClick}
        fetcher={(p) => api.get(endpoint, p)} filterValues={fv}
        filters={filters.map((f) => (
          f.type === 'month' ? <Input key={f.name} type="month" className="w-40" value={fv[f.name]} onChange={(e) => setFv((s) => ({ ...s, [f.name]: e.target.value }))} /> :
          <Select key={f.name} className="w-44" placeholder={f.label} value={fv[f.name]}
            options={f.optionsFrom ? f.optionsFrom(lookups || {}) : f.options} onChange={(e) => setFv((s) => ({ ...s, [f.name]: e.target.value }))} />
        ))} />
      {modal.modal}
    </>
  );
}

export const today = todayKH;
