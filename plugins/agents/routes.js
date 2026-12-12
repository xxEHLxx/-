'use strict';

// API privée : agents installés, connaissances, données produites, conversations, bac d'essai, atelier de création.
const express = require('express');
const settings = require('../../settings');
const installations = require('./installations');
const knowledge = require('./knowledge');
const records = require('./records');
const conversations = require('./conversations');
const runtime = require('./runtime');
const builder = require('./builder');
const registry = require('./registry');
const catalog = require('../marketplace/catalog');
const identity = require('../identity/engine');
const persona = require('./persona');
const ai = require('../ai/freemodel');
const activity = require('../activity');
const { audit } = require('../core/audit');
const { wrap, rateLimit, validate } = require('../core/http');
const { httpErr, cleanText, cleanLine, isUuid } = require('../core/util');
const { requirePerm } = require('../auth');

const uuidParam = (name) => (req, _res, next) => (isUuid(req.params[name]) ? next() : next(httpErr(404, 'Introuvable.', 'not_found')));

// Flux SSE pour les réponses IA diffusées (bac d'essai, conseiller de l'atelier).
function sse(res) {
    res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
    res.flushHeaders();
    return (event, data) => { try { res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); } catch (e) { /* client parti */ } };
}

function installationRoutes() {
    const r = express.Router();
    r.get('/', wrap(async (req, res) => res.send({ installations: await installations.listOwn(req.user.id) })));
    r.post('/', requirePerm('agents.install'), rateLimit('install', 30, 60 * 60 * 1000), wrap(async (req, res) => {
        const b = validate(req.body, {
            agentId: { type: 'uuid', required: true }, shareToken: { type: 'string', max: 64 }, name: { type: 'string', max: 60, singleLine: true },
            config: { type: 'object', maxBytes: 20000 }, connection: { type: 'string', max: 20 }, scope: { type: 'object', maxBytes: 20000 },
            permissions: { type: 'array', max: 20, items: { type: 'string', max: 40 } }, activate: { type: 'bool' }
        });
        const row = await installations.install(req.user.id, req.owner, b);
        activity.record({ ownerId: req.user.id, installationId: row.id, type: 'agent.installed', level: 'success', message: `Agent installé${row.status === 'active' ? ' et activé' : ''}.` });
        audit(req, 'agent.install', row.id, { agent: b.agentId });
        res.status(201).send({ installation: await installations.detailOwn(req.user.id, row.id) });
    }));
    r.get('/:id', uuidParam('id'), wrap(async (req, res) => res.send({ installation: await installations.detailOwn(req.user.id, req.params.id) })));
    r.patch('/:id', uuidParam('id'), wrap(async (req, res) => {
        const b = validate(req.body, {
            name: { type: 'string', max: 60, singleLine: true }, config: { type: 'object', maxBytes: 20000 }, scope: { type: 'object', maxBytes: 20000 },
            permissions: { type: 'array', max: 20, items: { type: 'string', max: 40 } }, connection: { type: 'string', max: 20 },
            model: { type: 'string', max: 120 }, priority: { type: 'int', min: 1, max: 1000 }, status: { type: 'enum', values: ['active', 'paused'] }
        }, { partial: true });
        if (req.body && req.body.connection === null) b.connection = null;
        if (b.model) { const m = await ai.getModel(b.model).catch(() => null); if (!m) throw httpErr(400, 'Ce modèle n’est pas proposé par FreeModel.', 'validation'); }
        const before = await installations.getOwn(req.user.id, req.params.id);
        const row = await installations.update(req.user.id, req.params.id, b);
        if (b.status && b.status !== before.status) activity.record({ ownerId: req.user.id, installationId: row.id, number: row.connection_number, type: `agent.${b.status}`, level: b.status === 'active' ? 'success' : 'info', message: b.status === 'active' ? 'Agent activé.' : 'Agent suspendu.' });
        if (b.permissions) audit(req, 'agent.permissions', row.id, { permissions: row.granted_permissions });
        res.send({ installation: await installations.detailOwn(req.user.id, row.id) });
    }));
    r.post('/:id/upgrade', uuidParam('id'), wrap(async (req, res) => {
        const row = await installations.upgrade(req.user.id, req.params.id);
        activity.record({ ownerId: req.user.id, installationId: row.id, type: 'agent.upgraded', message: `Agent mis à jour en version ${row.agent_version}.` });
        res.send({ installation: await installations.detailOwn(req.user.id, row.id) });
    }));
    r.delete('/:id', uuidParam('id'), wrap(async (req, res) => {
        await installations.uninstall(req.user.id, req.params.id);
        audit(req, 'agent.uninstall', req.params.id);
        res.send({ status: 'ok' });
    }));

    // Connaissances
    const own = async (req) => installations.getOwn(req.user.id, req.params.id);
    r.get('/:id/knowledge', uuidParam('id'), wrap(async (req, res) => { await own(req); res.send({ items: await knowledge.list(req.user.id, req.params.id, { kind: knowledge.KINDS.includes(req.query.kind) ? req.query.kind : null, q: req.query.q ? String(req.query.q).slice(0, 60) : null }) }); }));
    r.post('/:id/knowledge', uuidParam('id'), rateLimit('knowledge', 120, 60 * 60 * 1000), wrap(async (req, res) => { await own(req); res.status(201).send({ item: await knowledge.create(req.user.id, req.params.id, req.body) }); }));
    r.post('/:id/knowledge/bulk', uuidParam('id'), rateLimit('knowledge-bulk', 20, 60 * 60 * 1000), wrap(async (req, res) => { await own(req); res.status(201).send({ items: await knowledge.bulkCreate(req.user.id, req.params.id, (req.body || {}).items) }); }));
    r.post('/:id/knowledge/draft', uuidParam('id'), rateLimit('ai-draft', 15, 60 * 60 * 1000), wrap(async (req, res) => {
        const inst = await own(req);
        const snap = await catalog.versionSnapshot(inst.agent_id, inst.agent_version);
        const cfg = inst.config || {};
        if (!cfg.business_name && !cfg.group_name) throw httpErr(400, 'Renseignez d’abord le nom de votre activité dans la configuration.', 'validation');
        res.send({ items: await builder.draftKnowledge({ business: cfg.business_name || cfg.group_name, about: cfg.business_about || snap.mission, kind: snap.kind }) });
    }));
    r.patch('/:id/knowledge/:kid', uuidParam('id'), uuidParam('kid'), wrap(async (req, res) => res.send({ item: await knowledge.update(req.user.id, req.params.id, req.params.kid, req.body) })));
    r.delete('/:id/knowledge/:kid', uuidParam('id'), uuidParam('kid'), wrap(async (req, res) => { await knowledge.remove(req.user.id, req.params.id, req.params.kid); res.send({ status: 'ok' }); }));

    // Bac d'essai : même cerveau que sur WhatsApp, actions simulées (aucune donnée réelle écrite, aucun message envoyé).
    r.post('/:id/playground', uuidParam('id'), rateLimit('playground', 40, 60 * 60 * 1000), wrap(async (req, res) => {
        const inst = await own(req);
        const snap = await catalog.versionSnapshot(inst.agent_id, inst.agent_version);
        const history = (Array.isArray((req.body || {}).messages) ? req.body.messages : []).slice(-14).map((m) => ({ r: m.role === 'assistant' ? 'a' : 'u', t: cleanText(m.content, 1500) })).filter((m) => m.t);
        if (!history.length || history[history.length - 1].r !== 'u') throw httpErr(400, 'Écrivez un message.', 'validation');
        const emit = sse(res);
        const ctrl = new AbortController();
        req.on('close', () => ctrl.abort());
        try {
            const text = await runtime.think({ inst: { ...inst, granted_permissions: inst.granted_permissions }, snap, conv: null, contact: 'essai', contactName: 'Client test', chatJid: 'essai@s.whatsapp.net', group: false, notes: [], number: inst.connection_number, dryRun: true, history, onEvent: (e) => emit('step', e) });
            emit('message', { content: text });
        } catch (e) { emit('error', { error: e.message, code: e.code || null }); }
        emit('done', {});
        res.end();
    }));

    // Données de l'installation
    r.get('/:id/records', uuidParam('id'), wrap(async (req, res) => {
        await own(req);
        const b = validate(req.query, { type: { type: 'enum', values: records.TYPES }, status: { type: 'string', max: 20 }, before: { type: 'string', max: 40 } }, { partial: true });
        res.send({ items: await records.list(req.user.id, { installationId: req.params.id, ...b }) });
    }));
    r.get('/:id/conversations', uuidParam('id'), wrap(async (req, res) => {
        await own(req);
        res.send({ items: await conversations.list(req.user.id, { installationId: req.params.id, needsHuman: req.query.needsHuman === 'true', before: req.query.before ? String(req.query.before).slice(0, 40) : null }) });
    }));
    return r;
}

