'use strict';

/**
 * Curation de la marketplace par l'IA de KEWA : elle analyse le catalogue réel, repère les besoins non couverts et
 * prépare des agents complets (mission, compétences, outils, consignes, persona, avatar, mise en scène, exemples).
 * Les propositions restent au statut « proposed » : seule une personne habilitée peut les publier.
 * L'IA ne choisit que parmi les outils et permissions existants ; elle ne peut rien publier, supprimer ni élargir.
 */
const db = require('../core/db');
const ai = require('../ai/freemodel');
const registry = require('./registry');
const persona = require('./persona');
const catalog = require('../marketplace/catalog');
const { CATEGORIES } = require('../identity/vocabulary');
const { log, httpErr, nameKey, cleanLine, cleanText, nowIso, keyedLock } = require('../core/util');

const lock = keyedLock();
let running = false;

const SYSTEM = [
    'Tu es l’IA de curation de KEWA, plateforme gabonaise d’agents IA utilisés sur WhatsApp par des commerces, des services et des communautés.',
    'Tu analyses le catalogue existant et proposes de nouveaux agents réellement utiles, chacun avec une fonction distincte de tous les agents existants.',
    'Tu n’utilises que les plans et outils fournis. Pas de fonctionnalité qui n’existe pas (pas d’appels vocaux, pas de paiement en ligne, pas d’accès à des systèmes externes).',
    'Tu justifies chaque proposition par le besoin qu’elle couvre (rationale), sans chiffres inventés.',
    'Les consignes (instructions) sont précises, opérationnelles et prudentes : ne jamais inventer un prix ou une disponibilité, passer la main en cas de doute.'
].join('\n');

function existingSummary(rows) {
    return rows.map((a) => `- ${a.name} | plan ${a.kind} | catégorie ${a.category_key || '—'} | ${(a.persona && a.persona.specialty) || registry.blueprint(a.kind).functional} | ${cleanLine(a.mission || a.description, 140)}`).join('\n');
}

async function proposeAgents({ count = 2, focus = '', actorId = null } = {}) {
    if (!ai.configured()) throw httpErr(503, 'L’IA n’est pas configurée.', 'ai_unconfigured');
    if (running) throw httpErr(409, 'Une analyse de l’IA est déjà en cours. Patientez quelques instants.', 'busy');
    return lock('curator', async () => {
        running = true;
        try {
            const n = Math.max(1, Math.min(4, parseInt(count, 10) || 2));
            const rows = (await db.run(db.from('agents').select('name,kind,category_key,mission,description,persona,publication_status').or('owner_id.is.null,publication_status.eq.published').limit(400), 'curator.catalog')) || [];
            const kinds = Object.entries(registry.BLUEPRINTS).map(([k, b]) => `${k} : ${b.functional} — ${b.role}${b.groups ? ' (groupes)' : ''}`).join('\n');
            const tools = Object.entries(registry.TOOLS).map(([k, t]) => `${k} : ${t.functional}`).join('\n');
            const cats = Object.entries(CATEGORIES).map(([k, c]) => `${k} : ${c.functional}`).join('\n');
            const { data, model } = await ai.structured({
                purpose: 'curator', system: SYSTEM, temperature: 0.8, check: (d) => Array.isArray(d.agents),
                user: [
                    `Catalogue actuel (${rows.length} agents, propositions en attente comprises) :`, existingSummary(rows) || '(vide)',
                    'Plans disponibles :', kinds, 'Outils disponibles :', tools, 'Catégories :', cats,
                    focus ? `Orientation demandée par l’administration : ${cleanText(focus, 400)}` : 'Choisis librement les besoins les plus utiles non couverts.',
                    `Propose ${n} nouvel(s) agent(s). Format : { "agents": [ { "kind", "category", "functional" (appellation métier), "mission", "description" (2-3 phrases), "capabilities" [4-6], "tools" [clés], "groups" (booléen), "instructions", "limitations" [2-4], "forbidden" [0-4], "rationale" (besoin couvert) } ] }`
                ].join('\n')
            });
            const taken = new Set(rows.flatMap((a) => [nameKey((a.persona && a.persona.specialty) || ''), nameKey(a.mission || '')]).filter(Boolean));
            const concepts = [];
            for (const c of data.agents.slice(0, n)) {
                const kind = registry.BLUEPRINTS[c && c.kind] ? c.kind : 'custom';
                const functional = cleanLine(c && c.functional, 80);
                const mission = cleanText(c && c.mission, 600);
                if (!functional || !mission || taken.has(nameKey(functional)) || taken.has(nameKey(mission))) continue;
                taken.add(nameKey(functional));
                concepts.push({ ...c, kind, functional, mission });
            }
            if (!concepts.length) throw httpErr(502, 'L’IA n’a proposé aucun agent distinct du catalogue. Précisez une orientation et réessayez.', 'no_proposal');
            const personas = await persona.propose(concepts.map((c, i) => ({ key: `p${i}`, kind: c.kind, functional: c.functional, role: c.mission, capabilities: c.capabilities })));
            const created = [];
            const existing = await persona.existingAvatars().catch(() => []);
            for (const [i, c] of concepts.entries()) {
                const p = personas.get(`p${i}`);
                if (!p) continue;
                const bp = registry.blueprint(c.kind);
                const clean = catalog.sanitizeAgentInput({
                    name: p.label, tagline: p.tagline, description: cleanText(c.description, 800) || p.description, mission: c.mission, kind: c.kind,
                    category: CATEGORIES[c.category] ? c.category : bp.category, personality: { ...p.personality, style: 'équilibré' },
                    capabilities: c.capabilities, tools: (Array.isArray(c.tools) ? c.tools : []).filter((t) => registry.TOOLS[t]).length ? c.tools : bp.tools,
                    groups: !!(c.groups || bp.groups), instructions: cleanText(c.instructions, 6000) || bp.instructions,
                    limits: { dailyReplies: 300, notes: c.limitations, forbidden: c.forbidden }
                }, { kindFallback: c.kind });
                const row = {
                    ...clean, slug: await catalog.slugFor(p.label), owner_id: null, kind: c.kind, visibility: 'private', publication_status: 'proposed',
                    config_schema: bp.config || [], knowledge_hint: bp.knowledgeHint || null, icon: { glyph: (CATEGORIES[clean.category_key] || {}).icon || 'spark', palette: 'foret' },
                    version: '1.0.0', origin: 'ai', persona: { ...p.persona, source: 'ai', generatedAt: nowIso() }, examples: p.examples,
                    proposal: { rationale: cleanText(c.rationale, 600), focus: focus ? cleanText(focus, 400) : null, requestedBy: actorId, at: nowIso(), model: model || null }
                };
                Object.assign(row, await persona.visualsFor({ ...row, id: row.slug }, { existing }));
                if (p.motion) row.presentation = persona.normalizeScene({ ...row.presentation, motion: p.motion });
                existing.push(row.avatar);
                const a = await db.run(db.from('agents').insert(row).select().single(), 'curator.insert');
                await catalog.addVersion(a, 'Proposition de l’IA de KEWA.', null);
                created.push(a);
            }
            catalog.invalidate();
            log.info(`IA de KEWA : ${created.length} proposition(s) d’agent préparée(s).`);
            return created;
        } finally { running = false; }
    });
}

module.exports = { proposeAgents, isRunning: () => running };
