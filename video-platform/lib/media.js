/**
 * Traitement vidéo : analyse FFprobe, choix des rendus, compression adaptative,
 * encodage HLS (fMP4/CMAF), miniatures, storyboard, vérification des sorties.
 *
 * Aucune vidéo n'est chargée en mémoire : FFmpeg travaille sur des fichiers
 * temporaires contrôlés, en flux.
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import settings from '../settings.js';

const F = settings.ffmpeg;
const E = settings.encoding;
const NICE = fs.existsSync('/usr/bin/nice') ? '/usr/bin/nice' : null;

export class MediaError extends Error {
  constructor(code, message, userMessage) {
    super(message);
    this.code = code;
    this.userMessage = userMessage || message;
    this.permanent = true; // une nouvelle tentative ne changera rien
  }
}

/* ------------------------------------------------------------------ */
/* Exécution contrôlée                                                  */
/* ------------------------------------------------------------------ */
export function run(cmd, args, { timeoutMs = 10 * 60_000, onProgressLine, nice = false, signal } = {}) {
  return new Promise((resolve, reject) => {
    const useNice = nice && NICE;
    const child = spawn(useNice ? NICE : cmd, useNice ? ['-n', String(F.niceLevel), cmd, ...args] : args, {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = ''; let stderr = ''; let killed = false; let buf = '';
    const timer = setTimeout(() => { killed = true; child.kill('SIGKILL'); }, timeoutMs);
    const onAbort = () => { killed = true; child.kill('SIGKILL'); };
    signal?.addEventListener('abort', onAbort, { once: true });
    child.stdout.on('data', (d) => {
      if (onProgressLine) {
        buf += d.toString();
        let i;
        while ((i = buf.indexOf('\n')) >= 0) { onProgressLine(buf.slice(0, i)); buf = buf.slice(i + 1); }
      } else if (stdout.length < 8 * 1024 * 1024) {
        stdout += d.toString();
      }
    });
    child.stderr.on('data', (d) => { stderr = (stderr + d.toString()).slice(-16_000); });
    child.on('error', (err) => { clearTimeout(timer); reject(err); });
    child.on('close', (code) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      if (killed) return reject(Object.assign(new Error(`${path.basename(cmd)} interrompu (délai dépassé ou annulation)`), { code: 'timeout', stderr }));
      if (code !== 0) return reject(Object.assign(new Error(`${path.basename(cmd)} a échoué (code ${code}): ${stderr.trim().split('\n').slice(-3).join(' | ')}`), { code: 'ffmpeg_failed', stderr }));
      resolve({ stdout, stderr });
    });
  });
}

/* ------------------------------------------------------------------ */
/* Analyse                                                              */
/* ------------------------------------------------------------------ */
export async function probe(file, { timeoutMs = 120_000 } = {}) {
  const { stdout } = await run(F.ffprobePath, [
    '-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', '-show_error', file,
  ], { timeoutMs });
  return JSON.parse(stdout || '{}');
}

const ACCEPTED_FORMATS = [
  { test: /(^|,)mov(,|$)|(^|,)mp4(,|$)/, container: 'mp4/mov' },
  { test: /(^|,)matroska(,|$)|(^|,)webm(,|$)/, container: 'mkv/webm' },
  { test: /^avi$/, container: 'avi' },
];
const ISO639_2 = {
  fre: 'fr', fra: 'fr', eng: 'en', spa: 'es', ger: 'de', deu: 'de', ita: 'it', por: 'pt', jpn: 'ja', ara: 'ar',
  chi: 'zh', zho: 'zh', rus: 'ru', dut: 'nl', nld: 'nl', kor: 'ko', pol: 'pl', tur: 'tr', swe: 'sv', nor: 'no',
  dan: 'da', fin: 'fi', gre: 'el', ell: 'el', heb: 'he', hin: 'hi', ukr: 'uk', cze: 'cs', ces: 'cs', rum: 'ro', ron: 'ro',
};
/** Code de langue BCP 47 (2 lettres quand il existe), ou null. */
export function normalizeLanguage(code) {
  const c = String(code || '').toLowerCase().trim();
  if (!c || c === 'und' || !/^[a-z]{2,3}$/.test(c)) return null;
  return c.length === 2 ? c : ISO639_2[c] || c;
}
const IMAGE_CODECS = new Set(['png', 'gif', 'bmp', 'tiff', 'webp', 'jpegls', 'apng']);
const parseRate = (r) => {
  if (!r || r === '0/0') return 0;
  const [a, b] = r.split('/').map(Number);
  return b ? a / b : Number(a) || 0;
};

function rotationOf(stream) {
  const sd = (stream.side_data_list || []).find((s) => s.rotation !== undefined);
  let rot = sd ? Number(sd.rotation) : Number(stream.tags?.rotate || 0);
  rot = ((Math.round(rot / 90) * 90) % 360 + 360) % 360;
  return rot;
}

/** Normalise le résultat de FFprobe et valide le fichier. Lève MediaError si inutilisable. */
export function analyze(probeData) {
  const fmt = probeData.format || {};
  const formatName = fmt.format_name || '';
  const acc = ACCEPTED_FORMATS.find((f) => f.test.test(formatName));
  if (!acc) throw new MediaError('unsupported_format', `Format non accepté: ${formatName}`, 'Format de fichier non pris en charge. Formats acceptés : MP4, MOV, MKV, WebM, AVI.');
  const streams = probeData.streams || [];
  const vs = streams.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic);
  if (!vs) throw new MediaError('no_video', 'Aucune piste vidéo', 'Le fichier ne contient aucune piste vidéo exploitable.');
  if (IMAGE_CODECS.has(vs.codec_name)) throw new MediaError('image_only', `Codec image: ${vs.codec_name}`, "Le fichier contient une image et non une vidéo.");
  const duration = Number(fmt.duration) || Number(vs.duration) || 0;
  if (!(duration >= 0.5)) throw new MediaError('too_short', `Durée invalide: ${duration}`, 'La vidéo est vide ou trop courte (moins d’une demi-seconde).');
  const width = Number(vs.width) || 0;
  const height = Number(vs.height) || 0;
  if (width < 16 || height < 16) throw new MediaError('bad_dimensions', `Dimensions invalides ${width}x${height}`, 'Dimensions de l’image invalides.');
  if (width > 8192 || height > 8192) throw new MediaError('too_large_dimensions', `Dimensions ${width}x${height}`, 'Les vidéos au-delà de 8K ne sont pas prises en charge.');

  const rotation = rotationOf(vs);
  let sarNum = 1; let sarDen = 1;
  if (vs.sample_aspect_ratio && /^\d+:\d+$/.test(vs.sample_aspect_ratio) && vs.sample_aspect_ratio !== '0:1') {
    [sarNum, sarDen] = vs.sample_aspect_ratio.split(':').map(Number);
  }
  let dispW = Math.round(width * (sarNum / sarDen));
  let dispH = height;
  if (rotation === 90 || rotation === 270) [dispW, dispH] = [dispH, dispW];

  const fps = parseRate(vs.avg_frame_rate) || parseRate(vs.r_frame_rate) || 30;
  const frames = Number(vs.nb_frames) || Math.round(duration * fps);
  if (frames < 2) throw new MediaError('single_frame', 'Une seule image', 'Le fichier ne contient qu’une seule image.');
  const pixFmt = vs.pix_fmt || '';
  const bitDepth = Number(vs.bits_per_raw_sample) || (/(p10|p12|10le|12le)/.test(pixFmt) ? 10 : 8);
  const hdr = ['smpte2084', 'arib-std-b67'].includes(vs.color_transfer);
  const audio = streams.filter((s) => s.codec_type === 'audio').slice(0, E.audio.maxTracks).map((s, i) => ({
    index: i,
    codec: s.codec_name,
    channels: Number(s.channels) || 2,
    sampleRate: Number(s.sample_rate) || 48000,
    language: normalizeLanguage(s.tags?.language),
    title: (s.tags?.title || '').slice(0, 60) || null,
    startTime: Number(s.start_time) || 0,
    isDefault: Boolean(s.disposition?.default),
  }));
  const subtitles = streams.filter((s) => s.codec_type === 'subtitle').map((s) => ({
    codec: s.codec_name, language: s.tags?.language || null,
  }));
  const totalBitrate = Number(fmt.bit_rate) || (Number(fmt.size) * 8) / duration || 0;
  const videoBitrate = Number(vs.bit_rate) || Math.max(totalBitrate - audio.length * 160_000, totalBitrate * 0.85);

  return {
    container: acc.container,
    formatName,
    duration,
    size: Number(fmt.size) || 0,
    bitrate: Math.round(totalBitrate),
    video: {
      codec: vs.codec_name, profile: vs.profile || null, width, height, displayWidth: dispW, displayHeight: dispH,
      rotation, fps: Math.round(fps * 1000) / 1000, frames, pixFmt, bitDepth, hdr,
      colorTransfer: vs.color_transfer || null, bitrate: Math.round(videoBitrate),
      startTime: Number(vs.start_time) || 0,
    },
    audio,
    subtitles,
    shortSide: Math.min(dispW, dispH),
  };
}

