'use strict';

/**
 * Marketplace : agents officiels (issus des plans fonctionnels) et agents publiés par les utilisateurs.
 * Recherche, catégories, tri, pagination réelle, favoris, avis, versions, publication et modération.
 */
const crypto = require('crypto');
const db = require('../core/db');
const identity = require('../identity/engine');
const { CATEGORIES } = require('../identity/vocabulary');
const registry = require('../agents/registry');
const ai = require('../ai/freemodel');
const persona = require('../agents/persona');
const { log, httpErr, TTLCache, safeSearch, slugify, cleanText, cleanLine, nowIso, keyedLock, nameKey, escapeLike } = require('../core/util');

const listCache = new TTLCache(30000, 200);
const agentCache = new TTLCache(60000, 500);
const versionCache = new TTLCache(10 * 60000, 1000);
const lock = keyedLock();
const PUBLIC_FIELDS = 'id,slug,owner_id,kind,category_key,visibility,publication_status,name,tagline,description,icon,persona,avatar,presentation,version,installs_count,rating_avg,rating_count,created_at,published_at,updated_at';
const avatarUrl = (a) => { const v = persona.avatarVersion(a && a.avatar); return v ? `/media/avatars/${a.id}.svg?v=${v}` : null; };
const iconOf = (a) => ({ ...(a.icon || {}), avatar: avatarUrl(a) });

function invalidate() { listCache.clear(); agentCache.clear(); aliasMap = null; }
// Anciennes adresses des agents renommés (ex. /agents/kewa-prospecting -> /agents/kewa-scout).
let aliasMap = null;

// Instantané figé d'une version (ce qu'exécute une installation).
function snapshotOf(a) {
    return {
        kind: a.kind, category_key: a.category_key, name: a.name, tagline: a.tagline, description: a.description, mission: a.mission,
        personality: a.personality || {}, capabilities: a.capabilities || [], tools: a.tools || [], permissions: a.permissions || [],
        model: a.model || null, params: a.params || {}, limits: a.limits || {}, instructions: a.instructions || '',
        knowledge_hint: a.knowledge_hint || null, config_schema: a.config_schema || [], icon: a.icon || {}, persona: a.persona || {}
    };
}
const bumpVersion = (v, part = 'minor') => {
    const [M, m, p] = String(v || '1.0.0').split('.').map((x) => parseInt(x, 10) || 0);
    return part === 'major' ? `${M + 1}.0.0` : part === 'patch' ? `${M}.${m}.${p + 1}` : `${M}.${m + 1}.0`;
};
async function addVersion(agent, changelog, actorId) {
    await db.run(db.from('agent_versions').upsert({ agent_id: agent.id, version: agent.version, changelog: cleanText(changelog, 600) || null, snapshot: snapshotOf(agent), created_by: actorId || null }, { onConflict: 'agent_id,version' }), 'versions.add');
    versionCache.delete(`${agent.id}@${agent.version}`);
}
async function versionSnapshot(agentId, version) {
    return versionCache.wrap(`${agentId}@${version}`, async () => {
        const row = await db.run(db.from('agent_versions').select('snapshot').eq('agent_id', agentId).eq('version', version).maybeSingle(), 'versions.get');
        if (row) return row.snapshot;
        const a = await getById(agentId);
        return a ? snapshotOf(a) : null;
    });
}

// ---------- Amorçage : catégories et agents officiels ----------
async function seed() {
    return lock('seed', async () => {
        const cats = Object.entries(CATEGORIES).map(([key, c]) => ({ key, icon: c.icon, sort: c.sort, origin: 'system' }));
        await db.run(db.from('agent_categories').upsert(cats, { onConflict: 'key', ignoreDuplicates: true }), 'categories.seed');
        const existing = await db.run(db.from('agents').select('id,kind,slug').is('owner_id', null), 'agents.official');
        const have = new Set((existing || []).map((a) => a.kind));
        let created = 0;
        for (const [kind, bp] of Object.entries(registry.BLUEPRINTS)) {
            if (kind === 'custom' || have.has(kind)) continue;
            const word = persona.pickWord(kind, await persona.usedCodenames());
            const p = persona.profileFor(kind, word, { role: bp.role });
            const row = {
                slug: await slugFor(p.label), owner_id: null, kind, category_key: bp.category, visibility: 'public', publication_status: 'published',
                name: p.label, tagline: p.tagline, description: p.description, mission: bp.role, personality: p.personality, capabilities: bp.capabilities,
                tools: bp.tools, permissions: bp.permissions, params: {}, limits: { ...(bp.limits || {}), ...(bp.limitations ? { notes: bp.limitations } : {}) },
                instructions: bp.instructions, knowledge_hint: bp.knowledgeHint, config_schema: bp.config, icon: { glyph: (CATEGORIES[bp.category] || {}).icon || 'spark', palette: 'foret' },
                persona: { ...p.persona, aliases: [`kewa-${kind.replace(/_/g, '-')}`], source: 'kewa', generatedAt: nowIso() }, examples: p.examples,
                version: '1.0.0', published_at: nowIso(), origin: 'system'
            };
            Object.assign(row, await persona.visualsFor({ ...row, id: row.slug }));
            try {
                const a = await db.run(db.from('agents').insert(row).select().single(), 'agents.seed');
                await addVersion(a, 'Version initiale.', null);
                created++;
            } catch (e) { if (!db.isDuplicate(e)) throw e; }
        }
        if (created) { invalidate(); log.info(`Marketplace : ${created} agent(s) officiel(s) ajouté(s).`); }
        return created;
    });
}

