'use strict';

/**
 * Éléments de la plateforme que l'IA nomme. Chaque clé est stable (les repères techniques ne bougent jamais) ;
 * `functional` est l'appellation descriptive affichée en sous-titre et utilisée tant que l'IA n'a rien proposé.
 */
const MODULES = {
    'module.marketplace': { functional: 'Marketplace', role: 'Vitrine publique où l’on découvre, compare et installe les agents IA.', icon: 'store' },
    'module.dashboard': { functional: 'Tableau de bord', role: 'Vue d’ensemble de l’activité réelle : agents, numéros, conversations, alertes.', icon: 'gauge' },
    'module.workspace': { functional: 'Mes agents', role: 'Espace où l’utilisateur gère ses agents installés : configuration, activation, suivi.', icon: 'layers' },
    'module.studio': { functional: 'Atelier de création', role: 'Atelier où l’on conçoit un agent personnalisé avec l’aide de l’IA, sans programmer.', icon: 'wand' },
    'module.connections': { functional: 'Numéros WhatsApp', role: 'Connexion des numéros WhatsApp par code d’appairage et suivi de leur état.', icon: 'phone' },
    'module.knowledge': { functional: 'Connaissances et outils', role: 'Bibliothèque des connaissances (produits, FAQ, règles) et des outils que les agents peuvent utiliser.', icon: 'book' },
    'module.ai': { functional: 'Intelligence artificielle', role: 'Choix des modèles d’IA et état du fournisseur.', icon: 'cpu' },
    'module.activity': { functional: 'Activité', role: 'Historique des événements, conversations utiles et données produites par les agents.', icon: 'pulse' },
    'module.settings': { functional: 'Paramètres du compte', role: 'Profil, sécurité, sessions et préférences.', icon: 'settings' },
    'module.admin': { functional: 'Administration', role: 'Modération des publications, vocabulaire de la plateforme et réglages globaux.', icon: 'shield' }
};

const FEATURES = {
    'feature.install': { functional: 'Installation guidée', role: 'Parcours qui ajoute un agent à l’espace, le configure et le relie à un numéro.' },
    'feature.identity': { functional: 'Moteur d’identité', role: 'IA qui nomme les agents, catégories et modules en s’inspirant du Gabon.' },
    'feature.playground': { functional: 'Bac d’essai', role: 'Zone où l’on teste un agent en conversation avant de le brancher sur WhatsApp.' },
    'feature.insights': { functional: 'Recommandations IA', role: 'Analyse de l’activité réelle et suggestions d’amélioration.' },
    'feature.favorites': { functional: 'Favoris', role: 'Agents mis de côté pour plus tard.' },
    'feature.publish': { functional: 'Publication', role: 'Soumission d’un agent personnalisé à la marketplace, avec modération.' },
    'feature.handoff': { functional: 'Relais humain', role: 'Moment où l’agent passe la main à une personne et se met en retrait.' }
};

// Catégories initiales (l'IA peut en proposer d'autres).
const CATEGORIES = {
    commerce: { functional: 'Vente et commandes', role: 'Agents qui vendent, prennent des commandes et prospectent.', icon: 'bag', sort: 10 },
    relation: { functional: 'Service client', role: 'Agents qui répondent, assistent, suivent les clients et traitent les demandes.', icon: 'chat', sort: 20 },
    agenda: { functional: 'Réservations et rendez-vous', role: 'Agents qui gèrent disponibilités, réservations et rendez-vous.', icon: 'calendar', sort: 30 },
    communities: { functional: 'Groupes et communautés', role: 'Agents qui animent, accueillent et modèrent les groupes WhatsApp.', icon: 'users', sort: 40 },
    welcome: { functional: 'Accueil et orientation', role: 'Agents qui accueillent, renseignent et orientent vers la bonne personne.', icon: 'compass', sort: 50 },
    operations: { functional: 'Automatisation pro', role: 'Agents qui automatisent des tâches professionnelles récurrentes.', icon: 'bolt', sort: 60 }
};

module.exports = { MODULES, FEATURES, CATEGORIES };
