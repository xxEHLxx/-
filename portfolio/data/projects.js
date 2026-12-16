/**
 * data/projects.js — projects
 * ------------------------------------------------------------------
 * Cards on the home page and on /pages/projects.html, and every detail page
 * (/pages/project.html?slug=…), are generated from this file.
 *
 * Conventions
 *  - `detail: true` gives the project its own page. Without it, the project
 *    appears in the "Autres projets" list with its short text only.
 *  - Empty fields (`links`, `stack`, `status`, `gallery`…) are not rendered.
 *  - `verify: true` marks a fact that still has to be confirmed. It stays
 *    hidden while `settings.content.revealUnverified` is false.
 *  - `gallery` accepts real screenshots: { src, alt, caption, width, height }.
 *    While it is empty, the page shows a generated illustration, labelled as such.
 *  - `cover` selects the generated illustration (scripts/covers.js).
 *
 * Extra section types (`sections`): flow · states · board · journeys · scope · list
 */

export const categories = [
  { id: 'all', label: 'Tous' },
  { id: 'web', label: 'Web' },
  { id: 'bots', label: 'Bots' },
  { id: 'tools', label: 'Outils' },
  { id: 'other', label: 'Autres' },
];

export const projects = [
  /* ================================================================
   * SILLON
   * ================================================================ */
  {
    slug: 'sillon',
    name: 'Sillon',
    detail: true,
    featured: true,
    summary: 'Une plateforme musicale web, avec un lecteur qui ne s’interrompt pas quand on change de page.',
    categories: ['web'],
    stack: ['JavaScript', 'Node.js', 'Capacitor'],
    status: { label: 'En ligne', tone: 'live' },
    links: [{ label: 'xillon.site', url: 'https://xillon.site' }],
    cover: 'grooves',
    role: 'Conception, interface, développement web et mobile',

    intro:
      'Sillon est une plateforme d’écoute de musique, en ligne sur xillon.site. On y parcourt un catalogue d’artistes, d’albums et de morceaux, on cherche, on écoute. Une application mobile reprend la même interface et ajoute l’écoute hors ligne.',
    problem:
      'Sur beaucoup de sites d’écoute, la musique s’arrête dès qu’on change de page, la file d’attente se perd et les listes mettent du temps à s’afficher. Je voulais une écoute continue, des pages rapides, et des erreurs expliquées clairement plutôt que des écrans vides.',

    features: [
      { title: 'Découverte et recherche', text: 'Une recherche dans tout le catalogue, avec des résultats séparés entre artistes, albums et morceaux.' },
      { title: 'Fiches artistes et albums', text: 'Chaque artiste et chaque album a sa page, avec la liste de ses morceaux, jouable directement.' },
      { title: 'Lecteur persistant', text: 'Le lecteur reste en place pendant la navigation et garde le morceau en cours et la file d’attente.' },
      { title: 'Application mobile', text: 'Une application construite avec Capacitor, qui permet de garder des morceaux pour les écouter sans connexion. Ils sont stockés chiffrés sur l’appareil.' },
    ],

    built: {
      text:
        'L’interface web est écrite en JavaScript. Le lecteur est traité comme une couche à part, au-dessus des pages, pour que la navigation ne coupe pas la lecture. Le catalogue se charge par petits lots, ce qui garde les listes fluides, même sur un téléphone modeste. L’application mobile réutilise l’interface web grâce à Capacitor.',
      parts: [
        { name: 'Interface web', text: 'Découverte, recherche, fiches.' },
        { name: 'Lecteur', text: 'Lecture, file d’attente, progression, volume.' },
        { name: 'Application mobile', text: 'Interface tactile et écoute hors ligne.' },
      ],
    },

    sections: [
      {
        type: 'states',
        title: 'Les états de l’interface',
        intro: 'Le réseau peut échouer et une liste peut être vide. J’ai donné à chaque cas un affichage précis.',
        items: [
          { label: 'Chargement', text: 'Des emplacements fixes réservent la place du contenu, pour éviter que la page saute.' },
          { label: 'Erreur réseau', text: 'Un message clair et un bouton pour réessayer, sans perdre la page en cours.' },
          { label: 'Morceau indisponible', text: 'Le problème est signalé. Le lecteur ne remplace pas le morceau par un autre en silence.' },
          { label: 'Aucun résultat', text: 'Une recherche vide affiche un message, jamais un écran blanc.' },
        ],
      },
    ],

    decisions: [
      { title: 'Un lecteur hors des pages', text: 'Le lecteur ne dépend d’aucune page en particulier. C’est ce qui permet de naviguer sans couper la musique.' },
      { title: 'Un catalogue chargé par lots', text: 'Afficher les listes progressivement garde l’interface réactive et limite la mémoire utilisée sur mobile.' },
      { title: 'Dire la vérité sur les erreurs', text: 'Quand un morceau ne peut pas être lu, je préfère l’indiquer plutôt que de jouer autre chose sans prévenir.' },
    ],

    challenges: [
      { title: 'La continuité', text: 'Garder un morceau et une file d’attente stables pendant que l’interface change autour d’eux.' },
      { title: 'Le mobile', text: 'Des fichiers audio lourds sur des téléphones limités en mémoire et en connexion.' },
      { title: 'L’écoute hors ligne', text: 'Conserver des morceaux sur l’appareil sans qu’ils soient lisibles en dehors de l’application.' },
    ],

    gallery: [],
  },

  /* ================================================================
   * KEWAA
   * ================================================================ */
  {
    slug: 'kewaa',
    name: 'Kewaa',
    detail: true,
    featured: true,
    summary: 'Un outil de gestion de groupes WhatsApp, qui passe des commandes textuelles à une vraie interface web.',
    categories: ['bots', 'web'],
    stack: ['JavaScript', 'Node.js', 'Baileys', { name: '@itsliaaa/baileys', verify: true }, { name: 'FreeModel.in', verify: true }],
    status: { label: 'Refonte en cours', tone: 'progress' },
    links: [],
    cover: 'signals',
    role: 'Conception et développement',

    intro:
      'Kewaa a commencé comme un bot WhatsApp qui automatisait la gestion d’un groupe, piloté par des commandes tapées dans la conversation. Je suis en train de le transformer en plateforme web : les réglages passent dans une interface, et des assistants commerciaux configurables viennent s’ajouter.',
    problem:
      'Gérer un groupe à la main demande de répéter les mêmes actions : accueillir, faire respecter les règles, répondre aux mêmes questions. Les commandes textuelles automatisaient une partie du travail, mais elles sont difficiles à retenir, faciles à mal taper, et on ne voit jamais l’ensemble des réglages.',

    features: [
      { title: 'Connexion WhatsApp', text: 'La connexion passe par Baileys. Son état est suivi : connecté, déconnecté, en erreur, en reconnexion.' },
      { title: 'Règles et automatisations', text: 'Réponses, règles et paramètres du groupe se configurent au lieu d’être écrits en dur.' },
      { title: 'Plugins', text: 'Chaque comportement est un plugin séparé, qu’on peut activer et maintenir indépendamment.' },
      { title: 'Interface web', text: 'Les réglages qui passaient par des commandes sont regroupés dans une interface web.' },
      { title: 'Assistants commerciaux', text: 'Des agents configurables (instructions, comportement, catégorie) qui répondent en dehors du groupe, réunis dans une marketplace.' },
      { title: 'Connexion par e-mail', text: 'Le système de connexion par e-mail déjà en place est conservé dans la nouvelle version.' },
    ],

    built: {
      text:
        'Le cœur est un programme Node.js. La connexion WhatsApp produit des événements (un message, un membre qui arrive ou qui part). Le moteur les fait passer par les règles du groupe, puis par le plugin concerné, qui déclenche une action. L’interface web ne traite aucun message : elle enregistre une configuration, et le moteur l’applique.',
      parts: [
        { name: 'Connexion', text: 'Session WhatsApp via Baileys, reconnexion.' },
        { name: 'Moteur', text: 'Événements, règles, plugins, journaux.' },
        { name: 'Plateforme web', text: 'Réglages, opérations, marketplace d’agents.' },
      ],
    },

    sections: [
      {
        type: 'flow',
        title: 'Du message à l’action',
        steps: [
          { label: 'Événement', text: 'WhatsApp signale un message, une arrivée ou un départ.' },
          { label: 'Règles', text: 'Les paramètres du groupe disent ce qui doit se passer.' },
          { label: 'Plugin', text: 'Le plugin concerné fait le traitement.' },
          { label: 'Action', text: 'Une réponse, une opération sur un membre, ou rien.' },
        ],
      },
      {
        type: 'board',
        title: 'Où en est le projet',
        columns: [
          {
            label: 'Fonctionne aujourd’hui',
            items: ['Connexion WhatsApp via Baileys', 'Traitement des événements', 'Gestion des membres', 'Règles et réponses automatiques', 'Plugins', 'Connexion par e-mail', 'Journaux'],
          },
          {
            label: 'En cours de refonte',
            items: ['Interface web à la place des commandes', 'Agents commerciaux configurables', 'Marketplace d’assistants'],
          },
        ],
      },
    ],

    decisions: [
      { title: 'L’interface écrit, le moteur applique', text: 'Séparer la configuration du traitement garde le temps réel indépendant de l’interface web.' },
      { title: 'Des plugins plutôt qu’un bloc', text: 'Ajouter un comportement ne demande pas de toucher au cœur du programme.' },
      { title: 'Ne rien casser pendant la refonte', text: 'Les groupes déjà configurés gardent leurs automatisations, et la connexion par e-mail reste en place.' },
    ],

    challenges: [
      { title: 'Une session instable par nature', text: 'Déconnexions et reconnexions arrivent régulièrement. Elles doivent être gérées et visibles.' },
      { title: 'Les rafales de messages', text: 'Un groupe actif envoie beaucoup d’événements d’un coup. Je limite les requêtes pour protéger la base de données.' },
    ],

    gallery: [],
  },

  /* ================================================================
   * BOTHUB
   * ================================================================ */
  {
    slug: 'bothub',
    name: 'Bothub',
    detail: true,
    featured: true,
    summary: 'Mon panneau personnel pour déployer et surveiller mes projets : sites, bots, API.',
    categories: ['tools', 'web'],
    stack: ['JavaScript', 'Node.js', 'Docker', 'Nginx', 'PM2', 'Supabase'],
    status: { label: 'Usage personnel', tone: 'neutral' },
    links: [],
    cover: 'containers',
    role: 'Conception, développement, exploitation',

    intro:
      'Bothub est l’outil que j’utilise pour faire tourner mes propres projets. Depuis un seul panneau web, je crée un projet (site, bot WhatsApp ou Telegram, API, application), je le déploie, je le redémarre, je l’arrête et je lis ses journaux. Ce n’est pas un service commercial : c’est mon outil de travail.',
    problem:
      'Plus j’avais de projets, plus chacun se lançait d’une façon différente. Un bot, une API et un site n’ont pas les mêmes besoins en ports, en domaines ou en stockage. Chaque déploiement devenait une suite de commandes à retrouver, et chaque panne une recherche dans des fichiers de journaux.',

    features: [
      { title: 'Tableau de bord', text: 'L’état de chaque projet en un coup d’œil : ce qui tourne, ce qui est arrêté, ce qui pose problème.' },
      { title: 'Création de projet', text: 'On choisit le type de projet et son environnement, puis on renseigne sa configuration.' },
      { title: 'Déployer, redémarrer, arrêter', text: 'Les opérations courantes se font en un clic, avec un retour d’état lisible au lieu d’une sortie de terminal.' },
      { title: 'Journaux', text: 'Les journaux de chaque projet se lisent depuis sa fiche, sans se connecter au serveur.' },
      { title: 'Domaines et ports', text: 'Le panneau attribue les ports et rattache les domaines. Aucun projet ne s’expose tout seul.' },
      { title: 'Données conservées', text: 'Chaque projet a son propre espace de stockage, qui survit aux redémarrages.' },
    ],

    built: {
      text:
        'Chaque projet tourne dans son propre conteneur Docker, isolé des autres. Une API Node.js reçoit les demandes du panneau, les vérifie, enregistre l’état dans Supabase et pilote Docker. Nginx sert de porte d’entrée unique vers l’extérieur. PM2 surveille les services du panneau lui-même, séparément des projets qu’il héberge.',
      parts: [
        { name: 'Panneau web', text: 'Tableau de bord, fiches, journaux.' },
        { name: 'API', text: 'Validation, suivi des états, pilotage des conteneurs.' },
        { name: 'Conteneurs', text: 'Un par projet, ressources limitées.' },
        { name: 'Nginx', text: 'Domaines et redirection vers les ports attribués.' },
      ],
    },

    sections: [
      {
        type: 'list',
        title: 'Règles d’isolation',
        items: [
          'Un conteneur par projet.',
          'Des réseaux internes : un projet ne peut pas atteindre les autres.',
          'Des limites de ressources pour chaque conteneur.',
          'Aucune commande système exposée dans l’interface.',
          'Les journaux des projets et ceux du panneau sont séparés.',
        ],
      },
    ],

    decisions: [
      { title: 'Isoler par défaut', text: 'Un projet qui plante ne doit pas entraîner les autres. Chaque conteneur a son réseau, ses limites et son stockage.' },
      { title: 'Montrer des actions, pas des commandes', text: 'L’interface propose « déployer », « redémarrer », « arrêter ». Le détail technique reste dans l’API.' },
      { title: 'Une base comme référence', text: 'L’état des projets est enregistré dans Supabase. Le panneau lit cet état au lieu d’interroger le système à chaque affichage.' },
    ],

    challenges: [
      { title: 'Des projets très différents', text: 'Le modèle de projet doit couvrir un bot comme un site, sans devenir trop vague pour être utile.' },
      { title: 'Isoler sans compliquer', text: 'Réseaux, limites et stockage s’appliquent automatiquement, pour que créer un projet reste simple.' },
    ],

    gallery: [],
  },

  /* ================================================================
   * BIZGAB
   * ================================================================ */
  {
    slug: 'bizgab',
    name: 'Bizgab',
    detail: true,
    featured: true,
    summary: 'Une marketplace gabonaise où des vendeurs publient leurs articles et où les acheteurs les contactent.',
    categories: ['web'],
    stack: [],
    status: null,
    links: [],
    cover: 'market',
    role: 'Conception et développement',

    intro:
      'Bizgab est une marketplace pour le Gabon. Les vendeurs publient leurs articles avec des photos, un prix et une catégorie. Les acheteurs parcourent les offres et contactent directement le vendeur.',
    problem:
      'Au niveau local, beaucoup de ventes passent par des canaux dispersés : les offres se perdent, les prix ne sont pas toujours indiqués, et on ne sait pas toujours à qui on parle. Je voulais un endroit clair pour publier et pour chercher.',

    features: [
      { title: 'Publication d’annonces', text: 'Un titre, une description, une catégorie, un prix et des photos.' },
      { title: 'Catégories', text: 'Les annonces sont rangées par catégorie pour faciliter la recherche.' },
      { title: 'Fiches produits', text: 'Une page par article, avec les photos en premier, le prix et le vendeur.' },
      { title: 'Profils vendeurs', text: 'Chaque vendeur a un profil qui regroupe ses annonces et ses informations de contact.' },
    ],

    built: {
      text:
        'Tout tourne autour de trois éléments : l’annonce, la catégorie et le vendeur. La publication crée des annonces, le catalogue les liste, la fiche les détaille et le profil les regroupe. Les deux côtés du site lisent et écrivent les mêmes données, ce qui garde l’ensemble cohérent.',
      parts: [
        { name: 'Espace vendeur', text: 'Profil, création d’annonces.' },
        { name: 'Catalogue', text: 'Catégories, listes, fiches.' },
        { name: 'Mise en relation', text: 'Contact direct avec le vendeur.' },
      ],
    },

    sections: [
      {
        type: 'journeys',
        title: 'Deux parcours',
        columns: [
          { label: 'Vendeur', steps: ['Créer son profil', 'Publier un article', 'Ajouter catégorie, prix et photos', 'Être contacté'] },
          { label: 'Acheteur', steps: ['Parcourir les offres', 'Ouvrir une fiche', 'Voir le profil du vendeur', 'Le contacter'] },
        ],
      },
      {
        type: 'scope',
        title: 'Ce que Bizgab est, et ce qu’il n’est pas',
        is: ['Une plateforme de vente : chaque article a un prix.', 'Une mise en relation entre vendeurs et acheteurs.'],
        isnot: ['Un système de troc.', 'Un service de paiement, de commande ou de livraison.'],
      },
    ],

    decisions: [
      { title: 'L’annonce au centre', text: 'Chaque écran part de l’annonce : on la crée, on la liste, on la détaille.' },
      { title: 'Les photos d’abord', text: 'Sur une marketplace, c’est l’image qui fait cliquer. Les fiches lui donnent la place principale.' },
      { title: 'Un prix toujours affiché', text: 'C’est ce qui distingue clairement une vente d’un échange.' },
    ],

    challenges: [
      { title: 'Des annonces complètes', text: 'Une annonce sans prix ou sans photo dessert tout le catalogue.' },
      { title: 'La confiance', text: 'L’acheteur doit savoir à qui il s’adresse : le profil du vendeur est visible depuis chaque annonce.' },
      { title: 'Le téléphone', text: 'Le site se consulte surtout sur mobile : listes et photos doivent rester légères.' },
    ],

    gallery: [],
  },

  /* ================================================================
   * LLAMABUZZ
   * ================================================================ */
  {
    slug: 'llamabuzz',
    // Spelling to confirm against the project's own resources (Llamabuzz / Llamabuz).
    name: 'Llamabuzz',
    detail: true,
    featured: false,
    summary: 'Une plateforme web avec connexion Google, gestion des comptes et outils d’administration.',
    categories: ['web'],
    stack: ['JavaScript', 'Node.js', 'PM2', 'Google OAuth'],
    status: null,
    links: [],
    cover: 'access',
    role: 'Architecture et développement',

    intro:
      'Llamabuzz est une plateforme web composée d’une interface, d’un backend Node.js et d’outils d’administration. La connexion se fait avec un compte Google, et chaque action est contrôlée par le serveur.',
    problem:
      'Une plateforme qui gère des comptes doit toujours savoir qui est l’utilisateur, ce qu’il a le droit de faire, et séparer ce que fait l’administration de ce que font les utilisateurs. Je voulais que ces règles soient faciles à suivre, même quand le projet grandit.',

    features: [
      { title: 'Connexion avec Google', text: 'L’identification passe par Google OAuth : la plateforme ne stocke pas de mot de passe pour ce parcours.' },
      { title: 'Comptes et droits', text: 'Chaque compte a des droits, vérifiés par le serveur à chaque action.' },
      { title: 'Administration', text: 'Des outils réservés à l’administration, séparés de l’espace utilisateur.' },
      { title: 'Rôles utilisateur et administrateur', text: 'Deux niveaux de droits distincts, appliqués par le backend.', verify: true },
      { title: 'Mobile Money et retraits', text: 'Des retraits via Mobile Money.', verify: true },
    ],

    built: {
      text:
        'L’interface ne contient aucune règle d’accès : elle demande, le serveur décide. Les services externes, à commencer par Google OAuth, sont isolés dans des modules dédiés, pour pouvoir les remplacer sans toucher au reste. PM2 surveille et relance le backend.',
      parts: [
        { name: 'Interface', text: 'Espace utilisateur et administration.' },
        { name: 'Backend', text: 'API Node.js, sessions, droits.' },
        { name: 'Intégrations', text: 'Google OAuth et services externes.' },
      ],
    },

    sections: [
      {
        type: 'flow',
        title: 'La connexion',
        steps: [
          { label: 'Demande', text: 'L’utilisateur clique sur « Se connecter ».' },
          { label: 'Google', text: 'Il s’identifie auprès de Google.' },
          { label: 'Serveur', text: 'Le backend vérifie et retrouve le compte.' },
          { label: 'Droits', text: 'L’interface affiche ce que le compte peut faire.' },
        ],
      },
    ],

    decisions: [
      { title: 'Déléguer l’identification', text: 'Passer par Google évite de stocker des mots de passe.' },
      { title: 'Le serveur décide', text: 'Aucun contrôle de droits n’est confié au navigateur.' },
      { title: 'Des intégrations séparées', text: 'Changer de service externe ne touche ni l’interface ni la logique de la plateforme.' },
    ],

    challenges: [
      { title: 'Garder des frontières nettes', text: 'Les couches doivent rester séparées à mesure que des fonctions s’ajoutent.' },
      { title: 'Aucun contournement', text: 'Aucun chemin ne doit permettre d’éviter le contrôle des droits.' },
    ],

    gallery: [],
  },

  /* ================================================================
   * Projects without a detail page
   * ================================================================ */
  {
    slug: 'bots',
    name: 'Bots WhatsApp et Telegram',
    detail: false,
    summary:
      'J’ai écrit plusieurs bots WhatsApp avec la bibliothèque Baileys, ainsi que des bots Telegram. Kewaa est le plus abouti d’entre eux.',
    categories: ['bots'],
    stack: ['Baileys'],
    related: 'kewaa',
  },
  {
    slug: 'iptv',
    name: 'IPTV',
    detail: false,
    summary: 'Un projet autour de la lecture de chaînes de télévision diffusées par Internet.',
    categories: ['other'],
    stack: [],
  },
  {
    slug: 'logiciels',
    name: 'Projets logiciels',
    detail: false,
    summary: 'Différents programmes et outils en dehors du web, dans les langages que j’utilise : C, C++, Python et JavaScript.',
    categories: ['tools', 'other'],
    stack: [],
    link: 'github',
  },
];

/** Resolve `verify` flags according to settings. */
export function isVisible(item, revealUnverified = false) {
  if (item && typeof item === 'object' && item.verify) return revealUnverified;
  return true;
}

export const caseStudies = projects.filter((p) => p.detail);

export function getProject(slug) {
  return caseStudies.find((p) => p.slug === slug) || null;
}

export default projects;
