'use strict';

/**
 * Installations : un agent ajouté à l'espace d'un utilisateur, avec sa propre configuration, ses permissions
 * accordées, son numéro WhatsApp, ses discussions couvertes, ses connaissances et ses données.
 * Toutes les requêtes sont filtrées par owner_id : aucune installation ne voit celles d'un autre utilisateur.
 */
const settings = require('../../settings');
const db = require('../core/db');
const catalog = require('../marketplace/catalog');
const registry = require('./registry');
const knowledge = require('./knowledge');
const conversations = require('./conversations');
const { httpErr, cleanText, cleanLine, cleanNum, nowIso, TTLCache } = require('../core/util');

const routeCache = new TTLCache(10 * 60000, 2000); // numéro -> installations actives (avec instantané)
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

// ---------- Validation de la configuration selon le formulaire de l'agent ----------
function validateConfig(schema, input, { partial = false } = {}) {
    const src = input && typeof input === 'object' ? input : {};
    const out = {};
    const missing = [];
    for (const f of schema || []) {
        let v = src[f.key];
        if (v === undefined || v === null || v === '') {
            if (!partial && f.default !== undefined) out[f.key] = f.default;
            if (f.required && (out[f.key] === undefined || out[f.key] === '')) missing.push(f.label);
            continue;
        }
        const bad = (why) => httpErr(400, `${f.label} : ${why}`, 'validation', { field: f.key });
        switch (f.type) {
            case 'text': case 'textarea': v = f.type === 'text' ? cleanLine(v, f.max || 200) : cleanText(v, f.max || 1200); break;
            case 'number': { const n = Number(v); if (!Number.isFinite(n)) throw bad('nombre attendu.'); if (f.min !== undefined && n < f.min) throw bad(`minimum ${f.min}.`); if (f.max !== undefined && n > f.max) throw bad(`maximum ${f.max}.`); v = n; break; }
            case 'select': if (!(f.options || []).includes(v)) throw bad('valeur non proposée.'); break;
            case 'toggle': v = v === true || v === 'true'; break;
            case 'list': if (!Array.isArray(v)) throw bad('liste attendue.'); v = v.map((x) => cleanLine(x, 200)).filter(Boolean).slice(0, 40); break;
            case 'hours': {
                if (typeof v !== 'object') throw bad('horaires invalides.');
                const h = {};
                for (const d of DAYS) {
                    const x = v[d];
                    if (!x) { h[d] = null; continue; }
                    if (!TIME_RE.test(x.open) || !TIME_RE.test(x.close) || x.open >= x.close) throw bad(`horaires du ${d} invalides.`);
                    h[d] = { open: x.open, close: x.close };
                }
                v = h; break;
            }
            default: v = cleanText(v, 500);
        }
        out[f.key] = v;
    }
    return { config: out, missing };
}
function validateScope(s, { groupsAllowed }) {
    const src = s && typeof s === 'object' ? s : {};
    const chats = ['private', 'groups', 'both'].includes(src.chats) ? src.chats : (groupsAllowed ? 'groups' : 'private');
    if (chats !== 'private' && !groupsAllowed) throw httpErr(400, 'Cet agent ne fonctionne pas dans les groupes.', 'validation');
    const groups = (Array.isArray(src.groups) ? src.groups : []).filter((g) => /^[0-9-]{5,40}@g\.us$/.test(String(g))).slice(0, 50);
    const mode = ['all', 'allow', 'block'].includes(src.contactsMode) ? src.contactsMode : 'all';
    const contacts = (Array.isArray(src.contacts) ? src.contacts : []).map(cleanNum).filter((n) => n.length >= 6 && n.length <= 16).slice(0, 500);
    const trigger = ['always', 'mention', 'keyword'].includes(src.trigger) ? src.trigger : 'always';
    const keywords = (Array.isArray(src.keywords) ? src.keywords : []).map((k) => cleanLine(k, 40).toLowerCase()).filter(Boolean).slice(0, 20);
    return { chats, groups, contactsMode: mode, contacts, trigger, keywords };
}

