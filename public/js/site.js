// Habillage du site public : en-tête, menu mobile, pied de page, intro de marque, révélations au défilement.
import { h, icon, link, api, store, reducedMotion } from './core.js';
import { logo, SIGNATURE } from './brand.js';

const svgNode = (markup) => { const t = document.createElement('template'); t.innerHTML = markup; return t.content.firstElementChild; };
export const logoNode = (opts) => svgNode(logo(opts));

let siteInfo = null;
export async function loadSite() {
  if (!siteInfo) siteInfo = await api('/api/site').catch(() => ({ name: 'KEWA', legalName: 'KEWA', country: 'Gabon', social: {} }));
  return siteInfo;
}

const NAV = [['/', 'Accueil'], ['/marketplace', 'Marketplace'], ['/#agents', 'Agents'], ['/#fonctionnement', 'Fonctionnement']];

export function siteHeader() {
  const here = location.pathname;
  const drawer = h('div.site-drawer', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Menu' });
  const close = () => { drawer.classList.remove('open'); document.documentElement.classList.remove('nav-lock'); };
  const open = () => { drawer.classList.add('open'); document.documentElement.classList.add('nav-lock'); const f = drawer.querySelector('a'); f && f.focus(); };
  drawer.append(h('div.bg', { on: { click: close } }), h('div.panel',
    h('div.row.between', { style: { 'margin-bottom': '10px' } }, link('/', { class: 'logo', 'aria-label': 'KEWA — accueil', on: { click: close } }, logoNode({ variant: 'horizontal' })),
      h('button.btn.ghost.icon-only', { type: 'button', 'aria-label': 'Fermer le menu', on: { click: close } }, icon('x'))),
    NAV.map(([href, label]) => link(href, { class: 'nav-big', on: { click: close } }, label, icon('arrow-right'))),
    h('div.spacer'),
    store.user ? link('/tableau-de-bord', { class: 'btn primary lg', on: { click: close } }, 'Ouvrir mon espace')
      : [link('/inscription', { class: 'btn primary lg', on: { click: close } }, 'Créer mon compte'), link('/connexion', { class: 'btn lg', on: { click: close } }, 'Se connecter')]));
  drawer.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  const header = h('header.site-header',
    h('div.inner',
      link('/', { class: 'logo', 'aria-label': 'KEWA — accueil' }, logoNode({ variant: 'horizontal', animated: here === '/' && !reducedMotion() })),
      h('nav.site-nav', { 'aria-label': 'Navigation du site' }, NAV.map(([href, label]) => link(href, { 'aria-current': href === here ? 'page' : null }, label))),
      h('div.cta',
        store.user ? link('/tableau-de-bord', { class: 'btn primary' }, 'Mon espace', icon('arrow-right', 's'))
          : [link('/connexion', { class: 'btn ghost hide-m' }, 'Connexion'), link('/inscription', { class: 'btn primary' }, 'Commencer')],
        h('button.btn.ghost.icon-only.site-menu-btn', { type: 'button', 'aria-label': 'Ouvrir le menu', on: { click: open } }, icon('menu')))),
    drawer);
  const onScroll = () => header.classList.toggle('scrolled', window.scrollY > 8);
  window.addEventListener('scroll', onScroll, { passive: true }); onScroll();
  header.cleanup = () => { window.removeEventListener('scroll', onScroll); document.documentElement.classList.remove('nav-lock'); };
  return header;
}

const SOCIAL_ICONS = { facebook: 'facebook', instagram: 'instagram', linkedin: 'linkedin', x: 'x-social', tiktok: 'tiktok', youtube: 'youtube' };
const SOCIAL_NAMES = { facebook: 'Facebook', instagram: 'Instagram', linkedin: 'LinkedIn', x: 'X', tiktok: 'TikTok', youtube: 'YouTube' };
export function siteFooter() {
  const socials = h('div.socials');
  const contact = h('li');
  loadSite().then((s) => {
    for (const [k, url] of Object.entries(s.social || {})) socials.appendChild(h('a', { href: url, target: '_blank', rel: 'noopener noreferrer', 'aria-label': SOCIAL_NAMES[k] || k }, icon(SOCIAL_ICONS[k] || 'globe')));
    if (s.contactEmail) contact.appendChild(h('a', { href: `mailto:${s.contactEmail}` }, s.contactEmail));
    legal.textContent = `© ${new Date().getFullYear()} ${s.legalName || 'KEWA'} · ${s.country || 'Gabon'}`;
  });
  const legal = h('span', `© ${new Date().getFullYear()} KEWA`);
  return h('footer.site-footer',
    h('div.container',
      h('div.f-grid',
        h('div.f-brand', logoNode({ variant: 'horizontal' }), h('p', 'Une plateforme gabonaise d’agents d’intelligence artificielle pour WhatsApp. Chaque agent a un nom KEWA, un visage et un métier ; vous gardez la main sur tout.'), socials),
        h('div', h('h4', 'Plateforme'), h('ul', h('li', link('/marketplace', 'Marketplace')), h('li', link('/#agents', 'Les agents')), h('li', link('/#fonctionnement', 'Fonctionnement')), h('li', link('/#univers', 'L’univers KEWA')))),
        h('div', h('h4', 'Compte'), h('ul', store.user ? h('li', link('/tableau-de-bord', 'Mon espace')) : [h('li', link('/inscription', 'Créer un compte')), h('li', link('/connexion', 'Se connecter'))], h('li', link('/recuperation', 'Mot de passe oublié')))),
        h('div', h('h4', 'Informations'), h('ul', h('li', link('/confidentialite', 'Confidentialité')), h('li', link('/conditions', 'Conditions d’utilisation')), contact))),
      h('div.f-bottom', legal, h('span', SIGNATURE))));
}

// Page publique complète : en-tête, contenu, pied de page.
export function sitePage(view, { footer = true } = {}) {
  const header = siteHeader();
  const root = h('div.public', header, h('main#content', { tabindex: '-1' }, view), footer ? siteFooter() : null);
  root.cleanup = header.cleanup;
  reveal(root);
  return root;
}

// Révélation progressive des blocs marqués data-reveal (désactivée si le mouvement est réduit).
export function reveal(root) {
  if (reducedMotion() || !('IntersectionObserver' in window)) return;
  root.classList.add('js-reveal');
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); }
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
  requestAnimationFrame(() => root.querySelectorAll('[data-reveal]').forEach((el) => io.observe(el)));
}

