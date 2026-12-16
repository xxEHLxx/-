/**
 * home.js — index page: renders data-driven sections and choreographs
 * the hero entrance and the scroll-driven compositions.
 */
import { settings } from '../settings.js';
import { projects } from '../data/projects.js';
import { domains, skills } from '../data/skills.js';
import { $, $$, esc, env, icons, pad } from './utilities.js';
import { tile, glyphs, visibleStack } from './components.js';
import { initAnimations, playIntro } from './animations.js';

export async function init() {
  renderMarkTicks();
  renderProfileComposition();
  renderProfileFacts();
  renderDomains();
  renderWork();
  renderSkills();
  const count = $('[data-cta-count]');
  if (count) count.textContent = `${projects.length} études de cas`;
  initApproach();

  if (env.motion) {
    prepareHero();
    initScrollScenes();
  }
}

/* ------------------------------------------------------------------------
 * Static renders
 * ---------------------------------------------------------------------- */

function renderMarkTicks() {
  const g = $('[data-mark-ticks]');
  if (!g) return;
  let d = '';
  for (let i = 0; i < 120; i += 1) {
    const a = (i / 120) * Math.PI * 2;
    const long = i % 10 === 0;
    const r1 = 272;
    const r2 = long ? 252 : 264;
    d += `M${(300 + Math.cos(a) * r1).toFixed(1)} ${(300 + Math.sin(a) * r1).toFixed(1)}L${(300 + Math.cos(a) * r2).toFixed(1)} ${(300 + Math.sin(a) * r2).toFixed(1)}`;
  }
  g.innerHTML = `<path d="${d}" stroke="currentColor" stroke-opacity="0.45" fill="none"/>`;
}

function renderProfileComposition() {
  const svg = $('[data-profile-comp]');
  if (!svg) return;
  // Abstract monogram construction: no portrait, only geometry and type
  const lines = [];
  for (let i = 0; i <= 10; i += 1) lines.push(`<path d="M${i * 40} 0V520" stroke="rgba(11,11,12,.1)"/>`);
  for (let j = 0; j <= 13; j += 1) lines.push(`<path d="M0 ${j * 40}H400" stroke="rgba(11,11,12,.1)"/>`);
  svg.insertAdjacentHTML(
    'beforeend',
    `${lines.join('')}
    <circle cx="200" cy="230" r="150" fill="none" stroke="#0b0b0c" stroke-width="1"/>
    <circle cx="200" cy="230" r="118" fill="none" stroke="#0b0b0c" stroke-dasharray="2 6"/>
    <path d="M80 160 L122 300 L160 190 L200 300 L238 160" fill="none" stroke="#0b0b0c" stroke-width="3"/>
    <path d="M262 160 V300 H322" fill="none" stroke="#ff5a1f" stroke-width="3"/>
    <path d="M40 230H360M200 60V400" stroke="#0b0b0c" stroke-opacity=".35"/>
    <rect x="186" y="216" width="28" height="28" fill="#ff5a1f"/>
    <g font-family="JetBrains Mono, monospace" font-size="10" fill="#5d5a54" letter-spacing="1.2">
      <text x="24" y="40">WL® / MONOGRAMME</text>
      <text x="24" y="492">CONSTRUCTION 12 × 13</text>
      <text x="300" y="492">R 150</text>
      <text x="340" y="226">0°</text>
    </g>
    <text x="24" y="460" font-family="Archivo, sans-serif" font-size="44" font-weight="800" style="font-variation-settings:'wdth' 125,'wght' 800" letter-spacing="-2" fill="#0b0b0c">W—L</text>`
  );
}

function renderProfileFacts() {
  const dl = $('[data-profile-facts]');
  if (!dl) return;
  const stack = [...new Set(projects.flatMap((p) => visibleStack(p)))];
  const core = ['Node.js', 'Supabase', 'Docker', 'Nginx', 'PM2', 'Capacitor'].filter((t) => stack.includes(t));
  const rows = [
    ['Signature', settings.identity.signatures.join(' · ')],
    ['Périmètre', 'Produit, interface, backend, API, automatisation, infrastructure'],
    ['Études de cas', `${projects.length} réalisations documentées`],
    ['Technologies', core.join(' · ')],
  ];
  if (settings.contact.availability) rows.push(['Disponibilité', settings.contact.availability]);
  dl.innerHTML = rows
    .map(([k, v]) => `<div><dt class="t-meta">${esc(k)}</dt><dd>${esc(v)}</dd></div>`)
    .join('');
}

