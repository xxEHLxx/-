import { h, icon } from '/assets/js/dom.js';
import { post } from '/assets/js/api.js';
import { state, setUser } from '/assets/js/state.js';
import { busy, formError } from '/assets/js/ui.js';
import { passwordInput, strengthMeter } from './_auth.js';

/**
 * Le lien envoyé par Supabase Auth ramène ici avec le jeton dans le fragment d'URL (#access_token=…),
 * qui n'est jamais transmis aux serveurs dans les requêtes HTTP. Il est retiré de la barre d'adresse.
 */
export default async function reset() {
  const frag = new URLSearchParams(location.hash.slice(1));
  const token = frag.get('access_token') || sessionStorage.getItem('ondo-reset-token');
  const linkError = frag.get('error_description');
  if (frag.get('access_token')) {
    try { sessionStorage.setItem('ondo-reset-token', frag.get('access_token')); } catch { /* ignoré */ }
    history.replaceState(null, '', location.pathname);
  }
  const card = h('div.auth-card', h('h1', 'Nouveau mot de passe'));
  if (!token || linkError) {
    card.append(h('div.form-card', h('div.form-error', { role: 'alert' }, linkError ? decodeURIComponent(linkError.replace(/\+/g, ' ')) : 'Ce lien de réinitialisation est incomplet ou a expiré.'),
      h('p', { style: { marginTop: '12px' } }, h('a.btn.btn-primary', { href: '/forgot-password' }, 'Demander un nouveau lien'))));
    return { title: 'Réinitialisation', node: h('div.auth-wrap', card), layout: 'no-sidebar' };
  }
  const err = formError();
  const pw = passwordInput({ name: 'password', autocomplete: 'new-password', label: 'Nouveau mot de passe' });
  const pw2 = passwordInput({ name: 'password_confirm', id: 'password_confirm', autocomplete: 'new-password', label: 'Confirmer' });
  const meter = strengthMeter();
  pw.field.append(meter.el);
  meter.update('', []);
  pw.input.addEventListener('input', () => meter.update(pw.input.value, []));
  const submit = h('button.btn.btn-primary.btn-lg.btn-block', { type: 'submit' }, 'Enregistrer le mot de passe');
  const form = h('form.form-card', { novalidate: true }, err.el, pw.field, pw2.field, submit);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    err.hide();
    const s = meter.update(pw.input.value, []);
    if (s.problems.length) return err.show(`Mot de passe trop faible : il faut ${s.problems.join(' ; ')}.`);
    if (pw.input.value !== pw2.input.value) return err.show('Les deux mots de passe ne correspondent pas.');
    return busy(submit, async () => {
      try {
        await post('/api/auth/reset', { access_token: token, password: pw.input.value });
        try { sessionStorage.removeItem('ondo-reset-token'); } catch { /* ignoré */ }
        if (state.user) setUser(null);
        form.replaceWith(h('div.form-card', h('div.form-success', { role: 'status' }, icon('check'), h('span', 'Mot de passe modifié. Toutes vos sessions ont été fermées par sécurité.')),
          h('a.btn.btn-primary.btn-block', { href: '/login', style: { marginTop: '16px' } }, 'Se connecter')));
      } catch (e2) { err.show(e2.message); }
    });
  });
  card.append(h('p.lead', 'Choisissez un mot de passe robuste que vous n’utilisez nulle part ailleurs.'), form);
  return { title: 'Réinitialisation du mot de passe', node: h('div.auth-wrap', card), layout: 'no-sidebar' };
}