/* ------------------------------------------------------------------ */
/* Choix des rendus                                                     */
/* ------------------------------------------------------------------ */
const even = (n) => Math.max(2, Math.round(n / 2) * 2);

function dimsForShortSide(info, shortSide) {
  const { displayWidth: w, displayHeight: h } = info.video;
  if (w >= h) return { width: even((shortSide * w) / h), height: even(shortSide) };
  return { width: even(shortSide), height: even((shortSide * h) / w) };
}

/**
 * Rendus utiles : 360p, 1440p, 2160p uniquement lorsque la source le permet (jamais d'agrandissement),
 * plus une version « Qualité d'origine » pour les sources entre 360p et 1440p.
 */
export function planRenditions(info) {
  const short = info.shortSide;
  const out = [];
  const add = (key, label, s) => out.push({ key, label, shortSide: s, ...dimsForShortSide(info, s) });
  if (short >= 360) add('360', '360p', 360);
  if (short >= 2160) { add('1440', '1440p', 1440); add('2160', '2160p', 2160); }
  else if (short >= 1440) add('1440', '1440p', 1440);
  else if (short > 400 || short < 360) add('native', "Qualité d'origine", even(short));
  return out;
}

let encoderList = null;
/** Encodeurs présents dans le FFmpeg installé (détection unique, mise en cache). */
export function encoderAvailable(name) {
  if (encoderList === null) {
    const r = spawnSync(F.ffmpegPath, ['-hide_banner', '-encoders'], { encoding: 'utf8', timeout: 15_000 });
    encoderList = new Set((r.stdout || '').split('\n').map((l) => l.trim().split(/\s+/)[1]).filter(Boolean));
  }
  return encoderList.has(name);
}

