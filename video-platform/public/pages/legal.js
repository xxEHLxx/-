/**
 * Pages juridiques. Les informations propres à l'exploitant proviennent de la configuration
 * (variables LEGAL_*). Une information non renseignée est signalée comme telle, jamais inventée.
 */
import { h, icon, fmtDate } from '/assets/js/dom.js';
import { state } from '/assets/js/state.js';

function value(v, envName) {
  return v ? v : h('span.badge.badge-warn', icon('warning'), `Non renseigné par l’exploitant (${envName})`);
}

function terms(c, L) {
  return [
    h('h1', 'Conditions d’utilisation'),
    h('p.muted', `En vigueur depuis le ${fmtDate(L.effectiveDate)}.`),
    h('h2', '1. Objet'),
    h('p', `${c.brand.name} est un service en ligne gratuit permettant de publier, regarder et partager des vidéos. Il est exploité par `, value(L.operatorName, 'LEGAL_OPERATOR_NAME'), '.'),
    h('h2', '2. Gratuité'),
    h('p', 'Le service est entièrement gratuit. Il ne comporte ni publicité, ni abonnement, ni fonction payante, ni dispositif de monétisation.'),
    h('h2', '3. Compte'),
    h('ul',
      h('li', `L’inscription est réservée aux personnes âgées d’au moins ${L.minimumAge} ans.`),
      h('li', 'Vous êtes responsable de la confidentialité de votre mot de passe et de l’activité de votre compte. Vous pouvez à tout moment consulter vos appareils connectés et les déconnecter.'),
      h('li', 'Vous pouvez supprimer votre compte à tout moment depuis les paramètres ; vos contenus sont alors supprimés.')),
    h('h2', '4. Vos contenus'),
    h('ul',
      h('li', 'Vous restez titulaire des droits sur les vidéos et textes que vous publiez.'),
      h('li', `Vous accordez à l’exploitant une licence non exclusive, gratuite et mondiale, limitée à ce qui est nécessaire pour héberger, encoder, stocker, afficher et diffuser vos contenus dans le cadre du service, selon la visibilité que vous choisissez. Cette licence prend fin à la suppression du contenu.`),
      h('li', 'Vous garantissez disposer des droits nécessaires (musique, images, personnes filmées) et respecter les règles communautaires.')),
    h('h2', '5. Modération'),
    h('p', 'Les contenus sont analysés automatiquement. Les décisions sont graduées, motivées, notifiées et peuvent être contestées pendant 90 jours ; un recours est réexaminé automatiquement. Un signalement ne suffit jamais, à lui seul, à retirer un contenu.'),
    h('h2', '6. Disponibilité'),
    h('p', 'Le service est fourni en l’état. L’exploitant s’efforce d’en assurer la disponibilité et la sécurité mais ne peut garantir l’absence d’interruption. Des capacités techniques (stockage, encodage) peuvent temporairement limiter les nouveaux envois.'),
    h('h2', '7. Contact'),
    h('p', value(L.contactEmail, 'LEGAL_CONTACT_EMAIL')),
  ];
}

function privacy(c, L) {
  const R = c.retention || {};
  return [
    h('h1', 'Politique de confidentialité'),
    h('p.muted', `En vigueur depuis le ${fmtDate(L.effectiveDate)}.`),
    h('h2', 'Responsable du traitement'),
    h('p', value(L.operatorName, 'LEGAL_OPERATOR_NAME'), ' — ', value(L.operatorAddress, 'LEGAL_OPERATOR_ADDRESS')),
    h('p', 'Contact : ', value(L.dpoEmail || L.contactEmail, 'LEGAL_DPO_EMAIL ou LEGAL_CONTACT_EMAIL')),
    h('h2', 'Données traitées'),
    h('ul',
      h('li', 'Compte : adresse e-mail (jamais affichée publiquement), identifiant, nom affiché, photo et biographie facultatives. Le mot de passe n’est jamais stocké en clair : seule une empreinte est conservée par le service d’authentification.'),
      h('li', 'Contenus : vidéos, miniatures, sous-titres, commentaires, playlists.'),
      h('li', 'Activité : abonnements, réactions, historique de lecture et de recherche (suspendables à tout moment), préférences.'),
      h('li', 'Sécurité : appareils connectés (navigateur, adresse IP tronquée à l’affichage), journaux techniques sans mot de passe ni jeton.')),
    h('h2', 'Finalités'),
    h('p', 'Fournir le service (compte, publication, lecture, recommandations), le sécuriser (limitation des tentatives, détection des abus, modération automatisée) et vous notifier. Aucune donnée n’est vendue, ni utilisée à des fins publicitaires. Les recommandations personnalisées peuvent être désactivées.'),
    h('h2', 'Durées de conservation'),
    h('ul',
      h('li', 'Compte et contenus : jusqu’à leur suppression par vous.'),
      h('li', 'Historique de lecture : jusqu’à ce que vous l’effaciez (globalement ou vidéo par vidéo).'),
      h('li', `Historique de recherche : ${R.searchHistoryDays || 180} jours.`),
      h('li', `Notifications : ${R.notificationsDays || 180} jours.`),
      h('li', `Session de connexion : ${R.sessionDays || 30} jours sans activité.`),
      h('li', `Envois interrompus : ${Math.round((R.uploadSessionHours || 168) / 24)} jours, puis suppression automatique des données partielles.`),
      h('li', `Statistiques quotidiennes agrégées des vidéos : ${R.dailyStatsDays || 400} jours.`),
      h('li', `Sauvegardes de la base de données : les ${R.backupCount || 14} plus récentes.`)),
    h('h2', 'Sous-traitants'),
    h('ul',
      h('li', 'Supabase : base de données, authentification et stockage des images.'),
      h('li', 'Cloudflare R2 : stockage et diffusion des fichiers vidéo.'),
      h('li', 'Hébergement du serveur : ', value(L.hostingProvider, 'LEGAL_HOSTING_PROVIDER'), '.'),
      h('li', 'Analyse de modération : effectuée sur le serveur ; si l’exploitant l’active, une analyse complémentaire des textes et images est confiée à un fournisseur d’intelligence artificielle (Anthropic).')),
    h('h2', 'Vos droits'),
    h('p', 'Vous pouvez accéder à vos données et les exporter (Paramètres › Vos données), les rectifier, les effacer en supprimant votre compte, et vous opposer à la personnalisation des recommandations. Vous pouvez introduire une réclamation auprès de l’autorité de protection des données compétente (en France, la CNIL).'),
    h('h2', 'Cookies'),
    h('p', 'Seuls des cookies strictement nécessaires sont utilisés : deux cookies de session sécurisés (inaccessibles au JavaScript) lorsque vous êtes connecté. Vos préférences d’affichage sont enregistrées localement dans votre navigateur. Aucun cookie publicitaire ni de mesure d’audience tierce.'),
  ];
}

