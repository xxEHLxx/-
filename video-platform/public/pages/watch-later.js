import { h, icon } from '/assets/js/dom.js';
import { get, del } from '/assets/js/api.js';
import { pagedGrid, listCard } from '/components/video-card.js';
import { toast, toastError } from '/assets/js/ui.js';
import { pageHead, emptyState } from './_common.js';

export default async function watchLater() {
  const grid = pagedGrid({
    layout: 'list',
    fetchPage: (offset, limit) => get(`/api/me/watch-later?offset=${offset}&limit=${limit}`),
    renderItem: (it) => {
      const card = listCard(it.video, {
        compact: false,
        menuExtra: [{ label: 'Retirer de « À regarder plus tard »', icon: 'trash', onClick: async () => {
          try { await del(`/api/me/watch-later/${it.video.id}`); card.remove(); toast('Vidéo retirée.'); } catch (err) { toastError(err); }
        } }],
      });
      return card;
    },
    empty: () => emptyState({ icon: 'clock', title: 'Aucune vidéo à regarder plus tard', text: 'Utilisez le menu « ⋮ » d’une vidéo ou le bouton « Enregistrer » pour la garder ici.' }),
  });
  return { title: 'À regarder plus tard', node: h('div', pageHead('À regarder plus tard'), grid), destroy: () => grid.destroy() };
}
