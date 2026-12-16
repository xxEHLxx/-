/**
 * project-detail.js — dynamic case-study engine.
 * ------------------------------------------------------------------
 * /pages/project.html?slug=<slug> → renders the full case study of the
 * matching entry in /data/projects.js. Handles missing, invalid and unknown
 * slugs with dedicated error states, updates SEO metadata at runtime and
 * links previous / next case studies.
 */
import { settings } from '../settings.js';
import { projects, getProject, isVisible } from '../data/projects.js';
import { $, $$, esc, env, icons, pad, distance, roll } from './utilities.js';
import { badge, categoryLabel, visibleStack, projectUrl } from './components.js';
import { renderCover } from './covers.js';
import { refreshAnimations } from './animations.js';

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const show = (item) => isVisible(item, settings.content.revealUnverified);
const text = (item) => (typeof item === 'string' ? item : item.text);

let chapters = [];

export async function init() {
  const root = $('[data-case]');
  if (!root) return;
  const raw = new URLSearchParams(location.search).get('slug');

  if (raw === null || raw.trim() === '') return renderError(root, 'missing', raw);
  const slug = raw.trim().toLowerCase();
  if (!SLUG_RE.test(slug) || slug.length > 48) return renderError(root, 'invalid', raw);
  const project = getProject(slug);
  if (!project) return renderError(root, 'unknown', slug);

  renderCase(root, project);
  updateMeta(project);
  initChapterNav();
  root.removeAttribute('aria-busy');
}

/* ========================================================================
 * Error states
 * ====================================================================== */

function renderError(root, kind, value) {
  const copy = {
    missing: {
      code: 'Paramètre absent',
      title: 'Aucune étude de cas sélectionnée.',
      text: 'Cette page affiche une étude de cas à partir de son identifiant, par exemple ?slug=bothub. Choisissez un projet ci-dessous.',
    },
    invalid: {
      code: 'Identifiant invalide',
      title: 'Cet identifiant n’est pas valide.',
      text: `« ${String(value).slice(0, 60)} » ne correspond pas au format attendu : lettres minuscules, chiffres et tirets.`,
    },
    unknown: {
      code: 'Projet introuvable',
      title: 'Aucune étude de cas ne porte ce nom.',
      text: `Le projet « ${String(value).slice(0, 60)} » n’existe pas dans le catalogue, ou il a été renommé.`,
    },
  }[kind];

  let suggestion = null;
  if (kind !== 'missing' && value) {
    const v = String(value).toLowerCase();
    const ranked = projects
      .map((p) => ({ p, d: Math.min(distance(v, p.slug), distance(v, p.name.toLowerCase())) }))
      .sort((a, b) => a.d - b.d);
    if (ranked[0] && ranked[0].d <= 3) suggestion = ranked[0].p;
  }

  document.title = `${copy.code}${settings.seo.titleSuffix}`;
  setMeta('name', 'robots', 'noindex, follow');

  root.innerHTML = `
    <section class="page-head case-error shell" data-intro aria-labelledby="error-title">
      <div class="page-head__meta t-meta" data-reveal="fade">
        <span>Étude de cas</span><span class="t-signal">${esc(copy.code)}</span><span>project.html</span>
      </div>
      <p class="case-error__glyph" aria-hidden="true" data-reveal="chars">?slug</p>
      <div class="state">
        <span class="state__code t-meta">${esc(copy.code)}</span>
        <h1 id="error-title" class="state__title t-h2">${esc(copy.title)}</h1>
        <p class="state__text">${esc(copy.text)}</p>
        ${
          suggestion
            ? `<p class="t-lead">Vouliez-vous dire <a class="link" href="${projectUrl(suggestion.slug)}">${esc(suggestion.name)}</a> ?</p>`
            : ''
        }
        <a class="btn btn--primary" href="/pages/projects.html">${roll('Retour au catalogue')}<span class="btn__arrow">${icons.arrow}</span></a>
      </div>
      <nav class="case-error__list" aria-label="Études de cas disponibles">
        <h2 class="t-meta t-muted">Études de cas disponibles</h2>
        <ul role="list">
          ${projects
            .map(
              (p) =>
                `<li><a href="${projectUrl(p.slug)}"><span class="t-index">${esc(p.index)}</span><span class="case-error__name">${esc(p.name)}</span><span class="t-meta t-muted">${esc(p.slug)}</span></a></li>`
            )
            .join('')}
        </ul>
      </nav>
    </section>`;
  root.removeAttribute('aria-busy');
  return null;
}

