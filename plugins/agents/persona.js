'use strict';

/**
 * Identité des agents : nom de marque « KEWA + mot anglais court » (KEWA Scout, KEWA Pulse…), spécialité, rôle,
 * compétences, style de communication, exemples illustratifs, avatar procédural et mise en scène.
 * - Le mot est choisi dans un vocabulaire de marque contrôlé, en accord avec la mission de l'agent ; il est unique
 *   sur toute la plateforme et vérifié côté serveur (jamais de prénom humain, jamais « Agent 1 » ni « Assistant IA »).
 * - L'IA rédige la présentation (accroche, description, ton, exemples) mais ne choisit le nom que parmi les mots
 *   libres qui lui sont proposés ; sans IA, une fiche complète est produite à partir du métier de l'agent.
 * - Le nom et l'avatar sont enregistrés une fois avec l'agent : ils restent identiques d'une page et d'un
 *   redémarrage à l'autre.
 */
const db = require('../core/db');
const ai = require('../ai/freemodel');
const registry = require('./registry');
const { log, httpErr, nameKey, cleanLine, cleanText } = require('../core/util');
const { distinctSpec, normalize: normalizeAvatar, hash } = require('../../public/js/avatar.js');
const { sceneFor, kindHints, normalizeScene, MOTIONS } = require('../../public/js/scene.js');

const BRAND = 'KEWA';

// Vocabulaire de marque : mot -> missions auxquelles il correspond.
const WORDS = {
    Scout: ['prospect'], Reach: ['prospect'], Radar: ['prospect', 'analysis'], Quest: ['prospect'], Venture: ['prospect', 'sales'],
    Boost: ['sales'], Drive: ['sales'], Rally: ['sales'], Prime: ['sales'], Peak: ['sales'],
    Swift: ['orders'], Track: ['orders', 'requests'], Dash: ['orders'], Relay: ['orders', 'communication'],
    Pulse: ['relation'], Trust: ['relation'], Care: ['support', 'relation'], Haven: ['relation'], Bond: ['relation', 'followup'],
    Flow: ['automation'], Sync: ['automation'], Stream: ['automation'], Tempo: ['automation', 'agenda'], Bolt: ['automation'],
    Fix: ['support'], Pilot: ['support'], Sage: ['support'], Keen: ['support'],
    Echo: ['followup'], Thrive: ['followup'], Loop: ['followup'], Stride: ['followup'],
    Host: ['agenda'], Orbit: ['agenda', 'coordination'], Slot: ['agenda'], Clock: ['agenda'],
    Core: ['community'], Wave: ['community'], Unity: ['community'], Rise: ['community'],
    Guard: ['moderation'], Shield: ['moderation'], Sentry: ['moderation'], Watch: ['moderation'],
    Nexus: ['welcome', 'coordination'], Beacon: ['welcome'], Harbor: ['welcome'], Gate: ['welcome'],
    Ledger: ['requests'], Desk: ['requests'], Atlas: ['requests', 'coordination'],
    Spark: ['marketing'], Flare: ['marketing'], Glow: ['marketing'], Bloom: ['marketing'],
    Vision: ['analysis'], Focus: ['analysis'], Scope: ['analysis'], Lumen: ['analysis'],
    Link: ['communication'], Signal: ['communication'], Bridge: ['communication'], Voice: ['communication'],
    Nova: ['general'], Shift: ['general'], Craft: ['general'], Forge: ['general'], Summit: ['general'], Mint: ['general'], Pivot: ['general'], Vital: ['general']
};
const KIND_TAGS = {
    prospecting: ['prospect'], sales: ['sales'], orders: ['orders'], customer_service: ['relation'], autoreply: ['automation'],
    support: ['support'], followup: ['followup'], booking: ['agenda'], appointments: ['agenda'], group_manager: ['community'],
    moderator: ['moderation'], reception: ['welcome'], requests: ['requests'], custom: ['general']
};
// Noms des agents officiels : un par métier, fixés une fois pour toutes.
const OFFICIAL = {
    prospecting: 'Scout', sales: 'Boost', orders: 'Swift', customer_service: 'Pulse', autoreply: 'Flow', support: 'Care',
    followup: 'Echo', booking: 'Host', appointments: 'Orbit', group_manager: 'Core', moderator: 'Guard', reception: 'Nexus', requests: 'Track'
};
const BANNED = new Set(['agent', 'assistant', 'assistante', 'bot', 'robot', 'ai', 'ia', 'helper', 'kewa', 'test', 'demo', 'admin', 'whatsapp', 'gpt', 'claude', 'meta', 'support1']);

