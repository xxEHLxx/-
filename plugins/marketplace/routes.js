'use strict';

// Marketplace : consultation publique (visiteurs compris), favoris et avis pour les membres connectés.
const express = require('express');
const catalog = require('./catalog');
const identity = require('../identity/engine');
const registry = require('../agents/registry');
const roles = require('../auth/roles');
const { audit } = require('../core/audit');
const { wrap, rateLimit, validate } = require('../core/http');
const { httpErr, isUuid } = require('../core/util');
const { requireAuth, requirePerm } = require('../auth');

const SORTS = ['popular', 'rating', 'recent', 'name'];

async function loadVisible(req, idOrSlug) {
    const a = isUuid(idOrSlug) ? await catalog.getById(idOrSlug) : /^[a-z0-9-]{2,80}$/.test(idOrSlug) ? await catalog.getBySlug(idOrSlug) : null;
    const moderator = req.owner && roles.can(req.owner, 'marketplace.moderate');
    if (!catalog.canView(a, req.user && req.user.id, { shareToken: req.query.share || (req.body && req.body.shareToken), moderator })) throw httpErr(404, 'Agent introuvable.', 'not_found');
    return a;
}

function routes() {
    const r = express.Router();

    r.get('/', rateLimit('market', 240, 60 * 1000, (req) => req.ip), wrap(async (req, res) => {
        const b = validate(req.query, {
            q: { type: 'string', max: 60 }, category: { type: 'string', max: 40, pattern: /^[a-z0-9-]+$/ }, sort: { type: 'enum', values: SORTS },
            page: { type: 'int', min: 1, max: 500 }, size: { type: 'int', min: 6, max: 48 }, favorites: { type: 'bool' }
        }, { partial: true });
        let ids;
        if (b.favorites) {
            if (!req.user) throw httpErr(401, 'Connexion requise.', 'auth_required');
            ids = await catalog.favoriteIds(req.user.id);
        }
        const out = await catalog.list({ ...b, ids });
        const favs = req.user ? new Set(ids || await catalog.favoriteIds(req.user.id)) : new Set();
        res.set('Cache-Control', req.user ? 'private, no-store' : 'public, max-age=30');
        res.send({ ...out, items: out.items.map((c) => ({ ...c, favorite: favs.has(c.id) })) });
    }));

    r.get('/categories', wrap(async (_req, res) => {
        const [cats, vocab] = await Promise.all([catalog.categories(), identity.vocabulary()]);
        res.set('Cache-Control', 'public, max-age=60');
        res.send({ categories: cats.map((c) => ({ ...c, ...(vocab.category[c.key] || { label: c.key, functional: c.key }) })) });
    }));

    // Repères publics utiles à l'affichage d'une fiche (permissions, outils).
    r.get('/reference', (_req, res) => {
        res.set('Cache-Control', 'public, max-age=300');
        res.send({
            permissions: registry.PERMISSIONS,
            tools: Object.fromEntries(Object.entries(registry.TOOLS).map(([k, t]) => [k, { functional: t.functional, role: t.role, permission: t.permission }]))
        });
    });

    r.get('/agents/:ref', wrap(async (req, res) => {
        const a = await loadVisible(req, String(req.params.ref));
        res.set('Cache-Control', 'private, no-store');
        res.send({ agent: await catalog.detail(a, req.user && req.user.id, { moderator: !!(req.owner && roles.can(req.owner, 'marketplace.moderate')) }) });
    }));

    r.post('/agents/:ref/favorite', requireAuth, wrap(async (req, res) => {
        const a = await loadVisible(req, String(req.params.ref));
        const on = !(req.body && req.body.on === false);
        await catalog.toggleFavorite(req.user.id, a.id, on);
        res.send({ favorite: on });
    }));

    r.put('/agents/:ref/review', requirePerm('marketplace.review'), rateLimit('review', 20, 60 * 60 * 1000), wrap(async (req, res) => {
        const a = await loadVisible(req, String(req.params.ref));
        const b = validate(req.body, { rating: { type: 'int', min: 1, max: 5, required: true, label: 'Note' }, comment: { type: 'string', max: 800, label: 'Commentaire' } });
        await catalog.review(req.user.id, a, b);
        catalog.invalidate();
        res.send({ agent: await catalog.detail(await catalog.getById(a.id), req.user.id) });
    }));
    r.delete('/agents/:ref/review', requireAuth, wrap(async (req, res) => {
        const a = await loadVisible(req, String(req.params.ref));
        await catalog.deleteReview(a.id, req.user.id);
        catalog.invalidate();
        res.send({ status: 'ok' });
    }));
    // Retrait d'un avis abusif (modération).
    r.delete('/agents/:ref/reviews/:owner', requirePerm('marketplace.moderate'), wrap(async (req, res) => {
        const a = await loadVisible(req, String(req.params.ref));
        if (!isUuid(req.params.owner)) throw httpErr(404, 'Avis introuvable.', 'not_found');
        await catalog.deleteReview(a.id, req.params.owner);
        catalog.invalidate();
        audit(req, 'review.remove', a.id, { author: req.params.owner });
        res.send({ status: 'ok' });
    }));
    return r;
}

module.exports = { routes };
