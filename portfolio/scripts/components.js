/**
 * components.js — HTML renderers shared by several pages.
 * Everything returned is a string built from /data and settings, escaped.
 */
import { settings } from '../settings.js';
import { projects, isVisible } from '../data/projects.js';
import { esc, icons, socialIcon } from './utilities.js';
import { renderCover } from './covers.js';

const reveal = () => settings.content.revealUnverified;

export const projectUrl = (slug) => `/pages/project.html?slug=${encodeURIComponent(slug)}`;

export const projectName = (slug) => projects.find((p) => p.slug === slug)?.name || slug;

export function visibleStack(project) {
  return (project.stack || []).filter((item) => isVisible(item, reveal())).map((item) => (typeof item === 'string' ? item : item.name));
}

export function status(s) {
  if (!s) return '';
  return `<span class="status" data-tone="${esc(s.tone)}">${esc(s.label)}</span>`;
}

export function tags(list) {
  if (!list.length) return '';
  return `<ul class="tags" role="list" aria-label="Technologies">${list.map((t) => `<li class="tag">${esc(t)}</li>`).join('')}</ul>`;
}

/** Card for a project that has its own page. */
export function card(p, { level = 3, index = 0 } = {}) {
  const stack = visibleStack(p);
  return `
    <article class="card" data-reveal style="--i:${index % 2}">
      <div class="card__media" style="--vt-name: cover-${esc(p.slug)}">
        ${renderCover(p.cover, { seed: p.slug })}
      </div>
      <div class="card__head">
        <h${level} class="card__title"><a href="${projectUrl(p.slug)}">${esc(p.name)}${icons.external}</a></h${level}>
        ${status(p.status)}
      </div>
      <p class="card__text">${esc(p.summary)}</p>
      ${tags(stack)}
    </article>`;
}

/** Row for a project without its own page. */
export function row(p, { level = 3 } = {}) {
  const stack = visibleStack(p);
  let aside = '';
  if (p.related) {
    aside = `<a class="arrow-link" href="${projectUrl(p.related)}">Voir ${esc(projectName(p.related))}${icons.arrow}</a>`;
  } else if (p.link) {
    const s = settings.social.find((x) => x.id === p.link);
    if (s) aside = `<a class="arrow-link" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.label)}${icons.external}<span class="sr-only"> (nouvel onglet)</span></a>`;
  }
  return `
    <li class="row" data-reveal>
      <h${level} class="row__title">${esc(p.name)}</h${level}>
      <div class="row__text">
        <p>${esc(p.summary)}</p>
        ${stack.length ? `<div class="tags" style="margin-top: var(--s-3)">${stack.map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</div>` : ''}
      </div>
      <div class="row__aside">${aside}</div>
    </li>`;
}

/** Social links list, with icons and handles. */
export function socialList({ handles = true, exclude = [] } = {}) {
  const items = settings.social.filter((s) => s.url && !exclude.includes(s.id));
  if (!items.length) return '';
  return `<ul class="socials" role="list">${items
    .map(
      (s) => `<li><a class="social-link" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${socialIcon(s.id)}<span>${esc(s.label)}</span>${
        handles && s.handle ? `<span class="social-link__handle">${esc(s.id === 'whatsapp' ? s.handle : `@${s.handle}`)}</span>` : ''
      }<span class="sr-only"> (nouvel onglet)</span></a></li>`
    )
    .join('')}</ul>`;
}

export const whatsappUrl = (text = '') => {
  const { whatsapp } = settings.contact;
  if (!whatsapp) return '';
  return `https://wa.me/${encodeURIComponent(whatsapp)}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
};
