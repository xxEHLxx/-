'use strict';

/**
 * KEWA — marketplace d'agents IA pour WhatsApp.
 * Point d'entrée unique : `node index.js` (ou PM2 via ecosystem.config.js).
 * `node index.js --print-schema` affiche la migration SQL à exécuter dans Supabase.
 */
const fs = require('fs');
const path = require('path');

if (process.argv.includes('--print-schema')) {
    process.stdout.write(fs.readFileSync(path.join(__dirname, 'plugins/core/schema.sql'), 'utf8'));
    process.exit(0);
}

process.umask(0o077);

const express = require('express');
const settings = require('./settings');
const { log, sleep } = require('./plugins/core/util');
const db = require('./plugins/core/db');
const http = require('./plugins/core/http');
const platform = require('./plugins/core/platform');
const bus = require('./plugins/core/bus');
const audit = require('./plugins/core/audit');
const auth = require('./plugins/auth');
const roles = require('./plugins/auth/roles');
const ai = require('./plugins/ai/freemodel');
const identity = require('./plugins/identity/engine');
const registry = require('./plugins/agents/registry');
const catalog = require('./plugins/marketplace/catalog');
const conversations = require('./plugins/agents/conversations');
const runtime = require('./plugins/agents/runtime');
const activity = require('./plugins/activity');
const manager = require('./plugins/whatsapp/manager');

const S = settings.server || {};
const dbReady = !!(settings.supabase && settings.supabase.url && settings.supabase.serviceKey);
const authReady = !!(settings.auth && settings.auth.jwtSecret);

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', S.trustProxy ?? 1);
app.use(http.securityHeaders);
app.use(http.cookies);
app.use(express.json({ limit: S.maxJsonBody || '256kb' }));

// Identifiant d'instance visible uniquement en local : permet à un second démarrage de reconnaître une instance KEWA déjà active.
const INSTANCE = { pid: process.pid, startedAt: new Date().toISOString(), name: (S.pm2Name || 'kewa') };
const isLoopback = (ip) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(String(ip || ''));
app.get('/api/health', (req, res) => {
    if (isLoopback(req.socket.remoteAddress)) res.set('X-KEWA-Instance', `${INSTANCE.name};pid=${INSTANCE.pid};since=${INSTANCE.startedAt}`);
    res.send({ ok: dbReady && authReady, configured: dbReady && authReady, uptime: Math.round(process.uptime()), whatsapp: manager.summary(), ai: { configured: ai.configured(), paused: !!ai.status().paused } });
});

