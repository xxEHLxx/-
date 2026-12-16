/**
 * about.js — approach page: construction figure, design × engineering pairs,
 * table-of-contents tracking.
 */
import { $, $$, env } from './utilities.js';

export async function init() {
  renderVenn();
  initPairs();
  initToc();
}

function renderVenn() {
  const svg = $('[data-venn]');
  if (!svg) return;
  const circles = [
    { cx: 190, cy: 190, label: 'DESIGN', lx: 110, ly: 130 },
    { cx: 290, cy: 190, label: 'INGÉNIERIE', lx: 300, ly: 130 },
    { cx: 240, cy: 280, label: 'PRODUIT', lx: 205, ly: 400 },
  ];
  svg.insertAdjacentHTML(
    'beforeend',
    `<g fill="none" stroke="currentColor" stroke-width="1.2" data-draw>
      ${circles.map((c) => `<circle cx="${c.cx}" cy="${c.cy}" r="120"/>`).join('')}
      <path d="M20 240H460M240 20V460" stroke-opacity=".25" stroke-dasharray="2 5"/>
    </g>
    <circle cx="240" cy="222" r="14" fill="var(--accent)"/>
    <g font-family="JetBrains Mono, monospace" font-size="11" letter-spacing="1.6" fill="currentColor">
      ${circles.map((c) => `<text x="${c.lx}" y="${c.ly}">${c.label}</text>`).join('')}
      <text x="262" y="226" fill="var(--accent)">SYSTÈME</text>
      <text x="20" y="470" fill-opacity=".55">WL® / FIG. A</text>
    </g>`
  );
  if (env.motion) {
    env.gsap.to('[data-venn] g circle', {
      rotate: 360,
      transformOrigin: '240px 230px',
      duration: 60,
      ease: 'none',
      repeat: -1,
      stagger: 0,
    });
  }
}

const PAIRS = {
  1: 'Un état de chargement ⇄ une requête asynchrone en cours.',
  2: 'Un message d’erreur ⇄ une erreur typée, journalisée et remontée.',
  3: 'Une hiérarchie visuelle ⇄ un modèle de données bien structuré.',
  4: 'Un parcours utilisateur ⇄ une machine à états explicite.',
  5: 'Une transition ⇄ un changement d’état rendu visible.',
};

function initPairs() {
  const root = $('[data-pairs]');
  if (!root) return;
  const links = $('[data-pair-links]', root);
  const readout = $('[data-pair-readout]');
  const buttons = $$('button[data-pair]', root);

  const draw = (id) => {
    const rect = links.getBoundingClientRect();
    const [a, b] = buttons.filter((btn) => btn.dataset.pair === id);
    buttons.forEach((btn) => btn.classList.toggle('is-linked', btn.dataset.pair === id));
    if (!a || !b || rect.height === 0) {
      links.innerHTML = '';
      return;
    }
    const ya = ((a.getBoundingClientRect().top + a.offsetHeight / 2 - rect.top) / rect.height) * 500;
    const yb = ((b.getBoundingClientRect().top + b.offsetHeight / 2 - rect.top) / rect.height) * 500;
    links.innerHTML = `<path d="M0 ${ya.toFixed(1)} C 50 ${ya.toFixed(1)}, 50 ${yb.toFixed(1)}, 100 ${yb.toFixed(1)}" fill="none" stroke="var(--accent)" stroke-width="2" vector-effect="non-scaling-stroke"/>`;
    if (env.motion) {
      const path = links.querySelector('path');
      const len = path.getTotalLength();
      env.gsap.fromTo(path, { strokeDasharray: len, strokeDashoffset: len }, { strokeDashoffset: 0, duration: 0.6, ease: 'power3.out' });
    }
    readout.textContent = PAIRS[id];
  };

  buttons.forEach((btn) => {
    btn.addEventListener('pointerenter', () => draw(btn.dataset.pair));
    btn.addEventListener('focus', () => draw(btn.dataset.pair));
    btn.addEventListener('click', () => draw(btn.dataset.pair));
  });
  window.addEventListener('resize', () => {
    const active = buttons.find((b) => b.classList.contains('is-linked'));
    if (active) draw(active.dataset.pair);
  });
}

function initToc() {
  const links = $$('[data-toc] a');
  const targets = links.map((a) => document.getElementById(a.getAttribute('href').slice(1))).filter(Boolean);
  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        links.forEach((a) => {
          if (a.getAttribute('href') === `#${e.target.id}`) a.setAttribute('aria-current', 'true');
          else a.removeAttribute('aria-current');
        });
      });
    },
    { rootMargin: '-40% 0px -55% 0px' }
  );
  targets.forEach((t) => io.observe(t));
}