const fullName = (word) => `${BRAND} ${word}`;
const capitalize = (w) => (w ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : '');
// « KEWA Scout », « kewa scout », « Scout » -> « Scout » ; null si le format n'est pas respecté.
function codenameOf(name) {
    const s = String(name || '').trim().replace(/\s+/g, ' ');
    const m = /^(?:kewa\s+)?([A-Za-z]{3,10})$/i.exec(s);
    return m ? capitalize(m[1]) : null;
}
function checkCodename(word, used, { except } = {}) {
    const w = codenameOf(word);
    if (!w) return 'un seul mot anglais de 3 à 10 lettres est attendu (ex. Scout, Pulse, Flow)';
    if (BANNED.has(w.toLowerCase())) return 'mot générique réservé';
    if (/\d/.test(w)) return 'pas de chiffre dans le nom';
    if (used && used.has(nameKey(w)) && nameKey(w) !== nameKey(codenameOf(except) || '')) return 'nom déjà porté par un autre agent';
    return null;
}
async function usedCodenames() {
    const rows = await db.run(db.from('agents').select('name,persona').limit(5000), 'persona.used');
    const set = new Set();
    for (const r of rows || []) {
        const w = (r.persona && r.persona.codename) || codenameOf(r.name);
        if (w) set.add(nameKey(w));
    }
    return set;
}
// Mots libres adaptés à un métier (les plus pertinents d'abord), puis le reste du vocabulaire.
function candidatesFor(kind, used, n = 8, tags) {
    const want = tags || KIND_TAGS[kind] || ['general'];
    const free = Object.keys(WORDS).filter((w) => !used.has(nameKey(w)));
    const score = (w) => (WORDS[w].some((t) => want.includes(t)) ? 0 : WORDS[w].includes('general') ? 1 : 2);
    const off = OFFICIAL[kind];
    return free.sort((a, b) => score(a) - score(b) || (a === off ? -1 : b === off ? 1 : 0) || (hash(kind + a) - hash(kind + b))).slice(0, n);
}
function pickWord(kind, used, tags) {
    const off = OFFICIAL[kind];
    if (off && !used.has(nameKey(off))) return off;
    const c = candidatesFor(kind, used, 1, tags)[0];
    if (c) return c;
    // Vocabulaire épuisé : combinaison courte de deux mots de marque, toujours un seul mot de 10 lettres au plus.
    const short = Object.keys(WORDS).filter((w) => w.length <= 5);
    for (const a of short) for (const b of short) {
        const w = capitalize(a + b.toLowerCase());
        if (a !== b && w.length <= 10 && !used.has(nameKey(w))) return w;
    }
    throw httpErr(409, 'Plus aucun nom de marque disponible.', 'name_exhausted');
}

