import { site } from '../data/site.js';
import { projects } from '../data/projects.js';
import { icons, monogram } from '../components/icons.js';

export const esc = (s = '') =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Courbe de Lissajous (3:2) — signature graphique de l’introduction. */
function lissajous() {
  let d = '';
  const n = 360;
  for (let k = 0; k <= n; k++) {
    const t = (k / n) * Math.PI * 2;
    const x = 60 + 56 * Math.sin(3 * t + Math.PI / 2);
    const y = 60 + 56 * Math.sin(2 * t);
    d += `${k ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`;
  }
  return d;
}

/** Bouton/lien à texte roulant : deux copies du libellé glissent l’une sur l’autre. */
export const rollText = (label) =>
  `<span class="roll" data-roll><span class="roll__inner"><span class="roll__a">${label}</span><span class="roll__b" aria-hidden="true">${label}</span></span></span>`;

export const button = ({ href, label, icon = 'arrowRight', variant = 'solid', attrs = '' }) =>
  `<a class="btn btn--${variant}" href="${href}" ${attrs}>${rollText(label)}<span class="btn__icon">${icons[icon]()}</span></a>`;

function header(current) {
  const links = site.nav
    .map(
      (l) => `<li><a class="nav__link${current === l.href ? ' is-active' : ''}" href="${l.href}"${current === l.href ? ' aria-current="page"' : ''}><span class="nav__idx">${l.index}</span>${rollText(l.label)}</a></li>`,
    )
    .join('');
  const menuLinks = site.nav
    .map(
      (l, i) => `<li class="menu__item"><a class="menu__link${current === l.href ? ' is-active' : ''}" href="${l.href}"${current === l.href ? ' aria-current="page"' : ''}><span class="menu__idx mono">${l.index}</span><span class="menu__label">${l.label}</span>${icons.arrowUpRight('menu__arrow')}</a></li>`,
    )
    .join('');
  return `
<header class="site-header" data-header>
  <a class="brand" href="/" aria-label="${site.name} — accueil">${monogram()}<span class="brand__name"><span>${site.firstName}</span> <span>${site.lastName}</span></span></a>
  <nav class="nav" aria-label="Navigation principale"><ul>${links}</ul></nav>
  <p class="header__meta mono"><span class="header__dot" aria-hidden="true"></span>${site.city}, FR <time class="header__clock" data-clock></time></p>
  <button class="menu-toggle" type="button" aria-expanded="false" aria-controls="menu" data-menu-toggle>
    <span class="menu-toggle__label"><span class="menu-toggle__open">Menu</span><span class="menu-toggle__close" aria-hidden="true">Fermer</span></span>
    <span class="menu-toggle__lines" aria-hidden="true"><i></i><i></i></span>
  </button>
</header>
<div class="menu" id="menu" data-menu aria-label="Menu" role="dialog" aria-modal="true" hidden>
  <div class="menu__bg" aria-hidden="true"></div>
  <nav class="menu__inner" aria-label="Navigation mobile">
    <ul class="menu__list">${menuLinks}</ul>
    <div class="menu__foot">
      <a class="menu__mail" href="mailto:${site.email}">${site.email}</a>
      <p class="mono">${site.city}, ${site.country} — ${site.coords.lat}, ${site.coords.lon}</p>
    </div>
  </nav>
</div>`;
}

function footer(hideCta = false) {
  const nav = site.nav.map((l) => `<li><a class="link" href="${l.href}">${l.label}</a></li>`).join('');
  const proj = projects.map((p) => `<li><a class="link" href="/projets/${p.slug}">${p.title}</a></li>`).join('');
  const year = new Date().getFullYear();
  return `
<footer class="site-footer" data-footer>
  ${hideCta ? '' : `<div class="footer__cta wrap">
    <p class="label mono" data-reveal>Contact</p>
    <h2 class="footer__title" data-split>Une idée, une question&#8239;? <em>Écrire à Exaucé.</em></h2>
    <div class="footer__actions" data-reveal>
      <a class="footer__mail" href="mailto:${site.email}" data-cursor="Écrire"><span class="footer__mail-text">${site.email}</span>${icons.arrowUpRight()}</a>
      <button class="btn btn--ghost" type="button" data-copy="${site.email}">${rollText("Copier l’adresse")}<span class="btn__icon">${icons.copy()}</span></button>
    </div>
  </div>`}
  <div class="footer__grid wrap">
    <div class="footer__col"><p class="label mono">Navigation</p><ul>${nav}</ul></div>
    <div class="footer__col"><p class="label mono">Projets</p><ul>${proj}</ul></div>
    <div class="footer__col"><p class="label mono">Coordonnées</p>
      <ul>
        <li><a class="link" href="mailto:${site.email}">${site.email}</a></li>
        <li>${site.city}, ${site.country}</li>
        <li>${site.studies} — ${site.university}</li>
      </ul>
      <p class="footer__note">Aucun réseau social&#8239;: l’e-mail est le seul canal de contact.</p>
    </div>
    <div class="footer__col"><p class="label mono">Colophon</p>
      <p class="footer__note">Site écrit en HTML, CSS et JavaScript natifs. Animations&#8239;: GSAP et Lenis. Caractères&#8239;: Archivo, Instrument Serif, JetBrains Mono. Les visuels de projets sont des compositions originales, non des captures.</p>
    </div>
  </div>
  <div class="footer__bottom wrap mono">
    <p>© ${year} ${site.name}</p>
    <p class="footer__coords">${site.coords.lat} · ${site.coords.lon}</p>
    <button class="footer__top" type="button" data-to-top>${rollText('Haut de page')}${icons.arrowUp()}</button>
  </div>
  <div class="footer__wordmark" aria-hidden="true"><span>${site.firstName}</span><em>${site.lastName}</em></div>
</footer>`;
}

