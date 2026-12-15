import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, planRenditions, planCodecs, encodeParams, targetFps, toWebVtt, parseMediaPlaylist, buildMasterPlaylist, codecString, normalizeLanguage, storyboardPlan, MediaError } from '../../lib/media.js';
import settings from '../../settings.js';

const probe = ({ w = 1920, h = 1080, fmt = 'mov,mp4,m4a,3gp,3g2,mj2', duration = 60, fps = '30/1', rotate, sar, codec = 'h264', audio = 1, transfer } = {}) => ({
  format: { format_name: fmt, duration: String(duration), size: String(duration * 1_000_000), bit_rate: '8000000' },
  streams: [
    { codec_type: 'video', codec_name: codec, width: w, height: h, avg_frame_rate: fps, pix_fmt: 'yuv420p', sample_aspect_ratio: sar, color_transfer: transfer,
      side_data_list: rotate !== undefined ? [{ rotation: rotate }] : [] },
    ...Array.from({ length: audio }, (_, i) => ({ codec_type: 'audio', codec_name: 'aac', channels: 2, sample_rate: '48000', tags: { language: i ? 'eng' : 'fre' }, disposition: { default: i === 0 ? 1 : 0 } })),
  ],
});
const keys = (p) => p.map((r) => r.key);

test('analyse : formats acceptés selon le contenu réel, refus explicites', () => {
  assert.equal(analyze(probe()).container, 'mp4/mov');
  assert.equal(analyze(probe({ fmt: 'matroska,webm' })).container, 'mkv/webm');
  assert.equal(analyze(probe({ fmt: 'avi' })).container, 'avi');
  const err = (p) => { try { analyze(p); return null; } catch (e) { assert.ok(e instanceof MediaError); return e.code; } };
  assert.equal(err(probe({ fmt: 'gif' })), 'unsupported_format');
  assert.equal(err(probe({ fmt: 'image2', codec: 'png' })), 'unsupported_format');
  assert.equal(err(probe({ codec: 'png' })), 'image_only');
  assert.equal(err(probe({ duration: 0.2 })), 'too_short');
  assert.equal(err(probe({ w: 9000, h: 5000 })), 'too_large_dimensions');
  assert.equal(err({ format: { format_name: 'mp4', duration: '5' }, streams: [{ codec_type: 'audio' }] }), 'no_video');
});

test('analyse : rotation, rapport d’aspect des pixels, HDR, pistes audio', () => {
  const portrait = analyze(probe({ rotate: -90 }));
  assert.equal(portrait.video.rotation, 270);
  assert.deepEqual([portrait.video.displayWidth, portrait.video.displayHeight], [1080, 1920]);
  assert.equal(portrait.shortSide, 1080);
  const anamorphic = analyze(probe({ w: 1440, h: 1080, sar: '4:3' }));
  assert.equal(anamorphic.video.displayWidth, 1920);
  assert.equal(analyze(probe({ transfer: 'smpte2084' })).video.hdr, true);
  const a = analyze(probe({ audio: 2 })).audio;
  assert.deepEqual(a.map((t) => t.language), ['fr', 'en']);
  assert.equal(a[0].isDefault, true);
});

test('rendus : uniquement 360p / 1440p / 2160p (+ origine), jamais d’agrandissement', () => {
  const plan = (w, h) => planRenditions(analyze(probe({ w, h })));
  assert.deepEqual(keys(plan(3840, 2160)), ['360', '1440', '2160']);
  assert.deepEqual(keys(plan(2560, 1440)), ['360', '1440']);
  assert.deepEqual(keys(plan(1920, 1080)), ['360', 'native']);
  assert.deepEqual(keys(plan(1280, 720)), ['360', 'native']);
  assert.deepEqual(keys(plan(640, 360)), ['360']);
  assert.deepEqual(keys(plan(426, 240)), ['native']);
  for (const [w, h] of [[3840, 2160], [2560, 1440], [1920, 1080], [426, 240], [1080, 1920]]) {
    for (const r of plan(w, h)) {
      assert.ok(r.width <= w + 1 && r.height <= h + 1, `agrandissement ${w}x${h} → ${r.width}x${r.height}`);
      assert.equal(r.width % 2, 0); assert.equal(r.height % 2, 0);
      assert.ok(!['480', '720', '1080'].includes(r.key));
    }
  }
  const vert = plan(1080, 1920);
  assert.deepEqual(vert.find((r) => r.key === '360'), { key: '360', label: '360p', shortSide: 360, width: 360, height: 640 });
  // 3840x1600 (cinémascope) : petit côté 1600 → 1440p, pas de 2160p.
  assert.deepEqual(keys(plan(3840, 1600)), ['360', '1440']);
});

test('codecs : H.264 toujours, AV1 seulement quand il est utile', () => {
  const small = planCodecs(analyze(probe({ w: 1280, h: 720 })));
  assert.equal(small[0], 'h264');
  if (settings.encoding.av1.mode === 'auto') {
    assert.ok(!small.includes('av1'), 'AV1 non forcé sur les petites définitions');
    assert.ok(planCodecs(analyze(probe({ w: 3840, h: 2160, duration: 120 }))).includes('av1'));
  }
});

