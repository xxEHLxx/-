/**
 * settings.js — the one file to edit.
 * ------------------------------------------------------------------
 * Identity, contact details, social links, accent colour, motion and SEO.
 * Everything visible on the site is read from here or from /data.
 *
 *  - Empty values are never displayed: an empty `email` hides every email
 *    link, an empty `form.endpoint` hides the form.
 *  - After editing `site.url`, `identity` or `seo`, run `npm run sync`
 *    (rewrites the meta tags of every page, sitemap.xml and robots.txt).
 *  - Never put a password, token or private key in this file: it is public.
 */

export const settings = {
  identity: {
    name: 'Lionel Melo',
    shortName: 'Lionel',
    initials: 'LM',
    role: 'Développeur et créateur de projets numériques',
    /** One sentence, used for meta descriptions and the Person schema. */
    description:
      'Je conçois et je développe des projets numériques : applications web, bots WhatsApp et Telegram, outils et logiciels. Je travaille en C, C++, Python et JavaScript.',
    /**
     * Optional portrait shown on the "À propos" page.
     * Put the file in /assets/images/profile/ and fill `src`, e.g. '/assets/images/profile/lionel.webp'.
     */
    photo: { src: '', alt: 'Portrait de Lionel Melo', width: 800, height: 1000 },
  },

  site: {
    url: 'https://lionelmelo.space',
    lang: 'fr',
    locale: 'fr_FR',
  },

  contact: {
    /** International format, digits only (used by wa.me). */
    whatsapp: '24176209643',
    /** How the number is displayed. */
    whatsappDisplay: '+241 76 20 96 43',
    /** Optional. Leave empty to hide every email link. */
    email: '',
    /**
     * Optional contact form. Leave `endpoint` empty to hide the form.
     * Works with any service that accepts a POST (Formspree, Getform, Basin…).
     */
    form: {
      endpoint: '',
      hiddenFields: {},
    },
  },

  /** Only these four networks are shown. Remove an entry to hide it. */
  social: [
    { id: 'github', label: 'GitHub', handle: 'toge021', url: 'https://github.com/toge021' },
    { id: 'instagram', label: 'Instagram', handle: 'lionel9b', url: 'https://instagram.com/lionel9b' },
    { id: 'tiktok', label: 'TikTok', handle: 'lionel9b', url: 'https://www.tiktok.com/@lionel9b' },
    { id: 'whatsapp', label: 'WhatsApp', handle: '+241 76 20 96 43', url: 'https://wa.me/24176209643' },
  ],

  theme: {
    /** Optional accent override (light theme), e.g. '#2f5d50'. Empty = default. */
    accent: '',
  },

  motion: {
    /** false disables every reveal and page transition for all visitors. */
    enabled: true,
  },

  content: {
    /**
     * Some project details are marked `verify: true` in data/projects.js
     * because they still need to be confirmed. They stay hidden while this is false.
     */
    revealUnverified: false,
  },

  seo: {
    titleSuffix: ' — Lionel Melo',
    ogImage: '/assets/images/interface/og-default.png',
    pages: {
      home: {
        path: '/',
        title: 'Lionel Melo — Développeur et créateur de projets numériques',
        description:
          'Portfolio de Lionel Melo. Applications web, bots WhatsApp et Telegram, outils et logiciels, en C, C++, Python et JavaScript.',
      },
      about: {
        path: '/pages/about.html',
        title: 'À propos',
        description: 'Qui je suis, ce que je construis et la façon dont je travaille.',
      },
      projects: {
        path: '/pages/projects.html',
        title: 'Réalisations',
        description: 'Sillon, Kewaa, Bothub, Bizgab, Llamabuzz, des bots WhatsApp et Telegram, IPTV et d’autres projets logiciels.',
      },
      project: {
        path: '/pages/project.html',
        title: 'Projet',
        description: 'Présentation détaillée d’un projet : objectif, fonctionnement, technologies et choix de conception.',
      },
      experience: {
        path: '/pages/experience.html',
        title: 'Parcours',
        description: 'Les langages et les technologies que j’utilise, et les projets où je les ai mis en pratique.',
      },
      contact: {
        path: '/pages/contact.html',
        title: 'Contact',
        description: 'Me contacter sur WhatsApp, ou me suivre sur GitHub, Instagram et TikTok.',
      },
      lab: {
        path: '/pages/lab.html',
        title: 'Lab',
        description: 'Quelques petites expériences d’interface : typographie variable, illustrations génératives, champ interactif.',
      },
    },
  },
};

export default settings;