// Noms de marque « KEWA + mot anglais » : tout agent qui n'en a pas encore (ancien prénom, nom descriptif) en reçoit
// un, une fois, puis le conserve. Les agents officiels et les propositions reçoivent une présentation complète
// (rédigée par l'IA si elle est configurée, sinon issue du métier) ; les agents des membres gardent leurs textes,
// seul leur nom change. L'ancienne adresse reste valable (alias).
async function ensureOfficialPersonas() {
    return lock('brand-names', async () => {
        const agents = await db.run(db.from('agents').select('*').limit(5000), 'agents.names.all');
        const todo = (agents || []).filter((a) => !(a.persona && a.persona.codename));
        let done = 0;
        const official = todo.filter((a) => !a.owner_id);
        for (let i = 0; i < official.length; i += 4) {
            const batch = official.slice(i, i + 4);
            const used = await persona.usedCodenames();
            const items = batch.map((a) => {
                const word = persona.OFFICIAL[a.kind] && !used.has(nameKey(persona.OFFICIAL[a.kind])) && a.publication_status !== 'proposed' ? persona.OFFICIAL[a.kind] : undefined;
                if (word) used.add(nameKey(word));
                return { key: a.id, kind: a.kind, functional: registry.blueprint(a.kind).functional, role: a.mission || a.description, capabilities: a.capabilities, word };
            });
            const res = await persona.propose(items);
            for (const a of batch) {
                const p = res.get(a.id);
                if (!p) continue;
                await applyIdentity(a, p, null, `Nouveau nom de marque : ${p.label}.`, { renameSlug: true, forceVersion: true });
                done++;
            }
        }
        for (const a of todo.filter((x) => x.owner_id)) {
            const word = persona.pickWord(a.kind, await persona.usedCodenames());
            await renameOnly(a, word);
            done++;
        }
        if (done) log.info(`Noms de marque KEWA attribués à ${done} agent(s).`);
        return done;
    });
}
// Renomme un agent de membre sans toucher à ses textes, sauf pour remplacer l'ancien nom par le nouveau.
async function renameOnly(a, word) {
    const name = persona.fullName(word);
    const swap = (t) => (typeof t === 'string' && a.name ? t.split(a.name).join(name) : t);
    const per = a.personality || {};
    const aliases = [...new Set([...(((a.persona || {}).aliases) || []), a.slug])].slice(-10);
    const patch = {
        name, slug: await slugFor(name, a.id), tagline: swap(a.tagline), description: swap(a.description),
        personality: { ...per, greeting: swap(per.greeting), signature: swap(per.signature) },
        persona: { ...persona.sanitizePersonaInput({ codename: word }, a.persona || {}), aliases }, updated_at: nowIso()
    };
    if (!(a.avatar && a.avatar.seed)) patch.avatar = (await persona.visualsFor(a)).avatar;
    await db.run(db.from('agents').update(patch).eq('id', a.id), 'agents.rename');
    await identity.rename('agent', `agent:${a.id}`, name).catch(() => {});
    invalidate();
}
// Avatars et mises en scène manquants (procéduraux, sans IA) : calculés une fois puis enregistrés.
async function ensureVisuals() {
    return lock('visuals', async () => {
        const rows = await db.run(db.from('agents').select('id,slug,kind,avatar,presentation,personality').limit(2000), 'agents.visuals');
        const existing = (rows || []).map((r) => r.avatar).filter((a) => a && a.seed);
        let n = 0;
        for (const a of rows || []) {
            if (a.avatar && a.avatar.seed && a.presentation && a.presentation.layout) continue;
            const v = await persona.visualsFor(a, { existing });
            const patch = {};
            if (!(a.avatar && a.avatar.seed)) { patch.avatar = v.avatar; existing.push(v.avatar); }
            if (!(a.presentation && a.presentation.layout)) patch.presentation = v.presentation;
            await db.run(db.from('agents').update(patch).eq('id', a.id), 'agents.visuals.save');
            n++;
        }
        if (n) { invalidate(); log.info(`Avatars et mises en scène créés pour ${n} agent(s).`); }
        return n;
    });
}
async function slugFor(name, exceptId) {
    const base = slugify(name) || 'agent';
    for (let i = 1; i < 30; i++) {
        const slug = i === 1 ? base : `${base}-${i}`;
        const hit = await db.run(db.from('agents').select('id').eq('slug', slug).maybeSingle(), 'agents.slugfor');
        if (!hit || String(hit.id) === String(exceptId)) return slug;
    }
    return `${base}-${crypto.randomBytes(3).toString('hex')}`;
}

