import { h, icon, avatarEl, fmtSubs, plural } from '/assets/js/dom.js';
import { get, del, qs } from '/assets/js/api.js';
import { state } from '/assets/js/state.js';
import { navigate } from '/assets/js/router.js';
import { toastError } from '/assets/js/ui.js';
import { pagedGrid, listCard, channelCard } from '/components/video-card.js';
import { playlistCard } from './playlists.js';
import { pageHead, emptyState, section } from './_common.js';

const TYPES = [['all', 'Tout'], ['videos', 'Vidéos'], ['channels', 'Chaînes'], ['users', 'Utilisateurs'], ['playlists', 'Playlists']];
const SORTS = [['relevance', 'Pertinence'], ['date', 'Date de mise en ligne'], ['popularity', 'Popularité']];
const DURATIONS = [['', 'Toutes durées'], ['short', 'Moins de 4 min'], ['medium', '4 à 20 min'], ['long', 'Plus de 20 min']];
const DATES = [['', 'Toutes dates'], ['day', 'Aujourd’hui'], ['week', 'Cette semaine'], ['month', 'Ce mois-ci'], ['year', 'Cette année']];

function select(name, options, value, onChange) {
  return h('select.select', { 'aria-label': name, style: { width: 'auto' }, onchange: (e) => onChange(e.target.value) },
    options.map(([k, label]) => h('option', { value: k, selected: k === value }, label)));
}

async function historyView() {
  if (!state.user) return emptyState({ icon: 'search', title: 'Rechercher sur ' + state.config.brand.name, text: 'Vidéos, chaînes, utilisateurs, playlists, catégories et tags.' });
  const { items } = await get('/api/me/search-history');
  if (!items.length) return emptyState({ icon: 'search', title: 'Que voulez-vous regarder ?', text: 'Vos recherches récentes apparaîtront ici.' });
  const list = h('div.stack', { style: { gap: '2px', maxWidth: '640px' } }, items.map((it) => {
    const row = h('div.row', { style: { padding: '4px 0' } },
      icon('history', 'i-sm'),
      h('a.grow', { href: `/search${qs({ q: it.query })}` }, it.query),
      h('button.icon-btn', { type: 'button', 'aria-label': `Supprimer « ${it.query} » de l’historique`, onclick: async () => {
        try { await del(`/api/me/search-history?id=${it.id}`); row.remove(); } catch (err) { toastError(err); }
      } }, icon('close', 'i-sm')));
    return row;
  }));
  return h('div', h('div.section-head', h('h2', 'Recherches récentes'),
    h('button.btn.btn-ghost.btn-sm', { type: 'button', onclick: async () => { try { await del('/api/me/search-history'); list.replaceChildren(h('p.muted', 'Historique de recherche effacé.')); } catch (err) { toastError(err); } } }, 'Tout effacer')), list);
}

