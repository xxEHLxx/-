'use strict';

// Connaissances d'une installation : CRUD cloisonné par propriétaire + recherche lexicale en mémoire (cache par installation).
const settings = require('../../settings');
const db = require('../core/db');
const { httpErr, TTLCache, cleanText, cleanLine, nowIso } = require('../core/util');
const { validate } = require('../core/http');

const cache = new TTLCache(5 * 60000, 500);
const KINDS = ['faq', 'product', 'service', 'policy', 'note'];
const SCHEMA = {
    kind: { type: 'enum', values: KINDS, default: 'faq' },
    title: { type: 'string', required: true, min: 2, max: 160, singleLine: true, label: 'Titre' },
    content: { type: 'string', max: settings.limits.knowledgeItemMaxChars || 4000, label: 'Contenu', default: '' },
    data: { type: 'object', maxBytes: 3000, default: () => ({}) },
    tags: { type: 'array', max: 12, items: { type: 'string', max: 30 }, unique: true, default: () => [] },
    enabled: { type: 'bool', default: true }
};
function cleanData(d) {
    const out = {};
    if (!d || typeof d !== 'object') return out;
    for (const k of ['price', 'stock', 'duration', 'sku', 'url', 'unit']) if (d[k] !== undefined && d[k] !== null && d[k] !== '') out[k] = typeof d[k] === 'number' ? d[k] : cleanLine(d[k], 120);
    return out;
}

async function list(ownerId, installationId, { kind, q } = {}) {
    let query = db.from('knowledge_items').select('id,kind,title,content,data,tags,enabled,updated_at').eq('owner_id', ownerId).eq('installation_id', installationId).order('updated_at', { ascending: false }).limit(settings.limits.maxKnowledgePerInstallation || 300);
    if (kind) query = query.eq('kind', kind);
    let rows = (await db.run(query, 'knowledge.list')) || [];
    if (q) { const n = String(q).toLowerCase(); rows = rows.filter((r) => `${r.title} ${r.content}`.toLowerCase().includes(n)); }
    return rows;
}
async function create(ownerId, installationId, body) {
    const b = validate(body, SCHEMA);
    const { count } = await db.run(db.from('knowledge_items').select('id', { count: 'exact', head: true }).eq('installation_id', installationId), 'knowledge.count');
    if ((count || 0) >= (settings.limits.maxKnowledgePerInstallation || 300)) throw httpErr(409, 'Nombre maximal de connaissances atteint pour cet agent.', 'limit');
    const row = await db.run(db.from('knowledge_items').insert({ owner_id: ownerId, installation_id: installationId, kind: b.kind, title: b.title, content: b.content, data: cleanData(b.data), tags: b.tags, enabled: b.enabled }).select().single(), 'knowledge.create');
    cache.delete(installationId);
    return row;
}
async function update(ownerId, installationId, id, body) {
    const b = validate(body, SCHEMA, { partial: true });
    if (b.data) b.data = cleanData(b.data);
    const row = await db.run(db.from('knowledge_items').update({ ...b, updated_at: nowIso() }).eq('id', id).eq('owner_id', ownerId).eq('installation_id', installationId).select().maybeSingle(), 'knowledge.update');
    if (!row) throw httpErr(404, 'Connaissance introuvable.', 'not_found');
    cache.delete(installationId);
    return row;
}
async function remove(ownerId, installationId, id) {
    await db.run(db.from('knowledge_items').delete().eq('id', id).eq('owner_id', ownerId).eq('installation_id', installationId), 'knowledge.remove');
    cache.delete(installationId);
}
// Import groupé (ex. liste de produits collée ou générée par l'IA).
async function bulkCreate(ownerId, installationId, items) {
    const clean = (items || []).slice(0, 100).map((it) => validate(it, SCHEMA)).map((b) => ({ owner_id: ownerId, installation_id: installationId, kind: b.kind, title: b.title, content: b.content, data: cleanData(b.data), tags: b.tags, enabled: b.enabled }));
    if (!clean.length) return [];
    const { count } = await db.run(db.from('knowledge_items').select('id', { count: 'exact', head: true }).eq('installation_id', installationId), 'knowledge.count');
    if ((count || 0) + clean.length > (settings.limits.maxKnowledgePerInstallation || 300)) throw httpErr(409, 'Cet import dépasse le nombre maximal de connaissances.', 'limit');
    const rows = await db.run(db.from('knowledge_items').insert(clean).select(), 'knowledge.bulk');
    cache.delete(installationId);
    return rows;
}

// ---- Recherche (utilisée par l'outil knowledge_search) ----
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const STOP = new Set(['le', 'la', 'les', 'de', 'des', 'du', 'un', 'une', 'et', 'ou', 'a', 'au', 'aux', 'en', 'pour', 'avec', 'est', 'il', 'elle', 'vous', 'je', 'tu', 'on', 'que', 'qui', 'quoi', 'quel', 'quelle', 'combien', 'ce', 'cet', 'cette', 'mon', 'ma', 'mes', 'votre', 'vos', 'the', 'a', 'an', 'of', 'to', 'is', 'do', 'avez', 'y']);
const tokens = (s) => norm(s).split(/[^a-z0-9]+/).filter((t) => t.length > 1 && !STOP.has(t));
async function indexFor(installationId) {
    return cache.wrap(installationId, async () => {
        const rows = await db.run(db.from('knowledge_items').select('id,kind,title,content,data,tags').eq('installation_id', installationId).eq('enabled', true).limit(settings.limits.maxKnowledgePerInstallation || 300), 'knowledge.index');
        return (rows || []).map((r) => ({ ...r, _t: new Set(tokens(`${r.title} ${(r.tags || []).join(' ')}`)), _c: new Set(tokens(r.content)) }));
    });
}
async function search(installationId, query, limit = 5) {
    const idx = await indexFor(installationId);
    if (!idx.length) return [];
    const q = tokens(query);
    if (!q.length) return idx.slice(0, limit).map(format);
    const scored = idx.map((r) => {
        let s = 0;
        for (const t of q) {
            if (r._t.has(t)) s += 3; else if ([...r._t].some((x) => x.startsWith(t) || t.startsWith(x))) s += 1.5;
            if (r._c.has(t)) s += 1;
        }
        return { r, s };
    }).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, limit);
    return scored.map((x) => format(x.r));
}
function format(r) {
    const out = { type: r.kind, title: r.title, content: cleanText(r.content, 900) };
    if (r.data && Object.keys(r.data).length) out.details = r.data;
    return out;
}
async function count(installationId) {
    return (await indexFor(installationId)).length;
}

module.exports = { KINDS, list, create, update, remove, bulkCreate, search, count, invalidate: (id) => cache.delete(id) };