// Enregistre une identité d'agent (nom, accroche, personnalité, visuel) et crée une nouvelle version.
async function applyIdentity(agent, p, actorId, changelog, { renameSlug = false, forceVersion = false } = {}) {
    const patch = {
        name: p.label, tagline: p.tagline || agent.tagline, description: p.description || agent.description,
        personality: { ...(agent.personality || {}), ...(p.personality || {}) },
        icon: { glyph: (p.icon && p.icon.glyph) || (agent.icon || {}).glyph || 'spark', palette: (p.icon && p.icon.palette) || (agent.icon || {}).palette || 'foret' },
        updated_at: nowIso()
    };
    if (p.persona) patch.persona = { ...persona.sanitizePersonaInput(p.persona, agent.persona || {}), source: ai.configured() ? 'ai' : 'kewa', generatedAt: nowIso() };
    if (p.examples && p.examples.length) patch.examples = p.examples;
    if (p.motion || !(agent.presentation && agent.presentation.layout)) patch.presentation = persona.normalizeScene({ ...(agent.presentation && agent.presentation.layout ? agent.presentation : (await persona.visualsFor(agent)).presentation), ...(p.motion ? { motion: p.motion } : {}) });
    if (!(agent.avatar && agent.avatar.seed)) patch.avatar = (await persona.visualsFor(agent)).avatar;
    if (renameSlug) {
        patch.slug = await slugFor(p.label, agent.id);
        if (patch.slug !== agent.slug) {
            const aliases = [...new Set([...(((agent.persona || {}).aliases) || []), agent.slug])].filter((x) => x && x !== patch.slug).slice(-10);
            patch.persona = { ...(patch.persona || agent.persona || {}), aliases };
        }
    }
    const isFirst = !(await identity.get('agent', `agent:${agent.id}`, null).catch(() => null));
    if (!isFirst || agent.owner_id || forceVersion) patch.version = bumpVersion(agent.version, 'patch');
    const updated = await db.run(db.from('agents').update(patch).eq('id', agent.id).select().single(), 'agents.identity');
    await identity.save('agent', `agent:${agent.id}`, { ...p, origin: p.persona ? null : p.origin }, { ownerId: null, source: 'ai' }).catch(() => {});
    if (patch.version) await addVersion(updated, changelog || 'Nouvelle identité.', actorId);
    else await db.run(db.from('agent_versions').update({ snapshot: snapshotOf(updated) }).eq('agent_id', agent.id).eq('version', updated.version), 'versions.refresh');
    versionCache.clear();
    invalidate();
    return updated;
}

// ---------- Lecture ----------
async function getById(id) {
    return agentCache.wrap(`id:${id}`, async () => db.run(db.from('agents').select('*').eq('id', id).maybeSingle(), 'agents.get'));
}
async function getBySlug(slug) {
    return agentCache.wrap(`slug:${slug}`, async () => {
        const a = await db.run(db.from('agents').select('*').eq('slug', slug).maybeSingle(), 'agents.slug');
        if (a) return a;
        if (!aliasMap) {
            const rows = await db.run(db.from('agents').select('id,persona').limit(5000), 'agents.aliases');
            aliasMap = new Map();
            for (const r of rows || []) for (const x of ((r.persona && r.persona.aliases) || [])) aliasMap.set(x, r.id);
        }
        const id = aliasMap.get(slug);
        if (id) return getById(id);
        // Adresse historique d'un agent officiel : /agents/kewa-<métier> (ex. kewa-prospecting).
        const kind = /^kewa-([a-z-]+)$/.exec(slug);
        const k = kind && kind[1].replace(/-/g, '_');
        if (k && registry.BLUEPRINTS[k] && k !== 'custom') {
            return db.run(db.from('agents').select('*').is('owner_id', null).eq('kind', k).eq('publication_status', 'published').order('created_at', { ascending: true }).limit(1).maybeSingle(), 'agents.kindslug');
        }
        return null;
    });
}
// Droit de voir un agent : publié, officiel, partagé (lien), ou propriétaire / modération.
function canView(a, viewer, { shareToken, moderator } = {}) {
    if (!a) return false;
    if (a.publication_status === 'published' && a.visibility === 'public') return true;
    if (viewer && String(a.owner_id) === String(viewer)) return true;
    if (moderator) return true;
    if (a.visibility === 'shared' && a.share_token && shareToken && crypto.timingSafeEqual(Buffer.from(sha(a.share_token)), Buffer.from(sha(shareToken)))) return a.publication_status !== 'suspended';
    return false;
}
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

