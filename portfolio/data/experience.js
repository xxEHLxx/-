/**
 * data/experience.js — technical trajectory.
 * ------------------------------------------------------------------
 * The trajectory is read by axes, not by dates: no date is published until it
 * is confirmed. `period` can be filled with a real value (e.g. '2025') and will
 * then be displayed. `steps` inside a milestone describe a known internal
 * evolution of the same project, in its real order.
 */

export const tracks = [
  { id: 'all', label: 'Tous les axes' },
  { id: 'automation', label: 'Automatisation' },
  { id: 'interfaces', label: 'Interfaces & produit' },
  { id: 'backend', label: 'Backend & API' },
  { id: 'infrastructure', label: 'Infrastructure' },
  { id: 'security', label: 'Mobile & sécurité' },
];

export const milestones = [
  {
    id: 'kewa-engine',
    project: 'kewa',
    track: 'automation',
    period: null,
    title: 'Automatiser en temps réel',
    summary:
      'Avec KEWA, la gestion d’un groupe WhatsApp devient un flux d’événements : réception, règles, plugins, action. Le premier pilotage passe par des commandes textuelles.',
    learned: ['Traitement d’événements en continu', 'Connexion WhatsApp via Baileys', 'Architecture par plugins', 'Gestion des déconnexions et reconnexions'],
    tech: ['Node.js', 'Baileys'],
  },
  {
    id: 'kewa-web',
    project: 'kewa',
    track: 'interfaces',
    period: null,
    title: 'De la commande à l’interface',
    summary:
      'Les commandes atteignent leurs limites. Paramètres et opérations migrent vers une interface web complète ; le moteur, lui, continue de traiter les messages.',
    steps: ['Commandes textuelles', 'Interface web centralisée', 'Marketplace d’assistants'],
    learned: ['Modéliser une configuration', 'Séparer l’interface du moteur temps réel', 'Migrer sans interrompre l’existant'],
    tech: ['Node.js'],
  },
  {
    id: 'kewa-agents',
    project: 'kewa',
    track: 'automation',
    period: null,
    title: 'Des agents configurables',
    summary:
      'Un assistant commercial externe au groupe, porté par des agents définis par leurs instructions, comportements et catégories, et réunis dans une marketplace.',
    learned: ['Concevoir des comportements paramétrables', 'Catégoriser une offre d’agents', 'Limiter les requêtes et protéger la base'],
    tech: ['Node.js'],
  },
  {
    id: 'bothub',
    project: 'bothub',
    track: 'infrastructure',
    period: null,
    title: 'Faire de l’infrastructure un produit',
    summary:
      'Bothub réunit dans un panneau web le déploiement et l’exploitation de projets hétérogènes, chacun isolé dans son conteneur, exposé par un reverse proxy.',
    learned: ['Isolation par conteneurs et réseaux internes', 'Limitation des ressources', 'Routage des domaines et attribution des ports', 'Séparation des journaux applicatifs et plateforme'],
    tech: ['Docker', 'Nginx', 'PM2', 'Supabase', 'Node.js'],
  },
  {
    id: 'sillon',
    project: 'sillon',
    track: 'interfaces',
    period: null,
    title: 'Une écoute qui ne s’interrompt pas',
    summary:
      'Sillon traite le lecteur comme une couche persistante et chaque état — chargement, erreur réseau, erreur audio, liste vide — comme une interface à part entière.',
    learned: ['Lecteur persistant et file d’attente', 'Chargement progressif d’un catalogue', 'Conception des états d’erreur'],
    tech: ['Node.js', 'Supabase', 'Cloudflare R2'],
  },
  {
    id: 'sillon-api',
    project: 'sillon-api',
    track: 'backend',
    period: null,
    title: 'Un service au périmètre net',
    summary:
      'L’API musicale se sépare du produit et se recentre sur la musique : huit routes, des index de catalogue, un proxy qui garde les informations sensibles côté serveur.',
    learned: ['Concevoir un contrat d’API', 'Index et métadonnées de catalogue', 'Diffusion de flux sans repli silencieux'],
    tech: ['Node.js', 'Supabase', 'Cloudflare R2'],
  },
  {
    id: 'sillon-offline',
    project: 'sillon',
    track: 'security',
    period: null,
    title: 'Sécuriser le hors-ligne',
    summary:
      'Sur Android, l’écoute hors ligne repose sur un stockage local chiffré : blocs de 256 Kio, AES-256-GCM, clés protégées par le Keystore, format .sln.',
    learned: ['Chiffrement authentifié', 'Traitement par blocs et mémoire bornée', 'Intégration native via Capacitor'],
    tech: ['Capacitor', 'IndexedDB', 'AES-256-GCM', 'Android Keystore'],
  },
  {
    id: 'llamabuzz',
    project: 'llamabuzz',
    track: 'backend',
    period: null,
    title: 'Des couches et des droits',
    summary:
      'Llamabuzz sépare interfaces, backend, services, intégrations et données, avec une authentification Google OAuth et des autorisations contrôlées côté serveur.',
    learned: ['Authentification déléguée', 'Autorisations côté serveur', 'Encapsulation des intégrations externes', 'Supervision des processus'],
    tech: ['Node.js', 'PM2', 'Google OAuth'],
  },
  {
    id: 'bizgab',
    project: 'bizgab',
    track: 'interfaces',
    period: null,
    title: 'Structurer un marché local',
    summary:
      'Bizgab organise la vente entre vendeurs et acheteurs autour de trois entités — l’annonce, la catégorie, le vendeur — et de deux parcours.',
    learned: ['Modélisation d’une marketplace', 'Parcours vendeur et acheteur', 'Fiches produits centrées sur l’image et le prix'],
    tech: [],
  },
  {
    id: 'portfolio',
    project: null,
    track: 'interfaces',
    period: null,
    title: 'Un système éditorial',
    summary:
      'Ce portfolio : des documents HTML indépendants, des données séparées du balisage, un moteur d’études de cas et un système de mouvement construit sur GSAP et Lenis.',
    learned: ['Direction artistique et système typographique', 'Motion design accessible', 'Architecture statique déployable'],
    tech: ['JavaScript', 'GSAP', 'Lenis', 'SVG'],
  },
];

export default milestones;
