'use strict';

const settings = require('../../settings');
const { log, httpErr, HttpError, unrefTimer } = require('./util');

// ---- Cookies (lecture minimale, sans dépendance) ----
function cookies(req, _res, next) {
    const out = {};
    const raw = req.headers.cookie;
    if (raw) {
        for (const part of raw.split(';')) {
            const i = part.indexOf('=');
            if (i < 1) continue;
            const k = part.slice(0, i).trim();
            if (!k || out[k] !== undefined) continue;
            try { out[k] = decodeURIComponent(part.slice(i + 1).trim()); } catch (e) { out[k] = part.slice(i + 1).trim(); }
        }
    }
    req.cookies = out;
    next();
}

// ---- En-têtes de sécurité (CSP stricte : aucun script en ligne) ----
function securityHeaders(req, res, next) {
    res.set({
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'Referrer-Policy': 'same-origin',
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
        'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
    });
    if (settings.server.nodeEnv === 'production') res.set('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
    next();
}

// ---- Protection CSRF : les requêtes qui modifient l'état doivent venir du même site ----
function sameOrigin(req, res, next) {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next();
    const origin = req.headers.origin || req.headers.referer;
    if (!origin) return res.status(403).send({ error: 'Origine de la requête manquante.', code: 'bad_origin' });
    try {
        if (new URL(origin).host !== req.headers.host) return res.status(403).send({ error: 'Origine de la requête refusée.', code: 'bad_origin' });
    } catch (e) { return res.status(403).send({ error: 'Origine de la requête refusée.', code: 'bad_origin' }); }
    next();
}

// ---- Limitation de débit en mémoire (fenêtre glissante, nettoyage périodique) ----
const buckets = new Map();
unrefTimer(setInterval(() => {
    const now = Date.now();
    for (const [k, v] of buckets) if (!v.length || now - v[v.length - 1] > 3600000) buckets.delete(k);
}, 5 * 60 * 1000));
function hit(key, max, windowMs) {
    const now = Date.now();
    const arr = (buckets.get(key) || []).filter((t) => now - t < windowMs);
    if (arr.length >= max) { buckets.set(key, arr); return Math.ceil((windowMs - (now - arr[0])) / 1000); }
    arr.push(now);
    buckets.set(key, arr);
    return 0;
}
function rateLimit(name, max, windowMs, keyFn) {
    return (req, res, next) => {
        const who = keyFn ? keyFn(req) : (req.user ? `u:${req.user.id}` : `ip:${req.ip}`);
        const wait = hit(`${name}:${who}`, max, windowMs);
        if (wait) {
            res.set('Retry-After', String(wait));
            return res.status(429).send({ error: `Trop de tentatives. Réessayez dans ${wait} s.`, code: 'too_many_requests', retryAfter: wait });
        }
        next();
    };
}

// ---- Enveloppe asynchrone + gestion d'erreurs homogène ----
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
function errorHandler(err, req, res, _next) {
    if (res.headersSent) return;
    if (err && err.type === 'entity.too.large') return res.status(413).send({ error: 'Contenu trop volumineux.', code: 'too_large' });
    if (err && err.type === 'entity.parse.failed') return res.status(400).send({ error: 'Données JSON invalides.', code: 'bad_json' });
    if (err instanceof HttpError || (err && err.status && err.status < 500)) {
        return res.status(err.status).send({ error: err.message, ...(err.code ? { code: err.code } : {}), ...(err.extra || {}) });
    }
    if (err && err.net) {
        log.warn(`[${req.method} ${req.path}] base indisponible :`, err.message);
        return res.status(503).send({ error: 'Service momentanément indisponible, réessayez dans un instant.', code: 'unavailable' });
    }
    log.error(`[${req.method} ${req.path}]`, err && (err.stack || err.message));
    res.status(500).send({ error: 'Erreur interne. L’incident a été journalisé.', code: 'server_error' });
}

// ---- Validation déclarative minimale ----
// Schéma : { champ: { type: 'string'|'int'|'number'|'bool'|'enum'|'array'|'object'|'email'|'uuid', required, min, max, values, items, trim } }
const EMAIL_RE = /^[a-z0-9._%+'-]{1,64}@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
function validate(body, schema, { partial = false } = {}) {
    const src = body && typeof body === 'object' ? body : {};
    const out = {};
    for (const [key, rule] of Object.entries(schema)) {
        let v = src[key];
        const label = rule.label || key;
        if (v === undefined || v === null || (v === '' && rule.type !== 'string')) {
            if (rule.required && !partial) throw httpErr(400, `Champ requis : ${label}.`, 'validation', { field: key });
            if (rule.default !== undefined && !partial) out[key] = typeof rule.default === 'function' ? rule.default() : rule.default;
            continue;
        }
        const bad = (why) => httpErr(400, `${label} : ${why}`, 'validation', { field: key });
        switch (rule.type) {
            case 'string': {
                if (typeof v !== 'string' && typeof v !== 'number') throw bad('texte attendu.');
                v = String(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '');
                if (rule.trim !== false) v = v.trim();
                if (rule.singleLine) v = v.replace(/[\r\n]+/g, ' ');
                if (rule.min && v.length < rule.min) throw bad(`${rule.min} caractères minimum.`);
                if (rule.max && v.length > rule.max) throw bad(`${rule.max} caractères maximum.`);
                if (rule.pattern && !rule.pattern.test(v)) throw bad('format invalide.');
                if (rule.required && !partial && !v) throw httpErr(400, `Champ requis : ${label}.`, 'validation', { field: key });
                break;
            }
            case 'email': {
                v = String(v).trim().toLowerCase();
                if (v.length > 254 || !EMAIL_RE.test(v)) throw bad('adresse e-mail invalide.');
                break;
            }
            case 'int': case 'number': {
                const n = rule.type === 'int' ? parseInt(v, 10) : Number(v);
                if (!Number.isFinite(n)) throw bad('nombre attendu.');
                if (rule.min !== undefined && n < rule.min) throw bad(`minimum ${rule.min}.`);
                if (rule.max !== undefined && n > rule.max) throw bad(`maximum ${rule.max}.`);
                v = n;
                break;
            }
            case 'bool': v = v === true || v === 'true' || v === 1 || v === '1'; break;
            case 'enum': if (!rule.values.includes(v)) throw bad('valeur non autorisée.'); break;
            case 'uuid': if (!/^[0-9a-f-]{36}$/i.test(String(v))) throw bad('identifiant invalide.'); v = String(v); break;
            case 'array': {
                if (!Array.isArray(v)) throw bad('liste attendue.');
                if (rule.max && v.length > rule.max) throw bad(`${rule.max} éléments maximum.`);
                if (rule.items) v = v.map((x, i) => validate({ x }, { x: { ...rule.items, label: `${label}[${i}]`, required: true } }).x);
                if (rule.unique) v = [...new Set(v)];
                break;
            }
            case 'object': {
                if (typeof v !== 'object' || Array.isArray(v)) throw bad('objet attendu.');
                const size = JSON.stringify(v).length;
                if (size > (rule.maxBytes || 20000)) throw bad('contenu trop volumineux.');
                if (rule.schema) v = validate(v, rule.schema, { partial });
                break;
            }
            default: break;
        }
        out[key] = v;
    }
    return out;
}

module.exports = { cookies, securityHeaders, sameOrigin, rateLimit, hit, wrap, errorHandler, validate, EMAIL_RE };