/**
 * Codecs à produire : H.264 toujours (compatibilité), AV1 / HEVC selon réglages et coût,
 * et seulement si l'encodeur est présent (sinon la vidéo est servie en H.264 sans erreur).
 */
export function planCodecs(info) {
  const codecs = ['h264'];
  const av1 = E.av1.mode;
  if ((av1 === 'always' || (av1 === 'auto' && info.shortSide >= 1440 && info.duration <= E.av1.autoMaxDurationSec)) && encoderAvailable('libsvtav1')) codecs.push('av1');
  if (E.hevc.enabled && encoderAvailable('libx265')) codecs.push('hevc');
  return codecs;
}

/* ------------------------------------------------------------------ */
/* Compression adaptative                                               */
/* ------------------------------------------------------------------ */
/**
 * Estime la complexité visuelle en encodant quelques extraits courts à 360p
 * avec un CRF fixe : le débit obtenu mesure mouvement, détail et bruit.
 * Retourne des bits/pixel/image (bpp) et une classe low / medium / high.
 */
export async function measureComplexity(src, info, workDir) {
  const n = E.complexitySamples;
  const len = Math.min(E.complexitySampleSeconds, info.duration / (n + 1));
  const dims = dimsForShortSide(info, Math.min(360, even(info.shortSide)));
  const fps = Math.min(info.video.fps || 30, 30);
  const samples = [];
  for (let i = 0; i < n; i++) {
    const t = (info.duration * (i + 1)) / (n + 1) - len / 2;
    const outFile = path.join(workDir, `cx-${i}.mp4`);
    try {
      await run(F.ffmpegPath, [
        '-hide_banner', '-nostdin', '-y', '-ss', Math.max(0, t).toFixed(3), '-i', src, '-t', len.toFixed(3),
        '-map', '0:v:0', '-an', '-sn', '-vf', `${tonemapFilter(info)}scale=${dims.width}:${dims.height},fps=${fps},format=yuv420p`,
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-threads', '2', outFile,
      ], { timeoutMs: 120_000, nice: true });
      const st = await fsp.stat(outFile);
      const frames = Math.max(1, Math.round(len * fps));
      samples.push((st.size * 8) / (dims.width * dims.height * frames));
    } catch { /* extrait illisible : ignoré */ }
    await fsp.rm(outFile, { force: true });
  }
  if (!samples.length) return { bpp: 0.06, level: 'medium', samples: [] };
  samples.sort((a, b) => a - b);
  // Moyenne pondérée vers les passages les plus exigeants (75e centile).
  const p75 = samples[Math.min(samples.length - 1, Math.floor(samples.length * 0.75))];
  const mean = samples.reduce((a, b) => a + b, 0) / samples.length;
  const bpp = 0.5 * p75 + 0.5 * mean;
  const level = bpp < 0.035 ? 'low' : bpp < 0.1 ? 'medium' : 'high';
  return { bpp: Math.round(bpp * 10000) / 10000, level, samples: samples.map((s) => Math.round(s * 10000) / 10000) };
}