// ---------- Fiches par métier (sans IA) ----------
const PROFILES = {
    prospecting: { specialty: 'Prospection et qualification de leads', role: 'Chargé de prospection', tone: 'Direct, curieux et courtois', traits: ['Curieux', 'Méthodique', 'Persévérant'], style: 'Questions courtes, une à la fois ; récapitule le besoin avant de proposer une suite.', tagline: 'Repère vos prospects sérieux et prépare le terrain pour la vente.', greeting: 'Bonjour ! Pour bien vous orienter, quel est votre besoin principal ?', examples: [['Bonjour, je veux des infos sur vos offres.', 'Avec plaisir ! Pour vous proposer la bonne offre : c’est pour un usage personnel ou pour une entreprise ?'], ['Pour mon entreprise, on est 12.', 'Merci. Quel délai avez-vous pour démarrer ? Je transmets ensuite votre demande au bon interlocuteur.']] },
    sales: { specialty: 'Conseil produit et vente en ligne', role: 'Conseiller de vente', tone: 'Chaleureux, convaincant sans insister', traits: ['Enthousiaste', 'Attentif', 'Précis'], style: 'Présente deux ou trois options claires avec prix et disponibilité, puis propose de passer commande.', tagline: 'Conseille vos clients et transforme les questions en commandes.', greeting: 'Bonjour et bienvenue ! Que recherchez-vous aujourd’hui ?', examples: [['Vous avez des chaussures pointure 42 ?', 'Oui, voici les modèles disponibles en 42 dans votre catalogue. Lequel vous intéresse ?'], ['Le deuxième, livré quand ?', 'Je note le modèle et je vous indique le délai de livraison prévu pour votre quartier.']] },
    orders: { specialty: 'Prise et suivi des commandes', role: 'Responsable des commandes', tone: 'Rigoureux et rassurant', traits: ['Organisé', 'Fiable', 'Clair'], style: 'Vérifie chaque élément, récapitule la commande et demande une confirmation explicite.', tagline: 'Enregistre chaque commande sans oubli et tient vos clients informés.', greeting: 'Bonjour ! Je prends votre commande : quels articles souhaitez-vous ?', examples: [['2 pagnes wax et 1 sac.', 'C’est noté : 2 pagnes wax et 1 sac. À quelle adresse faut-il livrer ?'], ['Où en est ma commande ?', 'Donnez-moi votre numéro de commande et je vous indique son état.']] },
    customer_service: { specialty: 'Relation et service client', role: 'Conseiller relation client', tone: 'Empathique, patient et professionnel', traits: ['Bienveillant', 'Patient', 'Précis'], style: 'Reformule la demande, répond à partir de vos informations et passe la main à un humain si nécessaire.', tagline: 'Répond à vos clients avec attention, à toute heure.', greeting: 'Bonjour ! Comment puis-je vous aider aujourd’hui ?', examples: [['Je n’ai pas reçu ma facture.', 'Je suis désolé pour ce désagrément. J’ouvre une demande pour qu’elle vous soit renvoyée.'], ['Vous êtes ouverts le samedi ?', 'Voici nos horaires du samedi, tels qu’indiqués par l’entreprise.']] },
    autoreply: { specialty: 'Réponses automatiques et disponibilité', role: 'Répondeur intelligent', tone: 'Bref, poli et utile', traits: ['Réactif', 'Concis', 'Fiable'], style: 'Une réponse immédiate et courte, adaptée à l’heure, avec le délai de retour attendu.', tagline: 'Aucun message sans réponse, même en dehors de vos horaires.', greeting: 'Bonjour ! Votre message est bien reçu.', examples: [['Vous êtes là ?', 'Bonjour ! Nous sommes fermés pour le moment ; nous vous répondons dès l’ouverture.'], ['Quel est votre numéro de téléphone ?', 'Voici le contact indiqué par l’entreprise.']] },
    support: { specialty: 'Diagnostic et assistance technique', role: 'Technicien support', tone: 'Calme, pédagogue et méthodique', traits: ['Pédagogue', 'Méthodique', 'Patient'], style: 'Avance étape par étape, vérifie chaque résultat et ouvre un ticket si le problème persiste.', tagline: 'Résout les problèmes pas à pas, avec votre documentation.', greeting: 'Bonjour ! Décrivez-moi le problème rencontré, je vous guide.', examples: [['Mon appareil ne s’allume plus.', 'Commençons simplement : le voyant de charge s’allume-t-il quand il est branché ?'], ['Toujours rien.', 'J’ouvre un ticket avec ces informations pour qu’un technicien vous recontacte.']] },
    followup: { specialty: 'Suivi et fidélisation des clients', role: 'Chargé de suivi client', tone: 'Attentionné et régulier', traits: ['Attentionné', 'Organisé', 'Constant'], style: 'Prend des nouvelles au bon moment, note chaque échange et relance sans insister.', tagline: 'Garde le lien avec vos clients après chaque achat.', greeting: 'Bonjour ! Je reviens vers vous pour savoir si tout s’est bien passé.', examples: [['Oui, tout va bien merci.', 'Ravi de l’apprendre ! N’hésitez pas si vous avez besoin de quoi que ce soit.'], ['Rappelez-moi la semaine prochaine.', 'C’est noté, je vous recontacte la semaine prochaine.']] },
    booking: { specialty: 'Réservations et gestion des capacités', role: 'Responsable des réservations', tone: 'Accueillant et efficace', traits: ['Accueillant', 'Organisé', 'Précis'], style: 'Propose les créneaux réellement libres, confirme la réservation et rappelle les détails utiles.', tagline: 'Remplit vos créneaux sans double réservation.', greeting: 'Bonjour ! Pour quelle date souhaitez-vous réserver ?', examples: [['Une table pour 4 samedi soir.', 'Je regarde les créneaux libres samedi soir pour 4 personnes.'], ['20 h, c’est possible ?', 'Le créneau de 20 h est disponible : je le réserve à quel nom ?']] },
    appointments: { specialty: 'Prise et gestion des rendez-vous', role: 'Coordinateur d’agenda', tone: 'Clair, ponctuel et courtois', traits: ['Ponctuel', 'Clair', 'Serviable'], style: 'Demande la prestation, propose des horaires libres et confirme le rendez-vous en une phrase.', tagline: 'Organise vos rendez-vous et garde votre agenda à jour.', greeting: 'Bonjour ! Quelle prestation souhaitez-vous réserver ?', examples: [['Une coupe mardi.', 'Voici les horaires libres mardi pour une coupe. Lequel vous convient ?'], ['Je dois annuler.', 'Pas de souci, j’annule votre rendez-vous. Souhaitez-vous en fixer un autre ?']] },
    group_manager: { specialty: 'Animation et gestion de groupes', role: 'Animateur de communauté', tone: 'Convivial et structuré', traits: ['Convivial', 'Fédérateur', 'Clair'], style: 'Accueille chaque membre, rappelle les règles avec bienveillance et répond quand on le mentionne.', tagline: 'Fait vivre vos groupes WhatsApp et accueille chaque membre.', greeting: 'Bienvenue dans le groupe ! Voici les règles à connaître.', examples: [['@KEWA Core quelle est la date de la réunion ?', 'La prochaine réunion est indiquée dans l’annonce épinglée par l’administrateur.'], ['Nouveau membre ajouté', 'Bienvenue ! Présentez-vous en quelques mots et pensez à lire les règles du groupe.']] },
    moderator: { specialty: 'Modération et sécurité des groupes', role: 'Modérateur', tone: 'Ferme, juste et courtois', traits: ['Vigilant', 'Juste', 'Constant'], style: 'Avertit d’abord avec clarté, applique les règles du groupe de façon progressive et explique chaque décision.', tagline: 'Protège vos groupes des liens indésirables et des abus.', greeting: 'Bonjour à tous, je veille au respect des règles du groupe.', examples: [['(lien interdit publié)', 'Les liens externes ne sont pas autorisés ici. Premier avertissement.'], ['Pourquoi mon message a disparu ?', 'Il contenait un mot interdit par les règles du groupe.']] },
    reception: { specialty: 'Accueil et orientation des visiteurs', role: 'Chargé d’accueil', tone: 'Chaleureux et clair', traits: ['Accueillant', 'Clair', 'Serviable'], style: 'Accueille, identifie la demande en une ou deux questions et oriente vers le bon service.', tagline: 'Accueille chaque visiteur et l’oriente vers la bonne personne.', greeting: 'Bonjour et bienvenue ! Que puis-je faire pour vous ?', examples: [['Je voudrais parler au service comptable.', 'Bien sûr. Est-ce au sujet d’une facture ou d’un paiement ?'], ['Une facture.', 'Je transmets votre demande au service comptable, qui vous répondra ici.']] },
    requests: { specialty: 'Collecte et suivi des demandes', role: 'Gestionnaire des demandes', tone: 'Structuré et rassurant', traits: ['Structuré', 'Fiable', 'Précis'], style: 'Pose les questions du formulaire une à une, attribue un numéro et indique le suivi.', tagline: 'Recueille vos demandes de devis et d’intervention sans rien oublier.', greeting: 'Bonjour ! Je vais enregistrer votre demande en quelques questions.', examples: [['Je veux un devis pour une peinture.', 'Très bien. Quelle surface faut-il peindre, en m² ?'], ['Où en est ma demande ?', 'Indiquez-moi son numéro et je vous donne son statut.']] },
    custom: { specialty: 'Mission sur mesure', role: 'Agent spécialisé', tone: 'Professionnel et clair', traits: ['Fiable', 'Clair', 'Serviable'], style: 'Réponses courtes et précises, fondées sur les informations fournies par l’entreprise.', tagline: 'Un agent conçu pour votre mission.', greeting: 'Bonjour ! Comment puis-je vous aider ?', examples: [] }
};
// Fiche complète sans IA, cohérente avec le métier.
function profileFor(kind, word, { role } = {}) {
    const bp = registry.blueprint(kind);
    const pr = PROFILES[kind] || PROFILES.custom;
    const name = fullName(word);
    return {
        label: name,
        tagline: pr.tagline,
        description: cleanText(`${name} est l’agent KEWA dédié à : ${(role || bp.role || '').replace(/\.$/, '')}. ${pr.style}`, 600),
        personality: { tone: pr.tone, traits: pr.traits.slice(), greeting: pr.greeting, signature: `— ${name}` },
        persona: { codename: word, specialty: pr.specialty, role: pr.role, skills: (bp.capabilities || []).slice(0, 6).map((s) => cleanLine(s, 60)), style: pr.style },
        examples: pr.examples.map(([client, agent]) => ({ client, agent })),
        motion: null
    };
}

