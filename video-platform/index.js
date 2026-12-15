/**
 * index.js — point d'entrée d'Ondo.
 *
 * Rôles : `node index.js` (web + worker + maintenance), `--role=web`, `--role=worker`.
 *
 * Plan du fichier
 *   1. Démarrage, middlewares et sécurité
 *   2. Utilitaires de réponse (cartes vidéo, URLs, accès)
 *   3. Configuration, santé, supervision interne
 *   4. Authentification et compte
 *   5. Profils, chaînes, abonnements, blocages
 *   6. Upload direct vers R2 (multipart présigné)
 *   7. Vidéos : détails, édition, publication, lecture, sous-titres, accès privés
 *   8. Réactions, vues, historique, à regarder plus tard
 *   9. Commentaires
 *  10. Playlists
 *  11. Découverte : accueil, tendances, catégories, recherche, recommandations
 *  12. Notifications, signalements, recours
 *  13. Studio
 *  14. Pages (SPA, Open Graph, sitemap) et gestion des erreurs
 *  15. Lancement et arrêt propre
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import helmet from 'helmet';
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import settings, { publicConfig, validateSettings } from './settings.js';
import { log } from './lib/log.js';
import { AppError, badRequest, notFound, forbidden, conflict, check, unavailable } from './lib/errors.js';
import * as v from './lib/validate.js';
import { db, rpc, authClient, storageUrl, uploadImage, removeStoredPaths } from './lib/supabase.js';
import {
  authenticate, requireAuth, requireActive, setSessionCookies, clearSessionCookies, signToken, verifyToken,
  anonymousKey, invalidateAccount, parseCookies, COOKIE_REFRESH,
} from './lib/auth.js';
import * as r2 from './lib/r2.js';
import { processImage } from './lib/images.js';
import { toWebVtt } from './lib/media.js';
import * as moderation from './lib/moderation.js';
import * as stats from './lib/stats.js';
import { startWorker, stopWorker, workerState } from './lib/worker.js';
import * as maintenance from './lib/maintenance.js';

/* =================================================================== */
/* 1. Démarrage, middlewares et sécurité                                */
/* =================================================================== */
const roleArg = process.argv.find((a) => a.startsWith('--role='));
const ROLE = roleArg ? roleArg.slice(7) : settings.server.role;
const RUN_WEB = ROLE === 'all' || ROLE === 'web';
const RUN_WORKER = ROLE === 'all' || ROLE === 'worker';

const problems = validateSettings(ROLE);
if (problems.length) {
  for (const p of problems) log.error(`configuration: ${p}`);
  if (settings.isProduction || !process.env.ONDO_ALLOW_INCOMPLETE_CONFIG) {
    log.error('Configuration incomplète : démarrage interrompu (voir README, section Configuration).');
    process.exit(1);
  }
}

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', settings.server.trustProxy);
app.set('etag', 'strong');

const PUBLIC_DIR = path.join(settings.root, 'public');
const ASSETS_DIR = path.join(settings.root, 'assets');
const supabaseOrigin = settings.supabase.url ? new URL(settings.supabase.url).origin : null;
const r2PublicOrigin = settings.r2.publicBaseUrl ? new URL(settings.r2.publicBaseUrl).origin : null;
const r2ApiOrigin = settings.r2.endpoint ? new URL(settings.r2.endpoint).origin
  : settings.r2.accountId ? `https://${settings.r2.accountId}.r2.cloudflarestorage.com` : null;
const r2BucketOrigins = r2ApiOrigin && !settings.r2.forcePathStyle
  ? [settings.r2.privateBucket, settings.r2.publicBucket].map((b) => r2ApiOrigin.replace('https://', `https://${b}.`)) : [];
const mediaOrigins = [...new Set([r2PublicOrigin, r2ApiOrigin, ...r2BucketOrigins].filter(Boolean))];

app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'"],
      imgSrc: ["'self'", 'data:', 'blob:', ...[supabaseOrigin, ...mediaOrigins].filter(Boolean)],
      mediaSrc: ["'self'", 'blob:', ...mediaOrigins],
      connectSrc: ["'self'", ...mediaOrigins],
      fontSrc: ["'self'"],
      workerSrc: ["'self'", 'blob:'],
      frameAncestors: ["'none'"],
      formAction: ["'self'"],
      baseUri: ["'self'"],
      objectSrc: ["'none'"],
      ...(settings.isProduction ? { upgradeInsecureRequests: [] } : {}),
    },
  },
  crossOriginEmbedderPolicy: false,
  crossOriginResourcePolicy: { policy: 'same-site' },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  hsts: settings.isProduction ? { maxAge: 31536000, includeSubDomains: true } : false,
}));
app.use((req, res, next) => {
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  req.id = crypto.randomUUID();
  res.setHeader('X-Request-Id', req.id);
  const t0 = process.hrtime.bigint();
  res.on('finish', () => {
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    if (req.path.startsWith('/api/') || res.statusCode >= 500) {
      const level = res.statusCode >= 500 ? 'error' : ms > 1500 ? 'warn' : 'debug';
      log[level]('http', { id: req.id, method: req.method, path: req.path, status: res.statusCode, ms: Math.round(ms) });
    }
  });
  next();
});

// Limitation des requêtes : par utilisateur si connecté, sinon par adresse IP (IPv6 regroupé en /56).
const keyGen = (req) => (req.user ? `u:${req.user.id}` : `ip:${ipKeyGenerator(req.ip || '')}`);
const limiter = (name, extra = {}) => {
  const c = settings.security.rateLimits[name];
  return rateLimit({
    windowMs: c.windowMs, limit: c.max, standardHeaders: 'draft-7', legacyHeaders: false, keyGenerator: keyGen,
    handler: (_req, _res, next) => next(new AppError(429, 'rate_limited', 'Trop de requêtes. Merci de patienter un instant avant de réessayer.')),
    ...extra,
  });
};
const RL = Object.fromEntries(Object.keys(settings.security.rateLimits).map((k) => [k, limiter(k)]));
const RL_LOGIN_EMAIL = rateLimit({
  windowMs: settings.security.rateLimits.loginAccount.windowMs, limit: settings.security.rateLimits.loginAccount.max, standardHeaders: false, legacyHeaders: false, skipSuccessfulRequests: true,
  keyGenerator: (req) => `login:${crypto.createHash('sha256').update(String(req.body?.email || '').toLowerCase()).digest('hex')}`,
  handler: (_req, _res, next) => next(new AppError(429, 'rate_limited', 'Trop de tentatives de connexion pour ce compte. Réessayez dans 15 minutes.')),
});

const jsonBody = express.json({ limit: settings.server.requestBodyLimit, strict: true });
const rawImage = express.raw({ type: () => true, limit: settings.images.maxUploadBytes });
const rawText = express.raw({ type: () => true, limit: 2 * 1024 * 1024 });

// Protection CSRF : les requêtes qui modifient l'état doivent venir de notre origine
// et porter l'en-tête X-Ondo-Client (impossible à poser cross-origin sans pré-vol CORS refusé).
const allowedOrigins = new Set(settings.security.allowedOrigins.map((o) => o.replace(/\/+$/, '')));
function csrfGuard(req, _res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  // Une requête portant un en-tête Authorization ne peut pas être forgée par un site tiers (pré-vol CORS refusé).
  if (req.headers.authorization) return next();
  let origin = req.headers.origin;
  if (!origin || origin === 'null') {
    // Repli pour les navigateurs qui omettent Origin sur certaines requêtes même-origine (sendBeacon…).
    const ref = req.headers.referer;
    try { origin = ref ? new URL(ref).origin : null; } catch { origin = null; }
    if (!origin && req.headers['sec-fetch-site'] === 'same-origin') origin = [...allowedOrigins][0];
  }
  // Monté sur /api : req.path est relatif (« /history », « /videos/:id/view »).
  const beacon = req.path === '/history' || /^\/videos\/[^/]+\/view$/.test(req.path);
  if (!origin) return next(forbidden('Origine de la requête manquante.'));
  if (!allowedOrigins.has(origin)) return next(forbidden('Origine de la requête refusée.'));
  if (!beacon && req.headers['x-ondo-client'] !== 'web') return next(forbidden('En-tête client manquant.'));
  next();
}

app.use('/api', csrfGuard, RL.global, (req, res, next) => { res.setHeader('Cache-Control', settings.cache.privateCacheControl); next(); });
app.use('/api', (req, res, next) => authenticate(req, res, next).catch(next));

/** Petit utilitaire : exécute une tâche de fond sans bloquer la réponse. */
function background(name, fn) {
  setImmediate(() => { Promise.resolve().then(fn).catch((err) => log.warn(`background ${name} failed`, { error: err })); });
}

/* =================================================================== */
/* 2. Utilitaires de réponse                                            */
/* =================================================================== */
const PRIVATE_IMAGE_TTL = 3600;

/** URLs d'une miniature (grande + petite). Les miniatures privées utilisent des URLs signées. */
async function thumbUrls(paths) {
  const out = new Map();
  const priv = [];
  for (const p of new Set(paths.filter(Boolean))) {
    const pub = storageUrl(p);
    if (pub) out.set(p, { large: pub, small: storageUrl(p.replace(/\.webp$/, '-sm.webp')) });
    else priv.push(p);
  }
  if (priv.length) {
    const objs = priv.flatMap((p) => [p, p.replace(/\.webp$/, '-sm.webp')]).map((p) => p.slice(p.indexOf('/') + 1));
    const { data } = await db.storage.from('private-media').createSignedUrls(objs, PRIVATE_IMAGE_TTL);
    const byPath = new Map((data || []).map((d) => [d.path, d.signedUrl]));
    for (const p of priv) {
      const o = p.slice(p.indexOf('/') + 1);
      out.set(p, { large: byPath.get(o) || null, small: byPath.get(o.replace(/\.webp$/, '-sm.webp')) || byPath.get(o) || null });
    }
  }
  return out;
}

async function cards(rows) {
  const urls = await thumbUrls(rows.map((r) => r.thumbnail_path));
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    description: r.description_excerpt,
    duration: r.duration,
    visibility: r.visibility,
    publishedAt: r.published_at,
    createdAt: r.created_at,
    views: Number(r.view_count || 0),
    likes: Number(r.like_count || 0),
    maxHeight: r.max_height || 0,
    categoryId: r.category_id,
    thumbnail: urls.get(r.thumbnail_path) || null,
    channel: { id: r.channel_id, name: r.channel_name, slug: r.channel_slug, avatar: storageUrl(r.channel_avatar_path), subscribers: r.channel_subscribers },
  }));
}

const avatar = (p) => storageUrl(p);

async function getVideoRow(id) {
  const { data } = await db.from('videos').select('*').eq('id', id).is('deleted_at', null).maybeSingle();
  return data;
}

async function requireOwnedVideo(id, userId) {
  const video = await getVideoRow(v.uuid(id, 'vidéo'));
  if (!video) throw notFound('Vidéo introuvable.');
  if (video.owner_id !== userId) throw forbidden();
  return video;
}

async function canView(videoId, viewerId) {
  return rpc('can_view_video', { p_video: videoId, p_viewer: viewerId || null });
}

async function blockedBetween(a, b) {
  if (!a || !b) return false;
  const { count } = await db.from('user_blocks').select('id', { count: 'exact', head: true })
    .or(`and(blocker_id.eq.${a},blocked_id.eq.${b}),and(blocker_id.eq.${b},blocked_id.eq.${a})`);
  return (count || 0) > 0;
}

function seedFor(req) {
  // Graine stable sur une heure pour paginer sans doublons, différente d'un utilisateur à l'autre.
  const hour = Math.floor(Date.now() / 3600_000);
  return `${req.user?.id || anonymousKey(req.ip, req.headers['user-agent'])}:${hour}:${req.query.refresh || ''}`;
}

/* =================================================================== */
/* 3. Configuration, santé, supervision interne                         */
/* =================================================================== */
let categoriesCache = { at: 0, data: [] };
async function categories() {
  if (Date.now() - categoriesCache.at < 300_000 && categoriesCache.data.length) return categoriesCache.data;
  const rows = check(await db.from('categories').select('id, slug, name, description, icon, position').order('position'), 'categories');
  categoriesCache = { at: Date.now(), data: rows };
  return rows;
}

app.get('/api/config', async (_req, res) => {
  res.setHeader('Cache-Control', `public, max-age=${settings.cache.apiPublicMaxAge}`);
  res.json({ ...publicConfig(), categories: await categories() });
});

app.get('/api/health', (_req, res) => res.json({ ok: true }));

function internalAuth(req, _res, next) {
  const token = settings.security.maintenanceToken;
  const given = (req.headers.authorization || '').replace(/^Bearer /, '');
  if (!token || given.length !== token.length || !crypto.timingSafeEqual(Buffer.from(given), Buffer.from(token))) return next(notFound());
  next();
}

app.get('/internal/status', internalAuth, async (_req, res) => {
  const [usage, jobs, alerts, health] = await Promise.all([
    rpc('storage_usage_summary'),
    db.from('processing_jobs').select('id, job_type, status, stage, progress, attempts, error_code, updated_at').in('status', ['queued', 'running', 'failed']).order('updated_at', { ascending: false }).limit(50),
    db.from('system_alerts').select('*').is('resolved_at', null).order('created_at', { ascending: false }),
    maintenance.checkHealth(),
  ]);
  const { data: lastMetrics } = await db.from('system_metrics').select('value, recorded_at').eq('metric', 'snapshot').order('recorded_at', { ascending: false }).limit(1).maybeSingle();
  res.json({ role: ROLE, health, storage: usage, jobs: jobs.data, alerts: alerts.data, worker: workerState(), maintenance: maintenance.maintenanceState(), metrics: lastMetrics, r2Ops: r2.opCounters });
});

app.post('/internal/maintenance/:task', internalAuth, async (req, res) => {
  const tasks = {
    reconcile: maintenance.reconcileStorage, uploads: maintenance.cleanupExpiredUploads, stalled: maintenance.requeueStalledJobs,
    metrics: maintenance.collectMetrics, retention: maintenance.applyRetention, moderation: maintenance.sweepModeration,
    discovery: () => maintenance.refreshDiscovery('all'),
  };
  const fn = tasks[req.params.task];
  if (!fn) throw notFound();
  res.json({ ok: true, result: await fn() });
});

/* =================================================================== */
/* 4. Authentification et compte                                        */
/* =================================================================== */
function sessionPayload(user, profile, channel, prefs, unread) {
  return {
    id: user.id,
    email: user.email,
    username: profile.username,
    displayName: profile.display_name,
    avatar: avatar(profile.avatar_path),
    banner: avatar(profile.banner_path),
    biography: profile.biography,
    accountStatus: profile.account_status,
    statusUntil: profile.status_until,
    restrictions: profile.restrictions,
    privacy: profile.privacy_settings,
    createdAt: profile.created_at,
    channel: channel ? { id: channel.id, name: channel.name, slug: channel.slug, avatar: avatar(channel.avatar_path) } : null,
    preferences: prefs,
    unreadNotifications: unread,
  };
}

async function loadMe(userId, email) {
  const [{ data: profile }, { data: channel }, { data: prefs }, { count }] = await Promise.all([
    db.from('profiles').select('*').eq('id', userId).single(),
    db.from('channels').select('id, name, slug, avatar_path').eq('owner_id', userId).eq('is_primary', true).maybeSingle(),
    db.from('user_preferences').select('*').eq('user_id', userId).maybeSingle(),
    db.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', userId).is('read_at', null),
  ]);
  return sessionPayload({ id: userId, email }, profile, channel, prefs, count || 0);
}

app.get('/api/auth/form-token', (_req, res) => {
  res.json({ token: signToken({ t: Date.now(), n: crypto.randomBytes(6).toString('hex') }, 3600) });
});

app.get('/api/auth/username-available', RL.search, async (req, res) => {
  let name;
  try { name = v.username(req.query.u); } catch (err) { return res.json({ available: false, reason: err.message }); }
  const { count } = await db.from('profiles').select('id', { count: 'exact', head: true }).ilike('username', name);
  res.json({ available: !count, reason: count ? 'Cet identifiant est déjà utilisé.' : null });
});

