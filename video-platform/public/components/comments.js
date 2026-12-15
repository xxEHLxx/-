/**
 * Commentaires : publication, réponses (un niveau, fil aplati), réactions, modification,
 * suppression, épinglage (créateur), signalement, tri et pagination.
 * Tout le contenu est inséré comme texte (richText ne crée que des liens http(s) sûrs).
 */
import { h, icon, clear, avatarEl, fmtAgo, fmtCount, richText, onVisible } from '/assets/js/dom.js';
import { get, post, patch, del, qs } from '/assets/js/api.js';
import { state } from '/assets/js/state.js';
import { toast, toastError, showMenu, confirmDialog, busy } from '/assets/js/ui.js';
import { requireLogin } from '/components/video-card.js';

const MAX = 5000;

function composer({ placeholder, initial = '', submitLabel = 'Commenter', onSubmit, onCancel, autofocus = false, compact = false }) {
  const ta = h('textarea.textarea', { rows: compact ? 1 : 2, maxlength: MAX, placeholder, 'aria-label': placeholder });
  ta.value = initial;
  const counter = h('span.small.faint.tabular', '');
  const submit = h('button.btn.btn-primary.btn-sm', { type: 'submit', disabled: !initial.trim() }, submitLabel);
  const actions = h('div.row', { hidden: !initial && !autofocus, style: { justifyContent: 'flex-end', marginTop: '8px' } },
    counter, h('div.spacer'),
    h('button.btn.btn-ghost.btn-sm', { type: 'button', onclick: () => { reset(); onCancel?.(); } }, 'Annuler'),
    submit);
  const form = h('form', { novalidate: true }, ta, actions);
  function grow() { ta.style.height = 'auto'; ta.style.height = `${Math.min(ta.scrollHeight, 320)}px`; }
  function reset() { ta.value = ''; grow(); submit.disabled = true; counter.textContent = ''; if (!autofocus) actions.hidden = true; }
  ta.addEventListener('focus', () => { actions.hidden = false; });
  ta.addEventListener('input', () => {
    grow();
    submit.disabled = !ta.value.trim();
    counter.textContent = ta.value.length > MAX - 500 ? `${ta.value.length} / ${MAX}` : '';
  });
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !submit.disabled) form.requestSubmit(); });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    busy(submit, async () => {
      try { await onSubmit(ta.value.trim()); reset(); } catch (err) { toastError(err); }
    });
  });
  if (autofocus) setTimeout(() => { ta.focus(); grow(); }, 0);
  return form;
}

/**
 * @param {object} o
 * @param {object} o.video     { id, allowComments, isOwner }
 * @param {object} o.channel   { ownerId }
 * @param {Function} [o.onTime] saut à un horodatage
 * @param {string} [o.highlight] identifiant de commentaire à mettre en évidence
 */
