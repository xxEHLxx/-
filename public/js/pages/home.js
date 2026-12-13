// Site public : intro de marque, hero, fonctionnement, gestion WhatsApp, agents réels, marketplace, univers KEWA, appel à l'action.
// Toutes les données affichées viennent de l'API (agents publiés, catégories réelles) ; rien n'est simulé.
import { h, icon, link, api, store, vocab, num, reducedMotion } from '../core.js';
import { brandIntro, logoNode, counter } from '../site.js';
import { liveAvatar, stage } from '../stage.js';
import { agentHref } from '../ui.js';
import { SLOGAN } from '../brand.js';

const svgNode = (markup) => { const t = document.createElement('template'); t.innerHTML = markup; return t.content.firstElementChild; };

// Illustrations originales (trait et aplats de la palette KEWA).
const ART = {
  choose: `<svg viewBox="0 0 240 120" aria-hidden="true"><rect x="22" y="22" width="58" height="76" rx="14" fill="#E6F4EC"/><rect x="91" y="14" width="58" height="92" rx="14" fill="#fff" stroke="#0B6B47" stroke-width="2"/><rect x="160" y="22" width="58" height="76" rx="14" fill="#E8F0FA"/><circle cx="120" cy="44" r="14" fill="#17A26B"/><path d="M104 78h32M110 88h20" stroke="#0B6B47" stroke-width="4" stroke-linecap="round"/><circle cx="51" cy="48" r="10" fill="#9BD7B6"/><circle cx="189" cy="48" r="10" fill="#9CC0E6"/><circle cx="140" cy="24" r="6" fill="#F2B705"/></svg>`,
  pair: `<svg viewBox="0 0 240 120" aria-hidden="true"><rect x="84" y="8" width="72" height="104" rx="16" fill="#fff" stroke="#14201A" stroke-width="2"/><rect x="96" y="40" width="48" height="22" rx="7" fill="#E6F4EC"/><text x="120" y="56" text-anchor="middle" font-family="monospace" font-size="11" font-weight="700" fill="#0B6B47">KW·4821</text><path d="M30 60c18 0 26-18 46-18M164 60c18 0 26 18 46 18" stroke="#17A26B" stroke-width="2.5" stroke-dasharray="4 6" fill="none" stroke-linecap="round"/><circle cx="26" cy="60" r="8" fill="#0E5FA8"/><circle cx="214" cy="78" r="8" fill="#F2B705"/><path d="M110 82h20" stroke="#14201A" stroke-width="3" stroke-linecap="round"/></svg>`,
  tune: `<svg viewBox="0 0 240 120" aria-hidden="true"><rect x="30" y="18" width="180" height="84" rx="16" fill="#fff" stroke="#E3E8E4" stroke-width="2"/><path d="M52 42h136M52 62h136M52 82h136" stroke="#E3E8E4" stroke-width="6" stroke-linecap="round"/><path d="M52 42h70M52 62h112M52 82h44" stroke="#17A26B" stroke-width="6" stroke-linecap="round"/><circle cx="122" cy="42" r="9" fill="#fff" stroke="#0B6B47" stroke-width="3"/><circle cx="164" cy="62" r="9" fill="#fff" stroke="#0E5FA8" stroke-width="3"/><circle cx="96" cy="82" r="9" fill="#fff" stroke="#D99A00" stroke-width="3"/></svg>`,
  follow: `<svg viewBox="0 0 240 120" aria-hidden="true"><rect x="26" y="16" width="188" height="88" rx="16" fill="#fff" stroke="#E3E8E4" stroke-width="2"/><path d="M50 84V64M74 84V48M98 84V58M122 84V36M146 84V52M170 84V42M194 84V30" stroke="#17A26B" stroke-width="10" stroke-linecap="round"/><path d="M50 84h146" stroke="#E3E8E4" stroke-width="2"/><circle cx="194" cy="30" r="7" fill="#F2B705"/></svg>`,
  names: `<svg viewBox="0 0 300 150" aria-hidden="true"><g fill="none" stroke-linecap="round"><path d="M20 120c40-70 90-90 140-70s90 10 120-30" stroke="#5BE3A8" stroke-width="2" stroke-dasharray="3 8"/></g><rect x="30" y="34" width="96" height="34" rx="17" fill="rgba(91,227,168,.14)" stroke="#5BE3A8"/><rect x="150" y="70" width="110" height="34" rx="17" fill="rgba(242,183,5,.14)" stroke="#F2B705"/><rect x="90" y="104" width="86" height="30" rx="15" fill="rgba(96,165,250,.14)" stroke="#60A5FA"/><circle cx="50" cy="51" r="7" fill="#5BE3A8"/><circle cx="172" cy="87" r="7" fill="#F2B705"/><circle cx="108" cy="119" r="6" fill="#60A5FA"/><path d="M64 51h46M186 87h58M120 119h40" stroke="#EAF0EC" stroke-width="5" stroke-linecap="round" opacity=".7"/></svg>`,
  faces: `<svg viewBox="0 0 300 150" aria-hidden="true"><circle cx="150" cy="75" r="56" fill="none" stroke="#5BE3A8" stroke-dasharray="2 7" stroke-width="2"/><circle cx="150" cy="75" r="36" fill="rgba(91,227,168,.12)"/><path d="M128 96c4-14 40-14 44 0" stroke="#EAF0EC" stroke-width="3" fill="none" stroke-linecap="round"/><circle cx="150" cy="66" r="13" fill="#EAF0EC" opacity=".85"/><path d="M134 60h32" stroke="#5BE3A8" stroke-width="4" stroke-linecap="round"/><g fill="#F2B705"><circle cx="212" cy="40" r="4"/><circle cx="86" cy="112" r="3"/></g><path d="M40 75h40M220 75h40" stroke="#60A5FA" stroke-width="2" stroke-dasharray="1 6" stroke-linecap="round"/></svg>`,
  human: `<svg viewBox="0 0 300 150" aria-hidden="true"><rect x="40" y="38" width="96" height="74" rx="14" fill="rgba(255,255,255,.05)" stroke="rgba(255,255,255,.18)"/><path d="M58 62h60M58 78h44M58 94h52" stroke="#B3C4BA" stroke-width="4" stroke-linecap="round" opacity=".6"/><path d="M146 75h30" stroke="#5BE3A8" stroke-width="2" stroke-dasharray="3 5"/><circle cx="214" cy="75" r="34" fill="rgba(91,227,168,.14)" stroke="#5BE3A8"/><path d="M199 76l10 10 20-22" stroke="#5BE3A8" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  cta: `<svg viewBox="0 0 200 200" aria-hidden="true" fill="none" stroke="#fff" stroke-width="1.5"><circle cx="100" cy="100" r="96"/><circle cx="100" cy="100" r="70"/><circle cx="100" cy="100" r="44"/><path d="M4 100h192M100 4v192"/></svg>`
};
const art = (k) => svgNode(ART[k]);

function heroBg() {
  return h('div.hero-bg', { 'aria-hidden': 'true' }, h('div.blob.b1'), h('div.blob.b2'), h('div.blob.b3'),
    svgNode('<svg class="lines" viewBox="0 0 1200 800" preserveAspectRatio="none"><path d="M-20 620C200 520 320 700 560 600S900 380 1220 460"/><path d="M-20 300C240 220 380 380 620 300S960 120 1220 180"/><path d="M200 -20C260 200 140 360 300 520S520 760 480 820"/></svg>'));
}

// Orbite du hero : de vrais agents publiés gravitent autour du symbole KEWA.
const SAT_POS = [[2, 14], [75, 6], [80, 66], [6, 70]];
function orbit(agents) {
  const o = h('div.orbit', h('div.ring'), h('div.ring.r2'), h('div.core', logoNode({ variant: 'symbol', animated: !reducedMotion() })));
  agents.slice(0, 4).forEach((a, i) => {
    const sat = link(agentHref(a), { class: 'sat', 'aria-label': `${a.name}${a.persona && a.persona.role ? `, ${a.persona.role}` : ''}` },
      liveAvatar(a, { animated: i < 2 }), h('span.sat-label', a.name));
    sat.style.setProperty('--i', i);
    sat.style.setProperty('left', `${SAT_POS[i][0]}%`); sat.style.setProperty('top', `${SAT_POS[i][1]}%`);
    o.appendChild(sat);
  });
  const lead = agents.find((a) => a.tagline);
  if (lead) {
    const pop = h('div.chat-pop', h('b', lead.name), lead.tagline);
    pop.style.setProperty('left', '-10%'); pop.style.setProperty('top', '45%');
    o.appendChild(pop);
  }
  return o;
}

function hero(agents) {
  const words = SLOGAN.replace(/\.$/, '').split(' ');
  const title = h('h1', { 'aria-label': SLOGAN });
  words.forEach((w, i) => {
    const span = h('span.w', { 'aria-hidden': 'true', class: w === 'visage' ? 'hl' : '' }, w);
    span.style.setProperty('--i', i);
    title.append(span, i < words.length - 1 ? ' ' : '.');
  });
  return h('section.hero',
    heroBg(),
    h('div.container',
      h('div',
        h('span.hero-kicker', h('span.k-dot', icon('leaf')), 'Plateforme gabonaise d’agents IA pour WhatsApp'),
        title,
        h('p.lead', 'Choisissez un agent dans la marketplace ou créez le vôtre avec l’IA. Reliez votre numéro WhatsApp en saisissant un simple code, puis pilotez tout depuis le web : réponses, ventes, rendez-vous, groupes.'),
        h('div.hero-cta',
          store.user ? link('/tableau-de-bord', { class: 'btn primary lg' }, 'Ouvrir mon espace', icon('arrow-right', 's'))
            : link('/inscription', { class: 'btn primary lg' }, 'Créer mon compte', icon('arrow-right', 's')),
          store.user ? link('/marketplace', { class: 'btn lg' }, icon('store', 's'), 'Explorer la marketplace')
            : link('/connexion', { class: 'btn lg' }, 'Se connecter')),
        h('div.hero-proof',
          h('span', icon('qr'), 'Connexion par code d’appairage'),
          h('span', icon('shield-check'), 'Publication validée par un humain'),
          h('span', icon('lock'), 'Secrets gardés côté serveur'))),
      h('div.hero-visual', orbit(agents))));
}

// Ce que KEWA gère sur WhatsApp : comptes multiples, modération graphique, automatisations (fonctions réelles du tableau de bord).
function platform() {
  const feats = [
    ['whatsapp', 'Plusieurs numéros', 'Reliez plusieurs comptes WhatsApp par QR ou code à 8 caractères. Chacun garde sa session, ses agents et ses groupes, sans jamais gêner les autres.'],
    ['shield', 'Modération automatique', 'Anti-lien avec domaines autorisés ou interdits, anti-spam, anti-flood, détection d’arnaques, avertissements et sanction automatique.'],
    ['users', 'Membres et admins', 'Ajoutez, retirez, nommez ou rétrogradez des membres en un clic, avec le résultat exact renvoyé par WhatsApp pour chacun.'],
    ['lock', 'Groupes protégés', 'Envoi réservé aux admins, infos verrouillées, approbation des adhésions, lien d’invitation et rétablissement automatique des réglages.'],
    ['bot', 'Automatisations', 'Des agents IA répondent, prennent les commandes et relancent vos clients, sur le numéro de votre choix, dans les limites que vous fixez.'],
    ['history', 'Historique complet', 'Chaque action, automatique ou manuelle, est tracée avec sa raison et son résultat réel : rien n’est présenté comme réussi s’il a échoué.']
  ];
  const preview = h('div.pf-preview', { dataset: { reveal: '' }, 'aria-hidden': 'true' },
    h('div.pf-bar', h('i'), h('i'), h('i'), h('span', 'Aperçu illustratif · Groupes')),
    h('div.pf-body',
      ...[['link', 'Anti-lien', 'Supprimer + avertir', true], ['bolt', 'Anti-flood', '6 messages / 10 s', true], ['shield', 'Anti-arnaque', 'Supprimer + avertir', true], ['handshake', 'Message d’accueil', 'Règles incluses', false]].map(([ic, t, d, on], i) =>
        h('div.pf-rule', { style: { '--d': i } }, h('span.pf-ico', icon(ic, 's')), h('span.pf-txt', h('b', t), h('small', d)), h('span.pf-switch', { class: on ? 'on' : '' }))),
      h('div.pf-log', icon('check', 's'), h('span', 'Message avec lien supprimé · avertissement 1/3'))));
  return h('section.sec.alt#plateforme',
    h('div.container.pf-grid',
      h('div',
        h('div.sec-head', { dataset: { reveal: '' } }, h('span.kicker', 'Tableau de bord WhatsApp'), h('h2', 'Vos numéros et vos groupes, ', h('em', 'gérés sans commande'), '.'),
          h('p', 'Tout se règle à la souris depuis le web : aucune commande à taper dans les discussions. Chaque groupe a ses propres règles.')),
        h('div.pf-feats', feats.map(([ic, t, p], i) => h('div.pf-feat', { dataset: { reveal: '' }, style: { '--d': i } }, h('span.pf-fi', icon(ic)), h('div', h('h3', t), h('p', p)))))),
      preview));
}

function journey() {
  const steps = [
    ['choose', 'Choisissez un agent', 'Vente, service client, rendez-vous, gestion de groupes : chaque agent affiche son rôle, ses compétences et ses permissions.'],
    ['pair', 'Reliez WhatsApp', 'Entrez votre numéro, puis le code d’appairage dans WhatsApp › Appareils connectés. Aucun identifiant de session n’est affiché.'],
    ['tune', 'Ajustez-le', 'Consignes, connaissances (FAQ, produits, règles), horaires et permissions : tout se règle depuis le web.'],
    ['follow', 'Suivez l’activité', 'Commandes, réservations, demandes et relances enregistrées par vos agents, consultables à tout moment.']
  ];
  return h('section.sec#fonctionnement',
    h('div.container',
      h('div.sec-head', { dataset: { reveal: '' } }, h('span.kicker', 'Fonctionnement'), h('h2', 'Quatre étapes, ', h('em', 'zéro ligne de code'), '.'), h('p', 'KEWA fait le lien entre l’intelligence artificielle et votre numéro WhatsApp. Vous décidez de ce que chaque agent peut faire.')),
      h('div.journey', steps.map(([a, t, p], i) => h('div.step', { dataset: { reveal: '' }, style: { '--d': i } }, h('div.art', art(a)), h('h3', t), h('p', p))))));
}

function agentsSection(agents, total, featured) {
  const rail = h('div.agents-rail', { role: 'list' }, agents.map((a, i) => link(agentHref(a), { class: 'agent-showcase', role: 'listitem', dataset: { reveal: '' }, style: { '--d': Math.min(i, 5) } },
    h('div.as-visual', a.icon && a.icon.avatar ? h('img', { src: a.icon.avatar, alt: '', loading: 'lazy', decoding: 'async', width: 400, height: 400 }) : liveAvatar(a, { animated: false })),
    h('div.as-body', h('div.as-name', a.name), h('div.as-role', (a.persona && a.persona.role) || a.tagline || ''), h('p.as-desc', a.description || '')))));
  return h('section.sec.alt#agents',
    h('div.container',
      h('div.row.between', { style: { 'align-items': 'flex-end', 'margin-bottom': '40px' } },
        h('div.sec-head', { dataset: { reveal: '' }, style: { 'margin-bottom': '0' } }, h('span.kicker', 'Les agents'),
          h('h2', 'Un nom, un visage, ', h('em', 'un métier'), '.'),
          h('p', total ? [counter(total), ` agent${total > 1 ? 's' : ''} publié${total > 1 ? 's' : ''} aujourd’hui. Chacun a sa personnalité éditoriale, ses compétences et sa présentation animée.`] : 'Les premiers agents sont en cours de validation par l’équipe KEWA.')),
        total ? link('/marketplace', { class: 'btn', dataset: { reveal: '' } }, 'Toute la marketplace', icon('arrow-right', 's')) : null),
      agents.length ? rail : null,
      featured ? h('div', { dataset: { reveal: '' }, style: { 'margin-top': '36px' } }, featured) : null));
}

function marketplaceSection(cats) {
  const top = cats.filter((c) => c.count > 0).sort((a, b) => b.count - a.count).slice(0, 4);
  const max = Math.max(1, ...top.map((c) => c.count));
  const rows = top.map((c, i) => {
    const v = vocab('category', c.key);
    const bar = h('i'); bar.style.setProperty('width', `${Math.max(8, (c.count / max) * 100)}%`); bar.style.setProperty('animation-delay', `${i * 120}ms`);
    return h('div.mp-row', h('div.f-icon', icon(c.icon || 'spark')), h('div.grow', h('div.row.between', h('strong', { title: v.label }, v.functional || v.label), h('span.small.muted', `${num(c.count)} agent${c.count > 1 ? 's' : ''}`)), h('div.bar', bar)));
  });
  const features = [
    ['store', '', 'Marketplace d’agents', 'Des agents officiels et des créations de la communauté, avec avis, versions et mises à jour suivies.'],
    ['wand', 'sun', 'Création assistée', 'Décrivez votre activité : l’IA propose un agent complet. Rien n’est publié sans validation humaine.'],
    ['users', 'ocean', 'Groupes WhatsApp', 'Attribuez un agent à un groupe, réglez sa présence et, si vous le souhaitez, le mode vente hors groupe.'],
    ['book', '', 'Connaissances', 'FAQ, produits, services et règles : l’agent ne répond qu’à partir de ce que vous lui donnez.'],
    ['shield-check', 'ocean', 'Permissions par agent', 'Chaque agent ne voit et ne fait que ce que vous autorisez. Ils sont isolés les uns des autres.'],
    ['refresh', 'sun', 'Reprise automatique', 'Si le service IA est momentanément saturé, les réponses en attente repartent d’elles-mêmes.']
  ];
  return h('section.sec#marketplace',
    h('div.container',
      h('div.sec-head.center', { dataset: { reveal: '' } }, h('span.kicker', 'La marketplace'), h('h2', 'Adoptez un agent comme on ', h('em', 'recrute un talent'), '.'),
        h('p', 'Parcourez les profils, lisez les compétences et les exemples, puis adoptez l’agent qui vous convient. Il rejoint votre espace, prêt à être relié à WhatsApp.')),
      h('div.feature-grid',
        rows.length ? h('div.feature.wide', { dataset: { reveal: '' } },
          h('div', h('div.f-icon', icon('grid')), h('h3', 'Des métiers bien rangés'), h('p', 'Les catégories et leur nombre d’agents sont lus en direct dans la marketplace.'), h('div', { style: { 'margin-top': '16px' } }, link('/marketplace', { class: 'btn primary' }, 'Explorer', icon('arrow-right', 's')))),
          h('div.mp-demo', rows)) : null,
        features.map(([ic, tone, t, p], i) => h('div.feature', { dataset: { reveal: '' }, style: { '--d': i % 3 } }, h('div.f-icon', { class: tone }, icon(ic)), h('h3', t), h('p', p))))));
}

function universe() {
  const cards = [
    ['names', 'Des noms de marque, pas des matricules', 'Chaque agent porte un nom KEWA court et parlant — KEWA Scout pour la prospection, KEWA Pulse pour la relation client, KEWA Flow pour l’automatisation — unique sur toute la plateforme.'],
    ['faces', 'Un visage pour chacun', 'Chaque avatar est dessiné par notre moteur graphique : traits humains stylisés, touches numériques, couleurs du pays. Aucun n’est une photo.'],
    ['human', 'L’humain a le dernier mot', 'L’IA imagine des agents, des missions et des présentations. L’équipe KEWA relit, corrige, valide ou refuse. Chaque décision est tracée.']
  ];
  return h('section.sec.universe#univers',
    h('div.u-bg', { 'aria-hidden': 'true' }, svgNode('<svg viewBox="0 0 1200 600" preserveAspectRatio="xMidYMid slice" width="100%" height="100%"><g fill="none" stroke="#5BE3A8" stroke-opacity=".12"><circle cx="1050" cy="80" r="200"/><circle cx="1050" cy="80" r="300"/><circle cx="1050" cy="80" r="400"/><path d="M0 520c200-80 400 40 600-20s400-120 600-60"/></g></svg>')),
    h('div.container',
      h('div.sec-head', { dataset: { reveal: '' } }, h('span.kicker', 'L’univers KEWA'), h('h2', 'L’intelligence, ', h('em', 'à visage humain'), '.'),
        h('p', 'KEWA est né au Gabon avec une conviction simple : un assistant doit être identifiable, compréhensible et sous contrôle. On sait à qui l’on parle, ce qu’il sait faire et ce qu’il n’a pas le droit de faire.')),
      h('div.universe-grid', cards.map(([a, t, p], i) => h('div.u-card', { dataset: { reveal: '' }, style: { '--d': i } }, h('div.u-art', art(a)), h('h3', t), h('p', p))))));
}

function ctaBand() {
  return h('section.sec',
    h('div.container',
      h('div.cta-band', { dataset: { reveal: '' } },
        h('div.cta-art', art('cta')),
        h('div', h('h2', 'Votre premier agent vous attend.'), h('p', 'Créez votre compte, choisissez un agent et reliez votre numéro. Vous pouvez tout suspendre, modifier ou retirer à tout moment.')),
        h('div.row', { style: { 'justify-content': 'flex-end' } },
          store.user ? link('/tableau-de-bord', { class: 'btn primary lg' }, 'Ouvrir mon espace', icon('arrow-right', 's'))
            : [link('/inscription', { class: 'btn primary lg' }, 'Créer mon compte', icon('arrow-right', 's')), link('/connexion', { class: 'btn ghost lg' }, 'J’ai déjà un compte')]))));
}

export default async function home() {
  const [list, cats] = await Promise.all([
    api('/api/marketplace?size=8&sort=popular').catch(() => ({ items: [], total: 0 })),
    api('/api/marketplace/categories').then((r) => r.categories || []).catch(() => [])
  ]);
  const agents = list.items || [];
  // Présentation animée complète du premier agent (exemples publics chargés à part, sans bloquer la page).
  let featured = null;
  if (agents[0]) {
    featured = h('div');
    api(`/api/marketplace/agents/${encodeURIComponent(agents[0].slug)}`).then((r) => {
      const a = r.agent || r;
      featured.appendChild(stage({ ...agents[0], ...a, avatarSpec: a.avatarSpec || agents[0].avatarSpec }, { status: 'Disponible à l’adoption' }));
    }).catch(() => featured.appendChild(stage(agents[0], { demo: false })));
  }
  const intro = brandIntro();
  return h('div.home', intro, hero(agents), journey(), platform(), agentsSection(agents, list.total || 0, featured), marketplaceSection(cats), universe(), ctaBand());
}
