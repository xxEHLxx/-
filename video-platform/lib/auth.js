/**
 * Authentification : vérification locale des JWT Supabase, cookies httpOnly,
 * rafraîchissement transparent, contrôle de l'état du compte et de la session.
 */
import crypto from 'node:crypto';
import { jwtVerify, createRemoteJWKSet, decodeProtectedHeader } from 'jose';
import settings from '../settings.js';
import { db, authClient } from './supabase.js';
import { log } from './log.js';
import { unauthorized, forbidden, AppError } from './errors.js';

const P = settings.auth.cookiePrefix;
export const COOKIE_ACCESS = `${P}_at`;
export const COOKIE_REFRESH = `${P}_rt`;

/* ------------------------------------------------------------------ */
/* Jetons signés internes (lecture privée, formulaires)                 */
/* ------------------------------------------------------------------ */
let appSecret = settings.security.appSecret;
if (!appSecret) {
  appSecret = crypto.randomBytes(48).toString('hex');
  if (settings.isProduction) throw new Error('APP_SECRET manquant');
  log.warn('APP_SECRET absent : clé éphémère générée (développement uniquement)');
}
const b64url = (buf) => Buffer.from(buf).toString('base64url');

export function signToken(payload, ttlSeconds) {
  const body = b64url(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + ttlSeconds }));
  const sig = b64url(crypto.createHmac('sha256', appSecret).update(body).digest());
  return `${body}.${sig}`;
}

export function verifyToken(token) {
  if (typeof token !== 'string' || token.length > 4096) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const expected = b64url(crypto.createHmac('sha256', appSecret).update(body).digest());
  const a = Buffer.from(sig); const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!payload.exp || payload.exp < Date.now() / 1000) return null;
    return payload;
  } catch { return null; }
}

/** Hachage salé et tournant (par jour) d'un identifiant réseau, pour dédoublonner sans conserver d'IP. */
export function anonymousKey(ip, ua) {
  const day = new Date().toISOString().slice(0, 10);
  return crypto.createHmac('sha256', appSecret).update(`${day}|${ip}|${ua || ''}`).digest('base64url').slice(0, 22);
}

/* ------------------------------------------------------------------ */
/* Vérification des JWT Supabase                                       */
/* ------------------------------------------------------------------ */
const issuer = `${settings.supabase.url}/auth/v1`;
const hsKey = settings.supabase.jwtSecret ? new TextEncoder().encode(settings.supabase.jwtSecret) : null;
let jwks = null;
const getJwks = () => (jwks ??= createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`), { cooldownDuration: 60_000 }));
const remoteCache = new Map();

export async function verifyAccessToken(token) {
  if (!token || token.length > 8192) return null;
  let header;
  try { header = decodeProtectedHeader(token); } catch { return null; }
  try {
    let payload;
    if (header.alg === 'HS256') {
      if (!hsKey) return verifyRemote(token);
      ({ payload } = await jwtVerify(token, hsKey, { issuer, audience: 'authenticated', algorithms: ['HS256'] }));
    } else {
      ({ payload } = await jwtVerify(token, getJwks(), { issuer, audience: 'authenticated' }));
    }
    if (payload.role !== 'authenticated' || !payload.sub) return null;
    return { id: payload.sub, sessionId: payload.session_id || null, email: payload.email || null, exp: payload.exp };
  } catch (err) {
    if (err.code === 'ERR_JWT_EXPIRED') return { expired: true };
    if (err.code === 'ERR_JWKS_NO_MATCHING_KEY' || err.code === 'ERR_JWKS_TIMEOUT') return verifyRemote(token);
    return null;
  }
}

/** Repli : validation par l'API Auth (mise en cache brève). */
async function verifyRemote(token) {
  const k = crypto.createHash('sha256').update(token).digest('hex');
  const hit = remoteCache.get(k);
  if (hit && hit.until > Date.now()) return hit.value;
  const { data, error } = await db.auth.getUser(token);
  let value = null;
  if (!error && data?.user) {
    const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
    value = { id: data.user.id, sessionId: claims.session_id || null, email: data.user.email, exp: claims.exp };
  } else if (error?.status === 401 || /expired/i.test(error?.message || '')) {
    value = { expired: true };
  }
  remoteCache.set(k, { value, until: Date.now() + 60_000 });
  if (remoteCache.size > 5000) remoteCache.clear();
  return value;
}

/* ------------------------------------------------------------------ */
/* Cookies                                                              */
/* ------------------------------------------------------------------ */
export function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    if (!k || k in out) continue;
    try { out[k] = decodeURIComponent(part.slice(i + 1).trim()); } catch { /* ignore */ }
  }
  return out;
}

function cookieString(name, value, { maxAge, path = '/', httpOnly = true } = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${path}`, 'SameSite=Lax'];
  if (httpOnly) parts.push('HttpOnly');
  if (settings.auth.secureCookies) parts.push('Secure');
  if (maxAge !== undefined) parts.push(`Max-Age=${Math.max(0, Math.floor(maxAge))}`);
  return parts.join('; ');
}

