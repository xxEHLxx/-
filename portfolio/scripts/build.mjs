/**
 * Génère le site statique dans dist/.
 * Aucune dépendance : Node.js ≥ 18 suffit.
 *
 *   node scripts/build.mjs
 */
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, readdir, rm, writeFile, stat } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { site } from '../src/data/site.js';
import { layout } from '../src/templates/layout.js';
import { varsToStyle } from '../src/components/visuals.js';
import home from '../src/pages/home.js';
import about from '../src/pages/about.js';
import projectsPage from '../src/pages/projects.js';
import { projectPages } from '../src/pages/project.js';
import skills from '../src/pages/skills.js';
import contact from '../src/pages/contact.js';
import explorer from '../src/pages/explorer.js';
import notFound from '../src/pages/not-found.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pub = join(root, 'public');
const out = join(root, 'dist');

const resolveBaseUrl = () => {
  const raw = process.env.SITE_URL || process.env.VERCEL_PROJECT_PRODUCTION_URL || site.fallbackUrl;
  const withProto = /^https?:\/\//.test(raw) ? raw : `https://${raw}`;
  return withProto.replace(/\/+$/, '');
};

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = await Promise.all(
    entries.map((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)])),
  );
  return files.flat();
}

async function versionHash() {
  const files = (await walk(join(pub, 'assets'))).filter((f) => /\.(css|js)$/.test(f) && !f.includes('vendor'));
  const h = createHash('sha256');
  for (const f of files.sort()) h.update(await readFile(f));
  return h.digest('hex').slice(0, 10);
}

const fileFor = (page) => page.file || (page.path === '/' ? 'index.html' : `${page.path.slice(1)}.html`);

async function build() {
  const t0 = Date.now();
  const baseUrl = resolveBaseUrl();
  const version = await versionHash();

  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  await cp(pub, out, { recursive: true });

  const personLd = {
    '@context': 'https://schema.org',
    '@type': 'Person',
    name: site.name,
    givenName: site.firstName,
    familyName: site.lastName,
    email: `mailto:${site.email}`,
    url: `${baseUrl}/`,
    address: { '@type': 'PostalAddress', addressLocality: site.city, addressCountry: 'FR' },
    affiliation: { '@type': 'CollegeOrUniversity', name: site.university },
    sameAs: site.socials.map((s) => s.url),
    knowsAbout: ['Mathématiques', 'Physique', 'C', 'C++', 'Python', 'JavaScript', 'HTML', 'CSS', 'Bots WhatsApp', 'Bots Telegram', 'Automatisation', 'Intelligence artificielle'],
  };
  const websiteLd = { '@context': 'https://schema.org', '@type': 'WebSite', name: site.name, url: `${baseUrl}/`, inLanguage: 'fr-FR' };

  const pages = [home, about, projectsPage, ...projectPages, skills, contact, explorer, notFound];

  for (const page of pages) {
    let jsonLd = page.id === 'home' ? [personLd, websiteLd] : [];
    if (page.project) {
      jsonLd = [
        {
          '@context': 'https://schema.org',
          '@type': 'CreativeWork',
          name: page.project.title,
          description: page.project.summary,
          url: `${baseUrl}${page.path}`,
          creator: { '@type': 'Person', name: site.name },
          ...(page.project.url ? { sameAs: page.project.url } : {}),
          inLanguage: 'fr-FR',
        },
        {
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Accueil', item: `${baseUrl}/` },
            { '@type': 'ListItem', position: 2, name: 'Projets', item: `${baseUrl}/projets` },
            { '@type': 'ListItem', position: 3, name: page.project.title, item: `${baseUrl}${page.path}` },
          ],
        },
      ];
    }
    const html = varsToStyle(
      layout({ ...page, body: page.render(), baseUrl, version, jsonLd }),
    );
    const target = join(out, fileFor(page));
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, html);
  }

  // sitemap.xml & robots.txt
  const today = new Date().toISOString().slice(0, 10);
  const indexable = pages.filter((p) => !p.noindex);
  const priority = (p) => (p.path === '/' ? '1.0' : p.project ? '0.7' : '0.8');
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${indexable.map((p) => `  <url><loc>${baseUrl}${p.path === '/' ? '/' : p.path}</loc><lastmod>${today}</lastmod><priority>${priority(p)}</priority></url>`).join('\n')}
</urlset>
`;
  await writeFile(join(out, 'sitemap.xml'), sitemap);
  await writeFile(join(out, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${baseUrl}/sitemap.xml\n`);

  // Vérification des liens internes : toute cible doit exister dans dist/.
  const routes = new Set(pages.map((p) => p.path));
  const htmlFiles = (await walk(out)).filter((f) => f.endsWith('.html'));
  const broken = [];
  for (const f of htmlFiles) {
    const src = await readFile(f, 'utf8');
    for (const [, href] of src.matchAll(/\s(?:href|src)="([^"]+)"/g)) {
      if (!href.startsWith('/') || href.startsWith('//')) continue;
      const clean = href.split(/[?#]/)[0];
      if (routes.has(clean)) continue;
      try {
        await stat(join(out, clean));
      } catch {
        broken.push(`${relative(out, f)} → ${href}`);
      }
    }
  }
  if (broken.length) {
    console.error('Liens internes cassés :\n' + broken.join('\n'));
    process.exit(1);
  }

  console.log(`✓ ${pages.length} pages générées dans dist/ (${Date.now() - t0} ms) — base ${baseUrl}, v=${version}`);
}

build().catch((err) => {
  console.error(err);
  process.exit(1);
});
