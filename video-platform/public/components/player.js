/**
 * Lecteur vidéo Ondo.
 *
 * - Lecture HLS adaptative : hls.js (MSE / ManagedMediaSource) ou HLS natif (Safari, iOS).
 * - Choix du codec : AV1 seulement si le navigateur le décode de façon fluide, sinon HEVC si
 *   disponible et pris en charge, sinon H.264 (toujours présent). AV1 n'est jamais imposé.
 * - Qualité automatique par défaut, choix manuel parmi les qualités réellement produites.
 * - Vitesse, sous-titres WebVTT, pistes audio, aperçus au survol de la barre, reprise,
 *   raccourcis clavier, gestes tactiles, mode cinéma, plein écran, enchaînement automatique.
 */
import { h, icon, clear, append, fmtDuration } from '/assets/js/dom.js';
import { pref, setPref, state } from '/assets/js/state.js';
import { beacon, post } from '/assets/js/api.js';

const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
let hlsLoader = null;

function loadHls() {
  if (window.Hls) return Promise.resolve(window.Hls);
  hlsLoader ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = '/assets/js/vendor/hls.min.js';
    s.onload = () => resolve(window.Hls);
    s.onerror = () => { hlsLoader = null; reject(new Error('Le module de lecture n’a pas pu être chargé.')); };
    document.head.append(s);
  });
  return hlsLoader;
}

const MSE = () => window.ManagedMediaSource || window.MediaSource;

async function decodes(contentType, width, height) {
  const ms = MSE();
  if (!ms?.isTypeSupported?.(contentType)) return false;
  if (!navigator.mediaCapabilities?.decodingInfo) return true;
  try {
    const r = await navigator.mediaCapabilities.decodingInfo({
      type: 'media-source', video: { contentType, width, height, bitrate: 8_000_000, framerate: 30 },
    });
    return r.supported && r.smooth;
  } catch { return true; }
}

/** Choisit la meilleure source réellement lisible par ce navigateur. */
async function pickSource(sources, videoEl, maxShort) {
  const by = Object.fromEntries(sources.map((s) => [s.codec, s.url]));
  const big = Math.max(maxShort || 1080, 360);
  const dims = [Math.round((big * 16) / 9), big];
  const native = videoEl.canPlayType('application/vnd.apple.mpegurl');
  const Hls = await loadHls().catch(() => null);
  if (Hls?.isSupported()) {
    if (by.av1 && await decodes('video/mp4; codecs="av01.0.08M.10"', ...dims)) return { url: by.av1, codec: 'av1', engine: 'hls.js', Hls };
    if (by.hevc && await decodes('video/mp4; codecs="hvc1.1.6.L120.90"', ...dims)) return { url: by.hevc, codec: 'hevc', engine: 'hls.js', Hls };
    if (by.h264) return { url: by.h264, codec: 'h264', engine: 'hls.js', Hls };
  }
  if (native) {
    if (by.hevc && videoEl.canPlayType('video/mp4; codecs="hvc1.1.6.L120.90"')) return { url: by.hevc, codec: 'hevc', engine: 'native' };
    if (by.h264) return { url: by.h264, codec: 'h264', engine: 'native' };
  }
  return null;
}

function qualityLabel(q) {
  if (!q) return '';
  if (q.key === 'native') return `Qualité d’origine (${q.short_side}p)`;
  if (q.key === '2160') return '2160p · 4K';
  return q.label || `${q.short_side}p`;
}

/**
 * @param {object} o
 * @param {object} o.video      détails (/api/videos/:id → video)
 * @param {object} o.playback   sources (/api/videos/:id/playback)
 * @param {number} [o.startAt]  position de départ (s)
 * @param {number} [o.resumeAt] position proposée à la reprise
 * @param {boolean} [o.autoplay]
 * @param {Function} [o.getNext] () => vidéo suivante { id, title, thumbnail, href } | null
 * @param {Function} [o.onNext]  (next) => void
 * @param {Function} [o.onCinema] (on) => void
 * @param {Function} [o.onMini]  () => void
 */
