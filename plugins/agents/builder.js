'use strict';

/**
 * Assistant de conception : l'IA comprend une demande en langage naturel, choisit le plan fonctionnel adapté,
 * propose une configuration complète (mission, personnalité, outils, limites, champs), une identité gabonaise,
 * puis aide à améliorer une configuration existante. Rien n'est enregistré sans validation de l'utilisateur.
 */
const ai = require('../ai/freemodel');
const identity = require('../identity/engine');
const registry = require('./registry');
const { CATEGORIES } = require('../identity/vocabulary');
const { cleanText, cleanLine, httpErr } = require('../core/util');

const TOOL_LIST = Object.entries(registry.TOOLS).map(([k, t]) => `${k} : ${t.role}`).join('\n');
const KIND_LIST = Object.entries(registry.BLUEPRINTS).filter(([k]) => k !== 'custom').map(([k, b]) => `${k} : ${b.functional} — ${b.role}`).join('\n');
const CAT_LIST = Object.entries(CATEGORIES).map(([k, c]) => `${k} : ${c.functional}`).join('\n');

const SYSTEM = [
    'Tu es l’architecte d’agents de KEWA, une marketplace d’agents IA pour WhatsApp au Gabon.',
    'Tu transformes un besoin exprimé simplement en une configuration d’agent cohérente, réaliste et sûre.',
    'Contraintes :',
    '- Un agent agit uniquement via les outils listés ; n’invente pas d’outil.',
    '- Les agents ne contactent jamais en premier des numéros qui n’ont pas écrit (règles WhatsApp).',
    '- Les consignes doivent être concrètes, en français, à la deuxième personne (« Tu… »).',
    '- Les limites protègent le client et le propriétaire (pas de conseils médicaux/juridiques engageants, pas de paiement par l’agent…).',
    'Plans fonctionnels existants :', KIND_LIST,
    'Outils disponibles :', TOOL_LIST,
    'Catégories :', CAT_LIST
].join('\n');

function normalizeDraft(d) {
    const kind = registry.BLUEPRINTS[d.kind] ? d.kind : 'custom';
    const toolsSel = [...new Set((Array.isArray(d.tools) ? d.tools : []).filter((t) => registry.TOOLS[t]))];
    const p = d.personality || {};
    return {
        kind,
        category: CATEGORIES[d.category] ? d.category : (registry.blueprint(kind).category || 'operations'),
        functional: cleanLine(d.functional || registry.blueprint(kind).functional, 60),
        mission: cleanText(d.mission, 600),
        description: cleanText(d.description, 800),
        capabilities: (Array.isArray(d.capabilities) ? d.capabilities : []).map((c) => cleanLine(c, 120)).filter(Boolean).slice(0, 8),
        tools: toolsSel,
        groups: !!d.groups,
        personality: { tone: cleanLine(p.tone, 80), traits: (Array.isArray(p.traits) ? p.traits : []).map((t) => cleanLine(t, 30)).filter(Boolean).slice(0, 5), greeting: cleanText(p.greeting, 300), style: ['court', 'détaillé', 'équilibré'].includes(p.style) ? p.style : 'équilibré' },
        instructions: cleanText(d.instructions, 4000),
        limits: { dailyReplies: 300, forbidden: (Array.isArray(d.forbidden) ? d.forbidden : []).map((x) => cleanLine(x, 160)).filter(Boolean).slice(0, 10), notes: (Array.isArray(d.limitations) ? d.limitations : []).map((x) => cleanLine(x, 160)).filter(Boolean).slice(0, 6) },
        params: { temperature: Math.min(1.2, Math.max(0, Number(d.temperature) || 0.6)), maxReplyChars: Math.min(2000, Math.max(200, parseInt(d.max_reply_chars, 10) || 700)), replyMode: 'always' },
        extraFields: (Array.isArray(d.extra_fields) ? d.extra_fields : []).filter((f) => f && /^[a-z][a-z0-9_]{1,30}$/.test(String(f.key || '')) && ['text', 'textarea', 'number', 'toggle', 'list'].includes(f.type)).slice(0, 6).map((f) => ({ key: f.key, label: cleanLine(f.label, 80), type: f.type, hint: cleanLine(f.hint, 160) })),
        knowledgeIdeas: (Array.isArray(d.knowledge_ideas) ? d.knowledge_ideas : []).map((x) => cleanLine(x, 120)).filter(Boolean).slice(0, 8),
        questions: (Array.isArray(d.questions) ? d.questions : []).map((x) => cleanLine(x, 200)).filter(Boolean).slice(0, 5)
    };
}

