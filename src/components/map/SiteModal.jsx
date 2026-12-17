import { useEffect, useMemo, useState } from 'react';
import { api } from '../../lib/api.js';
import { useI18n, useEnum } from '../../lib/i18n.jsx';
import { empOpts } from '../../lib/options.js';
import { EntityForm, cleanValues } from '../CrudPage.jsx';
import { Button, ErrorBox, Modal, Progress, useToast } from '../ui.jsx';
import { SITE_STATUS, SITE_TYPES, SiteGlyph, TYPE_COLOR, insideCambodia } from './MapKit.jsx';

export function siteFields(km, label) {
  return [
    { name: 'site_type', label: km ? 'ប្រភេទការងារ' : 'Type of work', type: 'select', required: true, options: SITE_TYPES.map((v) => ({ value: v, label: label(v) })) },
    { name: 'status', label: km ? 'ស្ថានភាព' : 'Status', type: 'select', required: true, options: SITE_STATUS.map((v) => ({ value: v, label: label(v) })) },
    { name: 'name', label: km ? 'ឈ្មោះ (អង់គ្លេស)' : 'Name', required: true, span: 2 },
    { name: 'name_km', label: km ? 'ឈ្មោះ (ខ្មែរ)' : 'Name in Khmer', span: 2 },
    { name: 'chainage', label: km ? 'គីឡូម៉ែត្រ (Chainage)' : 'Chainage', hint: km ? 'ឧ. KM 12+350' : 'e.g. KM 12+350' },
    { name: 'progress', label: km ? 'វឌ្ឍនភាព (%)' : 'Progress (%)', type: 'number', max: 100 },
    { name: 'planned_start', label: km ? 'ចាប់ផ្តើមគ្រោង' : 'Planned start', type: 'date' },
    { name: 'planned_end', label: km ? 'បញ្ចប់គ្រោង' : 'Planned finish', type: 'date' },
    { name: 'responsible_id', label: km ? 'អ្នកទទួលខុសត្រូវ' : 'Responsible', type: 'select', optionsFrom: empOpts, span: 2 },
    { name: 'latitude', label: 'Latitude', type: 'number', step: '0.000001', required: true },
    { name: 'longitude', label: 'Longitude', type: 'number', step: '0.000001', required: true },
    { name: 'description', label: km ? 'ការងារដែលត្រូវធ្វើ' : 'Work to be done', type: 'textarea', span: 2 },
  ];
}

/** Create (site.project_id, no id) or edit (site.id) a work site. */
export default function SiteModal({ site, onClose, onSaved }) {
  const { lang } = useI18n();
  const km = lang === 'km';
  const label = useEnum();
  const toast = useToast();
  const fields = useMemo(() => siteFields(km, label), [km, label]);
  const [values, setValues] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!site) return;
    const v = {};
    for (const f of fields) v[f.name] = site[f.name] == null ? '' : String(site[f.name]);
    if (!site.id) { v.status ||= 'PLANNED'; v.site_type ||= 'ROAD_SECTION'; v.progress ||= '0'; }
    setValues(v); setError(null);
  }, [site, fields]);
  if (!site) return null;

  const lat = Number(values.latitude); const lng = Number(values.longitude);
  const outside = values.latitude !== '' && values.longitude !== '' && !insideCambodia(lat, lng);
  const submit = async (e) => {
    e?.preventDefault();
    setBusy(true); setError(null);
    try {
      const body = cleanValues(fields, values);
      const saved = site.id ? await api.put(`/projects/sites/${site.id}`, body) : await api.post(`/projects/${site.project_id}/sites`, body);
      toast.success(km ? 'បានរក្សាទុកទីតាំង' : 'Work site saved');
      onSaved?.(saved); onClose();
    } catch (err) { setError(err); } finally { setBusy(false); }
  };
  const errs = Object.fromEntries((error?.details || []).map((d) => [d.field, d.message]));
  const type = values.site_type || 'OTHER';
  return (
    <Modal open onClose={onClose} size="lg"
      title={<span className="flex items-center gap-2"><span className="grid size-8 place-items-center rounded-lg text-white" style={{ background: TYPE_COLOR[type] }}><SiteGlyph type={type} /></span>
        {site.id ? (km ? 'កែទីតាំងការងារ' : 'Edit work site') : (km ? 'ទីតាំងការងារថ្មី' : 'New work site')}</span>}
      footer={<><Button variant="outline" onClick={onClose}>{km ? 'បោះបង់' : 'Cancel'}</Button><Button loading={busy} disabled={outside} onClick={submit}>{km ? 'រក្សាទុក' : 'Save'}</Button></>}>
      <form onSubmit={submit} className="space-y-4">
        {error && !error.details && <ErrorBox error={error} />}
        {outside && <div className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{km ? 'ទីតាំងនេះនៅក្រៅប្រទេសកម្ពុជា' : 'This location is outside Cambodia'}</div>}
        <EntityForm fields={fields} values={values} setValues={setValues} errors={errs} />
        {values.progress !== '' && <Progress value={Number(values.progress) || 0} tone={values.status === 'DONE' ? 'bg-ok' : 'bg-brand'} />}
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  );
}
