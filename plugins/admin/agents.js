'use strict';

/**
 * Supervision des agents de la plateforme : propositions de l'IA, édition des agents officiels, publication,
 * retrait, suspension, suppression et régénération des visuels. Chaque décision est tracée (audit + proposition).
 */
const express = require('express');
const db = require('../core/db');
const catalog = require('../marketplace/catalog');
const persona = require('../agents/persona');
const curator = require('../agents/curator');
const registry = require('../agents/registry');
const activity = require('../activity');
const { audit } = require('../core/audit');
const { wrap, validate, rateLimit } = require('../core/http');
const { httpErr, isUuid, safeSearch, nowIso, cleanText } = require('../core/util');
const { requirePerm } = require('../auth');
const { normalize: normalizeAvatar } = require('../../public/js/avatar.js');
const { normalizeScene } = require('../../public/js/scene.js');

const FIELDS = 'id,slug,owner_id,kind,category_key,visibility,publication_status,name,tagline,description,mission,icon,persona,avatar,presentation,examples,origin,proposal,version,installs_count,rating_avg,rating_count,moderation_note,created_at,updated_at,published_at';

async function load(id) {
    if (!isUuid(id)) throw httpErr(404, 'Agent introuvable.', 'not_found');
    const a = await db.run(db.from('agents').select('*').eq('id', id).maybeSingle(), 'admin.agent');
    if (!a) throw httpErr(404, 'Agent introuvable.', 'not_found');
    return a;
}
function row(a, authors = {}) {
    return {
        ...catalog.card(a), status: a.publication_status, visibility: a.visibility, origin: a.origin || (a.owner_id ? 'user' : 'system'),
        author: a.owner_id ? authors[a.owner_id] || 'Membre' : 'KEWA', mission: a.mission, personaFull: a.persona || {},
        proposal: a.proposal || null, moderationNote: a.moderation_note, updatedAt: a.updated_at, createdAt: a.created_at
    };
}
async function decide(req, a, action, note) {
    const proposal = a.proposal ? { ...a.proposal, decision: { action, by: req.user.id, at: nowIso(), note: note || null } } : null;
    return proposal;
}

