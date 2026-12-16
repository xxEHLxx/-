/**
 * contact.js — contact page. WhatsApp first, then the other networks.
 * The e-mail block and the form only appear once configured in settings.js.
 */
import { settings } from '../settings.js';
import { $, $$, esc, icons, copyText } from './utilities.js';
import { toast } from './accessibility.js';
import { socialList, whatsappUrl } from './components.js';
import { hasForm, renderForm } from './forms.js';

export async function init() {
  const { contact } = settings;

  // WhatsApp
  const wa = whatsappUrl();
  const number = $('[data-wa-number]');
  if (number) number.textContent = contact.whatsappDisplay || (contact.whatsapp ? `+${contact.whatsapp}` : '');
  $$('[data-whatsapp]').forEach((a) => {
    if (!wa) {
      a.hidden = true;
      return;
    }
    a.href = wa;
    if (!a.querySelector('svg')) a.insertAdjacentHTML('afterbegin', icons.whatsapp);
  });

  const copy = $('[data-copy-number]');
  if (copy && contact.whatsapp) {
    copy.hidden = false;
    copy.innerHTML = `${icons.copy}<span>Copier le numéro</span>`;
    copy.addEventListener('click', async () => {
      const value = `+${contact.whatsapp}`;
      const ok = await copyText(value);
      if (ok) {
        toast(`Numéro copié : ${contact.whatsappDisplay || value}`);
        copy.innerHTML = `${icons.check}<span>Numéro copié</span>`;
        setTimeout(() => (copy.innerHTML = `${icons.copy}<span>Copier le numéro</span>`), 2200);
      } else {
        toast('Copie impossible. Sélectionnez le numéro à la main.', { tone: 'error' });
      }
    });
  }

  // Optional e-mail
  const email = $('[data-email]');
  if (email && contact.email) {
    email.innerHTML = `<p class="contact-card__email">Ou par e-mail&nbsp;: <a class="link" href="mailto:${esc(contact.email)}">${esc(contact.email)}</a></p>`;
  }

  // Other networks (WhatsApp already has its own block)
  const socials = $('[data-socials]');
  if (socials) socials.innerHTML = socialList({ exclude: ['whatsapp'] });

  // Optional form
  if (hasForm()) {
    const section = $('[data-form-section]');
    section.hidden = false;
    renderForm($('[data-form]', section));
  }
}
