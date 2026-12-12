'use strict';

/**
 * Plans fonctionnels des agents (extensibles) : chaque plan décrit un comportement, des outils autorisés,
 * des permissions, un formulaire de configuration et des limites. Les agents de la marketplace (table agents)
 * s'appuient sur un plan ; un agent personnalisé utilise le plan « custom » et choisit ses propres outils.
 * Ajouter un type d'agent = ajouter une entrée ici (et éventuellement un outil dans tools.js).
 */

// Permissions qu'un agent peut demander ; l'utilisateur les accorde à l'installation.
const PERMISSIONS = {
    'messages.read': { label: 'Lire les messages des discussions couvertes', risk: 'low' },
    'messages.reply': { label: 'Répondre automatiquement', risk: 'low' },
    'knowledge.read': { label: 'Consulter vos connaissances (produits, FAQ, règles)', risk: 'low' },
    'records.orders': { label: 'Enregistrer et consulter des commandes', risk: 'medium' },
    'records.bookings': { label: 'Gérer des réservations et rendez-vous', risk: 'medium' },
    'records.tickets': { label: 'Créer et suivre des demandes', risk: 'low' },
    'records.leads': { label: 'Enregistrer des prospects', risk: 'medium' },
    'records.followups': { label: 'Programmer des relances aux contacts qui vous ont écrit', risk: 'medium' },
    'contacts.notes': { label: 'Garder des notes de suivi sur les contacts', risk: 'medium' },
    'notify.owner': { label: 'Vous prévenir sur votre numéro WhatsApp', risk: 'low' },
    'groups.read': { label: 'Lire les messages des groupes choisis', risk: 'medium' },
    'groups.welcome': { label: 'Accueillir les nouveaux membres des groupes', risk: 'low' },
    'groups.moderate': { label: 'Supprimer des messages, avertir et retirer des membres (bot administrateur requis)', risk: 'high' }
};

// Outils : chaque outil exige une permission ; leur exécution est faite par le serveur (tools.js).
const TOOLS = {
    knowledge_search: { functional: 'Recherche dans les connaissances', role: 'Retrouve produits, prix, horaires et réponses enregistrés par le propriétaire.', permission: 'knowledge.read' },
    create_order: { functional: 'Prise de commande', role: 'Enregistre une commande confirmée par le client (articles, quantités, livraison).', permission: 'records.orders' },
    order_status: { functional: 'Suivi de commande', role: 'Donne au client l’état de ses propres commandes.', permission: 'records.orders' },
    check_availability: { functional: 'Disponibilités', role: 'Calcule les créneaux libres d’une date selon les horaires et la capacité.', permission: 'records.bookings' },
    book_slot: { functional: 'Réservation', role: 'Réserve un créneau ou un rendez-vous pour le client.', permission: 'records.bookings' },
    cancel_booking: { functional: 'Annulation', role: 'Annule une réservation du client.', permission: 'records.bookings' },
    create_ticket: { functional: 'Ouverture de demande', role: 'Crée une demande ou un ticket de support suivi par le propriétaire.', permission: 'records.tickets' },
    ticket_status: { functional: 'Suivi de demande', role: 'Donne au client l’état de ses demandes.', permission: 'records.tickets' },
    capture_lead: { functional: 'Fiche prospect', role: 'Enregistre un prospect qualifié (besoin, budget, échéance).', permission: 'records.leads' },
    schedule_followup: { functional: 'Relance programmée', role: 'Programme un message de relance au contact, à une date donnée.', permission: 'records.followups' },
    save_note: { functional: 'Note de suivi', role: 'Mémorise une information utile sur le contact.', permission: 'contacts.notes' },
    handoff_human: { functional: 'Relais humain', role: 'Passe la main au propriétaire, le prévient et met l’agent en retrait dans la discussion.', permission: 'notify.owner' }
};

