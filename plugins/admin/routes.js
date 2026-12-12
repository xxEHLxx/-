'use strict';

// Administration : modération, comptes et rôles, réglages de plateforme, journal d'audit. Chaque route vérifie sa permission.
const express = require('express');
const db = require('../core/db');
const platform = require('../core/platform');
const catalog = require('../marketplace/catalog');
const activity = require('../activity');
const roles = require('../auth/roles');
const svc = require('../auth/service');
const ai = require('../ai/freemodel');
const manager = require('../whatsapp/manager');
const { audit } = require('../core/audit');
const { wrap, validate } = require('../core/http');
const { httpErr, isUuid, safeSearch, nowIso } = require('../core/util');
const { requirePerm } = require('../auth');

function routes() {
    const r = express.Router();
    const mod = requirePerm('marketplace.moderate');
    const users = requirePerm('users.manage');
    r.use('/agents', require('./agents').routes());

    r.get('/moderation', mod, wrap(async (_req, res) => {
        const rows = await catalog.moderationQueue();
        const ids = [...new Set(rows.map((a) => a.owner_id).filter(Boolean))];
        const owners = ids.length ? await db.run(db.from('owners').select('id,name').in('id', ids), 'moderation.authors') : [];
        const nameOf = Object.fromEntries((owners || []).map((o) => [o.id, o.name || 'Membre']));
        res.send({ items: rows.map((a) => ({ ...catalog.card(a), mission: a.mission, capabilities: a.capabilities, tools: a.tools, permissions: a.permissions, instructions: a.instructions, moderationNote: a.moderation_note, author: nameOf[a.owner_id] || 'Membre', updatedAt: a.updated_at })) });
    }));
    r.post('/moderation/:id', mod, wrap(async (req, res) => {
        if (!isUuid(req.params.id)) throw httpErr(404, 'Agent introuvable.', 'not_found');
        const b = validate(req.body, { decision: { type: 'enum', values: ['approve', 'reject', 'suspend'], required: true }, note: { type: 'string', max: 500 } });
        if (b.decision !== 'approve' && !b.note) throw httpErr(400, 'Expliquez la décision à l’auteur.', 'validation', { field: 'note' });
        const a = await catalog.moderate(req.params.id, b.decision, b.note);
        const msg = { approve: `« ${a.name} » est publié dans la marketplace.`, reject: `« ${a.name} » n’a pas été accepté : ${b.note}`, suspend: `« ${a.name} » est suspendu : ${b.note}` }[b.decision];
        activity.record({ ownerId: a.owner_id, type: `studio.${b.decision}`, level: b.decision === 'approve' ? 'success' : 'warn', message: msg });
        audit(req, `moderation.${b.decision}`, a.id, { note: b.note || null });
        res.send({ agent: catalog.card(a), status: a.publication_status });
    }));

    r.get('/users', users, wrap(async (req, res) => {
        const b = validate(req.query, { q: { type: 'string', max: 60 }, page: { type: 'int', min: 1, max: 1000 } }, { partial: true });
        const size = 25, page = b.page || 1;
        let q = db.from('owners').select('id,email,name,role,disabled_at,created_at,last_login_at,max_numbers,totp_enabled', { count: 'exact' }).order('created_at', { ascending: false }).range((page - 1) * size, page * size - 1);
        const s = safeSearch(b.q, 60);
        if (s) q = q.or(`email.ilike.%${s}%,name.ilike.%${s}%`);
        const { data, count } = await db.run(q, 'admin.users');
        res.send({ items: (data || []).map((o) => ({ ...o, role: roles.roleOf(o) })), total: count || 0, page, pages: Math.max(1, Math.ceil((count || 0) / size)), roles: Object.fromEntries(Object.entries(roles.ROLES).map(([k, v]) => [k, v.label])) });
    }));
    r.patch('/users/:id', users, wrap(async (req, res) => {
        if (!isUuid(req.params.id)) throw httpErr(404, 'Compte introuvable.', 'not_found');
        if (String(req.params.id) === String(req.user.id)) throw httpErr(400, 'Vous ne pouvez pas modifier votre propre rôle ou désactiver votre compte ici.', 'self');
        const b = validate(req.body, { role: { type: 'enum', values: Object.keys(roles.ROLES) }, disabled: { type: 'bool' }, maxNumbers: { type: 'int', min: 1, max: 20 } }, { partial: true });
        const target = await svc.getOwner(req.params.id, { fresh: true });
        if (!target) throw httpErr(404, 'Compte introuvable.', 'not_found');
        const patch = {};
        if (b.role) patch.role = b.role;
        if (b.maxNumbers) patch.max_numbers = b.maxNumbers;
        if (b.disabled !== undefined) patch.disabled_at = b.disabled ? nowIso() : null;
        if (!Object.keys(patch).length) throw httpErr(400, 'Aucune modification.', 'validation');
        const row = await svc.updateOwner(target.id, patch);
        if (b.disabled) {
            await svc.revokeAll(target.id);
            // Les numéros du compte sont arrêtés (sessions conservées sur disque).
            for (const c of manager.forOwner(target.id)) await manager.stop(c.number).catch(() => {});
        }
        audit(req, 'user.update', target.id, patch);
        res.send({ user: { id: row.id, email: row.email, name: row.name, role: roles.roleOf(row), disabled_at: row.disabled_at, max_numbers: row.max_numbers } });
    }));

    r.get('/platform', requirePerm('users.manage'), wrap(async (_req, res) => {
        const count = async (t, f) => { let q = db.from(t).select('*', { count: 'exact', head: true }); if (f) q = f(q); return (await db.run(q, `admin.count.${t}`)).count || 0; };
        const [owners, agents, published, pending, installs, active, numbers] = await Promise.all([
            count('owners'), count('agents'), count('agents', (q) => q.eq('publication_status', 'published')), count('agents', (q) => q.eq('publication_status', 'pending')),
            count('agent_installations'), count('agent_installations', (q) => q.eq('status', 'active')), count('connections')
        ]);
        res.send({ settings: platform.get(), counts: { owners, agents, published, pending, installs, active, numbers }, whatsapp: manager.summary(), ai: ai.status(), memory: Math.round(process.memoryUsage().rss / 1048576), uptime: Math.round(process.uptime()) });
    }));
    r.patch('/platform', users, wrap(async (req, res) => {
        const b = validate(req.body, { registrationOpen: { type: 'bool' }, maintenance: { type: 'bool' } }, { partial: true });
        const out = await platform.set(b, req.user.id);
        audit(req, 'platform.update', null, b);
        res.send({ settings: out });
    }));

    r.get('/audit', requirePerm('audit.read'), wrap(async (req, res) => {
        const b = validate(req.query, { before: { type: 'int', min: 1 }, action: { type: 'string', max: 40, pattern: /^[a-z_.]+$/ } }, { partial: true });
        let q = db.from('audit_log').select('id,actor_id,action,target,details,ip,created_at').order('id', { ascending: false }).limit(50);
        if (b.before) q = q.lt('id', b.before);
        if (b.action) q = q.like('action', `${b.action}%`);
        const rows = (await db.run(q, 'audit.list')) || [];
        const ids = [...new Set(rows.map((x) => x.actor_id).filter(Boolean))];
        const owners = ids.length ? await db.run(db.from('owners').select('id,name,email').in('id', ids), 'audit.actors') : [];
        const who = Object.fromEntries((owners || []).map((o) => [o.id, o.name || o.email]));
        res.send({ items: rows.map((x) => ({ ...x, actor: who[x.actor_id] || null })), next: rows.length ? rows[rows.length - 1].id : null });
    }));
    return r;
}

module.exports = { routes };
