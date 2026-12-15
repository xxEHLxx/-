import { h, icon, avatarEl, clear, fmtCount, fmtDate, fmtSubs, fmtDuration, richText, fmtNumber } from '/assets/js/dom.js';
import { get, post, del, qs, ApiError } from '/assets/js/api.js';
import { state, pref, setPref } from '/assets/js/state.js';
import { navigate } from '/assets/js/router.js';
import { toast, toastError, showMenu } from '/assets/js/ui.js';
import { createPlayer } from '/components/player.js';
import { adoptPlayer, takeMiniPlayer, closeMini } from '/components/mini-player.js';
import { commentsSection } from '/components/comments.js';
import { subscribeButton } from '/components/subscribe-button.js';
import { shareDialog } from '/components/share-dialog.js';
import { listCard, requireLogin } from '/components/video-card.js';

const VIS = { private: ['lock', 'Privée'], unlisted: ['link', 'Non répertoriée'] };
const CINEMA_KEY = 'ondo-cinema';

function processingView(video) {
  const failed = video.processingStatus === 'failed';
  return h('div.player', { style: { display: 'grid', placeItems: 'center' } },
    h('div.center', { style: { padding: '24px', maxWidth: '460px' } },
      failed ? icon('warning', 'i-lg') : h('div.spinner', { style: { margin: '0 auto 12px' } }),
      h('p', { style: { fontWeight: 700, margin: '8px 0' } }, failed ? 'Le traitement de cette vidéo a échoué.' : 'Cette vidéo est en cours de traitement.'),
      h('p.small', { style: { opacity: 0.8 } }, failed
        ? 'Consultez le studio pour connaître la cause et relancer le traitement.'
        : 'L’encodage (plusieurs qualités) peut prendre de quelques minutes à plus longtemps pour les vidéos longues ou en 4K. Cette page se mettra à jour automatiquement.'),
      video.isOwner ? h('a.btn.btn-primary.btn-sm', { href: `/studio/videos/${video.id}`, style: { marginTop: '12px' } }, 'Ouvrir dans le studio') : null));
}