// ---------- Lecture ----------
async function listOwn(ownerId) {
    const rows = (await db.run(db.from('agent_installations').select('*').eq('owner_id', ownerId).order('created_at', { ascending: true }).limit(200), 'inst.list')) || [];
    const agentIds = [...new Set(rows.map((r) => r.agent_id))];
    const agents = agentIds.length ? await db.run(db.from('agents').select('id,slug,name,tagline,icon,avatar,persona,kind,version,owner_id,category_key,publication_status').in('id', agentIds), 'inst.agents') : [];
    const byId = Object.fromEntries((agents || []).map((a) => [a.id, a]));
    return Promise.all(rows.map(async (r) => view(r, byId[r.agent_id], await catalog.versionSnapshot(r.agent_id, r.agent_version))));
}
function view(r, agent, snap) {
    const s = snap || {};
    return {
        id: r.id, name: r.name || s.name, agentId: r.agent_id, agentSlug: agent ? agent.slug : null, agentName: s.name, tagline: s.tagline,
        kind: s.kind, icon: agent ? catalog.iconOf(agent) : s.icon || {}, persona: agent && agent.persona ? { role: agent.persona.role || null, specialty: agent.persona.specialty || null } : null, category: s.category_key, status: r.status, connection: r.connection_number, config: r.config || {},
        scope: r.scope || {}, grantedPermissions: r.granted_permissions || [], requestedPermissions: s.permissions || [], model: r.model, priority: r.priority,
        version: r.agent_version, latestVersion: agent ? agent.version : r.agent_version, updateAvailable: !!(agent && agent.version !== r.agent_version && agent.publication_status !== 'suspended'),
        agentSuspended: !!(agent && agent.publication_status === 'suspended' && agent.owner_id && String(agent.owner_id) !== String(r.owner_id)),
        createdAt: r.created_at, updatedAt: r.updated_at
    };
}
async function getOwn(ownerId, id) {
    const r = await db.run(db.from('agent_installations').select('*').eq('id', id).eq('owner_id', ownerId).maybeSingle(), 'inst.get');
    if (!r) throw httpErr(404, 'Agent installé introuvable.', 'not_found');
    return r;
}
async function detailOwn(ownerId, id) {
    const r = await getOwn(ownerId, id);
    const [agent, snap, kcount] = await Promise.all([catalog.getById(r.agent_id), catalog.versionSnapshot(r.agent_id, r.agent_version), knowledge.count(r.id).catch(() => 0)]);
    const bp = registry.blueprint(snap.kind);
    const { missing } = validateConfig(snap.config_schema, r.config);
    return {
        ...view(r, agent, snap), configSchema: snap.config_schema || [], missing, knowledgeCount: kcount, knowledgeHint: snap.knowledge_hint,
        mission: snap.mission, personality: snap.personality || {}, capabilities: snap.capabilities || [], mode: bp.mode, groupsAllowed: !!bp.groups || (snap.permissions || []).includes('groups.read'),
        tools: (snap.tools || []).filter((t) => registry.TOOLS[t]).map((t) => ({ key: t, functional: registry.TOOLS[t].functional, role: registry.TOOLS[t].role, permission: registry.TOOLS[t].permission, enabled: (r.granted_permissions || []).includes(registry.TOOLS[t].permission) })),
        permissions: (snap.permissions || []).filter((p) => registry.PERMISSIONS[p]).map((p) => ({ key: p, label: registry.PERMISSIONS[p].label, risk: registry.PERMISSIONS[p].risk, granted: (r.granted_permissions || []).includes(p) })),
        agentModel: snap.model || null, limits: snap.limits || {}
    };
}

