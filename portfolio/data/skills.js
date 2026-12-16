/**
 * data/skills.js — what I do, the languages I use and the technologies behind each project.
 * Every technology listed here is used in at least one project of data/projects.js
 * (`refs` are project slugs). Nothing is scored: no levels, no percentages.
 */

/** Three areas, shown on the home page. */
export const domains = [
  {
    id: 'web',
    title: 'Applications web',
    text: 'Des plateformes complètes, de l’interface au serveur : comptes, catalogues, lecteurs, administration.',
    refs: ['sillon', 'bizgab', 'llamabuzz'],
  },
  {
    id: 'bots',
    title: 'Bots et automatisation',
    text: 'Des bots WhatsApp écrits avec Baileys, des bots Telegram, et des outils pour gérer des groupes.',
    refs: ['kewaa'],
  },
  {
    id: 'tools',
    title: 'Outils et logiciels',
    text: 'Des outils pour mon propre travail, comme un panneau de déploiement, et des programmes hors du web.',
    refs: ['bothub'],
  },
];

/** Programming languages, in two families. No levels. */
export const languages = [
  { group: 'Web et serveur', names: ['JavaScript', 'HTML', 'CSS'], use: 'Mes interfaces web, mes serveurs Node.js et mes bots.' },
  { group: 'Programmes', names: ['C', 'C++', 'Python'], use: 'Mes programmes et outils en dehors du web.' },
];

/** Technologies grouped by use, each linked to the projects that use it. */
export const stacks = [
  {
    id: 'server',
    label: 'Serveur',
    items: [
      { name: 'Node.js', refs: ['sillon', 'kewaa', 'bothub', 'llamabuzz'] },
      { name: 'Google OAuth', refs: ['llamabuzz'] },
      { name: 'Supabase', refs: ['bothub'] },
    ],
  },
  {
    id: 'messaging',
    label: 'Messagerie',
    items: [
      { name: 'Baileys (WhatsApp)', refs: ['kewaa', 'bots'] },
      { name: 'Bots Telegram', refs: ['bots'] },
    ],
  },
  {
    id: 'infra',
    label: 'Déploiement',
    items: [
      { name: 'Docker', refs: ['bothub'] },
      { name: 'Nginx', refs: ['bothub'] },
      { name: 'PM2', refs: ['bothub', 'llamabuzz'] },
    ],
  },
  {
    id: 'mobile',
    label: 'Mobile',
    items: [{ name: 'Capacitor', refs: ['sillon'] }],
  },
];

export default stacks;
