/**
 * home.js — featured projects and the "Ce que je fais" columns.
 */
import { settings } from '../settings.js';
import { caseStudies } from '../data/projects.js';
import { domains } from '../data/skills.js';
import { $, $$, esc, icons } from './utilities.js';
import { card, projectUrl, projectName, whatsappUrl } from './components.js';

const DOMAIN_ICONS = { web: icons.web, bots: icons.bot, tools: icons.tool };

export async function init() {
  const featured = $('[data-featured]');
  if (featured) {
    featured.innerHTML = caseStudies
      .filter((p) => p.featured)
      .slice(0, 4)
      .map((p, i) => card(p, { level: 3, index: i }))
      .join('');
  }

  const list = $('[data-domains]');
  if (list) {
    list.innerHTML = domains
      .map(
        (d, i) => `
        <li class="domain" data-reveal style="--i:${i}">
          <span class="domain__icon">${DOMAIN_ICONS[d.id] || ''}</span>
          <h3>${esc(d.title)}</h3>
          <p>${esc(d.text)}</p>
          ${
            d.refs.length
              ? `<p class="domain__refs">${d.refs.map((slug) => `<a class="link" href="${projectUrl(slug)}">${esc(projectName(slug))}</a>`).join(', ')}</p>`
              : ''
          }
        </li>`
      )
      .join('');
  }

  // WhatsApp links follow settings.js
  const wa = whatsappUrl();
  $$('[data-whatsapp]').forEach((a) => {
    if (wa) a.href = wa;
    else a.hidden = true;
  });

  if (!settings.contact.whatsapp) $('.cta')?.querySelector('p')?.remove();
}
