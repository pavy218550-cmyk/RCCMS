// Pick what a worker can do (shared/skills.js): tap to toggle. Machine skills first, then trades.
import { Check } from 'lucide-react';
import { SKILLS, skillByCode } from '../../shared/skills.js';
import { useI18n } from '../lib/i18n.jsx';
import { cx } from './ui.jsx';

export function SkillPicker({ value = [], onChange, className, only }) {
  const { lang } = useI18n();
  const km = lang === 'km';
  const set = new Set(Array.isArray(value) ? value : String(value || '').split(',').filter(Boolean));
  const toggle = (c) => { const n = new Set(set); if (n.has(c)) n.delete(c); else n.add(c); onChange([...n]); };
  // When the company is recruiting for specific positions, `only` limits the choices to those.
  const allow = Array.isArray(only) && only.length ? new Set(only) : null;
  const pick = (list) => (allow ? list.filter((s) => allow.has(s.code)) : list);
  const groups = [
    [km ? 'បើកបរ / គ្រឿងចក្រ' : 'Driving / machines', pick(SKILLS.filter((s) => s.machines.length))],
    [km ? 'ជំនាញផ្សេងៗ' : 'Trades', pick(SKILLS.filter((s) => !s.machines.length))],
  ].filter(([, list]) => list.length);
  return (
    <div className={cx('space-y-2', className)}>
      {groups.map(([title, list]) => (
        <div key={title}>
          <div className="mb-1 text-[11px] font-semibold text-slate-400">{title}</div>
          <div className="flex flex-wrap gap-1.5">
            {list.map((s) => {
              const on = set.has(s.code);
              return (
                <button type="button" key={s.code} onClick={() => toggle(s.code)} aria-pressed={on}
                  className={cx('inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 transition',
                    on ? 'bg-brand text-navy-900 ring-brand shadow-sm' : 'bg-white/70 text-slate-600 ring-slate-200 hover:ring-brand')}>
                  {on ? <Check className="size-3.5" /> : <span aria-hidden="true">{s.emoji}</span>}{km ? s.km : s.en}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Read-only chips. */
export function SkillChips({ value = [], empty, className }) {
  const { lang } = useI18n();
  const km = lang === 'km';
  value = Array.isArray(value) ? value : String(value || '').split(',').filter(Boolean);
  if (!value.length) return empty || null;
  return (
    <div className={cx('flex flex-wrap gap-1', className)}>
      {value.map((c) => {
        const s = skillByCode[c];
        return <span key={c} className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200">
          <span aria-hidden="true">{s?.emoji}</span>{s ? (km ? s.km : s.en) : c}</span>;
      })}
    </div>
  );
}
