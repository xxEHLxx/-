'use strict';

/**
 * Personas des agents : prénom humain gabonais, spécialité, rôle, compétences, ton, exemples illustratifs,
 * avatar procédural et mise en scène.
 * - Le prénom est proposé par l'IA, inspiré des traditions de dénomination des communautés du Gabon ; jamais un
 *   nom de lieu, de fleuve, de parc ou de langue (vérifié côté serveur), jamais un nom déjà porté par un autre agent.
 * - La communauté et une éventuelle signification ne sont affichées publiquement qu'après vérification humaine.
 * - La personnalité découle du métier de l'agent, jamais de l'origine culturelle du prénom.
 */
const db = require('../core/db');
const ai = require('../ai/freemodel');
const registry = require('./registry');
const { LEXICON, RESTRICTED } = require('../identity/lexicon');
const { log, httpErr, nameKey, cleanLine, cleanText } = require('../core/util');
const { distinctSpec, normalize: normalizeAvatar, hash } = require('../../public/js/avatar.js');
const { sceneFor, kindHints, normalizeScene, MOTIONS } = require('../../public/js/scene.js');

const COMMUNITIES = ['Fang', 'Punu', 'Nzebi', 'Myènè', 'Téké', 'Kota', 'Obamba', 'Tsogo', 'Vili', 'Lumbu', 'Eshira', 'Massango', 'Kélé', 'Benga', 'Sake', 'Bakota', 'Ndumu', 'Mbahouin', 'Akélé', 'Séké'];
// Lieux, fleuves, parcs, quartiers et langues : interdits comme prénoms d'agents.
const PLACES = new Set(['province', 'city', 'quarter', 'park', 'water', 'language'].flatMap((t) => (LEXICON[t] || []).map(([n]) => nameKey(n)))
    .concat(['libreville', 'gabon', 'estuaire', 'ogooue', 'kewa', 'franceville', 'portgentil', 'lambarene']));