app.post('/api/auth/signup', RL.signup, jsonBody, async (req, res) => {
  const b = req.body || {};
  // Anti-robots : champ piège invisible + délai minimal de remplissage + jeton signé.
  if (b.website) throw badRequest('bot_detected', 'Inscription refusée.');
  const ft = verifyToken(b.form_token);
  if (!ft || Date.now() - ft.t < settings.auth.signupMinFillMs) throw badRequest('form_expired', 'Le formulaire a expiré ou a été envoyé trop vite. Rechargez la page et réessayez.');
  if (b.accept_terms !== true) throw badRequest('terms_required', 'Vous devez accepter les conditions d’utilisation et les règles communautaires.');
  const email = v.email(b.email);
  const username = v.username(b.username);
  const displayName = v.text(b.display_name || username, { field: 'nom public', min: 1, max: 60 });
  v.password(b.password, [username, email.split('@')[0]]);
  const identity = await moderation.screenIdentityText({ nom: displayName, identifiant: username });
  if (identity.blocked) throw badRequest('name_refused', 'Ce nom ne respecte pas les règles communautaires (usurpation, insulte ou contenu interdit).');
  const { count } = await db.from('profiles').select('id', { count: 'exact', head: true }).ilike('username', username);
  if (count) throw conflict('username_taken', 'Cet identifiant est déjà utilisé.');

  const created = await db.auth.admin.createUser({
    email, password: b.password, email_confirm: true, user_metadata: { username, display_name: displayName },
  });
  if (created.error) {
    if (/already|registered|exists/i.test(created.error.message)) throw conflict('email_taken', 'Un compte existe déjà avec cette adresse e-mail.');
    if (/password/i.test(created.error.message)) throw badRequest('weak_password', 'Mot de passe refusé par le service d’authentification : choisissez-en un plus robuste.');
    throw new Error(`createUser: ${created.error.message}`);
  }
  const { data, error } = await authClient().auth.signInWithPassword({ email, password: b.password });
  if (error) throw new Error(`signIn after signup: ${error.message}`);
  setSessionCookies(res, data.session);
  res.status(201).json({ user: await loadMe(data.user.id, email) });
});

app.post('/api/auth/login', RL.login, jsonBody, RL_LOGIN_EMAIL, async (req, res) => {
  const email = v.email(req.body?.email);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!password || password.length > 256) throw badRequest('invalid_credentials', 'Adresse e-mail ou mot de passe incorrect.');
  const { data, error } = await authClient().auth.signInWithPassword({ email, password });
  if (error || !data?.session) {
    await new Promise((r) => setTimeout(r, 300 + Math.random() * 300)); // atténue l'énumération par chronométrage
    throw new AppError(401, 'invalid_credentials', 'Adresse e-mail ou mot de passe incorrect.');
  }
  const { data: profile } = await db.from('profiles').select('account_status, status_until').eq('id', data.user.id).single();
  if (profile?.account_status === 'banned' || profile?.account_status === 'deleting') {
    await db.auth.admin.signOut(data.session.access_token, 'global').catch(() => {});
    throw new AppError(403, 'account_closed', profile.account_status === 'banned'
      ? 'Ce compte a été bloqué pour infractions graves aux règles communautaires. Contactez-nous si vous pensez qu’il s’agit d’une erreur.'
      : 'Ce compte est en cours de suppression.');
  }
  setSessionCookies(res, data.session);
  res.json({ user: await loadMe(data.user.id, data.user.email) });
});

app.post('/api/auth/logout', async (req, res) => {
  if (req.user?.token) await db.auth.admin.signOut(req.user.token, 'local').catch(() => {});
  if (req.user) invalidateAccount(req.user.id);
  clearSessionCookies(res);
  res.json({ ok: true });
});

app.post('/api/auth/logout-all', requireAuth, async (req, res) => {
  await db.auth.admin.signOut(req.user.token, 'global');
  invalidateAccount(req.user.id);
  clearSessionCookies(res);
  res.json({ ok: true });
});

app.post('/api/auth/refresh', async (req, res) => {
  // `authenticate` a déjà rafraîchi la session si nécessaire.
  if (!req.user) { clearSessionCookies(res); return res.status(401).json({ error: { code: 'unauthorized', message: 'Session expirée.' } }); }
  res.json({ ok: true });
});

app.post('/api/auth/forgot', RL.passwordReset, jsonBody, async (req, res) => {
  const email = v.email(req.body?.email);
  const { error } = await authClient().auth.resetPasswordForEmail(email, {
    redirectTo: `${settings.server.publicUrl}${settings.auth.passwordResetRedirectPath}`,
  });
  if (error) log.warn('password reset email failed', { error: error.message });
  // Réponse identique que le compte existe ou non.
  res.json({ ok: true, message: 'Si un compte correspond à cette adresse, un lien de réinitialisation vient d’être envoyé.' });
});

app.post('/api/auth/reset', RL.passwordReset, jsonBody, async (req, res) => {
  const token = String(req.body?.access_token || '');
  const { data, error } = await db.auth.getUser(token);
  if (error || !data?.user) throw badRequest('reset_link_invalid', 'Ce lien de réinitialisation est invalide ou a expiré. Demandez-en un nouveau.');
  v.password(req.body?.password, [data.user.email?.split('@')[0]]);
  const upd = await db.auth.admin.updateUserById(data.user.id, { password: req.body.password });
  if (upd.error) throw badRequest('weak_password', 'Mot de passe refusé : choisissez-en un plus robuste.');
  await db.auth.admin.signOut(token, 'global').catch(() => {});
  invalidateAccount(data.user.id);
  clearSessionCookies(res);
  res.json({ ok: true });
});

app.post('/api/auth/password', requireAuth, RL.login, jsonBody, async (req, res) => {
  const { data: u } = await db.auth.admin.getUserById(req.user.id);
  const email = u?.user?.email;
  const check1 = await authClient().auth.signInWithPassword({ email, password: String(req.body?.current_password || '') });
  if (check1.error) throw badRequest('wrong_password', 'Mot de passe actuel incorrect.');
  await db.auth.admin.signOut(check1.data.session.access_token, 'local').catch(() => {});
  v.password(req.body?.new_password, [req.user.account.username, email?.split('@')[0]]);
  if (req.body.new_password === req.body.current_password) throw badRequest('same_password', 'Le nouveau mot de passe doit être différent de l’actuel.');
  const upd = await db.auth.admin.updateUserById(req.user.id, { password: req.body.new_password });
  if (upd.error) throw badRequest('weak_password', 'Mot de passe refusé : choisissez-en un plus robuste.');
  // Les autres appareils sont déconnectés ; la session courante est renouvelée.
  await db.auth.admin.signOut(req.user.token, 'others').catch(() => {});
  res.json({ ok: true });
});

app.get('/api/auth/sessions', requireAuth, async (req, res) => {
  const rows = await rpc('list_user_sessions', { p_user: req.user.id });
  res.json({
    sessions: (rows || []).map((s) => ({
      id: s.id, current: s.id === req.user.sessionId, createdAt: s.created_at, lastActiveAt: s.refreshed_at || s.updated_at,
      userAgent: s.user_agent || null, ip: s.ip ? String(s.ip).replace(/\.\d+$/, '.x').replace(/:[0-9a-f]*$/i, ':x') : null,
    })),
  });
});

app.delete('/api/auth/sessions/:id', requireAuth, async (req, res) => {
  const ok = await rpc('revoke_user_session', { p_user: req.user.id, p_session: v.uuid(req.params.id, 'session') });
  invalidateAccount(req.user.id);
  if (!ok) throw notFound('Session introuvable.');
  if (req.params.id === req.user.sessionId) clearSessionCookies(res);
  res.json({ ok: true });
});

app.get('/api/me', async (req, res) => {
  if (!req.user) return res.json({ user: null });
  res.json({ user: await loadMe(req.user.id, req.user.email) });
});

app.patch('/api/me/profile', requireActive(), RL.write, jsonBody, async (req, res) => {
  const b = req.body || {};
  const patch = {};
  if (b.display_name !== undefined) patch.display_name = v.text(b.display_name, { field: 'nom public', min: 1, max: 60 });
  if (b.biography !== undefined) patch.biography = v.text(b.biography, { field: 'biographie', max: 1000, multiline: true });
  if (b.username !== undefined) {
    const u = v.username(b.username);
    if (u !== req.user.account.username) {
      const { count } = await db.from('profiles').select('id', { count: 'exact', head: true }).ilike('username', u);
      if (count) throw conflict('username_taken', 'Cet identifiant est déjà utilisé.');
      patch.username = u;
    }
  }
  if (b.privacy_settings !== undefined) {
    patch.privacy_settings = {
      show_subscriptions: v.bool(b.privacy_settings.show_subscriptions, false),
      show_playlists: v.bool(b.privacy_settings.show_playlists, true),
    };
  }
  const textFields = { nom: patch.display_name, identifiant: patch.username, biographie: patch.biography };
  if (Object.values(textFields).some(Boolean)) {
    const s = await moderation.screenIdentityText(Object.fromEntries(Object.entries(textFields).filter(([, x]) => x)));
    if (s.blocked) throw badRequest('content_refused', 'Ces informations ne respectent pas les règles communautaires.');
  }
  if (Object.keys(patch).length) check(await db.from('profiles').update(patch).eq('id', req.user.id), 'profile update');
  invalidateAccount(req.user.id);
  res.json({ user: await loadMe(req.user.id, req.user.email) });
});

async function handleImageUpload(req, kind, bucket, objectPrefix) {
  const processed = await processImage(req.body, kind);
  const screened = await moderation.screenImage({ kind, buffer: processed.large, userId: req.user.id, targetType: kind, targetId: req.user.id });
  if (!screened.allowed) throw badRequest('image_refused', 'Cette image ne respecte pas les règles communautaires.');
  const name = crypto.randomBytes(8).toString('hex');
  const stored = await uploadImage(bucket, `${objectPrefix}/${name}.webp`, processed.large);
  if (processed.small) await uploadImage(bucket, `${objectPrefix}/${name}-sm.webp`, processed.small);
  return stored;
}

for (const [field, kind, bucket] of [['avatar_path', 'avatar', 'avatars'], ['banner_path', 'banner', 'banners']]) {
  const route = kind === 'avatar' ? '/api/me/avatar' : '/api/me/banner';
  app.post(route, requireActive(), RL.imageUpload, rawImage, async (req, res) => {
    const { data: prev } = await db.from('profiles').select(field).eq('id', req.user.id).single();
    const stored = await handleImageUpload(req, kind, settings.supabase.buckets[bucket], req.user.id);
    check(await db.from('profiles').update({ [field]: stored }).eq('id', req.user.id), 'profile image');
    // L'avatar de la chaîne principale suit celui du profil s'il n'a pas été personnalisé.
    if (kind === 'avatar') await db.from('channels').update({ avatar_path: stored }).eq('owner_id', req.user.id).eq('is_primary', true).or(`avatar_path.is.null,avatar_path.eq.${prev?.[field] || 'none'}`);
    if (prev?.[field]) background('remove old image', () => removeStoredPaths([prev[field]]));
    invalidateAccount(req.user.id);
    res.json({ url: storageUrl(stored) });
  });
  app.delete(route, requireAuth, async (req, res) => {
    const { data: prev } = await db.from('profiles').select(field).eq('id', req.user.id).single();
    check(await db.from('profiles').update({ [field]: null }).eq('id', req.user.id), 'profile image');
    if (prev?.[field]) await removeStoredPaths([prev[field]]);
    invalidateAccount(req.user.id);
    res.json({ ok: true });
  });
}

const PREF_FIELDS = ['autoplay', 'default_quality', 'playback_speed', 'captions_enabled', 'captions_language', 'theme', 'browser_notifications', 'notification_prefs', 'recommendation_prefs'];
app.get('/api/me/preferences', requireAuth, async (req, res) => {
  const { data } = await db.from('user_preferences').select('*').eq('user_id', req.user.id).single();
  res.json({ preferences: data });
});

app.patch('/api/me/preferences', requireAuth, RL.write, jsonBody, async (req, res) => {
  const b = req.body || {};
  const { data: current } = await db.from('user_preferences').select('*').eq('user_id', req.user.id).single();
  const patch = {};
  if (b.autoplay !== undefined) patch.autoplay = v.bool(b.autoplay);
  if (b.default_quality !== undefined) patch.default_quality = v.oneOf(b.default_quality, ['auto', '360', 'native', '1440', '2160'], 'qualité');
  if (b.playback_speed !== undefined) patch.playback_speed = v.num(b.playback_speed, { min: 0.25, max: 3, field: 'vitesse' });
  if (b.captions_enabled !== undefined) patch.captions_enabled = v.bool(b.captions_enabled);
  if (b.captions_language !== undefined) patch.captions_language = v.language(b.captions_language);
  if (b.theme !== undefined) patch.theme = v.oneOf(b.theme, ['system', 'dark', 'light'], 'thème');
  if (b.browser_notifications !== undefined) patch.browser_notifications = v.bool(b.browser_notifications);
  if (b.notification_prefs !== undefined) {
    const keys = ['new_video', 'comment_reply', 'new_comment', 'reaction', 'new_subscriber', 'appeal', 'account'];
    patch.notification_prefs = { ...current.notification_prefs };
    for (const k of keys) if (b.notification_prefs[k] !== undefined) patch.notification_prefs[k] = v.bool(b.notification_prefs[k]);
  }
  if (b.recommendation_prefs !== undefined) {
    patch.recommendation_prefs = { ...current.recommendation_prefs };
    for (const k of ['personalized', 'history_paused', 'search_history_paused']) {
      if (b.recommendation_prefs[k] !== undefined) patch.recommendation_prefs[k] = v.bool(b.recommendation_prefs[k]);
    }
  }
  const { data } = await db.from('user_preferences').update(patch).eq('user_id', req.user.id).select(PREF_FIELDS.join(',')).single();
  res.json({ preferences: data });
});