/* ========================================================================
 * Case study
 * ====================================================================== */

function chapter(id, label, html, { surface, className = '' } = {}) {
  if (!html) return '';
  chapters.push({ id, label });
  const n = pad(chapters.length);
  return `
    <section class="case-section ${className}" id="${id}" aria-labelledby="${id}-title"${surface ? ` data-surface="${surface}"` : ''}>
      <header class="case-section__head">
        <span class="t-index">${n}</span>
        <h2 id="${id}-title" class="case-section__title t-meta">${esc(label)}</h2>
        <span class="rule" data-reveal="line"></span>
      </header>
      ${html}
    </section>`;
}

function renderCase(root, p) {
  chapters = [];
  const index = projects.indexOf(p);
  const prev = projects[(index - 1 + projects.length) % projects.length];
  const next = projects[(index + 1) % projects.length];
  const stack = visibleStack(p);
  const features = (p.features || []).filter(show);

  const facts = [
    ['Rôle', esc(p.role)],
    ['Catégories', p.categories.map(categoryLabel).map(esc).join(' · ')],
    stack.length ? ['Technologies', esc(stack.join(' · '))] : null,
    p.status ? ['Statut', badge(p.status)] : null,
    p.year ? ['Année', esc(p.year)] : null,
    p.domain ? ['Domaine', `<span class="t-mono">${esc(p.domain)}</span>`] : null,
    p.links?.length
      ? ['En ligne', p.links.map((l) => `<a class="link" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.label)}<span class="sr-only"> (nouvel onglet)</span></a>`).join(', ')]
      : null,
    p.related?.length
      ? [
          'Projet lié',
          p.related
            .map(getProject)
            .filter(Boolean)
            .map((r) => `<a class="link" href="${projectUrl(r.slug)}">${esc(r.name)}</a>`)
            .join(', '),
        ]
      : null,
  ].filter(Boolean);

  const body = [
    chapter(
      'introduction',
      'Introduction',
      `<div class="case-intro">
         <p class="case-intro__lead t-h3" data-reveal="words">${esc(p.intro)}</p>
         <p class="case-intro__summary prose" data-reveal="fade">${esc(p.summary)}</p>
       </div>`
    ),
    chapter('contexte', 'Contexte', `<p class="case-text prose" data-reveal="fade">${esc(p.context)}</p>`),
    chapter(
      'probleme',
      'Problème',
      `<blockquote class="case-problem" data-reveal="fade"><span class="case-problem__mark" aria-hidden="true">?</span><p>${esc(p.problem)}</p></blockquote>`
    ),
    chapter('vision', 'Vision', `<p class="case-vision" data-reveal="words">${esc(p.vision)}</p>`),
    chapter(
      'objectifs',
      'Objectifs',
      `<ol class="case-objectives" role="list" data-reveal="stagger">${p.objectives
        .map((o, i) => `<li><span class="t-index">O-${pad(i + 1)}</span><p>${esc(o)}</p></li>`)
        .join('')}</ol>`
    ),
    chapter(
      'fonctionnalites',
      'Fonctionnalités',
      `<dl class="case-features" data-reveal="stagger">${features
        .map(
          (f, i) =>
            `<div class="case-feature"><dt><span class="t-index">${pad(i + 1)}</span><span class="t-h4">${esc(f.title)}</span></dt><dd>${esc(f.text)}</dd></div>`
        )
        .join('')}</dl>`
    ),
    chapter(
      'sous-systemes',
      'Sous-systèmes',
      `<div class="case-subsystems">${p.subsystems
        .map(
          (s) => `
          <div class="case-subsystem" data-reveal="fade">
            <h3 class="t-h4">${esc(s.name)}</h3>
            <p class="t-meta t-signal">${esc(s.role)}</p>
            <ul class="tag-list" role="list">${s.items.map((it) => `<li class="tag">${esc(it)}</li>`).join('')}</ul>
          </div>`
        )
        .join('')}</div>`
    ),
    chapter(
      'architecture',
      'Architecture',
      `<p class="case-text prose" data-reveal="fade">${esc(p.architecture.text)}</p>
       ${diagram(p)}`,
      { className: 'case-section--wide' }
    ),
    ...(p.sections || []).map((s, i) => chapter(`section-${i + 1}`, s.title, renderSection(s), { className: `case-section--${s.type}` })),
    chapter(
      'decisions',
      'Décisions techniques',
      `<ol class="case-decisions" role="list">${p.decisions
        .map(
          (d, i) => `
          <li class="case-decision" data-reveal="fade">
            <span class="case-decision__id t-meta">D-${pad(i + 1)}</span>
            <h3 class="t-h3">${esc(d.title)}</h3>
            <p class="prose">${esc(d.text)}</p>
          </li>`
        )
        .join('')}</ol>`
    ),
    chapter(
      'defis',
      'Défis',
      `<ul class="case-challenges" role="list" data-reveal="stagger">${p.challenges
        .map((c) => `<li><h3 class="t-h4">${esc(c.title)}</h3><p>${esc(c.text)}</p></li>`)
        .join('')}</ul>`,
      { surface: 'paper', className: 'case-section--band' }
    ),
    chapter(
      'contribution',
      'Contribution',
      `<ul class="case-contribution" role="list" data-reveal="stagger">${p.contribution
        .map((c) => `<li><span class="case-contribution__mark" aria-hidden="true">${icons.check}</span>${esc(c)}</li>`)
        .join('')}</ul>`
    ),
    chapter('galerie', 'Galerie', gallery(p), { className: 'case-section--wide' }),
    p.demos?.length
      ? chapter(
          'demonstrations',
          'Démonstrations',
          `<ul class="case-links" role="list">${p.demos
            .map((d) => `<li><a class="link-arrow" href="${esc(d.url)}" target="_blank" rel="noopener noreferrer">${esc(d.label)} ${icons.arrowUpRight}<span class="sr-only"> (nouvel onglet)</span></a></li>`)
            .join('')}</ul>`
        )
      : '',
    p.links?.length
      ? chapter(
          'liens',
          'Liens publics',
          `<ul class="case-links" role="list">${p.links
            .map(
              (l) =>
                `<li><a class="case-link" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer" data-cursor="Visiter"><span class="case-link__label">${esc(l.label)}</span><span class="t-meta t-muted">${esc(l.url)}</span>${icons.arrowUpRight}<span class="sr-only"> (nouvel onglet)</span></a></li>`
            )
            .join('')}</ul>`
        )
      : '',
  ].join('');

  root.innerHTML = `
    <article class="case-article" aria-labelledby="case-title">
      <header class="case-hero shell" data-intro>
        <div class="page-head__meta t-meta" data-reveal="fade">
          <a class="link-arrow case-back" href="/pages/projects.html">${icons.arrowLeft}<span>Catalogue</span></a>
          <span>Étude de cas ${esc(p.index)} / ${pad(projects.length)}</span>
          <span>${p.categories.map(categoryLabel).map(esc).join(' · ')}</span>
        </div>
        <h1 id="case-title" class="case-hero__title t-display" style="--len:${Math.max(...p.name.split(/\s+/).map((w) => w.length))}" data-reveal="chars">${esc(p.name)}</h1>
        <div class="case-hero__sub">
          <p class="case-hero__kicker t-lead" data-reveal="words">${esc(p.kicker)}</p>
          ${p.status ? `<div data-reveal="fade">${badge(p.status)}</div>` : ''}
        </div>
      </header>

      <figure class="case-cover" data-reveal="clip">
        <div class="case-cover__frame" data-parallax-wrap>
          ${renderCover(p.cover.motif, { variant: 0, label: p.name, index: p.index, width: 1600, height: 900, title: `Composition graphique de ${p.name}` })}
        </div>
        <figcaption class="shell t-meta t-muted">Fig. 01 — Composition graphique dérivée de l’architecture de ${esc(p.name)}. Pas une capture d’interface.</figcaption>
      </figure>

      <div class="shell case-facts-wrap">
        <dl class="meta-list case-facts" data-reveal="fade">
          ${facts.map(([k, v]) => `<div><dt class="t-meta">${esc(k)}</dt><dd>${v}</dd></div>`).join('')}
        </dl>
      </div>

      <div class="shell case-layout">
        <nav class="case-nav" aria-label="Chapitres de l’étude de cas">
          <p class="t-meta t-muted">Chapitres</p>
          <ol role="list" data-case-nav></ol>
          <div class="case-nav__progress" aria-hidden="true"><span data-case-progress></span></div>
        </nav>
        <div class="case-body">${body}</div>
      </div>

      <nav class="case-pager shell" aria-label="Autres études de cas">
        <div class="pager">
          <a class="pager__link" href="${projectUrl(prev.slug)}" data-cursor="Précédent">
            <span class="t-meta t-muted">← Projet précédent — ${esc(prev.index)}</span>
            <span class="pager__name">${esc(prev.name)}</span>
          </a>
          <a class="pager__link" href="${projectUrl(next.slug)}" data-cursor="Suivant">
            <span class="t-meta t-muted">Projet suivant — ${esc(next.index)} →</span>
            <span class="pager__name">${esc(next.name)}</span>
          </a>
        </div>
        <div class="case-pager__back">
          <a class="btn" href="/pages/projects.html" data-magnetic="0.2">${roll('Retour au catalogue')}<span class="btn__arrow">${icons.arrow}</span></a>
        </div>
      </nav>
    </article>`;

  // Chapter index
  const nav = $('[data-case-nav]');
  nav.innerHTML = chapters
    .map((c, i) => `<li><a href="#${c.id}" data-chapter="${c.id}"><span class="t-index">${pad(i + 1)}</span>${esc(c.label)}</a></li>`)
    .join('');

  if (env.motion) {
    const { gsap } = env;
    const svg = $('.case-cover__frame svg');
    if (svg) {
      gsap.fromTo(
        svg,
        { yPercent: -6, scale: 1.12 },
        { yPercent: 6, scale: 1.12, ease: 'none', scrollTrigger: { trigger: '.case-cover', start: 'top bottom', end: 'bottom top', scrub: true } }
      );
    }
  }
  refreshAnimations(root);
}

/* ------------------------------------------------------------------------
 * Section renderers (per type)
 * ---------------------------------------------------------------------- */

function renderSection(s) {
  const intro = s.intro ? `<p class="case-text prose" data-reveal="fade">${esc(s.intro)}</p>` : '';
  switch (s.type) {
    case 'flow':
      return `${intro}
        <ol class="flow" role="list" data-reveal="stagger">${s.steps
          .map(
            (st, i) => `<li class="flow__step"><span class="flow__num t-meta">${pad(i + 1)}</span><h3 class="flow__label">${esc(st.label)}</h3>${
              st.text ? `<p class="t-small t-muted">${esc(st.text)}</p>` : ''
            }</li>`
          )
          .join('')}</ol>`;

    case 'split':
      return `${intro}
        <div class="split">${s.columns
          .map(
            (c) => `<div class="split__col" data-reveal="fade">
              <p class="t-meta t-signal">${esc(c.label)}</p>
              ${c.title ? `<h3 class="t-h3">${esc(c.title)}</h3>` : ''}
              <p>${esc(c.text)}</p>
              ${c.link ? `<a class="link-arrow t-meta" href="${esc(c.link.href)}">${esc(c.link.label)} ${icons.arrowUpRight}</a>` : ''}
            </div>`
          )
          .join('')}</div>`;

    case 'list': {
      const items = s.items.filter(show);
      return `${intro}
        <ul class="checklist" role="list" data-reveal="stagger">${items
          .map((it) => `<li><span class="checklist__mark" aria-hidden="true"></span>${esc(text(it))}</li>`)
          .join('')}</ul>`;
    }

    case 'endpoints':
      return `${intro}
        <div class="endpoints" role="table" aria-label="${esc(s.title)}">
          <div class="endpoints__row endpoints__row--head t-meta" role="row">
            <span role="columnheader">Route</span><span role="columnheader">Rôle</span><span role="columnheader">Description</span>
          </div>
          ${s.items
            .map(
              (e) => `<div class="endpoints__row" role="row" data-reveal="fade">
                <code class="endpoints__path" role="cell">${esc(e.path)}</code>
                <span class="endpoints__title" role="cell">${esc(e.title)}</span>
                <span class="endpoints__text" role="cell">${esc(e.text)}</span>
              </div>`
            )
            .join('')}
        </div>`;

    case 'anatomy':
      return `${intro}
        <figure class="anatomy" data-reveal="fade">
          ${playerSchematic()}
          <figcaption class="t-meta t-muted">Schéma fonctionnel du lecteur — pas une capture d’interface.</figcaption>
        </figure>
        <ol class="anatomy__list" role="list" data-reveal="stagger">${s.items
          .map((it, i) => `<li><span class="anatomy__num" aria-hidden="true">${i + 1}</span><div><h3 class="t-h4">${esc(it.label)}</h3><p class="t-small t-muted">${esc(it.text)}</p></div></li>`)
          .join('')}</ol>`;

    case 'states':
      return `${intro}
        <ul class="states" role="list" data-reveal="stagger">${s.items
          .map((it) => `<li class="states__item" data-tone="${esc(it.tone || 'neutral')}"><h3 class="t-h4">${esc(it.label)}</h3><p class="t-small">${esc(it.text)}</p></li>`)
          .join('')}</ul>`;

    case 'board':
      return `${intro}
        <div class="board">${s.columns
          .map((c) => {
            const items = c.items.filter(show);
            return `<section class="board__col" data-tone="${esc(c.tone)}" aria-label="${esc(c.label)}" data-reveal="fade">
              <h3 class="board__label t-meta">${esc(c.label)} <span>${pad(items.length)}</span></h3>
              ${
                items.length
                  ? `<ul role="list">${items.map((it) => `<li>${esc(text(it))}</li>`).join('')}</ul>`
                  : `<p class="board__empty t-small t-muted">${esc(c.empty || 'Rien à signaler pour le moment.')}</p>`
              }
            </section>`;
          })
          .join('')}</div>`;

    case 'journeys':
      return `${intro}
        <div class="journeys">${s.columns
          .map(
            (c) => `<div class="journey" data-reveal="fade">
              <h3 class="t-h3">${esc(c.label)}</h3>
              <ol role="list">${c.steps.map((st, i) => `<li><span class="t-index">${pad(i + 1)}</span>${esc(st)}</li>`).join('')}</ol>
            </div>`
          )
          .join('')}</div>`;

    case 'scope':
      return `${intro}
        <div class="scope">
          <div class="scope__col" data-reveal="fade"><h3 class="t-meta t-signal">Ce que c’est</h3><ul role="list">${s.is
            .map((x) => `<li><span aria-hidden="true">+</span>${esc(x)}</li>`)
            .join('')}</ul></div>
          <div class="scope__col scope__col--not" data-reveal="fade"><h3 class="t-meta t-muted">Ce que ce n’est pas</h3><ul role="list">${s.isnot
            .map((x) => `<li><span aria-hidden="true">−</span>${esc(x)}</li>`)
            .join('')}</ul></div>
        </div>`;

    default:
      return intro;
  }
}

/* Architecture diagram: layers → nodes, connected through buses */
function diagram(p) {
  const layers = p.architecture.layers;
  const W = 1000;
  const labelW = 150;
  const rowH = 118;
  const nodeH = 44;
  const gap = 14;
  const H = layers.length * rowH;
  let svg = '';
  const centers = [];

  layers.forEach((layer, li) => {
    const y = li * rowH + 30;
    const n = layer.nodes.length;
    const avail = W - labelW;
    const nodeW = Math.min(230, (avail - gap * (n - 1)) / n);
    const total = nodeW * n + gap * (n - 1);
    const x0 = labelW + (avail - total) / 2;
    svg += `<rect class="d-band" data-no-draw x="0" y="${y - 22}" width="${W}" height="${rowH - 16}"/>`;
    svg += `<text class="d-layer-label" x="0" y="${y + nodeH / 2 + 4}">${pad(li + 1)} ${esc(layer.name)}</text>`;
    const row = [];
    layer.nodes.forEach((name, ni) => {
      const x = x0 + ni * (nodeW + gap);
      row.push([x + nodeW / 2, y, y + nodeH]);
      svg += `<g class="d-node"><rect x="${x.toFixed(1)}" y="${y}" width="${nodeW.toFixed(1)}" height="${nodeH}" rx="2"/><text x="${(x + nodeW / 2).toFixed(1)}" y="${y + nodeH / 2 + 4}" text-anchor="middle">${esc(name)}</text></g>`;
    });
    centers.push(row);
  });

  let edges = '';
  for (let i = 0; i < centers.length - 1; i += 1) {
    const a = centers[i];
    const b = centers[i + 1];
    const busY = a[0][2] + (b[0][1] - a[0][2]) / 2;
    const xs = [...a, ...b].map((c) => c[0]);
    edges += `<path class="d-edge" d="M${Math.min(...xs).toFixed(1)} ${busY}H${Math.max(...xs).toFixed(1)}"/>`;
    a.forEach((c) => {
      edges += `<path class="d-edge" d="M${c[0].toFixed(1)} ${c[2]}V${busY}"/>`;
    });
    b.forEach((c) => {
      edges += `<path class="d-edge" d="M${c[0].toFixed(1)} ${busY}V${c[1]}"/>`;
    });
    edges += `<circle cx="${a[0][0].toFixed(1)}" cy="${busY}" r="3.5" fill="var(--accent)"/>`;
  }

  const description = layers.map((l) => `${l.name} : ${l.nodes.join(', ')}`).join(' ; ');
  return `
    <figure class="diagram-figure" data-reveal="fade">
      <div class="diagram" tabindex="0" role="region" aria-label="Diagramme d’architecture de ${esc(p.name)} (défilable)">
        <svg viewBox="-4 0 ${W + 8} ${H}" aria-hidden="true" focusable="false" data-draw>${edges}${svg}</svg>
      </div>
      <figcaption class="t-meta t-muted">Fig. 02 — Architecture en couches de ${esc(p.name)}.</figcaption>
      <p class="sr-only">Couches de l’architecture, de haut en bas : ${esc(description)}.</p>
    </figure>`;
}

function playerSchematic() {
  // Abstract functional schematic of the persistent player (numbered zones 1–8)
  const n = (x, y, i) =>
    `<g><circle cx="${x}" cy="${y}" r="11" fill="var(--accent)"/><text x="${x}" y="${y + 4}" text-anchor="middle" font-size="11" fill="#0b0b0c" font-family="JetBrains Mono, monospace">${i}</text></g>`;
  return `<svg class="anatomy__svg" viewBox="0 0 1000 220" aria-hidden="true" focusable="false">
    <rect x="1" y="60" width="998" height="120" fill="none" stroke="currentColor" stroke-opacity=".35"/>
    <rect x="30" y="88" width="64" height="64" fill="none" stroke="currentColor"/>
    <path d="M110 104h150M110 128h96" stroke="currentColor" stroke-width="2" stroke-opacity=".7"/>
    <path d="M330 104v32l-22-16zM306 104v32" fill="currentColor" stroke="currentColor" stroke-width="2"/>
    <circle cx="380" cy="120" r="26" fill="none" stroke="currentColor" stroke-width="2"/>
    <path d="M372 108v24l20-12z" fill="currentColor"/>
    <path d="M430 104v32l22-16zM454 104v32" fill="currentColor" stroke="currentColor" stroke-width="2"/>
    <path d="M500 120h240" stroke="currentColor" stroke-opacity=".35" stroke-width="2"/>
    <path d="M500 120h110" stroke="var(--accent)" stroke-width="2"/>
    <circle cx="610" cy="120" r="6" fill="var(--accent)"/>
    <path d="M780 112h10l12-10v36l-12-10h-10z" fill="none" stroke="currentColor" stroke-width="1.6"/>
    <path d="M818 120h60" stroke="currentColor" stroke-opacity=".35" stroke-width="2"/><path d="M818 120h38" stroke="currentColor" stroke-width="2"/>
    <path d="M920 104h44M920 120h44M920 136h30" stroke="currentColor" stroke-width="2"/>
    <path d="M20 200h960" stroke="currentColor" stroke-opacity=".35" stroke-dasharray="3 6"/>
    ${n(380, 40, 1)}${n(318, 40, 2)}${n(442, 40, 3)}${n(620, 40, 4)}${n(830, 40, 5)}${n(62, 40, 6)}${n(942, 40, 7)}${n(500, 208, 8)}
  </svg>`;
}

function gallery(p) {
  const real = (p.gallery || []).filter((g) => g && g.src);
  if (real.length) {
    return `<div class="gallery">${real
      .map(
        (g, i) => `<figure class="gallery__item" data-reveal="clip">
          <div class="gallery__frame"><img src="${esc(g.src)}" alt="${esc(g.alt || '')}" loading="lazy" decoding="async"${g.width ? ` width="${g.width}" height="${g.height}"` : ''}></div>
          <figcaption class="gallery__caption t-meta"><span>${esc(g.caption || '')}</span><span>${pad(i + 1)}</span></figcaption>
        </figure>`
      )
      .join('')}</div>`;
  }
  const plates = [
    { variant: 1, note: 'variation papier' },
    { variant: 2, note: 'variation encre' },
    { variant: 3, note: 'variation signal' },
  ];
  return `
    <p class="case-text prose t-muted" data-reveal="fade">Planches graphiques générées à partir du motif du projet. Elles illustrent le système ; ce ne sont pas des captures d’interface.</p>
    <div class="gallery">${plates
      .map(
        (pl, i) => `<figure class="gallery__item" data-reveal="clip">
          <div class="gallery__frame">${renderCover(p.cover.motif, { variant: pl.variant, label: p.name, index: p.index, width: 1200, height: 900 })}</div>
          <figcaption class="gallery__caption t-meta"><span>Planche ${pad(i + 2)} — ${esc(pl.note)}</span><span>${esc(p.cover.motif)}</span></figcaption>
        </figure>`
      )
      .join('')}</div>`;
}

/* ------------------------------------------------------------------------
 * Chapter navigation (active state + progress)
 * ---------------------------------------------------------------------- */

function initChapterNav() {
  const links = $$('[data-chapter]');
  const progress = $('[data-case-progress]');
  const sections = chapters.map((c) => document.getElementById(c.id)).filter(Boolean);
  if (!sections.length) return;

  const setActive = (id) => {
    links.forEach((l) => {
      if (l.dataset.chapter === id) l.setAttribute('aria-current', 'true');
      else l.removeAttribute('aria-current');
    });
    const i = chapters.findIndex((c) => c.id === id);
    if (progress) progress.style.transform = `scaleY(${(i + 1) / chapters.length})`;
  };
  setActive(sections[0].id);

  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) setActive(e.target.id);
      });
    },
    { rootMargin: '-35% 0px -60% 0px' }
  );
  sections.forEach((s) => io.observe(s));
}

/* ------------------------------------------------------------------------
 * SEO at runtime
 * ---------------------------------------------------------------------- */

function setMeta(attr, key, value) {
  let node = document.head.querySelector(`meta[${attr}="${key}"]`);
  if (!node) {
    node = document.createElement('meta');
    node.setAttribute(attr, key);
    document.head.appendChild(node);
  }
  node.setAttribute('content', value);
}

function updateMeta(p) {
  const base = settings.site.url.replace(/\/$/, '');
  const url = `${base}${projectUrl(p.slug)}`;
  const title = `${p.name} — ${p.kicker}${settings.seo.titleSuffix}`;
  const description = p.intro.length > 158 ? `${p.intro.slice(0, 155).trim()}…` : p.intro;
  document.title = title;
  setMeta('name', 'description', description);
  setMeta('property', 'og:title', title);
  setMeta('property', 'og:description', description);
  setMeta('property', 'og:url', url);
  setMeta('property', 'og:type', 'article');
  setMeta('property', 'og:image', `${base}/assets/images/interface/og-${p.slug}.png`);
  setMeta('name', 'twitter:title', title);
  setMeta('name', 'twitter:description', description);
  setMeta('name', 'twitter:image', `${base}/assets/images/interface/og-${p.slug}.png`);
  const canonical = document.head.querySelector('link[rel="canonical"]');
  if (canonical) canonical.href = url;

  const ld = document.createElement('script');
  ld.type = 'application/ld+json';
  ld.textContent = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'CreativeWork',
    name: p.name,
    headline: p.kicker,
    description: p.intro,
    url,
    inLanguage: settings.site.lang,
    keywords: visibleStack(p).join(', '),
    author: { '@type': 'Person', name: settings.identity.fullName, url: `${base}/` },
    ...(p.links?.length ? { sameAs: p.links.map((l) => l.url) } : {}),
  });
  document.head.appendChild(ld);
}