/** Paramètres d'encodage d'un rendu selon codec, résolution, complexité et débit source. */
export function encodeParams(codec, rendition, info, complexity) {
  const cfg = codec === 'av1' ? E.av1 : codec === 'hevc' ? E.hevc : E.h264;
  const key = rendition.key;
  const crfAdj = complexity.level === 'low' ? 2 : complexity.level === 'high' ? -1 : 0;
  const crf = cfg.crf[key] + crfAdj;
  const fps = targetFps(info, rendition);
  const fpsFactor = Math.sqrt(Math.max(fps, 24) / 30);
  const complexityFactor = complexity.level === 'low' ? 0.6 : complexity.level === 'high' ? 1.4 : 1;
  let base = cfg.maxrateKbps[key];
  if (key === 'native') base = Math.round(cfg.maxrateKbps.native * Math.min(1, (rendition.width * rendition.height) / (1920 * 1080)) ** 0.75);
  let maxrate = base * fpsFactor * complexityFactor;
  // Inutile de dépasser (largement) le débit de la source, mis à l'échelle de la résolution produite.
  const srcPixels = info.video.displayWidth * info.video.displayHeight;
  const ratio = Math.min(1, (rendition.width * rendition.height) / srcPixels);
  const srcKbps = info.video.bitrate / 1000;
  if (srcKbps > 0) {
    const efficiency = codec === 'h264' ? 1.15 : 0.8; // AV1/HEVC atteignent la même qualité avec moins de débit
    maxrate = Math.min(maxrate, Math.max(srcKbps * ratio ** 0.75 * efficiency, base * 0.25));
  }
  maxrate = Math.max(150, Math.round(maxrate));
  return { codec, crf, maxrate, bufsize: maxrate * 2, fps, gop: Math.round(fps * E.segmentSeconds) };
}

export function targetFps(info, rendition) {
  const src = info.video.fps || 30;
  let fps = Math.min(src, E.maxFps);
  if (rendition.key === '360' && fps > 30) fps = src / Math.ceil(src / 30); // 60→30, 50→25
  return Math.round(fps * 1000) / 1000;
}

let filterList = null;
function filterAvailable(name) {
  if (filterList === null) {
    const r = spawnSync(F.ffmpegPath, ['-hide_banner', '-filters'], { encoding: 'utf8', timeout: 15_000 });
    filterList = new Set((r.stdout || '').split('\n').map((l) => l.trim().split(/\s+/)[1]).filter(Boolean));
  }
  return filterList.has(name);
}

function tonemapFilter(info) {
  if (!info.video.hdr) return '';
  // Sans zscale, conversion simple vers BT.709 (couleurs moins fidèles, mais lecture correcte).
  if (!filterAvailable('zscale')) return 'colorspace=all=bt709:iall=bt2020:fast=1,';
  // HDR (PQ/HLG) → SDR BT.709 pour une lecture correcte sur tous les écrans.
  return 'zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,';
}

function videoEncoderArgs(p) {
  const threads = F.threads ? ['-threads', String(F.threads)] : [];
  if (p.codec === 'av1') {
    return ['-c:v', 'libsvtav1', '-preset', String(E.av1.preset), '-crf', String(p.crf), '-pix_fmt', 'yuv420p10le',
      '-maxrate', `${p.maxrate}k`, '-bufsize', `${p.bufsize}k`, '-g', String(p.gop),
      '-svtav1-params', 'tune=0:enable-overlays=1:scd=0', ...threads];
  }
  if (p.codec === 'hevc') {
    return ['-c:v', 'libx265', '-preset', E.hevc.preset, '-crf', String(p.crf), '-pix_fmt', 'yuv420p', '-tag:v', 'hvc1',
      '-x265-params', `keyint=${p.gop}:min-keyint=${p.gop}:scenecut=0:vbv-maxrate=${p.maxrate}:vbv-bufsize=${p.bufsize}:log-level=error`, ...threads];
  }
  return ['-c:v', 'libx264', '-preset', E.h264.preset, '-profile:v', E.h264.profile, '-crf', String(p.crf), '-pix_fmt', 'yuv420p',
    '-maxrate', `${p.maxrate}k`, '-bufsize', `${p.bufsize}k`, '-g', String(p.gop), '-keyint_min', String(p.gop),
    '-sc_threshold', '0', '-x264-params', 'aq-mode=3', ...threads];
}

const hlsArgs = (dir) => [
  '-f', 'hls', '-hls_time', String(E.segmentSeconds), '-hls_playlist_type', 'vod', '-hls_segment_type', 'fmp4',
  '-hls_flags', 'independent_segments', '-hls_fmp4_init_filename', 'init.mp4',
  '-hls_segment_filename', path.join(dir, 'seg_%05d.m4s'), path.join(dir, 'index.m3u8'),
];