function checkFirstName(name, used, { except } = {}) {
    const n = cleanLine(name, 30);
    if (n.length < 2 || n.length > 20) return 'longueur invalide';
    if (!/^[\p{L}][\p{L}'’\- ]*$/u.test(n) || n.split(/\s+/).length > 2) return 'un prénom simple est attendu';
    const k = nameKey(n);
    if (PLACES.has(k)) return 'nom de lieu, de cours d’eau ou de langue';
    if (RESTRICTED.some((w) => k.includes(w))) return 'référence sacrée ou initiatique';
    if (used && used.has(k) && k !== nameKey(except || '')) return 'prénom déjà porté par un autre agent';
    return null;
}

async function usedFirstNames() {
    const rows = await db.run(db.from('agents').select('name,persona').limit(5000), 'persona.used');
    const set = new Set();
    for (const r of rows || []) { set.add(nameKey(r.name)); if (r.persona && r.persona.firstName) set.add(nameKey(r.persona.firstName)); }
    set.delete('');
    return set;
}
async function communityCounts() {
    const rows = await db.run(db.from('agents').select('persona').limit(5000), 'persona.communities');
    const c = {};
    for (const r of rows || []) { const x = r.persona && r.persona.community; if (x) c[x] = (c[x] || 0) + 1; }
    return c;
}

const SYSTEM = [
    'Tu es le directeur de création de KEWA, plateforme gabonaise d’agents IA. Tu donnes à chaque agent une identité humaine, moderne et respectueuse.',
    'Prénom : un prénom humain réellement porté au Gabon, inspiré des traditions de dénomination d’une communauté gabonaise (Fang, Punu, Nzebi, Myènè, Téké, Kota, Obamba, Tsogo, Vili, Lumbu, Eshira, Massango, Kélé, Benga et autres).',
    'Interdits : noms de villes, provinces, quartiers, fleuves, lacs, parcs ou langues ; noms de personnalités politiques ; références rituelles, initiatiques ou sacrées ; prénoms inventés présentés comme authentiques.',
    'Varie les communautés : privilégie celles qui sont le moins représentées dans la liste fournie.',
    'Signification : indique-la seulement si tu en es certain et qu’elle est documentée ; sinon mets null. Ne fabrique jamais de signification.',
    'La personnalité, le ton et les compétences découlent UNIQUEMENT du métier de l’agent, jamais de l’origine culturelle du prénom. Aucun stéréotype.',
    'Les exemples sont de courts échanges WhatsApp illustratifs (client puis agent), réalistes, sans chiffres inventés présentés comme des résultats.',
    'Écris en français, ton professionnel, chaleureux et précis.'
].join('\n');

function normalizePersona(p) {
    if (!p || typeof p !== 'object') return null;
    const list = (v, n, len) => (Array.isArray(v) ? v : []).map((x) => cleanLine(x, len)).filter(Boolean).slice(0, n);
    const per = p.personality && typeof p.personality === 'object' ? p.personality : {};
    return {
        label: cleanLine(p.first_name || p.firstName, 30),
        tagline: cleanLine(p.tagline, 90),
        description: cleanText(p.description, 600),
        personality: { tone: cleanLine(per.tone, 80), traits: list(per.traits, 5, 30), greeting: cleanText(per.greeting, 240), signature: cleanLine(per.signature, 60) },
        persona: {
            firstName: cleanLine(p.first_name || p.firstName, 30),
            community: COMMUNITIES.includes(p.community) ? p.community : cleanLine(p.community, 30) || null,
            meaning: p.meaning_certain === true && p.meaning ? cleanLine(p.meaning, 140) : null,
            originVerified: false,
            specialty: cleanLine(p.specialty, 80), role: cleanLine(p.role, 80), skills: list(p.skills, 6, 60)
        },
        examples: (Array.isArray(p.examples) ? p.examples : []).slice(0, 3).map((e) => ({ client: cleanText(e && e.client, 220), agent: cleanText(e && e.agent, 420) })).filter((e) => e.client && e.agent),
        motion: MOTIONS.includes(p.motion) ? p.motion : null
    };
}

/**
 * Propose des personas pour plusieurs agents en un seul appel IA ; renvoie Map(key -> persona valide).
 * items : [{ key, kind, functional, role, capabilities }]
 */
async function propose(items, { avoid = [] } = {}) {
    const used = await usedFirstNames();
    for (const a of avoid) used.add(nameKey(a));
    const counts = await communityCounts().catch(() => ({}));
    const result = new Map();
    let pending = items.slice();
    for (let round = 0; round < 2 && pending.length; round++) {
        const user = [
            `Conçois l’identité de ${pending.length} agent(s). Chaque prénom doit être différent des autres et des prénoms déjà portés.`,
            `Prénoms déjà portés : ${[...used].slice(0, 300).join(', ') || 'aucun'}.`,
            `Communautés déjà représentées : ${Object.entries(counts).map(([k, v]) => `${k} ×${v}`).join(', ') || 'aucune'}.`,
            'Agents :',
            ...pending.map((i) => `- key="${i.key}" | métier : ${i.functional} | mission : ${i.role}${i.capabilities && i.capabilities.length ? ` | capacités : ${i.capabilities.join(', ')}` : ''}`),
            'Format : { "items": [ { "key", "first_name", "community", "meaning" (ou null), "meaning_certain" (booléen), "specialty" (3 à 6 mots), "role" (intitulé de poste court), "skills" [4 à 6 compétences], "tagline" (une phrase), "description" (2 phrases), "personality": { "tone", "traits" [3 à 5], "greeting" (premier message WhatsApp), "signature" }, "motion" ("calme" | "vif" | "precis"), "examples": [ { "client", "agent" } ×2 ] } ] }'
        ].join('\n');
        const { data } = await ai.structured({ purpose: 'persona', system: SYSTEM, user, temperature: 0.9, check: (d) => Array.isArray(d.items) });
        const failed = [];
        for (const it of pending) {
            const p = normalizePersona(data.items.find((x) => x && x.key === it.key));
            const why = p ? checkFirstName(p.label, used) : 'absent de la réponse';
            if (why) { failed.push(it); log.info(`Prénom refusé pour ${it.key}${p && p.label ? ` (« ${p.label} »)` : ''} : ${why}`); continue; }
            used.add(nameKey(p.label));
            if (p.persona.community) counts[p.persona.community] = (counts[p.persona.community] || 0) + 1;
            result.set(it.key, p);
        }
        pending = failed;
    }
    return result;
}
async function forAgent({ kind, functional, role, capabilities }, { avoid } = {}) {
    if (!ai.configured()) throw httpErr(503, 'L’IA n’est pas configurée.', 'ai_unconfigured');
    const res = await propose([{ key: 'agent', kind, functional: functional || registry.blueprint(kind).functional, role, capabilities }], { avoid });
    const p = res.get('agent');
    if (!p) throw httpErr(502, 'L’IA n’a pas trouvé de prénom disponible pour cet agent. Réessayez.', 'persona_failed');
    return p;
}
async function alternatives({ kind, functional, role, capabilities, count = 4 }) {
    const n = Math.max(2, Math.min(6, count));
    const res = await propose(Array.from({ length: n }, (_, i) => ({ key: `alt${i + 1}`, kind, functional, role, capabilities })));
    return [...res.values()];
}

// ---------- Visuels (sans IA, déterministes, enregistrés) ----------
async function existingAvatars() {
    const rows = await db.run(db.from('agents').select('avatar').limit(2000), 'persona.avatars');
    return (rows || []).map((r) => r.avatar).filter((a) => a && a.seed);
}
async function visualsFor(agent, { regenerate = false, existing } = {}) {
    const hints = kindHints(agent.kind);
    const seed = regenerate ? `${agent.id}:${Date.now().toString(36)}` : String(agent.id || agent.slug);
    const avatar = distinctSpec(seed, existing || await existingAvatars().catch(() => []), { palette: hints.palette, accessory: hints.accessory });
    const presentation = sceneFor({ ...agent, avatar }, { motion: (agent.presentation || {}).motion });
    return { avatar, presentation };
}
const avatarVersion = (a) => (a && a.seed ? hash(JSON.stringify(normalizeAvatar(a))).toString(36) : null);

// Ce qui est montré publiquement : jamais la communauté ni la signification non vérifiées.
function publicPersona(p) {
    if (!p || !p.firstName) return null;
    return {
        firstName: p.firstName, specialty: p.specialty || null, role: p.role || null, skills: p.skills || [],
        community: p.originVerified ? p.community || null : null, meaning: p.originVerified ? p.meaning || null : null
    };
}
function sanitizePersonaInput(b = {}, cur = {}) {
    const list = (v, n, len) => (Array.isArray(v) ? v : String(v || '').split('\n')).map((x) => cleanLine(x, len)).filter(Boolean).slice(0, n);
    return {
        ...cur,
        firstName: b.firstName !== undefined ? cleanLine(b.firstName, 30) : cur.firstName,
        community: b.community !== undefined ? cleanLine(b.community, 30) || null : cur.community || null,
        meaning: b.meaning !== undefined ? cleanLine(b.meaning, 140) || null : cur.meaning || null,
        originVerified: b.originVerified !== undefined ? !!b.originVerified : !!cur.originVerified,
        specialty: b.specialty !== undefined ? cleanLine(b.specialty, 80) : cur.specialty || null,
        role: b.role !== undefined ? cleanLine(b.role, 80) : cur.role || null,
        skills: b.skills !== undefined ? list(b.skills, 6, 60) : cur.skills || []
    };
}

module.exports = {
    COMMUNITIES, checkFirstName, usedFirstNames, propose, forAgent, alternatives, visualsFor, existingAvatars,
    avatarVersion, publicPersona, sanitizePersonaInput, normalizeAvatar, normalizeScene
};
