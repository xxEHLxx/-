/**
 * Composants d'interface génériques : notifications éphémères, menus, fenêtres modales.
 * Accessibles au clavier (Échap, Tab piégé dans les modales, retour du focus).
 */
import { h, icon, clear } from './dom.js';

/* ------------------------------------------------------------------ */
/* Notifications éphémères                                             */
/* ------------------------------------------------------------------ */
export function toast(message, { error = false, action, duration = 4200 } = {}) {
  const root = document.getElementById('toasts');
  const el = h(`div.toast${error ? '.error' : ''}`, { role: error ? 'alert' : 'status' },
    h('span.grow', message),
    action ? h('button.btn', { type: 'button', onclick: () => { action.run(); close(); } }, action.label) : null);
  root.append(el);
  const timer = setTimeout(close, duration);
  function close() {
    clearTimeout(timer);
    el.classList.add('leaving');
    setTimeout(() => el.remove(), 260);
  }
  return close;
}
export const toastError = (err) => toast(err?.message || String(err), { error: true, duration: 6000 });

/* ------------------------------------------------------------------ */
/* Menus contextuels                                                   */
/* ------------------------------------------------------------------ */
let openMenu = null;

export function closeMenu() {
  if (!openMenu) return;
  const { el, anchor, cleanup } = openMenu;
  openMenu = null;
  cleanup();
  el.remove();
  anchor?.setAttribute('aria-expanded', 'false');
}

/**
 * Ouvre un menu ancré sur un bouton. items : [{ label, icon, onClick, danger, href }] | 'sep' | Node.
 */
export function showMenu(anchor, items, { className = '', align = 'end' } = {}) {
  if (openMenu?.anchor === anchor) { closeMenu(); return null; }
  closeMenu();
  const el = h(`div.menu${className ? `.${className}` : ''}`, { role: 'menu' });
  for (const it of items) {
    if (!it) continue;
    if (it === 'sep') { el.append(h('div.menu-sep', { role: 'separator' })); continue; }
    if (it instanceof Node) { el.append(it); continue; }
    const attrs = { role: 'menuitem', class: `menu-item${it.danger ? ' danger' : ''}` };
    const content = [it.icon ? icon(it.icon) : null, h('span.grow', it.label), it.hint ? h('span.faint.small', it.hint) : null];
    const node = it.href
      ? h('a', { ...attrs, href: it.href, onclick: () => closeMenu() }, content)
      : h('button', { ...attrs, type: 'button', onclick: async () => { closeMenu(); await it.onClick?.(); } }, content);
    el.append(node);
  }
  document.body.append(el);
  position(el, anchor, align);
  anchor.setAttribute('aria-expanded', 'true');
  const onDown = (e) => { if (!el.contains(e.target) && !anchor.contains(e.target)) closeMenu(); };
  const onKey = (e) => {
    if (e.key === 'Escape') { closeMenu(); anchor.focus(); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const list = [...el.querySelectorAll('.menu-item')];
      const i = list.indexOf(document.activeElement);
      const n = e.key === 'ArrowDown' ? (i + 1) % list.length : (i - 1 + list.length) % list.length;
      list[n]?.focus();
      e.preventDefault();
    }
  };
  const onScroll = () => closeMenu();
  setTimeout(() => {
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onScroll);
  });
  openMenu = { el, anchor, cleanup: () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey); window.removeEventListener('resize', onScroll); } };
  el.querySelector('.menu-item')?.focus({ preventScroll: true });
  return el;
}

function position(el, anchor, align) {
  const r = anchor.getBoundingClientRect();
  const w = el.offsetWidth; const hgt = el.offsetHeight;
  let left = align === 'start' ? r.left : r.right - w;
  left = Math.max(8, Math.min(left, innerWidth - w - 8));
  let top = r.bottom + 6;
  if (top + hgt > innerHeight - 8) top = Math.max(8, r.top - hgt - 6);
  el.style.left = `${left}px`;
  el.style.top = `${top}px`;
}

/* ------------------------------------------------------------------ */
/* Fenêtres modales                                                    */
/* ------------------------------------------------------------------ */
export function modal({ title, content, wide = false, onClose } = {}) {
  const previous = document.activeElement;
  const body = h('div.modal-body');
  const closeBtn = h('button.icon-btn', { type: 'button', 'aria-label': 'Fermer', onclick: () => close() }, icon('close'));
  const box = h(`div.modal${wide ? '.modal-wide' : ''}`, { role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('div.modal-head', h('h2', title), closeBtn), body);
  const backdrop = h('div.modal-backdrop', { onclick: (e) => { if (e.target === backdrop) close(); } }, box);
  const onKey = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    if (e.key === 'Tab') {
      const f = [...box.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter((x) => !x.disabled && x.offsetParent);
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { f.at(-1).focus(); e.preventDefault(); }
      else if (!e.shiftKey && document.activeElement === f.at(-1)) { f[0].focus(); e.preventDefault(); }
    }
  };
  document.addEventListener('keydown', onKey, true);
  document.body.append(backdrop);
  document.body.style.overflow = 'hidden';
  let closed = false;
  function close(result) {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey, true);
    backdrop.remove();
    if (!document.querySelector('.modal-backdrop')) document.body.style.overflow = '';
    previous?.focus?.({ preventScroll: true });
    onClose?.(result);
  }
  const api = { close, body, box, setContent: (c) => { clear(body); body.append(c); } };
  if (content) body.append(typeof content === 'function' ? content(api) : content);
  setTimeout(() => (box.querySelector('[autofocus], input, textarea, select, .btn-primary') || closeBtn).focus(), 30);
  return api;
}

/** Confirmation : résout true/false. */
export function confirmDialog({ title, message, confirmLabel = 'Confirmer', danger = false, requireText }) {
  return new Promise((resolve) => {
    let ok = false;
    const m = modal({
      title,
      onClose: () => resolve(ok),
      content: (api) => {
        const input = requireText ? h('input.input', { 'aria-label': `Saisissez ${requireText}`, autocomplete: 'off', placeholder: requireText }) : null;
        const btn = h(`button.btn.${danger ? 'btn-danger' : 'btn-primary'}`, { type: 'button', disabled: Boolean(requireText), onclick: () => { ok = true; api.close(); } }, confirmLabel);
        input?.addEventListener('input', () => { btn.disabled = input.value.trim() !== requireText; });
        return h('div',
          h('p.muted', message),
          input ? h('div.field', h('label.label', `Pour confirmer, saisissez « ${requireText} »`), input) : null,
          h('div.form-actions', h('button.btn.btn-ghost', { type: 'button', onclick: () => api.close() }, 'Annuler'), btn));
      },
    });
    return m;
  });
}

/** Bouton qui affiche un état de chargement pendant une action asynchrone. */
export async function busy(btn, fn) {
  if (btn.disabled) return undefined;
  btn.disabled = true;
  btn.setAttribute('aria-busy', 'true');
  try { return await fn(); } finally { btn.disabled = false; btn.removeAttribute('aria-busy'); }
}

/** Formulaire : retourne un élément d'erreur à placer en tête, mis à jour par showError. */
export function formError() {
  const el = h('div.form-error', { role: 'alert', hidden: true });
  return {
    el,
    show(msg) { el.textContent = msg; el.hidden = false; el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); },
    hide() { el.hidden = true; },
  };
}
