import { gsap, ScrollTrigger, motion, $, $$ } from './env.js';

/** Pages projet : profondeur du visuel principal et démonstrations propres à chaque projet. */
export function initProject() {
  if (!$('[data-project]')) return;

  const visual = $('[data-p-visual]');
  if (visual && motion) {
    const inner = $('.pv-frame__inner', visual);
    gsap.fromTo(
      $('[data-parallax-frame]', visual),
      { clipPath: 'inset(12% 6% 12% 6%)' },
      { clipPath: 'inset(0% 0% 0% 0%)', ease: 'none', scrollTrigger: { trigger: visual, start: 'top 95%', end: 'top 30%', scrub: true } },
    );
    gsap.fromTo(
      inner,
      { scale: 1.18, yPercent: -4 },
      { scale: 1, yPercent: 4, ease: 'none', scrollTrigger: { trigger: visual, start: 'top bottom', end: 'bottom top', scrub: true } },
    );
    const spin = $('.v-spin', visual);
    if (spin) {
      gsap.to(spin, { rotation: 120, ease: 'none', scrollTrigger: { trigger: visual, start: 'top bottom', end: 'bottom top', scrub: true } });
    }
  }

  initTerminal();
  initGroove();
  initSteps('[data-flow]', '.flow__step');
  initCycle();
  initPipe();
}

/* Agent IA : les lignes de la séquence apparaissent une à une */
function initTerminal() {
  const term = $('[data-terminal]');
  if (!term) return;
  const lines = $$('.term__line', term);
  if (!motion) return;
  const first = $('.term__line--in .term__txt', term);
  const full = first.textContent;
  ScrollTrigger.create({
    trigger: term,
    start: 'top 75%',
    once: true,
    onEnter: () => {
      const tl = gsap.timeline();
      tl.set(lines[0], { opacity: 1 });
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
      tl.fromTo(lines.slice(1), { opacity: 0, x: -12 }, { opacity: 1, x: 0, duration: 0.5, stagger: 0.42, ease: 'power3.out' }, '+=0.2');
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

/* Étapes allumées au fil du défilement */
function initSteps(rootSel, stepSel) {
  const root = $(rootSel);
  if (!root) return;
  const steps = $$(stepSel, root);
  if (!motion || !ScrollTrigger) {
    steps.forEach((s) => s.classList.add('is-lit'));
    return;
  }
  ScrollTrigger.create({
    trigger: root,
    start: 'top 75%',
    end: 'bottom 35%',
    scrub: true,
    onUpdate: (self) => {
      const n = Math.ceil(self.progress * steps.length);
      steps.forEach((s, i) => s.classList.toggle('is-lit', i < n));
    },
  });
}

/* Telegram : l'arc suit l'étape active */
function initCycle() {
  const root = $('[data-cycle]');
  if (!root) return;
  const steps = $$('.cycle__steps li', root);
  const arc = $('.cycle__arc', root);
  const circ = 2 * Math.PI * 150;
  const set = (i) => {
    steps.forEach((s, k) => s.classList.toggle('is-lit', k <= i));
    arc.style.strokeDashoffset = String(-(circ / steps.length) * Math.max(0, i));
  };
  if (!motion || !ScrollTrigger) {
    steps.forEach((s) => s.classList.add('is-lit'));
    return;
  }
  set(-1);
  ScrollTrigger.create({
    trigger: root,
    start: 'top 70%',
    end: 'bottom 40%',
    scrub: true,
    onUpdate: (self) => set(Math.min(steps.length - 1, Math.floor(self.progress * steps.length))),
  });
}

/* IPTV : les paquets traversent la chaîne avec le défilement */
function initPipe() {
  const packets = $('.pipe__packets');
  if (!packets || !motion) return;
  gsap.fromTo(
    $$('i', packets),
    { xPercent: -300 },
    { xPercent: 300, ease: 'none', scrollTrigger: { trigger: packets, start: 'top bottom', end: 'top 20%', scrub: true } },
  );
}
