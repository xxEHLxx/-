import { h, icon, avatarEl, fmtDuration, fmtViews, fmtAgo, clear } from '/assets/js/dom.js';
import { get, post, patch, put, del } from '/assets/js/api.js';
import { state } from '/assets/js/state.js';
import { modal, toast, toastError, confirmDialog, busy, showMenu } from '/assets/js/ui.js';
import { navigate } from '/assets/js/router.js';
import { shareDialog } from '/components/share-dialog.js';
import { emptyState } from './_common.js';

const VIS = { private: ['lock', 'Privée'], unlisted: ['link', 'Non répertoriée'], public: ['globe', 'Publique'] };

function editDialog(p, onSaved) {
  modal({
    title: 'Modifier la playlist',
    content: (m) => {
      const title = h('input.input', { value: p.title, maxlength: 120, required: true });
      const desc = h('textarea.textarea', { rows: 4, maxlength: 2000 }, p.description || '');
      const vis = h('select.select', Object.entries(VIS).map(([k, [, label]]) => h('option', { value: k, selected: k === p.visibility }, label)));
      const save = h('button.btn.btn-primary', { type: 'submit' }, 'Enregistrer');
      return h('form', { onsubmit: (e) => { e.preventDefault(); busy(save, async () => {
        try { const r = await patch(`/api/playlists/${p.id}`, { title: title.value, description: desc.value, visibility: vis.value }); m.close(); onSaved(r.playlist); toast('Playlist mise à jour.'); } catch (err) { toastError(err); }
      }); } },
      h('div.field', h('label', 'Titre'), title),
      h('div.field', h('label', 'Description'), desc),
      h('div.field', h('label', 'Visibilité'), vis, h('span.hint', 'Publique : visible sur votre chaîne et dans la recherche. Non répertoriée : accessible avec le lien. Privée : vous seul.')),
      h('div.form-actions', h('button.btn.btn-ghost', { type: 'button', onclick: () => m.close() }, 'Annuler'), save));
    },
  });
}