async function list({ q, category, sort = 'popular', page = 1, size = 18, ids } = {}) {
    const s = safeSearch(q, 60);
    const pg = Math.max(1, parseInt(page, 10) || 1);
    const sz = Math.min(48, Math.max(6, parseInt(size, 10) || 18));
    const key = JSON.stringify({ s, category, sort, pg, sz, ids: ids ? ids.join(',') : null });
    return listCache.wrap(key, async () => {
        let query = db.from('agents').select(PUBLIC_FIELDS, { count: 'exact' }).eq('publication_status', 'published').eq('visibility', 'public');
        if (ids) query = query.in('id', ids.length ? ids : ['00000000-0000-0000-0000-000000000000']);
        if (category) query = query.eq('category_key', category);
        if (s) query = query.or(`name.ilike.%${s}%,tagline.ilike.%${s}%,description.ilike.%${s}%`);
        if (sort === 'rating') query = query.order('rating_avg', { ascending: false }).order('rating_count', { ascending: false });
        else if (sort === 'recent') query = query.order('published_at', { ascending: false, nullsFirst: false });
        else if (sort === 'name') query = query.order('name', { ascending: true });
        else query = query.order('installs_count', { ascending: false }).order('rating_avg', { ascending: false });
        query = query.order('id', { ascending: true }).range((pg - 1) * sz, pg * sz - 1);
        const { data, count } = await db.run(query, 'agents.list');
        return { items: (data || []).map(card), total: count || 0, page: pg, size: sz, pages: Math.max(1, Math.ceil((count || 0) / sz)) };
    });
}
function card(a) {
    return {
        id: a.id, slug: a.slug, name: a.name, tagline: a.tagline || '', description: cleanText(a.description, 220), kind: a.kind,
        category: a.category_key, icon: iconOf(a), avatar: avatarUrl(a), avatarSpec: a.avatar && a.avatar.seed ? persona.normalizeAvatar(a.avatar) : null, persona: persona.publicPersona(a.persona), scene: a.presentation && a.presentation.layout ? persona.normalizeScene(a.presentation) : null,
        version: a.version, official: !a.owner_id, installs: a.installs_count || 0,
        rating: Number(a.rating_avg) || 0, ratings: a.rating_count || 0, publishedAt: a.published_at
    };
}
async function categories() {
    return listCache.wrap('categories', async () => {
        const [cats, rows] = await Promise.all([
            db.run(db.from('agent_categories').select('key,icon,sort,origin').order('sort', { ascending: true }), 'categories.list'),
            db.run(db.from('agents').select('category_key').eq('publication_status', 'published').eq('visibility', 'public').limit(5000), 'categories.count')
        ]);
        const counts = {};
        for (const r of rows || []) counts[r.category_key] = (counts[r.category_key] || 0) + 1;
        return (cats || []).map((c) => ({ key: c.key, icon: c.icon, origin: c.origin, count: counts[c.key] || 0 }));
    });
}

