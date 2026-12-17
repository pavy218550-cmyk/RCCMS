import { motion } from 'framer-motion';
import { useI18n } from '../lib/i18n.jsx';
import { api, getToken } from '../lib/api.js';
import { FlagEN, FlagKH } from './brand.jsx';

/** Segmented EN | ខ្មែរ switch. Remembers the choice locally and on the user's account when signed in. */
export default function LangSwitch({ dark = false, className = '' }) {
  const { lang, setLang } = useI18n();
  const choose = (l) => {
    if (l === lang) return;
    setLang(l);
    if (getToken()) api.put('/auth/language', { language: l }).catch(() => {});
  };
  const opts = [
    { v: 'en', label: 'EN', title: 'English', cls: 'font-sans tracking-wide' },
    { v: 'km', label: 'ខ្មែរ', title: 'ភាសាខ្មែរ', cls: 'font-khmer' },
  ];
  return (
    <div role="radiogroup" aria-label="Language / ភាសា"
      className={`relative inline-flex h-10 shrink-0 items-center rounded-xl p-1 ${dark ? 'bg-white/10 ring-1 ring-white/15' : 'bg-slate-100 ring-1 ring-slate-200'} ${className}`}>
      {opts.map((o) => {
        const active = lang === o.v;
        return (
          <button key={o.v} type="button" role="radio" aria-checked={active} title={o.title} onClick={() => choose(o.v)}
            className={`focus-ring relative z-10 flex h-8 min-w-11 items-center justify-center gap-1.5 rounded-lg px-2.5 text-[13px] font-bold transition-colors ${o.cls}
              ${active ? (dark ? 'text-navy-900' : 'text-navy-800') : (dark ? 'text-white/70 hover:text-white' : 'text-slate-500 hover:text-slate-800')}`}>
            {active && <motion.span layoutId={`lang-pill-${dark ? 'd' : 'l'}`} transition={{ type: 'spring', stiffness: 500, damping: 34 }}
              className={`absolute inset-0 -z-10 rounded-lg shadow-sm ${dark ? 'bg-brand' : 'bg-white ring-1 ring-slate-200'}`} />}
            {o.v === 'km' ? <FlagKH /> : <FlagEN />}
            <span className={o.v === 'km' ? 'leading-none pt-0.5' : 'leading-none'}>{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}
