/**
 * Barre de recherche : suggestions (historique personnel + titres, chaînes, tags),
 * navigation au clavier, combobox accessible.
 */
import { h, icon, clear, debounce } from '/assets/js/dom.js';
import { get, qs } from '/assets/js/api.js';
import { navigate, onNavigate } from '/assets/js/router.js';

const KIND_ICON = { history: 'history', video: 'search', channel: 'user', tag: 'search', category: 'grid' };

export function searchBox() {
  const listId = 'search-suggestions';
  const input = h('input.input', {
    type: 'search', name: 'q', placeholder: 'Rechercher des vidéos, chaînes, playlists…', autocomplete: 'off', enterkeyhint: 'search',
    role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': 'false', 'aria-controls': listId, 'aria-label': 'Rechercher', maxlength: 200,
  });
  const list = h('div.suggestions', { id: listId, role: 'listbox', hidden: true });
  const clearBtn = h('button.icon-btn.search-clear', { type: 'button', 'aria-label': 'Effacer', hidden: true, onclick: () => { input.value = ''; clearBtn.hidden = true; input.focus(); load(); } }, icon('close', 'i-sm'));
  const back = h('button.icon-btn.search-back', { type: 'button', 'aria-label': 'Fermer la recherche', onclick: () => { document.body.classList.remove('search-open'); close(); } }, icon('chevron-left'));
  let items = []; let active = -1; let ctrl = null;

  const form = h('form.search-form', { role: 'search', onsubmit: (e) => { e.preventDefault(); go(input.value); } },
    icon('search'), input, clearBtn, list);

  function go(q) {
    q = String(q || '').trim();
    if (!q) return;
    close();
    input.blur();
    document.body.classList.remove('search-open');
    navigate(`/search${qs({ q })}`);
  }
  function close() { list.hidden = true; input.setAttribute('aria-expanded', 'false'); active = -1; input.removeAttribute('aria-activedescendant'); }
  function paint() {
    clear(list);
    if (!items.length) { close(); return; }
    items.forEach((s, i) => {
      list.append(h('div.suggestion', {
        id: `sugg-${i}`, role: 'option', 'aria-selected': i === active ? 'true' : 'false',
        onmousedown: (e) => { e.preventDefault(); go(s.text); },
      }, icon(KIND_ICON[s.kind] || 'search', 'i-sm'), h('span.grow.ellipsis', s.text), s.kind === 'history' ? h('span.tiny.faint', 'Récent') : null));
    });
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    if (active >= 0) input.setAttribute('aria-activedescendant', `sugg-${active}`);
  }
  const load = debounce(async () => {
    ctrl?.abort();
    ctrl = new AbortController();
    try {
      const { suggestions } = await get(`/api/search/suggest${qs({ q: input.value.trim() })}`, { signal: ctrl.signal });
      items = suggestions; active = -1;
      if (document.activeElement === input) paint();
    } catch { /* annulé ou hors ligne */ }
  }, 160);

  input.addEventListener('input', () => { clearBtn.hidden = !input.value; load(); });
  input.addEventListener('focus', () => load());
  input.addEventListener('blur', () => setTimeout(close, 120));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' && items.length) { active = (active + 1) % items.length; paint(); input.value = items[active].text; e.preventDefault(); }
    else if (e.key === 'ArrowUp' && items.length) { active = (active - 1 + items.length) % items.length; paint(); input.value = items[active].text; e.preventDefault(); }
    else if (e.key === 'Escape') { close(); if (document.body.classList.contains('search-open')) document.body.classList.remove('search-open'); }
  });
  onNavigate((url) => {
    input.value = url.pathname === '/search' ? url.searchParams.get('q') || '' : '';
    clearBtn.hidden = !input.value;
  });
  return h('div.row', { style: { width: '100%', justifyContent: 'center', gap: '4px' } }, back, form);
}