function dataRoutes() {
    const r = express.Router();
    r.get('/records', wrap(async (req, res) => {
        const b = validate(req.query, { type: { type: 'enum', values: records.TYPES }, status: { type: 'string', max: 20 }, before: { type: 'string', max: 40 }, installation: { type: 'uuid' } }, { partial: true });
        res.send({ items: await records.list(req.user.id, { installationId: b.installation, type: b.type, status: b.status, before: b.before }), statuses: records.STATUSES });
    }));
    r.patch('/records/:rid', uuidParam('rid'), wrap(async (req, res) => {
        const b = validate(req.body, { status: { type: 'string', max: 20 }, note: { type: 'string', max: 500 } }, { partial: true });
        res.send({ item: await records.update(req.user.id, req.params.rid, b) });
    }));
    r.get('/conversations', wrap(async (req, res) => {
        res.send({ items: await conversations.list(req.user.id, { needsHuman: req.query.needsHuman === 'true', before: req.query.before ? String(req.query.before).slice(0, 40) : null, installationId: isUuid(req.query.installation) ? req.query.installation : null }) });
    }));
    r.patch('/conversations/:cid', uuidParam('cid'), wrap(async (req, res) => {
        const b = validate(req.body, { needsHuman: { type: 'bool' }, pauseMinutes: { type: 'int', min: 0, max: 7 * 24 * 60 } }, { partial: true });
        const row = await conversations.ownerUpdate(req.user.id, req.params.cid, b);
        if (!row) throw httpErr(404, 'Conversation introuvable.', 'not_found');
        res.send({ item: row });
    }));
    return r;
}

