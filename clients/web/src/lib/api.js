// Single place for talking to the Flask backend's document API (/data, see app/data_api.py).
// - API_URL can be overridden with VITE_API_URL. In dev, Vite proxies /data to Flask;
//   in Docker, nginx does.
// - The JWT from login (if any) is sent with every request.
// - apiFetch() has the same signature as fetch(), but takes a path ("/products")
//   and, after any successful write, broadcasts which collection changed so every
//   mounted view (in this tab and in other tabs) can refresh itself.

export const API_URL = (import.meta.env.VITE_API_URL || '/data').replace(/\/$/, '');

const TOKEN_KEY = 'accessToken';
export const setAuthToken = (token) => {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch { /* storage unavailable: requests just go without a token */ }
};
const withAuth = (headers) => {
  const h = new Headers(headers);
  let token = null;
  try { token = localStorage.getItem(TOKEN_KEY); } catch { /* storage unavailable */ }
  if (token) h.set('Authorization', `Bearer ${token}`);
  return h;
};

const listeners = new Set();
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('menotipus-data') : null;

if (channel) {
  channel.onmessage = (e) => listeners.forEach((fn) => fn(e.data));
}

export const onDataChange = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export const notifyDataChange = (resource) => {
  listeners.forEach((fn) => fn(resource));
  channel?.postMessage(resource);
};

const resourceOf = (path) => path.replace(/^\//, '').split(/[/?]/)[0];

// ---- Audit trail: every successful write is recorded in /auditLog ----
let auditActor = null;
export const setAuditActor = (user) => { auditActor = user || null; };

const SENSITIVE_KEYS = ['password', 'pin', 'consumerSecret', 'passKey', 'consumerKey'];
const AUDIT_SUMMARY_KEYS = ['name', 'productName', 'description', 'subject', 'customerName', 'poNumber', 'product', 'status', 'stock', 'total', 'amount', 'quantity', 'planId', 'currency'];
const singular = (r) => ({ businessSettings: 'settings', layaway: 'layaway' }[r] || r.replace(/s$/, ''));

const summarize = (data) => {
  if (!data || typeof data !== 'object') return null;
  const summary = {};
  for (const k of AUDIT_SUMMARY_KEYS) {
    if (data[k] !== undefined && data[k] !== null && !SENSITIVE_KEYS.includes(k)) summary[k] = data[k];
  }
  const s = JSON.stringify(summary);
  return s === '{}' ? null : s.slice(0, 300);
};

const recordAudit = async (method, path, res, requestBody) => {
  const resource = resourceOf(path);
  if (resource === 'auditLog' || resource === 'auth') return;
  let body = null;
  try { body = res.status === 204 ? null : await res.clone().json(); } catch { /* no JSON body */ }
  let sent = null;
  try { sent = typeof requestBody === 'string' ? JSON.parse(requestBody) : null; } catch { /* not JSON */ }
  const idFromPath = path.replace(/^\//, '').split(/[?]/)[0].split('/')[1];
  const action = method === 'DELETE' ? 'DELETE'
    : method === 'POST' ? (resource === 'sales' ? 'SALE' : 'CREATE')
    : 'UPDATE';
  try {
    await fetch(`${API_URL}/auditLog`, {
      method: 'POST',
      headers: withAuth({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        userId: auditActor?.id ?? null,
        userName: auditActor?.name || auditActor?.username || 'Anonymous',
        action,
        resource: singular(resource),
        resourceId: body?.id ?? idFromPath ?? null,
        oldValue: null,
        newValue: action === 'DELETE' ? null : summarize(sent || body),
        timestamp: new Date().toISOString()
      })
    });
    notifyDataChange('auditLog');
  } catch { /* auditing must never break the app */ }
};

export const apiFetch = async (path, options = {}) => {
  const res = await fetch(`${API_URL}${path}`, { ...options, headers: withAuth(options.headers) });
  const method = (options.method || 'GET').toUpperCase();
  if (res.ok && method !== 'GET') {
    notifyDataChange(resourceOf(path));
    recordAudit(method, path, res, options.body);
  }
  return res;
};

// Convenience JSON helpers that throw on HTTP errors.
const json = async (path, method, body) => {
  const res = await apiFetch(path, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`${method} ${path} failed (${res.status})`);
  return res.status === 204 ? null : res.json();
};

export const api = {
  get: (path) => json(path, 'GET'),
  post: (path, body) => json(path, 'POST', body),
  put: (path, body) => json(path, 'PUT', body),
  patch: (path, body) => json(path, 'PATCH', body),
  del: (path) => json(path, 'DELETE'),
};
