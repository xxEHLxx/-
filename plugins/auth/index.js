'use strict';

const express = require('express');
const svc = require('./service');
const roles = require('./roles');
const platform = require('../core/platform');
const { audit } = require('../core/audit');
const { wrap, rateLimit, validate } = require('../core/http');
const { httpErr, cleanLine } = require('../core/util');

// ---------- Middlewares ----------
async function attachUser(req, res, next) {
    try {
        const claims = svc.readToken(req);
        const owner = claims ? await svc.resolveSession(claims) : null;
        if (owner) {
            req.user = { id: owner.id, jti: claims.jti || null }; req.owner = owner;
            await svc.renewSession(res, claims, owner).catch(() => {});
        }
    } catch (e) { /* session illisible : visiteur */ }
    next();
}
function requireAuth(req, res, next) {
    if (!req.user) return res.status(401).send({ error: 'Connexion requise.', code: 'auth_required' });
    next();
}
const requirePerm = (perm) => (req, res, next) => {
    if (!req.user) return res.status(401).send({ error: 'Connexion requise.', code: 'auth_required' });
    if (!roles.can(req.owner, perm)) return res.status(403).send({ error: 'Action non autorisée pour votre rôle.', code: 'forbidden' });
    next();
};

// ---------- Routes ----------
function routes() {
    const r = express.Router();
    const meta = (req) => ({ ip: req.ip, ua: req.headers['user-agent'] });
    const noStore = (res) => res.set('Cache-Control', 'no-store');
    r.use((req, res, next) => { noStore(res); next(); });

    // Session courante (toujours 200).
    r.get('/session', (req, res) => {
        res.send(req.owner ? { authenticated: true, user: svc.publicOwner(req.owner) } : { authenticated: false });
    });

    // Inscription / connexion / récupération par e-mail approuvé.
    r.post('/email/request', rateLimit('auth-email', 12, 15 * 60 * 1000, (req) => req.ip), wrap(async (req, res) => {
        const b = validate(req.body, {
            email: { type: 'email', required: true, label: 'Adresse e-mail' },
            purpose: { type: 'enum', values: ['login', 'create', 'reset'], default: 'login' },
            name: { type: 'string', max: 60, label: 'Nom' }
        });
        if (b.purpose === 'create' && (!b.name || b.name.length < 2)) throw httpErr(400, 'Indiquez votre nom (2 caractères minimum).', 'validation', { field: 'name' });
        res.send({ status: 'sent', ...(await svc.startEmailRequest({ ...b, ...meta(req), registrationOpen: platform.get('registrationOpen') })) });
    }));
    r.post('/email/status', rateLimit('auth-status', 240, 60 * 1000, (req) => req.ip), wrap(async (req, res) => {
        const b = req.body || {};
        res.send(await svc.poll(b.id, b.secret, res, meta(req)));
    }));
    r.post('/email/cancel', rateLimit('auth-cancel', 60, 15 * 60 * 1000, (req) => req.ip), (req, res) => {
        const b = req.body || {};
        res.send({ status: svc.cancel(b.id, b.secret) ? 'cancelled' : 'unknown' });
    });
    r.post('/email/decision', rateLimit('auth-decision', 40, 15 * 60 * 1000, (req) => req.ip), wrap(async (req, res) => {
        const b = req.body || {};
        res.send(await svc.decide(String(b.token || '').slice(0, 200), b.action === 'accept' ? 'accept' : 'deny', { registrationOpen: platform.get('registrationOpen') }));
    }));

    // Connexion par mot de passe (si l'utilisateur en a défini un).
    r.post('/password/login', rateLimit('auth-password', 15, 15 * 60 * 1000, (req) => req.ip), wrap(async (req, res) => {
        const b = validate(req.body, { email: { type: 'email', required: true, label: 'Adresse e-mail' }, password: { type: 'string', required: true, max: 200, trim: false, label: 'Mot de passe' } });
        res.send(await svc.passwordLogin({ ...b, ...meta(req) }, res));
    }));
    r.post('/mfa', rateLimit('auth-mfa', 20, 15 * 60 * 1000, (req) => req.ip), wrap(async (req, res) => {
        const b = validate(req.body, { ticket: { type: 'string', required: true, max: 100 }, code: { type: 'string', required: true, max: 12 } });
        res.send(await svc.completeMfa({ ...b, ...meta(req) }, res));
    }));

    r.post('/logout', wrap(async (req, res) => {
        if (req.user && req.user.jti) await svc.revokeSession(req.user.id, req.user.jti).catch(() => {});
        svc.clearSession(res);
        res.send({ status: 'ok' });
    }));
    return r;
}