// ---------- Écriture ----------
async function assertConnection(ownerId, number) {
    if (!number) return null;
    const n = cleanNum(number);
    const row = await db.run(db.from('connections').select('number,owner_id').eq('number', n).maybeSingle(), 'inst.conn');
    if (!row || String(row.owner_id) !== String(ownerId)) throw httpErr(403, 'Ce numéro n’est pas connecté à votre compte.', 'number_not_yours');
    return n;
}
function readiness(snap, inst) {
    const { missing } = validateConfig(snap.config_schema, inst.config);
    const problems = [];
    if (missing.length) problems.push(`Champs à compléter : ${missing.join(', ')}.`);
    if (!inst.connection_number) problems.push('Reliez un numéro WhatsApp.');
    const granted = inst.granted_permissions || [];
    const isObserver = registry.blueprint(snap.kind).mode === 'observer';
    if (!isObserver && !granted.includes('messages.reply')) problems.push('La permission « Répondre automatiquement » est nécessaire.');
    if (!granted.includes('messages.read') && !granted.includes('groups.read')) problems.push('Accordez au moins la lecture des messages.');
    if ((inst.scope || {}).chats !== 'private' && isObserver && !((inst.scope || {}).groups || []).length) problems.push('Choisissez les groupes à surveiller.');
    return problems;
}

async function install(ownerId, owner, { agentId, shareToken, name, config, connection, scope, permissions, activate }) {
    const agent = await catalog.getById(agentId);
    const moderator = false;
    if (!agent || !catalog.canView(agent, ownerId, { shareToken, moderator })) throw httpErr(404, 'Agent introuvable ou non disponible.', 'not_found');
    if (agent.publication_status === 'suspended' || agent.publication_status === 'rejected') {
        if (String(agent.owner_id) !== String(ownerId)) throw httpErr(403, 'Cet agent n’est plus disponible.', 'unavailable');
    }
    const { count } = await db.run(db.from('agent_installations').select('id', { count: 'exact', head: true }).eq('owner_id', ownerId), 'inst.count');
    if ((count || 0) >= (settings.limits.maxInstallationsPerUser || 20)) throw httpErr(409, 'Nombre maximal d’agents installés atteint.', 'limit');
    const snap = await catalog.versionSnapshot(agent.id, agent.version);
    const bp = registry.blueprint(snap.kind);
    const groupsAllowed = !!bp.groups || (snap.permissions || []).includes('groups.read');
    const { config: cfg } = validateConfig(snap.config_schema, config || {});
    const granted = Array.isArray(permissions) ? permissions.filter((p) => (snap.permissions || []).includes(p)) : (snap.permissions || []);
    const row = {
        owner_id: ownerId, agent_id: agent.id, agent_version: agent.version, name: name ? cleanLine(name, 60) : null, status: 'setup',
        connection_number: await assertConnection(ownerId, connection), config: cfg, scope: validateScope(scope, { groupsAllowed }),
        granted_permissions: granted
    };
    if (activate) { const problems = readiness(snap, row); if (!problems.length) row.status = 'active'; }
    const created = await db.run(db.from('agent_installations').insert(row).select().single(), 'inst.create');
    db.supabase().rpc('kewa_bump_installs', { agent: agent.id, delta: 1 }).then(() => catalog.invalidate(), () => {});
    invalidateRoutes(created.connection_number);
    return created;
}

