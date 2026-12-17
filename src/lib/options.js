// Option builders for selects, fed from /api/lookups.
export const empOpts = (l) => (l.employees || []).map((e) => ({ value: e.id, label: `${e.emp_code} · ${e.name_en} (${e.name_km})` }));
export const prjOpts = (l) => (l.projects || []).map((p) => ({ value: p.id, label: `${p.code} · ${p.name}` }));
export const activePrjOpts = (l) => (l.projects || []).filter((p) => p.status === 'ACTIVE').map((p) => ({ value: p.id, label: `${p.code} · ${p.name}` }));
export const vehOpts = (l) => (l.vehicles || []).map((v) => ({ value: v.id, label: `${v.code}${v.plate_no ? ` [${v.plate_no}]` : ''} · ${v.name}` }));
export const catOpts = (l) => (l.categories || []).filter((c) => c.code !== 'SALARY').map((c) => ({ value: c.id, label: `${c.name_en} · ${c.name_km}` }));
export const posOpts = (l) => (l.positions || []).map((p) => ({ value: p.id, label: `${p.skill_code ? '🛠' : '🏢'} ${p.name_en} · ${p.name_km || ''}` }));
/**
 * Positions for the employee form: field jobs only for the skills ticked (🛠), office jobs (🏢) for anyone —
 * except someone hired from a job application, who gets a field job matching what they applied with.
 */
export const posForSkills = (l, v = {}) => {
  const all = l.positions || [];
  if (!l.positionRule) return posOpts(l);
  const sk = Array.isArray(v.skills) ? v.skills : String(v.skills || '').split(',').filter(Boolean);
  const field = all.filter((p) => p.skill_code && sk.includes(p.skill_code));
  const office = v.application_id ? [] : all.filter((p) => !p.skill_code);
  const list = [...field, ...office];
  const cur = all.find((p) => p.id === v.position_id);
  if (cur && !list.includes(cur)) list.unshift(cur); // keep what is saved visible on the edit form
  return list.map((p) => ({ value: p.id, label: `${p.skill_code ? '🛠' : '🏢'} ${p.name_en} · ${p.name_km || ''}` }));
};
export const enumOpts = (values, label) => values.map((v) => ({ value: v, label: label ? label(v) : v }));
export const CURRENCIES = [{ value: 'USD', label: 'USD ($)' }, { value: 'KHR', label: 'KHR (៛)' }];
export const PAY_METHODS = ['CASH', 'BANK', 'ABA', 'ACLEDA', 'WING', 'CHEQUE', 'OTHER'].map((v) => ({ value: v, label: v }));
export const custOpts = (l) => (l.customers || []).map((c) => ({ value: c.id, label: `${c.customer_no} · ${c.name}` }));
export const crewOpts = (l) => (l.crews || []).map((c) => ({ value: c.id, label: `${c.code} · ${c.name}` }));
