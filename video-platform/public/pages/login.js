import { h } from '/assets/js/dom.js';
import { post } from '/assets/js/api.js';
import { state, setUser } from '/assets/js/state.js';
import { navigate } from '/assets/js/router.js';
import { busy, formError, toast } from '/assets/js/ui.js';
import { passwordInput, safeNext } from './_auth.js';

export default async function login({ query }) {
  const next = safeNext(query);
  const err = formError();
  const email = h('input.input', { type: 'email', name: 'email', id: 'email', autocomplete: 'username', required: true, inputmode: 'email', autocapitalize: 'off', spellcheck: 'false' });
  const pw = passwordInput();
  const submit = h('button.btn.btn-primary.btn-lg.btn-block', { type: 'submit' }, 'Se connecter');
  const form = h('form.form-card', { novalidate: true },
    err.el,
    h('div.field', h('label', { for: 'email' }, 'Adresse e-mail'), email),
    pw.field,
    h('div.row', { style: { justifyContent: 'flex-end', marginTop: '-8px', marginBottom: '16px' } }, h('a.small.link', { href: '/forgot-password' }, 'Mot de passe oublié ?')),
    submit);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    err.hide();
    if (!email.value.trim() || !pw.input.value) { err.show('Saisissez votre adresse e-mail et votre mot de passe.'); return; }
    busy(submit, async () => {
      try {
        const { user } = await post('/api/auth/login', { email: email.value.trim(), password: pw.input.value });
        setUser(user);
        toast(`Bonjour ${user.displayName} !`);
        navigate(next, { replace: true });
      } catch (e2) {
        pw.input.value = '';
        err.show(e2.message);
        pw.input.focus();
      }
    });
  });
  const node = h('div.auth-wrap', h('div.auth-card',
    h('h1', 'Connexion'),
    h('p.lead', `Heureux de vous revoir sur ${state.config.brand.name}.`),
    form,
    h('p.auth-foot', 'Pas encore de compte ? ', h('a', { href: `/signup${next !== '/' ? `?next=${encodeURIComponent(next)}` : ''}` }, 'Créer un compte gratuit'))));
  setTimeout(() => email.focus(), 0);
  return { title: 'Connexion', node, layout: 'no-sidebar', keepFocus: true };
}