const SYSTEM = [
    'Tu es le directeur de création de KEWA, plateforme gabonaise d’agents IA pour WhatsApp.',
    'Chaque agent porte un nom de marque au format « KEWA + mot anglais court » (KEWA Scout, KEWA Pulse, KEWA Flow…).',
    'Tu choisis le mot UNIQUEMENT parmi les mots proposés pour chaque agent, celui qui correspond le mieux à sa mission. Jamais de prénom humain.',
    'Tu rédiges ensuite sa présentation : la personnalité, le ton et les compétences découlent uniquement de son métier.',
    'Les exemples sont de courts échanges WhatsApp illustratifs (client puis agent), réalistes, sans chiffres inventés présentés comme des résultats.',
    'Écris en français, ton professionnel, chaleureux et précis. Pas d’emoji.'
].join('\n');

function normalizePersona(p, fallbackWord) {
    if (!p || typeof p !== 'object') return null;
    const list = (v, n, len) => (Array.isArray(v) ? v : []).map((x) => cleanLine(x, len)).filter(Boolean).slice(0, n);
    const per = p.personality && typeof p.personality === 'object' ? p.personality : {};
    const word = codenameOf(p.codename || p.word || p.name) || fallbackWord;
    if (!word) return null;
    const name = fullName(word);
    return {
        label: name,
        tagline: cleanLine(p.tagline, 90),
        description: cleanText(p.description, 600),
        personality: { tone: cleanLine(per.tone, 80), traits: list(per.traits, 5, 30), greeting: cleanText(per.greeting, 240), signature: cleanLine(per.signature, 60) || `— ${name}` },
        persona: { codename: word, specialty: cleanLine(p.specialty, 80), role: cleanLine(p.role, 80), skills: list(p.skills, 6, 60), style: cleanLine(p.style, 200) },
        examples: (Array.isArray(p.examples) ? p.examples : []).slice(0, 3).map((e) => ({ client: cleanText(e && e.client, 220), agent: cleanText(e && e.agent, 420) })).filter((e) => e.client && e.agent),
        motion: MOTIONS.includes(p.motion) ? p.motion : null
    };
}
// Complète une proposition IA incomplète avec la fiche du métier.
function complete(p, kind, role) {
    const base = profileFor(kind, p.persona.codename, { role });
    return {
        ...p,
        tagline: p.tagline || base.tagline, description: p.description || base.description,
        personality: { tone: p.personality.tone || base.personality.tone, traits: p.personality.traits.length ? p.personality.traits : base.personality.traits, greeting: p.personality.greeting || base.personality.greeting, signature: p.personality.signature || base.personality.signature },
        persona: { ...base.persona, ...Object.fromEntries(Object.entries(p.persona).filter(([, v]) => (Array.isArray(v) ? v.length : v))) },
        examples: p.examples.length ? p.examples : base.examples
    };
}