function intro() {
  const letters = (w) => [...w].map((c) => `<span class="intro__char">${c}</span>`).join('');
  return `
<div class="intro" data-intro aria-hidden="true">
  <div class="intro__row mono"><span>Portfolio — ${new Date().getFullYear()}</span><span>${site.city} · ${site.coords.lat}</span></div>
  <div class="intro__center">
    <svg class="intro__curve" viewBox="0 0 120 120" width="120" height="120" focusable="false"><path d="${lissajous()}" pathLength="1" fill="none" stroke="currentColor" stroke-width=".8"/></svg>
    <p class="intro__name"><span class="intro__line"><span class="intro__word">${letters(site.firstName)}</span></span><span class="intro__line"><em class="intro__word">${letters(site.lastName)}</em></span></p>
  </div>
  <div class="intro__row mono"><span>Sciences · Code · Automatisation</span><span class="intro__count" data-intro-count>000</span></div>
  <div class="intro__bar"><span data-intro-bar></span></div>
</div>`;
}

/**
 * Gabarit de page complet.
 * @param {object} o
 * @param {string} o.id           identifiant de page (classe body)
 * @param {string} o.path         chemin public propre (/, /projets/sillon…)
 * @param {string} o.title        titre <title>
 * @param {string} o.description  meta description
 * @param {string} o.body         contenu du <main>
 * @param {string} [o.navPath]    entrée de navigation active
 * @param {string} [o.ogImage]    image de partage (chemin absolu)
 * @param {object[]} [o.jsonLd]   données structurées
 * @param {string} [o.style]      variables CSS de page (couleur projet…)
 * @param {boolean} [o.noindex]
 * @param {string} o.baseUrl
 * @param {string} o.version      suffixe de cache des CSS/JS
 */
export function layout(o) {
  const url = o.baseUrl + (o.path === '/' ? '/' : o.path);
  const og = o.baseUrl + (o.ogImage || '/assets/img/og/og-default.jpg');
  const v = o.version;
  const ld = (o.jsonLd || []).map((j) => `<script type="application/ld+json">${JSON.stringify(j)}</script>`).join('\n');
  return `<!doctype html>
<html lang="${site.lang}" class="no-js">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(o.title)}</title>
<meta name="description" content="${esc(o.description)}">
${o.noindex ? '<meta name="robots" content="noindex, follow">' : `<link rel="canonical" href="${url}">\n<meta name="robots" content="index, follow, max-image-preview:large">`}
<meta name="author" content="${site.name}">
<meta name="theme-color" content="#060708">
<meta name="color-scheme" content="dark">
<meta name="format-detection" content="telephone=no">
<meta property="og:type" content="${o.ogType || 'website'}">
<meta property="og:locale" content="${site.locale}">
<meta property="og:site_name" content="${site.name}">
<meta property="og:title" content="${esc(o.title)}">
<meta property="og:description" content="${esc(o.description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${og}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(o.ogAlt || `${site.name} — ${site.tagline}`)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(o.title)}">
<meta name="twitter:description" content="${esc(o.description)}">
<meta name="twitter:image" content="${og}">
<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<link rel="preload" href="/assets/fonts/archivo-wdth.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/assets/fonts/instrument-serif-italic.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assets/css/main.css?v=${v}">
<script>
(function(d){var h=d.documentElement;h.classList.remove('no-js');h.classList.add('js');
try{var rm=matchMedia('(prefers-reduced-motion: reduce)').matches;if(rm)h.classList.add('reduced-motion');
if(!rm&&!sessionStorage.getItem('eh:intro')&&d.querySelector)h.classList.add('is-intro');
if(sessionStorage.getItem('eh:nav'))h.classList.add('is-arriving');}catch(e){}
setTimeout(function(){if(!h.classList.contains('is-ready'))h.classList.add('is-fallback')},4500);})(document);
</script>
<script defer src="/assets/vendor/gsap-3.15.1.min.js"></script>
<script defer src="/assets/vendor/scrolltrigger-3.15.1.min.js"></script>
<script defer src="/assets/vendor/lenis-1.3.30.min.js"></script>
<script type="module" src="/assets/js/main.js?v=${v}"></script>
${ld}
</head>
<body class="page page--${o.id}" data-page="${o.id}"${o.style ? ` style="${o.style}"` : ''}>
<a class="skip-link" href="#contenu">Aller au contenu</a>
${intro()}
<div class="curtain" data-curtain aria-hidden="true"><div class="curtain__panel"></div><div class="curtain__mark">${monogram()}</div></div>
<div class="grain" aria-hidden="true"></div>
<div class="guides" aria-hidden="true"><span></span><span></span><span></span><span></span><span></span></div>
<div class="progress" aria-hidden="true"><span data-progress></span></div>
${header(o.navPath)}
<main id="contenu" class="main" tabindex="-1">
${o.body}
</main>
${footer(o.hideFooterCta)}
<div class="cursor is-hidden" data-cursor-el aria-hidden="true"><span class="cursor__dot"></span><span class="cursor__ring"><span class="cursor__label" data-cursor-label></span></span></div>
<div class="toast mono" data-toast role="status" aria-live="polite"></div>
</body>
</html>`;
}
