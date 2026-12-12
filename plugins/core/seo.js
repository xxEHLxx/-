'use strict';

/**
 * Référencement et partage : métadonnées des pages publiques (agents compris) injectées côté serveur,
 * avatars SVG mis en cache, plan du site et robots. Aucune donnée privée d'un agent n'est exposée
 * (ni consignes, ni configuration).
 */
const fs = require('fs');
const settings = require('../../settings');
const db = require('./db');
const { TTLCache, isUuid, log } = require('./util');
const { renderAvatar, normalize, hash } = require('../../public/js/avatar.js');

const BASE = String((settings.server && settings.server.publicBaseUrl) || '').replace(/\/+$/, '');
const svgCache = new TTLCache(6 * 3600000, 600);
const pageCache = new TTLCache(60000, 300);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const PRIVATE = /^\/(tableau-de-bord|mes-agents|whatsapp|connaissances|activite|ia|parametres|admin|atelier|espace|auth)(\/|$)/;
const DEFAULT = {
    title: 'KEWA — Des agents IA qui ont un nom, un visage et un métier',
    description: 'KEWA, plateforme gabonaise d’agents IA : découvrez, adoptez et configurez des agents intelligents qui travaillent pour vous sur WhatsApp.'
};
const ROUTES = {
    '/': DEFAULT,
    '/marketplace': { title: 'Marketplace des agents IA — KEWA', description: 'Découvrez les agents IA de KEWA : vente, service client, rendez-vous, groupes WhatsApp. Chacun avec son identité, ses compétences et ses limites.' },
    '/connexion': { title: 'Connexion — KEWA', description: 'Connectez-vous à votre espace KEWA.' },
    '/inscription': { title: 'Créer un compte — KEWA', description: 'Rejoignez KEWA et adoptez vos premiers agents IA.' },
    '/confidentialite': { title: 'Confidentialité — KEWA', description: 'Données traitées par KEWA, finalités et durées de conservation.' },
    '/conditions': { title: 'Conditions d’utilisation — KEWA', description: 'Règles d’utilisation de la plateforme KEWA.' }
};

let tpl = null, tplMtime = 0;
function template(file) {
    const st = fs.statSync(file);
    if (!tpl || st.mtimeMs !== tplMtime) { tpl = fs.readFileSync(file, 'utf8'); tplMtime = st.mtimeMs; }
    return tpl;
}
function headFor({ title, description, url, image, type = 'website', robots, jsonLd }) {
    const img = image || `${BASE}/brand/og.jpg`;
    return [
        `<title>${esc(title)}</title>`,
        `<meta name="description" content="${esc(description)}">`,
        robots ? `<meta name="robots" content="${robots}">` : '',
        url ? `<link rel="canonical" href="${esc(url)}">` : '',
        `<meta property="og:site_name" content="KEWA">`, `<meta property="og:type" content="${type}">`, `<meta property="og:title" content="${esc(title)}">`,
        `<meta property="og:description" content="${esc(description)}">`, url ? `<meta property="og:url" content="${esc(url)}">` : '',
        `<meta property="og:image" content="${esc(img)}">`, `<meta property="og:image:width" content="1200">`, `<meta property="og:image:height" content="630">`,
        `<meta property="og:locale" content="fr_FR">`, `<meta name="twitter:card" content="summary_large_image">`,
        jsonLd ? `<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>` : ''
    ].filter(Boolean).join('\n    ');
}