/**
 * Une passe FFmpeg par famille de codec : la source est décodée une seule fois,
 * puis répartie (split) vers chaque rendu. Toutes les sorties partagent la même
 * base de temps que la source, ce qui garantit la synchronisation audio/vidéo.
 */
export function buildPassArgs({ src, info, codec, renditions, complexity, outDir, withAudio, storyboard }) {
  const streams = [];
  const filters = [];
  const n = renditions.length + (storyboard ? 1 : 0);
  filters.push(`[0:v:0]${tonemapFilter(info)}setsar=1,split=${n}${Array.from({ length: n }, (_, i) => `[s${i}]`).join('')}`);
  const outputs = [];
  renditions.forEach((r, i) => {
    const p = encodeParams(codec, r, info, complexity);
    const fmt = codec === 'av1' ? 'yuv420p10le' : 'yuv420p';
    filters.push(`[s${i}]scale=${r.width}:${r.height}:flags=lanczos,fps=${p.fps},format=${fmt}[o${i}]`);
    const dir = path.join(outDir, `v-${codec}-${r.key}`);
    streams.push({ type: 'video', codec, rendition: r, params: p, dir });
    outputs.push('-map', `[o${i}]`, '-an', '-sn', '-dn', ...videoEncoderArgs(p),
      '-force_key_frames', `expr:gte(t,n_forced*${E.segmentSeconds})`, ...hlsArgs(dir));
  });
  if (storyboard) {
    const sb = E.storyboard;
    const i = renditions.length;
    filters.push(`[s${i}]fps=1/${storyboard.interval},scale=${sb.tileWidth}:${sb.tileHeight}:force_original_aspect_ratio=decrease,` +
      `pad=${sb.tileWidth}:${sb.tileHeight}:(ow-iw)/2:(oh-ih)/2:color=black,tile=${sb.columns}x${sb.rows}[sb]`);
    const dir = path.join(outDir, 'storyboard');
    streams.push({ type: 'storyboard', dir });
    outputs.push('-map', '[sb]', '-an', '-c:v', 'libwebp', '-quality', '70', '-fps_mode', 'passthrough', path.join(dir, 'sb-%03d.webp'));
  }
  if (withAudio) {
    info.audio.forEach((a) => {
      const dir = path.join(outDir, `a-${a.index}`);
      streams.push({ type: 'audio', track: a, dir });
      outputs.push('-map', `0:a:${a.index}`, '-vn', '-sn', '-dn', '-c:a', 'aac', '-b:a', `${E.audio.bitrateKbps}k`,
        '-ac', String(Math.min(a.channels, E.audio.channels)), '-ar', String(E.audio.sampleRate),
        '-af', 'aresample=async=1:first_pts=0', ...hlsArgs(dir));
    });
  }
  const args = ['-hide_banner', '-nostdin', '-y', '-loglevel', 'error', '-progress', 'pipe:1', '-nostats',
    '-i', src, '-filter_complex', filters.join(';'), ...outputs];
  return { args, streams };
}

export async function runPass(passSpec, { duration, onProgress, signal }) {
  for (const s of passSpec.streams) await fsp.mkdir(s.dir, { recursive: true });
  const timeoutMs = duration * 1000 * F.timeoutFactor + F.timeoutMarginMs;
  await run(F.ffmpegPath, passSpec.args, {
    timeoutMs, nice: true, signal,
    onProgressLine: (line) => {
      const m = /^out_time_(?:us|ms)=(\d+)/.exec(line);
      if (m && duration > 0) onProgress?.(Math.min(1, Number(m[1]) / 1e6 / duration));
    },
  });
}

/* ------------------------------------------------------------------ */
/* Lecture & vérification des sorties                                   */
/* ------------------------------------------------------------------ */
export function parseMediaPlaylist(text) {
  const lines = text.split(/\r?\n/);
  if (lines[0]?.trim() !== '#EXTM3U') throw new Error('Playlist HLS invalide');
  const segments = []; let pending = null; let init = null; let ended = false;
  for (const l of lines) {
    const line = l.trim();
    if (line.startsWith('#EXTINF:')) pending = Number.parseFloat(line.slice(8));
    else if (line.startsWith('#EXT-X-MAP:')) init = /URI="([^"]+)"/.exec(line)?.[1] || null;
    else if (line === '#EXT-X-ENDLIST') ended = true;
    else if (line && !line.startsWith('#') && pending !== null) { segments.push({ uri: line, duration: pending }); pending = null; }
  }
  return { segments, init, ended, duration: segments.reduce((a, s) => a + s.duration, 0) };
}

async function probeStream(file) {
  const data = await probe(file, { timeoutMs: 60_000 });
  return (data.streams || [])[0] || {};
}

