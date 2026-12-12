// Moteur de présentation animée des agents : une seule mécanique, personnalisée par la fiche de scène
// enregistrée avec chaque agent (disposition, rythme, motif, couleur, entrée, ordre des séquences).
// Avatar vivant (respiration, clignement, réflexion, parole), démonstration tirée des exemples réels de l'agent.
// Pas de voix. Arrêt automatique hors écran ; version statique si le mouvement réduit est demandé.
import { h, icon, reducedMotion } from './core.js';
import { renderAvatar, specFrom, normalize, PALETTES, hash } from './avatar.js';
import { normalizeScene, TEMPO } from './scene.js';

let uidSeq = 0;
const svgNode = (markup) => { const t = document.createElement('template'); t.innerHTML = markup; return t.content.firstElementChild; };

// Motifs de fond (traits fins, couleur de l'agent).
const MOTIF = {
  canopee: () => {
    let d = '';
    for (let i = 0; i < 9; i++) { const x = 30 + i * 46, y = 250 - (i % 3) * 40; d += `<path d="M${x} ${y}c-18-40 6-80 40-96c6 38-10 74-40 96zM${x} ${y}c12-30 22-56 40-96"/>`; }
    return d;
  },
  maree: () => Array.from({ length: 7 }, (_, i) => `<path d="M-20 ${60 + i * 34}c50-22 90-22 140 0s90 22 140 0 90-22 160 0"/>`).join(''),
  circuit: () => {
    let d = '';
    for (let i = 0; i < 8; i++) { const y = 30 + i * 36, x = 40 + (i * 53) % 260; d += `<path d="M0 ${y}h${x}l18 18h${120 - (i % 3) * 30}"/><circle cx="${x + 138 - (i % 3) * 30}" cy="${y + 18}" r="4"/>`; }
    return d;
  },
  rayons: () => Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * Math.PI * 0.6 + Math.PI * 0.95; return `<path d="M400 0L${(400 + Math.cos(a) * 520).toFixed(0)} ${(Math.sin(a) * -520).toFixed(0)}"/>`; }).join('') + '<circle cx="400" cy="0" r="70"/><circle cx="400" cy="0" r="130"/>',
  tissage: () => {
    let d = '';
    for (let i = -6; i < 14; i++) d += `<path d="M${i * 36} 0l150 300M${i * 36 + 150} 0l-150 300"/>`;
    return d;
  }
};
function motif(name) {
  const body = (MOTIF[name] || MOTIF.canopee)();
  return svgNode(`<svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true" fill="none" stroke-width=".9" stroke-linecap="round">${body}</svg>`);
}

// Avatar SVG vivant inséré dans la page (spécification enregistrée côté serveur, jamais régénérée ici).
export function liveAvatar(agent, { animated = true } = {}) {
  const spec = agent.avatarSpec || agent.avatar;
  const s = spec && typeof spec === 'object' ? normalize(spec) : specFrom(hash(String(agent.id || agent.slug || agent.name || 'kewa')));
  const uid = `s${++uidSeq}`;
  return svgNode(renderAvatar(s, { uid, animated: animated && !reducedMotion(), title: agent.name ? `Avatar de ${agent.name}` : '' }));
}

// Démonstration : paires client / agent tirées des exemples publics de l'agent.
function demoPairs(agent) {
  const ex = (agent.examples || []).filter((e) => e && e.client && e.agent).slice(0, 3);
  return ex.map((e) => [String(e.client), String(e.agent)]);
}

/**
 * Construit la scène d'un agent.
 * agent : { id, name, tagline, persona { role, specialty, skills }, avatar|avatarSpec, scene|presentation, examples }
 * options : compact, status (libellé d'activité), demo (afficher la démonstration).
 */