app.get('/api/me/export', requireAuth, RL.write, async (req, res) => {
  const data = await rpc('export_user_data', { p_user: req.user.id });
  const { data: u } = await db.auth.admin.getUserById(req.user.id);
  data.account = { email: u?.user?.email, created_at: u?.user?.created_at, last_sign_in_at: u?.user?.last_sign_in_at };
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="ondo-export-${new Date().toISOString().slice(0, 10)}.json"`);
  res.send(JSON.stringify(data, null, 2));
});

app.delete('/api/me', requireAuth, RL.login, jsonBody, async (req, res) => {
  if (req.body?.confirm !== 'SUPPRIMER') throw badRequest('confirmation_required', 'Saisissez SUPPRIMER pour confirmer.');
  const { data: u } = await db.auth.admin.getUserById(req.user.id);
  const pw = await authClient().auth.signInWithPassword({ email: u?.user?.email, password: String(req.body?.password || '') });
  if (pw.error) throw badRequest('wrong_password', 'Mot de passe incorrect.');
  check(await db.from('profiles').update({ account_status: 'deleting' }).eq('id', req.user.id), 'account deletion');
  await db.from('videos').update({ publication_status: 'blocked' }).eq('owner_id', req.user.id);
  await rpc('enqueue_job', { p_type: 'delete_account', p_user: req.user.id, p_priority: 2 });
  await db.auth.admin.signOut(req.user.token, 'global').catch(() => {});
  invalidateAccount(req.user.id);
  clearSessionCookies(res);
  res.json({ ok: true, message: 'Votre compte est en cours de suppression. Vos vidéos et données seront effacées sous peu.' });
});

/* =================================================================== */
/* 5. Profils, chaînes, abonnements, blocages                           */
/* =================================================================== */
async function channelBySlug(slug) {
  const { data } = await db.from('channels').select('*, profiles!channels_owner_id_fkey(username, display_name, account_status, created_at)').ilike('slug', String(slug)).maybeSingle();
  return data;
}

function channelPayload(c, extra = {}) {
  return {
    id: c.id, name: c.name, slug: c.slug, description: c.description, links: c.links, avatar: avatar(c.avatar_path), banner: avatar(c.banner_path),
    subscribers: c.subscriber_count, createdAt: c.created_at, ownerId: c.owner_id,
    owner: c.profiles ? { username: c.profiles.username, displayName: c.profiles.display_name } : undefined, ...extra,
  };
}

app.get('/api/channels/:slug', async (req, res) => {
  const c = await channelBySlug(req.params.slug);
  const isOwner = req.user && c?.owner_id === req.user.id;
  if (!c || (!isOwner && (c.visibility !== 'public' || !['active', 'limited'].includes(c.profiles?.account_status)))) throw notFound('Chaîne introuvable.');
  const [{ count: videoCount }, sub, { data: totals }] = await Promise.all([
    db.from('video_cards').select('id', { count: 'exact', head: true }).eq('channel_id', c.id).eq('is_listed', true),
    req.user ? db.from('subscriptions').select('notification_enabled').eq('subscriber_id', req.user.id).eq('channel_id', c.id).maybeSingle() : { data: null },
    db.from('video_cards').select('view_count').eq('channel_id', c.id).eq('is_listed', true).limit(5000),
  ]);
  res.json({
    channel: channelPayload(c, {
      videoCount: videoCount || 0,
      totalViews: (totals || []).reduce((a, r) => a + Number(r.view_count || 0), 0),
      subscribed: Boolean(sub?.data), notifications: sub?.data?.notification_enabled ?? null, isOwner,
    }),
  });
});

app.get('/api/channels/:slug/videos', async (req, res) => {
  const c = await channelBySlug(req.params.slug);
  if (!c) throw notFound('Chaîne introuvable.');
  const { limit, offset } = v.page(req.query);
  const sort = v.oneOf(req.query.sort, ['latest', 'popular', 'oldest'], 'tri', 'latest');
  let q = db.from('video_cards').select('*').eq('channel_id', c.id).eq('is_listed', true);
  q = sort === 'popular' ? q.order('view_count', { ascending: false }) : q.order('published_at', { ascending: sort === 'oldest' });
  const rows = check(await q.range(offset, offset + limit - 1), 'channel videos');
  res.json({ videos: await cards(rows), hasMore: rows.length === limit });
});

app.get('/api/channels/:slug/playlists', async (req, res) => {
  const c = await channelBySlug(req.params.slug);
  if (!c) throw notFound('Chaîne introuvable.');
  const { data: owner } = await db.from('profiles').select('privacy_settings').eq('id', c.owner_id).single();
  const isOwner = req.user?.id === c.owner_id;
  if (!isOwner && owner?.privacy_settings?.show_playlists === false) return res.json({ playlists: [] });
  const rows = check(await db.from('playlists').select('id, title, description, visibility, item_count, thumbnail_path, updated_at')
    .eq('owner_id', c.owner_id).eq('visibility', 'public').gt('item_count', 0).order('updated_at', { ascending: false }).limit(60), 'playlists');
  res.json({ playlists: await playlistCards(rows) });
});

app.patch('/api/me/channel', requireActive(), RL.write, jsonBody, async (req, res) => {
  const b = req.body || {};
  const patch = {};
  if (b.name !== undefined) patch.name = v.text(b.name, { field: 'nom de la chaîne', min: 1, max: 60 });
  if (b.description !== undefined) patch.description = v.text(b.description, { field: 'description', max: 5000, multiline: true });
  if (b.slug !== undefined) {
    patch.slug = v.slug(b.slug);
    const { data: other } = await db.from('channels').select('id').ilike('slug', patch.slug).neq('owner_id', req.user.id).maybeSingle();
    if (other) throw conflict('slug_taken', 'Cette adresse de chaîne est déjà utilisée.');
  }
  if (b.links !== undefined) {
    if (!Array.isArray(b.links) || b.links.length > 5) throw badRequest('invalid_links', '5 liens au maximum.');
    patch.links = b.links.map((l) => {
      const title = v.text(l.title, { field: 'titre du lien', min: 1, max: 40 });
      let url;
      try { url = new URL(String(l.url)); } catch { throw badRequest('invalid_link', `Lien invalide : ${String(l.url).slice(0, 60)}`); }
      if (!['https:', 'http:'].includes(url.protocol)) throw badRequest('invalid_link', 'Seuls les liens http(s) sont acceptés.');
      return { title, url: url.toString() };
    });
  }
  if (patch.name || patch.description || patch.slug) {
    const s = await moderation.screenIdentityText({ nom: patch.name || '', description: patch.description || '', adresse: patch.slug || '' });
    if (s.blocked) throw badRequest('content_refused', 'Ces informations ne respectent pas les règles communautaires.');
  }
  const { data, error } = await db.from('channels').update(patch).eq('owner_id', req.user.id).eq('is_primary', true).select('*').single();
  if (error) throw error.code === '23505' ? conflict('slug_taken', 'Cette adresse de chaîne est déjà utilisée.') : new Error(error.message);
  res.json({ channel: channelPayload(data) });
});

for (const [field, kind, bucket] of [['avatar_path', 'avatar', 'avatars'], ['banner_path', 'banner', 'banners']]) {
  const route = `/api/me/channel/${kind}`;
  app.post(route, requireActive(), RL.imageUpload, rawImage, async (req, res) => {
    const { data: c } = await db.from('channels').select(`id, ${field}`).eq('owner_id', req.user.id).eq('is_primary', true).single();
    const stored = await handleImageUpload(req, kind, settings.supabase.buckets[bucket], `channels/${c.id}`);
    check(await db.from('channels').update({ [field]: stored }).eq('id', c.id), 'channel image');
    if (c[field] && c[field].includes('/channels/')) background('remove old image', () => removeStoredPaths([c[field]]));
    res.json({ url: storageUrl(stored) });
  });
  app.delete(route, requireAuth, async (req, res) => {
    const { data: c } = await db.from('channels').select(`id, ${field}`).eq('owner_id', req.user.id).eq('is_primary', true).single();
    check(await db.from('channels').update({ [field]: null }).eq('id', c.id), 'channel image');
    if (c[field]?.includes('/channels/')) await removeStoredPaths([c[field]]);
    res.json({ ok: true });
  });
}

app.get('/api/users/:username', async (req, res) => {
  const { data: p } = await db.from('profiles').select('id, username, display_name, avatar_path, banner_path, biography, created_at, account_status, privacy_settings')
    .ilike('username', String(req.params.username)).maybeSingle();
  const isSelf = req.user?.id === p?.id;
  if (!p || (!isSelf && !['active', 'limited'].includes(p.account_status))) throw notFound('Profil introuvable.');
  const [{ data: channel }, subs] = await Promise.all([
    db.from('channels').select('id, name, slug, avatar_path, subscriber_count, visibility').eq('owner_id', p.id).eq('is_primary', true).maybeSingle(),
    (isSelf || p.privacy_settings?.show_subscriptions)
      ? db.from('subscriptions').select('channels(id, name, slug, avatar_path, subscriber_count)').eq('subscriber_id', p.id).order('created_at', { ascending: false }).limit(60)
      : Promise.resolve({ data: null }),
  ]);
  const { count: subscriptionCount } = await db.from('subscriptions').select('id', { count: 'exact', head: true }).eq('subscriber_id', p.id);
  const blocked = req.user && !isSelf ? Boolean((await db.from('user_blocks').select('id').eq('blocker_id', req.user.id).eq('blocked_id', p.id).maybeSingle()).data) : false;
  res.json({
    profile: {
      id: p.id, username: p.username, displayName: p.display_name, avatar: avatar(p.avatar_path), banner: avatar(p.banner_path),
      biography: p.biography, createdAt: p.created_at, isSelf, blocked,
      channel: channel && (channel.visibility === 'public' || isSelf) ? { id: channel.id, name: channel.name, slug: channel.slug, avatar: avatar(channel.avatar_path), subscribers: channel.subscriber_count } : null,
      subscriptionCount: subscriptionCount || 0,
      subscriptions: subs.data ? subs.data.filter((s) => s.channels).map((s) => ({ id: s.channels.id, name: s.channels.name, slug: s.channels.slug, avatar: avatar(s.channels.avatar_path), subscribers: s.channels.subscriber_count })) : null,
    },
  });
});

app.post('/api/channels/:id/subscribe', requireActive(), RL.write, async (req, res) => {
  const channelId = v.uuid(req.params.id, 'chaîne');
  const { data: c } = await db.from('channels').select('id, owner_id, name, visibility').eq('id', channelId).maybeSingle();
  if (!c || c.visibility !== 'public') throw notFound('Chaîne introuvable.');
  if (c.owner_id === req.user.id) throw badRequest('self_subscribe', 'Vous ne pouvez pas vous abonner à votre propre chaîne.');
  if (await blockedBetween(req.user.id, c.owner_id)) throw forbidden('Abonnement impossible.');
  const { data, error } = await db.from('subscriptions').insert({ subscriber_id: req.user.id, channel_id: c.id }).select('id').maybeSingle();
  if (error && error.code !== '23505') throw new Error(error.message);
  if (data) {
    background('notify subscriber', () => db.rpc('create_notification', {
      p_user: c.owner_id, p_type: 'new_subscriber', p_actor: req.user.id, p_resource_type: 'channel', p_resource_id: c.id,
      p_title: `${req.user.account.display_name} s’est abonné à votre chaîne`, p_content: '', p_link: `/u/${req.user.account.username}`, p_dedup: `sub:${req.user.id}:${c.id}`,
    }));
  }
  const { data: fresh } = await db.from('channels').select('subscriber_count').eq('id', c.id).single();
  res.json({ subscribed: true, notifications: true, subscribers: fresh.subscriber_count });
});

app.delete('/api/channels/:id/subscribe', requireAuth, async (req, res) => {
  const channelId = v.uuid(req.params.id, 'chaîne');
  await db.from('subscriptions').delete().eq('subscriber_id', req.user.id).eq('channel_id', channelId);
  const { data: fresh } = await db.from('channels').select('subscriber_count').eq('id', channelId).maybeSingle();
  res.json({ subscribed: false, subscribers: fresh?.subscriber_count ?? 0 });
});

app.patch('/api/channels/:id/subscribe', requireAuth, jsonBody, async (req, res) => {
  const enabled = v.bool(req.body?.notifications);
  const { data } = await db.from('subscriptions').update({ notification_enabled: enabled }).eq('subscriber_id', req.user.id).eq('channel_id', v.uuid(req.params.id)).select('id').maybeSingle();
  if (!data) throw notFound('Abonnement introuvable.');
  res.json({ notifications: enabled });
});

app.get('/api/me/subscriptions', requireAuth, async (req, res) => {
  const rows = check(await db.from('subscriptions').select('notification_enabled, created_at, channels(id, name, slug, avatar_path, subscriber_count, description)')
    .eq('subscriber_id', req.user.id).order('created_at', { ascending: false }).limit(500), 'subscriptions');
  res.json({ channels: rows.filter((r) => r.channels).map((r) => ({ ...channelPayload(r.channels), notifications: r.notification_enabled, subscribedAt: r.created_at })) });
});

app.get('/api/feed/subscriptions', requireAuth, async (req, res) => {
  const { limit, offset } = v.page(req.query);
  const rows = await rpc('subscription_feed', { p_viewer: req.user.id, p_limit: limit, p_offset: offset });
  res.json({ videos: await cards(rows), hasMore: rows.length === limit });
});

app.get('/api/me/blocks', requireAuth, async (req, res) => {
  const rows = check(await db.from('user_blocks').select('blocked_id, created_at, profiles!user_blocks_blocked_id_fkey(username, display_name, avatar_path)').eq('blocker_id', req.user.id), 'blocks');
  res.json({ blocks: rows.map((r) => ({ id: r.blocked_id, username: r.profiles?.username, displayName: r.profiles?.display_name, avatar: avatar(r.profiles?.avatar_path), createdAt: r.created_at })) });
});

app.post('/api/users/:id/block', requireAuth, RL.write, async (req, res) => {
  const id = v.uuid(req.params.id, 'utilisateur');
  if (id === req.user.id) throw badRequest('self_block', 'Vous ne pouvez pas vous bloquer vous-même.');
  const { error } = await db.from('user_blocks').insert({ blocker_id: req.user.id, blocked_id: id });
  if (error && error.code !== '23505') throw error.code === '23503' ? notFound('Utilisateur introuvable.') : new Error(error.message);
  // Le blocage met fin aux abonnements réciproques.
  const { data: theirChannels } = await db.from('channels').select('id').eq('owner_id', id);
  const { data: myChannels } = await db.from('channels').select('id').eq('owner_id', req.user.id);
  if (theirChannels?.length) await db.from('subscriptions').delete().eq('subscriber_id', req.user.id).in('channel_id', theirChannels.map((c) => c.id));
  if (myChannels?.length) await db.from('subscriptions').delete().eq('subscriber_id', id).in('channel_id', myChannels.map((c) => c.id));
  res.json({ blocked: true });
});

app.delete('/api/users/:id/block', requireAuth, async (req, res) => {
  await db.from('user_blocks').delete().eq('blocker_id', req.user.id).eq('blocked_id', v.uuid(req.params.id));
  res.json({ blocked: false });
});

/* =================================================================== */
/* 6. Upload direct vers R2 (multipart présigné)                        */
/* =================================================================== */
function partPlan(size) {
  const U = settings.upload;
  let part = Math.max(U.minPartSizeBytes, Math.ceil(size / U.maxParts));
  part = Math.ceil(part / (1024 * 1024)) * 1024 * 1024; // multiple de 1 Mio
  if (part > U.maxPartSizeBytes) throw badRequest('file_too_large', 'Fichier trop volumineux pour le protocole de transfert.');
  return { partSize: part, partCount: Math.max(1, Math.ceil(size / part)) };
}

function sessionPayloadUpload(s, uploadedParts) {
  return {
    id: s.id, videoId: s.video_id, fileName: s.file_name, fileSize: Number(s.file_size), fingerprint: s.file_fingerprint,
    partSize: Number(s.part_size), partCount: s.part_count, status: s.status, expiresAt: s.expires_at, createdAt: s.created_at,
    uploadedParts,
  };
}

async function ownedSession(id, userId) {
  const { data: s } = await db.from('upload_sessions').select('*').eq('id', v.uuid(id, 'session')).maybeSingle();
  if (!s || s.user_id !== userId) throw notFound('Session d’envoi introuvable.');
  return s;
}

app.post('/api/uploads', requireActive('upload'), RL.uploadCreate, jsonBody, async (req, res) => {
  const b = req.body || {};
  const fileName = v.text(b.file_name, { field: 'nom du fichier', min: 1, max: 255 });
  const ext = path.extname(fileName).slice(1).toLowerCase();
  if (!settings.upload.acceptedExtensions.includes(ext)) throw badRequest('unsupported_format', 'Format non pris en charge. Formats acceptés : MP4, MOV, MKV, WebM, AVI.');
  const size = Number(b.file_size);
  if (!Number.isSafeInteger(size) || size <= 0) throw badRequest('invalid_size', 'Taille de fichier invalide.');
  if (size > settings.upload.technicalMaxBytes) throw badRequest('file_too_large', 'Ce fichier dépasse la limite technique du stockage (environ 5 Tio par objet).');
  const { partSize, partCount } = partPlan(size);

  const { count: open } = await db.from('upload_sessions').select('id', { count: 'exact', head: true }).eq('user_id', req.user.id).in('status', ['active', 'completing']);
  if ((open || 0) >= settings.upload.maxOpenSessionsPerUser) throw new AppError(429, 'too_many_uploads', `Vous avez déjà ${open} envois en cours. Terminez-les ou annulez-les avant d’en commencer un nouveau.`);

  // Capacité : on ne démarre pas un envoi qui dépasserait le budget de stockage configuré.
  if (settings.r2.storageBudgetGb > 0) {
    const usage = await rpc('storage_usage_summary');
    const projected = (usage.total_bytes + usage.pending_upload_bytes + usage.queued_source_bytes + size) / 1e9;
    if (projected > settings.r2.storageBudgetGb) throw unavailable('storage_full', 'La plateforme a atteint sa capacité de stockage actuelle. Les nouveaux envois sont temporairement suspendus ; réessayez plus tard.');
  }

  const { data: channel } = await db.from('channels').select('id').eq('owner_id', req.user.id).eq('is_primary', true).single();
  const title = v.text(b.title || fileName.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' '), { field: 'titre', min: 1, max: 120 });
  const video = check(await db.from('videos').insert({ owner_id: req.user.id, channel_id: channel.id, title, visibility: 'private' }).select('id').single(), 'video insert');
  const sessionId = crypto.randomUUID();
  const key = `uploads/${sessionId}/source.${ext}`;
  let uploadId;
  try {
    uploadId = await r2.createMultipart(key, typeof b.mime_type === 'string' && /^video\/[a-z0-9.+-]+$/i.test(b.mime_type) ? b.mime_type : 'application/octet-stream');
  } catch (err) {
    await db.from('videos').delete().eq('id', video.id);
    throw err;
  }
  const session = check(await db.from('upload_sessions').insert({
    id: sessionId, user_id: req.user.id, video_id: video.id, r2_upload_id: uploadId, storage_key: key, file_name: fileName, file_size: size,
    file_fingerprint: typeof b.fingerprint === 'string' ? b.fingerprint.slice(0, 200) : null, mime_type: b.mime_type || null,
    part_size: partSize, part_count: partCount, expires_at: new Date(Date.now() + settings.upload.sessionTtlHours * 3600_000).toISOString(),
  }).select('*').single(), 'upload session');
  res.status(201).json({ session: sessionPayloadUpload(session, []) });
});

app.get('/api/uploads', requireAuth, async (req, res) => {
  const rows = check(await db.from('upload_sessions').select('*, videos(title)').eq('user_id', req.user.id).in('status', ['active', 'completing']).order('created_at', { ascending: false }), 'sessions');
  res.json({ sessions: rows.map((s) => ({ ...sessionPayloadUpload(s, null), title: s.videos?.title })) });
});

app.get('/api/uploads/:id', requireAuth, async (req, res) => {
  const s = await ownedSession(req.params.id, req.user.id);
  let parts = [];
  if (['active', 'completing'].includes(s.status)) parts = (await r2.listUploadedParts(s.storage_key, s.r2_upload_id)).map((p) => ({ n: p.PartNumber, size: p.Size }));
  res.json({ session: sessionPayloadUpload(s, parts) });
});

app.post('/api/uploads/:id/parts', requireAuth, RL.write, jsonBody, async (req, res) => {
  const s = await ownedSession(req.params.id, req.user.id);
  if (s.status !== 'active') throw conflict('session_closed', 'Cette session d’envoi est terminée.');
  if (new Date(s.expires_at) < new Date()) throw conflict('session_expired', 'Cette session d’envoi a expiré.');
  const nums = Array.isArray(req.body?.part_numbers) ? req.body.part_numbers : [];
  if (!nums.length || nums.length > 100) throw badRequest('invalid_parts', 'Liste de parties invalide (1 à 100).');
  const urls = {};
  for (const n of nums) {
    const pn = v.int(n, { min: 1, max: s.part_count, field: 'partie' });
    urls[pn] = await r2.presignUploadPart(s.storage_key, s.r2_upload_id, pn);
  }
  res.json({ urls, expiresIn: settings.r2.presignTtlSeconds.uploadPart });
});

app.post('/api/uploads/:id/complete', requireAuth, RL.write, async (req, res) => {
  const s = await ownedSession(req.params.id, req.user.id);
  if (s.status === 'completed') return res.json({ ok: true, videoId: s.video_id });
  if (s.status !== 'active') throw conflict('session_closed', 'Cette session d’envoi est terminée.');
  // Verrou optimiste : une seule finalisation.
  const { data: locked } = await db.from('upload_sessions').update({ status: 'completing' }).eq('id', s.id).eq('status', 'active').select('id').maybeSingle();
  if (!locked) throw conflict('session_busy', 'Finalisation déjà en cours.');
  try {
    const parts = await r2.listUploadedParts(s.storage_key, s.r2_upload_id);
    const size = Number(s.file_size); const partSize = Number(s.part_size);
    const missing = [];
    for (let n = 1; n <= s.part_count; n++) {
      const p = parts.find((x) => x.PartNumber === n);
      const expected = n < s.part_count ? partSize : size - partSize * (s.part_count - 1);
      if (!p || Number(p.Size) !== expected) missing.push(n);
    }
    if (missing.length) {
      await db.from('upload_sessions').update({ status: 'active' }).eq('id', s.id);
      throw new AppError(409, 'parts_missing', `Envoi incomplet : ${missing.length} partie(s) manquante(s) ou incorrecte(s).`, { missing: missing.slice(0, 200) });
    }
    await r2.completeMultipart(s.storage_key, s.r2_upload_id, parts.slice(0, s.part_count));
    const head = await r2.headObject('private', s.storage_key);
    if (!head || Number(head.ContentLength) !== size) {
      await db.from('upload_sessions').update({ status: 'aborted' }).eq('id', s.id);
      await r2.deleteObject('private', s.storage_key).catch(() => {});
      throw new AppError(409, 'size_mismatch', 'Le fichier reçu ne correspond pas à la taille attendue. Recommencez l’envoi.');
    }
    await db.from('upload_sessions').update({ status: 'completed', completed_at: new Date().toISOString() }).eq('id', s.id);
    await db.from('videos').update({ processing_status: 'queued' }).eq('id', s.video_id);
    await rpc('enqueue_job', { p_type: 'process', p_video: s.video_id, p_priority: 5 });
    res.json({ ok: true, videoId: s.video_id });
  } catch (err) {
    if (err instanceof AppError) throw err;
    await db.from('upload_sessions').update({ status: 'active' }).eq('id', s.id).eq('status', 'completing');
    throw err;
  }
});

app.delete('/api/uploads/:id', requireAuth, async (req, res) => {
  const s = await ownedSession(req.params.id, req.user.id);
  if (['active', 'completing'].includes(s.status)) {
    await r2.abortMultipart(s.storage_key, s.r2_upload_id);
    await db.from('upload_sessions').update({ status: 'aborted' }).eq('id', s.id);
    await db.from('videos').delete().eq('id', s.video_id).eq('processing_status', 'uploading');
  }
  res.json({ ok: true });
});

/* =================================================================== */
/* 7. Vidéos                                                            */
/* =================================================================== */
async function videoTags(videoId) {
  const { data } = await db.from('video_tags').select('tags(name)').eq('video_id', videoId);
  return (data || []).map((t) => t.tags?.name).filter(Boolean).sort();
}

async function setVideoTags(videoId, names) {
  await db.from('video_tags').delete().eq('video_id', videoId);
  if (!names.length) return;
  await db.from('tags').upsert(names.map((name) => ({ name })), { onConflict: 'name', ignoreDuplicates: true });
  const { data: tagRows } = await db.from('tags').select('id, name').in('name', names);
  check(await db.from('video_tags').insert(tagRows.map((t) => ({ video_id: videoId, tag_id: t.id }))), 'video tags');
}

app.get('/api/videos/:id', async (req, res) => {
  const id = v.uuid(req.params.id, 'vidéo');
  if (!(await canView(id, req.user?.id))) throw notFound('Cette vidéo n’existe pas, a été supprimée ou est privée.');
  const video = await getVideoRow(id);
  const [{ data: channel }, { data: st }, tags, mine, subs] = await Promise.all([
    db.from('channels').select('id, name, slug, avatar_path, subscriber_count, owner_id').eq('id', video.channel_id).single(),
    db.from('video_statistics').select('view_count, like_count, dislike_count, comment_count').eq('video_id', id).maybeSingle(),
    videoTags(id),
    req.user ? Promise.all([
      db.from('video_reactions').select('reaction_type').eq('video_id', id).eq('user_id', req.user.id).maybeSingle(),
      db.from('watch_history').select('last_position, completed').eq('video_id', id).eq('user_id', req.user.id).maybeSingle(),
      db.from('watch_later').select('id').eq('video_id', id).eq('user_id', req.user.id).maybeSingle(),
    ]) : Promise.resolve(null),
    req.user ? db.from('subscriptions').select('notification_enabled').eq('subscriber_id', req.user.id).eq('channel_id', video.channel_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const { data: subtitles } = await db.from('video_subtitles').select('id, language, label, is_default').eq('video_id', id).order('language');
  const thumbs = await thumbUrls([video.thumbnail_path]);
  const cat = video.category_id ? (await categories()).find((c) => c.id === video.category_id) : null;
  res.json({
    video: {
      id: video.id, title: video.title, description: video.description, duration: video.duration, visibility: video.visibility,
      publicationStatus: video.publication_status, processingStatus: video.processing_status, moderationStatus: video.moderation_status,
      publishedAt: video.published_at, createdAt: video.created_at, language: video.language, tags, allowComments: video.allow_comments,
      category: cat ? { id: cat.id, slug: cat.slug, name: cat.name } : null,
      thumbnail: thumbs.get(video.thumbnail_path) || null,
      qualities: video.available_qualities, width: video.source_width, height: video.source_height,
      stats: { views: Number(st?.view_count || 0), likes: st?.like_count || 0, dislikes: st?.dislike_count || 0, comments: st?.comment_count || 0 },
      subtitles: (subtitles || []).map((s) => ({ id: s.id, language: s.language, label: s.label, isDefault: s.is_default })),
      isOwner: req.user?.id === video.owner_id,
    },
    channel: { id: channel.id, name: channel.name, slug: channel.slug, avatar: avatar(channel.avatar_path), subscribers: channel.subscriber_count, ownerId: channel.owner_id },
    viewer: req.user ? {
      reaction: mine[0].data?.reaction_type || null,
      resumeAt: mine[1].data && !mine[1].data.completed && mine[1].data.last_position > 5 && mine[1].data.last_position < (video.duration || 0) - 10 ? mine[1].data.last_position : null,
      watchLater: Boolean(mine[2].data),
      subscribed: Boolean(subs.data), notifications: subs.data?.notification_enabled ?? null,
    } : null,
  });
});

/** Sources de lecture : URLs publiques (CDN) ou proxy signé pour les vidéos privées. */
app.get('/api/videos/:id/playback', async (req, res) => {
  const id = v.uuid(req.params.id, 'vidéo');
  if (!(await canView(id, req.user?.id))) throw notFound('Vidéo indisponible.');
  const video = await getVideoRow(id);
  if (video.processing_status !== 'ready' || !video.storage_prefix) throw new AppError(409, 'not_ready', 'Cette vidéo est encore en cours de traitement.');
  const bucket = video.storage_bucket;
  const direct = bucket === 'public' && r2.hasPublicDelivery();
  const token = direct ? null : signToken({ v: video.id, p: video.storage_prefix, b: bucket }, settings.r2.presignTtlSeconds.playback);
  const urlFor = (key) => (direct ? r2.publicObjectUrl(key) : `/api/play/${token}/${key.slice(video.storage_prefix.length)}`);
  const sources = Object.entries(video.playback_variants || {}).map(([codec, key]) => ({ codec, url: urlFor(key) }));
  const { data: subs } = await db.from('video_subtitles').select('id, language, label, is_default, storage_key').eq('video_id', id);
  const subtitles = await Promise.all((subs || []).map(async (s) => ({
    id: s.id, language: s.language, label: s.label, isDefault: s.is_default,
    url: direct ? r2.publicObjectUrl(s.storage_key) : await r2.presignGet(bucket, s.storage_key),
  })));
  let storyboard = null;
  if (video.storyboard?.sheets?.length) {
    const sb = video.storyboard;
    storyboard = {
      interval: sb.interval, frames: sb.frames, perSheet: sb.perSheet, columns: sb.columns, rows: sb.rows, tileWidth: sb.tileWidth, tileHeight: sb.tileHeight,
      sheets: await Promise.all(sb.sheets.map((k) => r2.playbackUrl(bucket, k))),
    };
  }
  res.setHeader('Cache-Control', direct && video.visibility === 'public' ? 'public, max-age=60' : settings.cache.privateCacheControl);
  res.json({ sources, subtitles, storyboard, qualities: video.available_qualities, duration: video.duration });
});

/** Proxy des playlists pour les vidéos servies par URL signée : les segments pointent vers R2 (URL signées). */
const playlistCache = new Map();
app.get(/^\/api\/play\/([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)\/(hls\/(?:master-[a-z0-9]+\.m3u8|[av]-[a-z0-9-]+\/index\.m3u8))$/, async (req, res) => {
  const payload = verifyToken(req.params[0]);
  if (!payload?.v || !payload.p) throw notFound();
  const rel = req.params[1];
  const key = payload.p + rel;
  let text = playlistCache.get(key)?.text;
  if (!text) {
    try { text = await r2.getObjectText(payload.b, key); } catch { throw notFound(); }
    playlistCache.set(key, { text, at: Date.now() });
    if (playlistCache.size > 2000) playlistCache.delete(playlistCache.keys().next().value);
  }
  if (rel.endsWith('/index.m3u8')) {
    const dir = key.slice(0, key.lastIndexOf('/') + 1);
    const lines = await Promise.all(text.split('\n').map(async (line) => {
      if (line.startsWith('#EXT-X-MAP:')) {
        const uri = /URI="([^"]+)"/.exec(line)?.[1];
        return uri ? line.replace(uri, await r2.presignGet(payload.b, dir + uri)) : line;
      }
      if (line && !line.startsWith('#')) return r2.presignGet(payload.b, dir + line.trim());
      return line;
    }));
    text = lines.join('\n');
  }
  res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
  res.setHeader('Cache-Control', 'private, max-age=60');
  res.send(text);
});

app.patch('/api/videos/:id', requireActive(), RL.write, jsonBody, async (req, res) => {
  const video = await requireOwnedVideo(req.params.id, req.user.id);
  const b = req.body || {};
  const patch = {};
  if (b.title !== undefined) patch.title = v.text(b.title, { field: 'titre', min: 1, max: 120 });
  if (b.description !== undefined) patch.description = v.text(b.description, { field: 'description', max: 8000, multiline: true });
  if (b.language !== undefined) patch.language = v.language(b.language);
  if (b.allow_comments !== undefined) patch.allow_comments = v.bool(b.allow_comments);
  if (b.category_id !== undefined) {
    patch.category_id = b.category_id === null ? null : v.int(b.category_id, { min: 1, max: 32767, field: 'catégorie' });
    if (patch.category_id && !(await categories()).some((c) => c.id === patch.category_id)) throw badRequest('invalid_category', 'Catégorie inconnue.');
  }
  if (b.thumbnail !== undefined) {
    if (!(video.thumbnail_candidates || []).includes(b.thumbnail) && b.thumbnail !== video.thumbnail_path) throw badRequest('invalid_thumbnail', 'Miniature inconnue.');
    patch.thumbnail_path = b.thumbnail;
  }
  let relocate = false;
  if (b.visibility !== undefined) {
    patch.visibility = v.oneOf(b.visibility, ['public', 'unlisted', 'private'], 'visibilité');
    relocate = video.storage_prefix && (patch.visibility === 'private') !== (video.storage_bucket === 'private');
  }
  const textChanged = patch.title || patch.description !== undefined;
  if (textChanged) {
    const local = moderation.analyzeTextLocal(`${patch.title ?? video.title}\n${patch.description ?? video.description}`, { kind: 'video', linksAllowed: 8 });
    if (local.score >= settings.moderation.thresholds.act) throw badRequest('content_refused', 'Le titre ou la description ne respecte pas les règles communautaires (spam, arnaque ou contenu interdit).');
  }
  if (Object.keys(patch).length) check(await db.from('videos').update(patch).eq('id', video.id), 'video update');
  if (b.tags !== undefined) await setVideoTags(video.id, v.tags(b.tags));
  if (relocate) await rpc('enqueue_job', { p_type: 'relocate', p_video: video.id, p_priority: 2 });
  else if (b.visibility !== undefined && video.thumbnail_path && ((patch.visibility === 'private') !== video.thumbnail_path.startsWith('private-media/'))) {
    await rpc('enqueue_job', { p_type: 'relocate', p_video: video.id, p_priority: 3 });
  }
  if (textChanged && video.publication_status === 'published') await rpc('enqueue_job', { p_type: 'moderate_video', p_video: video.id, p_priority: 6 });
  let publication = video.publication_status;
  if (b.publish === true) {
    await db.from('videos').update({ publish_requested: true }).eq('id', video.id);
    publication = await rpc('try_publish_video', { p_video: video.id });
  } else if (b.publish === false && video.publication_status !== 'blocked') {
    await db.from('videos').update({ publish_requested: false, publication_status: 'draft' }).eq('id', video.id);
    publication = 'draft';
  }
  res.json({ ok: true, publicationStatus: publication, relocating: relocate });
});

app.post('/api/videos/:id/thumbnail', requireActive(), RL.imageUpload, rawImage, async (req, res) => {
  const video = await requireOwnedVideo(req.params.id, req.user.id);
  const bucket = video.visibility === 'private' ? 'private-media' : settings.supabase.buckets.thumbnails;
  const processed = await processImage(req.body, 'thumbnail');
  const screened = await moderation.screenImage({ kind: 'miniature', buffer: processed.large, userId: req.user.id, targetType: 'video', targetId: video.id });
  if (!screened.allowed) throw badRequest('image_refused', 'Cette miniature ne respecte pas les règles communautaires.');
  const name = `custom-${crypto.randomBytes(8).toString('hex')}`;
  const stored = await uploadImage(bucket, `${video.id}/${name}.webp`, processed.large);
  await uploadImage(bucket, `${video.id}/${name}-sm.webp`, processed.small);
  const candidates = [stored, ...(video.thumbnail_candidates || []).filter((c) => !c.includes('/custom-'))];
  const oldCustom = (video.thumbnail_candidates || []).filter((c) => c.includes('/custom-'));
  check(await db.from('videos').update({ thumbnail_path: stored, thumbnail_candidates: candidates }).eq('id', video.id), 'thumbnail');
  if (oldCustom.length) background('remove old thumbnail', () => removeStoredPaths(oldCustom.flatMap((p) => [p, p.replace(/\.webp$/, '-sm.webp')])));
  res.json({ thumbnail: (await thumbUrls([stored])).get(stored), path: stored });
});

app.post('/api/videos/:id/publish', requireActive('upload'), RL.write, async (req, res) => {
  const video = await requireOwnedVideo(req.params.id, req.user.id);
  await db.from('videos').update({ publish_requested: true }).eq('id', video.id);
  res.json({ publicationStatus: await rpc('try_publish_video', { p_video: video.id }) });
});

app.post('/api/videos/:id/retry', requireActive('upload'), RL.write, async (req, res) => {
  const video = await requireOwnedVideo(req.params.id, req.user.id);
  if (video.processing_status !== 'failed') throw conflict('not_failed', 'Seul un traitement en échec peut être relancé.');
  const { data: session } = await db.from('upload_sessions').select('storage_key').eq('video_id', video.id).eq('status', 'completed').order('completed_at', { ascending: false }).limit(1).maybeSingle();
  if (!session || !(await r2.headObject('private', session.storage_key))) throw conflict('source_missing', 'Le fichier source n’est plus disponible : supprimez cette vidéo puis réimportez-la.');
  await db.from('videos').update({ processing_status: 'queued', processing_error: null }).eq('id', video.id);
  await rpc('enqueue_job', { p_type: 'process', p_video: video.id, p_priority: 4 });
  res.json({ ok: true });
});

app.delete('/api/videos/:id', requireAuth, RL.write, async (req, res) => {
  const video = await requireOwnedVideo(req.params.id, req.user.id);
  // 1. La suppression est enregistrée (plus aucune lecture possible), 2. les ressources sont purgées en arrière-plan.
  check(await db.from('videos').update({ deleted_at: new Date().toISOString(), publication_status: 'blocked' }).eq('id', video.id), 'video delete');
  const { data: sessions } = await db.from('upload_sessions').select('id, storage_key, r2_upload_id, status').eq('video_id', video.id).in('status', ['active', 'completing']);
  for (const s of sessions || []) { await r2.abortMultipart(s.storage_key, s.r2_upload_id); await db.from('upload_sessions').update({ status: 'aborted' }).eq('id', s.id); }
  await db.from('processing_jobs').update({ status: 'cancelled', completed_at: new Date().toISOString() }).eq('video_id', video.id).eq('status', 'queued');
  await rpc('enqueue_job', { p_type: 'delete_video', p_video: video.id, p_priority: 3 });
  res.json({ ok: true });
});

app.post('/api/videos/:id/subtitles', requireActive(), RL.write, rawText, async (req, res) => {
  const video = await requireOwnedVideo(req.params.id, req.user.id);
  if (video.processing_status !== 'ready') throw conflict('not_ready', 'Ajoutez des sous-titres une fois le traitement terminé.');
  const language = v.language(req.query.language);
  if (!language) throw badRequest('language_required', 'Indiquez la langue des sous-titres.');
  const label = v.text(req.query.label || language, { field: 'libellé', min: 1, max: 60 });
  let vtt;
  try { vtt = toWebVtt(req.body.toString('utf8')); } catch { throw badRequest('invalid_subtitles', 'Fichier de sous-titres invalide (formats acceptés : WebVTT ou SRT).'); }
  const { count } = await db.from('video_subtitles').select('id', { count: 'exact', head: true }).eq('video_id', video.id);
  if ((count || 0) >= 20) throw badRequest('too_many_subtitles', '20 pistes de sous-titres au maximum.');
  const key = `${video.storage_prefix}subs/${language}-${crypto.randomBytes(6).toString('hex')}.vtt`;
  await r2.putObject(video.storage_bucket, key, Buffer.from(vtt, 'utf8'), 'text/vtt; charset=utf-8',
    video.storage_bucket === 'private' ? 'private, max-age=3600' : `public, max-age=${settings.cache.segmentsMaxAge}, immutable`);
  const row = check(await db.from('video_subtitles').insert({ video_id: video.id, language, label, storage_key: key, file_size: Buffer.byteLength(vtt), is_default: !count }).select('id, language, label, is_default').single(), 'subtitle');
  res.status(201).json({ subtitle: { id: row.id, language: row.language, label: row.label, isDefault: row.is_default } });
});

app.delete('/api/videos/:id/subtitles/:sid', requireAuth, async (req, res) => {
  const video = await requireOwnedVideo(req.params.id, req.user.id);
  const { data: s } = await db.from('video_subtitles').select('*').eq('id', v.uuid(req.params.sid)).eq('video_id', video.id).maybeSingle();
  if (!s) throw notFound('Sous-titres introuvables.');
  await r2.deleteObject(video.storage_bucket, s.storage_key);
  await db.from('video_subtitles').delete().eq('id', s.id);
  res.json({ ok: true });
});

app.get('/api/videos/:id/access', requireAuth, async (req, res) => {
  const video = await requireOwnedVideo(req.params.id, req.user.id);
  const rows = check(await db.from('video_access_grants').select('user_id, granted_at, profiles(username, display_name, avatar_path)').eq('video_id', video.id), 'grants');
  res.json({ grants: rows.map((g) => ({ userId: g.user_id, username: g.profiles?.username, displayName: g.profiles?.display_name, avatar: avatar(g.profiles?.avatar_path), grantedAt: g.granted_at })) });
});

app.post('/api/videos/:id/access', requireAuth, RL.write, jsonBody, async (req, res) => {
  const video = await requireOwnedVideo(req.params.id, req.user.id);
  const username = v.text(req.body?.username, { field: 'identifiant', min: 3, max: 30 }).toLowerCase().replace(/^@/, '');
  const { data: p } = await db.from('profiles').select('id, username, display_name').ilike('username', username).maybeSingle();
  if (!p) throw notFound('Utilisateur introuvable.');
  if (p.id === req.user.id) throw badRequest('self_grant', 'Vous avez déjà accès à vos vidéos.');
  const { count } = await db.from('video_access_grants').select('user_id', { count: 'exact', head: true }).eq('video_id', video.id);
  if ((count || 0) >= 50) throw badRequest('too_many_grants', '50 personnes au maximum.');
  await db.from('video_access_grants').upsert({ video_id: video.id, user_id: p.id }, { onConflict: 'video_id,user_id', ignoreDuplicates: true });
  background('notify grant', () => db.rpc('create_notification', {
    p_user: p.id, p_type: 'account', p_actor: req.user.id, p_resource_type: 'video', p_resource_id: video.id,
    p_title: `${req.user.account.display_name} a partagé une vidéo privée avec vous`, p_content: video.title, p_link: `/watch/${video.id}`, p_dedup: `grant:${video.id}:${p.id}`,
  }));
  res.status(201).json({ grant: { userId: p.id, username: p.username, displayName: p.display_name } });
});

app.delete('/api/videos/:id/access/:userId', requireAuth, async (req, res) => {
  const video = await requireOwnedVideo(req.params.id, req.user.id);
  await db.from('video_access_grants').delete().eq('video_id', video.id).eq('user_id', v.uuid(req.params.userId));
  res.json({ ok: true });
});

/* =================================================================== */
/* 8. Réactions, vues, historique, à regarder plus tard                 */
/* =================================================================== */
app.post('/api/videos/:id/react', requireActive(), RL.write, jsonBody, async (req, res) => {
  const id = v.uuid(req.params.id, 'vidéo');
  const type = v.oneOf(req.body?.type, ['like', 'dislike', 'none'], 'réaction');
  if (!(await canView(id, req.user.id))) throw notFound('Vidéo introuvable.');
  if (type === 'none') {
    await db.from('video_reactions').delete().eq('video_id', id).eq('user_id', req.user.id);
  } else {
    // Une seule réaction par utilisateur et par vidéo (contrainte unique) : la nouvelle remplace l'ancienne.
    check(await db.from('video_reactions').upsert({ video_id: id, user_id: req.user.id, reaction_type: type }, { onConflict: 'video_id,user_id' }), 'reaction');
    if (type === 'like') {
      const video = await getVideoRow(id);
      background('notify reaction', () => db.rpc('create_notification', {
        p_user: video.owner_id, p_type: 'reaction', p_actor: req.user.id, p_resource_type: 'video', p_resource_id: id,
        p_title: 'Votre vidéo plaît', p_content: `${req.user.account.display_name} et d’autres personnes aiment « ${video.title} »`, p_link: `/watch/${id}`,
        p_dedup: `like:${id}:${Math.floor(Date.now() / (settings.notifications.reactionCooldownMinutes * 60_000))}`,
      }));
    }
  }
  const { data: st } = await db.from('video_statistics').select('like_count, dislike_count').eq('video_id', id).single();
  res.json({ reaction: type === 'none' ? null : type, likes: st.like_count, dislikes: st.dislike_count });
});

app.post('/api/videos/:id/view', express.text({ type: () => true, limit: '2kb' }), async (req, res) => {
  const id = v.uuid(req.params.id, 'vidéo');
  if (!(await canView(id, req.user?.id))) return res.status(204).end();
  const viewerKey = req.user ? `u:${req.user.id}` : `a:${anonymousKey(req.ip, req.headers['user-agent'])}`;
  stats.recordView(viewerKey, id);
  res.status(204).end();
});

app.post('/api/history', express.text({ type: () => true, limit: '4kb' }), async (req, res) => {
  let b;
  try { b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body; } catch { throw badRequest('invalid_json', 'Requête invalide.'); }
  const id = v.uuid(b.video_id, 'vidéo');
  const position = v.num(b.position, { min: 0, max: 1e7, field: 'position' });
  const watched = Math.min(Math.max(Number(b.watched_delta) || 0, 0), 120);
  if (watched) stats.recordWatchTime(id, watched);
  if (!req.user) return res.status(204).end();
  const { data: prefs } = await db.from('user_preferences').select('recommendation_prefs').eq('user_id', req.user.id).single();
  if (prefs?.recommendation_prefs?.history_paused) return res.status(204).end();
  if (!(await canView(id, req.user.id))) return res.status(204).end();
  await rpc('record_watch_progress', { p_user: req.user.id, p_video: id, p_position: position, p_completed: Boolean(b.completed) });
  if (b.from_recommendation) await db.rpc('record_impressions', { p_user: req.user.id, p_videos: [] });
  res.status(204).end();
});

app.get('/api/me/history', requireAuth, async (req, res) => {
  const { limit, offset } = v.page(req.query, { defaultLimit: 30 });
  const rows = check(await db.from('watch_history').select('video_id, last_position, completed, updated_at').eq('user_id', req.user.id)
    .order('updated_at', { ascending: false }).range(offset, offset + limit - 1), 'history');
  const ids = rows.map((r) => r.video_id);
  const vids = ids.length ? check(await db.from('video_cards').select('*').in('id', ids), 'history cards') : [];
  const visible = [];
  for (const r of vids) if (r.is_listed || r.owner_id === req.user.id || (await canView(r.id, req.user.id))) visible.push(r);
  const byId = new Map((await cards(visible)).map((c) => [c.id, c]));
  res.json({
    items: rows.filter((r) => byId.has(r.video_id)).map((r) => ({ video: byId.get(r.video_id), position: r.last_position, completed: r.completed, watchedAt: r.updated_at })),
    hasMore: rows.length === limit,
  });
});

app.delete('/api/me/history/:videoId', requireAuth, async (req, res) => {
  await db.from('watch_history').delete().eq('user_id', req.user.id).eq('video_id', v.uuid(req.params.videoId));
  res.json({ ok: true });
});

app.delete('/api/me/history', requireAuth, async (req, res) => {
  await db.from('watch_history').delete().eq('user_id', req.user.id);
  res.json({ ok: true });
});

app.get('/api/me/watch-later', requireAuth, async (req, res) => {
  const { limit, offset } = v.page(req.query, { defaultLimit: 40 });
  const rows = check(await db.from('watch_later').select('video_id, created_at').eq('user_id', req.user.id).order('created_at', { ascending: false }).range(offset, offset + limit - 1), 'watch later');
  const ids = rows.map((r) => r.video_id);
  const vids = ids.length ? check(await db.from('video_cards').select('*').in('id', ids), 'cards') : [];
  const ok = [];
  for (const r of vids) if (r.is_listed || r.owner_id === req.user.id || (await canView(r.id, req.user.id))) ok.push(r);
  const byId = new Map((await cards(ok)).map((c) => [c.id, c]));
  res.json({ items: rows.filter((r) => byId.has(r.video_id)).map((r) => ({ video: byId.get(r.video_id), addedAt: r.created_at })), hasMore: rows.length === limit });
});

app.post('/api/me/watch-later', requireAuth, RL.write, jsonBody, async (req, res) => {
  const id = v.uuid(req.body?.video_id, 'vidéo');
  if (!(await canView(id, req.user.id))) throw notFound('Vidéo introuvable.');
  const { error } = await db.from('watch_later').insert({ user_id: req.user.id, video_id: id });
  if (error && error.code !== '23505') throw new Error(error.message);
  res.json({ watchLater: true });
});

app.delete('/api/me/watch-later/:videoId', requireAuth, async (req, res) => {
  await db.from('watch_later').delete().eq('user_id', req.user.id).eq('video_id', v.uuid(req.params.videoId));
  res.json({ watchLater: false });
});

/* =================================================================== */
/* 9. Commentaires                                                      */
/* =================================================================== */
async function commentPayloads(rows, viewerId) {
  const authorIds = [...new Set(rows.flatMap((c) => [c.author_id, c.reply_to_author_id]).filter(Boolean))];
  const { data: authors } = authorIds.length ? await db.from('profiles').select('id, username, display_name, avatar_path, account_status').in('id', authorIds) : { data: [] };
  const byId = new Map((authors || []).map((a) => [a.id, a]));
  let mine = new Map();
  if (viewerId && rows.length) {
    const { data } = await db.from('comment_reactions').select('comment_id, reaction_type').eq('user_id', viewerId).in('comment_id', rows.map((r) => r.id));
    mine = new Map((data || []).map((r) => [r.comment_id, r.reaction_type]));
  }
  return rows.map((c) => {
    const a = byId.get(c.author_id);
    const visibleAuthor = a && ['active', 'limited', 'suspended'].includes(a.account_status);
    return {
      id: c.id, parentId: c.parent_id, content: c.status === 'deleted' ? '' : c.content, status: c.status, edited: c.edited,
      createdAt: c.created_at, likes: c.like_count, replies: c.reply_count, pinned: Boolean(c.pinned_at),
      author: visibleAuthor ? { id: a.id, username: a.username, displayName: a.display_name, avatar: avatar(a.avatar_path) } : null,
      replyTo: c.reply_to_author_id && byId.get(c.reply_to_author_id) ? { username: byId.get(c.reply_to_author_id).username } : null,
      myReaction: mine.get(c.id) || null, isMine: viewerId === c.author_id,
    };
  });
}

async function hiddenAuthorsFor(viewerId) {
  if (!viewerId) return [];
  const { data } = await db.from('user_blocks').select('blocked_id').eq('blocker_id', viewerId);
  return (data || []).map((b) => b.blocked_id);
}

app.get('/api/videos/:id/comments', async (req, res) => {
  const id = v.uuid(req.params.id, 'vidéo');
  if (!(await canView(id, req.user?.id))) throw notFound('Vidéo introuvable.');
  const { limit, offset } = v.page(req.query, { defaultLimit: 20, maxLimit: 50 });
  const sort = v.oneOf(req.query.sort, ['top', 'new'], 'tri', 'top');
  const hidden = await hiddenAuthorsFor(req.user?.id);
  let q = db.from('comments').select('*').eq('video_id', id).is('parent_id', null);
  q = req.user ? q.or(`status.eq.visible,and(author_id.eq.${req.user.id},status.eq.pending)`) : q.eq('status', 'visible');
  if (hidden.length) q = q.not('author_id', 'in', `(${hidden.join(',')})`);
  q = q.order('pinned_at', { ascending: false, nullsFirst: false });
  q = sort === 'top' ? q.order('like_count', { ascending: false }).order('created_at', { ascending: false }) : q.order('created_at', { ascending: false });
  const rows = check(await q.range(offset, offset + limit - 1), 'comments');
  const { data: st } = await db.from('video_statistics').select('comment_count').eq('video_id', id).single();
  res.json({ comments: await commentPayloads(rows, req.user?.id), total: st?.comment_count || 0, hasMore: rows.length === limit });
});

app.get('/api/comments/:id/replies', async (req, res) => {
  const { data: parent } = await db.from('comments').select('id, video_id').eq('id', v.uuid(req.params.id, 'commentaire')).maybeSingle();
  if (!parent || !(await canView(parent.video_id, req.user?.id))) throw notFound('Commentaire introuvable.');
  const { limit, offset } = v.page(req.query, { defaultLimit: 20, maxLimit: 50 });
  const hidden = await hiddenAuthorsFor(req.user?.id);
  let q = db.from('comments').select('*').eq('parent_id', parent.id);
  q = req.user ? q.or(`status.eq.visible,and(author_id.eq.${req.user.id},status.eq.pending)`) : q.eq('status', 'visible');
  if (hidden.length) q = q.not('author_id', 'in', `(${hidden.join(',')})`);
  const rows = check(await q.order('created_at', { ascending: true }).range(offset, offset + limit - 1), 'replies');
  res.json({ comments: await commentPayloads(rows, req.user?.id), hasMore: rows.length === limit });
});

app.post('/api/videos/:id/comments', requireActive('comment'), RL.comment, jsonBody, async (req, res) => {
  const id = v.uuid(req.params.id, 'vidéo');
  if (!(await canView(id, req.user.id))) throw notFound('Vidéo introuvable.');
  const video = await getVideoRow(id);
  if (!video.allow_comments) throw forbidden('Les commentaires sont désactivés sur cette vidéo.');
  if (video.publication_status !== 'published' && video.owner_id !== req.user.id) throw forbidden('Commentaires indisponibles.');
  if (await blockedBetween(req.user.id, video.owner_id)) throw forbidden('Vous ne pouvez pas commenter cette vidéo.');
  const content = v.text(req.body?.content, { field: 'commentaire', min: 1, max: 5000, multiline: true });
  let parentId = null; let parent = null;
  if (req.body?.parent_id) {
    parentId = v.uuid(req.body.parent_id, 'commentaire parent');
    const { data } = await db.from('comments').select('id, video_id, author_id, parent_id, status').eq('id', parentId).maybeSingle();
    if (!data || data.video_id !== id || !['visible'].includes(data.status)) throw notFound('Commentaire parent introuvable.');
    if (data.author_id && await blockedBetween(req.user.id, data.author_id)) throw forbidden('Vous ne pouvez pas répondre à ce commentaire.');
    parent = data;
  }
  const { data: me } = await db.from('profiles').select('created_at').eq('id', req.user.id).single();
  const screened = await moderation.screenComment({ content, authorId: req.user.id, accountCreatedAt: me.created_at });
  if (screened.status === 'removed') {
    // Conservé (invisible) pour permettre un recours réellement réexaminé, puis une restauration éventuelle.
    const removed = check(await db.from('comments').insert({ video_id: id, author_id: req.user.id, parent_id: parentId, content, status: 'removed' }).select('*').single(), 'comment insert');
    await moderation.afterCommentScreened(removed, screened).catch((err) => log.warn('comment moderation failed', { error: err }));
    throw badRequest('comment_refused', 'Votre commentaire n’a pas été publié : il ne respecte pas les règles communautaires (spam, arnaque, menace ou insulte). Vous pouvez contester cette décision depuis « Mon compte › Modération ».');
  }
  const row = check(await db.from('comments').insert({ video_id: id, author_id: req.user.id, parent_id: parentId, content, status: screened.status }).select('*').single(), 'comment insert');
  background('comment moderation', () => moderation.afterCommentScreened(row, screened));
  if (row.status === 'visible') {
    background('comment notifications', async () => {
      const link = `/watch/${id}?c=${row.id}`;
      if (parent?.author_id) {
        await db.rpc('create_notification', { p_user: parent.author_id, p_type: 'comment_reply', p_actor: req.user.id, p_resource_type: 'comment', p_resource_id: row.id,
          p_title: `${req.user.account.display_name} a répondu à votre commentaire`, p_content: content.slice(0, 200), p_link: link, p_dedup: `reply:${row.id}` });
      }
      if (video.owner_id !== parent?.author_id) {
        await db.rpc('create_notification', { p_user: video.owner_id, p_type: 'new_comment', p_actor: req.user.id, p_resource_type: 'comment', p_resource_id: row.id,
          p_title: `Nouveau commentaire sur « ${video.title.slice(0, 80)} »`, p_content: content.slice(0, 200), p_link: link, p_dedup: `comment:${row.id}` });
      }
    });
  }
  const [payload] = await commentPayloads([row], req.user.id);
  res.status(201).json({ comment: payload, notice: row.status === 'pending' ? 'Votre commentaire est en cours de vérification automatique avant d’être visible par tous.' : null });
});

app.patch('/api/comments/:id', requireActive('comment'), RL.comment, jsonBody, async (req, res) => {
  const { data: c } = await db.from('comments').select('*').eq('id', v.uuid(req.params.id, 'commentaire')).maybeSingle();
  if (!c || c.author_id !== req.user.id || ['deleted', 'removed'].includes(c.status)) throw notFound('Commentaire introuvable.');
  const content = v.text(req.body?.content, { field: 'commentaire', min: 1, max: 5000, multiline: true });
  const screened = await moderation.screenComment({ content, authorId: req.user.id });
  if (screened.status === 'removed') throw badRequest('comment_refused', 'Ce contenu ne respecte pas les règles communautaires.');
  const row = check(await db.from('comments').update({ content, edited: true, status: screened.status === 'pending' ? 'pending' : c.status === 'pending' ? 'pending' : c.status }).eq('id', c.id).select('*').single(), 'comment update');
  if (screened.decision !== 'allow') background('comment moderation', () => moderation.afterCommentScreened(row, screened));
  const [payload] = await commentPayloads([row], req.user.id);
  res.json({ comment: payload });
});

app.delete('/api/comments/:id', requireAuth, async (req, res) => {
  const { data: c } = await db.from('comments').select('id, author_id, video_id, reply_count, status').eq('id', v.uuid(req.params.id, 'commentaire')).maybeSingle();
  if (!c) throw notFound('Commentaire introuvable.');
  const { data: video } = await db.from('videos').select('owner_id').eq('id', c.video_id).single();
  const isAuthor = c.author_id === req.user.id;
  if (!isAuthor && video?.owner_id !== req.user.id) throw forbidden();
  // Le créateur peut retirer un commentaire sous sa vidéo ; l'auteur peut supprimer le sien.
  if (c.reply_count > 0) check(await db.from('comments').update({ status: 'deleted', content: '', pinned_at: null }).eq('id', c.id), 'comment delete');
  else check(await db.from('comments').delete().eq('id', c.id), 'comment delete');
  res.json({ ok: true });
});

app.post('/api/comments/:id/react', requireActive(), RL.write, jsonBody, async (req, res) => {
  const id = v.uuid(req.params.id, 'commentaire');
  const type = v.oneOf(req.body?.type, ['like', 'dislike', 'none'], 'réaction');
  const { data: c } = await db.from('comments').select('id, video_id, author_id, status, content').eq('id', id).maybeSingle();
  if (!c || c.status !== 'visible' || !(await canView(c.video_id, req.user.id))) throw notFound('Commentaire introuvable.');
  if (type === 'none') await db.from('comment_reactions').delete().eq('comment_id', id).eq('user_id', req.user.id);
  else {
    check(await db.from('comment_reactions').upsert({ comment_id: id, user_id: req.user.id, reaction_type: type }, { onConflict: 'comment_id,user_id' }), 'comment reaction');
    if (type === 'like' && c.author_id) {
      background('notify comment like', () => db.rpc('create_notification', {
        p_user: c.author_id, p_type: 'reaction', p_actor: req.user.id, p_resource_type: 'comment', p_resource_id: id,
        p_title: 'Votre commentaire plaît', p_content: c.content.slice(0, 120), p_link: `/watch/${c.video_id}?c=${id}`,
        p_dedup: `clike:${id}:${Math.floor(Date.now() / (settings.notifications.reactionCooldownMinutes * 60_000))}`,
      }));
    }
  }
  const { data: fresh } = await db.from('comments').select('like_count, dislike_count').eq('id', id).single();
  res.json({ reaction: type === 'none' ? null : type, likes: fresh.like_count });
});

app.post('/api/comments/:id/pin', requireAuth, async (req, res) => {
  const { data: c } = await db.from('comments').select('id, video_id, parent_id, status').eq('id', v.uuid(req.params.id)).maybeSingle();
  if (!c || c.parent_id || c.status !== 'visible') throw notFound('Commentaire introuvable.');
  await requireOwnedVideo(c.video_id, req.user.id);
  await db.from('comments').update({ pinned_at: null }).eq('video_id', c.video_id).not('pinned_at', 'is', null);
  check(await db.from('comments').update({ pinned_at: new Date().toISOString() }).eq('id', c.id), 'pin');
  res.json({ pinned: true });
});

app.delete('/api/comments/:id/pin', requireAuth, async (req, res) => {
  const { data: c } = await db.from('comments').select('id, video_id').eq('id', v.uuid(req.params.id)).maybeSingle();
  if (!c) throw notFound('Commentaire introuvable.');
  await requireOwnedVideo(c.video_id, req.user.id);
  await db.from('comments').update({ pinned_at: null }).eq('id', c.id);
  res.json({ pinned: false });
});

/* =================================================================== */
/* 10. Playlists                                                        */
/* =================================================================== */
async function playlistCards(rows) {
  const firstThumbs = new Map();
  const missing = rows.filter((r) => !r.thumbnail_path).map((r) => r.id);
  if (missing.length) {
    const { data } = await db.from('playlist_items').select('playlist_id, position, video_cards!inner(thumbnail_path, is_listed)')
      .in('playlist_id', missing).eq('video_cards.is_listed', true).order('position').limit(missing.length * 3);
    for (const it of data || []) if (!firstThumbs.has(it.playlist_id)) firstThumbs.set(it.playlist_id, it.video_cards.thumbnail_path);
  }
  const urls = await thumbUrls(rows.map((r) => r.thumbnail_path || firstThumbs.get(r.id)));
  return rows.map((r) => ({
    id: r.id, title: r.title, description: r.description, visibility: r.visibility, itemCount: r.item_count, updatedAt: r.updated_at,
    thumbnail: urls.get(r.thumbnail_path || firstThumbs.get(r.id)) || null, contains: r.contains,
    owner: r.owner_name ? { name: r.owner_name } : undefined,
  }));
}

async function ownedPlaylist(id, userId) {
  const { data } = await db.from('playlists').select('*').eq('id', v.uuid(id, 'playlist')).maybeSingle();
  if (!data || data.owner_id !== userId) throw notFound('Playlist introuvable.');
  return data;
}

app.get('/api/me/playlists', requireAuth, async (req, res) => {
  const rows = check(await db.from('playlists').select('*').eq('owner_id', req.user.id).order('updated_at', { ascending: false }).limit(200), 'playlists');
  if (req.query.contains && v.isUuid(req.query.contains)) {
    const { data } = await db.from('playlist_items').select('playlist_id').eq('video_id', req.query.contains).in('playlist_id', rows.map((r) => r.id));
    const set = new Set((data || []).map((d) => d.playlist_id));
    for (const r of rows) r.contains = set.has(r.id);
  }
  res.json({ playlists: await playlistCards(rows) });
});

app.post('/api/playlists', requireActive(), RL.write, jsonBody, async (req, res) => {
  const title = v.text(req.body?.title, { field: 'titre', min: 1, max: 120 });
  const description = v.text(req.body?.description || '', { field: 'description', max: 2000, multiline: true });
  const visibility = v.oneOf(req.body?.visibility, ['public', 'unlisted', 'private'], 'visibilité', 'private');
  if (visibility !== 'private') {
    const local = moderation.analyzeTextLocal(`${title}\n${description}`, { kind: 'playlist', linksAllowed: 3 });
    if (local.score >= settings.moderation.thresholds.act) throw badRequest('content_refused', 'Ce titre ne respecte pas les règles communautaires.');
  }
  const { count } = await db.from('playlists').select('id', { count: 'exact', head: true }).eq('owner_id', req.user.id);
  if ((count || 0) >= 500) throw badRequest('too_many_playlists', '500 playlists au maximum.');
  const row = check(await db.from('playlists').insert({ owner_id: req.user.id, title, description, visibility }).select('*').single(), 'playlist');
  if (req.body?.video_id && v.isUuid(req.body.video_id) && (await canView(req.body.video_id, req.user.id))) {
    await rpc('add_playlist_item', { p_playlist: row.id, p_video: req.body.video_id });
    row.item_count = 1;
  }
  res.status(201).json({ playlist: (await playlistCards([row]))[0] });
});

app.get('/api/playlists/:id', async (req, res) => {
  const { data: p } = await db.from('playlists').select('*, profiles(username, display_name, avatar_path, account_status)').eq('id', v.uuid(req.params.id, 'playlist')).maybeSingle();
  const isOwner = p && req.user?.id === p.owner_id;
  if (!p || (!isOwner && (p.visibility === 'private' || !['active', 'limited'].includes(p.profiles?.account_status)))) throw notFound('Playlist introuvable.');
  const items = check(await db.from('playlist_items').select('video_id, position, added_at').eq('playlist_id', p.id).order('position').limit(1000), 'items');
  const ids = items.map((i) => i.video_id);
  const vids = ids.length ? check(await db.from('video_cards').select('*').in('id', ids), 'cards') : [];
  const ok = [];
  for (const r of vids) if (r.is_listed || (r.visibility === 'unlisted' && r.publication_status === 'published') || r.owner_id === req.user?.id || (req.user && (await canView(r.id, req.user.id)))) ok.push(r);
  const byId = new Map((await cards(ok)).map((c) => [c.id, c]));
  const { data: ch } = await db.from('channels').select('slug').eq('owner_id', p.owner_id).eq('is_primary', true).maybeSingle();
  res.json({
    playlist: {
      ...(await playlistCards([p]))[0], isOwner,
      owner: { username: p.profiles?.username, displayName: p.profiles?.display_name, avatar: avatar(p.profiles?.avatar_path), channelSlug: ch?.slug },
    },
    items: items.filter((i) => byId.has(i.video_id)).map((i) => ({ video: byId.get(i.video_id), position: i.position, addedAt: i.added_at })),
    unavailable: items.filter((i) => !byId.has(i.video_id)).length,
  });
});

app.patch('/api/playlists/:id', requireActive(), RL.write, jsonBody, async (req, res) => {
  const p = await ownedPlaylist(req.params.id, req.user.id);
  const patch = {};
  if (req.body?.title !== undefined) patch.title = v.text(req.body.title, { field: 'titre', min: 1, max: 120 });
  if (req.body?.description !== undefined) patch.description = v.text(req.body.description, { field: 'description', max: 2000, multiline: true });
  if (req.body?.visibility !== undefined) patch.visibility = v.oneOf(req.body.visibility, ['public', 'unlisted', 'private'], 'visibilité');
  const row = check(await db.from('playlists').update(patch).eq('id', p.id).select('*').single(), 'playlist update');
  res.json({ playlist: (await playlistCards([row]))[0] });
});

app.delete('/api/playlists/:id', requireAuth, async (req, res) => {
  const p = await ownedPlaylist(req.params.id, req.user.id);
  check(await db.from('playlists').delete().eq('id', p.id), 'playlist delete');
  res.json({ ok: true });
});

app.post('/api/playlists/:id/items', requireActive(), RL.write, jsonBody, async (req, res) => {
  const p = await ownedPlaylist(req.params.id, req.user.id);
  const videoId = v.uuid(req.body?.video_id, 'vidéo');
  if (!(await canView(videoId, req.user.id))) throw notFound('Vidéo introuvable.');
  if (p.item_count >= 5000) throw badRequest('playlist_full', '5 000 vidéos au maximum par playlist.');
  await rpc('add_playlist_item', { p_playlist: p.id, p_video: videoId });
  res.json({ ok: true });
});

app.delete('/api/playlists/:id/items/:videoId', requireAuth, async (req, res) => {
  const p = await ownedPlaylist(req.params.id, req.user.id);
  await db.from('playlist_items').delete().eq('playlist_id', p.id).eq('video_id', v.uuid(req.params.videoId));
  res.json({ ok: true });
});

app.put('/api/playlists/:id/order', requireAuth, RL.write, jsonBody, async (req, res) => {
  const p = await ownedPlaylist(req.params.id, req.user.id);
  const ids = Array.isArray(req.body?.video_ids) ? req.body.video_ids : [];
  if (ids.length > 5000 || !ids.every(v.isUuid)) throw badRequest('invalid_order', 'Ordre invalide.');
  await rpc('reorder_playlist', { p_playlist: p.id, p_video_ids: ids });
  res.json({ ok: true });
});

/* =================================================================== */
/* 11. Découverte                                                       */
/* =================================================================== */
app.get('/api/home', async (req, res) => {
  const viewer = req.user?.id || null;
  const seed = seedFor(req);
  const [recommended, trending, latest, channels, continueRows, subs] = await Promise.all([
    rpc('recommend_videos', { p_viewer: viewer, p_limit: 24, p_offset: 0, p_seed: seed, p_category: null }),
    rpc('trending_videos', { p_category: null, p_limit: 12, p_offset: 0 }),
    db.from('video_cards').select('*').eq('is_recommendable', true).order('published_at', { ascending: false }).limit(12).then((r) => check(r, 'latest')),
    rpc('suggest_channels', { p_viewer: viewer, p_limit: 8, p_seed: seed }),
    viewer ? db.from('watch_history').select('video_id, last_position, updated_at').eq('user_id', viewer).eq('completed', false).gt('last_position', 10).order('updated_at', { ascending: false }).limit(8) : Promise.resolve({ data: [] }),
    viewer ? rpc('subscription_feed', { p_viewer: viewer, p_limit: 12, p_offset: 0 }) : Promise.resolve([]),
  ]);
  let continueWatching = [];
  if (continueRows.data?.length) {
    const vids = check(await db.from('video_cards').select('*').in('id', continueRows.data.map((r) => r.video_id)).eq('is_listed', true), 'continue');
    const byId = new Map((await cards(vids)).map((c) => [c.id, c]));
    continueWatching = continueRows.data.filter((r) => byId.has(r.video_id)).map((r) => ({ ...byId.get(r.video_id), position: r.last_position }));
  }
  if (viewer && recommended.length) background('impressions', () => rpc('record_impressions', { p_user: viewer, p_videos: recommended.slice(0, 12).map((r) => r.id) }));
  res.json({
    seed,
    recommended: await cards(recommended),
    trending: await cards(trending),
    latest: await cards(latest),
    subscriptions: await cards(subs),
    continueWatching,
    channels: channels.map((c) => ({ id: c.id, name: c.name, slug: c.slug, avatar: avatar(c.avatar_path), description: c.description, subscribers: c.subscriber_count, latestVideoAt: c.latest_video_at })),
    categories: await categories(),
  });
});

app.get('/api/feed/recommended', async (req, res) => {
  const { limit, offset } = v.page(req.query);
  const category = req.query.category ? v.int(req.query.category, { min: 1, max: 32767 }) : null;
  const seed = typeof req.query.seed === 'string' ? req.query.seed.slice(0, 120) : seedFor(req);
  const rows = await rpc('recommend_videos', { p_viewer: req.user?.id || null, p_limit: limit, p_offset: offset, p_seed: seed, p_category: category });
  if (req.user && rows.length) background('impressions', () => rpc('record_impressions', { p_user: req.user.id, p_videos: rows.map((r) => r.id) }));
  res.json({ videos: await cards(rows), hasMore: rows.length === limit, seed });
});

app.get('/api/trending', async (req, res) => {
  const { limit, offset } = v.page(req.query);
  let category = null;
  if (req.query.category) {
    const cat = (await categories()).find((c) => c.slug === req.query.category || String(c.id) === req.query.category);
    if (!cat) throw notFound('Catégorie introuvable.');
    category = cat.id;
  }
  const rows = await rpc('trending_videos', { p_category: category, p_limit: limit, p_offset: offset });
  res.json({ videos: await cards(rows), hasMore: rows.length === limit });
});

app.get('/api/latest', async (req, res) => {
  const { limit, offset } = v.page(req.query);
  const rows = check(await db.from('video_cards').select('*').eq('is_recommendable', true).order('published_at', { ascending: false }).range(offset, offset + limit - 1), 'latest');
  res.json({ videos: await cards(rows), hasMore: rows.length === limit });
});

app.get('/api/categories', async (_req, res) => {
  res.setHeader('Cache-Control', `public, max-age=${settings.cache.apiPublicMaxAge}`);
  res.json({ categories: await categories() });
});

app.get('/api/categories/:slug/videos', async (req, res) => {
  const cat = (await categories()).find((c) => c.slug === req.params.slug);
  if (!cat) throw notFound('Catégorie introuvable.');
  const { limit, offset } = v.page(req.query);
  const sort = v.oneOf(req.query.sort, ['recommended', 'latest', 'popular'], 'tri', 'recommended');
  let rows;
  if (sort === 'recommended') rows = await rpc('recommend_videos', { p_viewer: req.user?.id || null, p_limit: limit, p_offset: offset, p_seed: seedFor(req), p_category: cat.id });
  else {
    let q = db.from('video_cards').select('*').eq('is_listed', true).eq('category_id', cat.id);
    q = sort === 'popular' ? q.order('view_count', { ascending: false }) : q.order('published_at', { ascending: false });
    rows = check(await q.range(offset, offset + limit - 1), 'category');
  }
  res.json({ category: cat, videos: await cards(rows), hasMore: rows.length === limit });
});

app.get('/api/search', RL.search, async (req, res) => {
  const q = v.text(req.query.q, { field: 'recherche', min: 1, max: 200 });
  const type = v.oneOf(req.query.type, ['all', 'videos', 'channels', 'users', 'playlists', 'tags', 'categories'], 'type', 'all');
  const sort = v.oneOf(req.query.sort, ['relevance', 'date', 'popularity'], 'tri', 'relevance');
  const duration = req.query.duration ? v.oneOf(req.query.duration, ['short', 'medium', 'long'], 'durée') : null;
  const since = req.query.date ? { day: 1, week: 7, month: 31, year: 366 }[v.oneOf(req.query.date, ['day', 'week', 'month', 'year'], 'date')] : null;
  let category = null;
  if (req.query.category) category = (await categories()).find((c) => c.slug === req.query.category)?.id || null;
  const { limit, offset } = v.page(req.query, { defaultLimit: 20, maxLimit: 50 });
  const out = { query: q, type };
  const tasks = [];
  if (type === 'all' || type === 'videos') {
    tasks.push(rpc('search_videos', { p_query: q, p_sort: sort, p_duration: duration, p_category: category, p_since_days: since, p_limit: limit, p_offset: offset })
      .then(async (rows) => { out.videos = await cards(rows); out.hasMore = rows.length === limit; }));
  }
  if ((type === 'all' && offset === 0) || type === 'channels') {
    tasks.push(rpc('search_channels', { p_query: q, p_limit: type === 'all' ? 3 : limit, p_offset: type === 'all' ? 0 : offset })
      .then((rows) => { out.channels = rows.map((c) => ({ id: c.id, name: c.name, slug: c.slug, avatar: avatar(c.avatar_path), description: c.description, subscribers: c.subscriber_count, videoCount: Number(c.video_count) })); if (type === 'channels') out.hasMore = rows.length === limit; }));
  }
  if ((type === 'all' && offset === 0) || type === 'playlists') {
    tasks.push(rpc('search_playlists', { p_query: q, p_limit: type === 'all' ? 3 : limit, p_offset: type === 'all' ? 0 : offset })
      .then(async (rows) => { out.playlists = await playlistCards(rows.map((r) => ({ ...r, visibility: 'public' }))); if (type === 'playlists') out.hasMore = rows.length === limit; }));
  }
  if (type === 'users') {
    tasks.push(rpc('search_profiles', { p_query: q, p_limit: limit, p_offset: offset })
      .then((rows) => { out.users = rows.map((u) => ({ id: u.id, username: u.username, displayName: u.display_name, avatar: avatar(u.avatar_path), channelSlug: u.channel_slug })); out.hasMore = rows.length === limit; }));
  }
  if ((type === 'all' && offset === 0) || type === 'tags') {
    const norm = q.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    tasks.push(db.from('tags').select('name, usage_count').ilike('name', `%${norm.replace(/[%_]/g, '')}%`).gt('usage_count', 0).order('usage_count', { ascending: false }).limit(type === 'all' ? 6 : limit)
      .then((r) => { out.tags = (r.data || []).map((t) => ({ name: t.name, count: t.usage_count })); }));
  }
  if (type === 'all' || type === 'categories') {
    const nq = q.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    out.categories = (await categories()).filter((c) => c.name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().includes(nq) || c.slug.includes(nq));
  }
  await Promise.all(tasks);
  if (offset === 0 && (!out.videos || out.videos.length < 3)) out.suggestion = await rpc('spell_suggest', { p_query: q });
  if (req.user && offset === 0) {
    background('search history', async () => {
      const { data: prefs } = await db.from('user_preferences').select('recommendation_prefs').eq('user_id', req.user.id).single();
      if (prefs?.recommendation_prefs?.search_history_paused) return;
      await db.from('search_history').upsert({ user_id: req.user.id, query: q, created_at: new Date().toISOString() }, { onConflict: 'user_id,query', ignoreDuplicates: false })
        .then(async (r) => { if (r.error) { await db.from('search_history').delete().eq('user_id', req.user.id).ilike('query', q); await db.from('search_history').insert({ user_id: req.user.id, query: q }); } });
    });
  }
  res.json(out);
});

app.get('/api/search/suggest', RL.search, async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 100) : '';
  const out = [];
  if (req.user) {
    let hq = db.from('search_history').select('query').eq('user_id', req.user.id).order('created_at', { ascending: false }).limit(q ? 3 : 8);
    if (q) hq = hq.ilike('query', `${q.replace(/[%_]/g, '')}%`);
    const { data } = await hq;
    for (const h of data || []) out.push({ text: h.query, kind: 'history' });
  }
  if (q.trim().length >= 2) {
    const rows = await rpc('search_suggestions', { p_prefix: q, p_limit: 8 });
    for (const r of rows) if (!out.some((o) => o.text.toLowerCase() === r.suggestion.toLowerCase())) out.push({ text: r.suggestion, kind: r.kind });
  }
  res.json({ suggestions: out.slice(0, 10) });
});

app.get('/api/me/search-history', requireAuth, async (req, res) => {
  const rows = check(await db.from('search_history').select('id, query, created_at').eq('user_id', req.user.id).order('created_at', { ascending: false }).limit(100), 'search history');
  res.json({ items: rows });
});

app.delete('/api/me/search-history', requireAuth, async (req, res) => {
  let q = db.from('search_history').delete().eq('user_id', req.user.id);
  if (req.query.id && v.isUuid(req.query.id)) q = q.eq('id', req.query.id);
  await q;
  res.json({ ok: true });
});

app.get('/api/videos/:id/related', async (req, res) => {
  const id = v.uuid(req.params.id, 'vidéo');
  if (!(await canView(id, req.user?.id))) throw notFound('Vidéo introuvable.');
  const rows = await rpc('related_videos', { p_video: id, p_viewer: req.user?.id || null, p_limit: v.int(req.query.limit, { min: 1, max: 40, fallback: 20 }), p_seed: seedFor(req) });
  res.json({ videos: await cards(rows) });
});

app.post('/api/recommendations/feedback', requireAuth, RL.write, jsonBody, async (req, res) => {
  const id = v.uuid(req.body?.video_id, 'vidéo');
  const action = v.oneOf(req.body?.action, ['dismiss', 'undo_dismiss', 'click'], 'action');
  const { data: row } = await db.from('recommendation_feedback').select('*').eq('user_id', req.user.id).eq('video_id', id).maybeSingle();
  const next = { user_id: req.user.id, video_id: id, impressions: row?.impressions || 0, clicks: row?.clicks || 0, dismissed: row?.dismissed || false, updated_at: new Date().toISOString() };
  if (action === 'dismiss') next.dismissed = true;
  if (action === 'undo_dismiss') next.dismissed = false;
  if (action === 'click') next.clicks += 1;
  await db.from('recommendation_feedback').upsert(next, { onConflict: 'user_id,video_id' });
  res.json({ ok: true });
});

/* =================================================================== */
/* 12. Notifications, signalements, recours                             */
/* =================================================================== */
app.get('/api/notifications', requireAuth, async (req, res) => {
  const { limit, offset } = v.page(req.query, { defaultLimit: settings.notifications.pageSize, maxLimit: 50 });
  let q = db.from('notifications').select('*').eq('user_id', req.user.id).order('created_at', { ascending: false });
  if (req.query.unread === '1') q = q.is('read_at', null);
  const rows = check(await q.range(offset, offset + limit - 1), 'notifications');
  const actorIds = [...new Set(rows.map((r) => r.actor_id).filter(Boolean))];
  const { data: actors } = actorIds.length ? await db.from('profiles').select('id, username, display_name, avatar_path').in('id', actorIds) : { data: [] };
  const byId = new Map((actors || []).map((a) => [a.id, a]));
  res.json({
    notifications: rows.map((n) => ({
      id: n.id, type: n.notification_type, title: n.title, content: n.content, link: n.link, readAt: n.read_at, createdAt: n.created_at,
      actor: byId.get(n.actor_id) ? { username: byId.get(n.actor_id).username, displayName: byId.get(n.actor_id).display_name, avatar: avatar(byId.get(n.actor_id).avatar_path) } : null,
    })),
    hasMore: rows.length === limit,
  });
});

app.get('/api/notifications/unread-count', requireAuth, async (req, res) => {
  const { count } = await db.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', req.user.id).is('read_at', null);
  const { data: latest } = await db.from('notifications').select('id, title, content, link, created_at').eq('user_id', req.user.id).is('read_at', null).order('created_at', { ascending: false }).limit(1).maybeSingle();
  res.json({ count: count || 0, latest });
});

app.post('/api/notifications/read', requireAuth, jsonBody, async (req, res) => {
  let q = db.from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', req.user.id).is('read_at', null);
  if (req.body?.all !== true) {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.filter(v.isUuid).slice(0, 200) : [];
    if (!ids.length) throw badRequest('invalid_ids', 'Aucune notification indiquée.');
    q = q.in('id', ids);
  }
  await q;
  res.json({ ok: true });
});

app.delete('/api/notifications/:id', requireAuth, async (req, res) => {
  await db.from('notifications').delete().eq('user_id', req.user.id).eq('id', v.uuid(req.params.id));
  res.json({ ok: true });
});

app.post('/api/reports', requireAuth, RL.report, jsonBody, async (req, res) => {
  const targetType = v.oneOf(req.body?.target_type, ['video', 'comment', 'channel', 'profile'], 'type');
  const targetId = v.uuid(req.body?.target_id, 'cible');
  const reason = v.oneOf(req.body?.reason, ['spam', 'scam', 'hate', 'harassment', 'violence', 'sexual', 'child_safety', 'dangerous', 'impersonation', 'copyright', 'misinformation', 'self_harm', 'other'], 'motif');
  const details = v.text(req.body?.details || '', { field: 'précisions', max: 2000, multiline: true });
  const table = { video: 'videos', comment: 'comments', channel: 'channels', profile: 'profiles' }[targetType];
  const { data: exists } = await db.from(table).select('id').eq('id', targetId).maybeSingle();
  if (!exists) throw notFound('Contenu introuvable.');
  if (targetType === 'video' && !(await canView(targetId, req.user.id))) throw notFound('Contenu introuvable.');
  const { data: me } = await db.from('profiles').select('trust_score').eq('id', req.user.id).single();
  const { data, error } = await db.from('reports').insert({ reporter_id: req.user.id, target_type: targetType, target_id: targetId, reason, details, weight: Math.max(0.1, me?.trust_score ?? 0.5) * 2 }).select('id').single();
  if (error?.code === '23505') return res.json({ ok: true, message: 'Vous avez déjà signalé ce contenu. Il est en cours d’analyse.' });
  if (error) throw new Error(error.message);
  background('report', () => moderation.processReport(data.id));
  res.status(201).json({ ok: true, message: 'Merci. Le contenu va être analysé automatiquement. Un signalement ne suffit pas à lui seul à retirer un contenu.' });
});

app.get('/api/me/moderation', requireAuth, async (req, res) => {
  const [{ data: events }, { data: appeals }] = await Promise.all([
    db.from('moderation_events').select('id, target_type, target_id, detection_type, decision, reason, source, created_at, reversed_at, is_violation')
      .eq('subject_user_id', req.user.id).neq('decision', 'monitor').neq('decision', 'allow').order('created_at', { ascending: false }).limit(100),
    db.from('appeals').select('id, moderation_event_id, message, status, outcome_reason, created_at, resolved_at').eq('user_id', req.user.id).order('created_at', { ascending: false }),
  ]);
  const byEvent = new Map((appeals || []).map((a) => [a.moderation_event_id, a]));
  const { data: me } = await db.from('profiles').select('account_status, status_until, status_reason, restrictions').eq('id', req.user.id).single();
  res.json({
    account: { status: me.account_status, until: me.status_until, reason: me.status_reason, restrictions: me.restrictions },
    events: (events || []).map((e) => {
      const a = byEvent.get(e.id);
      return {
        id: e.id, targetType: e.target_type, targetId: e.target_id, category: e.detection_type, decision: e.decision, reason: e.reason,
        createdAt: e.created_at, reversedAt: e.reversed_at,
        appeal: a ? { id: a.id, status: a.status, outcome: a.outcome_reason, createdAt: a.created_at } : null,
        appealable: !a && !e.reversed_at && e.decision !== 'restore' && Date.now() - new Date(e.created_at) < 90 * 86400_000,
      };
    }),
  });
});

app.post('/api/appeals', requireAuth, RL.report, jsonBody, async (req, res) => {
  const eventId = v.uuid(req.body?.event_id, 'décision');
  const message = v.text(req.body?.message, { field: 'message', min: 10, max: 2000, multiline: true });
  const { data: ev } = await db.from('moderation_events').select('id, subject_user_id, reversed_at, decision').eq('id', eventId).maybeSingle();
  if (!ev || ev.subject_user_id !== req.user.id) throw notFound('Décision introuvable.');
  if (ev.reversed_at || ['allow', 'monitor', 'restore'].includes(ev.decision)) throw conflict('not_appealable', 'Cette décision ne peut pas être contestée.');
  const { data, error } = await db.from('appeals').insert({ user_id: req.user.id, moderation_event_id: eventId, message }).select('id').single();
  if (error?.code === '23505') throw conflict('already_appealed', 'Un recours a déjà été déposé pour cette décision.');
  if (error) throw new Error(error.message);
  background('appeal', () => moderation.reviewAppeal(data.id));
  res.status(201).json({ ok: true, message: 'Recours enregistré. Il est réexaminé automatiquement ; vous recevrez une notification avec le résultat.' });
});

/* =================================================================== */
/* 13. Studio                                                           */
/* =================================================================== */
app.get('/api/studio/videos', requireAuth, async (req, res) => {
  const { limit, offset } = v.page(req.query, { defaultLimit: 30 });
  const rows = check(await db.from('video_cards').select('*').eq('owner_id', req.user.id).order('created_at', { ascending: false }).range(offset, offset + limit - 1), 'studio');
  const ids = rows.map((r) => r.id);
  const { data: jobs } = ids.length ? await db.from('processing_jobs').select('video_id, job_type, status, progress, stage').in('video_id', ids).in('status', ['queued', 'running']) : { data: [] };
  const { data: extra } = ids.length ? await db.from('videos').select('id, processing_error, moderation_reason, publish_requested').in('id', ids) : { data: [] };
  const jobBy = new Map((jobs || []).map((j) => [j.video_id, j]));
  const exBy = new Map((extra || []).map((e) => [e.id, e]));
  const base = await cards(rows);
  res.json({
    videos: base.map((c, i) => ({
      ...c, publicationStatus: rows[i].publication_status, processingStatus: rows[i].processing_status, moderationStatus: rows[i].moderation_status,
      comments: rows[i].comment_count, dislikes: rows[i].dislike_count, processingError: exBy.get(c.id)?.processing_error, moderationReason: exBy.get(c.id)?.moderation_reason,
      publishRequested: exBy.get(c.id)?.publish_requested, job: jobBy.get(c.id) || null,
    })),
    hasMore: rows.length === limit,
  });
});

app.get('/api/studio/videos/:id', requireAuth, async (req, res) => {
  const video = await requireOwnedVideo(req.params.id, req.user.id);
  const [tags, { data: job }, { data: subs }, { data: st }, { data: session }, { data: daily }] = await Promise.all([
    videoTags(video.id),
    db.from('processing_jobs').select('job_type, status, progress, stage, attempts, error_message, updated_at').eq('video_id', video.id).order('created_at', { ascending: false }).limit(1).maybeSingle(),
    db.from('video_subtitles').select('id, language, label, is_default').eq('video_id', video.id),
    db.from('video_statistics').select('*').eq('video_id', video.id).maybeSingle(),
    db.from('upload_sessions').select('id, status, file_name, file_size').eq('video_id', video.id).order('created_at', { ascending: false }).limit(1).maybeSingle(),
    db.from('video_daily_stats').select('day, views, watch_seconds').eq('video_id', video.id).gte('day', new Date(Date.now() - 30 * 86400_000).toISOString().slice(0, 10)).order('day'),
  ]);
  const thumbs = await thumbUrls([video.thumbnail_path, ...(video.thumbnail_candidates || [])]);
  res.json({
    video: {
      id: video.id, title: video.title, description: video.description, visibility: video.visibility, publicationStatus: video.publication_status,
      processingStatus: video.processing_status, processingError: video.processing_error, moderationStatus: video.moderation_status, moderationReason: video.moderation_reason,
      publishRequested: video.publish_requested, categoryId: video.category_id, language: video.language, tags, allowComments: video.allow_comments,
      duration: video.duration, qualities: video.available_qualities, sourceInfo: video.source_info, createdAt: video.created_at, publishedAt: video.published_at,
      thumbnailPath: video.thumbnail_path, thumbnail: thumbs.get(video.thumbnail_path) || null,
      candidates: (video.thumbnail_candidates || []).map((p) => ({ path: p, url: thumbs.get(p)?.small || thumbs.get(p)?.large })),
      subtitles: (subs || []).map((s) => ({ id: s.id, language: s.language, label: s.label, isDefault: s.is_default })),
      stats: st ? { views: Number(st.view_count), likes: st.like_count, dislikes: st.dislike_count, comments: st.comment_count, watchHours: Math.round(Number(st.watch_seconds) / 360) / 10 } : null,
      daily: daily || [],
      job, upload: session ? { id: session.id, status: session.status, fileName: session.file_name, fileSize: Number(session.file_size) } : null,
    },
  });
});

app.get('/api/studio/overview', requireAuth, async (req, res) => {
  const { data: rows } = await db.from('video_cards').select('id, view_count, like_count, comment_count, publication_status').eq('owner_id', req.user.id);
  const { data: channel } = await db.from('channels').select('subscriber_count').eq('owner_id', req.user.id).eq('is_primary', true).single();
  const { data: sizes } = await db.from('video_assets').select('file_size, videos!inner(owner_id)').eq('videos.owner_id', req.user.id);
  res.json({
    videos: rows?.length || 0,
    published: (rows || []).filter((r) => r.publication_status === 'published').length,
    views: (rows || []).reduce((a, r) => a + Number(r.view_count), 0),
    likes: (rows || []).reduce((a, r) => a + r.like_count, 0),
    comments: (rows || []).reduce((a, r) => a + r.comment_count, 0),
    subscribers: channel?.subscriber_count || 0,
    storageBytes: (sizes || []).reduce((a, r) => a + Number(r.file_size), 0),
  });
});

/* =================================================================== */
/* 14. Pages (SPA, Open Graph, sitemap) et gestion des erreurs          */
/* =================================================================== */
app.use('/api', (_req, _res, next) => next(notFound('Point d’accès inconnu.')));

const staticOpts = (maxAge) => ({
  index: false, etag: true, lastModified: true, fallthrough: true,
  setHeaders: (res, file) => {
    if (/\.(woff2|svg|png|jpg|webp|ico)$/.test(file)) res.setHeader('Cache-Control', `public, max-age=${maxAge}`);
    else res.setHeader('Cache-Control', 'public, no-cache'); // JS/CSS : revalidation (ETag) à chaque chargement
  },
});
app.use('/assets', express.static(ASSETS_DIR, staticOpts(settings.cache.staticAssetsMaxAge)));
app.use('/pages', express.static(path.join(PUBLIC_DIR, 'pages'), staticOpts(0)));
app.use('/components', express.static(path.join(PUBLIC_DIR, 'components'), staticOpts(0)));
app.get('/favicon.ico', (_req, res) => res.redirect(301, '/assets/images/favicon.svg'));

app.get('/robots.txt', (_req, res) => {
  res.type('text/plain').send(`User-agent: *\nDisallow: /api/\nDisallow: /internal/\nDisallow: /studio\nDisallow: /settings\nSitemap: ${settings.server.publicUrl}/sitemap.xml\n`);
});

app.get('/sitemap.xml', async (_req, res) => {
  const [{ data: videos }, { data: channels }] = await Promise.all([
    db.from('video_cards').select('id, published_at').eq('is_listed', true).order('published_at', { ascending: false }).limit(20000),
    db.from('channels').select('slug, updated_at').eq('visibility', 'public').order('subscriber_count', { ascending: false }).limit(5000),
  ]);
  const u = settings.server.publicUrl;
  const urls = [`<url><loc>${u}/</loc></url>`, `<url><loc>${u}/trending</loc></url>`, `<url><loc>${u}/categories</loc></url>`,
    ...(videos || []).map((x) => `<url><loc>${u}/watch/${x.id}</loc><lastmod>${String(x.published_at).slice(0, 10)}</lastmod></url>`),
    ...(channels || []).map((c) => `<url><loc>${u}/c/${encodeURIComponent(c.slug)}</loc><lastmod>${String(c.updated_at).slice(0, 10)}</lastmod></url>`)];
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('')}</urlset>`);
});