function studioRoutes() {
    const r = express.Router();
    r.use(requirePerm('agents.create'));
    r.get('/', wrap(async (req, res) => {
        res.send({
            agents: (await catalog.mine(req.user.id)).map((a) => ({ ...catalog.card(a), mission: a.mission, status: a.publication_status, visibility: a.visibility, moderationNote: a.moderation_note, shareToken: a.share_token, updatedAt: a.updated_at })),
            tools: Object.entries(registry.TOOLS).map(([k, t]) => ({ key: k, functional: t.functional, role: t.role, permission: t.permission })),
            kinds: Object.entries(registry.BLUEPRINTS).map(([k, b]) => ({ key: k, functional: b.functional, role: b.role, category: b.category, tools: b.tools, mode: b.mode, groups: !!b.groups, capabilities: b.capabilities || [], instructions: b.instructions || '', configKeys: (b.config || []).map((f) => f.key) })),
            permissions: registry.PERMISSIONS, palettes: identity.PALETTES, glyphs: identity.GLYPHS, ai: ai.configured(),
            nameSuggestions: await persona.usedCodenames().then((used) => Object.fromEntries(Object.keys(registry.BLUEPRINTS).map((k) => [k, persona.candidatesFor(k, used, 6)]))).catch(() => ({}))
        });
    }));
    r.get('/agents/:aid', uuidParam('aid'), wrap(async (req, res) => {
        const a = await catalog.getById(req.params.aid);
        if (!a || String(a.owner_id) !== String(req.user.id)) throw httpErr(404, 'Agent introuvable.', 'not_found');
        const ident = await identity.get('agent', `agent:${a.id}`, null).catch(() => null);
        res.send({ agent: { ...a, identity: ident ? { origin: ident.origin, originType: ident.origin_type, rationale: ident.rationale } : null }, detail: await catalog.detail(a, req.user.id) });
    }));
    r.post('/design', rateLimit('ai-design', 20, 60 * 60 * 1000), wrap(async (req, res) => {
        const b = validate(req.body, { request: { type: 'string', required: true, min: 10, max: 2000, label: 'Besoin' }, answers: { type: 'string', max: 1500 } });
        res.send(await builder.design(b.request, { answers: b.answers }));
    }));
    r.post('/identity', rateLimit('ai-identity', 30, 60 * 60 * 1000), wrap(async (req, res) => {
        const b = validate(req.body, { functional: { type: 'string', required: true, max: 80 }, mission: { type: 'string', required: true, max: 600 }, kind: { type: 'string', max: 40 }, count: { type: 'int', min: 2, max: 6 } });
        res.send({ proposals: await persona.alternatives({ kind: registry.BLUEPRINTS[b.kind] ? b.kind : 'custom', functional: b.functional, role: b.mission, count: b.count || 4 }) });
    }));
    r.post('/agents', rateLimit('agent-create', 20, 60 * 60 * 1000), wrap(async (req, res) => {
        const a = await catalog.createCustom(req.user.id, req.body || {}, { limit: settings.limits.maxCustomAgentsPerUser || 15 });
        activity.record({ ownerId: req.user.id, type: 'studio.created', level: 'success', message: `Agent « ${a.name} » créé dans l’atelier.` });
        audit(req, 'studio.create', a.id);
        res.status(201).send({ agent: a });
    }));
    r.patch('/agents/:aid', uuidParam('aid'), wrap(async (req, res) => {
        const b = req.body || {};
        const a = await catalog.updateCustom(req.user.id, req.params.aid, b, { changelog: cleanText(b.changelog, 600), bump: ['major', 'minor', 'patch'].includes(b.bump) ? b.bump : 'minor' });
        res.send({ agent: a });
    }));
    r.delete('/agents/:aid', uuidParam('aid'), wrap(async (req, res) => {
        await catalog.removeCustom(req.user.id, req.params.aid);
        audit(req, 'studio.delete', req.params.aid);
        res.send({ status: 'ok' });
    }));
    r.post('/agents/:aid/visibility', uuidParam('aid'), requirePerm('agents.publish'), wrap(async (req, res) => {
        const b = validate(req.body, { visibility: { type: 'enum', values: ['private', 'shared', 'public'], required: true } });
        const a = await catalog.setVisibility(req.user.id, req.params.aid, b.visibility);
        audit(req, 'studio.visibility', a.id, { visibility: b.visibility, status: a.publication_status });
        res.send({ agent: a });
    }));
    r.post('/agents/:aid/improve', uuidParam('aid'), rateLimit('ai-improve', 20, 60 * 60 * 1000), wrap(async (req, res) => {
        const a = await catalog.getById(req.params.aid);
        if (!a || String(a.owner_id) !== String(req.user.id)) throw httpErr(404, 'Agent introuvable.', 'not_found');
        res.send(await builder.improve(a));
    }));
    r.post('/agents/:aid/identity', uuidParam('aid'), rateLimit('ai-identity', 30, 60 * 60 * 1000), wrap(async (req, res) => {
        const a = await catalog.getById(req.params.aid);
        if (!a || String(a.owner_id) !== String(req.user.id)) throw httpErr(404, 'Agent introuvable.', 'not_found');
        const p = (req.body || {}).proposal;
        if (!p || typeof p !== 'object') throw httpErr(400, 'Proposition manquante.', 'validation');
        const { word, name } = await persona.claimName((p.persona && p.persona.codename) || p.label, { except: a.name });
        const clean = { label: name, tagline: cleanLine(p.tagline, 90), description: cleanText(p.description, 600), personality: p.personality && typeof p.personality === 'object' ? p.personality : {},
            persona: persona.sanitizePersonaInput({ ...(p.persona || {}), codename: word }, a.persona || {}), examples: catalog.sanitizeExamples(p.examples), motion: p.motion, icon: a.icon };
        res.send({ agent: await catalog.applyIdentity(a, clean, req.user.id, 'Nouvelle identité choisie.') });
    }));
    r.post('/coach', rateLimit('ai-coach', 40, 60 * 60 * 1000), wrap(async (req, res) => {
        const b = validate(req.body, { question: { type: 'string', required: true, min: 2, max: 1500 }, draft: { type: 'object', maxBytes: 12000 } });
        const emit = sse(res);
        const ctrl = new AbortController();
        req.on('close', () => ctrl.abort());
        try {
            const out = await builder.coachStream({ question: b.question, draft: b.draft, signal: ctrl.signal, onDelta: (d) => emit('delta', { text: d }) });
            emit('done', { truncated: out.truncated });
        } catch (e) { emit('error', { error: e.message, partial: e.extra && e.extra.partial }); }
        res.end();
    }));
    return r;
}

module.exports = { installationRoutes, dataRoutes, studioRoutes, sse };
