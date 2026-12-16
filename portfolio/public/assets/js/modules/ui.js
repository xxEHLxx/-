import { gsap, motion, finePointer, reducedMotion, $, $$, html } from './env.js';
import { scrollToTop, stopScroll, startScroll } from './scroll.js';

/* ——— Curseur personnalisé (pointeur fin uniquement) ——— */
export function initCursor() {
  const el = $('[data-cursor-el]');
  if (!el || !finePointer || reducedMotion || !motion) return;
  html.classList.add('has-cursor');
  const dot = $('.cursor__dot', el);
  const ring = $('.cursor__ring', el);
  const label = $('[data-cursor-label]', el);
  const dx = gsap.quickTo(dot, 'x', { duration: 0.08, ease: 'power3' });
  const dy = gsap.quickTo(dot, 'y', { duration: 0.08, ease: 'power3' });
  const rx = gsap.quickTo(ring, 'x', { duration: 0.45, ease: 'power3' });
  const ry = gsap.quickTo(ring, 'y', { duration: 0.45, ease: 'power3' });
  let visible = false;

  window.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType !== 'mouse') return;
      if (!visible) {
        gsap.set([dot, ring], { x: e.clientX, y: e.clientY });
        el.classList.remove('is-hidden');
        visible = true;
      }
      dx(e.clientX);
      dy(e.clientY);
      rx(e.clientX);
      ry(e.clientY);
    },
    { passive: true },
  );
  document.addEventListener('pointerleave', () => {
    el.classList.add('is-hidden');
    visible = false;
  });
  window.addEventListener('pointerdown', () => el.classList.add('is-down'));
  window.addEventListener('pointerup', () => el.classList.remove('is-down'));

  const interactive = 'a, button, input, label, [role="tab"], [data-cursor]';
  document.addEventListener('pointerover', (e) => {
    const t = e.target.closest(interactive);
    if (!t) return;
    const text = t.closest('[data-cursor]')?.dataset.cursor;
    if (text) {
      label.textContent = text;
      el.classList.add('is-label');
    } else el.classList.add('is-link');
  });
  document.addEventListener('pointerout', (e) => {
    const t = e.target.closest(interactive);
    if (!t || (e.relatedTarget && t.contains(e.relatedTarget))) return;
    el.classList.remove('is-link', 'is-label');
  });
}

/* ——— Menu plein écran ——— */
export function initMenu() {
  const toggle = $('[data-menu-toggle]');
  const menu = $('[data-menu]');
  if (!toggle || !menu) return;
  const bg = $('.menu__bg', menu);
  const items = $$('.menu__item > a, .menu__foot', menu);
  let open = false;
  let tl = null;

  const focusables = () => [toggle, ...$$('a', menu)];

  const setOpen = (next) => {
    if (next === open) return;
    open = next;
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Fermer le menu' : 'Ouvrir le menu');
    html.classList.toggle('menu-open', open);
    tl?.kill();
    if (open) {
      menu.hidden = false;
      stopScroll();
      if (motion) {
        tl = gsap
          .timeline()
          .fromTo(bg, { clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0% 0)', duration: 0.8, ease: 'expo.inOut' })
          .fromTo(items, { yPercent: 100, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 0.9, stagger: 0.06, ease: 'expo.out' }, 0.35);
      } else {
        bg.style.clipPath = 'none';
      }
      requestAnimationFrame(() => $('a', menu)?.focus());
    } else {
      const done = () => {
        menu.hidden = true;
        startScroll();
      };
      if (motion) {
        tl = gsap
          .timeline({ onComplete: done })
          .to(items, { opacity: 0, duration: 0.25 })
          .to(bg, { clipPath: 'inset(0 0 100% 0)', duration: 0.6, ease: 'expo.inOut' }, 0.1);
      } else done();
      toggle.focus();
    }
  };

  toggle.setAttribute('aria-label', 'Ouvrir le menu');
  toggle.addEventListener('click', () => setOpen(!open));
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
  // Passage en affichage large : le menu se ferme
  window.matchMedia('(min-width: 961px)').addEventListener('change', (e) => e.matches && setOpen(false));
  // Lien vers la page courante : simple fermeture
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
    btn.addEventListener('click', async () => {
      const text = btn.dataset.copy;
      try {
        await copyText(text);
        btn.classList.add('is-copied');
        toast('Adresse copiée dans le presse-papiers');
        setTimeout(() => btn.classList.remove('is-copied'), 2400);
      } catch {
        toast(`Copie impossible — adresse : ${text}`);
      }
    });
  });
}

/* ——— Horloges (heure d'Orléans) ——— */
export function initClocks() {
  const short = $$('[data-clock]');
  const long = $$('[data-clock-long]');
  if (!short.length && !long.length) return;
  const fShort = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' });
  const fLong = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris', timeZoneName: 'short' });
  const iso = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Paris' });
  const tick = () => {
    const now = new Date();
    short.forEach((el) => {
      el.textContent = fShort.format(now);
      el.dateTime = iso.format(now).replace(' ', 'T');
    });
    long.forEach((el) => {
      el.textContent = `${fLong.format(now)} — ${'Orléans'}`;
      el.dateTime = iso.format(now).replace(' ', 'T');
    });
  };
  tick();
  // Mise à jour alignée sur le changement de minute
  setTimeout(() => {
    tick();
    setInterval(tick, 60000);
  }, 60000 - (Date.now() % 60000) + 50);
}

/* ——— Retour en haut ——— */
export function initToTop() {
  $$('[data-to-top]').forEach((b) => b.addEventListener('click', scrollToTop));
}

/* ——— Boutons magnétiques ——— */
export function initMagnetic() {
  if (!finePointer || !motion) return;
  $$('.btn, .footer__mail, .menu-toggle').forEach((el) => {
    const xTo = gsap.quickTo(el, 'x', { duration: 0.6, ease: 'power3' });
    const yTo = gsap.quickTo(el, 'y', { duration: 0.6, ease: 'power3' });
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      xTo((e.clientX - (r.left + r.width / 2)) * 0.18);
      yTo((e.clientY - (r.top + r.height / 2)) * 0.3);
    });
    el.addEventListener('pointerleave', () => {
      xTo(0);
      yTo(0);
    });
  });
}