export default async function watch({ params, query, isCurrent }) {
  const id = params.id;
  const [details, playback] = await Promise.all([
    get(`/api/videos/${id}`),
    get(`/api/videos/${id}/playback`).catch((err) => { if (err instanceof ApiError && err.code === 'not_ready') return null; throw err; }),
  ]);
  const { video, channel, viewer } = details;
  const listId = query.get('list');
  const startAt = Number(query.get('t')) || 0;
  let playlist = null;
  if (listId) playlist = await get(`/api/playlists/${encodeURIComponent(listId)}`).catch(() => null);
  const shuffle = query.get('shuffle') === '1';

  let player = null;
  let related = [];
  let pollTimer = null;
  let comments = null;
  let forceMini = false;

  /* ---------- Lecteur ---------- */
  const slot = h('div.watch-player-slot');
  const getNext = () => {
    if (playlist) {
      const items = playlist.items;
      if (shuffle && items.length > 1) {
        const others = items.filter((it) => it.video.id !== id);
        const pick = others[Math.floor(Math.random() * others.length)].video;
        return { ...pick, href: `/watch/${pick.id}?list=${playlist.playlist.id}&shuffle=1`, thumbnail: pick.thumbnail?.small };
      }
      const i = items.findIndex((it) => it.video.id === id);
      const nx = items[i + 1]?.video;
      if (nx) return { ...nx, href: `/watch/${nx.id}?list=${playlist.playlist.id}`, thumbnail: nx.thumbnail?.small };
    }
    const r = related[0];
    return r ? { ...r, href: `/watch/${r.id}`, thumbnail: r.thumbnail?.small } : null;
  };
  const setCinema = (on) => {
    document.body.classList.toggle('cinema', on);
    try { localStorage.setItem(CINEMA_KEY, on ? '1' : '0'); } catch { /* ignoré */ }
  };
  const playerOptions = {
    getNext,
    onNext: (n) => navigate(n.href),
    onCinema: setCinema,
    onMini: () => { forceMini = true; navigate('/'); },
  };

  if (playback) {
    player = takeMiniPlayer(id);
    if (player) {
      player.setOptions(playerOptions);
      if (startAt) player.seek(startAt);
    } else {
      closeMini();
      player = createPlayer({ video: { ...video, id }, playback, startAt, resumeAt: viewer?.resumeAt, autoplay: true, ...playerOptions });
    }
    slot.append(player.el);
    const cinemaOn = localStorage.getItem(CINEMA_KEY) === '1' && matchMedia('(min-width: 1100px)').matches;
    if (cinemaOn) { document.body.classList.add('cinema'); player.setCinema(true); }
  } else {
    slot.append(processingView(video));
    pollTimer = setInterval(async () => {
      if (!isCurrent()) return clearInterval(pollTimer);
      try {
        await get(`/api/videos/${id}/playback`);
        clearInterval(pollTimer);
        if (isCurrent()) navigate(location.pathname + location.search, { replace: true });
      } catch { /* toujours en traitement */ }
    }, 8000);
  }

  /* ---------- Informations ---------- */
  let reaction = viewer?.reaction || null;
  let likes = video.stats.likes; let dislikes = video.stats.dislikes;
  const likeBtn = h('button.btn', { type: 'button', 'aria-label': 'J’aime' });
  const dislikeBtn = h('button.btn', { type: 'button', 'aria-label': 'Je n’aime pas' });
  const paintReactions = () => {
    likeBtn.replaceChildren(icon('like'), fmtCount(likes));
    dislikeBtn.replaceChildren(icon('dislike'), fmtCount(dislikes));
    likeBtn.classList.toggle('active', reaction === 'like');
    dislikeBtn.classList.toggle('active', reaction === 'dislike');
    likeBtn.setAttribute('aria-pressed', String(reaction === 'like'));
    dislikeBtn.setAttribute('aria-pressed', String(reaction === 'dislike'));
  };
  const react = (type) => requireLogin(async () => {
    try {
      const r = await post(`/api/videos/${id}/react`, { type: reaction === type ? 'none' : type });
      reaction = r.reaction; likes = r.likes; dislikes = r.dislikes; paintReactions();
    } catch (err) { toastError(err); }
  });
  likeBtn.addEventListener('click', () => react('like'));
  dislikeBtn.addEventListener('click', () => react('dislike'));
  paintReactions();

  const subsEl = h('div.small.muted', fmtSubs(channel.subscribers));
  const moreBtn = h('button.icon-btn', { type: 'button', 'aria-label': 'Plus d’actions', style: { background: 'var(--bg-elev-2)' } }, icon('more'));
  let inWatchLater = Boolean(viewer?.watchLater);
  moreBtn.addEventListener('click', () => showMenu(moreBtn, [
    { label: inWatchLater ? 'Retirer de « À regarder plus tard »' : 'À regarder plus tard', icon: 'clock', onClick: () => requireLogin(async () => {
      try {
        if (inWatchLater) await del(`/api/me/watch-later/${id}`); else await post('/api/me/watch-later', { video_id: id });
        inWatchLater = !inWatchLater;
        toast(inWatchLater ? 'Ajoutée à « À regarder plus tard »' : 'Retirée de « À regarder plus tard »');
      } catch (err) { toastError(err); }
    }) },
    state.user && !video.isOwner ? { label: 'Signaler', icon: 'flag', onClick: async () => (await import('/components/report-dialog.js')).reportDialog('video', id) } : null,
    video.isOwner ? { label: 'Modifier dans le studio', icon: 'edit', href: `/studio/videos/${id}` } : null,
  ]));

  const actions = h('div.watch-actions',
    h('div.react-group', likeBtn, dislikeBtn),
    h('button.btn', { type: 'button', onclick: () => shareDialog({ url: `${location.origin}/watch/${id}`, title: video.title, currentTime: player?.currentTime }) }, icon('share'), 'Partager'),
    h('button.btn', { type: 'button', onclick: () => requireLogin(async () => (await import('/components/playlist-picker.js')).playlistPicker({ id, title: video.title })) }, icon('playlist-add'), 'Enregistrer'),
    moreBtn);

  const seekTo = (t) => { if (player) { player.seek(t); player.play(); window.scrollTo({ top: 0, behavior: 'smooth' }); } };
  const desc = h('div.description-box', { tabindex: '0', role: 'button', 'aria-expanded': 'false' },
    h('div.stats', `${fmtNumber(video.stats.views)} vue${video.stats.views > 1 ? 's' : ''} · ${video.publishedAt ? fmtDate(video.publishedAt) : 'Non publiée'} `,
    video.category ? h('a.tag', { href: `/category/${video.category.slug}` }, video.category.name) : null),
    video.tags?.length ? h('div.row-wrap', { style: { gap: '4px 10px', marginBottom: '6px' } }, video.tags.map((t) => h('a.tag', { href: `/search${qs({ q: t })}` }, `#${t}`))) : null,
    h('div.text', video.description ? richText(video.description, { onTime: seekTo }) : h('span.muted', 'Aucune description.')),
    h('button.btn.btn-ghost.btn-sm.toggle', { type: 'button', style: { marginTop: '6px', paddingLeft: 0 } }, 'Afficher plus'));
  const toggleDesc = (open) => {
    desc.classList.toggle('open', open);
    desc.setAttribute('aria-expanded', String(open));
    desc.querySelector('.toggle').textContent = open ? 'Afficher moins' : 'Afficher plus';
  };
  desc.addEventListener('click', (e) => {
    if (e.target.closest('a')) return;
    if (e.target.closest('.toggle')) { toggleDesc(!desc.classList.contains('open')); return; }
    if (!desc.classList.contains('open')) toggleDesc(true);
  });
  // Le bouton « Afficher plus » n'apparaît que si la description dépasse réellement.
  setTimeout(() => {
    const t = desc.querySelector('.text');
    if (t && t.scrollHeight <= t.clientHeight + 2) { desc.querySelector('.toggle').hidden = true; desc.classList.add('open'); desc.style.cursor = 'auto'; }
  }, 0);
  desc.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target === desc) { e.preventDefault(); toggleDesc(!desc.classList.contains('open')); } });

  const notices = [];
  if (video.visibility !== 'public') notices.push(h('span.badge', icon(VIS[video.visibility][0]), VIS[video.visibility][1]));
  if (video.isOwner && video.publicationStatus !== 'published') notices.push(h('span.badge.badge-warn', icon('info'), video.publicationStatus === 'blocked' ? 'Bloquée' : 'Brouillon (visible par vous uniquement)'));
  if (video.isOwner && video.moderationStatus === 'limited') notices.push(h('span.badge.badge-warn', icon('shield'), 'Diffusion limitée'));

  const info = h('div',
    notices.length ? h('div.row-wrap', { style: { marginTop: '12px' } }, notices) : null,
    h('h1.watch-title', video.title),
    h('div.watch-meta',
      h('div.watch-channel',
        h('a', { href: `/c/${channel.slug}`, 'aria-hidden': 'true', tabindex: '-1' }, avatarEl(channel.avatar, channel.name)),
        h('div', { style: { minWidth: 0 } }, h('a.name.ellipsis', { href: `/c/${channel.slug}`, style: { display: 'block' } }, channel.name), subsEl),
        subscribeButton({ channelId: channel.id, ownerId: channel.ownerId, subscribed: viewer?.subscribed, notifications: viewer?.notifications, onCount: (n) => { subsEl.textContent = fmtSubs(n); } })),
      actions),
    desc);

  comments = commentsSection({ video: { id, allowComments: video.allowComments, isOwner: video.isOwner }, channel, onTime: seekTo, highlight: query.get('c') });

  /* ---------- Colonne latérale : playlist + suggestions ---------- */
  const side = h('aside.up-next', { 'aria-label': 'À suivre' });
  if (playlist) {
    const pl = playlist.playlist;
    const idx = playlist.items.findIndex((it) => it.video.id === id);
    side.append(h('section.playlist-panel',
      h('header', h('a', { href: `/playlist/${pl.id}`, style: { fontWeight: 800 } }, pl.title), h('div.small.muted', `${pl.owner.displayName} · ${idx + 1} / ${playlist.items.length}${shuffle ? ' · aléatoire' : ''}`)),
      h('div.items', playlist.items.map((it, i) => h(`a.item${it.video.id === id ? '.current' : ''}`, { href: `/watch/${it.video.id}?list=${pl.id}${shuffle ? '&shuffle=1' : ''}` },
        h('span.small.faint.center', it.video.id === id ? '▶' : String(i + 1)),
        h('span.thumb', it.video.thumbnail?.small ? h('img', { src: it.video.thumbnail.small, alt: '', loading: 'lazy' }) : null, it.video.duration ? h('span.duration', fmtDuration(it.video.duration)) : null),
        h('span', h('span.clamp-2', { style: { fontWeight: 700 } }, it.video.title), h('span.tiny.muted', it.video.channel.name)))))));
    setTimeout(() => side.querySelector('.item.current')?.scrollIntoView({ block: 'nearest' }), 50);
  }
  const autoplaySwitch = h('label.switch.small', h('span', 'Lecture automatique'),
    h('input', { type: 'checkbox', checked: pref('autoplay', true), onchange: (e) => setPref('autoplay', e.target.checked) }));
  const relatedList = h('div.stack', { style: { gap: '12px' } }, Array.from({ length: 6 }, () => h('div.skeleton', { style: { height: '94px', borderRadius: '12px' } })));
  side.append(h('div.row', h('strong.grow', 'À suivre'), autoplaySwitch), relatedList);
  get(`/api/videos/${id}/related?limit=20`).then((r) => {
    related = r.videos;
    clear(relatedList);
    if (!related.length) relatedList.append(h('p.small.muted', 'Aucune autre vidéo à suggérer pour le moment.'));
    for (const v of related) {
      const card = listCard(v);
      card.addEventListener('click', (e) => { if (state.user && e.target.closest('a[href^="/watch/"]')) post('/api/recommendations/feedback', { video_id: v.id, action: 'click' }).catch(() => {}); });
      relatedList.append(card);
    }
    player?.setOptions(playerOptions);
  }).catch(() => { clear(relatedList).append(h('p.small.muted', 'Suggestions indisponibles.')); });

  const node = h('div.watch-layout',
    h('div', { style: { minWidth: 0 } }, slot, info, comments.el),
    side);

  return {
    title: video.title,
    node,
    destroy({ nextPath } = {}) {
      clearInterval(pollTimer);
      comments?.destroy();
      document.body.classList.remove('cinema');
      if (!player) return;
      // Navigation ailleurs pendant la lecture : la vidéo continue dans le mini-lecteur.
      const toOtherVideo = nextPath?.startsWith('/watch/') && nextPath !== `/watch/${id}`;
      if ((forceMini || player.isPlaying()) && !toOtherVideo && !matchMedia('(max-width: 480px)').matches) {
        adoptPlayer(player, { title: video.title, channelName: channel.name, href: `/watch/${id}${listId ? `?list=${encodeURIComponent(listId)}` : ''}` });
      } else {
        player.destroy();
      }
    },
  };
}
