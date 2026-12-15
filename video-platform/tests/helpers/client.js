/**
 * Client HTTP de test qui se comporte comme le navigateur : cookies, en-tête client, origine.
 */
import crypto from 'node:crypto';

export class Client {
  constructor(base) {
    this.base = base;
    this.cookies = new Map();
  }

  cookieHeader() {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
  }

  storeCookies(res) {
    for (const c of res.headers.getSetCookie?.() || []) {
      const [pair] = c.split(';');
      const i = pair.indexOf('=');
      const name = pair.slice(0, i); const value = pair.slice(i + 1);
      if (!value || /max-age=0|expires=thu, 01 jan 1970/i.test(c)) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }

  async req(method, url, { json, body, headers = {}, raw = false, origin = this.base, client = 'web' } = {}) {
    const h = { ...headers };
    if (origin) h.Origin = origin;
    if (client) h['X-Ondo-Client'] = client;
    if (this.cookies.size) h.Cookie = this.cookieHeader();
    let payload = body;
    if (json !== undefined) { h['Content-Type'] = 'application/json'; payload = JSON.stringify(json); }
    const res = await fetch(this.base + url, { method, headers: h, body: payload, redirect: 'manual' });
    this.storeCookies(res);
    if (raw) return res;
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    return { status: res.status, data, headers: res.headers };
  }

  get(url, o) { return this.req('GET', url, o); }
  post(url, json, o = {}) { return this.req('POST', url, { ...o, json }); }
  patch(url, json, o = {}) { return this.req('PATCH', url, { ...o, json }); }
  put(url, json, o = {}) { return this.req('PUT', url, { ...o, json }); }
  del(url, json, o = {}) { return this.req('DELETE', url, { ...o, json }); }
}

export const uniq = () => crypto.randomBytes(4).toString('hex');
export const STRONG_PASSWORD = 'Vague-Lente-42-Cobalt';

/** Inscription complète (avec jeton de formulaire et délai minimal). */
export async function signup(base, { username = `t${uniq()}`, email, password = STRONG_PASSWORD, displayName } = {}) {
  const c = new Client(base);
  const { data: ft } = await c.get('/api/auth/form-token');
  await new Promise((r) => setTimeout(r, 2600));
  const res = await c.post('/api/auth/signup', {
    email: email || `${username}@example.test`, password, username, display_name: displayName || username,
    form_token: ft.token, accept_terms: true, website: '',
  });
  if (res.status !== 201) throw new Error(`signup ${res.status} ${JSON.stringify(res.data)}`);
  c.user = res.data.user;
  c.password = password;
  c.email = email || `${username}@example.test`;
  return c;
}

export async function waitFor(fn, { timeout = 60_000, interval = 500, what = 'condition' } = {}) {
  const deadline = Date.now() + timeout;
  let last;
  for (;;) {
    last = await fn();
    if (last) return last;
    if (Date.now() > deadline) throw new Error(`Délai dépassé en attendant : ${what}`);
    await new Promise((r) => setTimeout(r, interval));
  }
}
