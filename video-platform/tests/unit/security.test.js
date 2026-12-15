import test from 'node:test';
import assert from 'node:assert/strict';
import { signToken, verifyToken, parseCookies } from '../../lib/auth.js';
import { redact } from '../../lib/log.js';
import { publicConfig } from '../../settings.js';

test('jetons signés : intégrité, expiration, falsification', () => {
  const t = signToken({ v: 'abc', k: 'play' }, 60);
  assert.equal(verifyToken(t).v, 'abc');
  const [body, sig] = t.split('.');
  const forged = Buffer.from(JSON.stringify({ v: 'autre', k: 'play', exp: 9e9 })).toString('base64url');
  assert.equal(verifyToken(`${forged}.${sig}`), null);
  assert.equal(verifyToken(`${body}.${sig.slice(0, -2)}xx`), null);
  assert.equal(verifyToken(signToken({ v: 1 }, -1)), null);
  assert.equal(verifyToken('x'.repeat(5000)), null);
  assert.equal(verifyToken(undefined), null);
});

test('cookies : première valeur conservée, encodage toléré', () => {
  assert.deepEqual(parseCookies('a=1; b=%C3%A9; a=2; c; d=%E0'), { a: '1', b: 'é' });
});

test('journaux : secrets et e-mails masqués', () => {
  const out = redact({ password: 'p', headers: { authorization: 'Bearer x', Cookie: 'c' }, apiKey: 'k', SERVICE_ROLE: 's', msg: 'contact : alice@example.org', nested: [{ refresh_token: 't' }] });
  assert.equal(out.password, '[redacted]');
  assert.equal(out.headers.authorization, '[redacted]');
  assert.equal(out.headers.Cookie, '[redacted]');
  assert.equal(out.apiKey, '[redacted]');
  assert.equal(out.SERVICE_ROLE, '[redacted]');
  assert.equal(out.msg, 'contact : [email]');
  assert.equal(out.nested[0].refresh_token, '[redacted]');
});

test('configuration publique : aucun secret exposé au navigateur', () => {
  const pub = JSON.stringify(publicConfig());
  const secrets = [process.env.SUPABASE_SERVICE_ROLE_KEY, process.env.R2_SECRET_ACCESS_KEY, process.env.APP_SECRET, process.env.ANTHROPIC_API_KEY, process.env.SUPABASE_JWT_SECRET].filter(Boolean);
  for (const s of secrets) assert.ok(!pub.includes(s));
  assert.doesNotMatch(pub, /service_?role|secret_?access|jwt_?secret|anthropic/i);
});
