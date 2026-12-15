import test from 'node:test';
import assert from 'node:assert/strict';
import * as v from '../../lib/validate.js';

const code = (fn) => { try { fn(); return null; } catch (e) { return e.code; } };

test('text : normalise, retire les caractères de contrôle et invisibles, borne la longueur', () => {
  assert.equal(v.text('  a\u0000b ‮c​  '), 'ab c');
  assert.equal(v.text('l1\r\nl2\n\n\n\n\nl3', { multiline: true }), 'l1\nl2\n\n\nl3');
  assert.equal(v.text('a   b\nc'), 'a b c');
  assert.equal(code(() => v.text('', { min: 1 })), 'too_short');
  assert.equal(code(() => v.text('x'.repeat(11), { max: 10 })), 'too_long');
  assert.equal(code(() => v.text({}, {})), 'invalid_input');
  assert.equal(v.text(undefined, { optional: true }), undefined);
});

test('uuid, int, oneOf, bool', () => {
  assert.equal(v.uuid('3F2504E0-4F89-41D3-9A0C-0305E82C3301'), '3f2504e0-4f89-41d3-9a0c-0305e82c3301');
  assert.equal(code(() => v.uuid("1' OR '1'='1")), 'invalid_id');
  assert.equal(v.int('12', { min: 0, max: 20 }), 12);
  assert.equal(code(() => v.int('12abc', { max: 5 })), 'invalid_number');
  assert.equal(code(() => v.int('1.5')), null); // parseInt → 1
  assert.equal(v.int(undefined, { fallback: 7 }), 7);
  assert.equal(v.oneOf('', ['a'], 'x', 'a'), 'a');
  assert.equal(code(() => v.oneOf('b', ['a'])), 'invalid_choice');
  assert.equal(v.bool(false), false);
  assert.equal(code(() => v.bool('true')), 'invalid_input');
});

test('email', () => {
  assert.equal(v.email('  Alice.B+tag@Example.ORG '), 'alice.b+tag@example.org');
  for (const bad of ['a@b', 'a b@c.fr', 'a@@b.fr', 'a@b..fr', '@b.fr', 'a@.fr']) assert.equal(code(() => v.email(bad)), 'invalid_email', bad);
});

test('robustesse des mots de passe', () => {
  assert.equal(v.passwordStrength('Vague-Lente-42-Cobalt').ok, true);
  assert.equal(v.passwordStrength('une phrase de passe assez longue').ok, true, 'phrase de passe ≥ 16 caractères');
  assert.equal(v.passwordStrength('Court1!').ok, false);
  assert.equal(v.passwordStrength('toutenminuscules').ok, true); // 16 caractères : exemption des classes
  assert.equal(v.passwordStrength('minuscules').ok, false);
  assert.equal(v.passwordStrength('Abcd-12345-xyz').ok, false, 'suite évidente');
  assert.equal(v.passwordStrength('aaaaaaaaaaaaaaaaaaaa').ok, false);
  assert.equal(v.passwordStrength('Camille-Rouge-77!', ['camille', 'c@x.fr']).ok, false, 'contexte personnel');
  assert.equal(v.passwordStrength('x'.repeat(200)).ok, false);
  assert.equal(code(() => v.password('faible')), 'weak_password');
});

test('identifiant, adresse de chaîne, tags, langue, pagination', () => {
  assert.equal(v.username('Jean.Dupont_42'), 'jean.dupont_42');
  assert.equal(code(() => v.username('_abc')), 'invalid_username');
  assert.equal(code(() => v.username('ab')), 'too_short');
  assert.equal(code(() => v.username('admin')), 'reserved_username');
  assert.equal(v.slug('ma-chaine'), 'ma-chaine');
  assert.equal(code(() => v.slug('ma chaine!')), 'invalid_slug');
  assert.deepEqual(v.tags(['#Été 2026', 'Cuisine  rapide', 'é', 'cuisine-rapide']), ['ete-2026', 'cuisine-rapide']);
  assert.equal(code(() => v.tags(Array.from({ length: 16 }, (_, i) => `tag${i}`))), 'too_many_tags');
  assert.equal(v.language('fr-FR'), 'fr-FR');
  assert.equal(code(() => v.language('<script>')), 'invalid_language');
  assert.deepEqual(v.page({}), { limit: 24, offset: 0 });
  assert.equal(code(() => v.page({ limit: '1000' })), 'invalid_number');
});
