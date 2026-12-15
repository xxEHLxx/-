/**
 * Génère des vidéos de test réelles avec FFmpeg (sources synthétiques lavfi).
 * Chaque fixture couvre un conteneur et un cas particulier.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { run } from '../../lib/media.js';

const FIX = [
  // nom, extension, args ffmpeg
  {
    name: 'landscape-720p', ext: 'mp4', desc: 'MP4 H.264/AAC 1280x720 25 i/s',
    args: ['-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=25:duration=8', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=8',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest'],
  },
  {
    name: 'uhd-2160p', ext: 'mov', desc: 'MOV H.264 3840x2160 30 i/s',
    args: ['-f', 'lavfi', '-i', 'testsrc2=size=3840x2160:rate=30:duration=4', '-f', 'lavfi', '-i', 'sine=frequency=330:duration=4',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest'],
  },
  {
    name: 'qhd-1440p-2audio', ext: 'mkv', desc: 'MKV 2560x1440 60 i/s, deux pistes audio (fr, en)',
    args: ['-f', 'lavfi', '-i', 'mandelbrot=size=2560x1440:rate=60', '-f', 'lavfi', '-i', 'sine=frequency=500', '-f', 'lavfi', '-i', 'sine=frequency=700',
      '-t', '4', '-map', '0:v', '-map', '1:a', '-map', '2:a', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
      '-c:a', 'libopus', '-metadata:s:a:0', 'language=fre', '-metadata:s:a:1', 'language=eng'],
  },
  {
    name: 'small-360p', ext: 'webm', desc: 'WebM VP9/Opus 640x360',
    args: ['-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=30:duration=5', '-f', 'lavfi', '-i', 'sine=frequency=600:duration=5',
      '-c:v', 'libvpx-vp9', '-deadline', 'realtime', '-cpu-used', '8', '-b:v', '600k', '-c:a', 'libopus', '-shortest'],
  },
  {
    name: 'tiny-240p-offset', ext: 'avi', desc: 'AVI MJPEG 426x240, audio décalé de 0,5 s',
    args: ['-f', 'lavfi', '-i', 'testsrc=size=426x240:rate=24:duration=6', '-f', 'lavfi', '-i', 'sine=frequency=880:duration=5.5',
      '-filter_complex', '[1:a]adelay=500:all=1[a]', '-map', '0:v', '-map', '[a]', '-c:v', 'mjpeg', '-q:v', '5', '-c:a', 'pcm_s16le'],
  },
  {
    name: 'portrait-1080x1920', ext: 'mp4', desc: 'MP4 vertical 1080x1920 sans audio',
    args: ['-f', 'lavfi', '-i', 'testsrc2=size=1080x1920:rate=30:duration=4', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p'],
  },
  {
    name: 'noisy-720p-large', ext: 'mp4', desc: 'MP4 1280x720 bruité à très haut débit (~20 Mo) : envoi en plusieurs parties',
    args: ['-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=30:duration=10,noise=alls=60:allf=t', '-f', 'lavfi', '-i', 'anoisesrc=duration=10:amplitude=0.2',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-b:v', '16M', '-maxrate', '16M', '-bufsize', '16M', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest'],
  },
];

export const fixtureList = FIX;

export async function makeFixtures(dir, names) {
  await fs.mkdir(dir, { recursive: true });
  const out = {};
  for (const f of FIX.filter((x) => !names || names.includes(x.name))) {
    const file = path.join(dir, `${f.name}.${f.ext}`);
    try { await fs.access(file); } catch {
      await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...f.args, file], { timeoutMs: 300_000 });
    }
    out[f.name] = file;
  }
  return out;
}

/** Fichiers invalides : extension vidéo mais contenu non vidéo. */
export async function makeInvalidFiles(dir) {
  await fs.mkdir(dir, { recursive: true });
  const fake = path.join(dir, 'not-a-video.mp4');
  await fs.writeFile(fake, Buffer.from('Ceci n’est pas une vidéo. '.repeat(2000)));
  const png = path.join(dir, 'image-disguised.mp4');
  await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=320x240', '-frames:v', '1', '-f', 'image2', '-c:v', 'png', png]);
  const truncated = path.join(dir, 'truncated.mp4');
  const fixtures = await makeFixtures(dir, ['landscape-720p']);
  const full = await fs.readFile(fixtures['landscape-720p']);
  await fs.writeFile(truncated, full.subarray(0, Math.floor(full.length * 0.4)));
  return { fake, png, truncated };
}
