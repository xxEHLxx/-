import { gsap, ScrollTrigger, motion, $, $$ } from './env.js';

/** Pages projet : démonstrations propres à chaque projet. */
export function initProject() {
  if (!$('[data-project]')) return;
  initTerminal();
  initGroove();
  initSteps();
}

/* Agent IA : l'instruction s'écrit, puis les lignes suivantes apparaissent */
function initTerminal() {
  const term = $('[data-terminal]');
  if (!term || !motion) return;
  const lines = $$('.term__line', term);
  const first = $('.term__line--in .term__txt', term);
  const full = first.textContent;
  gsap.set(lines.slice(1), { opacity: 0 });
  ScrollTrigger.create({
    trigger: term,
    start: 'top 80%',
    once: true,
    onEnter: () => {
      const tl = gsap.timeline();
      const o = { n: 0 };
      tl.fromTo(
        o,
        { n: 0 },
        {
          n: full.length,
          duration: Math.min(1.6, full.length * 0.03),
          ease: 'none',
          onUpdate: () => {
            first.textContent = full.slice(0, Math.round(o.n));
          },
        },
      );
      tl.fromTo(lines.slice(1), { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: 0.45, stagger: 0.35, ease: 'power2.out' }, '+=0.2');
    },
  });
}

/* Sillon : spirale modulée, réglable */
function initGroove() {
  const root = $('[data-groove]');
  if (!root) return;
  const path = $('[data-groove-path]', root);
  const inputs = Object.fromEntries($$('[data-groove-input]', root).map((i) => [i.dataset.grooveInput, i]));
  const outs = Object.fromEntries($$('[data-groove-out]', root).map((o) => [o.dataset.grooveOut, o]));

  const render = () => {
    const freq = Number(inputs.freq.value);
    const amp = Number(inputs.amp.value);
    const turns = Number(inputs.turns.value);
    outs.freq.value = outs.freq.textContent = String(freq);
    outs.amp.value = outs.amp.textContent = amp.toFixed(1);
    outs.turns.value = outs.turns.textContent = String(turns);
    const r0 = 64, r1 = 166;
    const steps = Math.round(turns * 180);
    let d = '';
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const th = t * turns * Math.PI * 2;
      const env = 0.4 + 0.6 * Math.abs(Math.sin(th * 0.5 + 0.6));
      const r = r0 + (r1 - r0) * t + amp * env * Math.sin(freq * th);
      d += `${k ? 'L' : 'M'}${(200 + r * Math.cos(th)).toFixed(2)} ${(200 + r * Math.sin(th)).toFixed(2)}`;
    }
    path.setAttribute('d', d);
  };
  Object.values(inputs).forEach((i) => i.addEventListener('input', render));
  render();
}

/* Schémas en étapes : chaque étape apparaît à son tour */
function initSteps() {
  if (!motion) return;
  $$('[data-steps]').forEach((list) => {
    const items = $$(':scope > li', list);
    gsap.set(items, { opacity: 0, y: 8 });
    ScrollTrigger.create({
      trigger: list,
      start: 'top 82%',
      once: true,
      onEnter: () => gsap.to(items, { opacity: 1, y: 0, duration: 0.5, stagger: 0.18, ease: 'power2.out' }),
    });
  });
}