export default async function search({ query }) {
  const q = (query.get('q') || '').trim();
  if (!q) return { title: 'Recherche', node: h('div', pageHead('Recherche'), await historyView()) };

  const type = TYPES.some(([k]) => k === query.get('type')) ? query.get('type') : 'all';
  const f = { q, type, sort: query.get('sort') || 'relevance', duration: query.get('duration') || '', date: query.get('date') || '', category: query.get('category') || '' };
  const go = (patch) => navigate(`/search${qs({ ...f, ...patch, type: (patch.type ?? f.type) === 'all' ? '' : (patch.type ?? f.type), sort: (patch.sort ?? f.sort) === 'relevance' ? '' : (patch.sort ?? f.sort) })}`, { replace: true });

  const first = await get(`/api/search${qs({ ...f, limit: 20 })}`);
  const node = h('div');
  node.append(h('nav.tabs', { role: 'tablist', 'aria-label': 'Type de résultat' },
    TYPES.map(([k, label]) => h('button.tab', { type: 'button', role: 'tab', 'aria-selected': String(k === type), onclick: () => go({ type: k }) }, label))));
  if (type === 'all' || type === 'videos') {
    node.append(h('div.row-wrap', { style: { marginBottom: '16px' } }, icon('filter', 'i-sm'),
      select('Tri', SORTS, f.sort, (v) => go({ sort: v })),
      select('Durée', DURATIONS, f.duration, (v) => go({ duration: v })),
      select('Date de mise en ligne', DATES, f.date, (v) => go({ date: v })),
      select('Catégorie', [['', 'Toutes catégories'], ...(state.config.categories || []).map((c) => [c.slug, c.name])], f.category, (v) => go({ category: v }))));
  }
  if (first.suggestion && first.suggestion.toLowerCase() !== q.toLowerCase()) {
    node.append(h('p.notice', { style: { marginBottom: '16px' } }, icon('info'), h('span', 'Vouliez-vous dire : ', h('a.link', { href: `/search${qs({ q: first.suggestion })}`, style: { fontWeight: 800 } }, first.suggestion), ' ?')));
  }
  if (type === 'all') {
    if (first.categories?.length) node.append(h('div.chips', { style: { marginBottom: '16px' } }, first.categories.map((c) => h('a.chip', { href: `/category/${c.slug}` }, icon('grid', 'i-sm'), c.name))));
    if (first.tags?.length) node.append(h('div.row-wrap', { style: { marginBottom: '16px' } }, first.tags.map((t) => h('a.tag', { href: `/search${qs({ q: t.name })}` }, `#${t.name}`))));
    if (first.channels?.length) node.append(section('Chaînes', h('div.channel-grid', first.channels.map(channelCard))));
    if (first.playlists?.length) node.append(section('Playlists', h('div.video-grid', first.playlists.map(playlistCard))));
  }

  let grid = null;
  const noResults = () => emptyState({ icon: 'search', title: `Aucun résultat pour « ${q} »`, text: 'Vérifiez l’orthographe, essayez des mots plus généraux ou retirez des filtres.' });
  let initial = first;
  const take = (r) => { const x = initial; initial = null; return x || r; };
  if (type === 'all' || type === 'videos') {
    grid = pagedGrid({
      layout: 'list', pageSize: 20,
      fetchPage: async (offset, limit) => (offset === 0 && initial ? take() : get(`/api/search${qs({ ...f, type: 'videos', offset, limit })}`)),
      renderItem: (v) => listCard(v, { compact: false }),
      empty: () => (type === 'all' && (first.channels?.length || first.playlists?.length || first.tags?.length || first.categories?.length) ? h('div') : noResults()),
    });
    node.append(type === 'all' && (first.channels?.length || first.playlists?.length) ? section('Vidéos', grid) : grid);
  } else {
    const key = type;
    const render = {
      channels: (c) => h('a.row', { href: `/c/${c.slug}`, style: { padding: '10px 0', gap: '16px' } }, avatarEl(c.avatar, c.name, 'avatar-lg'),
        h('div', h('strong', c.name), h('div.small.muted', `${fmtSubs(c.subscribers)} · ${plural(c.videoCount, 'vidéo', 'vidéos')}`), c.description ? h('div.small.faint.clamp-2', c.description) : null)),
      users: (u) => h('a.row', { href: `/u/${u.username}`, style: { padding: '10px 0', gap: '16px' } }, avatarEl(u.avatar, u.displayName, 'avatar-lg'),
        h('div', h('strong', u.displayName), h('div.small.muted', `@${u.username}`))),
      playlists: playlistCard,
    }[key];
    grid = pagedGrid({
      layout: key === 'playlists' ? 'grid' : 'list', pageSize: 20,
      fetchPage: async (offset, limit) => {
        const r = offset === 0 && initial ? take() : await get(`/api/search${qs({ q, type: key, offset, limit })}`);
        return { videos: r[key] || [], hasMore: r.hasMore };
      },
      renderItem: render,
      empty: noResults,
    });
    node.append(grid);
  }
  return { title: `${q} — Recherche`, node, destroy: () => grid?.destroy() };
}
