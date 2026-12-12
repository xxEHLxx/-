// Page publique d'un agent (/agents/prenom) : présentation animée, identité, compétences, exemples, adoption guidée.
// Les consignes privées de l'agent ne sont jamais envoyées par l'API publique.
import { h, icon, link, api, store, can, go, busy, modal, toast, toastError, num, ago, vocab, copy, confirmDialog } from '../core.js';
import { stars, tag, PUB, VIS, field, input, toggle, select, textarea } from '../ui.js';
import { stage } from '../stage.js';

const ORIGIN = { province: 'Province', city: 'Ville', quarter: 'Quartier', park: 'Parc national', water: 'Fleuve, lac ou lagune', fauna: 'Faune', flora: 'Flore', culture: 'Patrimoine culturel', language: 'Langue' };
const RISK = { low: ['Faible', 'risk-low'], medium: ['Modéré', 'risk-medium'], high: ['Élevé', 'risk-high'] };
const REPLY = { always: 'Toujours', business_hours: 'Pendant les horaires', outside_hours: 'Hors horaires' };

export default async function agentPage(ctx) {
  const share = ctx.query.get('share');
  const { agent: a } = await api(`/api/marketplace/agents/${encodeURIComponent(ctx.params.slug)}${share ? `?share=${encodeURIComponent(share)}` : ''}`);
  const cat = a.category ? vocab('category', a.category) : null;

  const favBtn = store.user ? h('button.btn.fav-btn', { 'aria-pressed': String(a.favorite), on: { click: async (e) => {
    const b = e.currentTarget; const on = b.getAttribute('aria-pressed') !== 'true';
    try { await api(`/api/marketplace/agents/${a.id}/favorite`, { method: 'POST', body: { on, shareToken: share || undefined } }); b.setAttribute('aria-pressed', String(on)); b.lastChild.textContent = on ? 'Dans vos favoris' : 'Ajouter aux favoris'; } catch (x) { toastError(x); }
  } } }, icon('heart', 's'), h('span', a.favorite ? 'Dans vos favoris' : 'Ajouter aux favoris')) : null;

  const persona = a.persona || {};
  const first = persona.firstName || a.name;
  const installBtn = h('button.btn.primary.lg.block', { on: { click: () => store.user ? installDialog(a, share) : go(`/inscription?next=${encodeURIComponent(location.pathname + location.search)}`) } }, icon('plus', 's'), a.installed.length ? `Adopter ${first} à nouveau` : `Adopter ${first}`);
  const canInstall = a.status === 'published' || a.isOwner || (a.visibility === 'shared' && share);

  const side = h('div.stack.adopt-card',
    h('div.card', h('div.stack',
      h('div', h('div.small.faint', 'Prêt à rejoindre votre équipe'), h('div.price', first), persona.role ? h('div.small.muted', persona.role) : null),
      canInstall ? installBtn : h('div.notice.warn', icon('info'), h('div', 'Cet agent n’est pas adoptable pour le moment.')),
      !store.user && canInstall ? h('p.tiny.faint', 'Un compte gratuit est nécessaire pour adopter un agent.') : null,
      h('hr.divider'),
      h('div.row.between', h('span.faint.small', 'Version'), h('strong', a.version)),
      h('div.row.between', h('span.faint.small', 'Adoptions'), h('strong', num(a.installs))),
      h('div.row.between', h('span.faint.small', 'Évaluation'), stars(a.rating, a.ratings)),
      h('div.row.between', h('span.faint.small', 'Statut'), tag(PUB, a.status)),
      a.isOwner ? h('div.row.between', h('span.faint.small', 'Visibilité'), h('span', VIS[a.visibility] || a.visibility)) : null,
      h('div.row.between', h('span.faint.small', 'Mise en place'), h('span', a.setup === 'quick' ? 'Rapide' : 'Complète')),
      favBtn,
      a.installed.length ? h('div.stack.s', h('span.small.faint', 'Déjà dans votre espace :'), a.installed.map((i) => link(`/mes-agents/${i.id}`, { class: 'btn sm' }, icon('layers', 's'), `Version ${i.version} · ${i.status === 'active' ? 'actif' : i.status === 'paused' ? 'suspendu' : 'à configurer'}`))) : null,
      a.isOwner ? link(`/atelier/${a.id}`, { class: 'btn' }, icon('edit', 's'), 'Modifier dans l’atelier') : null,
      a.isOwner && a.visibility === 'shared' && share ? h('button.btn.ghost', { on: { click: () => copy(location.href) } }, icon('link', 's'), 'Copier le lien de partage') : null)),
    !persona.firstName && a.identity && a.identity.origin ? h('div.card', h('div.stack.s', h('span.small.faint', 'Origine du nom'), h('div.origin', icon('compass', 's'), `${a.identity.origin}${a.identity.originType ? ` · ${ORIGIN[a.identity.originType] || ''}` : ''}`),
      a.identity.rationale ? h('p.small.muted', a.identity.rationale) : null, a.identity.previousLabel ? h('p.tiny.faint', `Anciennement « ${a.identity.previousLabel} »`) : null)) : null);

  const p = a.params || {};
  const examples = (a.examples || []).filter((e) => e && e.client && e.agent);
  const sections = h('div.stack.l',
    section(`Qui est ${first} ?`, h('div.stack.s',
      h('p', a.description),
      persona.specialty ? h('p', h('strong', 'Spécialité : '), persona.specialty) : null,
      persona.community || persona.meaning ? h('div.origin', icon('compass', 's'), [persona.community ? `Prénom d’origine ${persona.community}` : null, persona.meaning ? `signifie « ${persona.meaning} »` : null].filter(Boolean).join(' · ')) : null)),
    section('Mission', h('p', a.mission || a.description)),
    (persona.skills || []).length ? section('Compétences', h('div.chips', persona.skills.map((x) => h('span.tag.brand', icon('check', 's'), x)))) : null,
    examples.length ? section('Exemples d’échanges', h('p.small.faint', 'Exemples illustratifs du style de l’agent, et non de vraies conversations.'),
      h('div.stack', examples.map((e) => h('div.example', h('div.bubbles', h('div.bubble.in', e.client), h('div.bubble.out', e.agent)))))) : null,
    a.personality && (a.personality.tone || (a.personality.traits || []).length) ? section('Personnalité', h('div.stack.s',
      a.personality.tone ? h('p', h('strong', 'Ton : '), a.personality.tone) : null,
      (a.personality.traits || []).length ? h('div.chips', a.personality.traits.map((t) => h('span.tag', t))) : null,
      a.personality.greeting ? h('p.muted', `« ${a.personality.greeting} »`) : null)) : null,
    section('Capacités', a.capabilities.length ? h('ul.bullets', a.capabilities.map((c) => h('li', icon('check'), c))) : h('p.muted', 'Non précisées.')),
    section('Outils', a.tools.length ? h('div.list', a.tools.map((t) => h('div.list-item', h('div.timeline-icon', icon('tool')), h('div.li-main', h('div.li-title', vocab('tool', t.key).label || t.functional), h('div.li-meta', t.role))))) : h('p.muted', 'Cet agent converse sans outil d’action.')),
    section('Permissions demandées', h('div.list', a.permissions.map((x) => h('div.list-item', h('div.timeline-icon', icon('lock')), h('div.li-main', h('div.li-title', x.label)), h('span.small', { class: RISK[x.risk][1] }, `Risque ${RISK[x.risk][0].toLowerCase()}`)))),
      h('p.small.faint', 'Vous choisissez les permissions accordées lors de l’adoption et pouvez les retirer à tout moment.')),
    section('Modèle et paramètres', h('dl.kv',
      h('dt', 'Modèle IA'), h('dd', a.model || 'Modèle global de la plateforme (modifiable après installation)'),
      h('dt', 'Mode'), h('dd', a.mode === 'observer' ? 'Observateur (agit sans converser)' : 'Répond aux messages'),
      h('dt', 'Groupes'), h('dd', a.groups ? 'Fonctionne dans les groupes choisis' : 'Discussions privées'),
      p.temperature !== undefined ? [h('dt', 'Créativité'), h('dd', String(p.temperature))] : null,
      p.maxReplyChars ? [h('dt', 'Longueur max. des réponses'), h('dd', `${num(p.maxReplyChars)} caractères`)] : null,
      p.replyMode ? [h('dt', 'Répond'), h('dd', REPLY[p.replyMode] || p.replyMode)] : null,
      a.limits && a.limits.dailyReplies ? [h('dt', 'Réponses par jour'), h('dd', `${num(a.limits.dailyReplies)} maximum`)] : null,
      h('dt', 'Réglages à fournir'), h('dd', `${a.configFields} champ(s)`))),
    a.limitations.length || (a.limits && (a.limits.forbidden || []).length) ? section('Limites', h('ul.bullets', [...a.limitations, ...((a.limits && a.limits.forbidden) || []).map((f) => `Refuse : ${f}`)].map((l) => h('li', icon('info'), l)))) : null,
    a.knowledgeHint ? section('Connaissances conseillées', h('p.muted', a.knowledgeHint)) : null,
    section('Historique des versions', h('div.list', a.versions.map((v) => h('div.list-item', h('span.tag.info', v.version), h('div.li-main', h('div', v.changelog || '—'), h('div.li-meta', ago(v.created_at))))))),
    reviewsSection(a, ctx, share));

  const view = h('div.agent-page',
    link('/marketplace', { class: 'eyebrow' }, icon('arrow-left', 's'), 'Marketplace'),
    stage(a, { status: a.status === 'published' ? 'Disponible' : (PUB[a.status] || [a.status])[0] }),
    h('div.row', { style: { 'margin-top': '18px' } },
      a.official ? h('span.tag.brand', icon('shield-check', 's'), 'Agent officiel KEWA') : h('span.tag', `Créé par ${a.author || 'un membre'}`),
      cat ? h('span.tag', { title: cat.label }, cat.functional || cat.label) : null,
      a.mode === 'observer' ? h('span.tag.info', 'Observateur') : null,
      a.ratings ? stars(a.rating, a.ratings) : null),
    h('div.ap-grid', sections, side));
  view.pageTitle = persona.role ? `${a.name} — ${persona.role}` : a.name;
  return view;
}

