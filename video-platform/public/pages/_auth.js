/**
 * Éléments partagés des formulaires d'authentification.
 */
import { h, icon } from '/assets/js/dom.js';
import { state } from '/assets/js/state.js';

/** Champ mot de passe avec bouton afficher / masquer. */
export function passwordInput({ name = 'password', autocomplete = 'current-password', label = 'Mot de passe', id } = {}) {
  const input = h('input.input', { type: 'password', name, id: id || name, autocomplete, required: true, maxlength: 128, spellcheck: 'false', autocapitalize: 'off' });
  const toggle = h('button.icon-btn', { type: 'button', 'aria-label': 'Afficher le mot de passe', 'aria-pressed': 'false' }, icon('eye'));
  toggle.addEventListener('click', () => {
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    toggle.setAttribute('aria-pressed', String(show));
    toggle.setAttribute('aria-label', show ? 'Masquer le mot de passe' : 'Afficher le mot de passe');
    input.focus();
  });
  const field = h('div.field', h('label', { for: input.id }, label), h('div.input-wrap', input, toggle));
  return { input, field };
}

/** Évaluation locale (indicative) ; la règle de référence est appliquée par le serveur. */
export function passwordScore(pw, personal = []) {
  if (!pw) return { level: 0, problems: [] };
  const cfg = state.config.auth;
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length;
  const problems = [];
  if (pw.length < cfg.passwordMinLength) problems.push(`au moins ${cfg.passwordMinLength} caractères`);
  if (classes < cfg.passwordMinClasses && pw.length < 16) problems.push(`${cfg.passwordMinClasses} types de caractères parmi minuscules, majuscules, chiffres et symboles (ou une phrase de passe de 16 caractères ou plus)`);
  const low = pw.toLowerCase();
  if (personal.some((p) => p && p.length >= 4 && low.includes(p.toLowerCase()))) problems.push('ne pas contenir votre identifiant ou votre adresse e-mail');
  if (/^(.)\1+$/.test(pw) || /(0123|1234|2345|3456|4567|5678|6789|abcd|qwer|azer|password|motdepasse|ondo)/i.test(pw)) problems.push('éviter les suites et répétitions évidentes');
  let level = 1;
  if (!problems.length) level = pw.length >= 16 || (pw.length >= 12 && classes === 4) ? 4 : pw.length >= 12 ? 3 : 2;
  return { level, problems };
}

export function strengthMeter() {
  const bar = h('div.strength', { 'data-level': '0', 'aria-hidden': 'true' }, h('span'), h('span'), h('span'), h('span'));
  const text = h('span.hint', { 'aria-live': 'polite' }, '');
  const labels = ['', 'Trop faible', 'Correct', 'Robuste', 'Très robuste'];
  return {
    el: h('div', bar, text),
    update(pw, personal) {
      const s = passwordScore(pw, personal);
      bar.dataset.level = String(s.level);
      text.textContent = !pw ? `Au moins ${state.config.auth.passwordMinLength} caractères, mélangeant minuscules, majuscules, chiffres ou symboles.`
        : s.problems.length ? `Il faut : ${s.problems.join(' ; ')}.` : labels[s.level];
      return s;
    },
  };
}

export const safeNext = (query) => {
  const n = query.get('next');
  return n && n.startsWith('/') && !n.startsWith('//') ? n : '/';
};
