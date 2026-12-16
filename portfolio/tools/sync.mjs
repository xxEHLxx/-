#!/usr/bin/env node
/**
 * tools/sync.mjs — propagates settings.js into the static files.
 * ------------------------------------------------------------------
 *  - rewrites the SEO block of every HTML page (between <!-- seo:start --> and <!-- seo:end -->)
 *  - regenerates sitemap.xml and robots.txt
 *
 * Usage: node tools/sync.mjs   (or `npm run sync`)
 * No dependency. Run it after editing settings.js (site.url, seo, identity, social).
 */
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { settings } from '../settings.js';
import { projects } from '../data/projects.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const base = settings.site.url.replace(/\/$/, '');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const sameAs = settings.social.filter((s) => s.url).map((s) => s.url);

const person = {
  '@type': 'Person',
  '@id': `${base}/#person`,
  name: settings.identity.fullName,
  url: `${base}/`,
  jobTitle: settings.identity.signatures[0],
  description: settings.identity.description,
  knowsAbout: ['Développement web', 'API', 'Systèmes backend', 'Automatisation', 'Interfaces', 'Infrastructure logicielle'],
  ...(sameAs.length ? { sameAs } : {}),
  ...(settings.contact.email ? { email: `mailto:${settings.contact.email}` } : {}),
};

const pages = [
  { file: 'index.html', key: 'home' },
  { file: 'pages/about.html', key: 'about' },
  { file: 'pages/projects.html', key: 'projects' },
  { file: 'pages/project.html', key: 'project' },
  { file: 'pages/experience.html', key: 'experience' },
  { file: 'pages/contact.html', key: 'contact' },
  { file: 'pages/lab.html', key: 'lab' },
  { file: '404.html', key: 'error' },
];

function jsonLd(key, url, title, description) {
  const website = { '@type': 'WebSite', '@id': `${base}/#website`, url: `${base}/`, name: settings.identity.fullName, inLanguage: settings.site.lang, publisher: { '@id': `${base}/#person` } };
  const page = (type, extra = {}) => ({ '@type': type, '@id': `${url}#webpage`, url, name: title, description, inLanguage: settings.site.lang, isPartOf: { '@id': `${base}/#website` }, ...extra });
  let graph;
  switch (key) {
    case 'home':
      graph = [website, person, page('WebPage', { about: { '@id': `${base}/#person` } })];
      break;
    case 'about':
      graph = [website, person, page('ProfilePage', { mainEntity: { '@id': `${base}/#person` } })];
      break;
    case 'projects':
      graph = [
        website,
        person,
        page('CollectionPage', {
          mainEntity: {
            '@type': 'ItemList',
            itemListElement: projects.map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: `${base}/pages/project.html?slug=${p.slug}`, name: p.name })),
          },
        }),
      ];
      break;
    case 'contact':
      graph = [website, person, page('ContactPage', { about: { '@id': `${base}/#person` } })];
      break;
    default:
      graph = [website, page('WebPage')];
  }
  return JSON.stringify({ '@context': 'https://schema.org', '@graph': graph });
}

function block(key) {
  const seo = settings.seo;
  const conf = key === 'error' ? { path: '/404.html', title: 'Page introuvable', description: 'Cette page n’existe pas ou a été déplacée.' } : seo.pages[key];
  const title = key === 'home' ? conf.title : `${conf.title}${seo.titleSuffix}`;
  const url = `${base}${conf.path}`;
  const image = `${base}${seo.ogImage}`;
  const lines = [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(conf.description)}">`,
    key === 'error' ? '<meta name="robots" content="noindex, follow">' : `<link rel="canonical" href="${esc(url)}">`,
    `<meta name="author" content="${esc(settings.identity.fullName)}">`,
    `<meta property="og:type" content="${key === 'home' || key === 'about' ? 'profile' : 'website'}">`,
    `<meta property="og:site_name" content="${esc(settings.identity.fullName)}">`,
    `<meta property="og:locale" content="${esc(settings.site.locale)}">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(conf.description)}">`,
    `<meta property="og:url" content="${esc(url)}">`,
    `<meta property="og:image" content="${esc(image)}">`,
    '<meta property="og:image:width" content="1200">',
    '<meta property="og:image:height" content="630">',
    `<meta property="og:image:alt" content="${esc(`${settings.identity.fullName} — ${settings.identity.statement}`)}">`,
    '<meta name="twitter:card" content="summary_large_image">',
    seo.twitterHandle ? `<meta name="twitter:site" content="${esc(seo.twitterHandle)}">` : '',
    `<meta name="twitter:title" content="${esc(title)}">`,
    `<meta name="twitter:description" content="${esc(conf.description)}">`,
    `<meta name="twitter:image" content="${esc(image)}">`,
    key === 'error' ? '' : `<script type="application/ld+json">${jsonLd(key, url, title, conf.description)}</script>`,
  ].filter(Boolean);
  return `<!-- seo:start -->\n    ${lines.join('\n    ')}\n    <!-- seo:end -->`;
}

let changed = 0;
for (const { file, key } of pages) {
  const full = path.join(ROOT, file);
  let html;
  try {
    html = await readFile(full, 'utf8');
  } catch {
    console.warn(`! ${file}: missing, skipped`);
    continue;
  }
  const next = html.replace(/<!-- seo:start -->[\s\S]*?<!-- seo:end -->/, block(key));
  if (!/<!-- seo:start -->/.test(html)) {
    console.warn(`! ${file}: no seo markers`);
    continue;
  }
  if (next !== html) {
    await writeFile(full, next);
    changed += 1;
  }
}

const today = new Date().toISOString().slice(0, 10);
const urls = [
  ['/', '1.0'],
  ['/pages/projects.html', '0.9'],
  ...projects.map((p) => [`/pages/project.html?slug=${p.slug}`, '0.8']),
  ['/pages/about.html', '0.7'],
  ['/pages/experience.html', '0.6'],
  ['/pages/lab.html', '0.5'],
  ['/pages/contact.html', '0.6'],
];
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(([p, prio]) => `  <url>\n    <loc>${esc(base + p).replace(/&amp;/g, '&amp;')}</loc>\n    <lastmod>${today}</lastmod>\n    <priority>${prio}</priority>\n  </url>`)
  .join('\n')}
</urlset>
`;
await writeFile(path.join(ROOT, 'sitemap.xml'), sitemap);

const robots = `# WARREN LIONEL® — robots.txt
User-agent: *
Allow: /
Disallow: /tools/

Sitemap: ${base}/sitemap.xml
`;
await writeFile(path.join(ROOT, 'robots.txt'), robots);

console.log(`✓ SEO blocks updated in ${changed} file(s) · sitemap.xml (${urls.length} URLs) · robots.txt — base ${base}`);
