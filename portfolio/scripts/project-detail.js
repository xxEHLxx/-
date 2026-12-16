/**
 * project-detail.js — one page per project: /pages/project.html?slug=…
 * Content comes from data/projects.js. Old slugs are mapped to current ones,
 * an unknown slug shows a clear message with links to the real projects.
 */
import { settings } from '../settings.js';
import { caseStudies, getProject, isVisible } from '../data/projects.js';
import { $, $$, esc, icons, getParam } from './utilities.js';
import { renderCover } from './covers.js';
import { visibleStack, status, projectUrl } from './components.js';

/** Former addresses that must keep working. */
const ALIASES = { 'sillon-api': 'sillon', kewa: 'kewaa' };

const show = (item) => isVisible(item, settings.content.revealUnverified);
const text = (item) => (typeof item === 'string' ? item : item.text);

export async function init() {
  const root = $('[data-case]');
  if (!root) return;

  let slug = (getParam('slug') || '').toLowerCase();
  if (ALIASES[slug]) {
    slug = ALIASES[slug];
    history.replaceState(null, '', projectUrl(slug));
  }
  const project = getProject(slug);
  root.removeAttribute('aria-busy');

  if (!project) {
    renderMissing(root, slug);
    return;
  }

  updateHead(project);
  root.innerHTML = renderCase(project);
  initToc(root);
}

/* ---------------------------------------------------------------------------
 * Head (title, description, canonical) — keeps shared links meaningful
 * ------------------------------------------------------------------------- */

function updateHead(p) {
  const title = `${p.name}${settings.seo.titleSuffix}`;
  document.title = title;
  const url = `${settings.site.url.replace(/\/$/, '')}${projectUrl(p.slug)}`;
  const set = (selector, attr, value) => $(selector)?.setAttribute(attr, value);
  set('meta[name="description"]', 'content', p.summary);
  set('link[rel="canonical"]', 'href', url);
  set('meta[property="og:title"]', 'content', title);
  set('meta[property="og:description"]', 'content', p.summary);
  set('meta[property="og:url"]', 'content', url);
  set('meta[name="twitter:title"]', 'content', title);
  set('meta[name="twitter:description"]', 'content', p.summary);
}

/* ---------------------------------------------------------------------------
 * Page
 * ------------------------------------------------------------------------- */

