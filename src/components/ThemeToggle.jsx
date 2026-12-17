import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Moon, SunMedium } from 'lucide-react';
import { useI18n } from '../lib/i18n.jsx';

const KEY = 'rccms.theme';
const current = () => (document.documentElement.classList.contains('dark') ? 'dark' : 'light');

/** Light / dark switch. The choice is stored locally; the first visit follows the device setting (see index.html). */
export default function ThemeToggle({ className = '' }) {
  const { t } = useI18n();
  const [theme, setTheme] = useState(current);
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#0a1220' : '#172b4d');
  }, [theme]);
  const flip = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem(KEY, next);
    setTheme(next);
  };
  const label = theme === 'dark' ? t('lightMode') : t('darkMode');
  return (
    <button type="button" onClick={flip} title={label} aria-label={label}
      className={`focus-ring relative grid size-10 shrink-0 place-items-center overflow-hidden rounded-xl bg-slate-100 text-slate-600 ring-1 ring-slate-200 transition hover:text-brand-dark ${className}`}>
      <AnimatePresence mode="wait" initial={false}>
        <motion.span key={theme} initial={{ y: 14, rotate: -90, opacity: 0 }} animate={{ y: 0, rotate: 0, opacity: 1 }} exit={{ y: -14, rotate: 90, opacity: 0 }} transition={{ duration: 0.22 }}>
          {theme === 'dark' ? <SunMedium className="size-5 text-brand" /> : <Moon className="size-5" />}
        </motion.span>
      </AnimatePresence>
    </button>
  );
}