// Champs de configuration réutilisables.
const F = {
    business: { key: 'business_name', label: 'Nom de votre activité', type: 'text', required: true, max: 80 },
    about: { key: 'business_about', label: 'Présentation de l’activité', type: 'textarea', max: 1200, hint: 'Ce que vous faites, où, pour qui.' },
    city: { key: 'location', label: 'Ville / quartier', type: 'text', max: 80 },
    hours: { key: 'opening_hours', label: 'Horaires d’ouverture', type: 'hours' },
    currency: { key: 'currency', label: 'Devise', type: 'select', options: ['FCFA', 'EUR', 'USD'], default: 'FCFA' },
    delivery: { key: 'delivery_info', label: 'Livraison et paiement', type: 'textarea', max: 800, hint: 'Zones, frais, délais, moyens de paiement acceptés.' },
    language: { key: 'language', label: 'Langue des réponses', type: 'select', options: ['Français', 'Anglais', 'Langue du client'], default: 'Langue du client' },
    tone: { key: 'tone', label: 'Ton', type: 'select', options: ['Chaleureux', 'Professionnel', 'Concis', 'Enthousiaste'], default: 'Chaleureux' },
    ownerAlerts: { key: 'notify_owner', label: 'Me prévenir sur WhatsApp lors des événements importants', type: 'toggle', default: true },
    pauseOnManual: { key: 'pause_on_manual_reply', label: 'Me laisser la main quand je réponds moi-même', type: 'toggle', default: true },
    aiIcon: { key: 'ai_badge', label: 'Afficher l’icône IA sur les réponses (discussions privées)', type: 'toggle', default: false },
    escalation: { key: 'escalation_rules', label: 'Quand me passer la main', type: 'textarea', max: 600, default: 'Réclamation, demande de remboursement, client mécontent ou question à laquelle tu ne peux pas répondre avec certitude.' }
};