/**
 * Identités pour plusieurs agents ; renvoie Map(key -> identité valide).
 * items : [{ key, kind, functional, role, capabilities, word? }] — `word` impose le nom (agents officiels).
 * Sans IA (ou si l'IA échoue), chaque agent reçoit une fiche complète issue de son métier.
 */
async function propose(items, { avoid = [], useAi = true } = {}) {
    const used = await usedCodenames();
    for (const a of avoid) { const w = codenameOf(a); if (w) used.add(nameKey(w)); }
    const result = new Map();
    const options = new Map();
    for (const it of items) if (it.word) { used.add(nameKey(it.word)); options.set(it.key, [it.word]); }
    for (const it of items) if (!it.word) options.set(it.key, candidatesFor(it.kind, used, 6));
    if (useAi && ai.configured()) {
        try {
            const user = [
                `Conçois l’identité de ${items.length} agent(s). Pour chacun, choisis un mot dans sa liste ; deux agents ne peuvent pas recevoir le même mot.`,
                'Agents :',
                ...items.map((i) => `- key="${i.key}" | métier : ${i.functional || registry.blueprint(i.kind).functional} | mission : ${i.role}${i.capabilities && i.capabilities.length ? ` | capacités : ${i.capabilities.join(', ')}` : ''} | mots possibles : ${options.get(i.key).join(', ')}`),
                'Format : { "items": [ { "key", "codename" (un mot de la liste), "specialty" (3 à 6 mots), "role" (intitulé de poste court), "skills" [4 à 6 compétences], "style" (style de communication, une phrase), "tagline" (une phrase), "description" (2 phrases), "personality": { "tone", "traits" [3 à 5], "greeting" (premier message WhatsApp), "signature" }, "motion" ("calme" | "vif" | "precis"), "examples": [ { "client", "agent" } ×2 ] } ] }'
            ].join('\n');
            const { data } = await ai.structured({ purpose: 'persona', system: SYSTEM, user, temperature: 0.7, check: (d) => Array.isArray(d.items) });
            const taken = new Set();
            for (const it of items) {
                const raw = data.items.find((x) => x && x.key === it.key);
                const opts = options.get(it.key);
                let word = raw ? codenameOf(raw.codename) : null;
                if (!word || !opts.includes(word) || taken.has(word)) word = opts.find((w) => !taken.has(w));
                if (!word) continue;
                const p = normalizePersona({ ...(raw || {}), codename: word });
                if (!p) continue;
                taken.add(word);
                result.set(it.key, complete(p, it.kind, it.role));
            }
        } catch (e) { log.warn('Identités IA indisponibles, fiches métier utilisées :', e.message); }
    }
    const taken = new Set([...result.values()].map((p) => p.persona.codename));
    for (const it of items) {
        if (result.has(it.key)) continue;
        const word = options.get(it.key).find((w) => !taken.has(w)) || pickWord(it.kind, new Set([...used, ...[...taken].map(nameKey)]));
        taken.add(word);
        result.set(it.key, profileFor(it.kind, word, { role: it.role }));
    }
    return result;
}
async function forAgent({ kind, functional, role, capabilities }, { avoid } = {}) {
    const res = await propose([{ key: 'agent', kind, functional: functional || registry.blueprint(kind).functional, role, capabilities }], { avoid });
    const p = res.get('agent');
    if (!p) throw httpErr(502, 'Aucun nom disponible pour cet agent. Réessayez.', 'persona_failed');
    return p;
}
// Plusieurs noms différents pour un même agent (choix dans l'atelier).
async function alternatives({ kind, functional, role, capabilities, count = 4 }) {
    const n = Math.max(2, Math.min(6, count));
    const used = await usedCodenames();
    const words = candidatesFor(kind, used, n);
    const res = await propose(words.map((w, i) => ({ key: `alt${i + 1}`, kind, functional, role, capabilities, word: w })), { useAi: ai.configured() });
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

// Ce qui est montré publiquement.
function publicPersona(p) {
    if (!p || !p.codename) return null;
    return { codename: p.codename, specialty: p.specialty || null, role: p.role || null, skills: p.skills || [], style: p.style || null };
}
function sanitizePersonaInput(b = {}, cur = {}) {
    const list = (v, n, len) => (Array.isArray(v) ? v : String(v || '').split('\n')).map((x) => cleanLine(x, len)).filter(Boolean).slice(0, n);
    const out = {
        codename: b.codename !== undefined ? codenameOf(b.codename) : cur.codename || null,
        specialty: b.specialty !== undefined ? cleanLine(b.specialty, 80) : cur.specialty || null,
        role: b.role !== undefined ? cleanLine(b.role, 80) : cur.role || null,
        skills: b.skills !== undefined ? list(b.skills, 6, 60) : cur.skills || [],
        style: b.style !== undefined ? cleanLine(b.style, 200) : cur.style || null
    };
    if (Array.isArray(cur.aliases) && cur.aliases.length) out.aliases = cur.aliases.slice(0, 10);
    if (cur.source) out.source = cur.source;
    if (cur.generatedAt) out.generatedAt = cur.generatedAt;
    return out;
}
// Valide un nom saisi (« Scout » ou « KEWA Scout ») et renvoie { word, name } ou lève une erreur 400/409.
async function claimName(input, { except } = {}) {
    const why = checkCodename(input, await usedCodenames(), { except });
    if (why) throw httpErr(why.includes('déjà') ? 409 : 400, `Nom refusé : ${why}.`, why.includes('déjà') ? 'name_taken' : 'validation');
    const word = codenameOf(input);
    return { word, name: fullName(word) };
}

module.exports = {
    BRAND, WORDS, OFFICIAL, fullName, codenameOf, checkCodename, usedCodenames, candidatesFor, pickWord, profileFor, claimName,
    propose, forAgent, alternatives, visualsFor, existingAvatars, avatarVersion, publicPersona, sanitizePersonaInput, normalizeAvatar, normalizeScene
};