// Informations publiques de la marque (pied de page, réseaux configurés).
app.get('/api/site', (_req, res) => {
    const B = settings.brand || {};
    const social = Object.fromEntries(Object.entries(B.social || {}).filter(([, v]) => /^https:\/\//.test(String(v || ''))));
    const R = settings.retention || {};
    res.set('Cache-Control', 'public, max-age=300').send({ name: B.name || 'KEWA', legalName: B.legalName || 'KEWA', contactEmail: B.contactEmail || null, country: B.country || 'Gabon', social,
        retention: { activityDays: R.activityDays, messagesKept: R.conversationMessagesKept, conversationIdleDays: R.conversationIdleDays, recordsClosedDays: R.recordsClosedDays } });
});

// Sans base ni secret, seule l'interface est servie : l'API répond clairement au lieu d'échouer au hasard.
if (!dbReady || !authReady) {
    const why = !dbReady ? 'Supabase n’est pas configuré (supabase.url / supabase.serviceKey dans settings.js).' : 'auth.jwtSecret est vide dans settings.js.';
    app.use(['/api', '/auth'], (_req, res) => res.status(503).send({ error: `Configuration serveur incomplète : ${why}`, code: 'not_configured' }));
}

app.use(['/api', '/auth'], auth.attachUser, http.sameOrigin, (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

// Mode maintenance : lecture seule pour les membres, l'administration garde la main.
app.use('/api', (req, res, next) => {
    if (!platform.get('maintenance') || req.method === 'GET' || roles.can(req.owner, 'users.manage') || req.path.startsWith('/admin')) return next();
    res.status(503).send({ error: 'KEWA est en maintenance : les modifications sont momentanément suspendues.', code: 'maintenance' });
});

// Authentification (flux e-mail approuvé conservé) et compte.
app.use('/auth', auth.routes());
app.use('/api/account', auth.requireAuth, auth.accountRoutes());

// Public (visiteurs compris).
app.use('/api/marketplace', require('./plugins/marketplace/routes').routes());
app.use('/api/identity', require('./plugins/identity/routes').routes());

// Privé.
const agentRoutes = require('./plugins/agents/routes');
app.get('/api/events', auth.requireAuth, (req, res) => bus.subscribe(req, res));
app.use('/api/dashboard', auth.requireAuth, require('./plugins/dashboard/routes').routes());
app.use('/api/installations', auth.requireAuth, agentRoutes.installationRoutes());
app.use('/api/data', auth.requireAuth, agentRoutes.dataRoutes());
app.use('/api/studio', auth.requireAuth, agentRoutes.studioRoutes());
app.use('/api/connections', auth.requireAuth, require('./plugins/whatsapp/routes').routes());
app.use('/api/moderation', auth.requireAuth, require('./plugins/moderation/routes').routes());
app.use('/api/activity', auth.requireAuth, activity.routes());
app.use('/api/ai', auth.requireAuth, require('./plugins/ai/routes').routes());
app.use('/api/admin', auth.requireAuth, require('./plugins/admin/routes').routes());
app.use('/api', (_req, res) => res.status(404).send({ error: 'Route inconnue.', code: 'not_found' }));

// Avatars des agents : rendu SVG procédural depuis la fiche enregistrée, mis en cache (mémoire + navigateur).
const seo = require('./plugins/core/seo');
app.get('/media/avatars/:id.svg', seo.avatar);
app.get('/sitemap.xml', seo.sitemap);
app.get('/robots.txt', seo.robots);

// Interface (application monopage sans étape de compilation).
const PUBLIC = path.join(__dirname, 'public');
app.use(express.static(PUBLIC, {
    index: false, maxAge: S.nodeEnv === 'production' ? '1h' : 0,
    setHeaders: (res, file) => { if (/\.(html)$/.test(file)) res.set('Cache-Control', 'no-cache'); }
}));
const indexHtml = path.join(PUBLIC, 'index.html');
app.get('*', (req, res, next) => {
    if (req.path.includes('.') || req.path.startsWith('/api/')) return next();
    res.set('Cache-Control', 'no-cache');
    // Pages publiques des agents : titre, description, aperçus de partage et données structurées côté serveur.
    // Ancienne adresse d'un agent renommé : redirection permanente vers son adresse actuelle.
    seo.canonicalAgentPath(req.path).then((to) => (to ? res.redirect(301, to) : seo.page(req, indexHtml).then((html) => res.type('html').send(html)))).catch(next);
});
app.use((_req, res) => res.status(404).send('Introuvable.'));
app.use(http.errorHandler);

// ---------- Démarrage ----------
async function boot() {
    if (!dbReady || !authReady) {
        log.error('Configuration incomplète : renseignez supabase.url, supabase.serviceKey et auth.jwtSecret dans settings.js, puis redémarrez.');
        return;
    }
    const missing = await db.checkSchema().catch((e) => { log.warn('Vérification du schéma impossible :', e.message); return []; });
    if (missing.length) {
        log.error(`Schéma Supabase incomplet (${missing.join(', ')}). Exécutez la migration : node index.js --print-schema, puis collez-la dans Supabase > SQL Editor.`);
        return;
    }
    await platform.load();
    await auth.svc.syncAdmins().catch((e) => log.warn('Synchronisation des administrateurs :', e.message));
    identity.registerItems('tool', Object.fromEntries(Object.entries(registry.TOOLS).map(([k, t]) => [k, { functional: t.functional, role: t.role }])));
    await catalog.seed().catch((e) => log.error('Catalogue officiel non initialisé :', e.message));
    // Noms de marque « KEWA + mot anglais » (sans IA si elle n'est pas configurée), puis avatars persistants.
    await catalog.ensureOfficialPersonas().catch((e) => log.warn('Noms des agents reportés :', e.message));
    await catalog.ensureVisuals().catch((e) => log.warn('Avatars des agents reportés :', e.message));
    runtime.start();
    await require('./plugins/moderation/engine').start().catch((e) => log.warn('Modération des groupes :', e.message));
    activity.startCleanup();
    await manager.restoreAll().catch((e) => log.error('Restauration WhatsApp :', e.message));
    // Identités de plateforme générées en arrière-plan (sans bloquer le service).
    if (ai.configured() && settings.identity.autoGenerate !== false) {
        (async () => {
            await sleep(3000);
            await identity.ensurePlatform().catch((e) => log.warn('Identités de plateforme reportées :', e.message));
        })();
    } else if (!ai.configured()) log.warn('Clé FreeModel absente (ai.apiKey) : les agents et le moteur d’identité restent inactifs.');
}

// ---------- Écoute : une seule instance KEWA par port ----------
// Code de sortie 78 (configuration) : ecosystem.config.js le déclare dans stop_exit_codes, PM2 ne relance donc pas en boucle.
const EXIT_CONFLICT = 78;
const PORT = S.port || 3001;
const HOST = S.host || '0.0.0.0';
// Qui occupe déjà le port ? Une instance KEWA se reconnaît à son en-tête local X-KEWA-Instance ; rien d'autre n'est touché.
function probePort() {
    return new Promise((resolve) => {
        const req = require('http').get({ host: '127.0.0.1', port: PORT, path: '/api/health', timeout: 2500 }, (res) => {
            res.resume();
            resolve({ busy: true, kewa: res.headers['x-kewa-instance'] || null });
        });
        req.on('timeout', () => { req.destroy(); resolve({ busy: true, kewa: null, silent: true }); });
        req.on('error', (e) => resolve({ busy: e.code !== 'ECONNREFUSED', kewa: null, error: e.code }));
    });
}
function conflict(who) {
    if (who && who.kewa) log.error(`Une autre instance KEWA écoute déjà sur le port ${PORT} (${who.kewa}). Cette instance s’arrête sans rien modifier. Vérifiez « pm2 ls » : une seule entrée KEWA doit rester (ou arrêtez le « node index.js » lancé à la main).`);
    else log.error(`Le port ${PORT} est déjà utilisé par une autre application (non KEWA). KEWA ne touche pas aux autres applications : choisissez un port libre dans settings.js (server.port) puis redémarrez.`);
    process.exit(EXIT_CONFLICT);
}
let server = null;
async function listen() {
    const who = await probePort();
    if (who.busy) return conflict(who);
    server = app.listen(PORT, HOST, () => {
        log.info(`KEWA à l’écoute sur ${HOST}:${PORT} (pid ${process.pid})`);
        boot().catch((e) => log.error('Démarrage :', e.stack || e.message));
    });
    server.on('error', async (e) => {
        if (e.code === 'EADDRINUSE') return conflict(await probePort());
        log.error('Serveur HTTP :', e.message);
    });
    server.keepAliveTimeout = 65000;
    server.headersTimeout = 66000;
}
listen();

let stopping = false;
async function shutdown(signal) {
    if (stopping) return;
    stopping = true;
    log.info(`Arrêt (${signal})…`);
    if (server) server.close();
    const hard = setTimeout(() => process.exit(0), 8000);
    hard.unref();
    // Les sessions WhatsApp sont fermées sans déconnexion : elles reprennent au démarrage suivant.
    await manager.shutdown().catch(() => {});
    await Promise.allSettled([conversations.flush(), activity.flush(), audit.flush()]);
    process.exit(0);
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('message', (m) => { if (m === 'shutdown') shutdown('pm2'); });

// Une erreur isolée est journalisée sans tuer le processus ; une rafale déclenche une sortie propre (PM2 relance).
const crashes = [];
function onFatal(kind, err) {
    log.error(`${kind} :`, err && (err.stack || err.message || err));
    const now = Date.now();
    crashes.push(now);
    while (crashes.length && now - crashes[0] > 60000) crashes.shift();
    if (crashes.length >= 10) { log.error('Trop d’erreurs en une minute : redémarrage contrôlé.'); shutdown('errors'); }
}
process.on('uncaughtException', (e) => onFatal('Exception non interceptée', e));
process.on('unhandledRejection', (e) => onFatal('Promesse rejetée', e));