const BLUEPRINTS = {
    sales: {
        category: 'commerce', functional: 'Vendeur en ligne', mode: 'responder', setup: 'full',
        role: 'Présente le catalogue, conseille le client, répond sur les prix et la disponibilité, puis prend la commande.',
        capabilities: ['Conseil produit à partir de votre catalogue', 'Réponses sur prix, stock et livraison', 'Prise de commande structurée', 'Suivi des commandes du client', 'Relais humain sur les cas délicats'],
        tools: ['knowledge_search', 'create_order', 'order_status', 'capture_lead', 'handoff_human'],
        permissions: ['messages.read', 'messages.reply', 'knowledge.read', 'records.orders', 'records.leads', 'notify.owner'],
        config: [F.business, F.about, F.city, F.currency, F.delivery, F.hours, F.tone, F.language, F.escalation, F.ownerAlerts, F.pauseOnManual, F.aiIcon],
        instructions: 'Tu es le vendeur de l’activité. Appuie-toi uniquement sur le catalogue (outil knowledge_search) pour les prix et la disponibilité ; n’invente jamais un produit ou un prix. Avant d’enregistrer une commande, récapitule articles, quantités, total estimé et livraison, et obtiens une confirmation explicite du client.',
        knowledgeHint: 'Ajoutez vos produits (nom, prix, description, stock) et vos conditions de vente.',
        limits: { dailyReplies: 500 }
    },
    orders: {
        category: 'commerce', functional: 'Gestion des commandes', mode: 'responder', setup: 'quick',
        role: 'Reçoit les commandes, vérifie chaque élément, les enregistre et renseigne les clients sur leur avancement.',
        capabilities: ['Collecte complète des informations de commande', 'Récapitulatif et confirmation', 'Suivi de l’état des commandes', 'Alerte du propriétaire à chaque commande'],
        tools: ['knowledge_search', 'create_order', 'order_status', 'handoff_human'],
        permissions: ['messages.read', 'messages.reply', 'knowledge.read', 'records.orders', 'notify.owner'],
        config: [F.business, F.currency, F.delivery, { key: 'order_fields', label: 'Informations à demander', type: 'list', default: ['Nom complet', 'Adresse de livraison', 'Moyen de paiement'] }, F.language, F.ownerAlerts, F.pauseOnManual],
        instructions: 'Tu gères les commandes. Pose une question à la fois, vérifie chaque information demandée, récapitule puis enregistre la commande uniquement après confirmation explicite.',
        knowledgeHint: 'Ajoutez les articles commandables et leurs prix.',
        limits: { dailyReplies: 500 }
    },
    prospecting: {
        category: 'commerce', functional: 'Prospection commerciale', mode: 'responder', setup: 'full',
        role: 'Qualifie les prospects qui vous écrivent (besoin, budget, échéance), les enregistre et programme les relances.',
        capabilities: ['Qualification par questions courtes', 'Fiche prospect enregistrée', 'Relances programmées aux contacts entrants', 'Alerte sur les prospects chauds'],
        limitations: ['Ne contacte jamais un numéro qui n’a pas écrit en premier (respect des règles WhatsApp).'],
        tools: ['knowledge_search', 'capture_lead', 'schedule_followup', 'save_note', 'handoff_human'],
        permissions: ['messages.read', 'messages.reply', 'knowledge.read', 'records.leads', 'records.followups', 'contacts.notes', 'notify.owner'],
        config: [F.business, F.about, { key: 'offer', label: 'Offre à présenter', type: 'textarea', max: 1000, required: true }, { key: 'qualification', label: 'Critères de qualification', type: 'list', default: ['Besoin précis', 'Budget', 'Échéance'] }, { key: 'followup_days', label: 'Relance après (jours)', type: 'number', min: 1, max: 30, default: 3 }, F.tone, F.language, F.ownerAlerts, F.pauseOnManual],
        instructions: 'Tu qualifies les prospects entrants avec tact. Une question à la fois. Quand les critères sont réunis, enregistre la fiche (capture_lead). Propose une relance seulement si le prospect l’accepte.',
        knowledgeHint: 'Décrivez vos offres, tarifs et arguments.',
        limits: { dailyReplies: 400 }
    },
    customer_service: {
        category: 'relation', functional: 'Service client', mode: 'responder', setup: 'full',
        role: 'Répond aux questions des clients avec vos informations, ouvre une demande quand c’est nécessaire et passe la main au bon moment.',
        capabilities: ['Réponses fondées sur votre FAQ', 'Ouverture et suivi de demandes', 'Ton adapté au client', 'Relais humain'],
        tools: ['knowledge_search', 'create_ticket', 'ticket_status', 'order_status', 'handoff_human'],
        permissions: ['messages.read', 'messages.reply', 'knowledge.read', 'records.tickets', 'records.orders', 'notify.owner'],
        config: [F.business, F.about, F.hours, F.tone, F.language, F.escalation, F.ownerAlerts, F.pauseOnManual, F.aiIcon],
        instructions: 'Tu es le service client. Réponds avec les informations disponibles (knowledge_search). Si tu ne sais pas, dis-le honnêtement et ouvre une demande (create_ticket) ou passe la main.',
        knowledgeHint: 'Ajoutez vos questions fréquentes, politiques de retour et garanties.',
        limits: { dailyReplies: 600 }
    },
    autoreply: {
        category: 'relation', functional: 'Réponses automatiques', mode: 'responder', setup: 'quick',
        role: 'Répond instantanément aux messages, en particulier en dehors de vos horaires, et indique quand vous serez disponible.',
        capabilities: ['Réponse immédiate', 'Message adapté aux horaires', 'Réponses aux questions simples', 'Une seule réponse d’absence par contact et par jour'],
        tools: ['knowledge_search'],
        permissions: ['messages.read', 'messages.reply', 'knowledge.read'],
        config: [F.business, F.hours, { key: 'only_outside_hours', label: 'Répondre uniquement en dehors des horaires', type: 'toggle', default: false }, { key: 'away_message', label: 'Message hors horaires', type: 'textarea', max: 500, default: 'Merci pour votre message ! Nous sommes fermés pour le moment, nous vous répondons dès notre retour.' }, F.language, F.pauseOnManual],
        instructions: 'Tu réponds brièvement et poliment. Pour les questions simples, utilise les connaissances ; sinon indique quand le propriétaire répondra.',
        knowledgeHint: 'Ajoutez quelques réponses types (adresse, horaires, contacts).',
        limits: { dailyReplies: 800 }
    },
    support: {
        category: 'relation', functional: 'Assistance technique', mode: 'responder', setup: 'full',
        role: 'Diagnostique les problèmes étape par étape avec votre documentation et ouvre un ticket si la solution n’est pas trouvée.',
        capabilities: ['Diagnostic guidé', 'Solutions issues de votre documentation', 'Tickets avec résumé du problème', 'Suivi des tickets'],
        tools: ['knowledge_search', 'create_ticket', 'ticket_status', 'handoff_human'],
        permissions: ['messages.read', 'messages.reply', 'knowledge.read', 'records.tickets', 'notify.owner'],
        config: [F.business, { key: 'product', label: 'Produit ou service assisté', type: 'text', max: 120, required: true }, F.hours, F.language, F.escalation, F.ownerAlerts, F.pauseOnManual],
        instructions: 'Tu fais du support. Pose des questions de diagnostic, propose une étape à la fois, vérifie le résultat. Si aucune solution documentée ne convient, crée un ticket avec un résumé précis.',
        knowledgeHint: 'Ajoutez vos procédures, pannes connues et solutions.',
        limits: { dailyReplies: 500 }
    },
    followup: {
        category: 'relation', functional: 'Suivi de clients', mode: 'responder', setup: 'quick',
        role: 'Garde le fil avec vos clients : notes de suivi, relances programmées après un achat ou un rendez-vous.',
        capabilities: ['Notes de suivi par contact', 'Relances datées', 'Prise de nouvelles après achat'],
        tools: ['knowledge_search', 'save_note', 'schedule_followup', 'handoff_human'],
        permissions: ['messages.read', 'messages.reply', 'knowledge.read', 'contacts.notes', 'records.followups', 'notify.owner'],
        config: [F.business, { key: 'followup_goal', label: 'Objectif du suivi', type: 'textarea', max: 500, default: 'Prendre des nouvelles après un achat et proposer de l’aide.' }, F.tone, F.language, F.pauseOnManual],
        instructions: 'Tu assures le suivi des clients. Mémorise les informations utiles (save_note) et programme une relance seulement si le client est d’accord.',
        knowledgeHint: 'Ajoutez vos services après-vente.',
        limits: { dailyReplies: 400 }
    },
    booking: {
        category: 'agenda', functional: 'Réservations', mode: 'responder', setup: 'full',
        role: 'Gère les réservations (tables, chambres, places) selon vos horaires et votre capacité, sans double réservation.',
        capabilities: ['Créneaux libres calculés en temps réel', 'Réservation et annulation', 'Capacité par créneau', 'Confirmation au client et alerte au propriétaire'],
        tools: ['knowledge_search', 'check_availability', 'book_slot', 'cancel_booking', 'handoff_human'],
        permissions: ['messages.read', 'messages.reply', 'knowledge.read', 'records.bookings', 'notify.owner'],
        config: [F.business, F.city, F.hours, { key: 'slot_minutes', label: 'Durée d’un créneau (minutes)', type: 'number', min: 15, max: 480, default: 60 }, { key: 'capacity', label: 'Réservations simultanées par créneau', type: 'number', min: 1, max: 500, default: 4 }, { key: 'max_party', label: 'Personnes maximum par réservation', type: 'number', min: 1, max: 200, default: 10 }, { key: 'days_ahead', label: 'Réservable jusqu’à (jours)', type: 'number', min: 1, max: 365, default: 30 }, { key: 'require_confirmation', label: 'Je confirme moi-même chaque réservation', type: 'toggle', default: false }, F.language, F.ownerAlerts, F.pauseOnManual],
        instructions: 'Tu prends les réservations. Vérifie toujours les créneaux avec check_availability avant de proposer une heure ; ne confirme une réservation qu’après book_slot réussi.',
        knowledgeHint: 'Ajoutez vos offres (menus, chambres, tarifs) et conditions d’annulation.',
        limits: { dailyReplies: 500 }
    },
    appointments: {
        category: 'agenda', functional: 'Prise de rendez-vous', mode: 'responder', setup: 'full',
        role: 'Fixe des rendez-vous pour vos prestations (durées différentes), propose les créneaux libres et gère les annulations.',
        capabilities: ['Prestations avec durées propres', 'Créneaux libres en temps réel', 'Rendez-vous et annulations', 'Rappel au propriétaire'],
        tools: ['knowledge_search', 'check_availability', 'book_slot', 'cancel_booking', 'handoff_human'],
        permissions: ['messages.read', 'messages.reply', 'knowledge.read', 'records.bookings', 'notify.owner'],
        config: [F.business, F.city, F.hours, { key: 'services', label: 'Prestations (nom : durée en minutes)', type: 'list', default: ['Consultation : 30'] }, { key: 'slot_minutes', label: 'Pas des créneaux (minutes)', type: 'number', min: 5, max: 240, default: 30 }, { key: 'capacity', label: 'Rendez-vous simultanés', type: 'number', min: 1, max: 50, default: 1 }, { key: 'days_ahead', label: 'Réservable jusqu’à (jours)', type: 'number', min: 1, max: 365, default: 21 }, { key: 'require_confirmation', label: 'Je confirme moi-même chaque rendez-vous', type: 'toggle', default: false }, F.language, F.ownerAlerts, F.pauseOnManual],
        instructions: 'Tu fixes des rendez-vous. Identifie la prestation, vérifie les créneaux (check_availability) puis réserve (book_slot). Ne promets jamais un horaire non vérifié.',
        knowledgeHint: 'Ajoutez le détail et le prix de vos prestations.',
        limits: { dailyReplies: 500 }
    },
    group_manager: {
        category: 'communities', functional: 'Animation de groupe', mode: 'responder', setup: 'quick', groups: true,
        role: 'Accueille les nouveaux membres, rappelle les règles et répond aux questions quand on le mentionne dans le groupe.',
        capabilities: ['Message de bienvenue personnalisé', 'Rappel des règles', 'Réponses quand l’agent est mentionné', 'Annonces depuis KEWA'],
        tools: ['knowledge_search'],
        permissions: ['groups.read', 'messages.reply', 'groups.welcome', 'knowledge.read'],
        config: [{ key: 'group_name', label: 'Nom de la communauté', type: 'text', max: 80, required: true }, { key: 'rules', label: 'Règles du groupe', type: 'list', default: ['Respect de tous les membres', 'Pas de publicité sans accord'] }, { key: 'welcome_message', label: 'Message de bienvenue', type: 'textarea', max: 600, default: 'Bienvenue {nom} ! Merci de lire les règles du groupe.' }, { key: 'reply_on_mention_only', label: 'Répondre seulement quand je suis mentionné', type: 'toggle', default: true }, F.language],
        instructions: 'Tu animes un groupe WhatsApp. Sois bref, bienveillant et neutre. Ne réponds que si tu es mentionné ou si on te pose clairement une question.',
        knowledgeHint: 'Ajoutez les informations utiles à la communauté (liens, calendrier, contacts).',
        limits: { dailyReplies: 300 }
    },
    moderator: {
        category: 'communities', functional: 'Modération de groupe', mode: 'observer', setup: 'quick', groups: true,
        role: 'Surveille les groupes choisis : liens interdits, mots bannis, messages en rafale ; avertit puis retire selon vos règles.',
        capabilities: ['Anti-liens avec liste blanche', 'Mots interdits', 'Anti-rafale', 'Avertissements progressifs puis retrait', 'Journal des actions'],
        limitations: ['Le numéro connecté doit être administrateur du groupe pour supprimer ou retirer.'],
        tools: [],
        permissions: ['groups.read', 'groups.moderate', 'notify.owner'],
        config: [{ key: 'block_links', label: 'Bloquer les liens', type: 'toggle', default: true }, { key: 'allowed_domains', label: 'Domaines autorisés', type: 'list', default: [] }, { key: 'banned_words', label: 'Mots interdits', type: 'list', default: [] }, { key: 'flood_max', label: 'Messages max en 10 secondes', type: 'number', min: 3, max: 30, default: 6 }, { key: 'warnings_before_remove', label: 'Avertissements avant retrait (0 = jamais retirer)', type: 'number', min: 0, max: 10, default: 3 }, { key: 'exempt_admins', label: 'Ne pas modérer les administrateurs', type: 'toggle', default: true }, F.ownerAlerts],
        instructions: 'Agent de modération (règles exécutées par le serveur).',
        knowledgeHint: null,
        limits: { dailyReplies: 300 }
    },
    reception: {
        category: 'welcome', functional: 'Accueil et orientation', mode: 'responder', setup: 'quick',
        role: 'Accueille chaque visiteur, comprend sa demande et l’oriente vers le bon service ou la bonne personne.',
        capabilities: ['Accueil personnalisé', 'Identification du besoin', 'Orientation vers le bon service', 'Transmission au responsable'],
        tools: ['knowledge_search', 'create_ticket', 'handoff_human'],
        permissions: ['messages.read', 'messages.reply', 'knowledge.read', 'records.tickets', 'notify.owner'],
        config: [F.business, F.about, { key: 'departments', label: 'Services (nom : description)', type: 'list', default: ['Accueil : renseignements généraux'] }, F.hours, F.tone, F.language, F.ownerAlerts, F.pauseOnManual],
        instructions: 'Tu accueilles et orientes. Identifie le service concerné parmi la liste, réponds aux questions simples et, si nécessaire, ouvre une demande pour le bon service.',
        knowledgeHint: 'Ajoutez les informations pratiques (adresse, accès, contacts par service).',
        limits: { dailyReplies: 500 }
    },
    requests: {
        category: 'operations', functional: 'Gestion des demandes', mode: 'responder', setup: 'full',
        role: 'Recueille des demandes structurées (devis, interventions, dossiers), les enregistre et informe le demandeur de leur avancement.',
        capabilities: ['Formulaire conversationnel', 'Demandes numérotées', 'Suivi de statut par le client', 'Alerte au propriétaire'],
        tools: ['knowledge_search', 'create_ticket', 'ticket_status', 'handoff_human'],
        permissions: ['messages.read', 'messages.reply', 'knowledge.read', 'records.tickets', 'notify.owner'],
        config: [F.business, { key: 'request_type', label: 'Type de demande traité', type: 'text', max: 80, required: true, default: 'Demande de devis' }, { key: 'request_fields', label: 'Informations à recueillir', type: 'list', default: ['Nom', 'Description du besoin', 'Date souhaitée'] }, F.language, F.ownerAlerts, F.pauseOnManual],
        instructions: 'Tu recueilles des demandes structurées. Collecte chaque information, récapitule, puis crée la demande (create_ticket) et communique son numéro.',
        knowledgeHint: 'Ajoutez vos délais et conditions de traitement.',
        limits: { dailyReplies: 400 }
    },
    custom: {
        category: null, functional: 'Agent personnalisé', mode: 'responder', setup: 'full',
        role: 'Agent conçu par un utilisateur dans l’atelier de création.',
        capabilities: [], tools: [], permissions: ['messages.read', 'messages.reply'],
        config: [F.business, F.language, F.ownerAlerts, F.pauseOnManual, F.aiIcon],
        instructions: '', knowledgeHint: 'Ajoutez les connaissances dont l’agent a besoin.', limits: { dailyReplies: 300 }
    }
};

// Les outils impliquent leurs permissions ; un agent ne reçoit jamais plus que ce que l'utilisateur accorde.
function permissionsForTools(tools) {
    const p = new Set(['messages.read', 'messages.reply']);
    for (const t of tools || []) if (TOOLS[t]) p.add(TOOLS[t].permission);
    return [...p];
}
const blueprint = (kind) => BLUEPRINTS[kind] || BLUEPRINTS.custom;

module.exports = { PERMISSIONS, TOOLS, BLUEPRINTS, FIELDS: F, blueprint, permissionsForTools };