function renderDomains() {
  const list = $('[data-domains]');
  if (!list) return;
  const count = $('[data-domains-count]');
  if (count) count.textContent = `(${pad(domains.length)})`;

  list.innerHTML = domains
    .map(
      (d, i) => `
    <li class="domain">
      <h3>
        <button class="domain__head" type="button" aria-expanded="${i === 0}" aria-controls="domain-${d.id}" id="domain-head-${d.id}">
          <span class="t-index">${esc(d.index)}</span>
          <span class="domain__title">${esc(d.title)}</span>
          <span class="domain__tags t-meta">${d.tags.map(esc).join(' · ')}</span>
          <span class="domain__icon" aria-hidden="true">${icons.plus}</span>
        </button>
      </h3>
      <div class="domain__body" id="domain-${d.id}" role="region" aria-labelledby="domain-head-${d.id}"${i === 0 ? '' : ' hidden'}>
        <div class="domain__body-inner">
          <div class="domain__glyph">${glyphs[d.glyph] || ''}</div>
          <p class="domain__text">${esc(d.text)}</p>
        </div>
      </div>
    </li>`
    )
    .join('');

  $$('.domain__head', list).forEach((button) => {
    button.addEventListener('click', () => toggleDomain(button));
  });
}

function toggleDomain(button) {
  const body = document.getElementById(button.getAttribute('aria-controls'));
  const open = button.getAttribute('aria-expanded') === 'true';
  const { gsap } = env;
  button.setAttribute('aria-expanded', String(!open));

  if (!env.motion) {
    body.hidden = open;
    return;
  }
  if (open) {
    gsap.to(body, {
      height: 0,
      duration: 0.6,
      ease: 'expo.inOut',
      onComplete: () => {
        body.hidden = true;
        gsap.set(body, { clearProps: 'height' });
        env.ScrollTrigger?.refresh();
      },
    });
  } else {
    body.hidden = false;
    gsap.fromTo(
      body,
      { height: 0 },
      {
        height: 'auto',
        duration: 0.8,
        ease: 'expo.out',
        onComplete: () => {
          gsap.set(body, { clearProps: 'height' });
          env.ScrollTrigger?.refresh();
        },
      }
    );
    const paths = body.querySelectorAll('svg [stroke]');
    gsap.fromTo(paths, { opacity: 0 }, { opacity: 1, duration: 0.6, stagger: 0.04, delay: 0.15 });
  }
}

function renderWork() {
  const track = $('[data-work-track]');
  if (!track) return;
  const featured = projects.filter((p) => p.featured);
  track.innerHTML =
    featured
      .map((p, i) => `<li class="work__item" data-work-item>${tile(p, { variant: i % 2 === 1 ? 1 : 0 })}</li>`)
      .join('') +
    `<li class="work__item work__item--all">
       <a class="work__all" href="/pages/projects.html" data-cursor="Catalogue">
         <span class="t-meta">Catalogue complet — ${projects.length} projets</span>
         <span class="work__all-title">Toutes les réalisations</span>
         ${icons.arrowUpRight}
       </a>
     </li>`;
  const total = $('[data-work-total]');
  if (total) total.textContent = pad(featured.length);
}