function section(title, ...body) { return h('section.card', h('h2', { style: { 'margin-bottom': '12px' } }, title), ...body); }

function reviewsSection(a, ctx, share) {
  const box = h('div.stack');
  const mine = a.reviews.find((r) => r.mine);
  const canReview = store.user && can('marketplace.review') && a.installed.length && !a.isOwner;
  if (canReview) {
    let rating = mine ? mine.rating : 0;
    const starsRow = h('div.row', { role: 'radiogroup', 'aria-label': 'Note' });
    const paint = () => [...starsRow.children].forEach((b, i) => { b.setAttribute('aria-checked', String(i + 1 === rating)); b.classList.toggle('off', i + 1 > rating); });
    for (let i = 1; i <= 5; i++) starsRow.appendChild(h('button.btn.ghost.sm.icon-only.stars', { type: 'button', role: 'radio', 'aria-label': `${i} étoile(s)`, on: { click: () => { rating = i; paint(); } } }, icon('star', 'fill')));
    paint();
    const comment = textarea({ value: mine ? mine.comment || '' : '', maxlength: 800, rows: 3, placeholder: 'Ce qui marche bien, ce qui manque…' });
    const save = h('button.btn.primary.sm', { on: { click: (e) => busy(e.currentTarget, async () => {
      if (!rating) throw new Error('Choisissez une note de 1 à 5.');
      await api(`/api/marketplace/agents/${a.id}/review`, { method: 'PUT', body: { rating, comment: comment.value, shareToken: share || undefined } });
      toast('Merci pour votre évaluation.', 'ok'); ctx.rerender();
    }) } }, mine ? 'Mettre à jour mon avis' : 'Publier mon avis');
    box.appendChild(h('div.card.flat.tight', { style: { background: 'var(--surface-2)' } }, h('div.stack.s', h('strong', 'Votre avis'), starsRow, comment,
      h('div.row', save, mine ? h('button.btn.ghost.sm', { on: { click: (e) => busy(e.currentTarget, async () => { await api(`/api/marketplace/agents/${a.id}/review`, { method: 'DELETE' }); ctx.rerender(); }) } }, 'Supprimer') : null))));
  } else if (store.user && !a.isOwner && !a.installed.length) box.appendChild(h('p.small.faint', 'Adoptez cet agent pour pouvoir l’évaluer.'));
  if (!a.reviews.length) box.appendChild(h('p.muted', 'Aucun avis pour le moment.'));
  for (const r of a.reviews) {
    box.appendChild(h('div.list-item', h('div.li-main', h('div.row', stars(r.rating), h('strong.small', r.author), h('span.tiny.faint', ago(r.at))), r.comment ? h('p.small', { style: { 'margin-top': '4px' } }, r.comment) : null),
      r.authorId && can('marketplace.moderate') ? h('button.btn.ghost.sm', { on: { click: async (e) => { if (!(await confirmDialog({ title: 'Retirer cet avis ?', message: 'L’avis sera supprimé et la note recalculée.', confirm: 'Retirer', danger: true }))) return; busy(e.currentTarget, async () => { await api(`/api/marketplace/agents/${a.id}/reviews/${r.authorId}`, { method: 'DELETE' }); ctx.rerender(); }); } } }, 'Retirer') : null));
  }
  return section(`Avis (${a.ratings})`, box);
}

