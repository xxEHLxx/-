import { h, icon, fmtAgo } from '/assets/js/dom.js';
import { get } from '/assets/js/api.js';
import { modal } from '/assets/js/ui.js';
import { navigate } from '/assets/js/router.js';
import { createForm } from '/components/playlist-picker.js';
import { pageHead, emptyState } from './_common.js';

const VIS = { private: ['lock', 'Privée'], unlisted: ['link', 'Non répertoriée'], public: ['globe', 'Publique'] };

export function playlistCard(p) {
  return h('article.card',
    h('a.thumb', { href: `/playlist/${p.id}`, 'aria-hidden': 'true', tabindex: '-1' },
      p.thumbnail?.small || p.thumbnail?.large ? h('img', { src: p.thumbnail.small || p.thumbnail.large, alt: '', loading: 'lazy' }) : h('span.thumb-empty', icon('playlist', 'i-lg')),
      h('span.duration', icon('playlist', 'i-sm'), ` ${p.itemCount} vidéo${p.itemCount > 1 ? 's' : ''}`)),
    h('div.card-body', h('div.card-text',
      h('h3.card-title.clamp-2', h('a', { href: `/playlist/${p.id}` }, p.title)),
      h('div.card-meta',
        p.owner?.name ? h('div', p.owner.name) : null,
        p.visibility ? h('div', icon(VIS[p.visibility][0], 'i-sm'), ` ${VIS[p.visibility][1]}`, p.updatedAt ? ` · mise à jour ${fmtAgo(p.updatedAt)}` : '') : null))));
}

export default async function playlists() {
  const { playlists: list } = await get('/api/me/playlists');
  const newBtn = h('button.btn.btn-primary', { type: 'button', onclick: () => {
    const m = modal({ title: 'Nouvelle playlist', content: createForm(null, (pl) => { m.close(); navigate(`/playlist/${pl.id}`); }) });
  } }, icon('plus', 'i-sm'), 'Nouvelle playlist');
  const node = h('div', pageHead('Mes playlists', newBtn),
    h('div.row-wrap', { style: { marginBottom: '20px' } }, h('a.btn.btn-outline.btn-sm', { href: '/watch-later' }, icon('clock', 'i-sm'), 'À regarder plus tard')),
    list.length ? h('div.video-grid', list.map(playlistCard))
      : emptyState({ icon: 'playlist', title: 'Aucune playlist', text: 'Regroupez vos vidéos préférées dans des playlists privées, non répertoriées ou publiques.' }));
  return { title: 'Playlists', node };
}