function renderSkills() {
  const table = $('[data-skills]');
  const marquee = $('[data-skills-marquee]');
  const usage = (refs) => refs.filter((r) => r !== 'portfolio').length;

  if (table) {
    table.innerHTML = skills
      .map(
        (group) => `
      <div class="skills__row" data-reveal="fade">
        <h3 class="skills__label t-meta">${esc(group.label)}</h3>
        <ul class="skills__items" role="list">
          ${group.items
            .map((item) => {
              const n = usage(item.refs);
              const note = n ? `${n} projet${n > 1 ? 's' : ''}` : 'ce portfolio';
              return `<li class="skill">${esc(item.name)}<sup aria-label="${esc(note)}">${n ? `×${n}` : 'WL'}</sup></li>`;
            })
            .join('')}
        </ul>
      </div>`
      )
      .join('');
  }

  if (marquee) {
    const names = skills.flatMap((g) => g.items.map((i) => i.name));
    const run = names.map((n) => `<span class="marquee__item">${esc(n)}</span>`).join('');
    marquee.style.setProperty('--marquee-duration', `${names.length * 3}s`);
    marquee.innerHTML = `<div class="marquee__track">${run}</div><div class="marquee__track">${run}</div>`;
  }
}

function initApproach() {
  const items = $$('[data-approach-item]');
  const meter = $('[data-approach-meter]');
  const step = $('[data-approach-step]');
  if (!items.length) return;
  const activate = (index) => {
    items.forEach((item, i) => item.classList.toggle('is-active', i === index));
    if (meter) meter.style.transform = `scaleX(${(index + 1) / items.length})`;
    if (step) step.textContent = pad(index + 1);
  };
  activate(0);
  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) activate(items.indexOf(entry.target));
      });
    },
    { rootMargin: '-45% 0px -45% 0px' }
  );
  items.forEach((item) => io.observe(item));
}

/* ------------------------------------------------------------------------
 * Hero choreography
 * ---------------------------------------------------------------------- */

let heroChars = [];

function prepareHero() {
  const { gsap } = env;
  $$('[data-hero-line]').forEach((line) => {
    const sup = line.querySelector('sup');
    const text = [...line.childNodes]
      .filter((n) => n.nodeType === Node.TEXT_NODE)
      .map((n) => n.textContent)
      .join('')
      .trim();
    line.innerHTML = `<span class="split-mask">${[...text]
      .map((c) => `<span class="split-unit hero__char">${c}</span>`)
      .join('')}</span>`;
    if (sup) line.appendChild(sup);
  });
  heroChars = $$('.hero__char');
  heroChars.forEach((c) => {
    c.style.fontVariationSettings = "'wdth' var(--wdth, 125), 'wght' var(--wght, 780)";
  });
  gsap.set(heroChars, { yPercent: 105, '--wdth': 62, '--wght': 300 });
  gsap.set('.hero__reg', { autoAlpha: 0, scale: 0.4 });
  gsap.set('[data-hero-meta] > *', { autoAlpha: 0, y: -10 });
  gsap.set('[data-hero-roles] > *', { autoAlpha: 0, y: 12 });
  gsap.set('[data-hero-mark]', { autoAlpha: 0, rotate: -30, scale: 0.92 });
  $$('[data-mark-stroke]').forEach((p) => {
    const length = p.getTotalLength();
    p.style.strokeDasharray = `${length}`;
    p.style.strokeDashoffset = `${length}`;
  });
}

export function intro() {
  if (!env.motion) return;
  const { gsap } = env;
  const tl = gsap.timeline({ defaults: { ease: 'expo.out' } });
  tl.to(heroChars, { yPercent: 0, duration: 1.3, stagger: 0.04 }, 0)
    .to(heroChars, { '--wdth': 125, '--wght': 780, duration: 1.6, ease: 'power3.inOut', stagger: 0.025 }, 0.15)
    .to('.hero__reg', { autoAlpha: 1, scale: 1, duration: 0.9, ease: 'back.out(2)' }, 0.9)
    .to('[data-hero-mark]', { autoAlpha: 1, rotate: 0, scale: 1, duration: 2.2, ease: 'expo.out' }, 0.2)
    .to('[data-mark-stroke]', { strokeDashoffset: 0, duration: 2, ease: 'power3.inOut', stagger: 0.2 }, 0.45)
    .to('[data-hero-meta] > *', { autoAlpha: 1, y: 0, duration: 0.9, stagger: 0.06 }, 0.6)
    .to('[data-hero-roles] > *', { autoAlpha: 1, y: 0, duration: 0.9, stagger: 0.05 }, 0.8)
    .add(() => playIntro({ stagger: 0.12 }), 0.9);

  // Ambient rotation of the registration ring
  gsap.to('[data-mark-spin]', { rotate: 360, duration: 90, ease: 'none', repeat: -1, transformOrigin: '300px 300px' });
}

