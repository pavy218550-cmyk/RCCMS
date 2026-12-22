import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, getToken, setToken, setUnauthorizedHandler } from './api.js';
import { useI18n, useEnum } from './i18n.jsx';
import { newVersionAvailable } from './version.js';
import { applyBranding } from './branding.js';

const AuthCtx = createContext(null);

export function AuthProvider({ children }) {
  const [state, setState] = useState({ loading: true, user: null, permissions: {}, company: null });
  const [lookups, setLookups] = useState(null);
  const [currency, setCurrencyState] = useState(() => localStorage.getItem('rccms.currency') || 'USD');

  const load = useCallback(async () => {
    if (!getToken()) { setState({ loading: false, user: null, permissions: {}, company: null }); return; }
    try {
      const [me, company] = await Promise.all([api.get('/auth/me'), api.get('/settings/public')]);
      setState({ loading: false, user: me.user, permissions: me.permissions, company });
    } catch {
      setToken(null);
      setState({ loading: false, user: null, permissions: {}, company: null });
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  // Apply the super admin's chosen logo colour / dark colour / animations app-wide whenever settings load.
  useEffect(() => { applyBranding(state.company); }, [state.company]);
  // Signed out by the server (expired, password changed elsewhere, token used from another device…): the login page says why.
  useEffect(() => setUnauthorizedHandler((why) => { if (why) sessionStorage.setItem('rccms.kicked', why); setToken(null); setState((s) => ({ ...s, user: null })); }), []);

  const login = useCallback(async (token, remember) => {
    setToken(token, remember);
    // The app was updated while this tab sat on the login screen: load the new version (the token is already saved).
    if (await newVersionAvailable()) { window.location.reload(); return; }
    setLookups(null); await load();
  }, [load]);
  const logout = useCallback(() => { sessionStorage.removeItem('rccms.started'); setToken(null); setLookups(null); setState({ loading: false, user: null, permissions: {}, company: null }); }, []);

  const refreshLookups = useCallback(async () => { const l = await api.get('/lookups'); setLookups(l); return l; }, []);
  useEffect(() => { if (state.user && !lookups) refreshLookups().catch(() => {}); }, [state.user, lookups, refreshLookups]);

  const can = useCallback((module, action = 'view') => !!state.permissions?.[module]?.[action], [state.permissions]);
  const setCurrency = (c) => { localStorage.setItem('rccms.currency', c); setCurrencyState(c); };
  const rate = state.company?.exchange_rate || 4100;

  const value = useMemo(() => ({ ...state, login, logout, reload: load, can, lookups, refreshLookups, currency, setCurrency, rate }),
    [state, login, logout, load, can, lookups, refreshLookups, currency, rate]);
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => useContext(AuthCtx);

/** Display name of a role code in the current language (works for custom roles too). */
export function useRoleLabel() {
  const ctx = useContext(AuthCtx);
  const { lang } = useI18n();
  const enumLabel = useEnum();
  return useCallback((code) => {
    const r = ctx?.lookups?.roles?.find((x) => x.code === code);
    if (!r) return enumLabel(code);
    return lang === 'km' ? (r.name_km || r.name_en) : (r.name_en || r.name_km);
  }, [ctx?.lookups, lang, enumLabel]);
}
