/**
 * data/experience.js — what each project taught me.
 * Not a timeline: no dates are published until they are confirmed.
 * Add `period: '2025'` to an entry to display it.
 */

export const lessons = [
  {
    project: 'kewaa',
    title: 'Traiter des événements en temps réel',
    learned: ['Se connecter à WhatsApp avec Baileys', 'Organiser un programme en plugins', 'Gérer les déconnexions et les reconnexions', 'Passer de commandes textuelles à une interface web sans rien casser'],
  },
  {
    project: 'bothub',
    title: 'Déployer et surveiller plusieurs projets',
    learned: ['Isoler des projets avec Docker', 'Router des domaines avec Nginx', 'Superviser des processus avec PM2', 'Séparer les journaux des projets et ceux de l’outil'],
  },
  {
    project: 'sillon',
    title: 'Concevoir une écoute continue',
    learned: ['Garder un lecteur actif pendant la navigation', 'Charger un catalogue par lots', 'Donner un affichage à chaque erreur', 'Porter une interface web sur mobile avec Capacitor'],
  },
  {
    project: 'llamabuzz',
    title: 'Gérer des comptes et des droits',
    learned: ['Connexion avec Google OAuth', 'Contrôler les droits côté serveur', 'Isoler les services externes'],
  },
  {
    project: 'bizgab',
    title: 'Structurer une marketplace',
    learned: ['Modéliser annonces, catégories et vendeurs', 'Penser deux parcours qui se croisent', 'Mettre l’image et le prix au premier plan'],
  },
];

export default lessons;
