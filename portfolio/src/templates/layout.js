import { site } from '../data/site.js';

export const esc = (s = '') =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const currentAttr = (current, href) => (current === href ? ' aria-current="page"' : '');

function header(current) {
  const links = site.nav
    .map((l) => `<li><a class="nav__link" href="${l.href}"${currentAttr(current, l.href)}>${l.label}</a></li>`)
    .join('');
  const menuLinks = site.nav
    .map((l) => `<li><a class="menu__link" href="${l.href}"${currentAttr(current, l.href)}>${l.label}</a></li>`)
    .join('');
  return `
<header class="site-header" data-header>
  <div class="site-header__in wrap">
    <a class="brand" href="/"${currentAttr(current, '/')}>${site.name}</a>
    <nav class="nav" aria-label="Navigation principale"><ul>${links}</ul></nav>
    <button class="menu-toggle" type="button" aria-expanded="false" aria-controls="menu" data-menu-toggle>Menu</button>
  </div>
</header>
<div class="menu" id="menu" data-menu role="dialog" aria-modal="true" aria-label="Menu" hidden>
  <div class="menu__in wrap">
    <div class="menu__top">
      <a class="brand" href="/">${site.name}</a>
      <button class="menu-close" type="button" data-menu-close>Fermer</button>
    </div>
    <nav aria-label="Navigation mobile"><ul class="menu__list">${menuLinks}</ul></nav>
    <p class="menu__mail"><a href="mailto:${site.email}">${site.email}</a></p>
  </div>
</div>`;
}

function footer(hideCta = false) {
  const year = new Date().getFullYear();
  const nav = site.nav.map((l) => `<li><a href="${l.href}">${l.label}</a></li>`).join('');
  return `
<footer class="site-footer">
  <div class="wrap">
    ${hideCta ? '' : `<p class="footer__cta" data-reveal>Une question, un projet, un stage&#8239;? <a href="mailto:${site.email}">${site.email}</a></p>`}
    <div class="footer__row">
      <p>© ${year} ${site.name}, ${site.city}</p>
      <ul class="footer__nav">${nav}</ul>
      <p>Écrit en HTML, CSS et JavaScript, sans framework. Pas de réseaux sociaux.</p>
    </div>
  </div>
</footer>`;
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
 * @param {boolean} [o.noindex]
 * @param {boolean} [o.hideFooterCta]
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
<meta name="theme-color" content="#ffffff">
<meta name="color-scheme" content="light">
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
<link rel="preload" href="/assets/fonts/newsreader-italic.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/assets/fonts/courier-prime.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assets/css/main.css?v=${v}">
<script>
(function(h){h.classList.remove('no-js');h.classList.add('js');
try{if(matchMedia('(prefers-reduced-motion: reduce)').matches)h.classList.add('reduced-motion');}catch(e){}
setTimeout(function(){if(!h.classList.contains('is-ready'))h.classList.add('is-fallback')},3000);})(document.documentElement);
</script>
<script defer src="/assets/vendor/gsap-3.15.1.min.js"></script>
<script defer src="/assets/vendor/scrolltrigger-3.15.1.min.js"></script>
<script defer src="/assets/vendor/lenis-1.3.30.min.js"></script>
<script type="module" src="/assets/js/main.js?v=${v}"></script>
${ld}
</head>
<body class="page page--${o.id}" data-page="${o.id}">
<a class="skip-link" href="#contenu">Aller au contenu</a>
<div class="margin-line" aria-hidden="true"></div>
${header(o.navPath)}
<main id="contenu" class="main" tabindex="-1">
${o.body}
</main>
${footer(o.hideFooterCta)}
<div class="toast" data-toast role="status" aria-live="polite"></div>
</body>
</html>`;
}
