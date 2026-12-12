// Composants réutilisables de l'interface.
import { h, icon, link, vocab, num, ago, stagger, store } from './core.js';

export const CONN = {
  online: ['En ligne', 'ok'], connecting: ['Connexion…', 'info'], reconnecting: ['Reconnexion…', 'info'], linking: ['Liaison en cours…', 'info'],
  qr: ['QR à scanner', 'gold'], pairing: ['Code à saisir', 'gold'], passkey: ['Passkey', 'gold'],
  offline: ['Hors ligne', ''], stopped: ['En pause', ''], unpaired: ['Non relié', 'warn'], pairing_expired: ['Liaison expirée', 'warn'],
  logged_out: ['Retiré par WhatsApp', 'err'], replaced: ['Ouvert ailleurs', 'err'], error: ['Erreur', 'err']
};
export const INST = { active: ['Actif', 'ok'], paused: ['Suspendu', ''], setup: ['À configurer', 'warn'] };
export const PUB = { draft: ['Brouillon', ''], pending: ['En modération', 'gold'], published: ['Publié', 'ok'], rejected: ['Refusé', 'err'], suspended: ['Suspendu', 'err'] };
export const VIS = { private: 'Privé', shared: 'Partagé par lien', public: 'Public' };
export const RECORD_TYPES = { order: 'Commande', booking: 'Réservation', ticket: 'Demande', lead: 'Prospect', note: 'Note', followup: 'Relance' };
export const RECORD_STATUS = {
  open: 'Ouvert', confirmed: 'Confirmé', preparing: 'En préparation', shipped: 'Expédié', done: 'Terminé', cancelled: 'Annulé', pending: 'En attente',
  in_progress: 'En cours', waiting: 'Attente client', closed: 'Clos', new: 'Nouveau', qualified: 'Qualifié', won: 'Gagné', lost: 'Perdu', failed: 'Échec'
};
export const RECORD_STATUSES = {
  order: ['open', 'confirmed', 'preparing', 'shipped', 'done', 'cancelled'], booking: ['pending', 'confirmed', 'done', 'cancelled'],
  ticket: ['open', 'in_progress', 'waiting', 'closed'], lead: ['new', 'qualified', 'won', 'lost'], note: ['open'], followup: ['open', 'done', 'cancelled', 'failed']
};
export const KNOW_KINDS = { faq: 'Question fréquente', product: 'Produit', service: 'Service', policy: 'Règle / politique', note: 'Note' };

export function tag(map, key, extra) {
  const [label, kind] = map[key] || [key, ''];
  return h('span.tag', { class: kind }, kind === 'ok' && map === CONN ? h('span.dot.live') : null, label, extra || null);
}

// Avatar d'agent : image SVG servie et mise en cache par le serveur ; pictogramme en secours.
export function avatar(ic = {}, size = '', alt = '') {
  if (ic && ic.avatar) return h('div.avatar.has-img', { class: size }, h('img', { src: ic.avatar, alt, loading: 'lazy', decoding: 'async', width: 200, height: 200 }));
  return h('div.avatar', { class: `pal-${(ic && ic.palette) || 'foret'} ${size}` }, icon((ic && ic.glyph) || 'spark'));
}
export function stars(r, n) {
  const el = h('span.stars', { 'aria-label': `${(Number(r) || 0).toFixed(1)} sur 5` });
  for (let i = 1; i <= 5; i++) el.appendChild(h('span', { class: r >= i - 0.25 ? '' : 'off' }, icon('star', 'fill')));
  return n !== undefined ? h('span.row', { style: { gap: '6px' } }, el, h('span.faint.small', n ? `${Number(r).toFixed(1)} · ${num(n)} avis` : 'Pas encore d’avis')) : el;
}
export function empty({ icon: ic = 'inbox', title, text, action }) {
  return h('div.empty', h('div.em-icon', icon(ic)), h('h3', title), text ? h('p', text) : null, action || null);
}
export function skeleton(n = 3, height = 150) {
  return h('div.grid.cards', Array.from({ length: n }, () => h('div.skeleton', { style: { height: `${height}px` } })));
}
export function errorBox(e, retry) {
  return h('div.notice.err', icon('alert'), h('div.stack.s', h('div', e.message || String(e)), retry ? h('div', h('button.btn.sm', { on: { click: retry } }, icon('refresh', 's'), 'Réessayer')) : null));
}