export function stage(agent, { compact = false, status = 'Disponible', demo = true } = {}) {
  const scene = normalizeScene(agent.scene || agent.presentation || {});
  const pal = PALETTES[(agent.avatar && agent.avatar.palette) || (agent.avatarSpec && agent.avatarSpec.palette) || scene.palette] || PALETTES.foret;
  const tempo = TEMPO[scene.motion] || TEMPO.calme;
  const persona = agent.persona || {};
  const name = (agent.name || '').trim();
  const role = persona.role || agent.tagline || '';
  const skills = (persona.skills || agent.capabilities || []).slice(0, 6);
  const pairs = demo ? demoPairs(agent) : [];

  const av = liveAvatar(agent);
  const think = h('div.st-think', { 'aria-hidden': 'true' }, h('i'), h('i'), h('i'));
  const figure = h('div.st-figure', h('div.st-halo'), h('div.st-avatar', av), think,
    scene.sequence.includes('activite') ? h('div.st-pulse', h('span.dot.live'), status) : null);

  // Lettres animées regroupées par mot : un nom ne se coupe jamais au milieu d'un mot.
  const nameEl = h('h2.st-name', { 'aria-label': name });
  let ci = 0;
  name.split(/\s+/).filter(Boolean).forEach((word, wi) => {
    if (wi) nameEl.appendChild(document.createTextNode(' '));
    nameEl.appendChild(h('span.w', { 'aria-hidden': 'true', class: wi === 0 && word === 'KEWA' ? 'brand' : '' }, [...word].map((c) => h('span.ch', { style: { '--c': ci++ } }, c))));
  });
  const blocks = {
    identite: [role ? h('span.st-role', icon('spark', 's'), role) : null, nameEl, agent.tagline && agent.tagline !== role ? h('p.st-tagline', agent.tagline) : (persona.specialty ? h('p.st-tagline', persona.specialty) : null)],
    competences: skills.length ? [h('div.st-skills', skills.map((s) => h('span', icon('check', 's'), s)))] : [],
    demonstration: pairs.length ? [h('div.st-demo', { 'aria-label': 'Exemple de conversation' }, h('div.demo-label', icon('chat', 's'), 'Exemple de conversation'))] : [],
    activite: []
  };
  const text = h('div.st-text');
  let n = 1;
  for (const seq of scene.sequence) for (const el of blocks[seq] || []) if (el) { el.dataset.st = ''; el.style.setProperty('--n', n++); text.appendChild(el); }
  figure.dataset.st = ''; figure.style.setProperty('--n', 0);

  const root = h('section.stage', { class: `layout-${scene.layout} entrance-${scene.entrance} motion-${scene.motion}${compact ? ' compact' : ''}`, 'aria-label': `Présentation de ${name}` },
    h('div.st-bg', motif(scene.motif)), h('div.st-inner', figure, text));
  root.style.setProperty('--pa', pal.a); root.style.setProperty('--pb', pal.b); root.style.setProperty('--pg', pal.glow); root.style.setProperty('--pi', pal.ink);
  root.style.setProperty('--st-enter', `${tempo.enter}ms`); root.style.setProperty('--st-stagger', `${tempo.stagger}ms`); root.style.setProperty('--st-ease', tempo.ease);

  const demoBox = text.querySelector('.st-demo');
  const still = reducedMotion();
  if (still) {
    root.classList.add('static');
    if (demoBox) for (const [c, a] of pairs.slice(0, 2)) demoBox.append(h('div.bubble.in', c), h('div.bubble.out', a));
    return root;
  }

  // Boucle de démonstration : question du client, réflexion, réponse écrite au rythme de l'agent.
  let running = false, visible = false, timer = null;
  const svg = av;
  const wait = (ms) => new Promise((r) => { timer = setTimeout(r, ms); });
  const alive = () => visible && root.isConnected;
  async function loop() {
    if (running || !demoBox || !pairs.length) return;
    running = true;
    await wait(tempo.enter + tempo.stagger * n);
    while (alive()) {
      for (const [c, a] of pairs) {
        if (!alive()) break;
        while (demoBox.children.length > 3) demoBox.children[1].remove();
        demoBox.appendChild(h('div.bubble.in', c));
        await wait(tempo.pause * 0.6);
        root.classList.add('thinking'); svg.classList.add('kv-think');
        await wait(tempo.pause);
        root.classList.remove('thinking'); svg.classList.remove('kv-think');
        if (!alive()) break;
        const out = h('div.bubble.out', '');
        demoBox.appendChild(out);
        svg.classList.add('kv-talk');
        const words = a.split(/(\s+)/);
        for (const w of words) { if (!alive()) break; out.textContent += w; await wait(tempo.type * Math.max(1, w.length * 0.6)); }
        out.textContent = a;
        svg.classList.remove('kv-talk');
        await wait(tempo.pause * 1.6);
      }
      if (alive()) { await wait(tempo.pause); while (demoBox.children.length > 1) demoBox.lastChild.remove(); }
    }
    root.classList.remove('thinking'); svg.classList.remove('kv-think', 'kv-talk');
    running = false;
  }
  // Lecture déclenchée à l'entrée dans l'écran. L'observation ne commence qu'une fois la scène insérée dans la page
  // (les pages sont insérées de façon asynchrone pendant les transitions de vue) : un observateur attaché à un élément
  // encore détaché recevait « non visible » puis se déconnectait, et la scène — avatar compris — restait invisible.
  let io = null, tries = 0;
  const play = () => { visible = true; root.classList.add('play'); root.classList.remove('paused'); loop(); };
  const arm = () => {
    if (!root.isConnected) { if (tries++ < 180) requestAnimationFrame(arm); return; }
    root.classList.add('armed');
    if (!('IntersectionObserver' in window)) return play();
    io = new IntersectionObserver((entries) => {
      if (!root.isConnected) { io.disconnect(); clearTimeout(timer); running = false; return; }
      for (const e of entries) {
        visible = e.isIntersecting;
        root.classList.toggle('paused', !visible);
        if (visible) play();
        else clearTimeout(timer), (running = false);
      }
    }, { threshold: 0.15 });
    io.observe(root);
    // Filet de sécurité : une scène déjà à l'écran est toujours jouée, même si l'observateur tarde.
    setTimeout(() => { if (root.isConnected && !root.classList.contains('play')) { const r = root.getBoundingClientRect(); if (r.bottom > 0 && r.top < innerHeight) play(); } }, 1800);
  };
  requestAnimationFrame(arm);
  return root;
}

// Variante légère pour les vignettes : avatar vivant seul, sans scène.
export function avatarFigure(agent, cls = '') {
  return h('div', { class: `st-mini ${cls}` }, liveAvatar(agent));
}