test('paramètres d’encodage : débit adapté à la complexité et plafonné par la source', () => {
  const info = analyze(probe({ w: 3840, h: 2160, fps: '60/1' }));
  const r = planRenditions(info).find((x) => x.key === '2160');
  const lo = encodeParams('h264', r, info, { level: 'low' });
  const hi = encodeParams('h264', r, info, { level: 'high' });
  assert.ok(lo.crf > hi.crf);
  assert.ok(lo.maxrate <= hi.maxrate);
  assert.ok(hi.maxrate <= Math.ceil((8_000_000 / 1000) * 1.15) + 1, 'jamais au-delà du débit source');
  assert.equal(hi.gop, Math.round(hi.fps * settings.encoding.segmentSeconds));
  assert.equal(targetFps(info, { key: '360' }), 30);
  assert.equal(targetFps(analyze(probe({ fps: '50/1' })), { key: '360' }), 25);
});

test('storyboard : nombre d’images borné', () => {
  const sb = storyboardPlan({ duration: 3 * 3600 });
  assert.ok(sb.frames <= settings.encoding.storyboard.maxFrames);
  assert.equal(sb.sheets, Math.ceil(sb.frames / sb.perSheet));
});

test('sous-titres : SRT → WebVTT, nettoyage des balises', () => {
  const vtt = toWebVtt('﻿1\r\n00:00:00,500 --> 00:00:03,000\r\nBonjour <b>tout</b> <font color="red">le</font> monde<script>x</script>\r\n\r\n2\r\n00:00:03,500 --> 00:00:06,000\r\nDeuxième ligne\r\n');
  assert.equal(vtt, 'WEBVTT\n\n00:00:00.500 --> 00:00:03.000\nBonjour <b>tout</b> le mondex\n\n00:00:03.500 --> 00:00:06.000\nDeuxième ligne\n');
  // Sans ligne vide entre les blocs
  assert.equal(toWebVtt('1\n00:00:01,000 --> 00:00:02,000\nA\n2\n00:00:03,000 --> 00:00:04,000\nB'), 'WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nA\n\n00:00:03.000 --> 00:00:04.000\nB\n');
  // WebVTT : NOTE ignorée, horodatages courts normalisés, « --> » neutralisé dans le texte
  assert.equal(toWebVtt('WEBVTT\n\nNOTE x\n\n00:01.000 --> 00:02.5 align:start\nC1\n\n00:03.000 --> 00:04.000\nC2 --> x'),
    'WEBVTT\n\n00:00:01.000 --> 00:00:02.500\nC1\n\n00:00:03.000 --> 00:00:04.000\nC2 → x\n');
  assert.throws(() => toWebVtt('pas un fichier de sous-titres'));
  assert.throws(() => toWebVtt('1\n00:00:01,000 --> 00:00:02,000\n\n'));
});

test('playlists HLS : lecture et manifeste maître', () => {
  const pl = parseMediaPlaylist('#EXTM3U\n#EXT-X-MAP:URI="init.mp4"\n#EXTINF:4.000,\nseg_00000.m4s\n#EXTINF:2.5,\nseg_00001.m4s\n#EXT-X-ENDLIST\n');
  assert.deepEqual(pl, { segments: [{ uri: 'seg_00000.m4s', duration: 4 }, { uri: 'seg_00001.m4s', duration: 2.5 }], init: 'init.mp4', ended: true, duration: 6.5 });
  assert.throws(() => parseMediaPlaylist('nope'));
  const v = (key, w, h, peak, profile = 'High', level = 40) => ({
    codec: 'h264', dir: `/tmp/h264_${key}`, rendition: { key, width: w, height: h }, params: { fps: 30 },
    verified: { peakBitrate: peak, averageBitrate: peak / 2, probe: { profile, level } },
  });
  const a = (lang, title, isDefault) => ({ dir: `/tmp/audio_${lang}`, track: { language: lang, title, channels: 6, isDefault }, verified: { peakBitrate: 160000, averageBitrate: 128000 } });
  const master = buildMasterPlaylist([v('1440', 2560, 1440, 9e6, 'High', 50), v('360', 640, 360, 8e5, 'Main', 30)], [a('fr', null, false), a('en', 'Comm. "réalisateur"', true)]);
  const lines = master.trim().split('\n');
  assert.equal(lines[0], '#EXTM3U');
  assert.match(master, /NAME="Français",LANGUAGE="fr",DEFAULT=NO/);
  assert.match(master, /NAME="Comm\. 'réalisateur'",LANGUAGE="en",DEFAULT=YES/);
  assert.match(master, /CHANNELS="2"/);
  const inf = lines.filter((l) => l.startsWith('#EXT-X-STREAM-INF'));
  assert.match(inf[0], /BANDWIDTH=960000,.*CODECS="avc1\.4d001e,mp4a\.40\.2",RESOLUTION=640x360/);
  assert.match(inf[1], /RESOLUTION=2560x1440/);
  assert.equal(lines.at(-1), 'h264_1440/index.m3u8');
  assert.equal(codecString({ codec: 'av1', rendition: { width: 3840, height: 2160 }, params: { fps: 60 } }, { probe: {} }), 'av01.0.13M.10');
  assert.equal(codecString({ codec: 'hevc' }, { probe: { level: 153 } }), 'hvc1.1.6.L153.B0');
});

test('langues', () => {
  assert.equal(normalizeLanguage('fre'), 'fr');
  assert.equal(normalizeLanguage('und'), null);
  assert.equal(normalizeLanguage('<x>'), null);
});
