import { h, debounce } from '/assets/js/dom.js';
import { get, post } from '/assets/js/api.js';
import { state, setUser } from '/assets/js/state.js';
import { navigate } from '/assets/js/router.js';
import { busy, formError, toast } from '/assets/js/ui.js';
import { passwordInput, strengthMeter, safeNext } from './_auth.js';

export default async function signup({ query }) {
  const next = safeNext(query);
  // Jeton signé + délai minimal + champ piège : protection anti-robots sans service tiers.
  const { token } = await get('/api/auth/form-token');
  const err = formError();
  const email = h('input.input', { type: 'email', name: 'email', id: 'email', autocomplete: 'email', required: true, inputmode: 'email', autocapitalize: 'off', spellcheck: 'false' });
  const username = h('input.input', { name: 'username', id: 'username', autocomplete: 'username', required: true, minlength: 3, maxlength: 30, autocapitalize: 'off', spellcheck: 'false', pattern: state.config.auth.usernamePattern });
  const userHint = h('span.hint', 'Lettres minuscules, chiffres, point, tiret ou tiret bas (3 à 30). Il formera l’adresse de votre profil.');
  const displayName = h('input.input', { name: 'display_name', id: 'display_name', autocomplete: 'nickname', maxlength: 60 });
  const pw = passwordInput({ name: 'password', autocomplete: 'new-password' });
  const pw2 = passwordInput({ name: 'password_confirm', id: 'password_confirm', autocomplete: 'new-password', label: 'Confirmer le mot de passe' });
  const meter = strengthMeter();
  pw.field.append(meter.el);
  const matchHint = h('span.hint', { 'aria-live': 'polite' });
  pw2.field.append(matchHint);
  const terms = h('input', { type: 'checkbox', name: 'accept_terms', required: true });
  const honeypot = h('input', { type: 'text', name: 'website', tabindex: '-1', autocomplete: 'off' });
  const submit = h('button.btn.btn-primary.btn-lg.btn-block', { type: 'submit' }, 'Créer mon compte');

  const personal = () => [username.value, email.value.split('@')[0]];
  const refreshPw = () => {
    meter.update(pw.input.value, personal());
    matchHint.textContent = pw2.input.value && pw2.input.value !== pw.input.value ? 'Les deux mots de passe ne correspondent pas.' : pw2.input.value ? 'Les mots de passe correspondent.' : '';
    matchHint.style.color = pw2.input.value && pw2.input.value !== pw.input.value ? 'var(--danger)' : '';
  };
  pw.input.addEventListener('input', refreshPw);
  pw2.input.addEventListener('input', refreshPw);
  meter.update('', []);

  const checkUsername = debounce(async () => {
    const u = username.value.trim().toLowerCase();
    if (u.length < 3) return;
    try {
      const r = await get(`/api/auth/username-available?u=${encodeURIComponent(u)}`);
      userHint.textContent = r.available ? `✓ @${u} est disponible.` : r.reason;
      userHint.style.color = r.available ? 'var(--ok)' : 'var(--danger)';
    } catch { /* vérification indicative */ }
  }, 400);
  username.addEventListener('input', () => {
    const lower = username.value.toLowerCase();
    if (lower !== username.value) username.value = lower;
    checkUsername();
  });

  const form = h('form.form-card', { novalidate: true },
    err.el,
    h('div.field', h('label', { for: 'email' }, 'Adresse e-mail'), email, h('span.hint', 'Elle n’est jamais affichée publiquement.')),
    h('div.field', h('label', { for: 'username' }, 'Identifiant'), username, userHint),
    h('div.field', h('label', { for: 'display_name' }, 'Nom affiché ', h('span.faint', '(facultatif)')), displayName),
    pw.field, pw2.field,
    h('div.honeypot', { 'aria-hidden': 'true' }, h('label', 'Site web', honeypot)),
    h('label.check', { style: { margin: '8px 0 20px' } }, terms,
      h('span.small', 'J’accepte les ', h('a.link', { href: '/terms', target: '_blank' }, 'conditions d’utilisation'), ', les ', h('a.link', { href: '/rules', target: '_blank' }, 'règles communautaires'),
        ' et j’ai lu la ', h('a.link', { href: '/privacy', target: '_blank' }, 'politique de confidentialité'), `. J’ai au moins ${state.config.legal.minimumAge} ans.`)),
    submit);

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    err.hide();
    const s = meter.update(pw.input.value, personal());
    if (!email.value.trim() || !username.value.trim()) return err.show('Renseignez votre adresse e-mail et un identifiant.');
    if (!new RegExp(state.config.auth.usernamePattern).test(username.value)) return err.show('Identifiant invalide : 3 à 30 caractères (lettres minuscules, chiffres, point, tiret, tiret bas), commençant et finissant par une lettre ou un chiffre.');
    if (s.problems.length) return err.show(`Mot de passe trop faible : il faut ${s.problems.join(' ; ')}.`);
    if (pw.input.value !== pw2.input.value) return err.show('Les deux mots de passe ne correspondent pas.');
    if (!terms.checked) return err.show('Vous devez accepter les conditions d’utilisation et les règles communautaires.');
    return busy(submit, async () => {
      try {
        const { user } = await post('/api/auth/signup', {
          email: email.value.trim(), username: username.value.trim(), display_name: displayName.value.trim() || undefined,
          password: pw.input.value, accept_terms: true, form_token: token, website: honeypot.value,
        });
        setUser(user);
        toast(`Bienvenue sur ${state.config.brand.name}, ${user.displayName} !`);
        navigate(next, { replace: true });
      } catch (e2) { err.show(e2.message); }
    });
  });

  const node = h('div.auth-wrap', h('div.auth-card',
    h('h1', 'Créer un compte'),
    h('p.lead', 'Gratuit, sans publicité, sans abonnement payant.'),
    form,
    h('p.auth-foot', 'Déjà inscrit ? ', h('a', { href: `/login${next !== '/' ? `?next=${encodeURIComponent(next)}` : ''}` }, 'Se connecter'))));
  setTimeout(() => email.focus(), 0);
  return { title: 'Créer un compte', node, layout: 'no-sidebar', keepFocus: true };
}