function routes() {
    const r = express.Router();
    r.use(requirePerm('agents.curate'));

    r.get('/', wrap(async (req, res) => {
        const q = safeSearch(req.query.q, 60);
        let query = db.from('agents').select(FIELDS).order('updated_at', { ascending: false }).limit(200);
        if (req.query.status) query = query.eq('publication_status', String(req.query.status));
        if (req.query.origin === 'official') query = query.is('owner_id', null);
        else if (req.query.origin === 'community') query = query.not('owner_id', 'is', null);
        if (q) query = query.or(`name.ilike.%${q}%,description.ilike.%${q}%`);
        const rows = (await db.run(query, 'admin.agents')) || [];
        const ids = [...new Set(rows.map((a) => a.owner_id).filter(Boolean))];
        const owners = ids.length ? await db.run(db.from('owners').select('id,name').in('id', ids), 'admin.agents.authors') : [];
        const authors = Object.fromEntries((owners || []).map((o) => [o.id, o.name || 'Membre']));
        const counts = {};
        for (const a of (await db.run(db.from('agents').select('publication_status').limit(5000), 'admin.agents.counts')) || []) counts[a.publication_status] = (counts[a.publication_status] || 0) + 1;
        res.send({ items: rows.map((a) => row(a, authors)), counts, curatorBusy: curator.isRunning() });
    }));

    r.get('/:id', wrap(async (req, res) => {
        const a = await load(req.params.id);
        res.send({
            agent: { ...row(a), instructions: a.instructions, capabilities: a.capabilities, tools: a.tools, permissions: a.permissions, limits: a.limits,
                personality: a.personality, examples: a.examples || [], avatarSpec: normalizeAvatar(a.avatar), scene: normalizeScene(a.presentation) },
            tools: Object.entries(registry.TOOLS).map(([k, t]) => ({ key: k, functional: t.functional })),
            communities: persona.COMMUNITIES
        });
    }));

    // L'IA prépare des propositions ; elles attendent une décision humaine.
    r.post('/proposals', rateLimit('ai-curator', 12, 60 * 60 * 1000), wrap(async (req, res) => {
        const b = validate(req.body, { count: { type: 'int', min: 1, max: 4 }, focus: { type: 'string', max: 400 } });
        const created = await curator.proposeAgents({ count: b.count || 2, focus: b.focus || '', actorId: req.user.id });
        for (const a of created) audit(req, 'ai.proposal', a.id, { name: a.name, kind: a.kind, by: 'kewa-ia' });
        res.status(201).send({ items: created.map((a) => row(a)) });
    }));

    // Édition du contenu : agents officiels et propositions (les agents des membres restent à leurs auteurs).
    r.patch('/:id', wrap(async (req, res) => {
        const a = await load(req.params.id);
        if (a.owner_id) throw httpErr(403, 'Les agents des membres se modifient par leurs auteurs ; utilisez la modération.', 'forbidden');
        const b = req.body || {};
        const patch = catalog.sanitizeAgentInput(b, { kindFallback: a.kind });
        delete patch.kind;
        if (b.persona !== undefined || patch.name) patch.persona = persona.sanitizePersonaInput({ ...(b.persona || {}), ...(patch.name ? { firstName: patch.name } : {}) }, a.persona || {});
        if (patch.persona && patch.persona.firstName && patch.persona.firstName !== a.name) {
            const why = persona.checkFirstName(patch.persona.firstName, await persona.usedFirstNames(), { except: a.name });
            if (why) throw httpErr(400, `Prénom refusé : ${why}.`, 'validation');
            patch.name = patch.persona.firstName;
        }
        if (b.examples !== undefined) patch.examples = catalog.sanitizeExamples(b.examples);
        if (b.avatar !== undefined) patch.avatar = normalizeAvatar({ ...(a.avatar || {}), ...(b.avatar || {}) });
        if (b.scene !== undefined) patch.presentation = normalizeScene({ ...(a.presentation || {}), ...(b.scene || {}) });
        if (patch.name !== undefined && (!patch.name || patch.name.length < 2)) throw httpErr(400, 'Prénom trop court.', 'validation');
        patch.version = catalog.bumpVersion(a.version, 'patch');
        patch.updated_at = nowIso();
        const updated = await db.run(db.from('agents').update(patch).eq('id', a.id).select().single(), 'admin.agent.update');
        await catalog.addVersion(updated, cleanText(b.changelog, 300) || 'Modifié par l’administration.', req.user.id);
        await db.run(db.from('agent_installations').update({ agent_version: updated.version }).eq('agent_id', a.id).eq('agent_version', a.version), 'admin.agent.follow').catch(() => {});
        catalog.invalidate();
        audit(req, 'agents.edit', a.id, { fields: Object.keys(patch) });
        res.send({ agent: row(updated) });
    }));

    r.post('/:id/status', wrap(async (req, res) => {
        const b = validate(req.body, { action: { type: 'enum', values: ['publish', 'unpublish', 'suspend', 'reject', 'restore'], required: true }, note: { type: 'string', max: 500 } });
        const a = await load(req.params.id);
        if (a.owner_id && b.action !== 'suspend' && b.action !== 'restore') throw httpErr(400, 'Les publications des membres passent par la modération.', 'use_moderation');
        if (['suspend', 'reject'].includes(b.action) && !b.note) throw httpErr(400, 'Indiquez la raison de la décision.', 'validation', { field: 'note' });
        const patch = { updated_at: nowIso(), moderation_note: b.note ? cleanText(b.note, 500) : a.moderation_note };
        if (b.action === 'publish') {
            if (!(a.persona && a.persona.firstName) || !a.description || !a.mission) throw httpErr(400, 'Prénom, description et mission sont nécessaires avant publication.', 'validation');
            Object.assign(patch, { publication_status: 'published', visibility: 'public', published_at: a.published_at || nowIso() });
        } else if (b.action === 'unpublish') Object.assign(patch, { publication_status: 'draft', visibility: 'private' });
        else if (b.action === 'suspend') patch.publication_status = 'suspended';
        else if (b.action === 'reject') Object.assign(patch, { publication_status: 'rejected', visibility: 'private' });
        else if (b.action === 'restore') Object.assign(patch, a.owner_id ? { publication_status: 'published' } : { publication_status: 'draft', visibility: 'private' });
        const proposal = await decide(req, a, b.action, b.note);
        if (proposal) patch.proposal = proposal;
        const updated = await db.run(db.from('agents').update(patch).eq('id', a.id).select().single(), 'admin.agent.status');
        catalog.invalidate();
        if (a.owner_id && ['suspend', 'restore'].includes(b.action)) activity.record({ ownerId: a.owner_id, type: `studio.${b.action}`, level: b.action === 'suspend' ? 'warn' : 'info', message: b.action === 'suspend' ? `« ${a.name} » est suspendu : ${b.note}` : `« ${a.name} » est rétabli.` });
        audit(req, `agents.${b.action}`, a.id, { note: b.note || null, origin: a.origin || null });
        res.send({ agent: row(updated) });
    }));

    r.delete('/:id', wrap(async (req, res) => {
        const a = await load(req.params.id);
        const used = await db.run(db.from('agent_installations').select('id', { count: 'exact', head: true }).eq('agent_id', a.id), 'admin.agent.usage');
        if (used && used.count) throw httpErr(409, `Cet agent est installé ${used.count} fois : retirez-le de la marketplace plutôt que de le supprimer.`, 'in_use');
        if (a.owner_id) throw httpErr(403, 'Seul l’auteur peut supprimer son agent ; vous pouvez le suspendre.', 'forbidden');
        await db.run(db.from('agents').delete().eq('id', a.id), 'admin.agent.delete');
        catalog.invalidate();
        audit(req, 'agents.delete', a.id, { name: a.name, origin: a.origin || null });
        res.send({ status: 'ok' });
    }));

    // Régénération : avatar (nouvelle graine), mise en scène, ou persona complète (IA). Jamais de publication implicite.
    r.post('/:id/regenerate', rateLimit('admin-regenerate', 60, 60 * 60 * 1000), wrap(async (req, res) => {
        const b = validate(req.body, { what: { type: 'enum', values: ['avatar', 'scene', 'persona'], required: true } });
        const a = await load(req.params.id);
        if (a.owner_id && b.what === 'persona') throw httpErr(403, 'La persona d’un agent de membre appartient à son auteur.', 'forbidden');
        let updated;
        if (b.what === 'persona') {
            const p = await persona.forAgent({ kind: a.kind, functional: registry.blueprint(a.kind).functional, role: a.mission, capabilities: a.capabilities }, { avoid: [a.name] });
            updated = await catalog.applyIdentity(a, p, req.user.id, 'Nouvelle persona proposée par l’IA.', { renameSlug: a.publication_status !== 'published' });
        } else {
            const v = await persona.visualsFor(a, { regenerate: true });
            const patch = b.what === 'avatar' ? { avatar: v.avatar } : { presentation: normalizeScene({ ...v.presentation, motion: (a.presentation || {}).motion, palette: (a.avatar || {}).palette }) };
            updated = await db.run(db.from('agents').update({ ...patch, updated_at: nowIso() }).eq('id', a.id).select().single(), 'admin.agent.regen');
            catalog.invalidate();
        }
        audit(req, `agents.regenerate.${b.what}`, a.id);
        res.send({ agent: row(updated) });
    }));
    return r;
}

module.exports = { routes };