async function detail(a, viewerId, { moderator = false } = {}) {
    const bp = registry.blueprint(a.kind);
    const [versions, reviews, ident, fav, mine] = await Promise.all([
        db.run(db.from('agent_versions').select('version,changelog,created_at').eq('agent_id', a.id).order('created_at', { ascending: false }).limit(20), 'agent.versions'),
        db.run(db.from('agent_reviews').select('rating,comment,created_at,updated_at,owner_id').eq('agent_id', a.id).order('updated_at', { ascending: false }).limit(12), 'agent.reviews'),
        identity.get('agent', `agent:${a.id}`, null).catch(() => null),
        viewerId ? db.run(db.from('agent_favorites').select('agent_id').eq('owner_id', viewerId).eq('agent_id', a.id).maybeSingle(), 'agent.fav') : null,
        viewerId ? db.run(db.from('agent_installations').select('id,status,agent_version').eq('owner_id', viewerId).eq('agent_id', a.id).limit(10), 'agent.mine') : []
    ]);
    // Noms des auteurs d'avis (sans adresse e-mail).
    const authorIds = [...new Set((reviews || []).map((r) => r.owner_id))];
    const authors = authorIds.length ? await db.run(db.from('owners').select('id,name').in('id', authorIds), 'agent.authors') : [];
    const nameOf = Object.fromEntries((authors || []).map((o) => [o.id, o.name ? cleanLine(o.name, 40) : 'Membre KEWA']));
    let author = null;
    if (a.owner_id) { const o = await db.run(db.from('owners').select('name').eq('id', a.owner_id).maybeSingle(), 'agent.author'); author = o && o.name ? cleanLine(o.name, 40) : 'Membre KEWA'; }
    return {
        ...card(a), mission: a.mission, personality: a.personality || {}, capabilities: a.capabilities || [],
        tools: (a.tools || []).filter((t) => registry.TOOLS[t]).map((t) => ({ key: t, functional: registry.TOOLS[t].functional, role: registry.TOOLS[t].role, permission: registry.TOOLS[t].permission })),
        permissions: (a.permissions || []).filter((p) => registry.PERMISSIONS[p]).map((p) => ({ key: p, label: registry.PERMISSIONS[p].label, risk: registry.PERMISSIONS[p].risk })),
        model: a.model || null, params: a.params || {}, limits: a.limits || {}, limitations: (a.limits && a.limits.notes) || [],
        mode: bp.mode, setup: bp.setup, groups: !!bp.groups, configFields: (a.config_schema || []).length, knowledgeHint: a.knowledge_hint,
        status: a.publication_status, visibility: a.visibility, versions: versions || [], author,
        identity: ident && !(a.persona && a.persona.codename) ? { origin: ident.origin, originType: ident.origin_type, rationale: ident.rationale, previousLabel: ident.previous_label } : null,
        examples: Array.isArray(a.examples) ? a.examples.slice(0, 3) : [], avatarSpec: a.avatar && a.avatar.seed ? persona.normalizeAvatar(a.avatar) : null,
        personaFull: moderator || (viewerId && String(a.owner_id) === String(viewerId)) ? a.persona || {} : undefined,
        reviews: (reviews || []).map((r) => ({ rating: r.rating, comment: r.comment, at: r.updated_at, author: nameOf[r.owner_id] || 'Membre KEWA', authorId: moderator ? r.owner_id : undefined, mine: viewerId && String(r.owner_id) === String(viewerId) })),
        favorite: !!fav, installed: (mine || []).map((m) => ({ id: m.id, status: m.status, version: m.agent_version })),
        isOwner: !!(viewerId && a.owner_id && String(a.owner_id) === String(viewerId))
    };
}

// ---------- Favoris et avis ----------
async function toggleFavorite(ownerId, agentId, on) {
    if (on) await db.run(db.from('agent_favorites').upsert({ owner_id: ownerId, agent_id: agentId }, { onConflict: 'owner_id,agent_id', ignoreDuplicates: true }), 'fav.add');
    else await db.run(db.from('agent_favorites').delete().eq('owner_id', ownerId).eq('agent_id', agentId), 'fav.remove');
}
async function favoriteIds(ownerId) {
    return ((await db.run(db.from('agent_favorites').select('agent_id').eq('owner_id', ownerId).limit(500), 'fav.list')) || []).map((r) => r.agent_id);
}
async function review(ownerId, agent, { rating, comment }) {
    const inst = await db.run(db.from('agent_installations').select('id').eq('owner_id', ownerId).eq('agent_id', agent.id).limit(1), 'review.check');
    if (!inst || !inst.length) throw httpErr(403, 'Installez cet agent avant de l’évaluer.', 'not_installed');
    if (agent.owner_id && String(agent.owner_id) === String(ownerId)) throw httpErr(403, 'Vous ne pouvez pas évaluer votre propre agent.', 'own_agent');
    await db.run(db.from('agent_reviews').upsert({ agent_id: agent.id, owner_id: ownerId, rating, comment: comment ? cleanText(comment, 800) : null, updated_at: nowIso() }, { onConflict: 'agent_id,owner_id' }), 'review.save');
    await refreshRating(agent.id);
}
async function deleteReview(agentId, ownerId) {
    await db.run(db.from('agent_reviews').delete().eq('agent_id', agentId).eq('owner_id', ownerId), 'review.delete');
    await refreshRating(agentId);
}
async function refreshRating(agentId) {
    const rows = await db.run(db.from('agent_reviews').select('rating').eq('agent_id', agentId).limit(10000), 'review.agg');
    const n = (rows || []).length;
    const avg = n ? rows.reduce((s, r) => s + r.rating, 0) / n : 0;
    await db.run(db.from('agents').update({ rating_avg: Math.round(avg * 100) / 100, rating_count: n }).eq('id', agentId), 'review.refresh');
    invalidate();
}