/** Vérifie un rendu : playlist complète, fichiers présents et non vides, durée et dimensions cohérentes. */
export async function verifyRendition(stream, expectedDuration) {
  const text = await fsp.readFile(path.join(stream.dir, 'index.m3u8'), 'utf8');
  const pl = parseMediaPlaylist(text);
  if (!pl.ended) throw new Error(`${path.basename(stream.dir)}: playlist non terminée`);
  if (!pl.segments.length) throw new Error(`${path.basename(stream.dir)}: aucun segment`);
  if (!pl.init) throw new Error(`${path.basename(stream.dir)}: segment d'initialisation absent`);
  const tolerance = Math.max(1.5, expectedDuration * 0.02);
  if (Math.abs(pl.duration - expectedDuration) > tolerance && stream.type === 'video') {
    throw new Error(`${path.basename(stream.dir)}: durée ${pl.duration.toFixed(2)}s ≠ source ${expectedDuration.toFixed(2)}s`);
  }
  let total = 0; let peak = 0;
  const initStat = await fsp.stat(path.join(stream.dir, pl.init));
  total += initStat.size;
  for (const seg of pl.segments) {
    const st = await fsp.stat(path.join(stream.dir, seg.uri)).catch(() => null);
    if (!st || st.size === 0) throw new Error(`${path.basename(stream.dir)}: segment manquant ${seg.uri}`);
    total += st.size;
    if (seg.duration > 0.5) peak = Math.max(peak, (st.size * 8) / seg.duration);
  }
  // Analyse du premier segment (avec son init) pour confirmer codec et dimensions.
  const probeFile = path.join(stream.dir, '.probe.mp4');
  await fsp.writeFile(probeFile, Buffer.concat([
    await fsp.readFile(path.join(stream.dir, pl.init)),
    await fsp.readFile(path.join(stream.dir, pl.segments[0].uri)),
  ]));
  const st = await probeStream(probeFile);
  await fsp.rm(probeFile, { force: true });
  if (stream.type === 'video') {
    const expectCodec = { h264: 'h264', av1: 'av1', hevc: 'hevc' }[stream.codec];
    if (st.codec_name !== expectCodec) throw new Error(`${path.basename(stream.dir)}: codec ${st.codec_name} inattendu`);
    if (Number(st.width) !== stream.rendition.width || Number(st.height) !== stream.rendition.height) {
      throw new Error(`${path.basename(stream.dir)}: dimensions ${st.width}x${st.height} ≠ ${stream.rendition.width}x${stream.rendition.height}`);
    }
  } else if (stream.type === 'audio' && st.codec_name !== 'aac') {
    throw new Error(`${path.basename(stream.dir)}: piste audio invalide`);
  }
  const duration = pl.duration;
  return {
    duration, totalBytes: total, segmentCount: pl.segments.length,
    averageBitrate: Math.round((total * 8) / Math.max(duration, 0.1)),
    peakBitrate: Math.round(Math.max(peak, (total * 8) / Math.max(duration, 0.1))),
    probe: { codec: st.codec_name, profile: st.profile, level: st.level, width: st.width, height: st.height, pixFmt: st.pix_fmt },
  };
}

/* ------------------------------------------------------------------ */
/* Manifestes maîtres                                                   */
/* ------------------------------------------------------------------ */
const hex2 = (n) => Number(n).toString(16).toUpperCase().padStart(2, '0');

export function codecString(stream, verified) {
  const p = verified.probe;
  if (stream.codec === 'h264') {
    const prof = { High: '64', Main: '4D', Baseline: '42', 'Constrained Baseline': '42' }[p.profile] || '64';
    const constraint = p.profile === 'Constrained Baseline' ? 'E0' : '00';
    const level = Number(p.level) > 0 ? Number(p.level) : 40;
    return `avc1.${prof}${constraint}${hex2(level)}`.toLowerCase();
  }
  if (stream.codec === 'hevc') {
    const level = Number(p.level) > 0 ? Number(p.level) : 150;
    return `hvc1.1.6.L${level}.B0`;
  }
  // AV1 : profil Main (0), niveau d'après la taille d'image et la cadence, 10 bits.
  const px = stream.rendition.width * stream.rendition.height;
  const fps = stream.params.fps;
  let idx;
  if (px <= 278_784) idx = fps > 30 ? 4 : 1;          // 2.1 / 3.0
  else if (px <= 665_856) idx = fps > 30 ? 5 : 4;     // 3.0 / 3.1
  else if (px <= 2_228_224) idx = fps > 30 ? 9 : 8;   // 4.0 / 4.1
  else if (px <= 8_912_896) idx = fps > 30 ? 13 : 12; // 5.0 / 5.1
  else idx = fps > 30 ? 17 : 16;                       // 6.0 / 6.1
  return `av01.0.${String(idx).padStart(2, '0')}M.10`;
}