function renderCase(p) {
  const stack = visibleStack(p);
  const meta = [
    p.role && ['Rôle', esc(p.role)],
    stack.length && ['Technologies', esc(stack.join(', '))],
    p.status && ['Statut', status(p.status)],
    p.links?.length &&
      [
        p.links.length > 1 ? 'Liens' : 'Lien',
        p.links.map((l) => `<a class="link" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.label)}<span class="sr-only"> (nouvel onglet)</span></a>`).join(', '),
      ],
  ].filter(Boolean);

  const sections = [
    { id: 'en-bref', title: 'En bref', html: `<p>${esc(p.intro)}</p>` },
    p.problem && { id: 'probleme', title: 'Le problème', html: `<p>${esc(p.problem)}</p>` },
    p.features?.length && { id: 'fonctionnalites', title: 'Ce que fait le projet', html: features(p.features) },
    p.built && { id: 'construction', title: 'Comment c’est construit', html: built(p.built) },
    ...(p.sections || []).map((s, i) => ({ id: `section-${i + 1}`, title: s.title, html: extra(s) })),
    p.gallery?.length > 1 && { id: 'images', title: 'Images', html: gallery(p.gallery.slice(1)) },
    p.decisions?.length && { id: 'choix', title: 'Choix de conception', html: notes(p.decisions) },
    p.challenges?.length && { id: 'difficultes', title: 'Difficultés', html: notes(p.challenges) },
  ].filter(Boolean);

  return `
    <article class="case">
      <header class="case__head">
        <a class="arrow-link arrow-link--back case__back" href="/pages/projects.html">${icons.arrowLeft}Réalisations</a>
        <h1>${esc(p.name)}</h1>
        <p class="t-lead">${esc(p.summary)}</p>
        ${meta.length ? `<dl class="meta case__meta">${meta.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>` : ''}
      </header>

      ${cover(p)}

      <div class="case__layout">
        <nav class="case__toc" aria-label="Sur cette page">
          <p class="t-label">Sur cette page</p>
          <ol role="list">${sections.map((s) => `<li><a href="#${s.id}">${esc(s.title)}</a></li>`).join('')}</ol>
        </nav>
        <div class="case__content">
          ${sections
            .map(
              (s) => `
            <section class="case__section" id="${s.id}" aria-labelledby="${s.id}-title" data-reveal>
              <h2 id="${s.id}-title">${esc(s.title)}</h2>
              ${s.html}
            </section>`
            )
            .join('')}
        </div>
      </div>

      ${pager(p)}
    </article>`;
}

function cover(p) {
  const first = p.gallery?.[0];
  if (first) {
    return `<figure class="case__cover">
      <img src="${esc(first.src)}" alt="${esc(first.alt || '')}" ${first.width ? `width="${first.width}" height="${first.height}"` : ''}>
      ${first.caption ? `<figcaption>${esc(first.caption)}</figcaption>` : ''}
    </figure>`;
  }
  return `<figure class="case__cover">
      <div class="case__cover-art" style="--vt-name: cover-${esc(p.slug)}">${renderCover(p.cover, { seed: p.slug, width: 1600, height: 900 })}</div>
      <figcaption>Illustration générée pour représenter ${esc(p.name)}. Ce n’est pas une capture d’écran.</figcaption>
    </figure>`;
}

function features(list) {
  return `<ul class="features" role="list">${list
    .filter(show)
    .map((f) => `<li><h3>${esc(f.title)}</h3><p>${esc(f.text)}</p></li>`)
    .join('')}</ul>`;
}

function built(b) {
  return `<p>${esc(b.text)}</p>${
    b.parts?.length
      ? `<ul class="parts" role="list">${b.parts.map((part) => `<li><strong>${esc(part.name)}</strong><span>${esc(part.text)}</span></li>`).join('')}</ul>`
      : ''
  }`;
}

function notes(list) {
  return `<ul class="notes" role="list">${list
    .filter(show)
    .map((n) => `<li><h3>${esc(n.title)}</h3><p>${esc(n.text)}</p></li>`)
    .join('')}</ul>`;
}

function gallery(items) {
  return `<div class="case__gallery">${items
    .map(
      (g) => `<figure><img src="${esc(g.src)}" alt="${esc(g.alt || '')}" loading="lazy" ${g.width ? `width="${g.width}" height="${g.height}"` : ''}>${
        g.caption ? `<figcaption>${esc(g.caption)}</figcaption>` : ''
      }</figure>`
    )
    .join('')}</div>`;
}

/* Extra sections ----------------------------------------------------------- */

function extra(s) {
  const intro = s.intro ? `<p>${esc(s.intro)}</p>` : '';
  switch (s.type) {
    case 'states':
      return `${intro}<dl class="states">${s.items.map((i) => `<div><dt>${esc(i.label)}</dt><dd>${esc(i.text)}</dd></div>`).join('')}</dl>`;
    case 'flow':
      return `${intro}<ol class="flow" role="list">${s.steps
        .map((st, i) => `<li><span class="flow__num" aria-hidden="true">${i + 1}</span><strong>${esc(st.label)}</strong><span>${esc(st.text)}</span></li>`)
        .join('')}</ol>`;
    case 'board':
    case 'journeys':
      return `${intro}<div class="columns">${s.columns
        .map((c) => {
          const items = (c.items || c.steps || []).filter(show);
          const tag = s.type === 'journeys' ? 'ol' : 'ul';
          return `<div class="column"><h3>${esc(c.label)}</h3><${tag} role="list">${items.map((it) => `<li>${esc(text(it))}</li>`).join('')}</${tag}></div>`;
        })
        .join('')}</div>`;
    case 'scope':
      return `${intro}<div class="columns">
        <div class="column"><h3>C’est</h3><ul role="list" class="scope scope--is">${s.is.map((t) => `<li>${icons.check}<span>${esc(t)}</span></li>`).join('')}</ul></div>
        <div class="column"><h3>Ce n’est pas</h3><ul role="list" class="scope scope--not">${s.isnot.map((t) => `<li><span class="scope__dash" aria-hidden="true"></span><span>${esc(t)}</span></li>`).join('')}</ul></div>
      </div>`;
    case 'list':
    default:
      return `${intro}<ul class="checklist" role="list">${(s.items || [])
        .filter(show)
        .map((t) => `<li>${icons.check}<span>${esc(text(t))}</span></li>`)
        .join('')}</ul>`;
  }
}

function pager(p) {
  const i = caseStudies.indexOf(p);
  const prev = caseStudies[(i - 1 + caseStudies.length) % caseStudies.length];
  const next = caseStudies[(i + 1) % caseStudies.length];
  return `
    <nav class="pager" aria-label="Autres projets">
      <a class="pager__link" href="${projectUrl(prev.slug)}" rel="prev">
        <span class="t-label">${icons.arrowLeft}Projet précédent</span>
        <span class="pager__name">${esc(prev.name)}</span>
      </a>
      <a class="pager__link pager__link--next" href="${projectUrl(next.slug)}" rel="next">
        <span class="t-label">Projet suivant${icons.arrow}</span>
        <span class="pager__name">${esc(next.name)}</span>
      </a>
    </nav>`;
}

/* Table of contents: highlights the section being read --------------------- */

function initToc(root) {
  const links = $$('.case__toc a', root);
  if (!links.length || !('IntersectionObserver' in window)) return;
  const byId = new Map(links.map((a) => [a.getAttribute('href').slice(1), a]));
  const visible = new Set();
  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((e) => (e.isIntersecting ? visible.add(e.target.id) : visible.delete(e.target.id)));
      const firstVisible = $$('.case__section', root).find((s) => visible.has(s.id));
      links.forEach((a) => a.removeAttribute('aria-current'));
      if (firstVisible) byId.get(firstVisible.id)?.setAttribute('aria-current', 'true');
    },
    { rootMargin: '-20% 0px -55% 0px' }
  );
  $$('.case__section', root).forEach((s) => io.observe(s));
}

/* Unknown slug -------------------------------------------------------------- */

function renderMissing(root, slug) {
  document.title = `Projet introuvable${settings.seo.titleSuffix}`;
  const robots = document.createElement('meta');
  robots.name = 'robots';
  robots.content = 'noindex';
  document.head.appendChild(robots);
  root.innerHTML = `
    <section class="page-head case-missing" aria-labelledby="missing-title">
      <p class="t-label">Projet introuvable</p>
      <h1 id="missing-title">${slug ? 'Ce projet n’existe pas.' : 'Aucun projet demandé.'}</h1>
      <p class="t-lead">${slug ? `Aucun projet ne correspond à « ${esc(slug)} ». ` : ''}Voici ceux qui ont leur page&nbsp;:</p>
      <ul class="case-missing__list" role="list">
        ${caseStudies.map((p) => `<li><a class="arrow-link" href="${projectUrl(p.slug)}">${esc(p.name)}${icons.arrow}</a></li>`).join('')}
      </ul>
      <p><a class="btn btn--secondary" href="/pages/projects.html">Toutes les réalisations</a></p>
    </section>`;
}
