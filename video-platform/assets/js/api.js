/**
 * Client de l'API Ondo. Les sessions sont portées par des cookies httpOnly :
 * aucun jeton n'est accessible au JavaScript de la page.
 * L'en-tête X-Ondo-Client fait partie de la protection CSRF.
 */
export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const listeners = new Set();
/** Abonnement aux pertes de session (401) pour mettre l'interface à jour. */
export const onUnauthorized = (fn) => listeners.add(fn);

export async function api(method, path, body, { raw = false, headers = {}, signal, keepalive = false } = {}) {
  const h = { 'X-Ondo-Client': 'web', Accept: 'application/json', ...headers };
  let payload;
  if (body instanceof Blob || body instanceof ArrayBuffer || typeof body === 'string') {
    payload = body;
  } else if (body !== undefined) {
    h['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(path, { method, headers: h, body: payload, credentials: 'same-origin', signal, keepalive });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ApiError(0, 'network', 'Connexion impossible. Vérifiez votre accès à Internet puis réessayez.');
  }
  if (raw) return res;
  if (res.status === 204) return null;
  let data = null;
  const text = await res.text();
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  if (!res.ok) {
    const e = data?.error || {};
    if (res.status === 401) for (const fn of listeners) fn();
    throw new ApiError(res.status, e.code || 'error', e.message || `Erreur ${res.status}`, e.details);
  }
  return data;
}

export const get = (p, o) => api('GET', p, undefined, o);
export const post = (p, b, o) => api('POST', p, b, o);
export const patch = (p, b, o) => api('PATCH', p, b, o);
export const put = (p, b, o) => api('PUT', p, b, o);
export const del = (p, b, o) => api('DELETE', p, b, o);

/** Construit une chaîne de requête en ignorant les valeurs vides. */
export function qs(params) {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') u.set(k, v);
  const s = u.toString();
  return s ? `?${s}` : '';
}

/** Envoi fiable en fin de page (historique, vues) : sendBeacon sinon fetch keepalive. */
export function beacon(path, data) {
  const body = JSON.stringify(data || {});
  if (navigator.sendBeacon && navigator.sendBeacon(path, new Blob([body], { type: 'text/plain' }))) return;
  fetch(path, { method: 'POST', body, keepalive: true, credentials: 'same-origin', headers: { 'Content-Type': 'text/plain' } }).catch(() => {});
}
