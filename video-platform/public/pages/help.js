import { h, icon } from '/assets/js/dom.js';
import { state } from '/assets/js/state.js';

const FAQ = [
  ['Est-ce vraiment gratuit ?', 'Oui. Toutes les fonctions sont gratuites pour tout le monde : il n’existe ni abonnement payant, ni fonction premium, ni publicité, ni monétisation.'],
  ['Quels formats puis-je envoyer ?', 'MP4, MOV, MKV, WebM et AVI. Le format est vérifié d’après le contenu réel du fichier, pas seulement son extension. Aucune limite arbitraire de taille ou de durée n’est imposée ; seules les limites techniques du stockage s’appliquent (environ 5 To par fichier).'],
  ['Mon envoi a été interrompu. Dois-je tout recommencer ?', 'Non. Le fichier est envoyé en parties. Si l’envoi est coupé (réseau, onglet fermé, appareil éteint), retournez sur « Envoyer une vidéo » : l’envoi interrompu y est listé. Sélectionnez de nouveau le même fichier : seules les parties manquantes sont envoyées. Un envoi interrompu est conservé ' + '{UPLOAD_TTL}' + ', puis nettoyé automatiquement.'],
  ['Quelles qualités sont proposées ?', 'Le lecteur propose une qualité automatique (selon votre connexion) et un choix manuel parmi 360p, 1440p et 2160p (4K), selon la résolution de la vidéo d’origine. Une vidéo n’est jamais agrandie artificiellement : une vidéo 1080p est proposée en 360p et en « Qualité d’origine », mais pas en 1440p.'],
  ['Pourquoi ma vidéo est-elle « en traitement » ?', 'Après l’envoi, la vidéo est analysée puis encodée en plusieurs qualités et formats (H.264 pour une compatibilité universelle, et AV1 plus économe lorsque c’est utile). Cela prend de quelques minutes à davantage pour les vidéos longues ou en 4K. Vous êtes notifié à la fin. Le fichier d’origine est supprimé uniquement après vérification complète des versions encodées.'],
  ['Publique, non répertoriée ou privée ?', 'Publique : visible partout. Non répertoriée : accessible uniquement avec le lien, absente de la recherche et des recommandations. Privée : visible seulement par vous et les personnes que vous invitez depuis le studio, grâce à des liens temporaires signés.'],
  ['Comment ajouter des sous-titres ?', 'Dans le studio, ouvrez la vidéo puis la section « Sous-titres » et importez un fichier WebVTT (.vtt) ou SubRip (.srt, converti automatiquement). La plateforme ne génère pas de sous-titres automatiquement.'],
  ['Comment fonctionne la modération ?', 'Elle est entièrement automatisée, graduée et explicable : avertissement, limitation, masquage, retrait, puis restrictions temporaires pour les récidives. Un signalement ne suffit jamais à retirer un contenu ; les vagues de signalements coordonnés sont détectées et ignorées. Chaque décision est motivée et peut être contestée pendant 90 jours depuis « Modération et recours » ; le recours est réexaminé automatiquement.'],
  ['J’ai oublié mon mot de passe.', 'Sur la page de connexion, choisissez « Mot de passe oublié ? ». Un lien sécurisé vous est envoyé par e-mail ; il suffit de l’ouvrir pour choisir un nouveau mot de passe. Aucun code n’est demandé.'],
  ['Puis-je installer une application ?', 'Ce service est un site web, sans application à installer. Il fonctionne dans les navigateurs récents sur ordinateur, sur iPhone (Safari) et sur Android (Chrome).'],
  ['Comment récupérer ou supprimer mes données ?', 'Dans Paramètres › Vos données : téléchargez l’ensemble de vos données au format JSON, ou supprimez définitivement votre compte et toutes vos vidéos.'],
];

const KEYS = [
  ['Espace ou K', 'Lecture / pause'], ['J / L', 'Reculer / avancer de 10 s'], ['← / →', 'Reculer / avancer de 5 s'], ['↑ / ↓', 'Volume'],
  ['M', 'Couper le son'], ['F', 'Plein écran'], ['T', 'Mode cinéma'], ['I', 'Mini-lecteur'], ['C', 'Sous-titres'],
  ['0 à 9', 'Aller à 0 %… 90 %'], ['< / >', 'Vitesse de lecture'], [', / .', 'Image par image (en pause)'], ['Maj + N', 'Vidéo suivante'], ['/', 'Rechercher'],
];

export default async function help() {
  const hours = state.config.retention?.uploadSessionHours || 168;
  const ttl = hours % 24 === 0 ? `${hours / 24} jours` : `${hours} heures`;
  const node = h('div.prose',
    h('h1', 'Aide'),
    h('p', `${state.config.brand.name} est une plateforme vidéo indépendante, gratuite et sans publicité.`),
    h('h2', 'Questions fréquentes'),
    h('div.faq', FAQ.map(([q, a]) => h('details', h('summary', q), h('div', a.replace('{UPLOAD_TTL}', `pendant ${ttl}`))))),
    h('h2', 'Raccourcis clavier du lecteur'),
    h('div.shortcuts', KEYS.map(([k, d]) => h('div', h('kbd', k), h('span.muted', d)))),
    h('h2', 'Sur mobile'),
    h('ul',
      h('li', 'Touchez la vidéo pour afficher ou masquer les commandes.'),
      h('li', 'Touchez deux fois à gauche ou à droite pour reculer ou avancer de 10 secondes ; au centre pour le plein écran.'),
      h('li', 'Le bouton ⚙ donne accès à la qualité, la vitesse, les sous-titres et la lecture automatique.')),
    h('h2', 'Nous contacter'),
    state.config.legal.contactEmail
      ? h('p', 'Écrivez-nous à ', h('a.link', { href: `mailto:${state.config.legal.contactEmail}`, 'data-external': '' }, state.config.legal.contactEmail), '.')
      : h('p.notice.notice-warn', icon('info'), h('span', 'L’exploitant de ce site n’a pas encore renseigné d’adresse de contact.')),
    h('p', h('a.link', { href: '/rules' }, 'Règles communautaires'), ' · ', h('a.link', { href: '/terms' }, 'Conditions d’utilisation'), ' · ', h('a.link', { href: '/privacy' }, 'Confidentialité'), ' · ', h('a.link', { href: '/legal' }, 'Mentions légales')));
  return { title: 'Aide', node };
}
