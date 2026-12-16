import { gsap, ScrollTrigger, motion, finePointer, $, $$ } from './env.js';

/** Galerie de projets : filtres, vue galerie / index, inclinaison, aperçu flottant. */
export function initGallery() {
  const gallery = $('[data-gallery]');
  if (!gallery) return;
  const grid = $('[data-gallery-grid]', gallery);
  const index = $('[data-gallery-index]', gallery);
  const filterBtns = $$('[data-filter]');
  const viewBtns = $$('[data-view]');
  const status = $('[data-filter-status]');
  const cards = $$('.g-item', grid);
  const rows = $$('.ix-row', index);

  /* Filtres */
  const applyFilter = (id) => {
    filterBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.filter === id)));
    gallery.classList.toggle('is-filtering', id !== 'all');
    let shown = 0;
    [...cards, ...rows].forEach((el) => {
      const match = id === 'all' || el.dataset.tags.split(' ').includes(id);
      el.classList.toggle('is-filtered', !match);
      if (match && el.classList.contains('g-item')) shown++;
    });
    if (status) status.textContent = `${shown} projet${shown > 1 ? 's' : ''} affiché${shown > 1 ? 's' : ''}`;
    const visible = (gallery.dataset.viewMode === 'index' ? rows : cards).filter((el) => !el.classList.contains('is-filtered'));
    if (motion) {
      gsap.fromTo(visible, { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: 0.8, stagger: 0.06, ease: 'expo.out', clearProps: 'transform' });
    }
    ScrollTrigger?.refresh();
  };
  filterBtns.forEach((b) => b.addEventListener('click', () => applyFilter(b.dataset.filter)));

  /* Vue galerie / index */
  const setView = (mode) => {
    gallery.dataset.viewMode = mode;
    viewBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === mode)));
    grid.hidden = mode !== 'grid';
    index.hidden = mode !== 'index';
    try {
      localStorage.setItem('eh:view', mode);
    } catch {}
    const visible = (mode === 'index' ? rows : cards).filter((el) => !el.classList.contains('is-filtered'));
    // Les éléments révélés au défilement doivent être visibles dans la nouvelle vue
    visible.forEach((el) => (el.style.opacity = ''));
    if (motion) gsap.fromTo(visible, { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.7, stagger: 0.05, ease: 'expo.out', clearProps: 'transform' });
    ScrollTrigger?.refresh();
  };
  viewBtns.forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));
  try {
    if (localStorage.getItem('eh:view') === 'index') setView('index');
  } catch {}

  /* Apparition des cartes */
  if (motion) {
    cards.forEach((card) => {
      gsap.fromTo(
        card,
        { opacity: 0, y: 60 },
        { opacity: 1, y: 0, duration: 1.2, ease: 'expo.out', clearProps: 'transform', scrollTrigger: { trigger: card, start: 'top 90%', once: true } },
      );
    });
  }

  if (!finePointer || !motion) return;

  /* Inclinaison 3D des cadres */
  $$('[data-tilt]', grid).forEach((frame) => {
    const panel = $('.pv-frame', frame);
    const inner = $('.pv-frame__inner', frame);
    const rx = gsap.quickTo(panel, 'rotationX', { duration: 0.7, ease: 'power3' });
    const ry = gsap.quickTo(panel, 'rotationY', { duration: 0.7, ease: 'power3' });
    const ix = gsap.quickTo(inner, 'x', { duration: 0.9, ease: 'power3' });
    const iy = gsap.quickTo(inner, 'y', { duration: 0.9, ease: 'power3' });
    frame.addEventListener('pointermove', (e) => {
      const r = frame.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width - 0.5;
      const py = (e.clientY - r.top) / r.height - 0.5;
      ry(px * 7);
      rx(-py * 7);
      ix(px * -18);
      iy(py * -18);
    });
    frame.addEventListener('pointerleave', () => {
      rx(0);
      ry(0);
      ix(0);
      iy(0);
    });
  });

  /* Aperçu flottant de la vue index */
  const preview = $('[data-index-preview]');
  if (preview) {
    const items = $$('[data-preview]', preview);
    const px = gsap.quickTo(preview, 'x', { duration: 0.6, ease: 'power3' });
    const py = gsap.quickTo(preview, 'y', { duration: 0.6, ease: 'power3' });
    let shown = false;
    rows.forEach((row) => {
      row.addEventListener('pointerenter', (e) => {
        items.forEach((it) => it.classList.toggle('is-active', it.dataset.preview === row.dataset.indexRow));
        if (!shown) {
          gsap.set(preview, { x: e.clientX + 24, y: e.clientY - 120 });
          gsap.to(preview, { autoAlpha: 1, scale: 1, duration: 0.4, ease: 'power3.out', overwrite: 'auto' });
          shown = true;
        }
      });
      row.addEventListener('pointermove', (e) => {
        px(e.clientX + 24);
        py(e.clientY - preview.offsetHeight / 2);
      });
    });
    $('.index__list', index).addEventListener('pointerleave', () => {
      gsap.to(preview, { autoAlpha: 0, scale: 0.92, duration: 0.3, overwrite: 'auto' });
      shown = false;
    });
  }
}