export function setSessionCookies(res, session) {
  res.append('Set-Cookie', cookieString(COOKIE_ACCESS, session.access_token, { maxAge: session.expires_in || 3600 }));
  res.append('Set-Cookie', cookieString(COOKIE_REFRESH, session.refresh_token, {
    maxAge: settings.auth.refreshCookieMaxAgeDays * 86400, path: '/api',
  }));
}

export function clearSessionCookies(res) {
  res.append('Set-Cookie', cookieString(COOKIE_ACCESS, '', { maxAge: 0 }));
  res.append('Set-Cookie', cookieString(COOKIE_REFRESH, '', { maxAge: 0, path: '/api' }));
}

/* ------------------------------------------------------------------ */
/* Rafraîchissement dédoublonné                                         */
/* ------------------------------------------------------------------ */
const refreshing = new Map();
async function refreshSession(refreshToken) {
  if (refreshing.has(refreshToken)) return refreshing.get(refreshToken);
  const p = (async () => {
    const { data, error } = await authClient().auth.refreshSession({ refresh_token: refreshToken });
    if (error || !data?.session) return null;
    return data.session;
  })().finally(() => setTimeout(() => refreshing.delete(refreshToken), 10_000));
  refreshing.set(refreshToken, p);
  return p;
}

/* ------------------------------------------------------------------ */
/* État du compte et de la session (cache court)                        */
/* ------------------------------------------------------------------ */
const accountCache = new Map();
export function invalidateAccount(userId) {
  const prefix = `${userId}|`;
  for (const key of accountCache.keys()) if (key.startsWith(prefix)) accountCache.delete(key);
}

async function loadAccount(userId, sessionId) {
  const key = `${userId}|${sessionId || ''}`;
  const hit = accountCache.get(key);
  if (hit && hit.until > Date.now()) return hit.value;
  const [{ data: profile }, alive] = await Promise.all([
    db.from('profiles').select('id, username, display_name, avatar_path, account_status, status_until, status_reason, restrictions')
      .eq('id', userId).maybeSingle(),
    sessionId ? db.rpc('session_is_active', { p_session: sessionId }).then((r) => (r.error ? true : r.data)) : Promise.resolve(true),
  ]);
  let value = profile ? { ...profile, sessionAlive: alive } : null;
  // Expiration automatique des suspensions temporaires.
  if (value && ['suspended', 'limited'].includes(value.account_status) && value.status_until && new Date(value.status_until) < new Date()) {
    await db.from('profiles').update({ account_status: 'active', status_until: null, status_reason: null }).eq('id', userId);
    value = { ...value, account_status: 'active', status_until: null };
  }
  accountCache.set(key, { value, until: Date.now() + settings.auth.sessionCheckCacheMs });
  if (accountCache.size > 20_000) accountCache.clear();
  return value;
}

/**
 * Middleware : identifie l'utilisateur (facultatif). Ne rejette jamais ;
 * `requireAuth` / `requireActive` imposent ensuite les conditions.
 */
export async function authenticate(req, res, next) {
  req.user = null;
  const cookies = parseCookies(req.headers.cookie);
  const bearer = req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null;
  let token = bearer || cookies[COOKIE_ACCESS];
  let claims = token ? await verifyAccessToken(token) : null;

  if ((!claims || claims.expired) && !bearer && cookies[COOKIE_REFRESH] && req.originalUrl.startsWith('/api/')) {
    const session = await refreshSession(cookies[COOKIE_REFRESH]).catch(() => null);
    if (session) {
      setSessionCookies(res, session);
      token = session.access_token;
      claims = await verifyAccessToken(token);
    } else {
      clearSessionCookies(res);
    }
  }
  if (claims && !claims.expired) {
    const account = await loadAccount(claims.id, claims.sessionId);
    if (account && account.sessionAlive !== false && !['banned', 'deleting'].includes(account.account_status)) {
      req.user = { id: claims.id, sessionId: claims.sessionId, email: claims.email, token, account };
    } else if (account?.account_status === 'banned' || account?.sessionAlive === false) {
      clearSessionCookies(res);
    }
  }
  next();
}

export function requireAuth(req, _res, next) {
  if (!req.user) return next(unauthorized());
  next();
}

/** Exige un compte actif (non suspendu), éventuellement sans restriction précise. */
export function requireActive(restriction) {
  return (req, _res, next) => {
    if (!req.user) return next(unauthorized());
    const a = req.user.account;
    if (a.account_status === 'suspended') {
      return next(new AppError(403, 'account_suspended',
        `Votre compte est suspendu${a.status_until ? ` jusqu'au ${new Date(a.status_until).toLocaleDateString('fr-FR')}` : ''}. Vous pouvez contester cette décision depuis vos paramètres.`));
    }
    if (restriction) {
      const until = a.restrictions?.[restriction];
      if (until && new Date(until) > new Date()) {
        return next(forbidden(`Cette action est temporairement restreinte sur votre compte jusqu'au ${new Date(until).toLocaleString('fr-FR')}.`));
      }
    }
    next();
  };
}
