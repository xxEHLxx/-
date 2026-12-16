/**
 * data/skills.js — domains of intervention and technical skills.
 * Every technology listed here is evidenced by at least one documented project
 * (`projects` slugs) or by this portfolio itself ('portfolio').
 * Usage counts shown on the site are computed from these references.
 */

export const domains = [
  {
    id: 'platforms',
    index: '01',
    title: 'Plateformes web',
    text: 'Des produits complets, de l’interface à la base de données : comptes, catalogues, parcours, administration.',
    tags: ['Produit', 'Full-stack', 'Administration'],
    glyph: 'platform',
  },
  {
    id: 'applications',
    index: '02',
    title: 'Applications',
    text: 'Des applications web et mobiles qui tiennent face au réseau, à la mémoire et aux usages réels — y compris hors ligne.',
    tags: ['Web', 'Mobile', 'Hors ligne'],
    glyph: 'application',
  },
  {
    id: 'api',
    index: '03',
    title: 'API & systèmes backend',
    text: 'Des services au contrat net : routes lisibles, erreurs explicites, informations sensibles gardées côté serveur.',
    tags: ['Node.js', 'API', 'Données'],
    glyph: 'api',
  },
  {
    id: 'automation',
    index: '04',
    title: 'Automatisations',
    text: 'Des moteurs d’événements et de règles qui travaillent en continu : messagerie, plugins, agents configurables.',
    tags: ['Événements', 'Règles', 'Plugins'],
    glyph: 'automation',
  },
  {
    id: 'interfaces',
    index: '05',
    title: 'Interfaces',
    text: 'Des interfaces qui rendent les systèmes lisibles : états conçus, hiérarchie claire, mouvement au service du sens.',
    tags: ['UI', 'Motion', 'Accessibilité'],
    glyph: 'interface',
  },
  {
    id: 'infrastructure',
    index: '06',
    title: 'Infrastructures logicielles',
    text: 'Conteneurs, reverse proxy, processus supervisés : des fondations isolées, limitées et exploitables.',
    tags: ['Docker', 'Nginx', 'PM2'],
    glyph: 'infrastructure',
  },
];

export const skills = [
  {
    id: 'languages',
    label: 'Langages & Web',
    items: [
      { name: 'JavaScript', refs: ['portfolio'] },
      { name: 'HTML5', refs: ['portfolio'] },
      { name: 'CSS3', refs: ['portfolio'] },
      { name: 'SVG', refs: ['portfolio'] },
    ],
  },
  {
    id: 'backend',
    label: 'Backend & API',
    items: [
      { name: 'Node.js', refs: ['bothub', 'sillon', 'sillon-api', 'llamabuzz', 'kewa'] },
      { name: 'API REST', refs: ['sillon-api', 'llamabuzz', 'bothub'] },
      { name: 'Google OAuth', refs: ['llamabuzz'] },
    ],
  },
  {
    id: 'data',
    label: 'Données & stockage',
    items: [
      { name: 'Supabase', refs: ['bothub', 'sillon', 'sillon-api'] },
      { name: 'Cloudflare R2', refs: ['sillon', 'sillon-api'] },
      { name: 'IndexedDB', refs: ['sillon'] },
    ],
  },
  {
    id: 'infrastructure',
    label: 'Infrastructure',
    items: [
      { name: 'Docker', refs: ['bothub'] },
      { name: 'Nginx', refs: ['bothub'] },
      { name: 'PM2', refs: ['bothub', 'llamabuzz'] },
    ],
  },
  {
    id: 'messaging',
    label: 'Messagerie & automatisation',
    items: [
      { name: 'Baileys', refs: ['kewa'] },
      { name: 'Plugins & règles', refs: ['kewa'] },
    ],
  },
  {
    id: 'mobile',
    label: 'Mobile & sécurité',
    items: [
      { name: 'Capacitor', refs: ['sillon'] },
      { name: 'AES-256-GCM', refs: ['sillon'] },
      { name: 'Android Keystore', refs: ['sillon'] },
    ],
  },
  {
    id: 'motion',
    label: 'Interface & motion',
    items: [
      { name: 'GSAP', refs: ['portfolio'] },
      { name: 'ScrollTrigger', refs: ['portfolio'] },
      { name: 'Lenis', refs: ['portfolio'] },
    ],
  },
];

export default skills;