export default async function playlistPage({ params }) {
  const data = await get(`/api/playlists/${params.id}`);
  const p = data.playlist;
  let items = data.items.slice();
  const list = h('ol.stack', { style: { listStyle: 'none', padding: 0, gap: '4px' } });
  const titleEl = h('h1', p.title);
  const descEl = h('p.muted.pre-wrap', p.description || '');
  const visEl = h('span.badge', icon(VIS[p.visibility][0]), VIS[p.visibility][1]);

  async function saveOrder() {
    try { await put(`/api/playlists/${p.id}/order`, { video_ids: items.map((i) => i.video.id) }); } catch (err) { toastError(err); }
  }
  function move(i, d) {
    const j = i + d;
    if (j < 0 || j >= items.length) return;
    [items[i], items[j]] = [items[j], items[i]];
    renderList();
    saveOrder();
    list.children[j]?.querySelector(d < 0 ? '.move-up' : '.move-down')?.focus();
  }
  function renderList() {
    clear(list);
    if (!items.length) { list.append(emptyState({ icon: 'playlist', title: 'Cette playlist est vide', text: p.isOwner ? 'Ajoutez des vidéos avec le bouton « Enregistrer » sous chaque vidéo.' : '' })); return; }
    items.forEach((it, i) => {
      const v = it.video;
      const li = h('li.row', { draggable: p.isOwner ? 'true' : null, 'data-i': i, style: { padding: '6px', borderRadius: '12px', alignItems: 'center' } },
        p.isOwner ? h('span.faint', { title: 'Glisser pour réordonner', style: { cursor: 'grab' } }, icon('drag', 'i-sm')) : h('span.small.faint.tabular', { style: { width: '22px', textAlign: 'center' } }, String(i + 1)),
        h('a.thumb', { href: `/watch/${v.id}?list=${p.id}`, style: { width: '160px', flex: 'none' } },
          v.thumbnail?.small ? h('img', { src: v.thumbnail.small, alt: '', loading: 'lazy' }) : h('span.thumb-empty', icon('film')),
          v.duration ? h('span.duration', fmtDuration(v.duration)) : null),
        h('div.grow', { style: { minWidth: 0 } },
          h('a.clamp-2', { href: `/watch/${v.id}?list=${p.id}`, style: { fontWeight: 700 } }, v.title),
          h('div.small.muted', h('a', { href: `/c/${v.channel.slug}` }, v.channel.name), ` · ${fmtViews(v.views)}`)),
        p.isOwner ? h('div.row', { style: { gap: '0' } },
          h('button.icon-btn.move-up', { type: 'button', 'aria-label': 'Monter', disabled: i === 0, onclick: () => move(i, -1) }, icon('arrow-up', 'i-sm')),
          h('button.icon-btn.move-down', { type: 'button', 'aria-label': 'Descendre', disabled: i === items.length - 1, onclick: () => move(i, 1) }, icon('arrow-down', 'i-sm')),
          h('button.icon-btn', { type: 'button', 'aria-label': `Retirer « ${v.title} »`, onclick: async () => {
            try { await del(`/api/playlists/${p.id}/items/${v.id}`); items.splice(items.indexOf(it), 1); renderList(); toast('Vidéo retirée de la playlist.'); } catch (err) { toastError(err); }
          } }, icon('trash', 'i-sm'))) : null);
      if (p.isOwner) {
        li.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/plain', String(i)); e.dataTransfer.effectAllowed = 'move'; li.style.opacity = '.5'; });
        li.addEventListener('dragend', () => { li.style.opacity = ''; });
        li.addEventListener('dragover', (e) => { e.preventDefault(); li.style.background = 'var(--bg-hover)'; });
        li.addEventListener('dragleave', () => { li.style.background = ''; });
        li.addEventListener('drop', (e) => {
          e.preventDefault(); li.style.background = '';
          const from = Number(e.dataTransfer.getData('text/plain'));
          if (Number.isNaN(from) || from === i) return;
          const [moved] = items.splice(from, 1);
          items.splice(i, 0, moved);
          renderList(); saveOrder();
        });
      }
      list.append(li);
    });
  }
  renderList();

  const first = items[0]?.video;
  const actions = h('div.row-wrap',
    first ? h('a.btn.btn-primary', { href: `/watch/${first.id}?list=${p.id}` }, icon('play', 'i-sm'), 'Tout lire') : null,
    first ? h('a.btn.btn-outline', { href: `/watch/${items[Math.floor(Math.random() * items.length)].video.id}?list=${p.id}&shuffle=1` }, icon('shuffle', 'i-sm'), 'Aléatoire') : null,
    p.visibility !== 'private' ? h('button.btn.btn-outline', { type: 'button', onclick: () => shareDialog({ url: `${location.origin}/playlist/${p.id}`, title: p.title }) }, icon('share', 'i-sm'), 'Partager') : null,
    p.isOwner ? (() => {
      const b = h('button.icon-btn', { type: 'button', 'aria-label': 'Options de la playlist' }, icon('more'));
      b.addEventListener('click', () => showMenu(b, [
        { label: 'Modifier', icon: 'edit', onClick: () => editDialog(p, (np) => { Object.assign(p, np); titleEl.textContent = p.title; descEl.textContent = p.description || ''; visEl.replaceChildren(icon(VIS[p.visibility][0]), VIS[p.visibility][1]); }) },
        { label: 'Supprimer la playlist', icon: 'trash', danger: true, onClick: async () => {
          if (!(await confirmDialog({ title: 'Supprimer la playlist', message: `« ${p.title} » sera supprimée. Les vidéos elles-mêmes ne sont pas supprimées.`, confirmLabel: 'Supprimer', danger: true }))) return;
          try { await del(`/api/playlists/${p.id}`); toast('Playlist supprimée.'); navigate('/playlists'); } catch (err) { toastError(err); }
        } },
      ]));
      return b;
    })() : null);

  const node = h('div',
    h('div.playlist-panel', { style: { padding: '20px', display: 'grid', gap: '10px' } },
      titleEl,
      h('div.row-wrap.small.muted',
        h('a.row', { href: p.owner.channelSlug ? `/c/${p.owner.channelSlug}` : `/u/${p.owner.username}`, style: { gap: '8px' } }, avatarEl(p.owner.avatar, p.owner.displayName, 'avatar-xs'), p.owner.displayName),
        visEl, h('span', `${items.length} vidéo${items.length > 1 ? 's' : ''}`), p.updatedAt ? h('span', `Mise à jour ${fmtAgo(p.updatedAt)}`) : null),
      descEl, actions,
      data.unavailable ? h('p.small.faint', `${data.unavailable} vidéo${data.unavailable > 1 ? 's' : ''} indisponible${data.unavailable > 1 ? 's' : ''} (supprimée${data.unavailable > 1 ? 's' : ''} ou rendue${data.unavailable > 1 ? 's' : ''} privée${data.unavailable > 1 ? 's' : ''}) masquée${data.unavailable > 1 ? 's' : ''}.`) : null),
    list);
  return { title: p.title, node };
}