async function update(ownerId, id, body) {
    const cur = await getOwn(ownerId, id);
    const snap = await catalog.versionSnapshot(cur.agent_id, cur.agent_version);
    const bp = registry.blueprint(snap.kind);
    const patch = { updated_at: nowIso() };
    if (body.name !== undefined) patch.name = body.name ? cleanLine(body.name, 60) : null;
    if (body.config !== undefined) patch.config = { ...(cur.config || {}), ...validateConfig(snap.config_schema, body.config, { partial: true }).config };
    if (body.scope !== undefined) patch.scope = validateScope(body.scope, { groupsAllowed: !!bp.groups || (snap.permissions || []).includes('groups.read') });
    if (body.permissions !== undefined) patch.granted_permissions = (Array.isArray(body.permissions) ? body.permissions : []).filter((p) => (snap.permissions || []).includes(p));
    if (body.connection !== undefined) patch.connection_number = await assertConnection(ownerId, body.connection);
    if (body.model !== undefined) patch.model = body.model ? cleanLine(body.model, 120) : null;
    if (body.priority !== undefined) patch.priority = Math.min(1000, Math.max(1, parseInt(body.priority, 10) || 100));
    if (body.status !== undefined) {
        if (!['active', 'paused'].includes(body.status)) throw httpErr(400, 'Statut invalide.', 'validation');
        if (body.status === 'active') {
            const problems = readiness(snap, { ...cur, ...patch });
            if (problems.length) throw httpErr(400, `Activation impossible. ${problems.join(' ')}`, 'not_ready', { problems });
        }
        patch.status = body.status;
    } else if (cur.status === 'active') {
        const problems = readiness(snap, { ...cur, ...patch });
        if (problems.length) patch.status = 'setup';
    }
    const updated = await db.run(db.from('agent_installations').update(patch).eq('id', id).eq('owner_id', ownerId).select().single(), 'inst.update');
    invalidateRoutes(cur.connection_number); invalidateRoutes(updated.connection_number);
    return updated;
}
async function upgrade(ownerId, id) {
    const cur = await getOwn(ownerId, id);
    const agent = await catalog.getById(cur.agent_id);
    if (!agent || agent.version === cur.agent_version) return cur;
    if (agent.publication_status === 'suspended' && String(agent.owner_id) !== String(ownerId)) throw httpErr(403, 'Cet agent est suspendu.', 'unavailable');
    const snap = await catalog.versionSnapshot(agent.id, agent.version);
    const granted = (cur.granted_permissions || []).filter((p) => (snap.permissions || []).includes(p));
    const updated = await db.run(db.from('agent_installations').update({ agent_version: agent.version, granted_permissions: granted, updated_at: nowIso() }).eq('id', id).eq('owner_id', ownerId).select().single(), 'inst.upgrade');
    invalidateRoutes(updated.connection_number);
    return updated;
}
async function uninstall(ownerId, id) {
    const cur = await getOwn(ownerId, id);
    await db.run(db.from('agent_installations').delete().eq('id', id).eq('owner_id', ownerId), 'inst.delete');
    conversations.forgetInstallation(id);
    knowledge.invalidate(id);
    db.supabase().rpc('kewa_bump_installs', { agent: cur.agent_id, delta: -1 }).then(() => catalog.invalidate(), () => {});
    invalidateRoutes(cur.connection_number);
}

// ---------- Routage des messages (numéro -> installations actives) ----------
function invalidateRoutes(number) { if (number) routeCache.delete(String(number)); }
async function activeForNumber(number) {
    return routeCache.wrap(String(number), async () => {
        const rows = (await db.run(db.from('agent_installations').select('*').eq('connection_number', String(number)).eq('status', 'active').order('priority', { ascending: true }).limit(20), 'inst.route')) || [];
        const out = [];
        for (const r of rows) {
            const snap = await catalog.versionSnapshot(r.agent_id, r.agent_version);
            if (!snap) continue;
            const agent = await catalog.getById(r.agent_id);
            if (agent && agent.publication_status === 'suspended' && String(agent.owner_id) !== String(r.owner_id)) continue; // agent retiré par la modération
            out.push({ inst: r, snap, bp: registry.blueprint(snap.kind) });
        }
        return out;
    });
}
async function forOwnerNumber(ownerId, number) {
    return (await db.run(db.from('agent_installations').select('id,name,status').eq('owner_id', ownerId).eq('connection_number', number), 'inst.byNumber')) || [];
}

module.exports = { DAYS, validateConfig, validateScope, listOwn, getOwn, detailOwn, install, update, upgrade, uninstall, activeForNumber, invalidateRoutes, readiness, forOwnerNumber };