const indexHtmlPath = path.join(PUBLIC_DIR, 'index.html');
let indexTemplate = fs.existsSync(indexHtmlPath) ? fs.readFileSync(indexHtmlPath, 'utf8') : '<!doctype html><title>Ondo</title>';
if (!settings.isProduction) {
  fs.watchFile(indexHtmlPath, { interval: 1000 }, () => {
    try { indexTemplate = fs.readFileSync(indexHtmlPath, 'utf8'); } catch { /* fichier en cours de remplacement */ }
  }).unref();
}
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function metaFor(urlPath) {
  const base = { title: `${settings.brand.name} — ${settings.brand.tagline}`, description: settings.brand.description, image: `${settings.server.publicUrl}/assets/images/og-default.png`, type: 'website', url: settings.server.publicUrl + urlPath };
  let m;
  if ((m = /^\/watch\/([0-9a-f-]{36})$/i.exec(urlPath))) {
    if (!(await canView(m[1], null))) return { ...base, robots: 'noindex' };
    const { data: vid } = await db.from('video_cards').select('*').eq('id', m[1]).maybeSingle();
    if (!vid) return base;
    const thumb = (await thumbUrls([vid.thumbnail_path])).get(vid.thumbnail_path);
    return { ...base, title: `${vid.title} — ${vid.channel_name}`, description: vid.description_excerpt || `Une vidéo de ${vid.channel_name} sur ${settings.brand.name}.`, image: thumb?.large || base.image, type: 'video.other', robots: vid.is_listed ? null : 'noindex', duration: vid.duration };
  }
  if ((m = /^\/c\/([a-z0-9-]{3,40})$/i.exec(urlPath))) {
    const c = await channelBySlug(m[1]);
    if (!c || c.visibility !== 'public') return base;
    return { ...base, title: `${c.name} — ${settings.brand.name}`, description: c.description?.slice(0, 200) || `La chaîne ${c.name} sur ${settings.brand.name}.`, image: avatar(c.avatar_path) || base.image, type: 'profile' };
  }
  if ((m = /^\/playlist\/([0-9a-f-]{36})$/i.exec(urlPath))) {
    const { data: p } = await db.from('playlists').select('title, description, visibility').eq('id', m[1]).maybeSingle();
    if (!p || p.visibility === 'private') return base;
    return { ...base, title: `${p.title} — Playlist ${settings.brand.name}`, description: p.description?.slice(0, 200) || base.description, robots: p.visibility === 'public' ? null : 'noindex' };
  }
  if (/^\/(settings|studio|upload|history|notifications|watch-later|subscriptions|playlists|account|reset-password)/.test(urlPath)) return { ...base, robots: 'noindex' };
  return base;
}

