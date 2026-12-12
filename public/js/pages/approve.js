// Page ouverte depuis le lien d'un e-mail : la décision est toujours confirmée par un clic (protège des robots qui ouvrent les liens).
import { h, icon, link, api, busy, fill, add } from '../core.js';
import { logoNode } from '../site.js';

const KIND = { login: 'une connexion', reset: 'une récupération d’accès', email_change: 'un changement d’adresse e-mail' };

export default async function approve(ctx) {
  const token = ctx.query.get('t') || '';
  const suggested = ctx.query.get('a') === 'deny' ? 'deny' : 'accept';
  const box = h('div.stack');
  const card = h('div.card.auth-card', { style: { 'max-width': '460px' } }, h('div.approve-logo', logoNode({ variant: 'horizontal' })), h('div', { style: { height: '12px' } }), box);
  const decide = (action, btn) => busy(btn, async () => {
    const r = await api('/auth/email/decision', { method: 'POST', body: { token, action } });
    const ok = r.result === 'approved' || r.result === 'step';
    fill(box, 
      h('div.wait-ring', { style: { margin: '0 auto' } }, icon(ok ? 'check' : 'x', 'l')),
      h('h1', { style: { 'text-align': 'center', 'font-size': '24px' } }, r.result === 'approved' ? 'C’est validé' : r.result === 'step' ? 'Encore une étape' : 'Demande refusée'),
      h('p.muted', { style: { 'text-align': 'center' } }, r.result === 'approved'
        ? `Vous avez approuvé ${KIND[r.kind] || 'la demande'}. Revenez sur l’appareil d’origine : il se met à jour automatiquement. Vous pouvez fermer cette page.`
        : r.result === 'step' ? 'Un e-mail de confirmation vient d’être envoyé à la nouvelle adresse. Validez-le pour terminer.'
          : 'Rien n’a été modifié. Si vous n’êtes pas à l’origine de cette demande, aucune action n’est nécessaire.'),
      link('/', { class: 'btn block' }, 'Aller à l’accueil'));
  });
  if (!token) fill(box, h('div.notice.err', icon('alert'), h('div', 'Lien incomplet. Ouvrez à nouveau le lien reçu par e-mail.')));
  else {
    const accept = h('button.btn', { class: suggested === 'accept' ? 'primary' : '', on: { click: (e) => decide('accept', e.currentTarget) } }, icon('check', 's'), 'Accepter');
    const deny = h('button.btn', { class: suggested === 'deny' ? 'danger' : 'ghost', on: { click: (e) => decide('deny', e.currentTarget) } }, icon('x', 's'), 'Refuser');
    add(box, h('h1', { style: { 'font-size': '24px' } }, 'Confirmer la demande ?'),
      h('p.muted', 'Une demande liée à votre compte KEWA attend votre décision. Acceptez uniquement si vous venez de la faire.'),
      h('div.row', accept, deny));
  }
  return h('div.auth-main', { style: { 'min-height': '100vh' } }, card);
}
