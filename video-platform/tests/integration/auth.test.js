import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from '../helpers/server.js';
import { Client, signup, uniq, STRONG_PASSWORD } from '../helpers/client.js';

let srv;
before(async () => { srv = await startServer({ role: 'web', env: { RL_SIGNUP_PER_HOUR: '100', RL_LOGIN_PER_15MIN: '60' } }); });
after(async () => { await srv?.stop(); });

test('inscription : anti-robots (piège, délai, jeton), mot de passe faible, conditions', async () => {
  const c = new Client(srv.base);
  const { data: ft } = await c.get('/api/auth/form-token');
  const base = { email: `a${uniq()}@example.test`, password: STRONG_PASSWORD, username: `a${uniq()}`, accept_terms: true };

  let r = await c.post('/api/auth/signup', { ...base, form_token: ft.token });
  assert.equal(r.status, 400, 'envoi trop rapide refusé');
  assert.equal(r.data.error.code, 'form_expired');

  r = await c.post('/api/auth/signup', { ...base, form_token: 'faux.jeton' });
  assert.equal(r.data.error.code, 'form_expired');

  await new Promise((res) => setTimeout(res, 2600));
  r = await c.post('/api/auth/signup', { ...base, form_token: ft.token, website: 'http://spam.example' });
  assert.equal(r.data.error.code, 'bot_detected');

  r = await c.post('/api/auth/signup', { ...base, form_token: ft.token, password: 'password123' });
  assert.equal(r.status, 400);
  assert.match(r.data.error.message, /mot de passe/i);

  r = await c.post('/api/auth/signup', { ...base, form_token: ft.token, accept_terms: false });
  assert.equal(r.data.error.code, 'terms_required');

  r = await c.post('/api/auth/signup', { ...base, form_token: ft.token, username: 'admin' });
  assert.equal(r.status, 400, 'identifiant réservé refusé');
});

test('inscription, session par cookie httpOnly, profil, doublons', async () => {
  const username = `u${uniq()}`;
  const c = await signup(srv.base, { username });
  assert.equal(c.user.username, username);
  assert.ok(c.user.channel?.slug, 'chaîne principale créée automatiquement');
  assert.ok(c.cookies.has('ondo_at') && c.cookies.has('ondo_rt'));

  const raw = await c.req('GET', '/api/me', { raw: true });
  assert.equal(raw.status, 200);
  const me = await raw.json();
  assert.equal(me.user.username, username);

  // Les cookies sont httpOnly et SameSite=Lax.
  const c2 = new Client(srv.base);
  const { data: ft } = await c2.get('/api/auth/form-token');
  await new Promise((res) => setTimeout(res, 2600));
  const dup = await c2.req('POST', '/api/auth/signup', {
    json: { email: c.email, password: STRONG_PASSWORD, username: `v${uniq()}`, form_token: ft.token, accept_terms: true }, raw: true,
  });
  assert.equal(dup.status, 409, 'e-mail déjà utilisé');
  const dupName = await c2.post('/api/auth/signup', { email: `w${uniq()}@example.test`, password: STRONG_PASSWORD, username: username.toUpperCase(), form_token: ft.token, accept_terms: true });
  assert.equal(dupName.status, 409, 'identifiant déjà utilisé (insensible à la casse)');

  const login = await new Client(srv.base).req('POST', '/api/auth/login', { json: { email: c.email, password: c.password }, raw: true });
  const setCookies = login.headers.getSetCookie();
  assert.ok(setCookies.every((s) => /HttpOnly/i.test(s) && /SameSite=Lax/i.test(s)));

  const avail = await c.get(`/api/auth/username-available?u=${username}`);
  assert.equal(avail.data.available, false);
});

test('connexion : erreur générique et limitation des tentatives', async () => {
  const c = await signup(srv.base);
  const anon = new Client(srv.base);
  const wrong = await anon.post('/api/auth/login', { email: c.email, password: 'MauvaisMotDePasse-1' });
  assert.equal(wrong.status, 401);
  const unknown = await anon.post('/api/auth/login', { email: `x${uniq()}@example.test`, password: 'MauvaisMotDePasse-1' });
  assert.equal(unknown.status, 401);
  assert.equal(wrong.data.error.message, unknown.data.error.message, 'aucune énumération des comptes');

  let limited = false;
  for (let i = 0; i < 12 && !limited; i++) {
    const r = await anon.post('/api/auth/login', { email: c.email, password: `Mauvais-${i}-xx` });
    if (r.status === 429) limited = true;
  }
  assert.ok(limited, 'les tentatives répétées sont limitées');
});

