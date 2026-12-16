/**
 * data/projects.js — case studies
 * ------------------------------------------------------------------
 * Every project page (/pages/project.html?slug=…) and every project tile
 * is generated from this file. Content is written per project: nothing is
 * shared between case studies except the structure.
 *
 * Conventions
 *  - `year`, `status`, `links`, `gallery`, `demos`: leave empty/null when unknown.
 *    Empty fields are not rendered — no placeholder is ever shown to visitors.
 *  - `verify: true` marks a fact that must be confirmed by the owner before
 *    publication. Flagged items stay hidden while `settings.content.revealUnverified`
 *    is false. See README › "Points à confirmer".
 *  - `gallery` accepts real visuals: { src, alt, caption, width, height }.
 *    While empty, the page shows generated graphic plates, captioned as such.
 *  - `cover.motif` selects the generative composition (scripts/covers.js).
 *
 * Section types used in `sections`:
 *  split · list · flow · endpoints · anatomy · states · board · journeys · scope
 */

export const categories = [
  { id: 'all', label: 'Tous' },
  { id: 'platforms', label: 'Plateformes' },
  { id: 'applications', label: 'Applications' },
  { id: 'api', label: 'API & Backend' },
  { id: 'infrastructure', label: 'Infrastructure' },
  { id: 'experiments', label: 'Expérimentations' },
];

export const statusTones = {
  live: 'En ligne',
  internal: 'Usage personnel',
  redesign: 'Refonte en cours',
};

