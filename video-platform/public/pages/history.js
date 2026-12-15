import { h, icon, fmtAgo } from '/assets/js/dom.js';
import { get, del } from '/assets/js/api.js';
import { state, setPref } from '/assets/js/state.js';
import { pagedGrid, listCard, removeFromHistory } from '/components/video-card.js';
import { confirmDialog, toast, toastError } from '/assets/js/ui.js';
import { pageHead, emptyState } from './_common.js';

export default async function history() {
  const empty = () => emptyState({ icon: 'history', title: 'Votre historique est vide', text: 'Les vidéos que vous regardez apparaîtront ici, avec la position où vous vous êtes arrêté.' });
  const grid = pagedGrid({
    layout: 'list',
    fetchPage: (offset, limit) => get(`/api/me/history?offset=${offset}&limit=${limit}`),
    renderItem: (it) => {
      const card = listCard(it.video, {
        compact: false, progress: it.completed ? it.video.duration : it.position,
        href: it.completed || !it.position ? `/watch/${it.video.id}` : `/watch/${it.video.id}?t=${Math.floor(it.position)}`,
        menuExtra: [{ label: 'Retirer de l’historique', icon: 'trash', onClick: () => removeFromHistory(it.video.id, card) }],
      });
      card.querySelector('.card-meta')?.append(h('div.tiny.faint', `Regardée ${fmtAgo(it.watchedAt)}`));
      return card;
    },
    empty,
  });
  const paused = Boolean(state.user.preferences?.recommendation_prefs?.history_paused);
  const pauseBtn = h('button.btn.btn-outline.btn-sm', { type: 'button' }, icon(paused ? 'play' : 'pause-circle', 'i-sm'), paused ? 'Reprendre l’enregistrement' : 'Suspendre l’historique');
  pauseBtn.addEventListener('click', async () => {
    const next = !state.user.preferences?.recommendation_prefs?.history_paused;
    try {
      await setPref('recommendation_prefs', { ...(state.user.preferences?.recommendation_prefs || {}), history_paused: next });
      toast(next ? 'Historique suspendu : les vidéos regardées ne seront plus enregistrées.' : 'L’historique est de nouveau enregistré.');
      pauseBtn.replaceChildren(icon(next ? 'play' : 'pause-circle', 'i-sm'), next ? 'Reprendre l’enregistrement' : 'Suspendre l’historique');
    } catch (err) { toastError(err); }
  });
  const clearBtn = h('button.btn.btn-danger.btn-sm', { type: 'button', onclick: async () => {
    if (!(await confirmDialog({ title: 'Effacer tout l’historique', message: 'Toutes les vidéos regardées et les positions de reprise seront effacées. Vos recommandations seront moins personnalisées.', confirmLabel: 'Effacer', danger: true }))) return;
    try { await del('/api/me/history'); grid.reload(); toast('Historique effacé.'); } catch (err) { toastError(err); }
  } }, icon('trash', 'i-sm'), 'Tout effacer');
  const node = h('div', pageHead('Historique', h('div.row-wrap', pauseBtn, clearBtn)), grid);
  return { title: 'Historique', node, destroy: () => grid.destroy() };
}