// En-tête de page relié au vocabulaire du moteur d'identité.
export function pageHead({ module, title, lead, actions, back }) {
  const v = module ? vocab('module', module) : null;
  const name = title || (v && v.label) || '';
  const eyebrow = v && v.functional && v.functional !== name ? v.functional : null;
  return h('header.page-head',
    h('div',
      back ? link(back.href, { class: 'eyebrow' }, icon('arrow-left', 's'), back.label) : eyebrow ? h('div.eyebrow', icon(moduleIcon(module), 's'), eyebrow) : null,
      h('h1', name),
      lead ? h('p.lead', lead) : (v && v.tagline && !title ? h('p.lead', v.tagline) : null),
      v && v.previousLabel ? h('p.faint.small', `Anciennement « ${v.previousLabel} »`) : null),
    actions ? h('div.actions', actions) : null);
}
export const MODULE_ICONS = {
  'module.dashboard': 'gauge', 'module.marketplace': 'store', 'module.workspace': 'layers', 'module.studio': 'wand', 'module.connections': 'phone',
  'module.knowledge': 'book', 'module.ai': 'cpu', 'module.activity': 'pulse', 'module.settings': 'settings', 'module.admin': 'shield'
};
export const moduleIcon = (m) => MODULE_ICONS[m] || 'spark';

