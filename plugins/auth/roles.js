'use strict';

// Rôles et permissions de la plateforme. Le backend vérifie chaque permission ; l'interface ne fait qu'afficher.
const PERMISSIONS = {
    'agents.install': 'Installer et gérer ses agents',
    'agents.create': 'Créer des agents personnalisés',
    'agents.publish': 'Soumettre un agent à la marketplace',
    'whatsapp.connect': 'Connecter des numéros WhatsApp',
    'groups.moderate': 'Modérer ses groupes WhatsApp depuis le tableau de bord',
    'marketplace.review': 'Évaluer les agents',
    'marketplace.moderate': 'Modérer les publications et les avis',
    'agents.curate': 'Superviser les agents de la plateforme et les propositions de l’IA',
    'identity.manage': 'Gérer le vocabulaire et les identités de la plateforme',
    'platform.ai': 'Choisir le modèle IA global',
    'users.manage': 'Gérer les comptes et les rôles',
    'audit.read': 'Consulter le journal d’audit'
};

const BASE = ['agents.install', 'agents.create', 'agents.publish', 'whatsapp.connect', 'groups.moderate', 'marketplace.review'];
const ROLES = {
    user: { label: 'Membre', permissions: BASE },
    moderator: { label: 'Modération', permissions: [...BASE, 'marketplace.moderate', 'audit.read'] },
    admin: { label: 'Administration', permissions: Object.keys(PERMISSIONS) }
};

const roleOf = (owner) => (owner && ROLES[owner.role] ? owner.role : 'user');
const permissionsOf = (owner) => (owner && !owner.disabled_at ? ROLES[roleOf(owner)].permissions : []);
const can = (owner, perm) => permissionsOf(owner).includes(perm);

module.exports = { PERMISSIONS, ROLES, roleOf, permissionsOf, can };
