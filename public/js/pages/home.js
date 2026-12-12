// Accueil public : présentation, agents réellement publiés, parcours en trois étapes.
import { h, icon, link, api, store, vocab, stagger } from '../core.js';
import { agentCard } from '../ui.js';

const DEMO = [
  ['in', 'Bonsoir, vous livrez à Owendo ?'],
  ['out', 'Bonsoir ! Oui, nous livrons à Owendo du lundi au samedi. Que souhaitez-vous commander ?'],
  ['in', 'Deux sacs de riz parfumé 25 kg.'],
  ['out', 'C’est noté. Je vous fais le récapitulatif avec le prix du catalogue et les frais de livraison, puis je l’enregistre après votre confirmation.']
];

export default async function home() {
  const list = await api('/api/marketplace?size=6&sort=popular').catch(() => ({ items: [], total: 0 }));
  const mk = vocab('module', 'module.marketplace');
  const studio = vocab('module', 'module.studio');
  const bubbles = h('div.bubbles', DEMO.map(([side, text], i) => h('div.bubble', { class: side, style: { 'animation-delay': `${0.4 + i * 0.9}s` } }, text)));
  return h('div',
    h('header.public-top', link('/', { class: 'brand' }, h('span.brand-mark', icon('leaf')), h('span', h('div.brand-name', 'KEWA'), h('div.brand-sub', 'Agents IA pour WhatsApp'))), h('div.spacer'),
      link('/marketplace', { class: 'btn ghost' }, mk.label),
      store.user ? link('/tableau-de-bord', { class: 'btn primary' }, 'Ouvrir mon espace') : [link('/connexion', { class: 'btn ghost' }, 'Connexion'), link('/inscription', { class: 'btn primary' }, 'Commencer')]),
    h('section.hero',
      h('div.hero-inner',
        h('div',
          h('span.tag.brand', icon('leaf', 's'), 'Né au Gabon, pensé pour WhatsApp'),
          h('h1', { style: { 'margin-top': '16px' } }, 'Des agents IA qui ', h('em', 'répondent, vendent et organisent'), ' pour vous.'),
          h('p.lead', 'Choisissez un agent dans la marketplace ou créez le vôtre en décrivant votre besoin. Reliez votre numéro WhatsApp par code d’appairage : tout se pilote depuis le web, sans commande à retenir.'),
          h('div.cta',
            link(store.user ? '/tableau-de-bord' : '/inscription', { class: 'btn primary' }, store.user ? 'Ouvrir mon espace' : 'Créer mon compte', icon('arrow-right', 's')),
            link('/marketplace', { class: 'btn' }, icon('store', 's'), `Parcourir ${mk.label}`))),
        h('div.hero-visual', h('div.phone', h('div.phone-head', h('div.avatar.s.pal-lagune', icon('chat')), h('div', h('div', { style: { 'font-weight': '700' } }, 'Votre boutique'), h('div.tiny.faint', 'Agent KEWA · exemple de conversation'))), bubbles)))),
    h('section.section',
      h('div.row.between', { style: { 'margin-bottom': '20px' } }, h('div', h('h2', 'Comment ça marche'), h('p.muted', 'Trois étapes, sans programmation.'))),
      stagger(h('div.grid.cols-3',
        feature('store', `1. Choisissez dans ${mk.label}`, 'Vente, service client, rendez-vous, gestion de groupes… Chaque agent a sa mission, ses outils et ses permissions affichés clairement.'),
        feature('phone', '2. Reliez votre numéro', 'Entrez votre numéro, saisissez le code d’appairage dans WhatsApp (Appareils connectés). Votre session reste à vous et n’est jamais effacée sans votre accord.'),
        feature('wand', `3. Ajustez ou créez avec ${studio.label}`, 'Décrivez votre activité en une phrase : l’IA propose une configuration, une identité et des connaissances à valider.')))),
    list.items.length ? h('section.section',
      h('div.row.between', { style: { 'margin-bottom': '20px' } }, h('div', h('h2', 'Agents disponibles'), h('p.muted', `${list.total} agent(s) publié(s) aujourd’hui.`)), link('/marketplace', { class: 'btn' }, 'Tout voir', icon('arrow-right', 's'))),
      stagger(h('div.grid.cards', list.items.map((a) => agentCard(a))))) : null,
    h('section.section',
      h('div.card', { style: { padding: 'clamp(20px,4vw,40px)' } },
        h('div.grid.cols-3',
          feature('shield-check', 'Vos données cloisonnées', 'Chaque agent ne voit que ce que vous lui autorisez. Les clés et secrets restent sur le serveur.'),
          feature('cpu', 'IA FreeModel', 'Les modèles proposés sont lus en direct chez le fournisseur ; vous pouvez en choisir un par agent.'),
          feature('history', 'Historique réel', 'Conversations utiles, commandes, réservations, demandes : tout est consultable, rien n’est inventé.')))),
    h('footer.footer', h('span', `© ${new Date().getFullYear()} KEWA`), h('span', 'Marketplace d’agents IA pour WhatsApp · Libreville')));
}
function feature(ic, title, text) {
  return h('div.feature', h('div.f-icon', icon(ic)), h('h3', title), h('p.muted', text));
}
