/**
 * Projets d’Exaucé Hardy.
 *
 * Règle éditoriale : seules les informations confirmées figurent ici.
 * Un champ absent n’est pas affiché ; rien n’est extrapolé.
 *
 * Champs :
 *  slug         identifiant d’URL (/projets/<slug>)
 *  title        nom du projet
 *  shortTitle   nom court (liens compacts)
 *  kicker       domaine, en une ligne
 *  tags         catégories (voir `categories`)
 *  url          site en ligne du projet (facultatif)
 *  summary      une phrase (listes, métadonnées)
 *  objective    énoncé du projet (facultatif)
 *  description  paragraphes, à la première personne
 *  facts        ce que le projet fait, en liste (facultatif)
 *  sheet        fiche : paires libellé / valeur
 *  reference    note « Rappel » : contexte général du domaine, sans rien
 *               affirmer sur le projet lui-même
 *  visual       figure SVG (src/components/visuals.js)
 *  layout       démonstration propre à la page (src/pages/project.js)
 */

export const categories = [
  { id: 'automatisation', label: 'Bots et automatisation' },
  { id: 'ia', label: 'Intelligence artificielle' },
  { id: 'medias', label: 'Médias numériques' },
];

export const projects = [
  {
    slug: 'agent-ia',
    title: 'Agent IA autonome',
    shortTitle: 'Agent IA',
    kicker: 'Intelligence artificielle, automatisation, VPS',
    tags: ['ia', 'automatisation'],
    summary: 'Un agent installé sur un VPS. On lui écrit une instruction, il l’exécute sur la machine.',
    objective: 'Donner une tâche en une phrase, et laisser un programme la traduire en opérations sur un ordinateur.',
    description: [
      'J’ai déployé cet agent sur un serveur privé virtuel (VPS). Il reçoit des instructions en langage naturel et agit directement sur la machine.',
      'Il réunit deux choses : l’automatisation, présente dans mes bots, et l’intelligence artificielle.',
    ],
    facts: ['Contrôler l’ordinateur', 'Gérer des fichiers', 'Exécuter des commandes', 'Automatiser des tâches'],
    sheet: [
      ['Type', 'Agent autonome'],
      ['Entrée', 'Langage naturel'],
      ['Hébergement', 'VPS'],
    ],
    reference: {
      title: 'Agent ou assistant ?',
      text: 'Un assistant répond, un agent agit. Il part d’un objectif, choisit les opérations nécessaires et les exécute dans un vrai système.',
    },
    visual: 'agent',
    layout: 'terminal',
  },
  {
    slug: 'sillon',
    title: 'Sillon',
    shortTitle: 'Sillon',
    kicker: 'Plateforme musicale',
    tags: ['medias'],
    url: 'https://xillon.site',
    summary: 'Une plateforme musicale : découvertes, écoute et bibliothèque personnelle.',
    objective: 'Concevoir une plateforme numérique dédiée à la musique.',
    description: [
      'Sillon est ma plateforme musicale numérique. Elle réunit des découvertes musicales, l’écoute et une bibliothèque personnelle.',
      'Le nom vient du sillon du disque vinyle, la spirale gravée qui porte le son. La figure et l’expérience de cette page partent de cette image.',
    ],
    facts: ['Découvertes musicales', 'Écoute', 'Bibliothèque personnelle'],
    sheet: [
      ['Type', 'Plateforme numérique'],
      ['Domaine', 'Musique'],
      ['En ligne', '<a href="https://xillon.site">xillon.site</a>'],
    ],
    reference: {
      title: 'De l’onde au sillon',
      text: 'Sur un vinyle, le son est gravé comme une ondulation du sillon. La pointe de lecture suit ces ondulations et vibre ; la vibration devient un signal électrique.',
    },
    visual: 'sillon',
    layout: 'groove',
  },
  {
    slug: 'kewaa',
    title: 'KEWAA',
    shortTitle: 'KEWAA',
    kicker: 'Agents IA, WhatsApp',
    tags: ['ia', 'automatisation'],
    url: 'https://kewaa.site',
    summary: 'Une plateforme congolaise (Congo-Brazzaville) d’agents IA qui travaillent sur WhatsApp.',
    objective: 'Permettre à chacun de trouver un agent IA, de l’adopter et de le configurer pour qu’il travaille sur WhatsApp.',
    description: [
      'KEWAA est une plateforme d’agents IA. Chaque agent a un nom, un visage et un métier ; il travaille pour la personne qui l’a adopté, sur WhatsApp.',
      'Je le présente séparément de ma série de bots WhatsApp.',
    ],
    facts: ['Découvrir des agents', 'Les adopter', 'Les configurer', 'Les faire travailler sur WhatsApp'],
    sheet: [
      ['Type', 'Plateforme d’agents IA'],
      ['Canal', 'WhatsApp'],
      ['Origine', 'Congo-Brazzaville'],
      ['En ligne', '<a href="https://kewaa.site">kewaa.site</a>'],
    ],
    reference: {
      title: 'Bot ou agent IA ?',
      text: 'Un bot classique suit des règles écrites à l’avance. Un agent IA s’appuie sur un modèle de langage : il comprend une demande formulée librement et choisit quoi faire.',
    },
    visual: 'kewaa',
    layout: 'flow',
  },
  {
    slug: 'bots-whatsapp',
    title: 'Bots WhatsApp',
    shortTitle: 'Bots WhatsApp',
    kicker: 'Série de bots, Baileys',
    tags: ['automatisation'],
    summary: 'Plusieurs bots WhatsApp, écrits avec la bibliothèque Baileys.',
    objective: 'Automatiser des échanges sur WhatsApp avec des bots programmés.',
    description: [
      'J’ai écrit plusieurs bots WhatsApp avec Baileys.',
      'Baileys est une bibliothèque Node.js open source qui parle directement le protocole de WhatsApp Web, par WebSocket, sans piloter de navigateur. Le bot se connecte comme un appareil lié au compte.',
    ],
    facts: ['Plusieurs bots distincts', 'Bibliothèque Baileys', 'Environnement Node.js'],
    sheet: [
      ['Type', 'Série de bots'],
      ['Plateforme', 'WhatsApp'],
      ['Outils', 'Baileys, Node.js'],
    ],
    reference: {
      title: 'WebSocket',
      text: 'Une connexion qui reste ouverte entre le client et le serveur : les messages circulent dans les deux sens sans nouvelle requête à chaque fois.',
    },
    visual: 'whatsapp',
    layout: 'stream',
  },
  {
    slug: 'bots-telegram',
    title: 'Bots Telegram',
    shortTitle: 'Bots Telegram',
    kicker: 'Série de bots, Telegram',
    tags: ['automatisation'],
    summary: 'Des bots écrits pour Telegram.',
    objective: 'Étendre l’automatisation à une seconde messagerie : Telegram.',
    description: [
      'En plus des bots WhatsApp, j’ai écrit des bots pour Telegram.',
      'C’est une série distincte, sur une autre plateforme.',
    ],
    sheet: [
      ['Type', 'Série de bots'],
      ['Plateforme', 'Telegram'],
    ],
    reference: {
      title: 'La Bot API',
      text: 'Telegram fournit une interface officielle pour les bots. Un bot y est un compte piloté par un programme : il reçoit des messages et des commandes qui commencent par « / », et répond par des requêtes HTTP.',
    },
    visual: 'telegram',
    layout: 'orbit',
  },
  {
    slug: 'iptv',
    title: 'IPTV',
    shortTitle: 'IPTV',
    kicker: 'Télévision sur IP',
    tags: ['medias'],
    summary: 'Un projet à part, sur la télévision par protocole IP.',
    description: [
      'IPTV est un projet indépendant de mes autres réalisations.',
      'Je n’en publie ici que le nom et le domaine : la diffusion de télévision sur des réseaux IP.',
    ],
    sheet: [
      ['Type', 'Projet indépendant'],
      ['Domaine', 'Télévision sur IP'],
    ],
    reference: {
      title: 'IPTV',
      text: 'La télévision sur IP fait passer les programmes par un réseau informatique plutôt que par l’antenne, le satellite ou le câble. La vidéo y circule en paquets, comme n’importe quelle donnée.',
    },
    visual: 'iptv',
    layout: 'signal',
  },
];

/** Numéro d’exercice d’un projet (1 à 6). */
export const exNum = (p) => projects.indexOf(p) + 1;

export const getProject = (slug) => projects.find((p) => p.slug === slug);
