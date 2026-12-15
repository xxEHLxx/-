/**
 * Cartes vidéo (grille, liste compacte, large), menus d'action et grilles paginées.
 */
import { h, icon, fmtDuration, fmtViews, fmtAgo, avatarEl, clear, onVisible } from '/assets/js/dom.js';
import { get, post, del } from '/assets/js/api.js';
import { state } from '/assets/js/state.js';
import { showMenu, toast, toastError } from '/assets/js/ui.js';
import { navigate } from '/assets/js/router.js';

export function qualityBadge(maxHeight) {
  if (maxHeight >= 2160) return '4K';
  if (maxHeight >= 1440) return '1440p';
  return null;
}

function thumbImg(v, size = 'small') {
  const src = v.thumbnail?.[size] || v.thumbnail?.large || v.thumbnail?.small;
  return src
    ? h('img', { src, alt: '', loading: 'lazy', decoding: 'async', width: 480, height: 270 })
    : h('span.thumb-empty', icon('film', 'i-lg'));
}

function thumb(v, { href, progress } = {}) {
  const badge = qualityBadge(v.maxHeight);
  return h('a.thumb', { href: href || `/watch/${v.id}`, 'aria-hidden': 'true', tabindex: '-1' },
    thumbImg(v),
    badge ? h('span.q-badge', badge) : null,
    v.duration ? h('span.duration', fmtDuration(v.duration)) : null,
    progress ? h('span.progress', h('span', { style: { width: `${Math.min(100, Math.round((progress / Math.max(v.duration || 1, 1)) * 100))}%` } })) : null);
}

/** Menu « ⋮ » d'une carte. extra : éléments supplémentaires (ex. retirer de l'historique). */
export function cardMenuButton(v, extra = []) {
  const btn = h('button.icon-btn', { type: 'button', 'aria-label': `Actions pour « ${v.title} »`, 'aria-haspopup': 'menu' }, icon('more'));
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    const loggedIn = Boolean(state.user);
    const items = [
      { label: 'À regarder plus tard', icon: 'clock', onClick: () => requireLogin(() => post('/api/me/watch-later', { video_id: v.id }).then(() => toast('Ajoutée à « À regarder plus tard »')).catch(toastError)) },
      { label: 'Enregistrer dans une playlist', icon: 'playlist-add', onClick: () => requireLogin(async () => (await import('/components/playlist-picker.js')).playlistPicker(v)) },
      { label: 'Partager', icon: 'share', onClick: async () => (await import('/components/share-dialog.js')).shareDialog({ url: `${location.origin}/watch/${v.id}`, title: v.title }) },
      ...extra,
      loggedIn ? 'sep' : null,
      loggedIn ? { label: 'Pas intéressé', icon: 'block', onClick: () => post('/api/recommendations/feedback', { video_id: v.id, action: 'dismiss' }).then(() => { btn.closest('.card, .list-card, .wide-card')?.remove(); toast('Cette vidéo ne vous sera plus proposée.', { action: { label: 'Annuler', run: () => post('/api/recommendations/feedback', { video_id: v.id, action: 'undo_dismiss' }) } }); }).catch(toastError) } : null,
      loggedIn ? { label: 'Signaler', icon: 'flag', onClick: async () => (await import('/components/report-dialog.js')).reportDialog('video', v.id) } : null,
    ];
    showMenu(btn, items);
  });
  return btn;
}

export function requireLogin(fn) {
  if (state.user) return fn();
  toast('Connectez-vous pour utiliser cette fonction.', { action: { label: 'Se connecter', run: () => navigate(`/login?next=${encodeURIComponent(location.pathname + location.search)}`) } });
  return undefined;
}

function metaLine(v, { showChannel = true } = {}) {
  return h('div.card-meta',
    showChannel ? h('div', h('a', { href: `/c/${v.channel.slug}` }, v.channel.name)) : null,
    h('div', [fmtViews(v.views), v.publishedAt ? fmtAgo(v.publishedAt) : null].filter(Boolean).join(' · ')));
}

export function videoCard(v, { showChannel = true, progress, menuExtra } = {}) {
  return h('article.card',
    thumb(v, { progress }),
    h('div.card-body',
      showChannel ? h('a', { href: `/c/${v.channel.slug}`, 'aria-label': v.channel.name }, avatarEl(v.channel.avatar, v.channel.name, 'avatar-sm')) : null,
      h('div.card-text',
        h('h3.card-title.clamp-2', h('a', { href: `/watch/${v.id}` }, v.title)),
        metaLine(v, { showChannel })),
      h('div.card-actions', cardMenuButton(v, menuExtra))));
}

