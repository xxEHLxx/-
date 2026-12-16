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

  tagline: 'Sciences, code & automatisation',
  description:
    "Portfolio d’Exaucé Hardy, étudiant en mathématiques et physique à l’Université d’Orléans. Bots WhatsApp et Telegram, automatisation, agent IA autonome sur VPS — en C, C++, Python, JavaScript, HTML et CSS.",

  nav: [
    { href: '/', label: 'Accueil', index: '00' },
    { href: '/a-propos', label: 'À propos', index: '01' },
    { href: '/projets', label: 'Projets', index: '02' },
    { href: '/competences', label: 'Compétences', index: '03' },
    { href: '/contact', label: 'Contact', index: '04' },
  ],
};