/* ------------------------------------------------------------------------
 * Scroll scenes
 * ---------------------------------------------------------------------- */

function initScrollScenes() {
  const { gsap, ScrollTrigger } = env;
  const mm = gsap.matchMedia();

  // Hero: the name lines part ways, the mark turns and drifts
  gsap
    .timeline({ scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: 0.6 } })
    .to('.hero__line--1', { xPercent: -14, ease: 'none' }, 0)
    .to('.hero__line--2', { xPercent: 10, ease: 'none' }, 0)
    .to('[data-hero-mark]', { yPercent: 28, rotate: 40, ease: 'none' }, 0)
    .to('.hero__aside', { yPercent: -30, autoAlpha: 0.2, ease: 'none' }, 0);

  // Selection: horizontal pinned track on large screens
  mm.add('(min-width: 64em)', () => {
    const section = $('[data-work]');
    const track = $('[data-work-track]');
    const viewport = $('[data-work-viewport]');
    if (!section || !track) return undefined;
    section.classList.add('is-pinned');
    const items = $$('[data-work-item]', track);
    const current = $('[data-work-current]');
    const distance = () => Math.max(0, track.scrollWidth - viewport.clientWidth + parseFloat(getComputedStyle(viewport).paddingLeft));

    const tween = gsap.to(track, {
      x: () => -distance(),
      ease: 'none',
      scrollTrigger: {
        trigger: section,
        // Pin when the track is vertically centred: the intro scrolls away first
        start: () => {
          const offset = viewport.offsetTop - Math.max(0, (window.innerHeight - viewport.offsetHeight) / 2);
          return `top+=${Math.max(0, offset)} top`;
        },
        end: () => `+=${distance()}`,
        pin: true,
        scrub: 0.8,
        invalidateOnRefresh: true,
        onUpdate: (self) => {
          if (!current || !items.length) return;
          const idx = Math.min(items.length - 1, Math.round(self.progress * (items.length - 1)));
          current.textContent = pad(idx + 1);
        },
      },
    });

    // Covers drift inside their frames while the track moves
    items.forEach((item) => {
      const svg = item.querySelector('.tile__media svg');
      if (!svg) return;
      gsap.fromTo(
        svg,
        { xPercent: -6 },
        {
          xPercent: 6,
          ease: 'none',
          scrollTrigger: { trigger: item, containerAnimation: tween, start: 'left right', end: 'right left', scrub: true },
        }
      );
    });

    // Keyboard: keep focused tiles in view inside the pinned track
    track.addEventListener('focusin', (e) => {
      const item = e.target.closest('.work__item');
      if (!item) return;
      const st = tween.scrollTrigger;
      const ratio = (item.offsetLeft - viewport.clientWidth * 0.1) / Math.max(1, distance());
      const y = st.start + Math.min(1, Math.max(0, ratio)) * (st.end - st.start);
      if (window.__lenis) window.__lenis.scrollTo(y, { immediate: true });
      else window.scrollTo(0, y);
    });

    return () => section.classList.remove('is-pinned');
  });

  // Finale: lines slide against each other
  $$('[data-finale-line]').forEach((line) => {
    const dir = parseFloat(line.dataset.finaleLine) || 1;
    gsap.fromTo(
      line,
      { xPercent: 12 * dir },
      {
        xPercent: -12 * dir,
        ease: 'none',
        scrollTrigger: { trigger: '[data-finale]', start: 'top bottom', end: 'bottom top', scrub: 0.5 },
      }
    );
  });

  // CTA titles rise
  gsap.utils.toArray('.cta__title').forEach((title) => {
    gsap.from(title, {
      yPercent: 40,
      autoAlpha: 0,
      duration: 1.2,
      ease: 'expo.out',
      scrollTrigger: { trigger: title, start: 'top 90%', once: true },
    });
  });

  ScrollTrigger.refresh();
  initAnimations();
}