// Compte : profil, sécurité, sessions (routes privées).
function accountRoutes() {
    const r = express.Router();
    r.use(requireAuth);
    r.get('/', wrap(async (req, res) => {
        res.send({ user: svc.publicOwner(req.owner), resetGrant: svc.hasResetGrant(req.user.id), roles: Object.fromEntries(Object.entries(roles.ROLES).map(([k, v]) => [k, v.label])) });
    }));
    r.patch('/', wrap(async (req, res) => {
        const b = validate(req.body, {
            name: { type: 'string', min: 2, max: 60, singleLine: true, label: 'Nom' },
            lang: { type: 'enum', values: ['fr', 'en'] },
            preferences: { type: 'object', maxBytes: 2000 }
        }, { partial: true });
        const patch = {};
        if (b.name !== undefined) patch.name = cleanLine(b.name, 60);
        if (b.lang !== undefined) patch.lang = b.lang;
        if (b.preferences !== undefined) {
            const p = b.preferences;
            const allowed = {};
            if (['light', 'dark', 'system'].includes(p.theme)) allowed.theme = p.theme;
            if (typeof p.reducedMotion === 'boolean') allowed.reducedMotion = p.reducedMotion;
            patch.preferences = { ...(req.owner.preferences || {}), ...allowed };
        }
        if (!Object.keys(patch).length) throw httpErr(400, 'Aucune modification.', 'validation');
        const owner = await svc.updateOwner(req.user.id, patch);
        res.send({ user: svc.publicOwner(owner) });
    }));
    r.post('/email', rateLimit('email-change', 8, 60 * 60 * 1000), wrap(async (req, res) => {
        const b = validate(req.body, { email: { type: 'email', required: true, label: 'Nouvelle adresse' } });
        audit(req, 'account.email_change_request', req.user.id);
        res.send({ status: 'sent', ...(await svc.startEmailChange(req.user.id, b.email, { ip: req.ip, ua: req.headers['user-agent'] })) });
    }));
    r.post('/password', rateLimit('password-set', 10, 60 * 60 * 1000), wrap(async (req, res) => {
        const b = validate(req.body, { current: { type: 'string', max: 200, trim: false }, password: { type: 'string', required: true, max: 200, trim: false, label: 'Nouveau mot de passe' } });
        await svc.setPassword(req.user.id, b);
        audit(req, 'account.password_set', req.user.id);
        res.send({ status: 'ok' });
    }));
    r.delete('/password', rateLimit('password-set', 10, 60 * 60 * 1000), wrap(async (req, res) => {
        await svc.removePassword(req.user.id, String((req.body || {}).current || ''));
        audit(req, 'account.password_removed', req.user.id);
        res.send({ status: 'ok' });
    }));
    r.post('/2fa/setup', rateLimit('totp', 10, 60 * 60 * 1000), wrap(async (req, res) => res.send(await svc.totpSetup(req.user.id))));
    r.post('/2fa/enable', rateLimit('totp', 10, 60 * 60 * 1000), wrap(async (req, res) => {
        await svc.totpEnable(req.user.id, String((req.body || {}).code || ''));
        audit(req, 'account.2fa_enabled', req.user.id);
        res.send({ status: 'ok' });
    }));
    r.post('/2fa/disable', rateLimit('totp', 10, 60 * 60 * 1000), wrap(async (req, res) => {
        await svc.totpDisable(req.user.id, String((req.body || {}).code || ''));
        audit(req, 'account.2fa_disabled', req.user.id);
        res.send({ status: 'ok' });
    }));
    r.get('/sessions', wrap(async (req, res) => res.send({ sessions: await svc.listSessions(req.user.id, req.user.jti) })));
    r.delete('/sessions/:id', wrap(async (req, res) => {
        await svc.revokeSession(req.user.id, String(req.params.id).slice(0, 64));
        audit(req, 'account.session_revoked', req.params.id);
        res.send({ status: 'ok' });
    }));
    r.post('/sessions/revoke-all', wrap(async (req, res) => {
        await svc.revokeAll(req.user.id);
        svc.clearSession(res);
        audit(req, 'account.sessions_revoked_all', req.user.id);
        res.send({ status: 'ok' });
    }));
    return r;
}

module.exports = { attachUser, requireAuth, requirePerm, routes, accountRoutes, svc, roles };
