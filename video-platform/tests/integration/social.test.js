/**
 * Fonctions communautaires et découverte sur une vraie vidéo publiée :
 * abonnements, réactions, commentaires, playlists, historique, recherche, recommandations,
 * notifications, signalements, blocage, modération automatique + recours, profil, export,
 * suppression de compte, et tentatives d'accès direct à la base (RLS).
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs/promises';
import { createClient } from '@supabase/supabase-js';
import { startServer } from '../helpers/server.js';
import { Client, signup, waitFor, uniq } from '../helpers/client.js';
import { upload, waitProcessed } from '../helpers/upload.js';
import { makeFixtures } from '../helpers/fixtures.js';
import { run } from '../../lib/media.js';
import { db } from '../../lib/supabase.js';

const FIX_DIR = process.env.TEST_FIXTURES_DIR || path.join(os.tmpdir(), 'ondo-fixtures');
const word = `loire${uniq()}`; // mot unique pour isoler la recherche
let srv; let creator; let fan; let videoId; let privateId;

async function maintenance(task) {
  const r = await fetch(`${srv.base}/internal/maintenance/${task}`, { method: 'POST', headers: { Authorization: `Bearer ${process.env.MAINTENANCE_TOKEN}` } });
  assert.equal(r.status, 200, `maintenance ${task}`);
}

before(async () => {
  const fx = await makeFixtures(FIX_DIR, ['small-360p']);
  // Contenu unique à chaque exécution (sinon la détection de doublons, à juste titre, limite la vidéo).
  const unique = path.join(FIX_DIR, `unique-${word}.mp4`);
  await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `cellauto=size=1280x720:rate=25:rule=${18 + Math.floor(Math.random() * 100)}:seed=${Math.floor(Math.random() * 1e9)}:random_fill_ratio=0.5`,
    '-f', 'lavfi', '-i', 'sine=frequency=520:duration=8', '-t', '8', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', unique]);
  fx['landscape-720p'] = unique;
  srv = await startServer({ role: 'all', env: { RL_SIGNUP_PER_HOUR: '100', RL_COMMENT_PER_MIN: '100', AV1_MODE: 'off' } });
  creator = await signup(srv.base, { displayName: 'Atelier Rivière' });
  fan = await signup(srv.base);
  const a = await upload(creator, fx['landscape-720p'], { title: `Coucher de soleil sur la ${word}` });
  const b = await upload(creator, fx['small-360p'], { title: `Brouillon privé ${word}` });
  videoId = a.videoId; privateId = b.videoId;
  const { data: cfg } = await creator.get('/api/config');
  const category = cfg.categories.find((c) => c.slug) ?? null;
  const r = await creator.patch(`/api/videos/${videoId}`, {
    description: `Une soirée calme au bord de la ${word}. Tournée au crépuscule.`, tags: ['nature', 'riviere'],
    category_id: category?.id ?? null, visibility: 'public', publish: true,
  });
  assert.equal(r.status, 200);
  const v = await waitProcessed(creator, videoId);
  assert.equal(v.processingStatus, 'ready', v.processingError);
  await waitFor(async () => (await new Client(srv.base).get(`/api/videos/${videoId}`)).status === 200, { timeout: 90_000, what: 'publication' });
  await waitProcessed(creator, privateId);
});
after(async () => {
  if (process.env.TEST_SHOW_LOGS) console.log(srv?.logs.join(''));
  await srv?.stop();
});

test('abonnements et fil d’abonnements, notification au créateur', async () => {
  const { data: ch } = await fan.get(`/api/channels/${creator.user.channel.slug}`);
  assert.equal(ch.channel.subscribed, false);
  const sub = await fan.post(`/api/channels/${ch.channel.id}/subscribe`);
  assert.equal(sub.status, 200);
  assert.equal(sub.data.subscribers, 1);
  assert.equal((await creator.post(`/api/channels/${ch.channel.id}/subscribe`)).status, 400, 'pas d’auto-abonnement');
  const feed = await fan.get('/api/feed/subscriptions');
  assert.ok(feed.data.videos.some((x) => x.id === videoId));
  assert.ok(!feed.data.videos.some((x) => x.id === privateId), 'vidéo privée absente du fil');
  await waitFor(async () => (await creator.get('/api/notifications')).data.notifications.some((n) => n.type === 'new_subscriber'), { what: 'notification d’abonnement' });
  const mine = await fan.get('/api/me/subscriptions');
  assert.equal(mine.data.channels[0].slug, creator.user.channel.slug);
  const off = await fan.patch(`/api/channels/${ch.channel.id}/subscribe`, { notifications: false });
  assert.equal(off.data.notifications, false);
});

test('réactions : une seule par utilisateur, bascule j’aime / je n’aime pas', async () => {
  let r = await fan.post(`/api/videos/${videoId}/react`, { type: 'like' });
  assert.deepEqual([r.data.likes, r.data.dislikes], [1, 0]);
  r = await fan.post(`/api/videos/${videoId}/react`, { type: 'like' });
  assert.equal(r.data.likes, 1, 'pas de double comptage');
  r = await fan.post(`/api/videos/${videoId}/react`, { type: 'dislike' });
  assert.deepEqual([r.data.likes, r.data.dislikes], [0, 1]);
  r = await fan.post(`/api/videos/${videoId}/react`, { type: 'none' });
  assert.deepEqual([r.data.likes, r.data.dislikes], [0, 0]);
  await fan.post(`/api/videos/${videoId}/react`, { type: 'like' });
  assert.equal((await new Client(srv.base).post(`/api/videos/${videoId}/react`, { type: 'like' })).status, 401);
  assert.equal((await fan.get(`/api/videos/${videoId}`)).data.viewer.reaction, 'like');
});

test('commentaires : publier, répondre, modifier, réagir, épingler, supprimer, pagination', async () => {
  const xss = '<img src=x onerror=alert(1)> Très belle lumière !';
  const c1 = await fan.post(`/api/videos/${videoId}/comments`, { content: xss });
  assert.equal(c1.status, 201);
  assert.equal(c1.data.comment.content, xss, 'stocké tel quel : l’échappement est fait à l’affichage (textContent)');
  const reply = await creator.post(`/api/videos/${videoId}/comments`, { content: 'Merci beaucoup !', parent_id: c1.data.comment.id });
  assert.equal(reply.status, 201);
  const deep = await fan.post(`/api/videos/${videoId}/comments`, { content: 'Réponse à la réponse', parent_id: reply.data.comment.id });
  assert.equal(deep.data.comment.parentId, c1.data.comment.id, 'fil aplati à un niveau');
  assert.equal(deep.data.comment.replyTo.username, creator.user.username);

  await waitFor(async () => (await fan.get('/api/notifications')).data.notifications.some((n) => n.type === 'comment_reply'), { what: 'notification de réponse' });
  await waitFor(async () => (await creator.get('/api/notifications')).data.notifications.some((n) => n.type === 'new_comment'), { what: 'notification de commentaire' });

  const edited = await fan.patch(`/api/comments/${c1.data.comment.id}`, { content: 'Très belle lumière (modifié)' });
  assert.equal(edited.data.comment.edited, true);
  assert.equal((await creator.patch(`/api/comments/${c1.data.comment.id}`, { content: 'pirate' })).status, 404, 'pas de modification par autrui');

  const liked = await creator.post(`/api/comments/${c1.data.comment.id}/react`, { type: 'like' });
  assert.equal(liked.data.likes, 1);

  for (let i = 0; i < 3; i++) await fan.post(`/api/videos/${videoId}/comments`, { content: `Commentaire numéro ${i} ${uniq()}` });
  assert.equal((await fan.post(`/api/comments/${c1.data.comment.id}/pin`)).status, 403, 'seul le créateur épingle');
  assert.equal((await creator.post(`/api/comments/${c1.data.comment.id}/pin`)).status, 200);
  const list = await new Client(srv.base).get(`/api/videos/${videoId}/comments?sort=new&limit=2`);
  assert.equal(list.data.comments[0].id, c1.data.comment.id, 'commentaire épinglé en tête');
  assert.equal(list.data.hasMore, true);
  const page2 = await new Client(srv.base).get(`/api/videos/${videoId}/comments?sort=new&limit=2&offset=2`);
  assert.ok(page2.data.comments.length >= 1);
  const replies = await new Client(srv.base).get(`/api/comments/${c1.data.comment.id}/replies`);
  assert.equal(replies.data.comments.length, 2);

  // Suppression d'un commentaire qui a des réponses : remplacé par « supprimé », fil conservé.
  assert.equal((await fan.del(`/api/comments/${c1.data.comment.id}`)).status, 200);
  const after = await new Client(srv.base).get(`/api/comments/${c1.data.comment.id}/replies`);
  assert.equal(after.data.comments.length, 2);
  assert.equal((await new Client(srv.base).get(`/api/videos/${videoId}/comments?sort=new`)).data.comments.some((c) => c.id === c1.data.comment.id), false);
});

test('modération automatique : commentaire frauduleux refusé, décision expliquée, recours traité', async () => {
  const scam = await fan.post(`/api/videos/${videoId}/comments`, { content: 'Envoyez 1 BTC à mon adresse et recevez 2 BTC en retour, offre garantie !' });
  assert.equal(scam.status, 400);
  assert.equal(scam.data.error.code, 'comment_refused');
  const pub = await new Client(srv.base).get(`/api/videos/${videoId}/comments?sort=new&limit=50`);
  assert.ok(!pub.data.comments.some((c) => /BTC/.test(c.content)), 'invisible pour les autres');
  const mod = await waitFor(async () => {
    const r = await fan.get('/api/me/moderation');
    return r.data.events.find((e) => e.targetType === 'comment' && e.decision === 'remove') ? r.data : null;
  }, { what: 'décision de modération' });
  const ev = mod.events.find((e) => e.targetType === 'comment' && e.decision === 'remove');
  assert.equal(ev.category, 'scam');
  assert.match(ev.reason, /escroquerie/i, 'raison explicable');
  assert.equal(ev.appealable, true);
  const appeal = await fan.post('/api/appeals', { event_id: ev.id, message: 'C’était une blague entre amis, je ne demandais rien.' });
  assert.equal(appeal.status, 201);
  assert.equal((await fan.post('/api/appeals', { event_id: ev.id, message: 'Deuxième recours sur la même décision' })).status, 409);
  const resolved = await waitFor(async () => {
    const r = await fan.get('/api/me/moderation');
    const e = r.data.events.find((x) => x.id === ev.id);
    return ['upheld', 'overturned'].includes(e.appeal?.status) ? e : null;
  }, { what: 'traitement automatique du recours' });
  assert.ok(resolved.appeal.outcome, 'issue motivée');
  // Sans IA configurée, l'analyse locale (motif d'escroquerie explicite) confirme la décision.
  assert.equal(resolved.appeal.status, 'upheld');
  await waitFor(async () => (await fan.get('/api/notifications')).data.notifications.some((n) => n.type === 'appeal'), { what: 'notification du recours' });
});

test('signalements : enregistrés, sans retrait automatique au nombre', async () => {
  const r = await fan.post('/api/reports', { target_type: 'video', target_id: videoId, reason: 'spam', details: 'test' });
  assert.equal(r.status, 201);
  const again = await fan.post('/api/reports', { target_type: 'video', target_id: videoId, reason: 'spam' });
  assert.match(again.data.message, /déjà signalé/);
  const others = await Promise.all([1, 2, 3].map(() => signup(srv.base)));
  for (const o of others) await o.post('/api/reports', { target_type: 'video', target_id: videoId, reason: 'hate' });
  await maintenance('moderation');
  assert.equal((await new Client(srv.base).get(`/api/videos/${videoId}`)).status, 200, 'toujours en ligne');
  assert.equal((await fan.post('/api/reports', { target_type: 'video', target_id: privateId, reason: 'spam' })).status, 404, 'vidéo privée non signalable par un tiers');
});

test('playlists : créer, ajouter, réordonner, renommer, visibilité, supprimer ; à regarder plus tard', async () => {
  const p = await fan.post('/api/playlists', { title: 'Paysages', visibility: 'private', video_id: videoId });
  assert.equal(p.status, 201);
  assert.equal(p.data.playlist.itemCount, 1);
  const pid = p.data.playlist.id;
  assert.equal((await fan.post(`/api/playlists/${pid}/items`, { video_id: privateId })).status, 404, 'vidéo privée d’autrui refusée');
  const { data: mine } = await fan.get(`/api/me/playlists?contains=${videoId}`);
  assert.equal(mine.playlists.find((x) => x.id === pid).contains, true);
  assert.equal((await new Client(srv.base).get(`/api/playlists/${pid}`)).status, 404, 'playlist privée invisible');
  await fan.patch(`/api/playlists/${pid}`, { title: 'Paysages du soir', visibility: 'public' });
  const pub = await new Client(srv.base).get(`/api/playlists/${pid}`);
  assert.equal(pub.data.playlist.title, 'Paysages du soir');
  assert.equal(pub.data.items[0].video.id, videoId);
  assert.equal((await fan.put(`/api/playlists/${pid}/order`, { video_ids: [videoId] })).status, 200);
  assert.equal((await creator.patch(`/api/playlists/${pid}`, { title: 'volée' })).status, 404, 'pas de modification par autrui');
  assert.equal((await fan.del(`/api/playlists/${pid}/items/${videoId}`)).status, 200);
  assert.equal((await fan.get(`/api/playlists/${pid}`)).data.items.length, 0);
  assert.equal((await fan.del(`/api/playlists/${pid}`)).status, 200);

  assert.equal((await fan.post('/api/me/watch-later', { video_id: videoId })).data.watchLater, true);
  assert.equal((await fan.get('/api/me/watch-later')).data.items[0].video.id, videoId);
  assert.equal((await fan.get(`/api/videos/${videoId}`)).data.viewer.watchLater, true);
  await fan.del(`/api/me/watch-later/${videoId}`);
  assert.equal((await fan.get('/api/me/watch-later')).data.items.length, 0);
});

test('historique, reprise de lecture, vues', async () => {
  const beacon = await fan.req('POST', '/api/history', { body: JSON.stringify({ video_id: videoId, position: 4.2, watched_delta: 4 }), headers: { 'Content-Type': 'text/plain' }, client: null });
  assert.equal(beacon.status, 204, 'compatible navigator.sendBeacon');
  const h = await fan.get('/api/me/history');
  assert.equal(h.data.items[0].video.id, videoId);
  assert.equal(h.data.items[0].position, 4.2);
  assert.equal((await fan.get(`/api/videos/${videoId}`)).data.viewer.resumeAt, null, 'trop proche de la fin d’une vidéo de 8 s');
  await fan.req('POST', `/api/videos/${videoId}/view`, { client: null });
  await fan.req('POST', `/api/videos/${videoId}/view`, { client: null });
  await waitFor(async () => (await new Client(srv.base).get(`/api/videos/${videoId}`)).data.video.stats.views === 1, { timeout: 30_000, what: 'vue comptée une seule fois' });
  await fan.del('/api/me/history');
  assert.equal((await fan.get('/api/me/history')).data.items.length, 0);
});

test('recherche, suggestions, correction, historique de recherche, découverte', async () => {
  await maintenance('discovery');
  const s = await fan.get(`/api/search?q=${word}`);
  assert.ok(s.data.videos.some((v) => v.id === videoId));
  assert.ok(!s.data.videos.some((v) => v.id === privateId), 'vidéo privée exclue');
  const byDesc = await fan.get(`/api/search?q=${encodeURIComponent('crépuscule ' + word)}&type=videos&sort=date&duration=short`);
  assert.ok(byDesc.data.videos.some((v) => v.id === videoId), 'recherche dans la description, accents, filtres');
  const typo = await fan.get(`/api/search?q=${word.slice(0, -1)}x`);
  assert.ok(typo.data.videos.some((v) => v.id === videoId) || typo.data.suggestion, 'tolérance aux fautes ou suggestion');
  const ch = await fan.get(`/api/search?q=${encodeURIComponent('Atelier Rivière')}&type=channels`);
  assert.ok(ch.data.channels.some((c) => c.slug === creator.user.channel.slug));
  const users = await fan.get(`/api/search?q=${creator.user.username}&type=users`);
  assert.ok(users.data.users.some((u) => u.username === creator.user.username));
  const tags = await fan.get('/api/search?q=riviere&type=tags');
  assert.ok(tags.data.tags.some((t) => t.name === 'riviere'));
  const sug = await fan.get(`/api/search/suggest?q=${word.slice(0, 6)}`);
  assert.ok(sug.data.suggestions.length >= 1);
  await waitFor(async () => (await fan.get('/api/me/search-history')).data.items.some((i) => i.query === word), { what: 'historique de recherche' });
  await fan.del('/api/me/search-history');
  assert.equal((await fan.get('/api/me/search-history')).data.items.length, 0);

  const home = await new Client(srv.base).get('/api/home');
  for (const k of ['recommended', 'trending', 'latest', 'channels', 'categories']) assert.ok(Array.isArray(home.data[k]), k);
  assert.ok(home.data.latest.some((v) => v.id === videoId));
  const rec = await fan.get('/api/feed/recommended?limit=50');
  assert.equal(rec.status, 200);
  const related = await new Client(srv.base).get(`/api/videos/${videoId}/related`);
  assert.equal(related.status, 200);
  assert.ok(!related.data.videos.some((v) => v.id === videoId));
  assert.equal((await fan.post('/api/recommendations/feedback', { video_id: videoId, action: 'dismiss' })).status, 200);
  const after = await fan.get('/api/feed/recommended?limit=60');
  assert.ok(!after.data.videos.some((v) => v.id === videoId), 'vidéo écartée n’est plus recommandée');
  assert.equal((await new Client(srv.base).get('/api/trending')).status, 200);
  assert.equal((await new Client(srv.base).get('/api/categories')).data.categories.length >= 10, true);
});

test('notifications : compteur, lecture, suppression, préférences', async () => {
  const { data: u } = await creator.get('/api/notifications/unread-count');
  assert.ok(u.count >= 1);
  const list = await creator.get('/api/notifications');
  await creator.del(`/api/notifications/${list.data.notifications[0].id}`);
  await creator.post('/api/notifications/read', { all: true });
  assert.equal((await creator.get('/api/notifications/unread-count')).data.count, 0);
  const prefs = await creator.patch('/api/me/preferences', { notification_prefs: { new_comment: false }, autoplay: false, theme: 'light' });
  assert.equal(prefs.data.preferences.notification_prefs.new_comment, false);
  await fan.post(`/api/videos/${videoId}/comments`, { content: `Encore un commentaire ${uniq()}` });
  await new Promise((r) => setTimeout(r, 1500));
  assert.equal((await creator.get('/api/notifications/unread-count')).data.count, 0, 'type désactivé : aucune notification');
});

test('blocage : abonnement retiré, interactions impossibles', async () => {
  assert.equal((await creator.post(`/api/users/${fan.user.id}/block`)).status, 200);
  const { data: ch } = await fan.get(`/api/channels/${creator.user.channel.slug}`);
  assert.equal(ch.channel.subscribed, false);
  assert.equal((await fan.post(`/api/videos/${videoId}/comments`, { content: 'Bonjour ?' })).status, 403);
  assert.equal((await fan.post(`/api/channels/${ch.channel.id}/subscribe`)).status, 403);
  assert.equal((await creator.get('/api/me/blocks')).data.blocks[0].id, fan.user.id);
  await creator.del(`/api/users/${fan.user.id}/block`);
  assert.equal((await fan.post(`/api/videos/${videoId}/comments`, { content: 'Bonjour de nouveau' })).status, 201);
});

test('profil : modification, image réencodée, refus des faux fichiers, e-mail jamais public', async () => {
  const p = await fan.patch('/api/me/profile', { display_name: 'Camille', biography: 'J’aime les rivières.' });
  assert.equal(p.data.user.displayName, 'Camille');
  const png = path.join(FIX_DIR, 'avatar.png');
  await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=300x300', '-frames:v', '1', png]);
  const img = await fan.req('POST', '/api/me/avatar', { body: await fs.readFile(png), headers: { 'Content-Type': 'image/png' } });
  assert.equal(img.status, 200, JSON.stringify(img.data));
  assert.match(img.data.url, /\.webp$/);
  const fetched = await fetch(img.data.url);
  assert.equal(fetched.headers.get('content-type'), 'image/webp');
  const fake = await fan.req('POST', '/api/me/avatar', { body: Buffer.from('<?php echo 1; ?>'), headers: { 'Content-Type': 'image/png' } });
  assert.equal(fake.status, 400);
  const pubProfile = await new Client(srv.base).get(`/api/users/${fan.user.username}`);
  assert.equal(pubProfile.status, 200);
  assert.ok(!JSON.stringify(pubProfile.data).includes(fan.email), 'e-mail absent du profil public');
  const ch = await new Client(srv.base).get(`/api/channels/${creator.user.channel.slug}`);
  assert.ok(!JSON.stringify(ch.data).includes(creator.email));
});

test('RLS : accès direct à la base avec la clé publique ou un jeton utilisateur', async () => {
  const anon = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { data: vids } = await anon.from('videos').select('id, visibility');
  assert.ok(vids.some((v) => v.id === videoId), 'vidéo publique lisible');
  assert.ok(!vids.some((v) => v.id === privateId), 'vidéo privée invisible');
  for (const t of ['notifications', 'watch_history', 'upload_sessions', 'reports', 'moderation_events', 'processing_jobs', 'search_history', 'user_blocks', 'video_assets', 'system_alerts', 'appeals']) {
    const { data, error } = await anon.from(t).select('*').limit(5);
    assert.ok(error || data.length === 0, `${t} fermé au public`);
  }
  const ins = await anon.from('comments').insert({ video_id: videoId, content: 'direct' });
  assert.ok(ins.error, 'écriture anonyme refusée');
  const { error: rpcErr } = await anon.rpc('enqueue_job', { p_type: 'delete_video', p_video: videoId });
  assert.ok(rpcErr, 'fonctions internes non exécutables');

  const token = fan.cookies.get('ondo_at');
  const asFan = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${token}` } } });
  const { data: notes } = await asFan.from('notifications').select('user_id');
  assert.ok(notes.every((n) => n.user_id === fan.user.id), 'uniquement ses notifications');
  const upd = await asFan.from('profiles').update({ display_name: 'piraté' }).eq('id', creator.user.id).select();
  assert.ok(upd.error || upd.data.length === 0, 'profil d’autrui non modifiable');
  const own = await asFan.from('profiles').update({ account_status: 'active', trust_score: 1 }).eq('id', fan.user.id).select();
  assert.ok(own.error || own.data.length === 0, 'champs sensibles non modifiables');
  const vidUpd = await asFan.from('videos').update({ title: 'piraté' }).eq('id', videoId).select();
  assert.ok(vidUpd.error || vidUpd.data.length === 0);
  const { data: privateViaFan } = await asFan.from('videos').select('id').eq('id', privateId);
  assert.equal(privateViaFan?.length || 0, 0);
  const { data: c } = await db.from('videos').select('title').eq('id', videoId).single();
  assert.notEqual(c.title, 'piraté');
});

test('export des données puis suppression du compte', async () => {
  const exp = await fan.req('GET', '/api/me/export', { raw: true });
  assert.equal(exp.status, 200);
  assert.match(exp.headers.get('content-disposition'), /attachment/);
  const data = await exp.json();
  assert.equal(data.account.email, fan.email);
  assert.ok(Array.isArray(data.comments) && data.comments.length > 0);

  assert.equal((await fan.del('/api/me', { password: fan.password, confirm: 'non' })).status, 400);
  assert.equal((await fan.del('/api/me', { password: 'mauvais-mot-de-passe', confirm: 'SUPPRIMER' })).status, 400);
  const del = await fan.del('/api/me', { password: fan.password, confirm: 'SUPPRIMER' });
  assert.equal(del.status, 200);
  assert.equal((await fan.get('/api/me')).data.user, null);
  await waitFor(async () => !(await db.from('profiles').select('id').eq('id', fan.user.id).maybeSingle()).data, { timeout: 60_000, what: 'suppression du profil' });
  assert.equal((await new Client(srv.base).post('/api/auth/login', { email: fan.email, password: fan.password })).status, 401);
  const { count } = await db.from('comments').select('id', { count: 'exact', head: true }).eq('author_id', fan.user.id);
  assert.equal(count, 0, 'commentaires anonymisés ou supprimés');
});
