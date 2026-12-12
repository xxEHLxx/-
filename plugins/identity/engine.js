'use strict';

/**
 * Moteur d'identité KEWA : l'IA conçoit les noms, descriptions et personnalités de la plateforme
 * (modules, fonctionnalités, catégories, outils, agents, espaces), à partir de références gabonaises.
 * - les identités sont enregistrées (table identities) puis réutilisées : rien ne change d'une visite à l'autre ;
 * - unicité vérifiée sur une forme normalisée (sans accents, casse ni ponctuation) ;
 * - renommage manuel possible (verrouillé ensuite) ; évolution progressive avec mémoire de l'ancien nom.
 */
const db = require('../core/db');
const ai = require('../ai/freemodel');
const { log, httpErr, TTLCache, nameKey, cleanLine, cleanText, nowIso, keyedLock } = require('../core/util');
const { LEXICON, RESTRICTED, GUIDELINES, lexiconPrompt } = require('./lexicon');
const { MODULES, FEATURES, CATEGORIES } = require('./vocabulary');
const settings = require('../../settings');

const PALETTES = ['foret', 'ocean', 'savane', 'laterite', 'lagune', 'mangrove', 'crepuscule', 'okoume'];
const GLYPHS = ['store', 'bag', 'chat', 'calendar', 'users', 'compass', 'bolt', 'leaf', 'wave', 'sun', 'shield', 'book', 'spark', 'star',
    'heart', 'phone', 'truck', 'cart', 'ticket', 'target', 'handshake', 'bell', 'globe', 'feather', 'mountain', 'fish', 'tree', 'megaphone'];
const ORIGIN_TYPES = Object.keys(LEXICON);

const platformCache = new TTLCache(5 * 60000, 4);
const usedCache = new TTLCache(60000, 2);
const lock = keyedLock();
const extraItems = { tool: {} };

function registerItems(scope, items) { extraItems[scope] = { ...(extraItems[scope] || {}), ...items }; }
function catalogFor(scope) {
    if (scope === 'module') return MODULES;
    if (scope === 'feature') return FEATURES;
    if (scope === 'category') return CATEGORIES;
    return extraItems[scope] || {};
}
function invalidate() { platformCache.clear(); usedCache.clear(); }

// ---------- Lecture ----------
async function platformRows() {
    return platformCache.wrap('rows', async () => {
        const rows = await db.run(db.from('identities').select('*').is('owner_id', null).in('scope', ['module', 'feature', 'category', 'tool']).limit(2000), 'identities.platform');
        const map = new Map();
        for (const r of rows || []) map.set(`${r.scope}:${r.key}`, r);
        return map;
    });
}
async function get(scope, key, ownerId = null) {
    if (!ownerId && ['module', 'feature', 'category', 'tool'].includes(scope)) return (await platformRows()).get(`${scope}:${key}`) || null;
    let q = db.from('identities').select('*').eq('scope', scope).eq('key', key);
    q = ownerId ? q.eq('owner_id', ownerId) : q.is('owner_id', null);
    return db.run(q.maybeSingle(), 'identities.get');
}
function view(row, def = {}) {
    const recentMs = (settings.identity.recentRenameDays || 45) * 86400000;
    return {
        label: row ? row.label : def.functional || null,
        functional: def.functional || null,
        tagline: row ? row.tagline : null,
        description: row ? row.description : def.role || null,
        origin: row ? row.origin : null,
        originType: row ? row.origin_type : null,
        rationale: row ? row.rationale : null,
        source: row ? row.source : 'pending',
        locked: !!(row && row.locked),
        previousLabel: row && row.previous_label && row.renamed_at && Date.now() - new Date(row.renamed_at).getTime() < recentMs ? row.previous_label : null,
        version: row ? row.version : 0
    };
}
async function vocabulary() {
    const rows = await platformRows().catch(() => new Map());
    const out = { module: {}, feature: {}, category: {}, tool: {} };
    for (const scope of Object.keys(out)) for (const [key, def] of Object.entries(catalogFor(scope))) out[scope][key] = view(rows.get(`${scope}:${key}`), def);
    // Catégories ajoutées par l'IA (hors liste initiale).
    for (const [k, r] of rows) if (k.startsWith('category:') && !out.category[r.key]) out.category[r.key] = view(r, { functional: r.label });
    return out;
}