// Carte d'agent de la marketplace : portrait, nom KEWA, rôle, compétences, indicateurs réels.
export const agentHref = (a) => `/agents/${a.slug}`;
export function agentCard(a, { onFav } = {}) {
  const cat = a.category ? vocab('category', a.category) : null;
  const p = a.persona || {};
  const fav = onFav ? h('button.btn.ghost.sm.icon-only.fav-btn', { 'aria-pressed': a.favorite ? 'true' : 'false', 'aria-label': a.favorite ? 'Retirer des favoris' : 'Ajouter aux favoris',
    on: { click: async (e) => { e.preventDefault(); e.stopPropagation(); const b = e.currentTarget; const on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', String(on)); try { await onFav(a, on); } catch (x) { b.setAttribute('aria-pressed', String(!on)); } } } }, icon('heart')) : null;
  const img = a.icon && a.icon.avatar ? h('img', { src: a.icon.avatar, alt: '', loading: 'lazy', decoding: 'async', width: 400, height: 400 }) : h('div.ac-fallback', avatar(a.icon, 'xl'));
  return link(agentHref(a), { class: 'card link agent-card', 'aria-label': `${a.name}${p.role ? `, ${p.role}` : ''}` },
    h('div.ac-visual', img,
      a.official ? h('span.tag.brand.ac-status', icon('shield-check', 's'), 'Officiel') : h('span.tag.ac-status', 'Communauté'), fav),
    h('div.ac-body',
      h('div', h('div.ac-name', a.name), h('div.ac-tag', p.role || a.tagline || '')),
      h('p.ac-desc', a.description || ''),
      p.skills && p.skills.length ? h('div.ac-skills', p.skills.slice(0, 3).map((s) => h('span', s))) : null,
      h('div.ac-foot',
        cat ? h('span.nowrap', { title: cat.label }, cat.functional || cat.label) : null,
        h('span.spacer'),
        a.ratings ? h('span.row.tight', icon('star', 's fill'), `${Number(a.rating).toFixed(1)}`) : null,
        h('span.nowrap', `${num(a.installs)} adoption${a.installs > 1 ? 's' : ''}`))));
}

// ---------- Champs de formulaire ----------
let uid = 0;
const fid = () => `f${++uid}`;
export function field({ label, hint, required, control, error }) {
  const id = control.id || (control.id = fid());
  return h('div.field', label ? h('label', { for: id, class: required ? 'req' : '' }, label) : null, control, hint ? h('div.hint', hint) : null, error ? h('div.err', error) : null);
}
export const input = (props = {}) => h('input.input', { type: 'text', ...props });
export const textarea = (props = {}) => { const { value, ...rest } = props; const t = h('textarea.textarea', rest); if (value !== undefined && value !== null) t.value = value; return t; };
export function select(options, value, props = {}) {
  return h('select.select', props, options.map((o) => { const [v, l] = Array.isArray(o) ? o : [o, o]; return h('option', { value: v, selected: String(v) === String(value) }, l); }));
}
// Nom d'agent « KEWA + mot anglais court » : préfixe fixe, un seul mot saisi, suggestions libres.
export function brandName(value, suggestions = [], onChange) {
  const start = String(value || '').replace(/^\s*kewa\s+/i, '').trim();
  const inp = h('input.input', { type: 'text', value: /^[A-Za-z]{0,10}$/.test(start) ? start : '', maxlength: 10, autocomplete: 'off', spellcheck: 'false', placeholder: 'Scout', 'aria-label': 'Mot anglais après KEWA', pattern: '[A-Za-z]{3,10}' });
  const err = h('div.err-text.tiny');
  const word = () => { const w = inp.value.trim(); return w ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : ''; };
  const check = () => {
    const w = inp.value.trim();
    err.textContent = !w ? '' : !/^[A-Za-z]+$/.test(w) ? 'Lettres sans accent uniquement, un seul mot.' : w.length < 3 ? '3 lettres minimum.' : '';
    if (onChange) onChange(word());
  };
  inp.addEventListener('input', check);
  inp.addEventListener('blur', () => { if (word()) inp.value = word(); });
  const chips = suggestions.length ? h('div.name-suggest', suggestions.slice(0, 8).map((s) => h('button.chip', { type: 'button', on: { click: () => { inp.value = s; check(); inp.dispatchEvent(new Event('input')); } } }, s))) : null;
  const el = h('div.brand-name', h('div.bn-row', h('span.bn-prefix', 'KEWA'), inp), err, chips);
  return { el, input: inp, word, full: () => (word() ? `KEWA ${word()}` : ''), valid: () => /^[A-Za-z]{3,10}$/.test(inp.value.trim()) };
}
export function toggle(label, checked, onChange) {
  const inp = h('input', { type: 'checkbox', checked, on: { change: (e) => onChange && onChange(e.target.checked) } });
  const el = h('label.switch', inp, h('span.track'), h('span', label));
  el.input = inp;
  return el;
}
export function seg(options, value, onChange) {
  const el = h('div.seg', { role: 'group' });
  for (const [v, l] of options) {
    el.appendChild(h('button', { type: 'button', 'aria-pressed': String(v === value), on: { click: () => { for (const b of el.children) b.setAttribute('aria-pressed', 'false'); el.querySelector(`[data-v="${CSS.escape(v)}"]`).setAttribute('aria-pressed', 'true'); onChange(v); } }, dataset: { v } }, l));
  }
  return el;
}
export function listEditor(values = [], { placeholder = 'Ajouter…', max = 40 } = {}) {
  const box = h('div.list-editor');
  const add = (v = '') => {
    if (box.children.length >= max) return;
    const inp = input({ value: v, placeholder });
    const row = h('div.li', inp, h('button.btn.ghost.sm.icon-only', { type: 'button', 'aria-label': 'Retirer', on: { click: () => row.remove() } }, icon('x', 's')));
    box.insertBefore(row, addBtn);
    return inp;
  };
  const addBtn = h('button.btn.sm', { type: 'button', on: { click: () => { const i = add(); i && i.focus(); } } }, icon('plus', 's'), 'Ajouter');
  box.appendChild(addBtn);
  for (const v of values) add(v);
  box.read = () => [...box.querySelectorAll('input')].map((i) => i.value.trim()).filter(Boolean);
  return box;
}
const DAYS = [['mon', 'Lundi'], ['tue', 'Mardi'], ['wed', 'Mercredi'], ['thu', 'Jeudi'], ['fri', 'Vendredi'], ['sat', 'Samedi'], ['sun', 'Dimanche']];
export function hoursEditor(value) {
  const v = value && typeof value === 'object' ? value : {};
  const box = h('div.hours');
  const rows = [];
  for (const [k, label] of DAYS) {
    const d = v[k] || null;
    const open = h('input.input', { type: 'time', value: d ? d.open : '08:00', 'aria-label': `${label} ouverture` });
    const close = h('input.input', { type: 'time', value: d ? d.close : '18:00', 'aria-label': `${label} fermeture` });
    const t = toggle('', !!d, (on) => { open.disabled = close.disabled = !on; });
    open.disabled = close.disabled = !d;
    box.append(h('span', label), t, open, close);
    rows.push([k, t.input, open, close]);
  }
  box.read = () => {
    const out = {};
    for (const [k, t, o, c] of rows) out[k] = t.checked ? { open: o.value, close: c.value } : null;
    return out;
  };
  return box;
}

// Formulaire généré à partir du schéma de configuration d'un agent.
export function configForm(schema = [], values = {}, { missing = [] } = {}) {
  const readers = {};
  const el = h('div');
  for (const f of schema) {
    const v = values[f.key] !== undefined ? values[f.key] : f.default;
    let control, read;
    switch (f.type) {
      case 'textarea': control = textarea({ value: v ?? '', maxlength: f.max || 1200, rows: 4 }); read = () => control.value.trim(); break;
      case 'number': control = input({ type: 'number', value: v ?? '', min: f.min, max: f.max, step: 'any' }); read = () => control.value === '' ? null : Number(control.value); break;
      case 'select': control = select(f.options || [], v ?? ''); read = () => control.value; break;
      case 'toggle': { const t = toggle(f.label, !!v); control = t; read = () => t.input.checked; break; }
      case 'list': control = listEditor(Array.isArray(v) ? v : []); read = () => control.read(); break;
      case 'hours': control = hoursEditor(v); read = () => control.read(); break;
      default: control = input({ value: v ?? '', maxlength: f.max || 200 }); read = () => control.value.trim();
    }
    readers[f.key] = read;
    const miss = missing.includes(f.label) || missing.includes(f.key);
    if (f.type === 'toggle') el.appendChild(h('div.field', control, f.hint ? h('div.hint', f.hint) : null));
    else el.appendChild(field({ label: f.label, hint: f.hint, required: f.required, control, error: miss ? 'À compléter.' : null }));
  }
  el.read = () => Object.fromEntries(Object.entries(readers).map(([k, r]) => [k, r()]));
  return el;
}

// ---------- Onglets ----------
export function tabs(defs, current, onChange) {
  const el = h('div.tabs', { role: 'tablist' });
  for (const [k, label, ic] of defs) {
    el.appendChild(h('button', { role: 'tab', type: 'button', 'aria-selected': String(k === current), dataset: { k },
      on: { click: () => { for (const b of el.children) b.setAttribute('aria-selected', String(b.dataset.k === k)); onChange(k); } } }, ic ? icon(ic, 's') : null, label));
  }
  return el;
}

// ---------- Graphique : une série, barres fines, infobulle, vue tableau ----------
export function barChart(series, { key = 'messages_in', label = 'Messages reçus' } = {}) {
  const wrap = h('div.chart');
  const W = 700, H = 180, pad = { l: 34, r: 6, t: 10, b: 22 };
  const max = Math.max(1, ...series.map((d) => d[key] || 0));
  const nice = (() => { const p = Math.pow(10, Math.floor(Math.log10(max))); const m = max / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p; })();
  const ns = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(ns, 'svg');
  s.setAttribute('viewBox', `0 0 ${W} ${H}`); s.setAttribute('role', 'img'); s.setAttribute('aria-label', `${label} par jour`);
  const mk = (tag, attrs) => { const e = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; };
  const iw = W - pad.l - pad.r, ih = H - pad.t - pad.b;
  for (const f of [0, 0.5, 1]) {
    const y = pad.t + ih - ih * f;
    s.appendChild(mk('line', { x1: pad.l, x2: W - pad.r, y1: y, y2: y, class: 'grid-line' }));
    if (!Number.isInteger(nice * f)) continue; // pas de graduation fractionnaire pour des comptes
    const t = mk('text', { x: pad.l - 6, y: y + 4, 'text-anchor': 'end', class: 'axis-label' }); t.textContent = num(nice * f); s.appendChild(t);
  }
  const bw = iw / series.length;
  const barW = Math.max(3, Math.min(22, bw - 4));
  const tip = h('div.tooltip'); tip.hidden = true;
  const bars = [];
  series.forEach((d, i) => {
    const v = d[key] || 0;
    const bh = v ? Math.max(2, (v / nice) * ih) : 0;
    const x = pad.l + i * bw + (bw - barW) / 2;
    const y = pad.t + ih - bh;
    const r = Math.min(4, barW / 2, bh);
    const path = bh ? `M${x},${pad.t + ih} V${y + r} Q${x},${y} ${x + r},${y} H${x + barW - r} Q${x + barW},${y} ${x + barW},${y + r} V${pad.t + ih} Z` : '';
    const b = mk('path', { d: path, class: 'bar' });
    s.appendChild(b); bars.push(b);
    if (i % Math.ceil(series.length / 7) === 0 || i === series.length - 1) {
      const t = mk('text', { x: x + barW / 2, y: H - 4, 'text-anchor': 'middle', class: 'axis-label' });
      t.textContent = new Date(`${d.day}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
      s.appendChild(t);
    }
    const hit = mk('rect', { x: pad.l + i * bw, y: pad.t, width: bw, height: ih, class: 'hit' });
    hit.addEventListener('pointerenter', () => {
      bars.forEach((o, j) => o.classList.toggle('dim', j !== i));
      tip.hidden = false;
      tip.textContent = `${new Date(`${d.day}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })} · ${num(v)} ${label.toLowerCase()}`;
      const rect = s.getBoundingClientRect();
      tip.style.left = `${((x + barW / 2) / W) * rect.width}px`;
      tip.style.top = `${(y / H) * rect.height}px`;
    });
    s.appendChild(hit);
  });
  s.addEventListener('pointerleave', () => { tip.hidden = true; bars.forEach((o) => o.classList.remove('dim')); });
  wrap.append(s, tip);
  return wrap;
}
export function seriesTable(series, cols) {
  return h('div.table-wrap', h('table.table', h('thead', h('tr', h('th', 'Jour'), cols.map(([, l]) => h('th.num', l)))),
    h('tbody', [...series].reverse().map((d) => h('tr', h('td', new Date(`${d.day}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })), cols.map(([k]) => h('td.num', num(d[k]))))))));
}

export function activityItem(ev) {
  const lvl = ev.level === 'success' ? 'ok' : ev.level === 'warn' ? 'warn' : ev.level === 'error' ? 'error' : '';
  const ic = /whatsapp/.test(ev.type) ? 'phone' : /order|booking|ticket|lead|followup/.test(ev.type) ? 'inbox' : /studio/.test(ev.type) ? 'wand' : /handoff|notify/.test(ev.type) ? 'bell' : /agent/.test(ev.type) ? 'bot' : 'pulse';
  return h('div.list-item', h('div.timeline-icon', { class: lvl }, icon(ic)), h('div.li-main', h('div', ev.message), h('div.li-meta', ago(ev.created_at || ev.at))));
}

export { stagger, store };