// Besoin en langage naturel -> configuration complète + identité.
async function design(request, { answers } = {}) {
    const need = cleanText(request, 2000);
    if (need.length < 10) throw httpErr(400, 'Décrivez votre besoin en une ou deux phrases.', 'validation');
    const { data } = await ai.structured({
        purpose: 'design', system: SYSTEM, temperature: 0.5, check: (d) => d && typeof d === 'object' && d.mission,
        user: [
            `Besoin de l’utilisateur : « ${need} »`,
            answers ? `Précisions apportées : ${cleanText(answers, 1500)}` : '',
            'Produis la configuration de l’agent au format :',
            '{ "kind": "plan le plus proche ou custom", "category": "clé de catégorie", "functional": "appellation fonctionnelle courte",',
            '  "mission": "…", "description": "2-3 phrases pour la fiche marketplace", "capabilities": ["…"], "tools": ["clés d’outils"], "groups": false,',
            '  "personality": { "tone": "…", "traits": ["…"], "greeting": "premier message", "style": "court|équilibré|détaillé" },',
            '  "instructions": "consignes précises", "forbidden": ["sujets interdits"], "limitations": ["limites à afficher"],',
            '  "temperature": 0.5, "max_reply_chars": 700, "extra_fields": [{ "key": "snake_case", "label": "…", "type": "text|textarea|number|toggle|list", "hint": "…" }],',
            '  "knowledge_ideas": ["connaissances à ajouter"], "questions": ["informations manquantes à demander à l’utilisateur"] }'
        ].filter(Boolean).join('\n')
    });
    const draft = normalizeDraft(data);
    let ident = null;
    try { ident = await identity.agentIdentity({ functional: draft.functional, role: draft.mission, context: `capacités : ${draft.capabilities.join(', ')}` }); }
    catch (e) { ident = null; }
    return { draft, identity: ident };
}

// Analyse d'une configuration existante : manques, risques, améliorations, correctifs proposés.
async function improve(agent) {
    const summary = JSON.stringify({
        name: agent.name, kind: agent.kind, mission: agent.mission, description: agent.description, capabilities: agent.capabilities,
        tools: agent.tools, personality: agent.personality, instructions: agent.instructions, limits: agent.limits, params: agent.params
    }).slice(0, 9000);
    const { data } = await ai.structured({
        purpose: 'improve', system: SYSTEM, temperature: 0.3, check: (d) => Array.isArray(d.findings),
        user: [
            'Analyse cette configuration d’agent et propose des améliorations concrètes.',
            summary,
            'Format : { "score": 0-100, "findings": [ { "level": "manque|risque|amélioration", "title": "…", "detail": "…" } ],',
            '  "patch": { "mission"?: "…", "instructions"?: "…", "capabilities"?: ["…"], "tools"?: ["…"], "forbidden"?: ["…"], "greeting"?: "…" } }',
            'Le patch ne contient que les champs à modifier ; les outils doivent appartenir à la liste fournie.'
        ].join('\n')
    });
    const patch = data.patch && typeof data.patch === 'object' ? data.patch : {};
    return {
        score: Math.max(0, Math.min(100, parseInt(data.score, 10) || 0)),
        findings: data.findings.slice(0, 10).map((f) => ({ level: ['manque', 'risque', 'amélioration'].includes(f.level) ? f.level : 'amélioration', title: cleanLine(f.title, 120), detail: cleanText(f.detail, 400) })),
        patch: {
            ...(patch.mission ? { mission: cleanText(patch.mission, 600) } : {}),
            ...(patch.instructions ? { instructions: cleanText(patch.instructions, 4000) } : {}),
            ...(Array.isArray(patch.capabilities) ? { capabilities: patch.capabilities.map((c) => cleanLine(c, 120)).filter(Boolean).slice(0, 8) } : {}),
            ...(Array.isArray(patch.tools) ? { tools: patch.tools.filter((t) => registry.TOOLS[t]) } : {}),
            ...(Array.isArray(patch.forbidden) ? { forbidden: patch.forbidden.map((c) => cleanLine(c, 160)).filter(Boolean).slice(0, 10) } : {}),
            ...(patch.greeting ? { greeting: cleanText(patch.greeting, 300) } : {})
        }
    };
}