export function createPlayer(o) {
  const { video: meta, playback } = o;
  const videoEl = h('video', {
    playsinline: true, 'webkit-playsinline': true, preload: 'metadata', crossorigin: 'anonymous',
    poster: meta.thumbnail?.large || '', 'aria-label': meta.title,
  });
  videoEl.playsInline = true;
  const qualities = (playback.qualities || meta.qualities || []).slice();
  const maxShort = Math.max(0, ...qualities.map((q) => q.short_side || 0));
  const portrait = meta.width && meta.height && meta.height > meta.width;

  // Pistes de sous-titres
  const capLang = pref('captions_language', null);
  for (const s of playback.subtitles || []) {
    videoEl.append(h('track', { kind: 'subtitles', src: s.url, srclang: s.language, label: s.label, default: pref('captions_enabled', false) && (capLang ? s.language === capLang : s.isDefault) }));
  }

  // Éléments d'interface
  const bigPlay = h('button.player-big', { type: 'button', 'aria-label': 'Lecture' }, icon('play'));
  const spinner = h('div.player-spinner', { role: 'progressbar', 'aria-label': 'Chargement' });
  const flash = h('div.player-flash');
  const seekL = h('div.player-seek-hint.left', '−10 s');
  const seekR = h('div.player-seek-hint.right', '+10 s');
  const buffered = h('div.player-buffered');
  const played = h('div.player-played');
  const hoverbar = h('div.player-hoverbar');
  const handle = h('div.player-handle');
  const previewImg = h('div.player-preview-img');
  const previewTime = h('div.player-preview-time');
  const preview = h('div.player-preview', previewImg, previewTime);
  const progress = h('div.player-progress', { role: 'slider', tabindex: '0', 'aria-label': 'Position de lecture', 'aria-valuemin': '0' },
    h('div.player-rail', buffered, hoverbar, played, handle), preview);
  const btnPlay = h('button.pbtn', { type: 'button', 'aria-label': 'Lecture (k)' }, icon('play'));
  const btnNext = h('button.pbtn.hide-mini', { type: 'button', 'aria-label': 'Vidéo suivante (Maj+N)' }, icon('next'));
  const btnMute = h('button.pbtn', { type: 'button', 'aria-label': 'Couper le son (m)' }, icon('volume'));
  const volume = h('input', { type: 'range', min: '0', max: '1', step: '0.05', 'aria-label': 'Volume' });
  const time = h('span.player-time', '0:00 / 0:00');
  const btnCC = h('button.pbtn.hide-mini', { type: 'button', 'aria-label': 'Sous-titres (c)', hidden: !(playback.subtitles || []).length }, icon('captions'));
  const btnSettings = h('button.pbtn', { type: 'button', 'aria-label': 'Paramètres', 'aria-haspopup': 'menu' }, icon('gear'));
  const btnMini = h('button.pbtn.hide-mini.hide-narrow', { type: 'button', 'aria-label': 'Mini-lecteur (i)', hidden: !o.onMini }, icon('mini'));
  const btnCinema = h('button.pbtn.hide-mini.hide-narrow', { type: 'button', 'aria-label': 'Mode cinéma (t)', hidden: !o.onCinema }, icon('cinema'));
  const btnFull = h('button.pbtn.hide-mini', { type: 'button', 'aria-label': 'Plein écran (f)' }, icon('fullscreen'));
  const controls = h('div.player-controls', progress,
    h('div.player-bar', btnPlay, btnNext, h('div.player-volume', btnMute, volume), time, h('div.spacer'), btnCC, btnSettings, btnMini, btnCinema, btnFull));
  const root = h(`div.player.paused${portrait ? '.portrait-video' : ''}`, { tabindex: '-1', 'data-video': meta.id },
    videoEl, h('div.player-shade'), spinner, flash, seekL, seekR, bigPlay, controls);

  let hls = null; let source = null; let destroyed = false; let menu = null;
  let hideTimer = null; let lastHistoryAt = 0; let watchedAcc = 0; let lastTick = null; let viewSent = false;
  let nextOverlay = null; let cinema = false;
  const viewThreshold = Math.min(state.config?.playback?.viewThresholdSeconds || 10, Math.max(3, (meta.duration || 30) * 0.3));
  const historyEvery = Math.max(state.config?.playback?.historyMinIntervalMs || 10_000, 15_000);

  /* ---------------- Chargement de la source ---------------- */
  async function init() {
    root.classList.add('loading');
    source = await pickSource(playback.sources || [], videoEl, maxShort);
    if (destroyed) return;
    if (!source) { showError('Votre navigateur ne peut pas lire cette vidéo. Mettez-le à jour ou essayez un autre navigateur.', false); return; }
    videoEl.volume = Number(pref('volume', 1));
    videoEl.muted = Boolean(pref('muted', false));
    videoEl.playbackRate = Number(pref('playback_speed', 1)) || 1;
    if (source.engine === 'hls.js') {
      const { Hls } = source;
      const usingMMS = !window.MediaSource && window.ManagedMediaSource;
      if (usingMMS) videoEl.disableRemotePlayback = true;
      hls = new Hls({
        capLevelToPlayerSize: true, startLevel: -1, maxBufferLength: 30, maxMaxBufferLength: 120, backBufferLength: 60,
        enableWorker: true, lowLatencyMode: false, startPosition: o.startAt || -1,
      });
      let mediaErrors = 0; let netErrors = 0;
      hls.on(Hls.Events.ERROR, (_e, data) => {
        if (!data.fatal) return;
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR && netErrors < 3) { netErrors += 1; setTimeout(() => hls?.startLoad(), 1000 * netErrors); return; }
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaErrors < 2) { mediaErrors += 1; hls.recoverMediaError(); return; }
        if (source.codec !== 'h264' && (playback.sources || []).some((s) => s.codec === 'h264')) {
          // Repli automatique vers H.264 si le décodage AV1/HEVC échoue malgré l'annonce du navigateur.
          const pos = videoEl.currentTime;
          hls.destroy();
          source = { ...source, codec: 'h264', url: playback.sources.find((s) => s.codec === 'h264').url };
          o.startAt = pos;
          hls = null;
          attachHls(Hls, pos);
          return;
        }
        showError(data.type === Hls.ErrorTypes.NETWORK_ERROR ? 'La connexion au serveur vidéo a été interrompue.' : 'La lecture a rencontré une erreur.', true);
      });
      hls.on(Hls.Events.MANIFEST_PARSED, () => applyDefaultQuality());
      hls.on(Hls.Events.LEVEL_SWITCHED, () => { if (menu?.dataset.view === 'root') renderMenu('root'); });
      hls.loadSource(source.url);
      hls.attachMedia(videoEl);
    } else {
      videoEl.src = source.url.startsWith('/') ? location.origin + source.url : source.url;
      if (o.startAt) videoEl.addEventListener('loadedmetadata', () => { videoEl.currentTime = o.startAt; }, { once: true });
    }
    if (o.autoplay) {
      videoEl.play().catch(() => {
        // Lecture automatique bloquée (règles du navigateur) : on réessaie en muet.
        videoEl.muted = true;
        videoEl.play().catch(() => root.classList.remove('loading'));
      });
    } else root.classList.remove('loading');
    if (o.resumeAt && !o.startAt) showResume(o.resumeAt);
  }

  function attachHls(Hls, pos) {
    hls = new Hls({ capLevelToPlayerSize: true, startPosition: pos });
    hls.on(Hls.Events.ERROR, (_e, d) => { if (d.fatal) showError('La lecture a rencontré une erreur.', true); });
    hls.on(Hls.Events.MANIFEST_PARSED, () => { applyDefaultQuality(); videoEl.play().catch(() => {}); });
    hls.loadSource(source.url);
    hls.attachMedia(videoEl);
  }

  function levelQuality(level) {
    const s = Math.min(level.width || 0, level.height || 0);
    return qualities.find((q) => q.short_side === s) || qualities.find((q) => Math.abs((q.short_side || 0) - s) <= 2) || { key: String(s), label: `${s}p`, short_side: s };
  }
  function applyDefaultQuality() {
    const wanted = pref('default_quality', 'auto');
    if (!hls || wanted === 'auto') return;
    const idx = hls.levels.findIndex((l) => levelQuality(l).key === wanted);
    if (idx >= 0) { hls.currentLevel = idx; hls.loadLevel = idx; }
  }

  /* ---------------- États et affichage ---------------- */
  function setPlayingUI() {
    const playing = !videoEl.paused && !videoEl.ended;
    root.classList.toggle('playing', playing);
    root.classList.toggle('paused', !playing);
    btnPlay.replaceChildren(icon(playing ? 'pause' : (videoEl.ended ? 'replay' : 'play')));
    btnPlay.setAttribute('aria-label', playing ? 'Pause (k)' : 'Lecture (k)');
    if (playing) scheduleHide(); else showControls();
  }
  function updateTime() {
    const d = videoEl.duration || meta.duration || 0;
    const t = videoEl.currentTime || 0;
    played.style.width = `${d ? (t / d) * 100 : 0}%`;
    handle.style.left = played.style.width;
    time.textContent = `${fmtDuration(t)} / ${fmtDuration(d)}`;
    progress.setAttribute('aria-valuemax', String(Math.round(d)));
    progress.setAttribute('aria-valuenow', String(Math.round(t)));
    progress.setAttribute('aria-valuetext', `${fmtDuration(t)} sur ${fmtDuration(d)}`);
  }
  function updateBuffered() {
    const d = videoEl.duration || 0;
    const b = videoEl.buffered;
    let end = 0;
    for (let i = 0; i < b.length; i++) if (b.start(i) <= videoEl.currentTime + 0.5) end = Math.max(end, b.end(i));
    buffered.style.width = `${d ? (end / d) * 100 : 0}%`;
  }
  function updateVolume() {
    const v = videoEl.muted ? 0 : videoEl.volume;
    volume.value = String(v);
    btnMute.replaceChildren(icon(v === 0 ? 'mute' : v < 0.5 ? 'volume-low' : 'volume'));
    btnMute.setAttribute('aria-label', videoEl.muted ? 'Activer le son (m)' : 'Couper le son (m)');
  }
  function showControls() {
    root.classList.remove('controls-hidden');
    clearTimeout(hideTimer);
  }
  function scheduleHide() {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => { if (!videoEl.paused && !menu && !progress.classList.contains('dragging')) root.classList.add('controls-hidden'); }, 2600);
  }
  function flashIcon(name) {
    flash.replaceChildren(icon(name, 'i-lg'));
    flash.classList.remove('show'); void flash.offsetWidth; flash.classList.add('show');
  }
  function showError(message, retry) {
    root.classList.remove('loading');
    root.querySelector('.player-overlay.error')?.remove();
    root.append(h('div.player-overlay.error', h('div.box', icon('warning', 'i-lg'), h('p', message),
      retry ? h('button.btn.btn-primary', { type: 'button', onclick: () => { root.querySelector('.player-overlay.error')?.remove(); reload(); } }, 'Réessayer') : null)));
  }
  function reload() {
    const pos = videoEl.currentTime;
    teardownSource();
    o.startAt = pos;
    o.autoplay = true;
    init().catch((err) => showError(err.message, true));
  }
  function showResume(at) {
    const box = h('div.player-resume', `Reprendre à ${fmtDuration(at)} ?`,
      h('button.btn.btn-primary.btn-sm', { type: 'button', onclick: () => { seek(at); play(); box.remove(); } }, 'Reprendre'),
      h('button.icon-btn', { type: 'button', 'aria-label': 'Ignorer', style: { color: '#fff', width: '30px', height: '30px' }, onclick: () => box.remove() }, icon('close', 'i-sm')));
    root.append(box);
    setTimeout(() => box.remove(), 12_000);
  }

  /* ---------------- Actions ---------------- */
  function play() { return videoEl.play().catch(() => {}); }
  function pause() { videoEl.pause(); }
  function toggle() { if (videoEl.paused || videoEl.ended) { play(); flashIcon('play'); } else { pause(); flashIcon('pause'); } }
  function seek(t) {
    const d = videoEl.duration || meta.duration || 0;
    videoEl.currentTime = Math.max(0, Math.min(d ? d - 0.05 : t, t));
    updateTime();
  }
  function seekBy(delta) {
    seek((videoEl.currentTime || 0) + delta);
    const el = delta < 0 ? seekL : seekR;
    el.textContent = `${delta > 0 ? '+' : '−'}${Math.abs(delta)} s`;
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  }
  function setSpeed(r) { videoEl.playbackRate = r; setPref('playback_speed', r); }
  function toggleMute() { videoEl.muted = !videoEl.muted; if (!videoEl.muted && videoEl.volume === 0) videoEl.volume = 0.5; setPref('muted', videoEl.muted); }
  function captionsTracks() { return [...videoEl.textTracks].filter((t) => t.kind === 'subtitles' || t.kind === 'captions'); }
  function setCaptions(index) {
    captionsTracks().forEach((t, i) => { t.mode = i === index ? 'showing' : 'disabled'; });
    btnCC.classList.toggle('on', index >= 0);
    setPref('captions_enabled', index >= 0);
    if (index >= 0) setPref('captions_language', captionsTracks()[index].language);
  }
  function toggleCaptions() {
    const tracks = captionsTracks();
    if (!tracks.length) return;
    const showing = tracks.findIndex((t) => t.mode === 'showing');
    if (showing >= 0) setCaptions(-1);
    else {
      const lang = pref('captions_language', null);
      const idx = Math.max(0, tracks.findIndex((t) => t.language === lang));
      setCaptions(idx);
    }
  }
  function isFullscreen() { return Boolean(document.fullscreenElement || document.webkitFullscreenElement) || root.classList.contains('fake-fullscreen'); }
  async function toggleFullscreen() {
    if (isFullscreen()) {
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
      else if (document.webkitFullscreenElement) document.webkitExitFullscreen?.();
      root.classList.remove('fake-fullscreen');
    } else if (root.requestFullscreen) {
      await root.requestFullscreen({ navigationUI: 'hide' }).catch(() => root.classList.add('fake-fullscreen'));
      if (portrait === false && screen.orientation?.lock) screen.orientation.lock('landscape').catch(() => {});
    } else if (root.webkitRequestFullscreen) root.webkitRequestFullscreen();
    else if (videoEl.webkitEnterFullscreen) videoEl.webkitEnterFullscreen(); // iPhone
    else root.classList.add('fake-fullscreen');
  }
  function onFullscreenChange() {
    btnFull.replaceChildren(icon(isFullscreen() ? 'fullscreen-exit' : 'fullscreen'));
    btnFull.setAttribute('aria-label', isFullscreen() ? 'Quitter le plein écran (f)' : 'Plein écran (f)');
  }
  function toggleCinema() {
    cinema = !cinema;
    btnCinema.classList.toggle('on', cinema);
    o.onCinema?.(cinema);
  }

  /* ---------------- Menu des paramètres ---------------- */
  function closeSettings() {
    menu?.remove();
    menu = null;
    btnSettings.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', outside, true);
    if (!videoEl.paused) scheduleHide();
  }
  function outside(e) { if (menu && !menu.contains(e.target) && !btnSettings.contains(e.target)) closeSettings(); }
  function option(label, checked, onClick) {
    return h('button', { type: 'button', role: 'menuitemradio', 'aria-checked': String(checked), onclick: onClick }, icon('check', 'checkmark'), h('span', label));
  }
  function currentQualityText() {
    if (!hls) return 'Auto';
    const lvl = hls.levels[hls.currentLevel] || hls.levels[hls.loadLevel];
    const auto = hls.autoLevelEnabled;
    const label = lvl ? qualityLabel(levelQuality(lvl)) : '';
    return auto ? `Auto${label ? ` (${label})` : ''}` : label;
  }
  function renderMenu(view) {
    if (!menu) return;
    clear(menu);
    menu.dataset.view = view;
    const back = (title) => h('button.menu-title', { type: 'button', onclick: () => renderMenu('root') }, icon('chevron-left', 'i-sm'), h('span', title));
    if (view === 'root') {
      const autoplay = h('input', { type: 'checkbox', checked: pref('autoplay', true), onchange: (e) => setPref('autoplay', e.target.checked) });
      const tracks = captionsTracks();
      const audio = hls?.audioTracks || [];
      append(menu, [
        h('button', { type: 'button', onclick: () => renderMenu('quality') }, icon('film', 'i-sm'), h('span', 'Qualité'), h('span.value', currentQualityText())),
        h('button', { type: 'button', onclick: () => renderMenu('speed') }, icon('speed', 'i-sm'), h('span', 'Vitesse'), h('span.value', videoEl.playbackRate === 1 ? 'Normale' : `${videoEl.playbackRate}×`)),
        tracks.length ? h('button', { type: 'button', onclick: () => renderMenu('captions') }, icon('captions', 'i-sm'), h('span', 'Sous-titres'), h('span.value', tracks.find((t) => t.mode === 'showing')?.label || 'Désactivés')) : null,
        audio.length > 1 ? h('button', { type: 'button', onclick: () => renderMenu('audio') }, icon('audio', 'i-sm'), h('span', 'Piste audio'), h('span.value', audio[hls.audioTrack]?.name || '')) : null,
        h('label.switch', { style: { padding: '10px 12px', width: '100%' } }, icon('next', 'i-sm'), h('span.grow', 'Lecture automatique'), autoplay),
      ]);
    } else if (view === 'quality') {
      menu.append(back('Qualité'));
      if (!hls) {
        menu.append(h('p.small', { style: { padding: '8px 12px', color: 'rgba(255,255,255,.7)' } }, 'La qualité est ajustée automatiquement par votre navigateur selon votre connexion.'));
      } else {
        const levels = hls.levels.map((l, i) => ({ i, q: levelQuality(l), l })).sort((a, b) => (b.q.short_side || 0) - (a.q.short_side || 0));
        for (const { i, q } of levels) {
          menu.append(option(qualityLabel(q), !hls.autoLevelEnabled && hls.currentLevel === i, () => {
            hls.currentLevel = i; setPref('default_quality', q.key); closeSettings();
          }));
        }
        menu.append(option('Automatique (recommandé)', hls.autoLevelEnabled, () => { hls.currentLevel = -1; setPref('default_quality', 'auto'); closeSettings(); }));
      }
    } else if (view === 'speed') {
      menu.append(back('Vitesse de lecture'));
      for (const s of SPEEDS) menu.append(option(s === 1 ? 'Normale' : `${s}×`, videoEl.playbackRate === s, () => { setSpeed(s); closeSettings(); }));
    } else if (view === 'captions') {
      menu.append(back('Sous-titres'));
      const tracks = captionsTracks();
      menu.append(option('Désactivés', !tracks.some((t) => t.mode === 'showing'), () => { setCaptions(-1); closeSettings(); }));
      tracks.forEach((t, i) => menu.append(option(t.label || t.language, t.mode === 'showing', () => { setCaptions(i); closeSettings(); })));
    } else if (view === 'audio') {
      menu.append(back('Piste audio'));
      hls.audioTracks.forEach((t, i) => menu.append(option(t.name || t.lang || `Piste ${i + 1}`, hls.audioTrack === i, () => { hls.audioTrack = i; closeSettings(); })));
    }
    menu.querySelector('button')?.focus({ preventScroll: true });
  }
  function toggleSettings() {
    if (menu) { closeSettings(); return; }
    menu = h('div.player-menu', { role: 'menu' });
    root.append(menu);
    btnSettings.setAttribute('aria-expanded', 'true');
    renderMenu('root');
    showControls();
    setTimeout(() => document.addEventListener('pointerdown', outside, true));
  }

  /* ---------------- Barre de progression & aperçus ---------------- */
  const sb = playback.storyboard;
  function previewAt(t) {
    const d = videoEl.duration || meta.duration || 0;
    previewTime.textContent = fmtDuration(t);
    if (!sb?.sheets?.length) { previewImg.hidden = true; return; }
    const idx = Math.min(sb.frames - 1, Math.floor(t / sb.interval));
    const sheet = Math.floor(idx / sb.perSheet);
    const within = idx % sb.perSheet;
    const col = within % sb.columns; const row = Math.floor(within / sb.columns);
    const url = sb.sheets[Math.min(sheet, sb.sheets.length - 1)];
    previewImg.hidden = false;
    Object.assign(previewImg.style, {
      width: `${sb.tileWidth}px`, height: `${sb.tileHeight}px`, backgroundImage: `url("${url}")`,
      backgroundPosition: `-${col * sb.tileWidth}px -${row * sb.tileHeight}px`,
      backgroundSize: `${sb.columns * sb.tileWidth}px ${sb.rows * sb.tileHeight}px`,
    });
    return d;
  }
  function posFromEvent(e) {
    const r = progress.getBoundingClientRect();
    const x = Math.max(0, Math.min(r.width, e.clientX - r.left));
    const d = videoEl.duration || meta.duration || 0;
    return { ratio: r.width ? x / r.width : 0, t: d * (r.width ? x / r.width : 0), x, width: r.width };
  }
  function movePreview(e) {
    const p = posFromEvent(e);
    hoverbar.style.width = `${p.ratio * 100}%`;
    previewAt(p.t);
    const half = (sb?.tileWidth || 60) / 2 + 4;
    preview.style.left = `${Math.max(half, Math.min(p.width - half, p.x))}px`;
  }
  progress.addEventListener('pointermove', movePreview);
  progress.addEventListener('pointerdown', (e) => {
    progress.setPointerCapture(e.pointerId);
    progress.classList.add('dragging');
    const wasPlaying = !videoEl.paused;
    pause();
    const onMove = (ev) => { movePreview(ev); const p = posFromEvent(ev); played.style.width = `${p.ratio * 100}%`; handle.style.left = played.style.width; };
    onMove(e);
    const onUp = (ev) => {
      progress.classList.remove('dragging');
      seek(posFromEvent(ev).t);
      if (wasPlaying) play();
      progress.removeEventListener('pointermove', onMove);
      progress.removeEventListener('pointerup', onUp);
      progress.removeEventListener('pointercancel', onUp);
    };
    progress.addEventListener('pointermove', onMove);
    progress.addEventListener('pointerup', onUp);
    progress.addEventListener('pointercancel', onUp);
  });
  progress.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') { seekBy(-5); e.preventDefault(); e.stopPropagation(); }
    if (e.key === 'ArrowRight') { seekBy(5); e.preventDefault(); e.stopPropagation(); }
  });

  /* ---------------- Gestes tactiles et souris ---------------- */
  let lastTap = 0; let tapTimer = null;
  videoEl.addEventListener('click', (e) => {
    if (e.pointerType === 'touch' || matchMedia('(hover: none)').matches) {
      const now = Date.now();
      const r = root.getBoundingClientRect();
      const zone = (e.clientX - r.left) / r.width;
      if (now - lastTap < 300) {
        clearTimeout(tapTimer);
        if (zone < 0.35) seekBy(-10); else if (zone > 0.65) seekBy(10); else toggleFullscreen();
        lastTap = 0;
        return;
      }
      lastTap = now;
      tapTimer = setTimeout(() => {
        if (root.classList.contains('controls-hidden') || videoEl.paused) { showControls(); if (!videoEl.paused) scheduleHide(); }
        else root.classList.add('controls-hidden');
      }, 280);
      return;
    }
    toggle();
  });
  videoEl.addEventListener('dblclick', (e) => { if (!matchMedia('(hover: none)').matches) { e.preventDefault(); toggleFullscreen(); } });
  root.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') { showControls(); if (!videoEl.paused) scheduleHide(); } });
  root.addEventListener('pointerleave', () => { if (!videoEl.paused) scheduleHide(); });

  bigPlay.addEventListener('click', () => { play(); });
  btnPlay.addEventListener('click', toggle);
  btnNext.addEventListener('click', () => { const n = o.getNext?.(); if (n) o.onNext?.(n); });
  btnMute.addEventListener('click', toggleMute);
  volume.addEventListener('input', () => { videoEl.volume = Number(volume.value); videoEl.muted = videoEl.volume === 0; setPref('volume', videoEl.volume); setPref('muted', videoEl.muted); });
  btnCC.addEventListener('click', toggleCaptions);
  btnSettings.addEventListener('click', toggleSettings);
  btnCinema.addEventListener('click', toggleCinema);
  btnMini.addEventListener('click', () => o.onMini?.());
  btnFull.addEventListener('click', toggleFullscreen);
  document.addEventListener('fullscreenchange', onFullscreenChange);
  document.addEventListener('webkitfullscreenchange', onFullscreenChange);

  /* ---------------- Événements média ---------------- */
  videoEl.addEventListener('play', () => { setPlayingUI(); nextOverlay?.remove(); nextOverlay = null; });
  videoEl.addEventListener('pause', () => { setPlayingUI(); sendHistory(true); });
  videoEl.addEventListener('playing', () => root.classList.remove('loading'));
  videoEl.addEventListener('waiting', () => root.classList.add('loading'));
  videoEl.addEventListener('canplay', () => root.classList.remove('loading'));
  videoEl.addEventListener('loadedmetadata', () => { updateTime(); btnNext.hidden = !o.getNext?.(); syncCaptionsButton(); });
  videoEl.addEventListener('progress', updateBuffered);
  videoEl.addEventListener('volumechange', updateVolume);
  videoEl.addEventListener('timeupdate', () => {
    updateTime(); updateBuffered();
    const now = performance.now();
    if (!videoEl.paused && lastTick !== null) watchedAcc += Math.min(2, (now - lastTick) / 1000) * videoEl.playbackRate;
    lastTick = videoEl.paused ? null : now;
    if (!viewSent && watchedAcc >= viewThreshold) {
      viewSent = true;
      post(`/api/videos/${meta.id}/view`).catch(() => {});
    }
    if (Date.now() - lastHistoryAt > historyEvery) sendHistory(false);
  });
  videoEl.addEventListener('ended', () => {
    setPlayingUI();
    sendHistory(true, true);
    const next = o.getNext?.();
    if (next && pref('autoplay', true)) showNextCountdown(next);
  });
  videoEl.addEventListener('error', () => {
    if (source?.engine === 'native') showError('La lecture a rencontré une erreur.', true);
  });
  function syncCaptionsButton() {
    btnCC.classList.toggle('on', captionsTracks().some((t) => t.mode === 'showing'));
  }

  function sendHistory(force, completed = false) {
    const delta = Math.round(watchedAcc);
    if (!force && delta < 5) return;
    lastHistoryAt = Date.now();
    watchedAcc = 0;
    beacon('/api/history', { video_id: meta.id, position: Number((videoEl.currentTime || 0).toFixed(1)), watched_delta: delta, completed });
  }

  function showNextCountdown(next) {
    let left = 8;
    const R = 24; const C = 2 * Math.PI * R;
    const fg = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    const bg = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 56 56'); svg.setAttribute('class', 'player-countdown');
    for (const [c, cls] of [[bg, 'bg'], [fg, 'fg']]) { c.setAttribute('cx', '28'); c.setAttribute('cy', '28'); c.setAttribute('r', String(R)); c.setAttribute('class', cls); svg.append(c); }
    fg.style.strokeDasharray = String(C);
    fg.style.strokeDashoffset = '0';
    const label = h('span', `Lecture dans ${left} s`);
    const cancel = () => { clearInterval(timer); nextOverlay?.remove(); nextOverlay = null; };
    nextOverlay = h('div.player-overlay', h('div.box',
      h('div.small', { style: { opacity: 0.8 } }, 'À suivre'),
      h('div.player-next-card', next.thumbnail ? h('img', { src: next.thumbnail, alt: '' }) : null, h('strong.clamp-2', next.title)),
      h('div.row', svg, label),
      h('div.row', h('button.btn.btn-outline', { type: 'button', style: { color: '#fff' }, onclick: cancel }, 'Annuler'),
        h('button.btn.btn-primary', { type: 'button', onclick: () => { cancel(); o.onNext?.(next); } }, 'Lire maintenant'))));
    root.append(nextOverlay);
    const timer = setInterval(() => {
      left -= 1;
      label.textContent = `Lecture dans ${left} s`;
      fg.style.strokeDashoffset = String((C * (8 - left)) / 8);
      if (left <= 0) { cancel(); o.onNext?.(next); }
    }, 1000);
  }

  /* ---------------- Raccourcis clavier ---------------- */
  function onKey(e) {
    if (destroyed || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t && (/INPUT|TEXTAREA|SELECT/.test(t.tagName) || t.isContentEditable)) return;
    if (document.querySelector('.modal-backdrop')) return;
    if (menu && e.key === 'Escape') { closeSettings(); return; }
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const map = {
      ' ': toggle, k: toggle, j: () => seekBy(-10), l: () => seekBy(10), ArrowLeft: () => seekBy(-5), ArrowRight: () => seekBy(5),
      ArrowUp: () => { videoEl.muted = false; videoEl.volume = Math.min(1, videoEl.volume + 0.05); setPref('volume', videoEl.volume); },
      ArrowDown: () => { videoEl.volume = Math.max(0, videoEl.volume - 0.05); setPref('volume', videoEl.volume); },
      m: toggleMute, f: toggleFullscreen, c: toggleCaptions, t: () => o.onCinema && toggleCinema(), i: () => o.onMini?.(),
      Home: () => seek(0), End: () => seek((videoEl.duration || 0) - 1),
      '>': () => setSpeed(SPEEDS[Math.min(SPEEDS.length - 1, SPEEDS.indexOf(videoEl.playbackRate) + 1)] || 1),
      '<': () => setSpeed(SPEEDS[Math.max(0, SPEEDS.indexOf(videoEl.playbackRate) - 1)] || 1),
      ',': () => { if (videoEl.paused) seek(videoEl.currentTime - 1 / 30); },
      '.': () => { if (videoEl.paused) seek(videoEl.currentTime + 1 / 30); },
    };
    if (e.shiftKey && k === 'n') { const n = o.getNext?.(); if (n) { o.onNext?.(n); e.preventDefault(); } return; }
    if (/^[0-9]$/.test(k)) { seek(((videoEl.duration || 0) * Number(k)) / 10); e.preventDefault(); return; }
    if (map[k] && !(k === ' ' && t?.tagName === 'BUTTON')) { e.preventDefault(); map[k](); showControls(); if (!videoEl.paused) scheduleHide(); }
  }
  document.addEventListener('keydown', onKey);

  /* ---------------- Cycle de vie ---------------- */
  function teardownSource() {
    if (hls) { hls.destroy(); hls = null; }
    videoEl.removeAttribute('src');
    videoEl.load();
  }
  function destroy() {
    if (destroyed) return;
    sendHistory(true);
    destroyed = true;
    closeSettings();
    clearTimeout(hideTimer);
    document.removeEventListener('keydown', onKey);
    document.removeEventListener('fullscreenchange', onFullscreenChange);
    document.removeEventListener('webkitfullscreenchange', onFullscreenChange);
    removeEventListener('pagehide', onHide);
    teardownSource();
    root.remove();
  }
  const onHide = () => sendHistory(true);
  addEventListener('pagehide', onHide);

  updateVolume();
  updateTime();
  init().catch((err) => showError(err.message, true));

  return {
    el: root, videoEl, meta,
    play, pause, seek, destroy, toggleFullscreen,
    get currentTime() { return videoEl.currentTime; },
    isPlaying: () => !videoEl.paused && !videoEl.ended,
    setCinema(on) { cinema = on; btnCinema.classList.toggle('on', on); },
    setOptions(patch) { Object.assign(o, patch); btnNext.hidden = !o.getNext?.(); btnMini.hidden = !o.onMini; btnCinema.hidden = !o.onCinema; },
    get keyboardEnabled() { return !destroyed; },
  };
}
