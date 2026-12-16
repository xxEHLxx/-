/**
 * components.js — HTML renderers shared by several pages
 * (project tiles, status badges, stacks, domain glyphs).
 * Everything returned is a string built from /data, escaped.
 */
import { settings } from '../settings.js';
import { categories, isVisible } from '../data/projects.js';
import { esc, icons } from './utilities.js';
import { renderCover } from './covers.js';

const reveal = () => settings.content.revealUnverified;

export const categoryLabel = (id) => categories.find((c) => c.id === id)?.label || id;

export function visibleStack(project) {
  return (project.stack || [])
    .filter((item) => isVisible(item, reveal()))
    .map((item) => (typeof item === 'string' ? item : item.name));
}

export function badge(status) {
  if (!status) return '';
  return `<span class="badge" data-tone="${esc(status.tone)}"><span class="badge__dot" aria-hidden="true"></span>${esc(status.label)}</span>`;
}

export function stackTags(list, { limit = Infinity } = {}) {
  const items = list.slice(0, limit);
  const more = list.length - items.length;
  return `<ul class="tag-list" role="list">${items.map((t) => `<li class="tag">${esc(t)}</li>`).join('')}${
    more > 0 ? `<li class="tag t-muted">+${more}</li>` : ''
  }</ul>`;
}

export const projectUrl = (slug) => `/pages/project.html?slug=${encodeURIComponent(slug)}`;

/**
 * Project tile (catalogue, home selection).
 * @param {object} p project
 * @param {object} o { variant, headingLevel, surface, cursor }
 */
export function tile(p, o = {}) {
  const level = o.headingLevel || 3;
  const stack = visibleStack(p);
  const cats = p.categories.map(categoryLabel).join(' · ');
  const cover = renderCover(p.cover.motif, {
    variant: o.variant ?? 0,
    surface: o.surface,
    label: p.name,
    index: p.index,
  });
  return `
    <a class="tile" href="${projectUrl(p.slug)}" data-cursor="${esc(o.cursor || 'Ouvrir')}" aria-label="${esc(`${p.name} — ${p.kicker}. Lire l’étude de cas`)}">
      <div class="tile__media">
        ${cover}
        <span class="tile__index t-meta" aria-hidden="true">${esc(p.index)}</span>
        <span class="tile__open" aria-hidden="true">${icons.arrowUpRight}</span>
      </div>
      <div class="tile__body">
        <h${level} class="tile__title">${esc(p.name)}</h${level}>
        ${badge(p.status)}
        <p class="tile__kicker">${esc(p.kicker)}</p>
        <p class="tile__meta t-meta"><span>${esc(cats)}</span>${stack.length ? `<span>${esc(stack.slice(0, 3).join(', '))}${stack.length > 3 ? '…' : ''}</span>` : ''}${p.year ? `<span>${esc(p.year)}</span>` : ''}</p>
      </div>
    </a>`;
}

/* Domain glyphs — original line drawings, 120×120, currentColor */
const G = (body) =>
  `<svg viewBox="0 0 120 120" aria-hidden="true" focusable="false" data-draw><g fill="none" stroke="currentColor" stroke-width="1.4">${body}</g></svg>`;

export const glyphs = {
  platform: G(
    '<rect x="14" y="20" width="92" height="64"/><path d="M14 32h92"/><circle cx="21" cy="26" r="1.6"/><circle cx="27" cy="26" r="1.6"/><path d="M26 46h30M26 54h44M26 62h22"/><rect x="74" y="42" width="20" height="28" stroke="var(--accent)"/><path d="M40 84v14M80 84v14M30 98h60"/>'
  ),
  application: G(
    '<rect x="38" y="10" width="44" height="100" rx="6"/><path d="M52 18h16"/><rect x="46" y="30" width="28" height="28"/><path d="M46 68h28M46 76h18"/><path d="M60 88v12M54 94l6 6 6-6" stroke="var(--accent)"/>'
  ),
  api: G(
    '<path d="M26 30 12 60l14 30M94 30l14 30-14 30"/><circle cx="60" cy="60" r="6" stroke="var(--accent)"/><path d="M60 54V30M60 66v24M54 60H34M66 60h20"/><circle cx="60" cy="26" r="3"/><circle cx="60" cy="94" r="3"/><circle cx="30" cy="60" r="3"/><circle cx="90" cy="60" r="3"/>'
  ),
  automation: G(
    '<path d="M30 46a32 32 0 0 1 58-8"/><path d="M90 74a32 32 0 0 1-58 8"/><path d="M80 30l8 8-10 4M40 90l-8-8 10-4"/><rect x="50" y="50" width="20" height="20" stroke="var(--accent)" transform="rotate(45 60 60)"/>'
  ),
  interface: G(
    '<rect x="12" y="18" width="96" height="72"/><path d="M12 42h96M44 42v48"/><path d="M20 30h20M54 56h40M54 66h28"/><path d="M70 74l10 26 4-10 10-4z" stroke="var(--accent)"/>'
  ),
  infrastructure: G(
    '<rect x="16" y="14" width="88" height="22"/><rect x="16" y="49" width="88" height="22"/><rect x="16" y="84" width="88" height="22" stroke="var(--accent)"/><circle cx="28" cy="25" r="2"/><circle cx="28" cy="60" r="2"/><circle cx="28" cy="95" r="2"/><path d="M40 25h30M40 60h44M40 95h20M92 36v13M92 71v13"/>'
  ),
};