// ---------- Agents personnalisés ----------
const AGENT_LIMITS = { name: 40, tagline: 90, description: 800, mission: 600, instructions: 6000 };
function sanitizeAgentInput(b, { kindFallback = 'custom' } = {}) {
    const out = {};
    if (b.name !== undefined) out.name = cleanLine(b.name, AGENT_LIMITS.name);
    if (b.tagline !== undefined) out.tagline = cleanLine(b.tagline, AGENT_LIMITS.tagline);
    if (b.description !== undefined) out.description = cleanText(b.description, AGENT_LIMITS.description);
    if (b.mission !== undefined) out.mission = cleanText(b.mission, AGENT_LIMITS.mission);
    if (b.instructions !== undefined) out.instructions = cleanText(b.instructions, AGENT_LIMITS.instructions);
    if (b.kind !== undefined) out.kind = registry.BLUEPRINTS[b.kind] ? b.kind : kindFallback;
    if (b.category !== undefined) out.category_key = b.category || null;
    if (b.personality !== undefined) {
        const p = b.personality || {};
        out.personality = { tone: cleanLine(p.tone, 80), traits: (Array.isArray(p.traits) ? p.traits : []).map((t) => cleanLine(t, 30)).filter(Boolean).slice(0, 6), greeting: cleanText(p.greeting, 300), signature: cleanLine(p.signature, 60), style: ['court', 'détaillé', 'équilibré'].includes(p.style) ? p.style : 'équilibré' };
    }
    if (b.capabilities !== undefined) out.capabilities = (Array.isArray(b.capabilities) ? b.capabilities : []).map((c) => cleanLine(c, 120)).filter(Boolean).slice(0, 12);
    if (b.tools !== undefined) {
        out.tools = [...new Set((Array.isArray(b.tools) ? b.tools : []).filter((t) => registry.TOOLS[t]))];
        // Permissions des outils + permissions propres au plan (groupes, notifications…) qui ne dépendent d'aucun outil.
        const toolPerms = new Set(Object.values(registry.TOOLS).map((t) => t.permission));
        const kind = out.kind || kindFallback;
        const base = (registry.blueprint(kind).permissions || []).filter((p) => !toolPerms.has(p));
        out.permissions = [...new Set([...registry.permissionsForTools(out.tools), ...base])];
        if (registry.blueprint(kind).mode === 'observer') out.permissions = out.permissions.filter((p) => p !== 'messages.reply');
    }
    if (b.groups !== undefined && b.groups) { out.permissions = [...new Set([...(out.permissions || ['messages.read', 'messages.reply']), 'groups.read'])]; }
    if (b.model !== undefined) out.model = b.model ? cleanLine(b.model, 120) : null;
    if (b.params !== undefined) {
        const p = b.params || {};
        out.params = {};
        if (p.temperature !== undefined) out.params.temperature = Math.min(1.5, Math.max(0, Number(p.temperature) || 0.6));
        if (p.maxReplyChars !== undefined) out.params.maxReplyChars = Math.min(4000, Math.max(120, parseInt(p.maxReplyChars, 10) || 900));
        if (p.replyMode !== undefined) out.params.replyMode = ['always', 'business_hours', 'outside_hours'].includes(p.replyMode) ? p.replyMode : 'always';
    }
    if (b.limits !== undefined) {
        const l = b.limits || {};
        out.limits = { dailyReplies: Math.min(2000, Math.max(10, parseInt(l.dailyReplies, 10) || 300)), notes: (Array.isArray(l.notes) ? l.notes : []).map((n) => cleanLine(n, 160)).filter(Boolean).slice(0, 8), forbidden: (Array.isArray(l.forbidden) ? l.forbidden : []).map((n) => cleanLine(n, 160)).filter(Boolean).slice(0, 12) };
    }
    if (b.icon !== undefined) out.icon = { glyph: identity.GLYPHS.includes((b.icon || {}).glyph) ? b.icon.glyph : 'spark', palette: identity.PALETTES.includes((b.icon || {}).palette) ? b.icon.palette : 'foret' };
    if (b.knowledgeHint !== undefined) out.knowledge_hint = cleanLine(b.knowledgeHint, 200);
    return out;
}
function sanitizeExamples(list) {
    return (Array.isArray(list) ? list : []).slice(0, 3).map((e) => ({ client: cleanText(e && e.client, 220), agent: cleanText(e && e.agent, 420) })).filter((e) => e.client && e.agent);
}
function configSchemaFor(kind, extra) {
    const base = registry.blueprint(kind).config || [];
    const fields = [...base];
    for (const f of Array.isArray(extra) ? extra.slice(0, 10) : []) {
        if (!f || !/^[a-z][a-z0-9_]{1,30}$/.test(String(f.key || '')) || fields.some((x) => x.key === f.key)) continue;
        if (!['text', 'textarea', 'number', 'toggle', 'list'].includes(f.type)) continue;
        fields.push({ key: f.key, label: cleanLine(f.label, 80) || f.key, type: f.type, max: f.type === 'textarea' ? 1200 : 200, hint: cleanLine(f.hint, 160) || undefined });
    }
    return fields;
}
const uniqueSlug = (name) => slugFor(name);
async function createCustom(ownerId, body, { limit }) {
    const { count } = await db.run(db.from('agents').select('id', { count: 'exact', head: true }).eq('owner_id', ownerId), 'agents.count');
    if ((count || 0) >= limit) throw httpErr(409, `Limite de ${limit} agents personnalisés atteinte.`, 'limit');
    const a = sanitizeAgentInput(body);
    if (!a.mission) throw httpErr(400, 'Décrivez la mission de l’agent.', 'validation');
    const wanted = (body.persona && body.persona.codename) || a.name;
    const { word, name } = wanted ? await persona.claimName(wanted) : (() => { throw httpErr(400, 'Choisissez le nom de l’agent : KEWA + un mot anglais court (ex. KEWA Scout).', 'validation'); })();
    a.name = name;
    const kind = a.kind || 'custom';
    const row = {
        slug: await uniqueSlug(a.name), owner_id: ownerId, kind, category_key: a.category_key || registry.blueprint(kind).category || null,
        visibility: 'private', publication_status: 'draft', name: a.name, tagline: a.tagline || null, description: a.description || a.mission,
        mission: a.mission, personality: a.personality || {}, capabilities: a.capabilities || [], tools: a.tools || [],
        permissions: a.permissions || registry.permissionsForTools(a.tools || []), model: a.model || null, params: a.params || {},
        limits: a.limits || { dailyReplies: 300 }, instructions: a.instructions || '', knowledge_hint: a.knowledge_hint || null,
        config_schema: configSchemaFor(kind, body.extraFields), icon: a.icon || { glyph: 'spark', palette: 'foret' }, version: '1.0.0',
        persona: persona.sanitizePersonaInput({ ...(body.persona || {}), codename: word }, {}), examples: sanitizeExamples(body.examples), origin: 'user'
    };
    Object.assign(row, await persona.visualsFor({ ...row, id: row.slug }));
    if (body.motion) row.presentation = persona.normalizeScene({ ...row.presentation, motion: body.motion });
    const created = await db.run(db.from('agents').insert(row).select().single(), 'agents.create');
    await addVersion(created, 'Création.', ownerId);
    if (body.identity && typeof body.identity === 'object') {
        await identity.save('agent', `agent:${created.id}`, { label: created.name, tagline: created.tagline, description: created.description, personality: created.personality, origin: cleanLine(body.identity.origin, 80), origin_type: body.identity.origin_type || null, rationale: cleanText(body.identity.rationale, 300) }, { source: body.identity.manual ? 'manual' : 'ai' }).catch(() => {});
    }
    invalidate();
    return created;
}
async function updateCustom(ownerId, agentId, body, { changelog, bump = 'minor' } = {}) {
    const cur = await db.run(db.from('agents').select('*').eq('id', agentId).eq('owner_id', ownerId).maybeSingle(), 'agents.own');
    if (!cur) throw httpErr(404, 'Agent introuvable.', 'not_found');
    const a = sanitizeAgentInput(body, { kindFallback: cur.kind });
    const wanted = body.persona && body.persona.codename !== undefined ? body.persona.codename : a.name;
    let word = (cur.persona || {}).codename || null;
    if (wanted !== undefined && persona.codenameOf(wanted) !== word) {
        const claimed = await persona.claimName(wanted, { except: cur.name });
        word = claimed.word; a.name = claimed.name;
    } else delete a.name;
    if (body.extraFields !== undefined) a.config_schema = configSchemaFor(a.kind || cur.kind, body.extraFields);
    if (body.persona !== undefined || a.name) a.persona = persona.sanitizePersonaInput({ ...(body.persona || {}), codename: word }, cur.persona || {});
    if (body.examples !== undefined) a.examples = sanitizeExamples(body.examples);
    a.version = bumpVersion(cur.version, bump);
    a.updated_at = nowIso();
    // Une modification d'un agent publié repasse en modération.
    if (cur.publication_status === 'published' && cur.visibility === 'public') a.publication_status = 'pending';
    const updated = await db.run(db.from('agents').update(a).eq('id', agentId).eq('owner_id', ownerId).select().single(), 'agents.update');
    await addVersion(updated, changelog || 'Mise à jour.', ownerId);
    // Les installations de l'auteur suivent automatiquement sa dernière version.
    await db.run(db.from('agent_installations').update({ agent_version: updated.version, updated_at: nowIso() }).eq('agent_id', agentId).eq('owner_id', ownerId), 'agents.followVersion');
    if (a.name && nameKey(a.name) !== nameKey(cur.name)) {
        await identity.rename('agent', `agent:${agentId}`, a.name).catch(() => {});
    }
    invalidate();
    return updated;
}
async function removeCustom(ownerId, agentId) {
    const used = await db.run(db.from('agent_installations').select('id,owner_id').eq('agent_id', agentId).limit(50), 'agents.usage');
    if ((used || []).some((i) => String(i.owner_id) !== String(ownerId))) throw httpErr(409, 'Cet agent est installé par d’autres membres : retirez-le de la marketplace plutôt que de le supprimer.', 'in_use');
    if ((used || []).length) throw httpErr(409, 'Désinstallez d’abord cet agent de votre espace.', 'in_use');
    await db.run(db.from('agents').delete().eq('id', agentId).eq('owner_id', ownerId), 'agents.delete');
    await db.from('identities').delete().eq('scope', 'agent').eq('key', `agent:${agentId}`);
    identity.invalidate();
    invalidate();
}
async function mine(ownerId) {
    return (await db.run(db.from('agents').select(`${PUBLIC_FIELDS},mission,moderation_note,share_token`).eq('owner_id', ownerId).order('updated_at', { ascending: false }).limit(100), 'agents.mine')) || [];
}
// Visibilité : privé, partagé par lien, ou public (soumis à modération).
async function setVisibility(ownerId, agentId, visibility) {
    const cur = await db.run(db.from('agents').select('*').eq('id', agentId).eq('owner_id', ownerId).maybeSingle(), 'agents.own');
    if (!cur) throw httpErr(404, 'Agent introuvable.', 'not_found');
    const patch = { visibility, updated_at: nowIso() };
    if (visibility === 'public') {
        if (!cur.mission || !cur.description || (cur.description || '').length < 40) throw httpErr(400, 'Complétez la mission et une description d’au moins 40 caractères avant de publier.', 'validation');
        const used = await identity.usedNames();
        const k = nameKey(cur.name);
        const clash = await db.run(db.from('agents').select('id').eq('publication_status', 'published').neq('id', cur.id).ilike('name', escapeLike(cur.name)).limit(1), 'agents.clash');
        if ((clash && clash.length) || (used.has(k) && cur.publication_status !== 'published' && !(await isOwnIdentity(cur)))) throw httpErr(409, 'Ce nom est déjà utilisé dans la marketplace : renommez l’agent avant publication.', 'name_taken');
        patch.publication_status = cur.publication_status === 'published' ? 'published' : 'pending';
    } else {
        patch.publication_status = 'draft';
        if (visibility === 'shared' && !cur.share_token) patch.share_token = crypto.randomBytes(18).toString('base64url');
    }
    const updated = await db.run(db.from('agents').update(patch).eq('id', agentId).select().single(), 'agents.visibility');
    invalidate();
    return updated;
}
async function isOwnIdentity(a) { const row = await identity.get('agent', `agent:${a.id}`, null).catch(() => null); return !!(row && nameKey(row.label) === nameKey(a.name)); }

