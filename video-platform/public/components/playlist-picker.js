/**
 * Fenêtre « Enregistrer dans… » : à regarder plus tard + playlists (cases à cocher) + création.
 */
import { h, icon, clear } from '/assets/js/dom.js';
import { get, post, del } from '/assets/js/api.js';
import { modal, toast, toastError, busy } from '/assets/js/ui.js';

const VIS = { private: ['lock', 'Privée'], unlisted: ['link', 'Non répertoriée'], public: ['globe', 'Publique'] };

export function playlistPicker(video) {
  modal({
    title: 'Enregistrer dans…',
    content: (m) => {
      const list = h('div.stack', { style: { gap: '4px' } }, h('div.loading-block', h('div.spinner')));
      const form = createForm(video, async (pl) => { toast(`Ajoutée à « ${pl.title} »`); await refresh(); });
      async function refresh() {
        try {
          const [{ playlists }, details] = await Promise.all([get(`/api/me/playlists?contains=${video.id}`), get(`/api/videos/${video.id}`).catch(() => null)]);
          clear(list);
          const wl = details?.viewer?.watchLater;
          list.append(row('À regarder plus tard', 'clock', Boolean(wl), async (on) => {
            if (on) await post('/api/me/watch-later', { video_id: video.id }); else await del(`/api/me/watch-later/${video.id}`);
          }));
          for (const p of playlists) {
            list.append(row(p.title, VIS[p.visibility]?.[0] || 'playlist', p.contains, async (on) => {
              if (on) await post(`/api/playlists/${p.id}/items`, { video_id: video.id });
              else await del(`/api/playlists/${p.id}/items/${video.id}`);
            }, VIS[p.visibility]?.[1]));
          }
        } catch (err) { clear(list).append(h('p.form-error', err.message)); }
      }
      refresh();
      return h('div', list, h('hr'), form, h('div.form-actions', h('button.btn.btn-ghost', { type: 'button', onclick: () => m.close() }, 'Terminé')));
    },
  });
}

function row(label, ic, checked, onToggle, hint) {
  const input = h('input', { type: 'checkbox', checked });
  input.addEventListener('change', async () => {
    input.disabled = true;
    try { await onToggle(input.checked); } catch (err) { input.checked = !input.checked; toastError(err); } finally { input.disabled = false; }
  });
  return h('label.check', { style: { padding: '8px 4px', alignItems: 'center' } }, input, icon(ic, 'i-sm'), h('span.grow.ellipsis', label), hint ? h('span.tiny.faint', hint) : null);
}

export function createForm(video, onCreated) {
  const title = h('input.input', { name: 'title', maxlength: 120, placeholder: 'Nom de la nouvelle playlist', required: true, 'aria-label': 'Nom de la playlist' });
  const vis = h('select.select', { name: 'visibility', 'aria-label': 'Visibilité' },
    h('option', { value: 'private' }, 'Privée'), h('option', { value: 'unlisted' }, 'Non répertoriée'), h('option', { value: 'public' }, 'Publique'));
  const btn = h('button.btn.btn-primary', { type: 'submit' }, icon('plus', 'i-sm'), 'Créer');
  return h('form.stack', {
    onsubmit: (e) => {
      e.preventDefault();
      busy(btn, async () => {
        try {
          const { playlist } = await post('/api/playlists', { title: title.value, visibility: vis.value, video_id: video?.id });
          title.value = '';
          await onCreated?.(playlist);
        } catch (err) { toastError(err); }
      });
    },
  }, h('div.label', 'Nouvelle playlist'), title, h('div.row', vis, btn));
}
