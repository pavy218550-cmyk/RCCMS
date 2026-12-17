// New-password input: show/hide, "generate a strong one", strength bar and a live checklist of the rules.
// The same rules (shared/password.js) are enforced again by the server, so this is guidance, not the guard.
import { useMemo, useState } from 'react';
import { Eye, EyeOff, Wand2, Copy, Check, X } from 'lucide-react';
import { passwordRules, passwordProblems, generatePassword } from '../../shared/password.js';
import { useI18n } from '../lib/i18n.jsx';
import { Field, cx, useToast } from './ui.jsx';

export const isStrongPassword = (pw, ctx) => !passwordProblems(pw, ctx);

export default function PasswordField({ label, value, onChange, email, name, hint, required, generate = false, className, autoComplete = 'new-password' }) {
  const { lang } = useI18n();
  const km = lang === 'km';
  const toast = useToast();
  const [show, setShow] = useState(false);
  const [copied, setCopied] = useState(false);
  const rules = useMemo(() => passwordRules(value || '', { email, name }), [value, email, name]);
  const passed = rules.filter((r) => r.ok).length;
  const strong = passed === rules.length;
  const pct = value ? Math.round((passed / rules.length) * 100) : 0;
  const tone = strong ? 'bg-green-500' : pct >= 70 ? 'bg-amber-400' : 'bg-red-500';

  const fill = () => {
    let pw = generatePassword();
    for (let i = 0; i < 10 && passwordProblems(pw, { email, name }); i++) pw = generatePassword();
    onChange(pw); setShow(true); setCopied(false);
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(value); setCopied(true); toast.success(km ? 'បានចម្លងពាក្យសម្ងាត់' : 'Password copied'); }
    catch { toast.error(km ? 'ចម្លងមិនបាន — សូមចម្លងដោយដៃ' : 'Could not copy — copy it by hand'); }
  };

  return (
    <div className={className}>
      <Field label={label} required={required} hint={hint}>
        <div className="relative">
          <input className={cx('input pr-20 font-mono', value && !strong && 'ring-1 ring-red-300')} type={show ? 'text' : 'password'} value={value || ''}
            autoComplete={autoComplete} spellCheck={false} autoCapitalize="off" maxLength={128}
            onChange={(e) => { onChange(e.target.value); setCopied(false); }} />
          <div className="absolute inset-y-0 right-1.5 flex items-center gap-0.5">
            {value && show && (
              <button type="button" onClick={copy} title={km ? 'ចម្លង' : 'Copy'} className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                {copied ? <Check className="size-4 text-green-600" /> : <Copy className="size-4" />}
              </button>
            )}
            <button type="button" onClick={() => setShow((s) => !s)} title={show ? (km ? 'លាក់' : 'Hide') : (km ? 'បង្ហាញ' : 'Show')} className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
              {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
        </div>
      </Field>
      <div className="mt-2 flex items-center gap-2">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200">
          <div className={cx('h-full rounded-full transition-all duration-300', tone)} style={{ width: `${pct}%` }} />
        </div>
        <span className={cx('min-w-16 text-right text-[11px] font-bold', !value ? 'text-slate-400' : strong ? 'text-green-600' : 'text-red-600')}>
          {!value ? '—' : strong ? (km ? 'រឹងមាំ' : 'Strong') : (km ? 'ខ្សោយ' : 'Weak')}
        </span>
        {generate && (
          <button type="button" onClick={fill} className="inline-flex items-center gap-1 rounded-lg bg-navy-800 px-2.5 py-1 text-[11px] font-bold text-brand hover:bg-navy-700">
            <Wand2 className="size-3.5" />{km ? 'បង្កើតស្វ័យប្រវត្តិ' : 'Generate'}
          </button>
        )}
      </div>
      {value && !strong && (
        <ul className="mt-2 grid gap-x-3 gap-y-0.5 text-[11px] sm:grid-cols-2">
          {rules.map((r) => (
            <li key={r.code} className={cx('flex items-start gap-1', r.ok ? 'text-green-600' : 'text-red-600')}>
              {r.ok ? <Check className="mt-px size-3 shrink-0" /> : <X className="mt-px size-3 shrink-0" />}{km ? r.km : r.en}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
