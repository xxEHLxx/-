/**
 * forms.js — contact form.
 * Rendered ONLY when settings.contact.form.endpoint points to a real receiving
 * service (Formspree, Web3Forms, Getform…). No endpoint → no form at all:
 * the site never shows a decorative form that sends nothing.
 */
import { settings } from '../settings.js';
import { esc, icons, roll } from './utilities.js';
import { announce, toast } from './accessibility.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function hasForm() {
  const { endpoint } = settings.contact.form;
  return typeof endpoint === 'string' && /^https:\/\//.test(endpoint);
}

export function renderForm(container) {
  if (!container || !hasForm()) return null;
  const { endpoint, hiddenFields } = settings.contact.form;

  container.innerHTML = `
    <form class="contact-form" action="${esc(endpoint)}" method="POST" novalidate>
      <div class="field">
        <label class="t-meta" for="cf-name">Nom</label>
        <input id="cf-name" name="name" type="text" autocomplete="name" required maxlength="120" aria-describedby="cf-name-error">
        <span class="field__error" id="cf-name-error" aria-live="polite"></span>
      </div>
      <div class="field">
        <label class="t-meta" for="cf-email">E-mail</label>
        <input id="cf-email" name="email" type="email" autocomplete="email" required maxlength="200" aria-describedby="cf-email-error">
        <span class="field__error" id="cf-email-error" aria-live="polite"></span>
      </div>
      <div class="field">
        <label class="t-meta" for="cf-message">Projet</label>
        <textarea id="cf-message" name="message" rows="5" required minlength="20" maxlength="5000" aria-describedby="cf-message-error"></textarea>
        <span class="field__error" id="cf-message-error" aria-live="polite"></span>
      </div>
      <div class="honeypot" aria-hidden="true">
        <label for="cf-company">Ne pas remplir</label>
        <input id="cf-company" name="_gotcha" type="text" tabindex="-1" autocomplete="off">
      </div>
      ${Object.entries(hiddenFields || {})
        .map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`)
        .join('')}
      <div class="contact-form__actions">
        <button class="btn btn--primary btn--large" type="submit">${roll('Envoyer')}<span class="btn__arrow">${icons.arrow}</span></button>
        <p class="form-status" role="status" aria-live="polite"></p>
      </div>
    </form>`;

  const form = container.querySelector('form');
  const status = form.querySelector('.form-status');
  const submit = form.querySelector('[type="submit"]');

  const validate = () => {
    let firstInvalid = null;
    const checks = [
      ['name', (v) => v.trim().length >= 2, 'Indiquez votre nom.'],
      ['email', (v) => EMAIL_RE.test(v.trim()), 'Indiquez une adresse e-mail valide.'],
      ['message', (v) => v.trim().length >= 20, 'Décrivez votre projet en quelques phrases (20 caractères minimum).'],
    ];
    checks.forEach(([name, test, message]) => {
      const input = form.elements[name];
      const field = input.closest('.field');
      const error = field.querySelector('.field__error');
      const ok = test(input.value);
      field.dataset.invalid = String(!ok);
      input.setAttribute('aria-invalid', String(!ok));
      error.textContent = ok ? '' : message;
      if (!ok && !firstInvalid) firstInvalid = input;
    });
    return firstInvalid;
  };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const invalid = validate();
    if (invalid) {
      invalid.focus();
      announce('Le formulaire contient des erreurs.');
      return;
    }
    if (form.elements._gotcha.value) return; // bot

    submit.classList.add('is-loading');
    submit.setAttribute('aria-busy', 'true');
    status.textContent = 'Envoi en cours…';

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        body: new FormData(form),
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) throw new Error(String(response.status));
      form.reset();
      status.textContent = 'Message envoyé. Merci — une réponse suivra.';
      toast('Message envoyé.');
    } catch {
      status.textContent = 'L’envoi a échoué. Réessayez dans un instant.';
      toast('L’envoi a échoué.', { tone: 'error' });
    } finally {
      submit.classList.remove('is-loading');
      submit.removeAttribute('aria-busy');
    }
  });

  return form;
}
