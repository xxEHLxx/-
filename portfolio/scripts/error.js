/**
 * error.js — 404 page: shows the requested path and suggests the closest
 * real route (Levenshtein distance over the site's pages and case studies).
 */
import { navigation } from '../data/navigation.js';
import { projects } from '../data/projects.js';
import { $, esc, distance, icons } from './utilities.js';
import { projectUrl } from './components.js';

export async function init() {
  const requested = decodeURIComponent(location.pathname);
  const pathNode = $('[data-error-path]');
  if (pathNode) pathNode.textContent = requested.length > 64 ? `${requested.slice(0, 61)}…` : requested;

  const routes = [
    ...navigation.map((n) => ({ label: n.label, href: n.href, keys: [n.href, n.id, n.caption] })),
    ...projects.map((p) => ({ label: `${p.name} — étude de cas`, href: projectUrl(p.slug), keys: [p.slug, `/work/${p.slug}`, `/projects/${p.slug}`] })),
  ];
  const needle = requested.toLowerCase().replace(/\.html?$/, '').replace(/\/+$/, '');
  const last = needle.split('/').pop() || '';
  let best = null;
  routes.forEach((r) => {
    r.keys.filter(Boolean).forEach((k) => {
      const key = String(k).toLowerCase().replace(/\.html?$/, '');
      const score = Math.min(distance(needle, key), distance(last, key.split('/').pop()));
      if (!best || score < best.score) best = { ...r, score };
    });
  });

  const slot = $('[data-error-suggest]');
  if (slot && best && last && best.score <= Math.max(2, Math.floor(last.length / 3))) {
    slot.innerHTML = `<span class="t-meta t-muted">Vouliez-vous dire</span>
      <a class="error-suggest__link" href="${best.href}">${esc(best.label)} <span aria-hidden="true">${icons.arrow}</span></a>`;
    slot.hidden = false;
  }
}