const quote = (s) => String(s).replace(/"/g, "'");

export function buildMasterPlaylist(videoStreams, audioStreams) {
  const lines = ['#EXTM3U', '#EXT-X-VERSION:7', '#EXT-X-INDEPENDENT-SEGMENTS'];
  const hasAudio = audioStreams.length > 0;
  const audioPeak = hasAudio ? Math.max(...audioStreams.map((a) => a.verified.peakBitrate)) : 0;
  const audioAvg = hasAudio ? Math.max(...audioStreams.map((a) => a.verified.averageBitrate)) : 0;
  const defaultIdx = Math.max(0, audioStreams.findIndex((a) => a.track.isDefault));
  const usedNames = new Set();
  audioStreams.forEach((a, i) => {
    const lang = a.track.language;
    let name = a.track.title || (lang ? languageName(lang) : audioStreams.length > 1 ? `Piste ${i + 1}` : 'Audio');
    if (usedNames.has(name)) name = `${name} (${i + 1})`; // NAME doit être unique dans le groupe
    usedNames.add(name);
    lines.push(`#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="${quote(name)}",${lang ? `LANGUAGE="${lang}",` : ''}` +
      `DEFAULT=${i === defaultIdx ? 'YES' : 'NO'},AUTOSELECT=YES,` +
      `CHANNELS="${Math.min(a.track.channels, E.audio.channels)}",URI="${path.basename(a.dir)}/index.m3u8"`);
  });
  for (const v of [...videoStreams].sort((a, b) => a.verified.peakBitrate - b.verified.peakBitrate)) {
    const codecs = [codecString(v, v.verified), ...(hasAudio ? ['mp4a.40.2'] : [])].join(',');
    lines.push(`#EXT-X-STREAM-INF:BANDWIDTH=${v.verified.peakBitrate + audioPeak},AVERAGE-BANDWIDTH=${v.verified.averageBitrate + audioAvg},` +
      `CODECS="${codecs}",RESOLUTION=${v.rendition.width}x${v.rendition.height},FRAME-RATE=${v.params.fps.toFixed(3)}` +
      `${hasAudio ? ',AUDIO="aud"' : ''}`);
    lines.push(`${path.basename(v.dir)}/index.m3u8`);
  }
  return lines.join('\n') + '\n';
}

const LANGS = { fr: 'Français', en: 'English', es: 'Español', de: 'Deutsch', it: 'Italiano', pt: 'Português', ja: '日本語', ar: 'العربية', zh: '中文', ru: 'Русский', nl: 'Nederlands', fre: 'Français', fra: 'Français', eng: 'English', spa: 'Español', ger: 'Deutsch', deu: 'Deutsch', ita: 'Italiano', por: 'Português', jpn: '日本語' };
export const languageName = (code) => LANGS[code] || code;

/* ------------------------------------------------------------------ */
/* Miniatures, images d'analyse, storyboard                             */
/* ------------------------------------------------------------------ */
const COVER_1280 = (w, h) =>
  `split[a][b];[a]scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},boxblur=24:2,eq=brightness=-0.08[bg];` +
  `[b]scale=${w}:${h}:force_original_aspect_ratio=decrease[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1`;

/** Extrait des images représentatives (filtre `thumbnail`) à plusieurs instants. */
export async function extractThumbnails(src, info, outDir, count = E.thumbnailCandidates) {
  await fsp.mkdir(outDir, { recursive: true });
  const T = settings.images.thumbnail;
  const files = [];
  for (let i = 0; i < count; i++) {
    const t = info.duration * (0.15 + (0.7 * i) / Math.max(1, count - 1));
    const base = path.join(outDir, `thumb-${i}`);
    try {
      await run(F.ffmpegPath, ['-hide_banner', '-nostdin', '-y', '-loglevel', 'error', '-ss', Math.max(0, t - 1).toFixed(2), '-i', src,
        '-filter_complex', `[0:v:0]${tonemapFilter(info)}thumbnail=40,${COVER_1280(T.width, T.height)},split[l][s];[s]scale=${T.smallWidth}:${T.smallHeight}[sm]`,
        '-map', '[l]', '-frames:v', '1', '-c:v', 'libwebp', '-quality', String(settings.images.webpQuality), `${base}.webp`,
        '-map', '[sm]', '-frames:v', '1', '-c:v', 'libwebp', '-quality', '78', `${base}-sm.webp`,
      ], { timeoutMs: 180_000, nice: true });
      files.push({ large: `${base}.webp`, small: `${base}-sm.webp`, time: t });
    } catch { /* instant illisible : on passe au suivant */ }
  }
  if (!files.length) throw new MediaError('thumbnail_failed', 'Aucune miniature extraite', "Impossible d'extraire une image de la vidéo.");
  return files;
}

/** Images JPEG de taille réduite pour l'analyse automatique du contenu. */
export async function extractAnalysisFrames(src, info, outDir, count) {
  await fsp.mkdir(outDir, { recursive: true });
  const files = [];
  for (let i = 0; i < count; i++) {
    const t = (info.duration * (i + 0.5)) / count;
    const f = path.join(outDir, `frame-${i}.jpg`);
    try {
      await run(F.ffmpegPath, ['-hide_banner', '-nostdin', '-y', '-loglevel', 'error', '-ss', t.toFixed(2), '-i', src,
        '-map', '0:v:0', '-frames:v', '1', '-vf', `${tonemapFilter(info)}scale=768:768:force_original_aspect_ratio=decrease`,
        '-q:v', '4', f], { timeoutMs: 60_000, nice: true });
      files.push(f);
    } catch { /* ignoré */ }
  }
  return files;
}

export function storyboardPlan(info) {
  const sb = E.storyboard;
  const interval = Math.max(sb.minInterval, Math.ceil(info.duration / sb.maxFrames));
  const frames = Math.max(1, Math.floor(info.duration / interval));
  const perSheet = sb.columns * sb.rows;
  return { interval, frames, perSheet, sheets: Math.ceil(frames / perSheet), tileWidth: sb.tileWidth, tileHeight: sb.tileHeight, columns: sb.columns, rows: sb.rows };
}

/* ------------------------------------------------------------------ */
/* Sous-titres                                                          */
/* ------------------------------------------------------------------ */
const TS = /^(\d{1,2}:)?\d{1,2}:\d{2}[.,]\d{1,3}$/;

/** Convertit SRT (ou valide WebVTT) en WebVTT propre. Lève une erreur si le fichier est invalide.
 *  Analyse ligne par ligne : tolère l'absence de ligne vide entre deux blocs et les numéros de bloc SRT. */
export function toWebVtt(input) {
  const lines = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
  const norm = (t) => {
    let s = t.replace(',', '.');
    if (s.split(':').length === 2) s = `00:${s}`;
    const [hms, ms] = s.split('.');
    return `${hms.split(':').map((x) => x.padStart(2, '0')).join(':')}.${ms.padEnd(3, '0').slice(0, 3)}`;
  };
  const timing = (l) => {
    if (!l.includes('-->')) return null;
    const [startRaw, rest] = l.split('-->').map((x) => x.trim());
    const endRaw = (rest || '').split(/\s+/)[0];
    return TS.test(startRaw) && TS.test(endRaw) ? [norm(startRaw), norm(endRaw)] : null;
  };
  const cues = [];
  let cur = null;
  const flush = () => {
    if (!cur) return;
    while (cur.text.length && !cur.text[cur.text.length - 1].trim()) cur.text.pop();
    const payload = cur.text.join('\n')
      .replace(/<(?!\/?(i|b|u)>)[^>]*>/gi, '') // seules les balises i/b/u sont conservées
      .replace(/-->/g, '→');
    if (payload.trim()) cues.push(`${cur.start} --> ${cur.end}\n${payload}`);
    cur = null;
  };
  for (let i = 0; i < lines.length; i++) {
    const t = timing(lines[i]);
    if (t) {
      // Une ligne d'identifiant (numéro SRT ou identifiant VTT) juste avant le minutage n'est pas du texte.
      if (cur && cur.text.length && i > 0 && lines[i - 1].trim() && lines[i - 1] === cur.text[cur.text.length - 1]) cur.text.pop();
      flush();
      cur = { start: t[0], end: t[1], text: [] };
    } else if (cur) {
      if (!lines[i].trim()) { cur.blank = true; continue; }
      if (cur.blank) { flush(); continue; } // texte après une ligne vide : identifiant ou bloc NOTE/STYLE, ignoré
      cur.text.push(lines[i]);
    }
  }
  flush();
  if (!cues.length) throw new Error('Aucun sous-titre valide trouvé');
  return `WEBVTT\n\n${cues.join('\n\n')}\n`;
}

/* ------------------------------------------------------------------ */
/* Ressources du poste de travail                                       */
/* ------------------------------------------------------------------ */
export async function freeDiskBytes(dir) {
  await fsp.mkdir(dir, { recursive: true });
  const st = await fsp.statfs(dir);
  return st.bavail * st.bsize;
}

export function systemLoad() {
  const cpus = Math.max(1, os.cpus().length);
  return { loadPerCpu: os.loadavg()[0] / cpus, freeMemory: os.freemem(), cpus };
}