export function listCard(v, { href, progress, menuExtra, compact = true } = {}) {
  return h(`article.${compact ? 'list-card' : 'wide-card'}.card`,
    thumb(v, { href, progress }),
    h('div.card-text',
      h('h3.card-title.clamp-2', h('a', { href: href || `/watch/${v.id}` }, v.title)),
      h('div.card-meta',
        h('div', h('a', { href: `/c/${v.channel.slug}` }, v.channel.name)),
        h('div', [fmtViews(v.views), v.publishedAt ? fmtAgo(v.publishedAt) : null].filter(Boolean).join(' · ')),
        !compact && v.description ? h('p.small.muted.clamp-2', { style: { marginTop: '6px' } }, v.description) : null)),
    h('div.card-actions', cardMenuButton(v, menuExtra)));
}

export function skeletonGrid(n = 8) {
  return h('div.video-grid', Array.from({ length: n }, () => h('div.card.skeleton-card', { 'aria-hidden': 'true' },
    h('div.thumb'), h('div.card-body', h('span.avatar.avatar-sm.skeleton'), h('div.grow', h('div.skeleton.skeleton-line', { style: { width: '90%' } }), h('div.skeleton.skeleton-line', { style: { width: '60%' } }))))));
}

/**
 * Grille paginée avec défilement infini.
 * fetchPage(offset) → { videos, hasMore } ; renderItem(video) facultatif.
 */
export function pagedGrid({ fetchPage, renderItem = (v) => videoCard(v), empty, pageSize = 24, layout = 'grid' }) {
  const grid = h(layout === 'list' ? 'div.stack' : 'div.video-grid');
  const wrap = h('div', grid);
  const sentinel = h('div.sentinel');
  const moreBtn = h('button.btn.btn-outline', { type: 'button', onclick: () => load() }, 'Charger plus');
  const more = h('div.load-more', moreBtn);
  let offset = 0; let loading = false; let done = false; let stop = null;
  const seen = new Set();

  async function load() {
    if (loading || done) return;
    loading = true;
    moreBtn.disabled = true;
    if (!offset) { grid.replaceWith(skeletonGrid(8)); }
    try {
      const res = await fetchPage(offset, pageSize);
      if (!offset) wrap.querySelector('.video-grid, .stack')?.replaceWith(grid);
      const items = res.videos || res.items || [];
      for (const it of items) {
        const key = it.id || it.video?.id;
        if (key && seen.has(key)) continue;
        if (key) seen.add(key);
        grid.append(renderItem(it));
      }
      offset += items.length;
      done = !res.hasMore || !items.length;
      if (!grid.children.length && done) grid.replaceWith(empty ? empty() : h('div.empty', h('p', 'Rien à afficher pour le moment.')));
    } catch (err) {
      if (!offset) wrap.querySelector('.video-grid, .stack')?.replaceWith(grid);
      done = true;
      wrap.append(h('div.notice.notice-danger', icon('warning'), h('div', err.message)));
    } finally {
      loading = false;
      moreBtn.disabled = false;
      more.hidden = done;
    }
  }
  wrap.append(sentinel, more);
  more.hidden = true;
  load().then(() => { stop = onVisible(sentinel, () => { if (!done) load(); }); });
  wrap.destroy = () => stop?.();
  wrap.reload = () => { offset = 0; done = false; seen.clear(); clear(grid); load(); };
  return wrap;
}

export function channelCard(c) {
  return h('a.channel-card', { href: `/c/${c.slug}` },
    avatarEl(c.avatar, c.name),
    h('strong.clamp-2', c.name),
    h('span.small.muted', `${new Intl.NumberFormat('fr-FR', { notation: 'compact' }).format(c.subscribers || 0)} abonné${(c.subscribers || 0) >= 2 ? 's' : ''}`),
    c.description ? h('span.tiny.faint.clamp-2', c.description) : null);
}

export async function removeFromHistory(videoId, el) {
  try { await del(`/api/me/history/${videoId}`); el?.remove(); toast('Retirée de l’historique'); } catch (err) { toastError(err); }
}

export { get };
