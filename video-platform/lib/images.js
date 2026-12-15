/**
 * Images envoyées par les utilisateurs (avatars, bannières, miniatures personnalisées).
 * Le fichier est analysé (format réel, dimensions), puis RÉ-ENCODÉ en WebP :
 * les métadonnées (EXIF, GPS…) et toute charge cachée disparaissent.
 */
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import settings from '../settings.js';
import { run, probe } from './media.js';
import { badRequest } from './errors.js';

const I = settings.images;
const ACCEPTED_CODECS = new Set(['png', 'mjpeg', 'webp', 'gif']);

const FILTERS = {
  avatar: () => [`scale=${I.avatar.size}:${I.avatar.size}:force_original_aspect_ratio=increase,crop=${I.avatar.size}:${I.avatar.size},setsar=1`],
  banner: () => [`scale=${I.banner.width}:${I.banner.height}:force_original_aspect_ratio=increase,crop=${I.banner.width}:${I.banner.height},setsar=1`],
  thumbnail: () => {
    const { width: w, height: h } = I.thumbnail;
    return [`split[a][b];[a]scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},boxblur=24:2,eq=brightness=-0.08[bg];` +
      `[b]scale=${w}:${h}:force_original_aspect_ratio=decrease[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1`];
  },
};

/**
 * @param {Buffer} buffer contenu brut reçu
 * @param {'avatar'|'banner'|'thumbnail'} kind
 * @returns {Promise<{ large: Buffer, small?: Buffer, width: number, height: number }>}
 */
export async function processImage(buffer, kind) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 32) throw badRequest('invalid_image', 'Image manquante ou vide.');
  if (buffer.length > I.maxUploadBytes) throw badRequest('image_too_large', `L’image dépasse ${Math.round(I.maxUploadBytes / 1048576)} Mo.`);
  const dir = path.join(settings.ffmpeg.workDir, `img-${crypto.randomUUID()}`);
  await fsp.mkdir(dir, { recursive: true });
  const src = path.join(dir, 'source.bin');
  try {
    await fsp.writeFile(src, buffer);
    let info;
    try { info = await probe(src, { timeoutMs: 20_000 }); } catch { throw badRequest('invalid_image', 'Fichier image illisible.'); }
    const st = (info.streams || []).find((s) => s.codec_type === 'video');
    if (!st || !ACCEPTED_CODECS.has(st.codec_name)) throw badRequest('invalid_image', 'Format d’image non pris en charge (PNG, JPEG, WebP ou GIF).');
    const w = Number(st.width); const h = Number(st.height);
    if (!(w >= 64 && h >= 64)) throw badRequest('image_too_small', 'Image trop petite (64 × 64 pixels minimum).');
    if (w * h > I.maxSourcePixels) throw badRequest('image_too_large', 'Image trop grande (50 mégapixels maximum).');
    const out = path.join(dir, 'out.webp');
    const outSmall = path.join(dir, 'out-sm.webp');
    const [filter] = FILTERS[kind]();
    const args = ['-hide_banner', '-nostdin', '-y', '-loglevel', 'error', '-i', src, '-frames:v', '1'];
    if (kind === 'thumbnail') {
      const { smallWidth, smallHeight } = I.thumbnail;
      args.push('-filter_complex', `[0:v:0]${filter},split[l][s];[s]scale=${smallWidth}:${smallHeight}[sm]`,
        '-map', '[l]', '-frames:v', '1', '-c:v', 'libwebp', '-quality', String(I.webpQuality), '-map_metadata', '-1', out,
        '-map', '[sm]', '-frames:v', '1', '-c:v', 'libwebp', '-quality', '78', '-map_metadata', '-1', outSmall);
    } else {
      args.push('-vf', filter, '-c:v', 'libwebp', '-quality', String(I.webpQuality), '-map_metadata', '-1', out);
    }
    try { await run(settings.ffmpeg.ffmpegPath, args, { timeoutMs: 60_000 }); } catch { throw badRequest('invalid_image', 'Impossible de traiter cette image.'); }
    const large = await fsp.readFile(out);
    const small = kind === 'thumbnail' ? await fsp.readFile(outSmall) : undefined;
    return { large, small, width: w, height: h };
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
}
