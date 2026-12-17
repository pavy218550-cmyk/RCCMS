import Decimal from 'decimal.js';

// Display-only formatting. All money arithmetic that matters happens on the server in exact decimals.
export const D = (v) => new Decimal(v == null || v === '' ? 0 : v);

export function money(amount, currency = 'USD', { compact = false } = {}) {
  if (amount == null || amount === '') return '—';
  const n = Number(amount);
  if (currency === 'KHR') {
    if (compact && Math.abs(n) >= 1e6) return `${(n / 1e6).toFixed(1)}M ៛`;
    return `${Math.round(n).toLocaleString('en-US')} ៛`;
  }
  if (compact && Math.abs(n) >= 1e3) return `$${(n / 1e3).toFixed(n >= 1e5 ? 0 : 1)}k`;
  return `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** Show a USD amount in the user's chosen display currency using the current rate. */
export function display(usd, displayCurrency, rate, opts) {
  if (usd == null) return '—';
  if (displayCurrency === 'KHR') return money(D(usd).mul(rate || 4100).toNumber(), 'KHR', opts);
  return money(usd, 'USD', opts);
}

export const num = (v, dp = 0) => (v == null ? '—' : Number(v).toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp }));

const KM_DIGITS = '០១២៣៤៥៦៧៨៩';
export const khDigits = (s) => String(s).replace(/\d/g, (d) => KM_DIGITS[d]);
const KM_MONTHS = ['មករា', 'កុម្ភៈ', 'មីនា', 'មេសា', 'ឧសភា', 'មិថុនា', 'កក្កដា', 'សីហា', 'កញ្ញា', 'តុលា', 'វិច្ឆិកា', 'ធ្នូ'];
const EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function date(v, lang = 'en') {
  if (!v) return '—';
  const s = String(v).slice(0, 10);
  const [y, m, d] = s.split('-');
  if (!m) return s;
  return lang === 'km' ? `${khDigits(Number(d))} ${KM_MONTHS[m - 1]} ${khDigits(y)}` : `${d} ${EN_MONTHS[m - 1]} ${y}`;
}
export function monthLabel(ym, lang = 'en', short = false) {
  if (!ym) return '—';
  const [y, m] = ym.split('-');
  if (lang === 'km') return short ? KM_MONTHS[m - 1] : `${KM_MONTHS[m - 1]} ${khDigits(y)}`;
  return short ? EN_MONTHS[m - 1] : `${EN_MONTHS[m - 1]} ${y}`;
}
/** ISO timestamp → HH:MM in Cambodia time */
export function time(v) {
  if (!v) return '—';
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Phnom_Penh', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(v));
}
export function dateTime(v, lang = 'en') {
  if (!v) return '—';
  const d = new Date(v);
  const local = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Phnom_Penh' }).format(d);
  return `${date(local, lang)} ${time(v)}`;
}
export const todayKH = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Phnom_Penh' }).format(new Date());
export const thisMonth = () => todayKH().slice(0, 7);
export function ago(v, lang = 'en') {
  const s = Math.round((Date.now() - new Date(v).getTime()) / 1000);
  const units = [[86400, 'd', 'ថ្ងៃ'], [3600, 'h', 'ម៉ោង'], [60, 'm', 'នាទី']];
  for (const [sec, en, km] of units) if (s >= sec) return lang === 'km' ? `${Math.floor(s / sec)} ${km}មុន` : `${Math.floor(s / sec)}${en} ago`;
  return lang === 'km' ? 'ឥឡូវនេះ' : 'just now';
}
export const initials = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