// Ensemble des noms déjà attribués (plateforme + agents visibles) pour éviter les doublons.
async function usedNames() {
    return usedCache.wrap('used', async () => {
        const [ids, agents] = await Promise.all([
            db.run(db.from('identities').select('label,previous_label').limit(5000), 'identities.used'),
            db.run(db.from('agents').select('name').or('owner_id.is.null,publication_status.eq.published').limit(5000), 'agents.used')
        ]);
        const set = new Set();
        for (const r of ids || []) { set.add(nameKey(r.label)); if (r.previous_label) set.add(nameKey(r.previous_label)); }
        for (const r of agents || []) set.add(nameKey(r.name));
        set.delete('');
        return set;
    });
}

function checkLabel(label, used, { except } = {}) {
    const l = cleanLine(label, 40);
    if (l.length < 2 || l.length > 28) return 'longueur invalide (2 à 28 caractères)';
    if (!/^[\p{L}\p{N}][\p{L}\p{N} '’\-.]*$/u.test(l)) return 'caractères non autorisés';
    const k = nameKey(l);
    if (RESTRICTED.some((w) => k.includes(w))) return 'référence sacrée ou initiatique à ne pas utiliser';
    if (/kewa/i.test(l) && k !== 'kewa') return 'ne doit pas reprendre la marque';
    if (used && used.has(k) && k !== nameKey(except || '')) return 'nom déjà utilisé';
    return null;
}

// ---------- Génération ----------
function systemPrompt() {
    return [
        'Tu es le moteur d’identité de KEWA, une marketplace d’agents IA pour WhatsApp née au Gabon.',
        'Ta mission : donner une identité gabonaise originale, cohérente et respectueuse à chaque élément de la plateforme.',
        'Règles :', ...GUIDELINES.map((g) => `- ${g}`),
        `Types de référence autorisés pour origin_type : ${ORIGIN_TYPES.join(', ')}.`,
        'Références disponibles (inspiration, liste non limitative ; tu peux utiliser d’autres références gabonaises réelles et vérifiables) :',
        lexiconPrompt()
    ].join('\n');
}

function normalizeProposal(p) {
    if (!p || typeof p !== 'object') return null;
    const personality = p.personality && typeof p.personality === 'object' ? {
        tone: cleanLine(p.personality.tone, 80),
        traits: (Array.isArray(p.personality.traits) ? p.personality.traits : []).map((t) => cleanLine(t, 30)).filter(Boolean).slice(0, 5),
        greeting: cleanText(p.personality.greeting, 240),
        signature: cleanLine(p.personality.signature, 60)
    } : {};
    return {
        label: cleanLine(p.label, 40),
        tagline: cleanLine(p.tagline, 90),
        description: cleanText(p.description, 600),
        origin: cleanLine(p.origin, 80),
        origin_type: ORIGIN_TYPES.includes(p.origin_type) ? p.origin_type : null,
        rationale: cleanText(p.rationale, 300),
        personality,
        icon: { glyph: GLYPHS.includes(p.glyph) ? p.glyph : null, palette: PALETTES.includes(p.palette) ? p.palette : null }
    };
}

/**
 * Génère des identités pour plusieurs éléments en un seul appel IA, puis valide chacune.
 * items : [{ key, functional, role, context }] ; renvoie Map(key -> proposition valide).
 */
async function generate(items, { kind = 'élément', withPersonality = false, withVisual = false, avoid = [] } = {}) {
    const used = new Set(await usedNames());
    for (const a of avoid) used.add(nameKey(a));
    const result = new Map();
    let pending = items.slice();
    for (let round = 0; round < 2 && pending.length; round++) {
        const fields = ['key', 'label', 'tagline (une phrase courte)', 'description (2 phrases, ce que fait l’élément)', 'origin (la référence gabonaise)', 'origin_type', 'rationale'];
        if (withPersonality) fields.push('personality { tone, traits[3-5], greeting (premier message d’accueil sur WhatsApp, en français), signature }');
        if (withVisual) fields.push(`glyph (parmi : ${GLYPHS.join(', ')})`, `palette (parmi : ${PALETTES.join(', ')})`);
        const user = [
            `Propose une identité pour chacun des ${pending.length} ${kind}(s) suivants.`,
            'Chaque nom doit être unique, différent des autres propositions et des noms déjà pris.',
            `Noms déjà pris (à ne pas réutiliser) : ${[...used].slice(0, 300).join(', ') || 'aucun'}.`,
            'Éléments :',
            ...pending.map((i) => `- key="${i.key}" | fonction : ${i.functional} | rôle : ${i.role}${i.context ? ` | contexte : ${i.context}` : ''}`),
            `Format : { "items": [ { ${fields.join(', ')} } ] }`
        ].join('\n');
        const { data } = await ai.structured({ purpose: `identity:${kind}`, system: systemPrompt(), user, temperature: 0.9, check: (d) => Array.isArray(d.items) });
        const failed = [];
        for (const it of pending) {
            const raw = data.items.find((x) => x && x.key === it.key);
            const p = normalizeProposal(raw);
            const why = p ? checkLabel(p.label, used) : 'absent de la réponse';
            if (why) { failed.push(it); log.info(`Identité refusée pour ${it.key}${p && p.label ? ` (« ${p.label} »)` : ""} : ${why}`); continue; }
            used.add(nameKey(p.label));
            result.set(it.key, p);
        }
        pending = failed;
    }
    return result;
}

async function save(scope, key, p, { ownerId = null, source = 'ai' } = {}) {
    const row = {
        scope, key, owner_id: ownerId, label: p.label, tagline: p.tagline || null, description: p.description || null,
        personality: p.personality || {}, origin: p.origin || null, origin_type: p.origin_type || null, rationale: p.rationale || null,
        source, updated_at: nowIso()
    };
    const saved = await db.run(db.from('identities').upsert(row, { onConflict: 'scope,key' }).select().single(), 'identities.save');
    invalidate();
    return saved;
}

// Génère au démarrage les identités de plateforme manquantes (3 appels groupés au maximum).
async function ensurePlatform() {
    if (!ai.configured()) return { generated: 0, skipped: 'ai_unconfigured' };
    return lock('platform', async () => {
        const rows = await platformRows();
        let generated = 0;
        const groups = [
            { scopes: ['module', 'feature'], kind: 'module ou fonctionnalité de la plateforme' },
            { scopes: ['category'], kind: 'catégorie de la marketplace' },
            { scopes: ['tool'], kind: 'outil utilisable par les agents' }
        ];
        for (const g of groups) {
            const items = [];
            for (const scope of g.scopes) for (const [key, def] of Object.entries(catalogFor(scope))) {
                if (!rows.has(`${scope}:${key}`)) items.push({ key: `${scope}|${key}`, functional: def.functional, role: def.role });
            }
            if (!items.length) continue;
            try {
                const res = await generate(items, { kind: g.kind });
                for (const [k, p] of res) { const [scope, key] = k.split('|'); await save(scope, key, p); generated++; }
            } catch (e) { log.warn(`Génération d’identités (${g.kind}) reportée :`, e.message); }
        }
        if (generated) log.info(`Moteur d’identité : ${generated} identité(s) créée(s).`);
        return { generated };
    });
}

// Alternatives à la demande (non enregistrées).
async function alternatives({ scope, key, functional, role, context, count = 4, withPersonality = false, withVisual = false, kind }) {
    const n = Math.max(2, Math.min(6, count));
    if (scope === 'agent') return require('../agents/persona').alternatives({ kind, functional, role, capabilities: context ? [context] : [], count: n });
    const items = Array.from({ length: n }, (_, i) => ({ key: `${key}#${i + 1}`, functional, role, context }));
    const res = await generate(items, { kind: scope === 'agent' ? 'variante de nom d’agent' : `variante de nom (${scope})`, withPersonality, withVisual });
    return [...res.values()];
}

// Renommage manuel (vérifie l'unicité, verrouille contre la régénération automatique).
async function rename(scope, key, label, { ownerId = null } = {}) {
    const current = await get(scope, key, ownerId);
    const used = await usedNames();
    const why = checkLabel(label, used, { except: current && current.label });
    if (why) throw httpErr(400, `Nom refusé : ${why}.`, 'identity_invalid');
    const l = cleanLine(label, 40);
    const patch = { scope, key, owner_id: ownerId, label: l, source: 'manual', locked: true, updated_at: nowIso() };
    if (current && current.label !== l) Object.assign(patch, { previous_label: current.label, renamed_at: nowIso(), version: (current.version || 1) + 1 });
    const saved = await db.run(db.from('identities').upsert(patch, { onConflict: 'scope,key' }).select().single(), 'identities.rename');
    invalidate();
    return saved;
}

// Applique une proposition choisie (alternative ou évolution) en gardant la mémoire de l'ancien nom.
async function apply(scope, key, proposal, { ownerId = null, lockAfter = false } = {}) {
    const current = await get(scope, key, ownerId);
    const used = await usedNames();
    const p = normalizeProposal(proposal);
    const why = p && checkLabel(p.label, used, { except: current && current.label });
    if (!p || why) throw httpErr(400, `Proposition refusée : ${why || 'invalide'}.`, 'identity_invalid');
    const row = {
        scope, key, owner_id: ownerId, label: p.label, tagline: p.tagline || null, description: p.description || null,
        personality: p.personality || {}, origin: p.origin || null, origin_type: p.origin_type || null, rationale: p.rationale || null,
        source: 'ai', locked: lockAfter, updated_at: nowIso()
    };
    if (current && current.label !== p.label) Object.assign(row, { previous_label: current.label, renamed_at: nowIso(), version: (current.version || 1) + 1 });
    const saved = await db.run(db.from('identities').upsert(row, { onConflict: 'scope,key' }).select().single(), 'identities.apply');
    invalidate();
    return saved;
}

// Évolution du vocabulaire : l'IA affine des noms existants sans en changer le sens. Propositions à valider.
async function proposeEvolution(targets) {
    const rows = await platformRows();
    const items = [];
    for (const { scope, key } of targets.slice(0, 12)) {
        const def = catalogFor(scope)[key] || {};
        const row = rows.get(`${scope}:${key}`);
        if (row && row.locked) continue;
        items.push({ key: `${scope}|${key}`, functional: def.functional || (row && row.label) || key, role: def.role || (row && row.description) || '',
            context: row ? `nom actuel : « ${row.label} » (${row.origin || 'origine inconnue'}). Propose une évolution qui garde le même univers ou une parenté évidente, pour ne pas désorienter les utilisateurs.` : null });
    }
    if (!items.length) return [];
    const res = await generate(items, { kind: 'évolution de nom' });
    return [...res.entries()].map(([k, p]) => { const [scope, key] = k.split('|'); const row = rows.get(k.replace('|', ':')); return { scope, key, current: row ? row.label : null, proposal: p }; });
}

// Nouvelles catégories imaginées par l'IA à partir des agents existants.
async function proposeCategories(existing, agentsSummary) {
    const { data } = await ai.structured({
        purpose: 'categories', system: systemPrompt(), temperature: 0.8,
        check: (d) => Array.isArray(d.categories),
        user: [
            'Propose jusqu’à 3 nouvelles catégories utiles pour la marketplace, qui ne recoupent pas les catégories existantes.',
            `Catégories existantes : ${existing.join(' ; ')}`,
            `Agents présents : ${agentsSummary || 'aucun'}`,
            'Format : { "categories": [ { "key": "identifiant-court-ascii", "functional": "appellation descriptive", "role": "à quoi sert la catégorie", "glyph": "…" } ] }',
            `glyph parmi : ${GLYPHS.join(', ')}`
        ].join('\n')
    });
    return data.categories.filter((c) => c && /^[a-z][a-z0-9-]{2,30}$/.test(String(c.key || ''))).slice(0, 3).map((c) => ({
        key: c.key, functional: cleanLine(c.functional, 40), role: cleanText(c.role, 200), glyph: GLYPHS.includes(c.glyph) ? c.glyph : 'spark'
    }));
}

// Identité complète d'un agent (nom, accroche, description, personnalité, visuel).
// Les agents reçoivent un nom de marque « KEWA + mot anglais » (moteur de personas), jamais un nom de lieu.
async function agentIdentity({ functional, role, context, kind, capabilities, avoid = [] }) {
    const p = await require('../agents/persona').forAgent({ kind, functional, role, capabilities: capabilities || (context ? [context] : []) }, { avoid });
    p.icon = { glyph: 'spark', palette: PALETTES[Math.floor(Math.random() * PALETTES.length)] };
    return p;
}

// Nom d'espace de travail personnel (une fois, puis conservé).
const workspaceRetry = new TTLCache(10 * 60000, 2000); // évite de relancer l'IA à chaque visite après un échec
async function ensureWorkspace(owner) {
    const key = `workspace:${owner.id}`;
    const existing = await get('workspace', key, owner.id);
    if (existing || !ai.configured() || workspaceRetry.get(key)) return existing;
    return lock(key, async () => {
        const again = await get('workspace', key, owner.id);
        if (again) return again;
        workspaceRetry.set(key, true);
        const res = await generate([{ key, functional: 'Espace personnel', role: 'Espace de travail privé d’un utilisateur où vivent ses agents, ses numéros et ses données.', context: owner.name ? `propriétaire : ${owner.name}` : null }], { kind: 'espace de travail' });
        const p = res.get(key);
        return p ? save('workspace', key, p, { ownerId: owner.id }) : null;
    });
}

module.exports = {
    PALETTES, GLYPHS, registerItems, catalogFor, vocabulary, get, view, usedNames, checkLabel, generate, save, ensurePlatform,
    alternatives, rename, apply, proposeEvolution, proposeCategories, agentIdentity, ensureWorkspace, invalidate
};