test('changement de mot de passe, appareils connectés, déconnexion', async () => {
  const c = await signup(srv.base);
  const other = new Client(srv.base);
  await other.post('/api/auth/login', { email: c.email, password: c.password });
  assert.ok((await other.get('/api/me')).data.user);

  const sessions = await c.get('/api/auth/sessions');
  assert.equal(sessions.status, 200);
  assert.ok(sessions.data.sessions.length >= 2);
  assert.equal(sessions.data.sessions.filter((s) => s.current).length, 1);

  // Révocation de l'autre appareil.
  const target = sessions.data.sessions.find((s) => !s.current);
  assert.equal((await c.del(`/api/auth/sessions/${target.id}`)).status, 200);
  assert.equal((await other.get('/api/me')).data.user, null, 'appareil révoqué déconnecté');

  const bad = await c.post('/api/auth/password', { current_password: 'pas-le-bon-1', new_password: 'Nouveau-Mot-De-Passe-77' });
  assert.equal(bad.data.error.code, 'wrong_password');
  const ok = await c.post('/api/auth/password', { current_password: c.password, new_password: 'Nouveau-Mot-De-Passe-77' });
  assert.equal(ok.status, 200);
  assert.ok((await c.get('/api/me')).data.user, 'session courante conservée');
  assert.equal((await new Client(srv.base).post('/api/auth/login', { email: c.email, password: c.password })).status, 401);
  assert.equal((await new Client(srv.base).post('/api/auth/login', { email: c.email, password: 'Nouveau-Mot-De-Passe-77' })).status, 200);

  assert.equal((await c.post('/api/auth/logout')).status, 200);
  assert.equal(c.cookies.size, 0);
  assert.equal((await c.get('/api/me')).data.user, null);
});

test('mot de passe oublié : réponse identique, lien invalide refusé', async () => {
  const c = await signup(srv.base);
  const anon = new Client(srv.base);
  const a = await anon.post('/api/auth/forgot', { email: c.email });
  const b = await anon.post('/api/auth/forgot', { email: `nobody${uniq()}@example.test` });
  assert.equal(a.status, 200);
  assert.deepEqual(a.data, b.data);
  const r = await anon.post('/api/auth/reset', { access_token: 'invalide', password: 'Nouveau-Mot-De-Passe-77' });
  assert.equal(r.data.error.code, 'reset_link_invalid');
});

test('protection CSRF : origine étrangère et en-tête client manquant refusés', async () => {
  const c = await signup(srv.base);
  const evil = await c.req('POST', '/api/auth/logout-all', { origin: 'https://evil.example' });
  assert.equal(evil.status, 403);
  const noHeader = await c.req('POST', '/api/auth/logout-all', { client: null });
  assert.equal(noHeader.status, 403);
  const noOrigin = await c.req('POST', '/api/auth/logout-all', { origin: null });
  assert.equal(noOrigin.status, 403);
  assert.ok((await c.get('/api/me')).data.user, 'toujours connecté');
});

test('aucun secret dans la configuration publique ni dans les pages', async () => {
  const c = new Client(srv.base);
  const cfg = JSON.stringify((await c.get('/api/config')).data);
  const html = await (await fetch(`${srv.base}/`)).text();
  for (const secret of [process.env.SUPABASE_SERVICE_ROLE_KEY, process.env.R2_SECRET_ACCESS_KEY, process.env.APP_SECRET, process.env.SUPABASE_JWT_SECRET].filter(Boolean)) {
    assert.ok(!cfg.includes(secret));
    assert.ok(!html.includes(secret));
  }
});

test('session expirée : renouvellement transparent par le jeton de rafraîchissement', async () => {
  const c = await signup(srv.base);
  const oldRefresh = c.cookies.get('ondo_rt');
  c.cookies.set('ondo_at', 'jeton.expire.invalide');
  const me = await c.get('/api/me');
  assert.equal(me.data.user?.id, c.user.id, 'session renouvelée');
  assert.notEqual(c.cookies.get('ondo_at'), 'jeton.expire.invalide');
  assert.notEqual(c.cookies.get('ondo_rt'), oldRefresh, 'jeton de rafraîchissement renouvelé (rotation)');
  // Un jeton de rafraîchissement invalide efface la session.
  const d = new Client(srv.base);
  d.cookies.set('ondo_rt', 'faux');
  assert.equal((await d.get('/api/me')).data.user, null);
  assert.equal(d.cookies.size, 0);
});
