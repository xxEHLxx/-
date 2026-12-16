import { $, $$, html } from './env.js';
import { stopScroll, startScroll } from './scroll.js';

/* ——— Menu (mobile et tablette) ——— */
export function initMenu() {
  const toggle = $('[data-menu-toggle]');
  const menu = $('[data-menu]');
  if (!toggle || !menu) return;
  const close = $('[data-menu-close]', menu);
  let open = false;

  const focusables = () => $$('a, button', menu);

  const setOpen = (next) => {
    if (next === open) return;
    open = next;
    toggle.setAttribute('aria-expanded', String(open));
    html.classList.toggle('menu-open', open);
    if (open) {
      menu.hidden = false;
      requestAnimationFrame(() => menu.classList.add('is-open'));
      stopScroll();
      $('.menu__link', menu)?.focus();
    } else {
      menu.classList.remove('is-open');
      menu.hidden = true;
      startScroll();
      toggle.focus();
    }
  };

  toggle.addEventListener('click', () => setOpen(true));
  close?.addEventListener('click', () => setOpen(false));
  document.addEventListener('keydown', (e) => {
    if (!open) return;
    if (e.key === 'Escape') setOpen(false);
    if (e.key === 'Tab') {
      const f = focusables();
      const i = f.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) {
        e.preventDefault();
        f[f.length - 1].focus();
      } else if (!e.shiftKey && i === f.length - 1) {
        e.preventDefault();
        f[0].focus();
      }
    }
  });
  window.matchMedia('(min-width: 861px)').addEventListener('change', (e) => e.matches && setOpen(false));
  $$('a', menu).forEach((a) =>
    a.addEventListener('click', (e) => {
      if (a.getAttribute('aria-current') === 'page') {
        e.preventDefault();
        setOpen(false);
      }
    }),
  );
}

/* ——— Notification ——— */
let toastTimer;
export function toast(message) {
  const el = $('[data-toast]');
  if (!el) return;
  el.textContent = message;
  el.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('is-visible'), 2600);
}

/* ——— Copie de l'adresse e-mail ——— */
async function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  const ok = document.execCommand('copy');
  ta.remove();
  if (!ok) throw new Error('copy failed');
}

export function initCopy() {
  $$('[data-copy]').forEach((btn) => {
    const label = btn.textContent;
    btn.addEventListener('click', async () => {
      const text = btn.dataset.copy;
      try {
        await copyText(text);
        btn.textContent = 'Adresse copiée';
        toast('Adresse copiée dans le presse-papiers');
        setTimeout(() => (btn.textContent = label), 2400);
      } catch {
        toast(`Copie impossible. Adresse : ${text}`);
      }
    });
  });
}