app.get(/^\/(?!api\/|assets\/|internal\/).*/, async (req, res) => {
  if (path.extname(req.path)) throw notFound();
  let meta;
  try { meta = await metaFor(req.path); } catch { meta = await metaFor('/'); }
  const tags = [
    `<title>${esc(meta.title)}</title>`,
    `<meta name="description" content="${esc(meta.description)}">`,
    meta.robots ? `<meta name="robots" content="${meta.robots}">` : '',
    `<link rel="canonical" href="${esc(meta.url)}">`,
    `<meta property="og:site_name" content="${esc(settings.brand.name)}">`,
    `<meta property="og:type" content="${meta.type}">`,
    `<meta property="og:title" content="${esc(meta.title)}">`,
    `<meta property="og:description" content="${esc(meta.description)}">`,
    `<meta property="og:url" content="${esc(meta.url)}">`,
    `<meta property="og:image" content="${esc(meta.image)}">`,
    meta.duration ? `<meta property="video:duration" content="${Math.round(meta.duration)}">` : '',
    `<meta name="twitter:card" content="summary_large_image">`,
  ].filter(Boolean).join('\n    ');
  res.setHeader('Cache-Control', 'no-cache');
  res.type('html').send(indexTemplate.replace('<!--META-->', tags));
});

// Gestionnaire d'erreurs central : messages clairs pour l'utilisateur, détails uniquement dans les journaux.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, _next) => {
  if (err.type === 'entity.too.large') err = new AppError(413, 'payload_too_large', 'Fichier ou requête trop volumineux.');
  if (err.type === 'entity.parse.failed') err = badRequest('invalid_json', 'Requête mal formée.');
  if (!(err instanceof AppError)) {
    log.error('unhandled error', { id: req.id, path: req.path, error: err });
    err = new AppError(500, 'internal_error', 'Une erreur inattendue est survenue. Réessayez dans un instant.');
  }
  if (res.headersSent) return;
  if (!req.path.startsWith('/api/') && !req.path.startsWith('/internal/') && err.status === 404 && req.accepts('html')) {
    return res.status(404).type('html').send(indexTemplate.replace('<!--META-->', `<title>Page introuvable — ${settings.brand.name}</title><meta name="robots" content="noindex">`));
  }
  res.status(err.status).json({ error: { code: err.code, message: err.message, ...(err.details ? { details: err.details } : {}), requestId: req.id } });
});

