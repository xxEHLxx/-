import { gsap, motion, $, html } from './env.js';

const KEY = 'eh:nav';
const curtain = () => $('[data-curtain]');

const isInternal = (a, e) => {
  if (!a || e.defaultPrevented) return false;
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return false;
  if (a.target && a.target !== '_self') return false;
  if (a.hasAttribute('download')) return false;
  const href = a.getAttribute('href');
  if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:')) return false;
  const url = new URL(a.href, location.href);
  if (url.origin !== location.origin) return false;
  // Même page, seule l'ancre change : comportement natif
  if (url.pathname === location.pathname && url.search === location.search) return false;
  return url;
};

/** Sortie de page : le rideau monte, puis la navigation a lieu. */
export function initTransitions() {
  if (!motion) return;
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a');
    const url = isInternal(a, e);
    if (!url) return;
    e.preventDefault();
    const el = curtain();
    const panel = el.querySelector('.curtain__panel');
    const mark = el.querySelector('.curtain__mark');
    try {
      sessionStorage.setItem(KEY, '1');
    } catch {}
    el.style.visibility = 'visible';
    gsap
      .timeline({ onComplete: () => location.assign(url.href) })
      .fromTo(panel, { yPercent: 100 }, { yPercent: 0, duration: 0.7, ease: 'expo.inOut' })
      .fromTo(mark, { opacity: 0, scale: 0.8 }, { opacity: 1, scale: 1, duration: 0.3, ease: 'power2.out' }, '-=0.25');
  });

  // Retour arrière depuis le cache : la page doit réapparaître sans rideau
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) resetCurtain();
  });
}

function resetCurtain() {
  const el = curtain();
  if (!el) return;
  gsap.set(el.querySelectorAll('.curtain__panel, .curtain__mark'), { clearProps: 'all' });
  el.style.visibility = '';
  html.classList.remove('is-arriving');
}

/** Arrivée sur une page après une navigation interne : le rideau se retire. */
export function playArrival() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {}
  if (!html.classList.contains('is-arriving')) return Promise.resolve();
  const el = curtain();
  if (!motion) {
    html.classList.remove('is-arriving');
    return Promise.resolve();
  }
  const panel = el.querySelector('.curtain__panel');
  const mark = el.querySelector('.curtain__mark');
  return new Promise((resolve) => {
    gsap
      .timeline({
        onComplete: () => {
          html.classList.remove('is-arriving');
          gsap.set([panel, mark], { clearProps: 'all' });
          el.style.visibility = '';
        },
      })
      .to(mark, { opacity: 0, duration: 0.25, ease: 'power1.out' })
      .to(panel, { yPercent: -100, duration: 0.9, ease: 'expo.inOut' }, 0.05)
      .add(resolve, 0.45);
  });
}