// ---------- Modération ----------
async function moderationQueue() {
    return (await db.run(db.from('agents').select(`${PUBLIC_FIELDS},mission,moderation_note,capabilities,tools,permissions,instructions`).eq('publication_status', 'pending').order('updated_at', { ascending: true }).limit(100), 'moderation.queue')) || [];
}
async function moderate(agentId, decision, note) {
    const cur = await getById(agentId);
    if (!cur || !cur.owner_id) throw httpErr(404, 'Agent introuvable.', 'not_found');
    const patch = { moderation_note: note ? cleanText(note, 500) : null, updated_at: nowIso() };
    if (decision === 'approve') { patch.publication_status = 'published'; patch.visibility = 'public'; patch.published_at = cur.published_at || nowIso(); }
    else if (decision === 'reject') patch.publication_status = 'rejected';
    else if (decision === 'suspend') patch.publication_status = 'suspended';
    else throw httpErr(400, 'Décision inconnue.', 'validation');
    const updated = await db.run(db.from('agents').update(patch).eq('id', agentId).select().single(), 'moderation.apply');
    if (decision === 'approve') {
        const existing = await identity.get('agent', `agent:${agentId}`, null).catch(() => null);
        if (!existing) await identity.save('agent', `agent:${agentId}`, { label: updated.name, tagline: updated.tagline, description: updated.description, personality: updated.personality }, { source: 'manual' }).catch(() => {});
    }
    invalidate();
    return updated;
}

module.exports = {
    seed, ensureOfficialPersonas, ensureVisuals, applyIdentity, slugFor, sanitizeExamples, avatarUrl, iconOf, snapshotOf, versionSnapshot, addVersion, bumpVersion,
    getById, getBySlug, canView, list, card, categories, detail, toggleFavorite, favoriteIds, review, deleteReview,
    sanitizeAgentInput, createCustom, updateCustom, removeCustom, mine, setVisibility, moderationQueue, moderate, invalidate
};
