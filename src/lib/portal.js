// Client-side state for the customer portal: saved/favourite projects and a "request a quote" cart.
// Both live in localStorage so they survive reloads, and a window event keeps every component
// (nav badges + the pages) in sync without a global store.
import { useCallback, useEffect, useState } from 'react';

const FAV_KEY = 'rccms.portal.favorites';
const CART_KEY = 'rccms.portal.quote';
const EVT = 'rccms:portal';

function read(key) {
  try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
}
function write(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch { /* ignore */ }
  window.dispatchEvent(new CustomEvent(EVT, { detail: { key } }));
}

function useStored(key, initial) {
  const [val, setVal] = useState(() => read(key) ?? initial);
  useEffect(() => {
    const on = (e) => { if (!e.detail || e.detail.key === key) setVal(read(key) ?? initial); };
    window.addEventListener(EVT, on);
    window.addEventListener('storage', on);
    return () => { window.removeEventListener(EVT, on); window.removeEventListener('storage', on); };
  }, [key]); // eslint-disable-line
  return [val, (next) => write(key, next)];
}

// ----------------------------------------------------------------- favourite projects
export function useFavorites() {
  const [ids, set] = useStored(FAV_KEY, []);
  const list = Array.isArray(ids) ? ids : [];
  const has = useCallback((id) => list.includes(String(id)), [list]);
  const toggle = useCallback((id) => {
    const s = String(id);
    set(list.includes(s) ? list.filter((x) => x !== s) : [...list, s]);
  }, [list]); // eslint-disable-line
  const clear = useCallback(() => set([]), []); // eslint-disable-line
  return { ids: list, count: list.length, has, toggle, clear };
}

// ----------------------------------------------------------------- quote / RFQ cart
export function useQuote() {
  const [items, set] = useStored(CART_KEY, []);
  const list = Array.isArray(items) ? items : [];
  const has = useCallback((id) => list.some((x) => x.id === String(id)), [list]);
  const add = useCallback((svc) => {
    const id = String(svc.id);
    if (list.some((x) => x.id === id)) return;
    set([...list, {
      id, qty: 1,
      name_en: svc.name_en || svc.name_km || '', name_km: svc.name_km || svc.name_en || '',
      unit_en: svc.unit_en || '', unit_km: svc.unit_km || '',
      price_from: svc.price_from ?? null, price_to: svc.price_to ?? null,
    }]);
  }, [list]); // eslint-disable-line
  const remove = useCallback((id) => set(list.filter((x) => x.id !== String(id))), [list]); // eslint-disable-line
  const setQty = useCallback((id, qty) => set(list.map((x) => (x.id === String(id) ? { ...x, qty: Math.max(1, Number(qty) || 1) } : x))), [list]); // eslint-disable-line
  const clear = useCallback(() => set([]), []); // eslint-disable-line
  const toggle = useCallback((svc) => (has(svc.id) ? remove(svc.id) : add(svc)), [has, add, remove]);
  const estimate = list.reduce((sum, x) => {
    const unit = x.price_from ?? x.price_to;
    return unit != null ? sum + Number(unit) * (x.qty || 1) : sum;
  }, 0);
  return { items: list, count: list.length, has, add, remove, setQty, clear, toggle, estimate };
}

// ----------------------------------------------------------------- office open / closed
// Derives a live "open now" flag from the company work hours (strings like "08:00"/"17:00").
export function useOpenStatus(company) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(id);
  }, []);
  const toMin = (s) => {
    if (!s) return null;
    const m = String(s).match(/(\d{1,2}):(\d{2})/);
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  };
  const start = toMin(company?.work_start) ?? 8 * 60;
  const end = toMin(company?.work_end) ?? 17 * 60;
  const cur = now.getHours() * 60 + now.getMinutes();
  const weekday = now.getDay() >= 1 && now.getDay() <= 6; // Mon–Sat
  const open = weekday && cur >= start && cur < end;
  return { open, start: company?.work_start || '08:00', end: company?.work_end || '17:00' };
}
