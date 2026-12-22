// Thin fetch wrapper: adds the bearer token, parses JSON, throws readable errors.
const TOKEN_KEY = 'rccms.token';

export const getToken = () => sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY);
export function setToken(token, remember = false) {
  sessionStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(TOKEN_KEY);
  if (token) (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, token);
}

export class ApiError extends Error {
  constructor(status, message, details) { super(message); this.status = status; this.details = details; }
}

// Absolute URL for a server path, honouring VITE_API_BASE (the hosted API origin). Use it for raw
// fetch() to public endpoints and anywhere a bare "/api/…" path must reach the API, not the SPA host.
export const apiUrl = (path = '') => `${import.meta.env.VITE_API_BASE || ''}${path}`;

let onUnauthorized = () => {};
export const setUnauthorizedHandler = (fn) => { onUnauthorized = fn; };

export async function api(path, { method = 'GET', body, params, raw = false } = {}) {
  // VITE_API_BASE lets a hosted frontend (e.g. GitHub Pages) point at a backend on another
  // origin. Empty -> same origin, which is what local dev (Vite proxy) uses.
  const apiRoot = import.meta.env.VITE_API_BASE || window.location.origin;
  const url = new URL(`/api${path}`, apiRoot);
  if (params) Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, v); });
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  let res;
  try { res = await fetch(url, { method, headers, body: payload }); }
  catch { throw new ApiError(0, 'Cannot reach the server. Is the API running?'); }
  if (raw) {
    if (!res.ok) throw new ApiError(res.status, `Request failed (${res.status})`);
    return res;
  }
  const data = await res.json().catch(() => ({}));
  // Signed out by the server: another device took the account, the token was copied, or maintenance started.
  if (token && (res.status === 401 || (res.status === 503 && data.code === 'MAINTENANCE'))) onUnauthorized(data.code ? `${data.code}|${data.error || ''}` : data.error);
  if (!res.ok) { const e = new ApiError(res.status, data.error || `Request failed (${res.status})`, data.details); e.code = data.code; throw e; }
  return data;
}

api.get = (p, params) => api(p, { params });
api.post = (p, body) => api(p, { method: 'POST', body });
api.put = (p, body) => api(p, { method: 'PUT', body });
api.patch = (p, body) => api(p, { method: 'PATCH', body });
api.del = (p) => api(p, { method: 'DELETE' });

/** Fetch a private file with auth and return an object URL. */
export async function fileUrl(documentId) {
  const res = await api(`/documents/${documentId}/file`, { raw: true });
  return URL.createObjectURL(await res.blob());
}