export const projects = [
  /* ================================================================
   * 01 — BOTHUB
   * ================================================================ */
  {
    slug: 'bothub',
    index: '01',
    name: 'Bothub',
    kicker: 'Plateforme personnelle de gestion et d’hébergement de projets',
    categories: ['infrastructure', 'platforms'],
    stack: ['Node.js', 'Docker', 'Nginx', 'PM2', 'Supabase'],
    status: { label: 'Usage personnel', tone: 'internal' },
    year: null,
    featured: true,
    size: 'xl',
    links: [],
    cover: { motif: 'containers' },
    role: 'Conception, architecture, développement, exploitation',

    intro:
      'Bothub centralise dans un seul panneau web la création, le déploiement et l’exploitation de projets de natures différentes : sites web, bots WhatsApp ou Telegram, applications backend, API et applications complètes.',
    summary:
      'Inspirée de certains principes des panneaux de gestion de serveurs, Bothub n’est ni un SaaS commercial, ni un hébergeur public, ni une plateforme de vente de bots. C’est un outil de travail : une couche d’administration simplifiée posée sur une infrastructure conteneurisée, pensée pour gérer ses propres projets sans manipuler directement le système.',

    context:
      'Multiplier les projets, c’est multiplier les façons de les lancer. Un site, un bot connecté à une messagerie, une API Node.js et une application complète n’ont ni le même cycle de vie, ni les mêmes besoins en ports, en domaines, en stockage ou en supervision. Sans outil commun, chaque déploiement devient une suite de commandes à retrouver, chaque redémarrage une intervention manuelle et chaque journal un fichier à chercher.',
    problem:
      'Comment exploiter de nombreux projets hétérogènes sur une même infrastructure, en les gardant isolés les uns des autres, sans exposer les commandes système et sans transformer chaque opération courante en séance de maintenance ?',
    vision:
      'Faire de l’infrastructure un produit. Chaque projet devient une entité lisible — un état, une configuration, un environnement d’exécution, des journaux, un domaine — et les opérations courantes tiennent en une action : déployer, redémarrer, arrêter, consulter.',

    objectives: [
      'Centraliser la gestion de projets de natures différentes dans un panneau unique.',
      'Isoler chaque projet dans son propre environnement d’exécution conteneurisé.',
      'Rendre les opérations courantes accessibles sans exposer les commandes système.',
      'Encadrer les ressources consommées par chaque projet.',
      'Contrôler l’attribution des ports et le rattachement des domaines.',
      'Séparer structurellement les journaux des applications et ceux de la plateforme.',
    ],

    features: [
      { title: 'Panneau web', text: 'Point d’entrée unique : accès sécurisé, navigation entre les projets, opérations et journaux au même endroit.' },
      { title: 'Tableau de bord', text: 'Vue d’ensemble des projets et de leurs états de fonctionnement, pour savoir d’un coup d’œil ce qui tourne, ce qui est arrêté et ce qui demande une intervention.' },
      { title: 'Création de projet', text: 'Un parcours qui déclare le projet, son type — site web, bot WhatsApp ou Telegram, backend, API, application complète — et son environnement d’exécution.' },
      { title: 'Gestion des applications', text: 'Chaque projet dispose de sa fiche : configuration, variables d’environnement, environnement d’exécution, domaine, port attribué, volumes.' },
      { title: 'Cycle de vie', text: 'Déploiement, redémarrage et arrêt depuis l’interface, avec un retour d’état explicite plutôt qu’une sortie de terminal brute.' },
      { title: 'Logs applicatifs', text: 'Les journaux produits par chaque application déployée se consultent depuis sa fiche, sans accès au serveur.' },
      { title: 'Domaines & ports', text: 'Les ports sont attribués par la plateforme et les domaines rattachés via le reverse proxy : aucun projet ne s’expose lui-même.' },
      { title: 'Données persistantes', text: 'Des volumes dédiés conservent les données de chaque projet au-delà des redémarrages et des redéploiements.' },
    ],

    subsystems: [
      { name: 'Interface d’administration', role: 'Présentation', items: ['Tableau de bord', 'Fiches projets', 'Formulaires de configuration', 'Visionneuse de journaux'] },
      { name: 'API de la plateforme', role: 'Orchestration · Node.js', items: ['Validation des demandes', 'Traduction en opérations conteneurs', 'Suivi des états', 'Contrôle des droits'] },
      { name: 'Moteur d’exécution', role: 'Conteneurs · Docker', items: ['Un conteneur par projet', 'Réseaux internes', 'Ressources limitées', 'Volumes persistants'] },
      { name: 'Routage', role: 'Exposition · Nginx', items: ['Reverse proxy', 'Rattachement des domaines', 'Redirection vers les ports attribués'] },
      { name: 'Processus', role: 'Supervision · PM2', items: ['Services de la plateforme', 'Relance automatique', 'Journaux internes'] },
      { name: 'Données', role: 'État · Supabase', items: ['Projets et configurations', 'États de fonctionnement', 'Métadonnées d’exploitation'] },
    ],

    architecture: {
      text:
        'Bothub sépare la décision de l’exécution. L’interface ne parle qu’à l’API de la plateforme ; l’API valide la demande, enregistre l’état dans Supabase, puis pilote Docker. Nginx n’expose vers l’extérieur que ce qui doit l’être. Aucun projet ne connaît les autres.',
      layers: [
        { name: 'Interface', nodes: ['Panneau web', 'Tableau de bord', 'Journaux'] },
        { name: 'Plateforme', nodes: ['API Node.js', 'PM2', 'Supabase'] },
        { name: 'Exécution', nodes: ['Docker', 'Réseaux internes', 'Volumes'] },
        { name: 'Exposition', nodes: ['Nginx', 'Domaines', 'Ports attribués'] },
      ],
    },

    sections: [
      {
        type: 'flow',
        title: 'Cycle de vie d’un projet',
        intro: 'L’interface traduit chaque opération en transition d’état. Le visiteur du panneau voit un état, jamais une commande.',
        steps: [
          { label: 'Création', text: 'Type, environnement d’exécution, configuration.' },
          { label: 'Déploiement', text: 'Conteneur créé, réseau interne, volume, port.' },
          { label: 'En fonctionnement', text: 'Domaine routé par Nginx, journaux disponibles.' },
          { label: 'Redémarrage', text: 'Relance du conteneur sans toucher aux autres projets.' },
          { label: 'Arrêt', text: 'Le projet s’arrête, ses données persistantes restent.' },
        ],
      },
      {
        type: 'split',
        title: 'Deux familles de journaux',
        intro: 'Mélanger les journaux des applications et ceux de la plateforme rend les deux inexploitables. La séparation est structurelle.',
        columns: [
          { label: 'Logs applicatifs', text: 'Produits par les projets déployés. Ils appartiennent au projet, se consultent depuis sa fiche et servent à comprendre son comportement.' },
          { label: 'Logs plateforme', text: 'Produits par Bothub : opérations, erreurs d’orchestration, maintenance. Ils servent à exploiter la plateforme et ne sont jamais mêlés aux journaux des projets.' },
        ],
      },
      {
        type: 'list',
        title: 'Exigences de sécurité et d’isolation',
        items: [
          'Chaque projet s’exécute dans un conteneur distinct.',
          'Des réseaux internes empêchent un projet d’atteindre les autres.',
          'Les ressources de chaque conteneur sont limitées.',
          'Ports et domaines sont attribués et contrôlés par la plateforme.',
          'Aucune commande système n’est exposée dans l’interface.',
          'Les détails d’infrastructure — adresses, chemins, identifiants — ne sont jamais publiés.',
        ],
      },
    ],

    decisions: [
      { title: 'Un conteneur par projet', text: 'L’isolation est la règle par défaut : système de fichiers, réseau et limites propres à chaque projet. Un projet défaillant ne peut pas entraîner les autres.' },
      { title: 'Nginx en frontal', text: 'Un reverse proxy unique gère l’exposition des domaines et redirige vers les ports attribués. Les conteneurs ne sont pas joignables directement.' },
      { title: 'PM2 pour la plateforme elle-même', text: 'Les services de Bothub sont supervisés séparément des applications hébergées : la plateforme se relance indépendamment de ce qu’elle exécute.' },
      { title: 'Supabase comme source de vérité', text: 'Projets, configurations et états sont décrits en base. L’interface lit un état cohérent au lieu d’interroger le système à chaque affichage.' },
      { title: 'Une administration volontairement simplifiée', text: 'L’interface expose des intentions — déployer, redémarrer, arrêter — et non des commandes. Les détails internes restent internes.' },
    ],

    challenges: [
      { title: 'L’hétérogénéité', text: 'Un bot de messagerie, une API et un site n’ont ni le même point d’entrée ni les mêmes besoins réseau. Le modèle de projet doit être assez générique pour tous les couvrir, assez précis pour rester utile.' },
      { title: 'Isoler sans complexifier', text: 'Réseaux internes, limites et volumes doivent s’appliquer systématiquement sans que créer un projet devienne un exercice d’infrastructure.' },
      { title: 'La maintenance', text: 'Mises à jour, nettoyages et redémarrages de la plateforme doivent se faire sans interrompre les projets qui n’en dépendent pas.' },
    ],

    contribution: [
      'Conception du produit et du modèle de projet.',
      'Architecture de la plateforme et de son isolation.',
      'Développement de l’interface d’administration et de l’API.',
      'Intégration de Docker, Nginx, PM2 et Supabase.',
      'Exploitation et maintenance.',
    ],

    gallery: [],
    demos: [],
  },

  /* ================================================================
   * 02 — SILLON (xillon.site)
   * ================================================================ */
  {
    slug: 'sillon',
    index: '02',
    name: 'Sillon',
    kicker: 'Plateforme musicale web — découverte, écoute, bibliothèque',
    categories: ['platforms', 'applications'],
    stack: ['Node.js', 'Supabase', 'Cloudflare R2', 'Capacitor', 'IndexedDB', 'AES-256-GCM', 'Android Keystore'],
    status: { label: 'En ligne', tone: 'live' },
    year: null,
    featured: true,
    size: 'l',
    links: [{ label: 'xillon.site', url: 'https://xillon.site' }],
    related: ['sillon-api'],
    cover: { motif: 'grooves' },
    role: 'Conception produit, interface, lecteur, architecture mobile',

    intro:
      'Sillon est une plateforme musicale web à l’identité propre : un catalogue d’artistes, d’albums et de morceaux, une expérience de découverte et un lecteur audio persistant.',
    summary:
      'Le produit principal, publié sur xillon.site, s’appuie sur une API musicale indépendante — api.xillon.site — documentée dans sa propre étude de cas. Sillon porte l’expérience : parcourir, rechercher, écouter, enchaîner. L’application mobile, construite avec Capacitor, ajoute l’écoute hors ligne avec un stockage local chiffré.',

    context:
      'Écouter de la musique sur le web, c’est souvent naviguer entre des pages qui coupent la lecture, attendre des listes qui ne finissent pas de charger, ou perdre sa file d’attente au premier changement de vue. L’écoute est fragile précisément là où elle devrait être la plus continue.',
    problem:
      'Construire une expérience musicale fluide — découverte, recherche, fiches, lecture — qui reste stable face aux aléas du réseau et des flux audio, qui fonctionne réellement sur mobile, et qui ne mélange pas les responsabilités de l’interface avec celles du service musical.',
    vision:
      'Un lieu d’écoute avec sa propre identité, où la musique ne s’arrête pas quand on navigue, où chaque état — chargement, erreur, liste vide — est conçu, et où le mobile n’est pas une version réduite du web.',

    objectives: [
      'Rendre la découverte et la recherche rapides dans tout le catalogue.',
      'Présenter artistes, albums et morceaux dans des fiches structurées.',
      'Maintenir un lecteur persistant et une file d’attente continue.',
      'Charger le catalogue progressivement pour préserver la fluidité.',
      'Traiter explicitement les erreurs réseau, les erreurs audio et les listes vides.',
      'Proposer sur mobile une écoute hors ligne sécurisée.',
    ],

    features: [
      { title: 'Découverte', text: 'Une entrée éditoriale dans le catalogue, pensée pour faire circuler entre artistes, albums et morceaux.' },
      { title: 'Recherche & résultats', text: 'Une recherche transversale dont les résultats distinguent artistes, albums et morceaux, chacun menant à sa fiche.' },
      { title: 'Tendances', text: 'Une sélection de tendances affichée lorsque le service musical en fournit ; absente sinon, sans écran vide trompeur.' },
      { title: 'Fiches artistes', text: 'Identité de l’artiste, albums et morceaux associés, point de départ de la lecture.' },
      { title: 'Fiches albums', text: 'Métadonnées de l’album et liste ordonnée de ses morceaux, lisible et jouable directement.' },
      { title: 'Listes de morceaux', text: 'Un format unique de liste, réutilisé dans les fiches et les résultats, qui alimente la file d’attente.' },
      { title: 'Lecteur persistant', text: 'Le lecteur vit au-dessus de la navigation : il conserve le morceau courant et la file d’attente lorsque l’architecture permet la continuité entre les pages.' },
      { title: 'Écoute hors ligne', text: 'Sur mobile, des morceaux peuvent être conservés localement dans un format chiffré, lisible uniquement par l’application.' },
    ],

    subsystems: [
      { name: 'Interface web', role: 'xillon.site', items: ['Découverte', 'Recherche', 'Fiches artistes & albums', 'États de chargement et d’erreur'] },
      { name: 'Lecteur', role: 'Audio persistant', items: ['Lecture / pause', 'Précédent / suivant', 'Progression & volume', 'File d’attente'] },
      { name: 'Application mobile', role: 'Capacitor', items: ['Interface adaptée au tactile', 'Écoute hors ligne', 'Stockage IndexedDB chiffré', 'Clés dans le Keystore Android'] },
      { name: 'Service musical', role: 'api.xillon.site', items: ['Recherche & tendances', 'Résolution et diffusion des flux', 'Paroles', 'Proxy'] },
    ],

    architecture: {
      text:
        'L’interface ne sait pas d’où vient la musique : elle consomme l’API musicale et se concentre sur l’expérience. Le lecteur est isolé du reste de l’interface pour survivre à la navigation. Sur mobile, Capacitor réutilise l’interface web et lui donne accès au stockage local et au Keystore Android.',
      layers: [
        { name: 'Interfaces', nodes: ['Web · xillon.site', 'Mobile · Capacitor'] },
        { name: 'Expérience', nodes: ['Lecteur persistant', 'File d’attente', 'Catalogue progressif'] },
        { name: 'Services', nodes: ['API · api.xillon.site', 'Supabase · métadonnées'] },
        { name: 'Stockage', nodes: ['Cloudflare R2', 'IndexedDB chiffrée'] },
      ],
    },

    sections: [
      {
        type: 'anatomy',
        title: 'Anatomie du lecteur',
        intro: 'Le lecteur est le seul composant qui ne doit jamais disparaître. Chaque commande a un rôle précis et un état visible.',
        items: [
          { label: 'Lecture / Pause', text: 'Commande principale, toujours atteignable, au clavier comme au toucher.' },
          { label: 'Précédent', text: 'Revient au morceau précédent de la file.' },
          { label: 'Suivant', text: 'Passe au morceau suivant de la file.' },
          { label: 'Progression', text: 'Position dans le morceau, consultable et déplaçable.' },
          { label: 'Volume', text: 'Réglage indépendant du morceau joué.' },
          { label: 'Morceau courant', text: 'Titre, artiste et visuel du morceau en lecture.' },
          { label: 'File d’attente', text: 'Ordre de lecture construit depuis les listes, fiches et résultats.' },
          { label: 'Continuité', text: 'Le lecteur persiste entre les pages lorsque l’architecture le permet.' },
        ],
      },
      {
        type: 'states',
        title: 'Des états conçus, pas subis',
        intro: 'Le réseau échoue, un flux peut être indisponible, une liste peut être vide. Chaque cas possède une réponse visuelle dédiée.',
        items: [
          { label: 'Chargement', text: 'Le catalogue arrive par lots ; des emplacements stables évitent les sauts de mise en page.', tone: 'neutral' },
          { label: 'Erreur réseau', text: 'Message explicite et possibilité de relancer, sans perdre le contexte de navigation.', tone: 'warn' },
          { label: 'Erreur audio', text: 'Un flux indisponible est signalé comme tel. Pas de source de repli silencieuse : ce qui est annoncé est ce qui est joué.', tone: 'warn' },
          { label: 'Liste vide', text: 'Une recherche sans résultat ou une section sans contenu affiche un état clair, jamais un écran blanc.', tone: 'neutral' },
        ],
      },
      {
        type: 'flow',
        title: 'Écoute hors ligne sécurisée',
        intro: 'Sur Android, un morceau conservé pour l’écoute hors ligne n’est jamais stocké en clair.',
        steps: [
          { label: 'Flux audio', text: 'Le morceau est récupéré depuis le service musical.' },
          { label: 'Blocs de 256 Kio', text: 'Le traitement se fait par blocs : la mémoire reste bornée, quelle que soit la durée.' },
          { label: 'AES-256-GCM', text: 'Chaque bloc est chiffré et authentifié.' },
          { label: 'IndexedDB · .sln', text: 'Les blocs sont rangés localement dans le format sécurisé .sln.' },
          { label: 'Keystore Android', text: 'La clé est protégée par le Keystore du système, hors du stockage de l’application.' },
        ],
      },
      {
        type: 'split',
        title: 'Deux produits, deux responsabilités',
        intro: 'Sillon et son API sont connectés, mais distincts. Ils ne partagent ni le même périmètre, ni les mêmes contraintes.',
        columns: [
          { label: 'xillon.site', title: 'Sillon', text: 'Le produit : identité, découverte, fiches, lecteur, mobile. Il consomme l’API comme un client.' },
          { label: 'api.xillon.site', title: 'Sillon API', text: 'Le service musical : recherche, tendances, flux, paroles, proxy. Il a sa propre responsabilité technique.', link: { label: 'Étude de cas de l’API', href: '/pages/project.html?slug=sillon-api' } },
        ],
      },
    ],

    decisions: [
      { title: 'Séparer le produit de l’API', text: 'L’interface et le service musical évoluent à des rythmes différents. Les séparer permet de faire évoluer l’un sans fragiliser l’autre.' },
      { title: 'Un lecteur hors du cycle des pages', text: 'Le lecteur est traité comme une couche persistante plutôt que comme un élément de page, pour que la navigation n’interrompe pas l’écoute.' },
      { title: 'Chargement progressif du catalogue', text: 'Les listes arrivent par lots, ce qui garde l’interface réactive et limite la mémoire consommée sur mobile.' },
      { title: 'Aucun repli silencieux sur les flux audio', text: 'Lorsqu’un flux concerné échoue, l’erreur est remontée et affichée. Remplacer discrètement la source rendrait le comportement imprévisible.' },
      { title: 'Chiffrement par blocs', text: 'Découper en blocs de 256 Kio permet d’écrire et de lire progressivement sans charger un fichier entier en mémoire.' },
      { title: 'Cloudflare R2 pour les ressources', text: 'Les ressources concernées sont servies depuis un stockage objet, découplé du serveur applicatif.' },
    ],

    challenges: [
      { title: 'La continuité d’écoute', text: 'Garder un morceau et une file d’attente stables pendant que l’interface change autour d’eux.' },
      { title: 'La mémoire sur mobile', text: 'Un catalogue volumineux et des fichiers audio lourds sur des appareils contraints : d’où le chargement progressif et le traitement par blocs.' },
      { title: 'L’imprévisibilité du réseau', text: 'Chaque appel peut échouer. L’interface doit le dire clairement, sans perdre l’état de l’utilisateur.' },
      { title: 'La sécurité hors ligne', text: 'Conserver des morceaux localement sans les exposer : chiffrement authentifié et clés confiées au système.' },
    ],

    contribution: [
      'Conception du produit et de son identité.',
      'Interfaces de découverte, de recherche et de fiches.',
      'Lecteur persistant et file d’attente.',
      'Architecture mobile avec Capacitor et stockage hors ligne chiffré.',
    ],

    gallery: [],
    demos: [],
  },

  /* ================================================================
   * 03 — SILLON API (api.xillon.site)
   * ================================================================ */
  {
    slug: 'sillon-api',
    index: '03',
    name: 'Sillon API',
    kicker: 'API musicale indépendante — api.xillon.site',
    categories: ['api'],
    stack: ['Node.js', 'Supabase', 'Cloudflare R2'],
    status: { label: 'En ligne', tone: 'live' },
    year: null,
    featured: false,
    size: 'm',
    domain: 'api.xillon.site',
    links: [],
    related: ['sillon'],
    cover: { motif: 'routes' },
    role: 'Conception et développement du service',

    intro:
      'L’API de Sillon est un service musical indépendant : recherche, tendances, résolution et diffusion de flux, téléchargement, paroles et proxy. Elle est connectée au site, mais porte sa propre responsabilité technique.',
    summary:
      'Servie depuis api.xillon.site, elle est construite en Node.js et s’appuie sur Supabase pour les métadonnées et les index du catalogue. Son périmètre est strictement musical : elle ne fournit aucune fonctionnalité d’intelligence artificielle.',

    context:
      'Une interface musicale a besoin de beaucoup plus qu’une liste de fichiers : retrouver un morceau, connaître ses métadonnées, résoudre une source, diffuser un flux, afficher des paroles. Placer toute cette logique dans l’interface la rendrait lourde, fragile et impossible à réutiliser.',
    problem:
      'Offrir un point d’accès unique, stable et documentable à toutes les opérations musicales, sans exposer de jetons ou d’URL temporaires, et sans mêler à ce service des responsabilités qui ne sont pas les siennes.',
    vision:
      'Une API au périmètre net : tout ce qui concerne la musique, rien d’autre. Chaque route a un rôle, chaque erreur est explicite, et les clients — web ou mobile — consomment le même contrat.',

    objectives: [
      'Centraliser la recherche, les tendances et les métadonnées du catalogue.',
      'Résoudre et diffuser les flux audio de manière contrôlée.',
      'Servir les paroles et les téléchargements depuis le même service.',
      'Ne jamais exposer de jeton ni d’URL temporaire au client.',
      'Rester dédiée à la musique, indépendamment de l’interface.',
    ],

    features: [
      { title: 'Recherche', text: 'Interrogation du catalogue par les index de recherche, avec des résultats typés.' },
      { title: 'Tendances', text: 'Une sélection de tendances, fournie lorsqu’elle est disponible.' },
      { title: 'Flux audio', text: 'Diffusion des morceaux, sans source de repli sur les flux concernés.' },
      { title: 'Résolution', text: 'Transformation d’une référence externe en ressource audio exploitable.' },
      { title: 'Paroles', text: 'Récupération des paroles associées à un morceau.' },
      { title: 'Proxy', text: 'Relais des ressources distantes pour le client, sans exposer les adresses temporaires.' },
    ],

    subsystems: [
      { name: 'Routage', role: 'Node.js', items: ['Routes /api/*', 'Validation des paramètres', 'Réponses d’erreur explicites'] },
      { name: 'Catalogue', role: 'Supabase', items: ['Métadonnées', 'Index de catalogue', 'Services de recherche'] },
      { name: 'Flux', role: 'Audio', items: ['Résolution des sources', 'Diffusion', 'Téléchargement'] },
      { name: 'Ressources', role: 'Cloudflare R2', items: ['Stockage objet des ressources concernées'] },
    ],

    architecture: {
      text:
        'Les clients ne connaissent que les routes /api/*. Derrière, l’API interroge Supabase pour le catalogue, résout les sources et diffuse les flux. Les éléments sensibles — jetons, adresses temporaires — restent côté serveur.',
      layers: [
        { name: 'Clients', nodes: ['xillon.site', 'Application mobile'] },
        { name: 'API · Node.js', nodes: ['search', 'trending', 'stream', 'ytplay', 'yt-resolve', 'download', 'lyrics', 'proxy'] },
        { name: 'Catalogue', nodes: ['Supabase', 'Métadonnées', 'Index'] },
        { name: 'Ressources', nodes: ['Cloudflare R2', 'Sources externes'] },
      ],
    },

    sections: [
      {
        type: 'endpoints',
        title: 'Surface de l’API',
        intro: 'Huit routes, une responsabilité chacune. Les paramètres internes, jetons et URL temporaires ne sont pas documentés publiquement.',
        items: [
          { path: '/api/search', title: 'Recherche', text: 'Interroge le catalogue — artistes, albums, morceaux — à partir des index de recherche.' },
          { path: '/api/trending', title: 'Tendances', text: 'Renvoie la sélection de tendances lorsqu’elle est disponible.' },
          { path: '/api/stream', title: 'Diffusion', text: 'Diffuse le flux audio d’un morceau vers le lecteur.' },
          { path: '/api/ytplay', title: 'Lecture externe', text: 'Point d’entrée de lecture pour les pistes issues d’une source vidéo externe.' },
          { path: '/api/yt-resolve', title: 'Résolution', text: 'Résout une référence externe en ressource audio exploitable par le lecteur.' },
          { path: '/api/download', title: 'Téléchargement', text: 'Fournit un morceau sous forme téléchargeable.' },
          { path: '/api/lyrics', title: 'Paroles', text: 'Renvoie les paroles associées à un morceau.' },
          { path: '/api/proxy', title: 'Proxy', text: 'Relaie des ressources distantes pour le client sans lui exposer d’adresse temporaire.' },
        ],
      },
      {
        type: 'list',
        title: 'Règles du service',
        items: [
          'Périmètre strictement musical : aucune fonctionnalité d’IA.',
          'Aucun repli silencieux sur les flux audio concernés : une erreur est renvoyée comme telle.',
          'Aucun jeton ni URL temporaire transmis au client.',
          'Un même contrat pour le web et le mobile.',
        ],
      },
    ],

    decisions: [
      { title: 'Une API séparée du site', text: 'Sillon consomme l’API comme n’importe quel client. Le service peut évoluer, être surveillé et dimensionné indépendamment.' },
      { title: 'Recentrer sur la musique', text: 'Les fonctionnalités d’IA ont été retirées pour que chaque route serve le cœur du produit et que le contrat reste lisible.' },
      { title: 'Index de catalogue', text: 'La recherche s’appuie sur des index et des métadonnées en base plutôt que sur un parcours des ressources à chaque requête.' },
      { title: 'Le proxy comme frontière', text: 'Les ressources distantes passent par le serveur : le client ne voit jamais d’adresse temporaire ni de jeton.' },
    ],

    challenges: [
      { title: 'La fiabilité des flux', text: 'Diffuser de l’audio sans repli impose de détecter et de signaler précisément chaque échec.' },
      { title: 'La cohérence des métadonnées', text: 'Une même œuvre doit être décrite de la même façon dans la recherche, les tendances et les fiches.' },
      { title: 'La surface exposée', text: 'Chaque route publique est une porte d’entrée : paramètres validés, informations sensibles conservées côté serveur.' },
    ],

    contribution: [
      'Conception du contrat de l’API et de ses routes.',
      'Développement du service Node.js.',
      'Modélisation des métadonnées et des index dans Supabase.',
      'Gestion des flux, du proxy et des ressources sur Cloudflare R2.',
    ],

    gallery: [],
    demos: [],
  },

  /* ================================================================
   * 04 — BIZGAB
   * ================================================================ */
  {
    slug: 'bizgab',
    index: '04',
    name: 'Bizgab',
    kicker: 'Marketplace gabonaise — vendeurs et acheteurs',
    categories: ['platforms'],
    stack: [],
    status: null,
    year: null,
    featured: true,
    size: 'm',
    links: [],
    cover: { motif: 'market' },
    role: 'Conception produit et développement',

    intro:
      'Bizgab est une marketplace gabonaise qui met en relation des vendeurs et des acheteurs : les vendeurs publient leurs articles, les acheteurs découvrent les offres et prennent contact.',
    summary:
      'La plateforme s’organise autour des annonces : un article, des images, un prix, une catégorie et un vendeur identifiable. Bizgab est une plateforme de vente. Ce n’est pas un système de troc : chaque annonce propose un article à un prix.',

    context:
      'Dans un contexte local, une grande partie de la vente entre particuliers et petits commerçants passe par des canaux dispersés, où les offres se perdent, où les prix ne sont pas toujours indiqués et où il est difficile de savoir à qui l’on s’adresse.',
    problem:
      'Donner aux vendeurs un endroit clair pour présenter leurs articles, et aux acheteurs un moyen simple de parcourir les offres, comparer et contacter le bon vendeur.',
    vision:
      'Une vitrine locale, lisible et structurée : chaque offre a sa fiche, chaque vendeur son profil, chaque catégorie son espace.',

    objectives: [
      'Permettre aux vendeurs de publier des articles complets : images, prix, catégorie, description.',
      'Organiser les annonces par catégories pour faciliter la découverte.',
      'Donner à chaque vendeur un profil et des informations de contact.',
      'Rendre la consultation des produits simple, y compris sur mobile.',
    ],

    features: [
      { title: 'Publication d’articles', text: 'Le vendeur crée une annonce : titre, description, catégorie, prix et images.' },
      { title: 'Annonces', text: 'Chaque article publié devient une annonce consultable par tous les acheteurs.' },
      { title: 'Catégories', text: 'Les annonces sont rangées par catégories pour structurer la découverte.' },
      { title: 'Fiches produits', text: 'Une page par article réunit les images, le prix, la description et le vendeur.' },
      { title: 'Médias', text: 'Les images portent l’essentiel de la décision : elles sont au premier plan des fiches.' },
      { title: 'Profils vendeurs', text: 'Chaque vendeur dispose d’un profil qui regroupe ses annonces et ses informations de contact.' },
      { title: 'Contact', text: 'L’acheteur intéressé contacte directement le vendeur depuis la fiche ou le profil.' },
      { title: 'Découverte', text: 'Parcours des offres par catégories et consultation des produits.' },
    ],

    subsystems: [
      { name: 'Espace vendeur', role: 'Publication', items: ['Profil', 'Création d’annonce', 'Images et prix'] },
      { name: 'Catalogue', role: 'Découverte', items: ['Catégories', 'Liste des annonces', 'Fiches produits'] },
      { name: 'Mise en relation', role: 'Contact', items: ['Informations de contact', 'Profil vendeur'] },
    ],

    architecture: {
      text:
        'La plateforme repose sur trois entités : l’annonce, la catégorie et le vendeur. Les interfaces de publication et de consultation lisent et écrivent ces mêmes entités, ce qui garde la marketplace cohérente.',
      layers: [
        { name: 'Parcours', nodes: ['Vendeur', 'Acheteur'] },
        { name: 'Interfaces', nodes: ['Publication', 'Catalogue', 'Fiche produit', 'Profil'] },
        { name: 'Entités', nodes: ['Annonces', 'Catégories', 'Vendeurs', 'Médias'] },
      ],
    },

    sections: [
      {
        type: 'journeys',
        title: 'Deux parcours, une même annonce',
        columns: [
          { label: 'Vendeur', steps: ['Créer son profil', 'Publier un article', 'Renseigner catégorie, prix et images', 'Annonce visible dans le catalogue', 'Être contacté par un acheteur'] },
          { label: 'Acheteur', steps: ['Découvrir les offres', 'Parcourir une catégorie', 'Consulter une fiche produit', 'Voir le profil du vendeur', 'Contacter le vendeur'] },
        ],
      },
      {
        type: 'scope',
        title: 'Périmètre',
        is: ['Une plateforme de vente : des articles proposés à un prix.', 'Une mise en relation entre vendeurs et acheteurs.', 'Un catalogue organisé par catégories.'],
        isnot: ['Un système de troc.', 'Paiement intégré, livraison, commandes : hors du périmètre présenté ici.'],
      },
    ],

    decisions: [
      { title: 'L’annonce comme unité', text: 'Tout part de l’annonce : la publication la crée, le catalogue la liste, la fiche la détaille, le profil la regroupe.' },
      { title: 'Le prix comme information centrale', text: 'Bizgab est une plateforme de vente : chaque annonce affiche un prix, ce qui la distingue clairement d’un échange.' },
      { title: 'Les images d’abord', text: 'Sur une marketplace, l’image décide. Les fiches leur donnent la place principale.' },
    ],

    challenges: [
      { title: 'La qualité des annonces', text: 'Une annonce incomplète nuit à tout le catalogue : catégorie, prix et images sont les informations attendues de chaque article.' },
      { title: 'La confiance', text: 'L’acheteur doit savoir à qui il s’adresse : le profil vendeur rend visible l’auteur de chaque annonce.' },
      { title: 'Le mobile', text: 'Listes, fiches et images doivent rester légères et lisibles sur un téléphone, là où une marketplace locale se parcourt au quotidien.' },
    ],

    contribution: [
      'Conception du produit et des parcours vendeur et acheteur.',
      'Structure des annonces, catégories et profils.',
      'Développement de la plateforme.',
    ],

    gallery: [],
    demos: [],
  },

  /* ================================================================
   * 05 — LLAMABUZZ
   * ================================================================ */
  {
    slug: 'llamabuzz',
    index: '05',
    // Brand spelling to confirm against the project's own resources (Llamabuzz / Llamabuz).
    name: 'Llamabuzz',
    kicker: 'Plateforme web — frontend, backend et administration',
    categories: ['platforms', 'api'],
    stack: ['Node.js', 'PM2', 'Google OAuth'],
    status: null,
    year: null,
    featured: true,
    size: 'm',
    links: [],
    cover: { motif: 'access' },
    role: 'Architecture et développement full-stack',

    intro:
      'Llamabuzz est une plateforme web composée d’un frontend, d’un backend Node.js et d’outils d’administration, avec une authentification Google OAuth et une gestion des comptes et des autorisations.',
    summary:
      'L’étude de cas porte sur l’architecture : comment séparer les interfaces, le backend, les services, les intégrations et les données pour qu’une plateforme reste maintenable lorsqu’elle grandit.',

    context:
      'Une plateforme web qui gère des comptes doit répondre à trois questions en permanence : qui est l’utilisateur, ce qu’il a le droit de faire, et comment les actions de l’administration se distinguent de celles des utilisateurs.',
    problem:
      'Construire une base où l’authentification, les autorisations, les services externes et les données sont clairement séparés, afin que chaque partie puisse évoluer sans fragiliser les autres.',
    vision:
      'Une architecture en couches nettes : les interfaces affichent, le backend décide, les services exécutent, les intégrations sont isolées, les données sont protégées.',

    objectives: [
      'Authentifier les utilisateurs via Google OAuth.',
      'Gérer les comptes et les autorisations côté serveur.',
      'Fournir des outils d’administration distincts des interfaces utilisateur.',
      'Isoler les intégrations de services externes.',
      'Superviser les processus du backend avec PM2.',
    ],

    features: [
      { title: 'Frontend', text: 'Les interfaces utilisateur, qui consomment les API du backend.' },
      { title: 'Backend Node.js', text: 'Les API de la plateforme : comptes, autorisations, logique applicative.' },
      { title: 'Authentification Google OAuth', text: 'Connexion déléguée à Google : la plateforme ne gère pas de mot de passe pour ce parcours.' },
      { title: 'Gestion des comptes', text: 'Création et suivi des comptes rattachés à l’identité Google.' },
      { title: 'Autorisations', text: 'Chaque action est vérifiée côté serveur en fonction des droits du compte.' },
      { title: 'Outils d’administration', text: 'Des interfaces dédiées à l’administration de la plateforme.' },
      { title: 'Rôles utilisateur et administrateur', text: 'Deux niveaux de droits distincts, appliqués par le backend.', verify: true },
      { title: 'Mobile Money & retraits', text: 'Fonctionnalités de retrait via Mobile Money.', verify: true },
    ],

    subsystems: [
      { name: 'Interfaces', role: 'Frontend', items: ['Espace utilisateur', 'Outils d’administration'] },
      { name: 'Backend', role: 'Node.js · PM2', items: ['API', 'Sessions', 'Autorisations'] },
      { name: 'Services', role: 'Logique', items: ['Comptes', 'Opérations de la plateforme'] },
      { name: 'Intégrations', role: 'Externes', items: ['Google OAuth', 'Services tiers'] },
      { name: 'Données', role: 'Persistance', items: ['Comptes', 'Données applicatives'] },
    ],

    architecture: {
      text:
        'Le frontend ne contient aucune règle d’accès : il demande, le backend décide. Les intégrations externes, à commencer par Google OAuth, sont encapsulées dans des services dédiés. PM2 supervise les processus du backend.',
      layers: [
        { name: 'Interfaces', nodes: ['Frontend', 'Administration'] },
        { name: 'Backend', nodes: ['API Node.js', 'Autorisations', 'PM2'] },
        { name: 'Services', nodes: ['Comptes', 'Logique métier'] },
        { name: 'Intégrations & données', nodes: ['Google OAuth', 'Services externes', 'Données'] },
      ],
    },

    sections: [
      {
        type: 'flow',
        title: 'Parcours d’authentification',
        intro: 'La connexion est déléguée ; les autorisations restent entièrement côté serveur.',
        steps: [
          { label: 'Utilisateur', text: 'Demande de connexion depuis le frontend.' },
          { label: 'Google OAuth', text: 'Authentification auprès de Google.' },
          { label: 'Backend', text: 'Vérification et rattachement au compte.' },
          { label: 'Autorisations', text: 'Les droits du compte déterminent les actions possibles.' },
          { label: 'Interface', text: 'Le frontend affiche ce que le compte peut faire.' },
        ],
      },
      {
        type: 'list',
        title: 'Principes de séparation',
        items: [
          'Les interfaces n’embarquent aucune règle d’accès.',
          'Le backend est seul juge des autorisations.',
          'Chaque intégration externe est isolée dans un service.',
          'Les outils d’administration sont distincts des interfaces utilisateur.',
          { text: 'Les rôles utilisateur et administrateur sont appliqués côté serveur.', verify: true },
        ],
      },
    ],

    decisions: [
      { title: 'Déléguer l’authentification', text: 'Google OAuth évite de stocker des mots de passe et s’appuie sur une identité déjà vérifiée.' },
      { title: 'Le serveur comme seule autorité', text: 'Aucune vérification de droits n’est confiée au navigateur : le backend contrôle chaque action.' },
      { title: 'PM2 pour les processus', text: 'Le backend est supervisé et relancé automatiquement, avec des journaux de processus centralisés.' },
      { title: 'Des intégrations encapsulées', text: 'Remplacer ou ajouter un service externe ne touche ni les interfaces ni la logique métier.' },
    ],

    challenges: [
      { title: 'Les frontières', text: 'Garder des couches réellement séparées à mesure que les fonctionnalités s’ajoutent.' },
      { title: 'Les droits', text: 'Faire en sorte qu’aucun chemin ne contourne le contrôle des autorisations.' },
      { title: 'Les dépendances externes', text: 'Un service tiers peut être lent ou indisponible : son échec doit rester circonscrit.' },
    ],

    contribution: [
      'Architecture frontend / backend / services / intégrations / données.',
      'Développement du backend Node.js et de ses API.',
      'Intégration de Google OAuth et gestion des comptes.',
      'Outils d’administration.',
    ],

    gallery: [],
    demos: [],
  },

  /* ================================================================
   * 06 — KEWA
   * ================================================================ */
  {
    slug: 'kewa',
    index: '06',
    name: 'KEWA',
    kicker: 'De l’automatisation WhatsApp à une plateforme de groupes et d’assistants commerciaux',
    categories: ['platforms', 'api'],
    stack: ['Node.js', 'Baileys', { name: '@itsliaaa/baileys', verify: true }, { name: 'FreeModel.in', verify: true }],
    status: { label: 'Refonte en cours', tone: 'redesign' },
    year: null,
    featured: true,
    size: 'l',
    links: [],
    cover: { motif: 'signals' },
    role: 'Conception, architecture, développement',

    intro:
      'KEWA est né comme un outil de gestion et d’automatisation WhatsApp, piloté par commandes textuelles. Il a évolué vers une plateforme web de gestion de groupes et une marketplace d’assistants commerciaux.',
    summary:
      'Le projet relie une connexion WhatsApp, un moteur d’événements extensible par plugins et une interface web qui centralise désormais les paramètres et les opérations. Autour, des agents configurables jouent le rôle d’assistants commerciaux, présentés dans une marketplace.',

    context:
      'Administrer un groupe WhatsApp à la main, c’est accueillir les membres, faire respecter les règles, répondre aux mêmes questions et suivre ce qui se passe — souvent à plusieurs, rarement de façon cohérente. Les premières automatisations passaient par des commandes tapées dans la conversation.',
    problem:
      'Les commandes textuelles atteignent vite leurs limites : peu découvrables, faciles à mal saisir, impossibles à visualiser dans leur ensemble. Il fallait déplacer la configuration vers une interface claire, sans perdre la réactivité du traitement en temps réel.',
    vision:
      'Une plateforme où la gestion d’un groupe se fait depuis une interface web, où les automatisations sont des règles lisibles, et où des assistants commerciaux configurables prennent le relais à l’extérieur du groupe.',

    objectives: [
      'Traiter en temps réel les événements et messages WhatsApp.',
      'Rendre les automatisations configurables : règles, réponses, paramètres.',
      'Déplacer les anciennes commandes textuelles vers une interface web complète.',
      'Proposer des agents commerciaux configurables, réunis dans une marketplace.',
      'Préserver le système de connexion par e-mail existant.',
      'Protéger les performances et la base de données face au volume d’événements.',
    ],

    features: [
      { title: 'Connexion WhatsApp', text: 'Connexion via Baileys, avec suivi des états : connecté, déconnecté, en erreur, en reconnexion.' },
      { title: 'Événements & messages', text: 'Réception des événements WhatsApp et des messages, puis traitement par le moteur de règles et les plugins.' },
      { title: 'Gestion des membres', text: 'Opérations sur les membres d’un groupe pilotées par les règles et les paramètres.' },
      { title: 'Automatisations', text: 'Règles, réponses et paramètres configurables plutôt que codés en dur.' },
      { title: 'Plugins', text: 'Les comportements sont découpés en plugins, activables et maintenables séparément.' },
      { title: 'Interface web', text: 'Les paramètres et opérations autrefois accessibles par commandes sont centralisés dans une interface web.' },
      { title: 'Assistants commerciaux', text: 'Un assistant commercial externe au groupe, porté par des agents configurables.' },
      { title: 'Marketplace d’agents', text: 'Les agents — instructions, comportements, catégories — sont présentés dans une marketplace.' },
      { title: 'Connexion par e-mail', text: 'Le système de connexion par e-mail existant est conservé dans la nouvelle plateforme.' },
      { title: 'Journaux', text: 'Journaux applicatifs pour suivre connexions, erreurs et traitements.' },
    ],

    subsystems: [
      { name: 'Connexion', role: 'WhatsApp · Baileys', items: ['Session', 'États de connexion', 'Reconnexion'] },
      { name: 'Moteur', role: 'Node.js', items: ['Réception des événements', 'Traitement des messages', 'Plugins'] },
      { name: 'Automatisations', role: 'Règles', items: ['Règles', 'Réponses', 'Paramètres', 'Gestion des membres'] },
      { name: 'Agents', role: 'Assistants commerciaux', items: ['Instructions', 'Comportements', 'Catégories', 'Marketplace'] },
      { name: 'Plateforme web', role: 'Frontend & backend', items: ['Paramètres', 'Opérations', 'Connexion par e-mail', 'Journaux'] },
    ],

    architecture: {
      text:
        'La connexion WhatsApp produit des événements ; le moteur les reçoit, les fait passer par les règles et les plugins, puis déclenche des actions. L’interface web ne traite pas les messages : elle écrit la configuration que le moteur applique.',
      layers: [
        { name: 'Interface web', nodes: ['Paramètres', 'Opérations', 'Marketplace'] },
        { name: 'Backend', nodes: ['API Node.js', 'Connexion e-mail', 'Journaux'] },
        { name: 'Moteur', nodes: ['Événements', 'Règles', 'Plugins', 'Agents'] },
        { name: 'Connexion', nodes: ['Baileys', 'WhatsApp'] },
      ],
    },

    sections: [
      {
        type: 'flow',
        title: 'Du message à l’action',
        intro: 'Chaque événement suit le même chemin, quel que soit le plugin qui finit par le traiter.',
        steps: [
          { label: 'Événement', text: 'WhatsApp émet un événement : message, arrivée ou départ d’un membre.' },
          { label: 'Réception', text: 'La connexion Baileys le transmet au moteur.' },
          { label: 'Règles', text: 'Les paramètres du groupe déterminent ce qui doit se passer.' },
          { label: 'Plugins', text: 'Le plugin concerné exécute le traitement.' },
          { label: 'Action', text: 'Réponse, opération sur un membre, ou rien.' },
          { label: 'Journal', text: 'Le traitement est consigné dans les journaux applicatifs.' },
        ],
      },
      {
        type: 'states',
        title: 'États de connexion',
        intro: 'Une session WhatsApp n’est jamais garantie. Chaque état est visible et la reconnexion fait partie du fonctionnement normal.',
        items: [
          { label: 'Connecté', text: 'La session reçoit et traite les événements.', tone: 'ok' },
          { label: 'Déconnecté', text: 'La session est interrompue ; l’état est affiché dans l’interface.', tone: 'neutral' },
          { label: 'Erreur', text: 'L’erreur est consignée dans les journaux avec son contexte.', tone: 'warn' },
          { label: 'Reconnexion', text: 'La plateforme tente de rétablir la session.', tone: 'neutral' },
        ],
      },
      {
        type: 'board',
        title: 'Existant, refonte, pistes',
        intro: 'Le projet est en mouvement. Ce qui fonctionne, ce qui est en cours de refonte et ce qui reste à l’étude sont présentés séparément.',
        columns: [
          {
            label: 'Existant',
            tone: 'ok',
            items: ['Connexion WhatsApp via Baileys', 'Réception et traitement des événements', 'Gestion des membres', 'Automatisations, règles et réponses', 'Architecture par plugins', 'Connexion par e-mail', 'Journaux applicatifs'],
          },
          {
            label: 'Refonte en cours',
            tone: 'progress',
            items: ['Remplacement des commandes textuelles par l’interface web', 'Agents commerciaux configurables', 'Marketplace d’assistants'],
          },
          {
            label: 'Envisagé',
            tone: 'idea',
            items: [],
            empty: 'Les pistes à l’étude seront publiées ici lorsqu’elles seront arrêtées.',
          },
        ],
      },
      {
        type: 'split',
        title: 'Les agents commerciaux',
        intro: 'L’assistant commercial n’intervient pas dans le groupe : il opère à l’extérieur, auprès des personnes qui le sollicitent.',
        columns: [
          { label: 'Configuration', text: 'Chaque agent est défini par ses instructions, son comportement et sa catégorie. Leurs noms portent une identité gabonaise.' },
          { label: 'Marketplace', text: 'Les agents sont présentés dans une marketplace, classés par catégories, pour que chacun trouve l’assistant adapté à son activité.' },
        ],
      },
      {
        type: 'list',
        title: 'Performance et protection des données',
        intro: 'Les événements WhatsApp arrivent par rafales. Ce volume ne doit pas se traduire directement en charge pour la base.',
        items: [
          'Limitation des requêtes entrantes.',
          'Protection de la base de données face aux pics d’événements.',
          'Traitements découpés en plugins pour isoler les coûts.',
          { text: 'Dépendance @itsliaaa/baileys pour la connexion WhatsApp.', verify: true },
          { text: 'Intégration FreeModel.in pour les agents.', verify: true },
        ],
      },
    ],

    decisions: [
      { title: 'De la commande à l’interface', text: 'Les commandes textuelles sont remplacées par une interface web qui rend chaque paramètre visible, modifiable et vérifiable.' },
      { title: 'Un moteur par plugins', text: 'Chaque comportement vit dans son plugin : en ajouter un ne demande pas de modifier le cœur.' },
      { title: 'L’interface écrit, le moteur applique', text: 'L’interface web ne traite aucun message. Elle produit une configuration que le moteur lit, ce qui garde le temps réel indépendant de l’interface.' },
      { title: 'Conserver la connexion par e-mail', text: 'La refonte ne casse pas l’accès existant : le système de connexion par e-mail est préservé.' },
    ],

    challenges: [
      { title: 'La stabilité de la session', text: 'Déconnexions, erreurs et reconnexions font partie du quotidien : elles doivent être gérées, visibles et journalisées.' },
      { title: 'Les rafales d’événements', text: 'Un groupe actif produit beaucoup de messages : limiter les requêtes et protéger la base est indispensable.' },
      { title: 'Migrer sans interrompre', text: 'Déplacer les commandes vers l’interface web sans priver les groupes existants de leurs automatisations.' },
    ],

    contribution: [
      'Conception du produit et de son évolution vers le web.',
      'Moteur d’événements et architecture par plugins.',
      'Interface web de gestion et marketplace d’agents.',
      'Gestion des connexions, des erreurs et des journaux.',
    ],

    gallery: [],
    demos: [],
  },
];

/** Resolve `verify` flags according to settings. */
export function isVisible(item, revealUnverified = false) {
  if (item && typeof item === 'object' && item.verify) return revealUnverified;
  return true;
}

export function getProject(slug) {
  return projects.find((p) => p.slug === slug) || null;
}

export default projects;
