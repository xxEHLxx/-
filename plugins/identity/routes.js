'use strict';

// Vocabulaire de la plateforme (public) et gestion des identités (alternatives, renommage, évolution).
const express = require('express');
const identity = require('./engine');
const db = require('../core/db');
const ai = require('../ai/freemodel');
const catalog = require('../marketplace/catalog');
const { audit } = require('../core/audit');
const { wrap, rateLimit, validate } = require('../core/http');
const { httpErr, log } = require('../core/util');
const { requireAuth, requirePerm } = require('../auth');

const SCOPES = ['module', 'feature', 'category', 'tool'];
const keyRule = { type: 'string', required: true, max: 60, pattern: /^[a-z0-9_.:-]+$/ };

function itemDef(scope, key) {
    const def = identity.catalogFor(scope)[key];
    if (def) return def;
    if (scope === 'category') return { functional: key, role: '' };
    throw httpErr(404, 'Élément inconnu.', 'not_found');
}

function routes() {
    const r = express.Router();

    r.get('/vocabulary', wrap(async (_req, res) => {
        res.set('Cache-Control', 'public, max-age=60');
        res.send({ vocabulary: await identity.vocabulary(), aiReady: ai.configured() });
    }));

    // Espace personnel : nom attribué une fois, puis modifiable par son propriétaire.
    const wsKey = (req) => `workspace:${req.user.id}`;
    r.get('/workspace', requireAuth, wrap(async (req, res) => {
        const row = await identity.ensureWorkspace(req.owner).catch((e) => { log.warn('Nom d’espace reporté :', e.message); return null; });
        res.send({ workspace: identity.view(row, { functional: 'Espace personnel' }) });
    }));
    r.post('/workspace/alternatives', requireAuth, rateLimit('ai-identity', 30, 60 * 60 * 1000), wrap(async (req, res) => {
        res.send({ proposals: await identity.alternatives({ scope: 'workspace', key: wsKey(req), functional: 'Espace personnel', role: 'Espace de travail privé où vivent les agents, numéros et données d’un membre.', count: 4 }) });
    }));
    r.put('/workspace', requireAuth, wrap(async (req, res) => {
        const b = req.body || {};
        const row = b.proposal ? await identity.apply('workspace', wsKey(req), b.proposal, { ownerId: req.user.id, lockAfter: true })
            : await identity.rename('workspace', wsKey(req), validate(b, { label: { type: 'string', required: true, max: 40, singleLine: true, label: 'Nom' } }).label, { ownerId: req.user.id });
        res.send({ workspace: identity.view(row, { functional: 'Espace personnel' }) });
    }));

    // ---- Gestion du vocabulaire de la plateforme ----
    const manage = requirePerm('identity.manage');
    r.post('/alternatives', manage, rateLimit('ai-identity', 30, 60 * 60 * 1000), wrap(async (req, res) => {
        const b = validate(req.body, { scope: { type: 'enum', values: SCOPES, required: true }, key: keyRule, count: { type: 'int', min: 2, max: 6 } });
        const def = itemDef(b.scope, b.key);
        const cur = await identity.get(b.scope, b.key);
        res.send({ proposals: await identity.alternatives({ scope: b.scope, key: b.key, functional: def.functional, role: def.role, context: cur ? `nom actuel : « ${cur.label} »` : null, count: b.count || 4 }) });
    }));
    r.post('/apply', manage, wrap(async (req, res) => {
        const b = validate(req.body, { scope: { type: 'enum', values: SCOPES, required: true }, key: keyRule, proposal: { type: 'object', required: true, maxBytes: 6000 }, lock: { type: 'bool' } });
        itemDef(b.scope, b.key);
        const row = await identity.apply(b.scope, b.key, b.proposal, { lockAfter: !!b.lock });
        audit(req, 'identity.apply', `${b.scope}:${b.key}`, { label: row.label });
        res.send({ identity: identity.view(row, identity.catalogFor(b.scope)[b.key]) });
    }));
    r.put('/rename', manage, wrap(async (req, res) => {
        const b = validate(req.body, { scope: { type: 'enum', values: SCOPES, required: true }, key: keyRule, label: { type: 'string', required: true, max: 40, singleLine: true, label: 'Nom' } });
        itemDef(b.scope, b.key);
        const row = await identity.rename(b.scope, b.key, b.label);
        audit(req, 'identity.rename', `${b.scope}:${b.key}`, { label: row.label });
        res.send({ identity: identity.view(row, identity.catalogFor(b.scope)[b.key]) });
    }));
    r.post('/unlock', manage, wrap(async (req, res) => {
        const b = validate(req.body, { scope: { type: 'enum', values: SCOPES, required: true }, key: keyRule });
        await db.run(db.from('identities').update({ locked: false }).eq('scope', b.scope).eq('key', b.key).is('owner_id', null), 'identities.unlock');
        identity.invalidate();
        res.send({ status: 'ok' });
    }));
    r.post('/evolution', manage, rateLimit('ai-identity', 30, 60 * 60 * 1000), wrap(async (req, res) => {
        const targets = (Array.isArray((req.body || {}).targets) ? req.body.targets : []).filter((t) => t && SCOPES.includes(t.scope) && typeof t.key === 'string').slice(0, 12);
        if (!targets.length) throw httpErr(400, 'Choisissez au moins un élément.', 'validation');
        res.send({ proposals: await identity.proposeEvolution(targets) });
    }));
    r.post('/generate', manage, rateLimit('ai-identity', 30, 60 * 60 * 1000), wrap(async (req, res) => {
        const out = await identity.ensurePlatform();
        const agents = await catalog.ensureOfficialIdentities().catch(() => 0);
        audit(req, 'identity.generate', null, { generated: out.generated, agents });
        res.send({ generated: out.generated, agents });
    }));

    // Nouvelles catégories : l'IA propose, un gestionnaire valide.
    r.post('/categories/propose', manage, rateLimit('ai-identity', 30, 60 * 60 * 1000), wrap(async (_req, res) => {
        const [vocab, list] = await Promise.all([identity.vocabulary(), catalog.list({ size: 48 })]);
        const existing = Object.entries(vocab.category).map(([k, v]) => `${k} (${v.functional || v.label})`);
        res.send({ proposals: await identity.proposeCategories(existing, list.items.map((a) => `${a.name} [${a.kind}]`).join(', ')) });
    }));
    r.post('/categories', manage, wrap(async (req, res) => {
        const b = validate(req.body, {
            key: { type: 'string', required: true, max: 30, pattern: /^[a-z][a-z0-9-]{2,29}$/ }, functional: { type: 'string', required: true, max: 40, singleLine: true },
            role: { type: 'string', max: 200 }, glyph: { type: 'enum', values: identity.GLYPHS }
        });
        await db.run(db.from('agent_categories').insert({ key: b.key, icon: b.glyph || 'spark', sort: 200, origin: 'ai' }), 'categories.create');
        let named = null;
        if (ai.configured()) {
            const res2 = await identity.generate([{ key: b.key, functional: b.functional, role: b.role || '' }], { kind: 'catégorie de la marketplace' }).catch(() => new Map());
            const p = res2.get(b.key);
            if (p) named = await identity.save('category', b.key, p);
        }
        if (!named) named = await identity.save('category', b.key, { label: b.functional, description: b.role || null }, { source: 'manual' });
        catalog.invalidate();
        audit(req, 'category.create', b.key);
        res.status(201).send({ category: { key: b.key, ...identity.view(named, { functional: b.functional, role: b.role }) } });
    }));
    return r;
}

module.exports = { routes };
