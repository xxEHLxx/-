// Pages d'information : confidentialité et conditions d'utilisation. Contenu factuel, aligné sur le fonctionnement réel.
import { h, link } from '../core.js';
import { loadSite } from '../site.js';

const n = (v, unit) => (Number.isFinite(Number(v)) ? `${v} ${unit}` : 'une durée limitée');

function privacy(s) {
  const r = s.retention || {};
  return [
    h('p.lead', `Cette page décrit les données traitées par ${s.name || 'KEWA'} et la façon dont elles sont protégées.`),
    h('h2', 'Données de compte'),
    h('ul', h('li', 'Adresse e-mail et nom choisis à l’inscription.'), h('li', 'Mot de passe facultatif, stocké uniquement sous forme d’empreinte.'), h('li', 'Sessions de connexion actives, que vous pouvez consulter et fermer depuis les paramètres.')),
    h('h2', 'WhatsApp'),
    h('ul', h('li', 'Votre numéro est relié par code d’appairage. Les clés de session WhatsApp restent sur le serveur et ne sont jamais affichées dans l’interface.'),
      h('li', 'Une session valide n’est pas supprimée automatiquement à la suite d’une simple déconnexion ou d’un redémarrage.'),
      h('li', 'Vous pouvez suspendre ou retirer un numéro à tout moment.')),
    h('h2', 'Conversations et enregistrements'),
    h('ul', h('li', `Seule une fenêtre récente des échanges est conservée pour donner du contexte à l’agent (${n(r.messagesKept, 'messages')} par conversation au plus).`),
      h('li', `Les conversations inactives sont effacées après ${n(r.conversationIdleDays, 'jours')}.`),
      h('li', `Le journal d’activité est conservé ${n(r.activityDays, 'jours')}. Les commandes, réservations et demandes clôturées sont conservées ${n(r.recordsClosedDays, 'jours')}.`)),
    h('h2', 'Intelligence artificielle'),
    h('ul', h('li', 'Pour rédiger une réponse, le message reçu, les consignes de l’agent et les connaissances utiles sont transmis au fournisseur de modèles d’IA utilisé par la plateforme.'),
      h('li', 'Les clés d’accès au fournisseur restent sur le serveur.'),
      h('li', 'L’IA ne peut ni publier un agent, ni modifier ses propres permissions, ni accéder aux secrets de la plateforme.')),
    h('h2', 'Avatars'),
    h('p', 'Les visages des agents sont dessinés par un moteur graphique à partir de paramètres. Ce ne sont pas des photographies et ils ne représentent aucune personne réelle.'),
    h('h2', 'Contact'),
    h('p', s.contactEmail ? ['Pour toute question sur vos données : ', h('a', { href: `mailto:${s.contactEmail}` }, s.contactEmail), '.'] : 'Pour toute question sur vos données, contactez l’administrateur de la plateforme depuis votre espace.')
  ];
}

function terms(s) {
  return [
    h('p.lead', `En utilisant ${s.name || 'KEWA'}, vous acceptez les règles suivantes.`),
    h('h2', 'Le service'),
    h('p', 'KEWA permet d’adopter ou de créer des agents d’intelligence artificielle et de les relier à un numéro WhatsApp que vous contrôlez. Vous restez responsable des numéros que vous reliez et des messages envoyés en votre nom.'),
    h('h2', 'Usage acceptable'),
    h('ul', h('li', 'Pas d’envoi de messages non sollicités en masse ni de contenu illégal, trompeur ou haineux.'), h('li', 'Respect des conditions d’utilisation de WhatsApp.'), h('li', 'Informez vos contacts lorsqu’ils échangent avec un agent automatisé.')),
    h('h2', 'Agents publiés'),
    h('p', 'Les agents de la marketplace sont relus avant publication. Les propositions générées par l’IA ne sont jamais publiées sans validation humaine. Un agent peut être suspendu s’il enfreint ces règles.'),
    h('h2', 'Limites'),
    h('p', 'Les réponses produites par l’IA peuvent comporter des erreurs. Vérifiez les informations importantes (prix, disponibilités, engagements) et gardez la possibilité de reprendre la main sur une conversation.'),
    h('h2', 'Évolution'),
    h('p', 'Ces conditions peuvent évoluer avec le service. La version en vigueur est toujours celle publiée sur cette page.'),
    h('p.small.faint', 'Voir aussi : ', link('/confidentialite', 'Confidentialité'), '.')
  ];
}

export default async function legal(ctx) {
  const s = await loadSite();
  const view = h('article.legal', h('span.kicker', 'Informations'), h('h1', ctx.opts.title), ...(ctx.opts.doc === 'privacy' ? privacy(s) : terms(s)));
  view.pageTitle = ctx.opts.title;
  return view;
}
