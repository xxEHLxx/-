import { gsap, motion, $, $$, html } from './env.js';

/**
 * Introduction (première visite de la session) :
 * compteur synchronisé avec le chargement des polices, tracé d'une courbe
 * de Lissajous, révélation lettre par lettre du nom, puis ouverture.
 * Un clic ou une touche permet de la passer.
 */
export function playIntro() {
  const el = $('[data-intro]');
  if (!el || !html.classList.contains('is-intro')) return Promise.resolve(false);
  try {
    sessionStorage.setItem('eh:intro', '1');
  } catch {}
  if (!motion) {
    html.classList.remove('is-intro');
    return Promise.resolve(false);
  }

  const chars = $$('.intro__char', el);
  const count = $('[data-intro-count]', el);
  const bar = $('[data-intro-bar]', el);
  const curve = $('.intro__curve path', el);
  const rows = $$('.intro__row', el);
  const counter = { v: 0 };
  const fontsReady = document.fonts?.ready ?? Promise.resolve();

  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      window.removeEventListener('keydown', skip);
      el.removeEventListener('pointerdown', skip);
      html.classList.remove('is-intro');
      el.remove();
    };

    const tl = gsap.timeline({ paused: true });
    gsap.set(chars, { y: 0, yPercent: 110 });
    tl.from(rows, { opacity: 0, y: 8, duration: 0.6, stagger: 0.08, ease: 'power2.out' }, 0)
      .to(curve, { strokeDashoffset: 0, duration: 1.6, ease: 'power2.inOut' }, 0.1)
      .to(chars, { yPercent: 0, duration: 1, stagger: 0.035, ease: 'expo.out' }, 0.35)
      .to(counter, {
        v: 100,
        duration: 1.5,
        ease: 'power2.inOut',
        onUpdate: () => {
          count.textContent = String(Math.round(counter.v)).padStart(3, '0');
        },
      }, 0.1)
      .to(bar, { scaleX: 1, duration: 1.5, ease: 'power2.inOut' }, 0.1)
      .addLabel('out', '+=0.15')
      .to(chars, { yPercent: -110, duration: 0.7, stagger: 0.02, ease: 'expo.in' }, 'out')
      .to([curve.parentNode, ...rows], { opacity: 0, duration: 0.4 }, 'out')
      .to(el, { clipPath: 'inset(0 0 100% 0)', duration: 0.9, ease: 'expo.inOut' }, 'out+=0.45')
      .add(() => resolve(true), 'out+=0.75')
      .add(finish);

    const skip = () => {
      if (tl.progress() < tl.labels.out / tl.duration()) tl.seek('out');
    };
    window.addEventListener('keydown', skip);
    el.addEventListener('pointerdown', skip);

    // Démarre quand les polices sont prêtes (maximum 1,2 s d'attente)
    Promise.race([fontsReady, new Promise((r) => setTimeout(r, 1200))]).then(() => {
      gsap.set(el, { clipPath: 'inset(0 0 0% 0)' });
      tl.play();
    });
  });
}
