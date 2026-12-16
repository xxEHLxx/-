/**
 * Site map — used by the header, the mobile menu and the footer.
 * `id` must match the `data-page` attribute of the <body> of each document.
 */
export const navigation = [
  { id: 'home', label: 'Accueil', href: '/' },
  { id: 'projects', label: 'Réalisations', href: '/pages/projects.html', match: ['project'] },
  { id: 'about', label: 'À propos', href: '/pages/about.html' },
  { id: 'experience', label: 'Parcours', href: '/pages/experience.html' },
  { id: 'lab', label: 'Lab', href: '/pages/lab.html' },
  { id: 'contact', label: 'Contact', href: '/pages/contact.html' },
];

export default navigation;
