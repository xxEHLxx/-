import { h, icon } from '/assets/js/dom.js';
import { get, qs } from '/assets/js/api.js';
import { state } from '/assets/js/state.js';
import { videoCard, channelCard, pagedGrid } from '/components/video-card.js';
import { section, categoryIcon } from './_common.js';

const row = (videos, opts) => h('div.video-row', videos.map((v) => videoCard(v, opts?.(v))));

export default async function home() {
  const data = await get('/api/home');
  const node = h('div');
  const cats = data.categories || [];
  let more = null;

  node.append(h('nav.chips', { 'aria-label': 'Catégories', style: { marginBottom: '24px' } },
    h('a.chip.active', { href: '/', 'aria-current': 'page' }, 'Tout'),
    h('a.chip', { href: '/trending' }, icon('trend', 'i-sm'), 'Tendances'),
    ...cats.map((c) => h('a.chip', { href: `/category/${c.slug}` }, c.name))));

  if (!data.recommended.length && !data.latest.length && !data.trending.length) {
    node.append(h('section.hero-empty',
      h('div',
        h('h1', `Bienvenue sur ${state.config.brand.name}`),
        h('p.muted', { style: { fontSize: '1.05rem', marginBottom: '20px' } },
          'Une plateforme vidéo indépendante, entièrement gratuite et sans publicité. Aucune vidéo publique n’est encore disponible : la première peut être la vôtre.'),
        h('div.row-wrap',
          h('a.btn.btn-gradient.btn-lg', { href: state.user ? '/upload' : '/signup?next=/upload' }, icon('upload'), 'Publier une vidéo'),
          h('a.btn.btn-outline.btn-lg', { href: '/help' }, 'Comment ça marche'))),
      h('img.wave-art', { src: '/assets/images/logo.svg', alt: '' })));
  }

  if (data.continueWatching?.length) node.append(section('Reprendre la lecture', row(data.continueWatching, (v) => ({ progress: v.position })), { href: '/history' }));
  if (data.subscriptions?.length) node.append(section('Nouveautés de vos abonnements', row(data.subscriptions), { href: '/subscriptions' }));

  const reco = data.recommended || [];
  if (reco.length) node.append(section(state.user ? 'Pour vous' : 'À découvrir', h('div.video-grid', reco.slice(0, 12).map((v) => videoCard(v)))));
  if (data.trending.length) node.append(section('Tendances', row(data.trending), { href: '/trending' }));
  if (data.channels?.length) node.append(section('Créateurs à découvrir', h('div.channel-grid', data.channels.map(channelCard))));
  if (data.latest.length) node.append(section('Dernières publications', row(data.latest)));
  if (cats.length) {
    node.append(section('Explorer par catégorie',
      h('div.category-tiles', cats.map((c) => h('a.category-tile', { href: `/category/${c.slug}` }, h('span.ico', icon(categoryIcon(c))), h('span', c.name)))),
      { href: '/categories' }));
  }
  if (reco.length) {
    // Suite des recommandations (même graine : pas de doublon d'une page à l'autre).
    const seen = new Set(reco.slice(0, 12).map((v) => v.id));
    let serverOffset = 12;
    more = pagedGrid({
      pageSize: 24,
      fetchPage: async (_offset, limit) => {
        const r = await get(`/api/feed/recommended${qs({ offset: serverOffset, limit, seed: data.seed })}`);
        serverOffset += r.videos.length;
        const videos = r.videos.filter((v) => !seen.has(v.id));
        videos.forEach((v) => seen.add(v.id));
        return { videos, hasMore: r.hasMore };
      },
      empty: () => h('p.muted.small', 'Vous avez tout vu pour le moment.'),
    });
    node.append(section('Encore plus de vidéos', more));
  }
  return { title: null, node, destroy: () => more?.destroy() };
}
