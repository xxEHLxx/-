/**
 * settings.js — WARREN LIONEL®
 * ------------------------------------------------------------------
 * Single source of truth for every public, editable piece of information.
 *
 *  - Leave a field empty ('' or null) when the information is not public:
 *    the interface hides the related component instead of showing a fake value.
 *  - Never put secrets (tokens, passwords, private ids) in this file:
 *    it is served publicly with the site.
 *  - After editing `site.url` or `seo`, run `npm run sync` (see README) to
 *    propagate the values into the static <head> of every HTML page,
 *    the sitemap and robots.txt.
 */

export const settings = {
  identity: {
    name: 'WARREN LIONEL',
    mark: '®',
    get fullName() {
      return `${this.name}${this.mark}`;
    },
    initials: 'WL',
    signatures: ['Independent Developer', 'Creative Developer', 'Software Developer'],
    statement: 'I build digital experiences, systems and products',
    description:
      'Développeur indépendant. Conception, développement et évolution de produits numériques complets : plateformes web, applications, API, systèmes backend, automatisations, interfaces et infrastructures logicielles.',
  },

  site: {
    // Production URL, without trailing slash. Replace once the Vercel domain is known,
    // then run `npm run sync`.
    url: 'https://warren-lionel.vercel.app',
    lang: 'fr',
    locale: 'fr_FR',
    edition: '2026',
    version: '1.0.0',
  },

  contact: {
    // Public e-mail address. Empty = the e-mail block and copy button are not rendered.
    email: '',
    // Short public availability line, e.g. 'Disponible pour de nouveaux projets'. null = hidden.
    availability: null,
    // Optional working form. Only rendered when `endpoint` is a real receiving service
    // (Formspree, Web3Forms, Getform… any endpoint accepting a POST from a static site).
    form: {
      endpoint: '',
      // Extra hidden fields required by the provider (public keys only, never secrets).
      hiddenFields: {},
    },
  },

  // Only entries with a non-empty `url` are displayed.
  social: [
    { id: 'github', label: 'GitHub', handle: '', url: '' },
    { id: 'linkedin', label: 'LinkedIn', handle: '', url: '' },
    { id: 'x', label: 'X', handle: '', url: '' },
    { id: 'instagram', label: 'Instagram', handle: '', url: '' },
    { id: 'telegram', label: 'Telegram', handle: '', url: '' },
  ],

  theme: {
    // Mirrored as CSS custom properties on :root at boot (styles define the same defaults).
    colors: {
      ink: '#0b0b0c',
      coal: '#131315',
      graphite: '#1d1d20',
      slate: '#2a2a2f',
      paper: '#ece8df',
      paperDeep: '#ded9cd',
      accent: '#ff5a1f',
      accentInk: '#b23100',
    },
    // Optional: show the 12-column construction grid with the "G" key.
    gridShortcut: true,
  },

  motion: {
    enabled: true,
    preloader: {
      enabled: true,
      oncePerSession: true,
      minDuration: 1100, // ms — never blocks longer than maxDuration
      maxDuration: 2600,
    },
    lenis: {
      lerp: 0.105,
      wheelMultiplier: 1,
    },
    cursor: {
      enabled: true,
    },
    transitions: {
      enabled: true,
      duration: 0.6, // s
    },
  },

  content: {
    // Some project facts are flagged `verify: true` in /data (see README › "Points à confirmer").
    // They stay hidden until confirmed. Set to true once every flagged item has been checked.
    revealUnverified: false,
  },

  seo: {
    titleSuffix: ' — WARREN LIONEL®',
    defaultTitle: 'WARREN LIONEL® — Independent Developer',
    description:
      'Portfolio de WARREN LIONEL®, développeur indépendant : plateformes web, applications, API, systèmes backend, automatisations et infrastructures logicielles.',
    ogImage: '/assets/images/interface/og-default.png',
    twitterHandle: '',
    pages: {
      home: {
        path: '/',
        title: 'WARREN LIONEL® — Independent Developer',
        description:
          'WARREN LIONEL® imagine, conçoit, développe et fait évoluer des produits numériques complets : plateformes, applications, API, systèmes backend et infrastructures.',
      },
      about: {
        path: '/pages/about.html',
        title: 'Approche',
        description:
          'Méthode, philosophie de développement et vision logicielle de WARREN LIONEL® : concevoir des produits, structurer des systèmes, relier design et ingénierie.',
      },
      projects: {
        path: '/pages/projects.html',
        title: 'Réalisations',
        description:
          'Catalogue des réalisations de WARREN LIONEL® : plateformes, applications, API & backend, infrastructure. Études de cas détaillées.',
      },
      project: {
        path: '/pages/project.html',
        title: 'Étude de cas',
        description:
          'Étude de cas détaillée : contexte, problème, architecture, décisions techniques et contribution.',
      },
      experience: {
        path: '/pages/experience.html',
        title: 'Parcours technique',
        description:
          'Évolution technique de WARREN LIONEL® à travers ses projets : architectures, technologies et compétences construites réalisation après réalisation.',
      },
      contact: {
        path: '/pages/contact.html',
        title: 'Contact',
        description: 'Contacter WARREN LIONEL® pour un produit, une plateforme, une API ou une infrastructure logicielle.',
      },
      lab: {
        path: '/pages/lab.html',
        title: 'Lab',
        description:
          'Expérimentations graphiques et techniques de WARREN LIONEL® : typographie variable, SVG génératif, interactions et prototypes JavaScript.',
      },
    },
  },
};

export default settings;
