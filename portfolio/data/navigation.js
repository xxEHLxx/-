/**
 * Site map — used by the header, the full-screen menu, the footer and page transitions.
 * `id` must match the `data-page` attribute of the <body> of each document.
 */
export const navigation = [
  { id: 'home', index: '00', label: 'Index', caption: 'Accueil', href: '/' },
  { id: 'projects', index: '01', label: 'Réalisations', caption: 'Work', href: '/pages/projects.html', match: ['project'] },
  { id: 'about', index: '02', label: 'Approche', caption: 'About', href: '/pages/about.html' },
  { id: 'experience', index: '03', label: 'Parcours', caption: 'Experience', href: '/pages/experience.html' },
  { id: 'lab', index: '04', label: 'Lab', caption: 'Experiments', href: '/pages/lab.html' },
  { id: 'contact', index: '05', label: 'Contact', caption: 'Contact', href: '/pages/contact.html' },
];

/** Labels shown in the page-transition overlay. */
export const pageLabels = {
  home: 'Index',
  projects: 'Réalisations',
  project: 'Étude de cas',
  about: 'Approche',
  experience: 'Parcours',
  lab: 'Lab',
  contact: 'Contact',
  error: 'Erreur 404',
};

export default navigation;