async function installDialog(a, share) {
  const conns = await api('/api/connections').then((r) => r.connections).catch(() => []);
  const name = input({ value: a.name, maxlength: 60 });
  const conn = select([['', 'Plus tard'], ...conns.map((c) => [c.number, `${c.label || `+${c.number}`} · ${c.status === 'online' ? 'en ligne' : c.status}`])], conns.length === 1 ? conns[0].number : '');
  const perms = a.permissions.map((p) => { const cb = h('input', { type: 'checkbox', checked: p.risk !== 'high', value: p.key }); return { cb, el: h('label.check', cb, h('div', h('div', p.label), h('div.tiny', { class: RISK[p.risk][1] }, `Risque ${RISK[p.risk][0].toLowerCase()}`))) }; });
  const activate = toggle('Activer dès que la configuration est complète', true);
  modal({
    title: `Adopter ${a.name}`, wide: true,
    body: h('div.stack',
      field({ label: 'Nom dans votre espace', control: name, hint: 'Vous pouvez adopter le même agent plusieurs fois (par exemple pour deux activités).' }),
      field({ label: 'Numéro WhatsApp', control: conn, hint: conns.length ? 'L’agent répondra sur ce numéro.' : 'Aucun numéro connecté : vous pourrez le relier ensuite.' }),
      h('div.field', h('span.label', 'Permissions accordées'), h('div.stack.s', perms.map((p) => p.el)), h('div.hint', 'Les permissions à risque élevé ne sont pas cochées par défaut.')),
      activate,
      h('div.notice', icon('info'), h('div', 'Étape suivante : renseignez les réglages de l’agent (nom de votre activité, horaires…), puis testez-le dans le bac d’essai.'))),
    actions: [{ label: 'Annuler', kind: 'ghost' }, { label: 'Adopter', kind: 'primary', onClick: async (close) => {
      try {
        const r = await api('/api/installations', { method: 'POST', body: { agentId: a.id, shareToken: share || undefined, name: name.value, connection: conn.value || undefined, permissions: perms.filter((p) => p.cb.checked).map((p) => p.cb.value), activate: activate.input.checked } });
        close(); toast(`${a.name} a rejoint votre espace. Terminez sa configuration.`, 'ok'); go(`/mes-agents/${r.installation.id}?onglet=reglages`);
      } catch (e) { toastError(e); }
    } }]
  });
}
