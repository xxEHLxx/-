import { h, icon } from '/assets/js/dom.js';
import { post } from '/assets/js/api.js';
import { busy, formError } from '/assets/js/ui.js';

export default async function forgot() {
  const err = formError();
  const email = h('input.input', { type: 'email', id: 'email', autocomplete: 'email', required: true, inputmode: 'email', autocapitalize: 'off' });
  const submit = h('button.btn.btn-primary.btn-lg.btn-block', { type: 'submit' }, 'Envoyer le lien');
  const card = h('div.auth-card');
  const form = h('form.form-card', { novalidate: true }, err.el,
    h('div.field', h('label', { for: 'email' }, 'Adresse e-mail du compte'), email), submit);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    err.hide();
    if (!email.value.trim()) return err.show('Saisissez votre adresse e-mail.');
    return busy(submit, async () => {
      try {
        const r = await post('/api/auth/forgot', { email: email.value.trim() });
        form.replaceWith(h('div.form-card', h('div.form-success', { role: 'status' }, icon('check'), h('span', r.message)),
          h('p.small.muted', { style: { marginTop: '12px' } }, 'Le lien est valable pendant une durée limitée. Pensez à vérifier vos courriers indésirables. Aucun code n’est demandé : il suffit d’ouvrir le lien.')));
      } catch (e2) { err.show(e2.message); }
    });
  });
  card.append(h('h1', 'Mot de passe oublié'), h('p.lead', 'Indiquez votre adresse e-mail : vous recevrez un lien sécurisé pour choisir un nouveau mot de passe.'), form,
    h('p.auth-foot', h('a', { href: '/login' }, 'Retour à la connexion')));
  return { title: 'Mot de passe oublié', node: h('div.auth-wrap', card), layout: 'no-sidebar' };
}
