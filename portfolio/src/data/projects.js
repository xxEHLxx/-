/**
 * Réalisations d'Exaucé Hardy.
 *
 * Règle éditoriale : seules les informations confirmées figurent ici.
 * Un champ absent n'est simplement pas affiché — rien n'est extrapolé.
 *
 * Champs :
 *  slug         identifiant d'URL (/projets/<slug>)
 *  title        nom du projet
 *  kicker       ligne de surtitre
 *  hue          couleur d'identité du projet (utilisée en accent local)
 *  tags         catégories de filtrage de la galerie
 *  summary      résumé court (cartes, métadonnées)
 *  objective    objectif du projet (facultatif)
 *  description  paragraphes de présentation
 *  facts        aspects connus, sous forme de liste (facultatif)
 *  stack        technologies confirmées (facultatif)
 *  sheet        fiche synthétique : paires libellé / valeur
 *  reference    encart « Repère » : contexte général du domaine, sans lien
 *               avec des fonctionnalités non confirmées du projet
 *  visual       identifiant de la composition SVG (src/components/visuals.js)
 *  layout       variante de mise en page de la page détaillée
 */

export const categories = [
  { id: 'automatisation', label: 'Bots & automatisation' },
  { id: 'ia', label: 'Intelligence artificielle' },
  { id: 'medias', label: 'Médias numériques' },
];

