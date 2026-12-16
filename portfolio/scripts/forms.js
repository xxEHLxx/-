/**
 * forms.js — contact form.
 * Rendered ONLY when settings.contact.form.endpoint points to a real receiving
 * service (Formspree, Getform, Basin…). No endpoint, no form.
 */
import { settings } from '../settings.js';
import { esc } from './utilities.js';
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
    <form class="form" action="${esc(endpoint)}" method="POST" novalidate>
      <div class="field">
        <label for="cf-name">Nom</label>
        <input class="input" id="cf-name" name="name" type="text" autocomplete="name" required maxlength="120" aria-describedby="cf-name-error">
        <span class="field__error" id="cf-name-error"></span>
      </div>
      <div class="field">
        <label for="cf-email">E-mail</label>
        <input class="input" id="cf-email" name="email" type="email" autocomplete="email" required maxlength="200" aria-describedby="cf-email-error">
        <span class="field__error" id="cf-email-error"></span>
      </div>
      <div class="field">
        <label for="cf-message">Message</label>
        <textarea class="textarea" id="cf-message" name="message" rows="6" required minlength="20" maxlength="5000" aria-describedby="cf-message-hint cf-message-error"></textarea>
        <span class="field__hint" id="cf-message-hint">Quelques phrases suffisent.</span>
        <span class="field__error" id="cf-message-error"></span>
      </div>
      <div class="honeypot" aria-hidden="true">
        <label for="cf-company">Ne pas remplir</label>
        <input id="cf-company" name="_gotcha" type="text" tabindex="-1" autocomplete="off">
      </div>
      ${Object.entries(hiddenFields || {})
        .map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`)
        .join('')}
      <div class="btn-row">
        <button class="btn btn--primary" type="submit">Envoyer</button>
      </div>
      <p class="form__status" role="status" aria-live="polite"></p>
    </form>`;

  const form = container.querySelector('form');
  const statusNode = form.querySelector('.form__status');
  const submit = form.querySelector('[type="submit"]');

  const validate = () => {
    let firstInvalid = null;
    const checks = [
      ['name', (v) => v.trim().length >= 2, 'Indiquez votre nom.'],
      ['email', (v) => EMAIL_RE.test(v.trim()), 'Indiquez une adresse e-mail valide.'],
      ['message', (v) => v.trim().length >= 20, 'Écrivez au moins 20 caractères.'],
    ];
    checks.forEach(([name, test, message]) => {
      const input = form.elements[name];
      const field = input.closest('.field');
      const error = field.querySelector('.field__error');
      const ok = test(input.value);
      if (ok) field.removeAttribute('data-invalid');
      else field.setAttribute('data-invalid', '');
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
    if (form.elements._gotcha.value) return;

    submit.setAttribute('aria-busy', 'true');
    submit.textContent = 'Envoi…';
    statusNode.removeAttribute('data-tone');
    statusNode.textContent = 'Envoi en cours…';

    try {
      const response = await fetch(endpoint, { method: 'POST', body: new FormData(form), headers: { Accept: 'application/json' } });
      if (!response.ok) throw new Error(String(response.status));
      form.reset();
      statusNode.dataset.tone = 'ok';
      statusNode.textContent = 'Message envoyé. Merci, je vous réponds dès que possible.';
      toast('Message envoyé.');
    } catch {
      statusNode.dataset.tone = 'error';
      statusNode.textContent = 'L’envoi a échoué. Réessayez, ou écrivez-moi sur WhatsApp.';
      toast('L’envoi a échoué.', { tone: 'error' });
    } finally {
      submit.removeAttribute('aria-busy');
      submit.textContent = 'Envoyer';
    }
  });

  return form;
}
