/**
 * Informations globales du site.
 * Toute modification d’identité, de contact ou de navigation se fait ici.
 */
export const site = {
  name: 'Exaucé Hardy',
  firstName: 'Exaucé',
  lastName: 'Hardy',
  initials: 'EH',
  email: 'loubexau@gmail.com',
  city: 'Orléans',
  country: 'France',
  // Coordonnées géographiques d’Orléans (centre-ville), arrondies.
  coords: { lat: '47.90° N', lon: '1.91° E' },
  timeZone: 'Europe/Paris',
  university: "Université d’Orléans",
  studies: 'Mathématiques & Physique',
  lang: 'fr',
  locale: 'fr_FR',

  /**
   * URL publique utilisée pour les balises canoniques, Open Graph et le sitemap.
   * Ordre de priorité au moment du build :
   *   1. variable d’environnement SITE_URL
   *   2. variable système Vercel VERCEL_PROJECT_PRODUCTION_URL
   *   3. valeur ci-dessous
   */
  fallbackUrl: 'https://exaucehardy.vercel.app',

  tagline: 'Mathématiques, physique et code',
  description:
    "Exaucé Hardy, étudiant en mathématiques et physique à l’Université d’Orléans. Bots WhatsApp et Telegram, automatisation, agent IA sur VPS. C, C++, Python, JavaScript, HTML, CSS.",

  /** Réseaux sociaux (rel="me"). */
  socials: [
    { label: 'Instagram', handle: '@007.loub', url: 'https://www.instagram.com/007.loub/' },
    { label: 'X', handle: '@hardy_loub', url: 'https://x.com/hardy_loub' },
    { label: 'LinkedIn', handle: 'hardy-loub', url: 'https://www.linkedin.com/in/hardy-loub-788aa9435' },
  ],

  nav: [
    { href: '/projets', label: 'Projets' },
    { href: '/a-propos', label: 'Parcours' },
    { href: '/competences', label: 'Langages' },
    { href: '/contact', label: 'Contact' },
  ],
};