// Intro de marque : une fois par session de navigation, jamais en mouvement réduit.
export function brandIntro() {
  if (reducedMotion() || sessionStorage.getItem('kewa-intro')) return null;
  sessionStorage.setItem('kewa-intro', '1');
  const el = h('div.intro', { 'aria-hidden': 'true' }, logoNode({ variant: 'horizontal', animated: true }), h('div.intro-sig', SIGNATURE));
  el.addEventListener('animationend', (e) => { if (e.animationName === 'intro-out') el.remove(); });
  setTimeout(() => el.remove(), 3500);
  return el;
}

// Compteur animé (valeurs réelles uniquement).
export function counter(value, { suffix = '' } = {}) {
  const n = Number(value) || 0;
  const el = h('span.counter', `${n.toLocaleString('fr-FR')}${suffix}`);
  if (reducedMotion() || n < 2) return el;
  const io = new IntersectionObserver((entries) => {
    if (!entries[0].isIntersecting) return;
    io.disconnect();
    const t0 = performance.now(), dur = 1200;
    const step = (t) => { const k = Math.min(1, (t - t0) / dur); el.textContent = `${Math.round(n * (1 - Math.pow(1 - k, 3))).toLocaleString('fr-FR')}${suffix}`; if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  });
  requestAnimationFrame(() => io.observe(el));
  return el;
}