async function agentMeta(slug) {
    return pageCache.wrap(`agent:${slug}`, async () => {
        const a = await db.run(db.from('agents').select('id,slug,name,tagline,description,persona,avatar,rating_avg,rating_count,publication_status,visibility,updated_at').eq('slug', slug).maybeSingle(), 'seo.agent');
        if (!a || a.publication_status !== 'published' || a.visibility !== 'public') return null;
        const p = a.persona || {};
        const v = a.avatar && a.avatar.seed ? hash(JSON.stringify(normalize(a.avatar))).toString(36) : null;
        const url = `${BASE}/agents/${a.slug}`;
        const title = `${a.name}${p.specialty ? ` — ${p.specialty}` : ''} | Agent IA KEWA`;
        const description = String(a.tagline || a.description || '').slice(0, 200);
        const jsonLd = {
            '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: `${a.name} — agent IA KEWA`, applicationCategory: 'BusinessApplication',
            operatingSystem: 'WhatsApp', description: String(a.description || '').slice(0, 500), url, ...(v ? { image: `${BASE}/media/avatars/${a.id}.svg?v=${v}` } : {}),
            ...(a.rating_count > 0 ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: Number(a.rating_avg), ratingCount: a.rating_count } } : {}),
            publisher: { '@type': 'Organization', name: 'KEWA' }
        };
        const body = `<article><h1>${esc(a.name)}</h1>${p.role ? `<p>${esc(p.role)}</p>` : ''}<p>${esc(a.description || '')}</p>${(p.skills || []).length ? `<ul>${p.skills.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}</article>`;
        return { head: headFor({ title, description, url, type: 'profile', jsonLd }), body };
    });
}

async function page(req, file) {
    let html = template(file);
    const p = req.path.replace(/\/+$/, '') || '/';
    let head, body = '';
    const m = p.match(/^\/agents\/([a-z0-9-]{1,80})$/);
    if (m) {
        const meta = await agentMeta(m[1]).catch((e) => { log.warn('SEO agent :', e.message); return null; });
        if (meta) { head = meta.head; body = meta.body; }
    }
    if (!head) {
        const r = ROUTES[p] || DEFAULT;
        head = headFor({ ...r, url: ROUTES[p] ? `${BASE}${p === '/' ? '' : p}` : null, robots: PRIVATE.test(p) || !ROUTES[p] ? 'noindex' : null });
    }
    html = html.replace(/<!--SEO-->[\s\S]*?<!--\/SEO-->/, `<!--SEO-->\n    ${head}\n    <!--/SEO-->`);
    if (body) html = html.replace('<!--SEO_BODY-->', body);
    return html;
}

async function avatar(req, res, next) {
    const id = req.params.id;
    if (!isUuid(id)) return next();
    try {
        let hit = svgCache.get(id);
        if (!hit || (req.query.v && req.query.v !== hit.v)) {
            const a = await db.run(db.from('agents').select('id,name,avatar').eq('id', id).maybeSingle(), 'seo.avatar');
            if (!a || !a.avatar || !a.avatar.seed) return res.status(404).send('Introuvable.');
            const spec = normalize(a.avatar);
            hit = { v: hash(JSON.stringify(spec)).toString(36), svg: renderAvatar(spec, { uid: `a${id.slice(0, 8)}`, title: a.name }) };
            svgCache.set(id, hit);
        }
        const fresh = req.query.v === hit.v;
        res.set({ 'Content-Type': 'image/svg+xml; charset=utf-8', ETag: `"${hit.v}"`, 'Cache-Control': fresh ? 'public, max-age=31536000, immutable' : 'public, max-age=300', 'X-Content-Type-Options': 'nosniff' });
        if (req.headers['if-none-match'] === `"${hit.v}"`) return res.status(304).end();
        res.send(hit.svg);
    } catch (e) { next(e); }
}
// /agents/<ancien-slug> -> /agents/<slug actuel> (agents renommés au format « KEWA + mot »).
async function canonicalAgentPath(path) {
    const m = String(path).replace(/\/+$/, '').match(/^\/agents\/([a-z0-9-]{1,80})$/);
    if (!m) return null;
    const a = await require('../marketplace/catalog').getBySlug(m[1]).catch(() => null);
    return a && a.slug && a.slug !== m[1] ? `/agents/${a.slug}` : null;
}
const invalidateAvatar = (id) => { svgCache.delete(id); pageCache.clear(); };

async function sitemap(_req, res, next) {
    try {
        const rows = (await db.run(db.from('agents').select('slug,updated_at').eq('publication_status', 'published').eq('visibility', 'public').limit(5000), 'seo.sitemap')) || [];
        const urls = ['/', '/marketplace', '/confidentialite', '/conditions'].map((u) => `<url><loc>${esc(BASE + (u === '/' ? '/' : u))}</loc></url>`)
            .concat(rows.map((a) => `<url><loc>${esc(`${BASE}/agents/${a.slug}`)}</loc><lastmod>${new Date(a.updated_at).toISOString().slice(0, 10)}</lastmod></url>`));
        res.type('application/xml').set('Cache-Control', 'public, max-age=3600').send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('')}</urlset>`);
    } catch (e) { next(e); }
}
function robots(_req, res) {
    res.type('text/plain').set('Cache-Control', 'public, max-age=86400').send(['User-agent: *', 'Allow: /', 'Disallow: /api/', 'Disallow: /auth/', ...['/tableau-de-bord', '/mes-agents', '/whatsapp', '/connaissances', '/activite', '/ia', '/parametres', '/admin', '/atelier', '/espace'].map((p) => `Disallow: ${p}`), BASE ? `Sitemap: ${BASE}/sitemap.xml` : ''].filter(Boolean).join('\n'));
}

module.exports = { page, avatar, sitemap, robots, invalidateAvatar, canonicalAgentPath };