export function commentsSection({ video, channel, onTime, highlight }) {
  let sort = 'top';
  let offset = 0;
  let loading = false;
  let hasMore = true;
  let total = 0;
  let stopObserve = null;
  const countEl = h('h2', 'Commentaires');
  const list = h('div', { role: 'list' });
  const sentinel = h('div.sentinel');
  const moreBtn = h('button.btn.btn-outline', { type: 'button', hidden: true, onclick: () => load() }, 'Afficher plus de commentaires');
  const sortBtn = h('button.btn.btn-ghost.btn-sm', { type: 'button', 'aria-haspopup': 'menu' }, icon('filter', 'i-sm'), 'Trier');
  sortBtn.addEventListener('click', () => showMenu(sortBtn, [
    { label: 'Les plus appréciés', icon: sort === 'top' ? 'check' : null, onClick: () => setSort('top') },
    { label: 'Les plus récents', icon: sort === 'new' ? 'check' : null, onClick: () => setSort('new') },
  ], { align: 'start' }));

  const isVideoOwner = Boolean(video.isOwner);
  let top;
  if (!video.allowComments) {
    top = h('p.notice', icon('info'), h('span', 'Les commentaires sont désactivés pour cette vidéo.'));
  } else if (!state.user) {
    top = h('div.comment-composer', avatarEl(null, '?', 'avatar-sm'),
      h('div.grow', h('a.btn.btn-outline.btn-sm', { href: `/login?next=${encodeURIComponent(location.pathname + location.search)}` }, 'Connectez-vous pour commenter')));
  } else {
    top = h('div.comment-composer', avatarEl(state.user.avatar, state.user.displayName, 'avatar-sm'),
      h('div.grow', composer({
        placeholder: 'Ajouter un commentaire…',
        onSubmit: async (content) => {
          const r = await post(`/api/videos/${video.id}/comments`, { content });
          list.prepend(commentEl(r.comment));
          total += 1; updateCount();
          if (r.notice) toast(r.notice);
        },
      })));
  }

  const section = h('section.comments', { id: 'comments', 'aria-label': 'Commentaires' },
    h('div.row', { style: { marginBottom: '16px', gap: '16px' } }, countEl, sortBtn),
    top, list, h('div.center', { style: { marginTop: '12px' } }, moreBtn), sentinel);

  function updateCount() { countEl.textContent = total ? `${fmtCount(total)} commentaire${total > 1 ? 's' : ''}` : 'Commentaires'; }
  function setSort(s) {
    if (s === sort) return;
    sort = s; offset = 0; hasMore = true;
    clear(list);
    load();
  }

  async function load() {
    if (loading || !hasMore) return;
    loading = true;
    moreBtn.hidden = true;
    const skeleton = h('div.loading-block', h('div.spinner'));
    list.after(skeleton);
    try {
      const r = await get(`/api/videos/${video.id}/comments${qs({ sort, offset, limit: 20 })}`);
      total = r.total; updateCount();
      for (const c of r.comments) list.append(commentEl(c));
      offset += r.comments.length;
      hasMore = r.hasMore;
      if (!offset && video.allowComments) list.append(h('p.muted.small', { style: { padding: '12px 0' } }, 'Aucun commentaire pour l’instant. Soyez la première personne à réagir.'));
      if (highlight) {
        const el = list.querySelector(`[data-id="${CSS.escape(highlight)}"]`);
        if (el) { el.scrollIntoView({ block: 'center' }); el.style.outline = '2px solid var(--accent)'; el.style.borderRadius = '12px'; highlight = null; }
      }
    } catch (err) {
      hasMore = true;
      list.append(h('p.form-error', err.message));
    } finally {
      skeleton.remove();
      loading = false;
      moreBtn.hidden = !hasMore;
    }
  }

  function reactionTools(c, likeCount) {
    let mine = c.myReaction;
    let likes = c.likes;
    const likeBtn = h('button.icon-btn', { type: 'button', 'aria-label': 'J’aime ce commentaire', 'aria-pressed': String(mine === 'like') }, icon('like'));
    const disBtn = h('button.icon-btn', { type: 'button', 'aria-label': 'Je n’aime pas ce commentaire', 'aria-pressed': String(mine === 'dislike') }, icon('dislike'));
    const paint = () => {
      likeBtn.classList.toggle('active', mine === 'like');
      disBtn.classList.toggle('active', mine === 'dislike');
      likeBtn.setAttribute('aria-pressed', String(mine === 'like'));
      disBtn.setAttribute('aria-pressed', String(mine === 'dislike'));
      likeCount.textContent = likes ? fmtCount(likes) : '';
    };
    const react = (type) => requireLogin(async () => {
      const next = mine === type ? 'none' : type;
      try {
        const r = await post(`/api/comments/${c.id}/react`, { type: next });
        mine = r.reaction; likes = r.likes; paint();
      } catch (err) { toastError(err); }
    });
    likeBtn.addEventListener('click', () => react('like'));
    disBtn.addEventListener('click', () => react('dislike'));
    paint();
    return [likeBtn, likeCount, disBtn];
  }

  function commentEl(c, { parent } = {}) {
    const deleted = c.status === 'deleted';
    const isCreator = c.author && c.author.id === channel.ownerId;
    const content = h(`p.content${deleted ? '.deleted' : ''}`, deleted ? 'Commentaire supprimé' : richText(c.content, { onTime }));
    const likeCount = h('span.small.muted.tabular');
    const replyBox = h('div');
    const repliesWrap = h('div.replies');
    const authorLink = c.author
      ? h(`a.author${isCreator ? '.creator' : ''}`, { href: `/u/${c.author.username}` }, `@${c.author.username}`)
      : h('span.author.muted', 'Compte indisponible');
    const el = h(`article.comment${c.status === 'pending' ? '.pending' : ''}`, { role: 'listitem', 'data-id': c.id },
      c.author ? h('a', { href: `/u/${c.author.username}`, 'aria-hidden': 'true', tabindex: '-1' }, avatarEl(c.author.avatar, c.author.displayName, parent ? 'avatar-xs' : 'avatar-sm')) : avatarEl(null, '?', parent ? 'avatar-xs' : 'avatar-sm'),
      h('div.body',
        c.pinned ? h('div.pinned', icon('pin'), 'Épinglé par le créateur') : null,
        h('div.head', authorLink, h('span.faint', fmtAgo(c.createdAt)), c.edited && !deleted ? h('span.faint', '(modifié)') : null),
        c.replyTo ? h('div.small.faint', `En réponse à @${c.replyTo.username}`) : null,
        content,
        deleted ? null : h('div.tools',
          ...reactionTools(c, likeCount),
          video.allowComments && c.status === 'visible' ? h('button.btn.btn-ghost', { type: 'button', onclick: () => requireLogin(openReply) }, 'Répondre') : null,
          state.user ? moreMenu() : null),
        replyBox,
        !parent && c.replies > 0 ? repliesToggle() : null,
        repliesWrap));

    function moreMenu() {
      const btn = h('button.icon-btn', { type: 'button', 'aria-label': 'Plus d’actions', 'aria-haspopup': 'menu' }, icon('more'));
      btn.addEventListener('click', () => showMenu(btn, [
        c.isMine ? { label: 'Modifier', icon: 'edit', onClick: edit } : null,
        isVideoOwner && !parent && c.status === 'visible' ? { label: c.pinned ? 'Désépingler' : 'Épingler', icon: 'pin', onClick: togglePin } : null,
        c.isMine || isVideoOwner ? { label: 'Supprimer', icon: 'trash', danger: true, onClick: remove } : null,
        !c.isMine && c.author ? { label: 'Signaler', icon: 'flag', onClick: async () => (await import('/components/report-dialog.js')).reportDialog('comment', c.id) } : null,
      ]));
      return btn;
    }
    function openReply() {
      if (replyBox.firstChild) { replyBox.querySelector('textarea')?.focus(); return; }
      const root = parent || c;
      replyBox.append(h('div.comment-composer', { style: { marginTop: '8px', marginBottom: '8px' } },
        avatarEl(state.user.avatar, state.user.displayName, 'avatar-xs'),
        h('div.grow', composer({
          placeholder: `Répondre à @${c.author?.username || '…'}`,
          initial: parent && c.author ? `@${c.author.username} ` : '',
          submitLabel: 'Répondre', autofocus: true, compact: true,
          onCancel: () => clear(replyBox),
          onSubmit: async (text) => {
            // Une réponse à une réponse est rattachée au commentaire principal (fil aplati).
            const r = await post(`/api/videos/${video.id}/comments`, { content: text, parent_id: root.id });
            clear(replyBox);
            const target = parent ? el.parentElement : repliesWrap;
            target.append(commentEl(r.comment, { parent: root }));
            if (r.notice) toast(r.notice);
          },
        }))));
    }
    function edit() {
      const form = composer({
        placeholder: 'Modifier le commentaire', initial: c.content, submitLabel: 'Enregistrer', autofocus: true,
        onCancel: () => form.replaceWith(content),
        onSubmit: async (text) => {
          const r = await patch(`/api/comments/${c.id}`, { content: text });
          Object.assign(c, r.comment);
          clear(content).append(richText(c.content, { onTime }));
          form.replaceWith(content);
          if (!el.querySelector('.head .edited')) el.querySelector('.head').append(h('span.faint.edited', '(modifié)'));
          el.classList.toggle('pending', c.status === 'pending');
        },
      });
      content.replaceWith(form);
    }
    async function remove() {
      const ok = await confirmDialog({ title: 'Supprimer le commentaire', message: 'Ce commentaire sera définitivement supprimé.', confirmLabel: 'Supprimer', danger: true });
      if (!ok) return;
      try {
        await del(`/api/comments/${c.id}`);
        if (c.replies > 0) { content.className = 'content deleted'; content.textContent = 'Commentaire supprimé'; el.querySelector('.tools')?.remove(); }
        else el.remove();
        if (!parent) { total = Math.max(0, total - 1); updateCount(); }
        toast('Commentaire supprimé.');
      } catch (err) { toastError(err); }
    }
    async function togglePin() {
      try {
        if (c.pinned) await del(`/api/comments/${c.id}/pin`); else await post(`/api/comments/${c.id}/pin`);
        toast(c.pinned ? 'Commentaire désépinglé.' : 'Commentaire épinglé en haut de la liste.');
        offset = 0; hasMore = true; clear(list); load();
      } catch (err) { toastError(err); }
    }
    function repliesToggle() {
      let open = false; let rOffset = 0; let rMore = true;
      const btn = h('button.btn.btn-ghost.btn-sm', { type: 'button', style: { color: 'var(--accent-2)' } });
      const label = () => { btn.replaceChildren(icon(open ? 'chevron-up' : 'chevron-down', 'i-sm'), open ? 'Masquer les réponses' : `${fmtCount(c.replies)} réponse${c.replies > 1 ? 's' : ''}`); };
      const more = h('button.btn.btn-ghost.btn-sm', { type: 'button', hidden: true, onclick: () => fetchReplies() }, 'Afficher plus de réponses');
      async function fetchReplies() {
        try {
          const r = await get(`/api/comments/${c.id}/replies${qs({ offset: rOffset, limit: 20 })}`);
          more.before(...r.comments.map((x) => commentEl(x, { parent: c })));
          rOffset += r.comments.length; rMore = r.hasMore; more.hidden = !rMore;
        } catch (err) { toastError(err); }
      }
      btn.addEventListener('click', async () => {
        open = !open; label();
        if (open) { repliesWrap.hidden = false; if (!rOffset) { repliesWrap.append(more); await busy(btn, fetchReplies); } }
        else repliesWrap.hidden = true;
      });
      label();
      return btn;
    }
    return el;
  }

  // Chargement différé : les commentaires ne sont demandés qu'à l'approche de la section.
  stopObserve = onVisible(sentinel, () => load(), { rootMargin: '400px' });
  return {
    el: section,
    destroy() { stopObserve?.(); },
  };
}