export const projects = [
  {
    slug: 'agent-ia',
    title: 'Agent IA autonome',
    shortTitle: 'Agent IA',
    kicker: 'Intelligence artificielle · Automatisation · VPS',
    hue: '#A78BFA',
    tags: ['ia', 'automatisation'],
    summary:
      "Un agent autonome déployé sur VPS, qui transforme des instructions en langage naturel en actions concrètes sur une machine.",
    objective:
      "Confier une tâche par une simple phrase, et laisser l'agent la traduire en opérations réelles : contrôle de l'ordinateur, gestion de fichiers, exécution de commandes, automatisation.",
    description: [
      "L'agent est déployé sur un serveur privé virtuel (VPS). Il reçoit des instructions formulées en langage naturel et agit directement sur la machine : il peut contrôler l'ordinateur, gérer des fichiers, exécuter des commandes et automatiser des tâches.",
      "L'interface n'est plus un menu ni une suite de commandes à mémoriser : c'est une phrase. Le projet réunit deux sujets qui traversent le travail d'Exaucé — l'automatisation et l'intelligence artificielle.",
    ],
    facts: [
      { label: 'Contrôle', text: "Pilotage d'un ordinateur" },
      { label: 'Fichiers', text: 'Gestion de fichiers' },
      { label: 'Commandes', text: 'Exécution de commandes' },
      { label: 'Tâches', text: 'Automatisation de tâches' },
      { label: 'Entrée', text: 'Instructions en langage naturel' },
      { label: 'Hébergement', text: 'Déployé sur VPS' },
    ],
    stack: ['VPS'],
    sheet: [
      ['Type', 'Agent autonome'],
      ['Domaines', 'IA, automatisation'],
      ['Interface', 'Langage naturel'],
      ['Hébergement', 'Serveur privé virtuel (VPS)'],
    ],
    reference: {
      title: "Agent ou assistant ?",
      text: "Un assistant répond ; un agent agit. Un agent autonome interprète un objectif, détermine les opérations nécessaires et les exécute dans un environnement réel — ici, un système hébergé sur un VPS, accessible à distance et disponible en continu.",
    },
    visual: 'agent',
    layout: 'terminal',
  },
  {
    slug: 'sillon',
    title: 'Sillon',
    shortTitle: 'Sillon',
    kicker: 'Plateforme musicale numérique',
    hue: '#F2A65A',
    tags: ['medias'],
    summary:
      "Projet de plateforme musicale numérique, dont le nom renvoie à la trace gravée qui porte la musique.",
    objective: 'Concevoir une plateforme numérique dédiée à la musique.',
    description: [
      "Sillon est un projet de plateforme musicale numérique imaginé par Exaucé.",
      "Son nom évoque le sillon du disque : la spirale gravée dans laquelle le son est physiquement inscrit. C'est cette image — une onde devenue trace — qui inspire la direction visuelle de cette présentation.",
    ],
    sheet: [
      ['Type', 'Plateforme numérique'],
      ['Domaine', 'Musique'],
    ],
    reference: {
      title: "De l'onde au sillon",
      text: "Sur un disque vinyle, le signal sonore est inscrit sous la forme d'une modulation mécanique du sillon. En le parcourant, la pointe de lecture convertit ces ondulations en vibrations, puis en signal électrique : une illustration très concrète du lien entre onde et signal.",
    },
    visual: 'sillon',
    layout: 'groove',
  },
  {
    slug: 'kewaa',
    title: 'KEWAA',
    shortTitle: 'KEWAA',
    kicker: 'Automatisation · Bots WhatsApp',
    hue: '#C6F432',
    tags: ['automatisation'],
    summary: "Projet consacré à l'automatisation et aux bots WhatsApp.",
    objective: "Appliquer l'automatisation à la messagerie WhatsApp, au moyen de bots.",
    description: [
      "KEWAA est un projet lié à l'automatisation et aux bots WhatsApp.",
      "Il est présenté ici comme une réalisation à part entière, séparément de la série de bots WhatsApp développés avec Baileys.",
    ],
    sheet: [
      ['Type', 'Projet d’automatisation'],
      ['Plateforme', 'WhatsApp'],
      ['Domaines', 'Automatisation, bots'],
    ],
    reference: {
      title: "Qu'est-ce qu'un bot de messagerie ?",
      text: "Un programme qui reçoit des messages, les interprète et déclenche une réponse ou une action de manière automatique, selon une logique définie à l'avance. Le bot devient alors une interface d'automatisation intégrée à une conversation.",
    },
    visual: 'kewaa',
    layout: 'flow',
  },
  {
    slug: 'bots-whatsapp',
    title: 'Bots WhatsApp',
    shortTitle: 'Bots WhatsApp',
    kicker: 'Série de bots · Baileys',
    hue: '#3EE6A8',
    tags: ['automatisation'],
    summary: 'Différents bots WhatsApp développés avec la bibliothèque Baileys.',
    objective: 'Automatiser des interactions sur WhatsApp à l’aide de bots programmés.',
    description: [
      "Exaucé a développé plusieurs bots WhatsApp en s'appuyant sur Baileys.",
      "Baileys est une bibliothèque open source pour Node.js qui permet de communiquer avec WhatsApp Web directement, par une connexion WebSocket, sans piloter de navigateur. Elle prend en charge le mode multi-appareil de WhatsApp.",
    ],
    facts: [
      { label: 'Nature', text: 'Plusieurs bots distincts' },
      { label: 'Bibliothèque', text: 'Baileys' },
      { label: 'Environnement', text: 'Node.js' },
    ],
    stack: ['Baileys', 'Node.js'],
    sheet: [
      ['Type', 'Série de bots'],
      ['Plateforme', 'WhatsApp'],
      ['Bibliothèque', 'Baileys'],
    ],
    reference: {
      title: 'Baileys en une phrase',
      text: "Plutôt que d'automatiser un navigateur, Baileys implémente le protocole de WhatsApp Web : le programme se connecte comme un appareil lié, reçoit les événements (messages, statuts…) et peut y répondre par code.",
    },
    visual: 'whatsapp',
    layout: 'stream',
  },
  {
    slug: 'bots-telegram',
    title: 'Bots Telegram',
    shortTitle: 'Bots Telegram',
    kicker: 'Série de bots · Telegram',
    hue: '#39D0F0',
    tags: ['automatisation'],
    summary: 'Des bots développés pour la messagerie Telegram.',
    objective: 'Étendre le travail d’automatisation à une seconde plateforme de messagerie : Telegram.',
    description: [
      'En parallèle de ses bots WhatsApp, Exaucé a développé des bots pour Telegram.',
      "Il s'agit d'une série distincte : autre plateforme, autre écosystème, même intérêt pour les programmes qui dialoguent et automatisent.",
    ],
    sheet: [
      ['Type', 'Série de bots'],
      ['Plateforme', 'Telegram'],
    ],
    reference: {
      title: 'Les bots sur Telegram',
      text: "Telegram met à disposition une interface officielle, la Bot API. Un bot y est un compte spécial piloté par un programme : il reçoit des mises à jour — messages, commandes commençant par « / » — et y répond par des requêtes HTTP.",
    },
    visual: 'telegram',
    layout: 'orbit',
  },
  {
    slug: 'iptv',
    title: 'IPTV',
    shortTitle: 'IPTV',
    kicker: 'Projet distinct · Télévision sur IP',
    hue: '#FF5C8A',
    tags: ['medias'],
    summary: 'Un projet indépendant, consacré à la télévision sur protocole IP.',
    description: [
      "IPTV est un projet distinct des autres réalisations d'Exaucé.",
      "Cette page s'en tient volontairement aux informations disponibles : son nom et son domaine, la diffusion de télévision par les réseaux IP.",
    ],
    sheet: [
      ['Type', 'Projet indépendant'],
      ['Domaine', 'Télévision sur IP'],
    ],
    reference: {
      title: 'IPTV : de quoi parle-t-on ?',
      text: "L'IPTV (Internet Protocol Television) désigne la diffusion de contenus télévisuels à travers des réseaux utilisant le protocole IP, plutôt que par voie hertzienne, satellite ou câble traditionnel. Le flux vidéo y circule en paquets, comme n'importe quelle autre donnée.",
    },
    visual: 'iptv',
    layout: 'signal',
  },
];

export const featuredSlugs = ['agent-ia', 'sillon', 'kewaa', 'bots-whatsapp'];

export const getProject = (slug) => projects.find((p) => p.slug === slug);