/* =================================================================== */
/* 15. Lancement et arrêt propre                                        */
/* =================================================================== */
let server = null;
export { app };

async function start() {
  await fsp.mkdir(settings.ffmpeg.workDir, { recursive: true });
  if (RUN_WEB) {
    stats.startStats();
    server = app.listen(settings.server.port, settings.server.host, () => {
      log.info('server listening', { port: settings.server.port, role: ROLE, url: settings.server.publicUrl });
    });
    server.keepAliveTimeout = 65_000;
    server.headersTimeout = 66_000;
    server.requestTimeout = 120_000;
  }
  if (RUN_WORKER) {
    // Nettoie les répertoires temporaires d'un précédent arrêt brutal.
    for (const d of await fsp.readdir(settings.ffmpeg.workDir).catch(() => [])) {
      if (/^(job|img)-/.test(d)) await fsp.rm(path.join(settings.ffmpeg.workDir, d), { recursive: true, force: true });
    }
    startWorker();
    maintenance.startMaintenance();
  }
}

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  log.info('shutting down', { signal });
  const force = setTimeout(() => process.exit(1), settings.server.shutdownGraceMs);
  force.unref();
  try {
    if (server) await new Promise((r) => server.close(r));
    if (RUN_WEB) await stats.stopStats();
    if (RUN_WORKER) { maintenance.stopMaintenance(); await stopWorker(); }
  } catch (err) {
    log.error('shutdown error', { error: err });
  }
  process.exit(0);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (err) => log.error('unhandled rejection', { error: err }));

if (process.env.ONDO_NO_AUTOSTART !== '1') start();