function rules(c) {
  return [
    h('h1', 'Règles communautaires'),
    h('p', `${c.brand.name} accueille toutes les créations dans le respect des personnes et de la loi.`),
    h('h2', 'Interdits'),
    h('ul',
      h('li', 'Contenus sexuels impliquant des mineurs, ou toute mise en danger d’enfants (retrait immédiat et fermeture du compte).'),
      h('li', 'Menaces, harcèlement, incitation à la haine ou à la violence envers des personnes ou des groupes.'),
      h('li', 'Arnaques, hameçonnage, fausses promesses de gains, demandes d’argent ou d’identifiants.'),
      h('li', 'Spam : publications répétitives, liens trompeurs, commentaires automatisés.'),
      h('li', 'Usurpation d’identité d’une personne ou d’une organisation.'),
      h('li', 'Contenus sexuels explicites, violence gratuite et choquante, promotion de l’automutilation.'),
      h('li', 'Atteinte aux droits d’auteur : ne publiez que ce que vous avez le droit de diffuser.')),
    h('h2', 'Comment les règles sont appliquées'),
    h('ul',
      h('li', 'La modération est automatisée et graduée : avertissement, diffusion limitée, masquage ou retrait du contenu, puis restrictions temporaires et suspension en cas de récidive sur 90 jours.'),
      h('li', 'Chaque décision est expliquée et notifiée. Vous pouvez la contester pendant 90 jours : le recours est réexaminé automatiquement et la décision est annulée si elle n’est pas confirmée avec un haut niveau de certitude.'),
      h('li', 'Un signalement ne suffit jamais à retirer un contenu. Les signalements sont pondérés selon la fiabilité de leurs auteurs, et les campagnes de signalements coordonnés sont détectées et neutralisées.')),
    h('h2', 'Signaler'),
    h('p', 'Utilisez « Signaler » dans le menu d’une vidéo, d’un commentaire, d’une chaîne ou d’un profil. Vous pouvez aussi bloquer un utilisateur pour ne plus voir ses commentaires.'),
  ];
}

function notice(c, L) {
  return [
    h('h1', 'Mentions légales'),
    h('dl.kv',
      h('dt', 'Service'), h('dd', c.brand.name),
      h('dt', 'Adresse du site'), h('dd', c.publicUrl),
      h('dt', 'Exploitant'), h('dd', value(L.operatorName, 'LEGAL_OPERATOR_NAME')),
      h('dt', 'Adresse'), h('dd', value(L.operatorAddress, 'LEGAL_OPERATOR_ADDRESS')),
      h('dt', 'Contact'), h('dd', value(L.contactEmail, 'LEGAL_CONTACT_EMAIL')),
      h('dt', 'Hébergement'), h('dd', value(L.hostingProvider, 'LEGAL_HOSTING_PROVIDER'))),
    h('h2', 'Crédits'),
    h('p', 'Polices Bricolage Grotesque et Manrope sous licence SIL Open Font License 1.1. Lecture HLS par hls.js (licence Apache 2.0).'),
  ];
}

export default async function legal({ params }) {
  const c = state.config;
  const L = c.legal;
  const map = { terms: ['Conditions d’utilisation', terms], privacy: ['Confidentialité', privacy], rules: ['Règles communautaires', rules], legal: ['Mentions légales', notice] };
  const [title, fn] = map[params.doc] || map.terms;
  const missing = ['operatorName', 'operatorAddress', 'contactEmail', 'hostingProvider'].filter((k) => !L[k]);
  const node = h('article.prose',
    missing.length && params.doc !== 'rules' ? h('p.notice.notice-warn', icon('warning'), h('span', 'Certaines informations légales n’ont pas encore été renseignées par l’exploitant de ce site.')) : null,
    ...fn(c, L));
  return { title, node };
}