// Conversation de conception en direct (réponse diffusée au fil de l'eau).
async function coachStream({ question, draft, signal, onDelta }) {
    const { model } = await ai.resolveModel(null);
    return ai.chatStream({
        model, signal, onDelta, temperature: 0.6,
        messages: [
            { role: 'system', content: `${SYSTEM}\nTu conseilles l’utilisateur pendant la conception de son agent : réponses courtes, concrètes, en français, avec des exemples adaptés au Gabon quand c’est utile. Pas de Markdown lourd.` },
            { role: 'user', content: `Configuration actuelle : ${JSON.stringify(draft || {}).slice(0, 6000)}\n\nQuestion : ${cleanText(question, 1500)}` }
        ]
    });
}

// Connaissances suggérées à partir de la description de l'activité (brouillons à valider).
async function draftKnowledge({ business, about, kind, count = 6 }) {
    const { data } = await ai.structured({
        purpose: 'knowledge', system: SYSTEM, temperature: 0.4, check: (d) => Array.isArray(d.items),
        user: [
            `Activité : ${cleanLine(business, 120)}. ${cleanText(about, 1200)}`,
            `Type d’agent : ${registry.blueprint(kind).functional}.`,
            `Propose ${Math.min(10, count)} fiches de connaissances À COMPLÉTER par le propriétaire (questions fréquentes, règles, informations pratiques).`,
            'N’invente aucun prix ni aucune donnée chiffrée : mets « à compléter » à la place.',
            'Format : { "items": [ { "kind": "faq|policy|service|product|note", "title": "…", "content": "…" } ] }'
        ].join('\n')
    });
    return data.items.slice(0, 10).map((i) => ({ kind: ['faq', 'policy', 'service', 'product', 'note'].includes(i.kind) ? i.kind : 'faq', title: cleanLine(i.title, 160), content: cleanText(i.content, 1500) })).filter((i) => i.title);
}

// Recommandations à partir de l'activité réelle (aucun chiffre inventé : on fournit les données mesurées).
async function insights(facts) {
    const { data } = await ai.structured({
        purpose: 'insights', system: 'Tu es l’analyste de KEWA. Tu proposes des améliorations concrètes à partir de données réelles. Tu ne cites que les chiffres fournis.', temperature: 0.3,
        check: (d) => Array.isArray(d.recommendations),
        user: `Données mesurées (14 derniers jours) : ${JSON.stringify(facts).slice(0, 7000)}\nFormat : { "recommendations": [ { "title": "…", "detail": "…", "action": "agents|connections|knowledge|studio|marketplace|none", "target": "id d’installation ou vide" } ] } — 4 recommandations maximum, chacune justifiée par les données.`
    });
    return data.recommendations.slice(0, 4).map((r) => ({ title: cleanLine(r.title, 120), detail: cleanText(r.detail, 400), action: ['agents', 'connections', 'knowledge', 'studio', 'marketplace', 'none'].includes(r.action) ? r.action : 'none', target: /^[0-9a-f-]{36}$/.test(String(r.target || '')) ? r.target : null }));
}

module.exports = { design, improve, coachStream, draftKnowledge, insights, normalizeDraft };
