import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeForMatch, analyzeTextLocal, combine, decisionFor, explain, aiEnabled } from '../../lib/moderation.js';
import settings from '../../settings.js';

const T = settings.moderation.thresholds;

test('normalisation : accents, leetspeak, répétitions', () => {
  assert.equal(normalizeForMatch('Ça  VAAAAA trÈs b1en'), 'ca vaa tres bien');
  assert.equal(normalizeForMatch('fr33 r0bux'), 'free robux');
  assert.equal(normalizeForMatch('rendez-vous à 3:15, page 1234'), 'rendez-vous a 3:15, page 1234');
});

test('des textes ordinaires ne déclenchent rien', () => {
  for (const t of [
    'Super vidéo, merci pour les explications sur les intégrales !',
    "J'adore la partie à 3:15, la musique est top.",
    'Je ne suis pas d’accord avec ton analyse, mais bon travail quand même.',
    'Le résultat est 1234 mètres, voir la page 5.',
  ]) {
    const r = analyzeTextLocal(t);
    assert.ok(r.score < T.review, `${t} → ${JSON.stringify(r)}`);
  }
});

test('arnaques, menaces, haine et spam sont détectés', () => {
  const cases = [
    ['Envoie 0.1 BTC et recevez le double en retour !', 'scam'],
    ['Giveaway officiel : envoie ta seed phrase à notre wallet', 'scam'],
    ['je vais te retrouver et te tuer', 'violence'],
    ['tue-toi', 'self_harm'],
    ['free robux ici', 'spam'],
  ];
  for (const [t, cat] of cases) {
    const r = analyzeTextLocal(t);
    assert.equal(r.category, cat, `${t} → ${JSON.stringify(r)}`);
    assert.ok(r.score >= 0.6, `${t} → ${r.score}`);
  }
  const links = analyzeTextLocal('promo.com deals.net gratos.xyz top.click shop.io', { linksAllowed: 2 });
  assert.equal(links.category, 'spam');
  const dup = analyzeTextLocal('premier !', { recentDuplicates: 4 });
  assert.equal(dup.category, 'spam');
  assert.ok(dup.score >= T.act);
  assert.equal(analyzeTextLocal('Équipe Ondo officielle', { kind: 'identity' }).category, 'impersonation');
});

test("combinaison local + IA : l'IA peut lever un doute ou confirmer", () => {
  const local = { score: 0.7, category: 'harassment' };
  assert.equal(combine(local, null).source, 'local');
  const cleared = combine(local, { violation: false, confidence: 0.9, explanation: 'Ironie' });
  assert.ok(cleared.confidence < T.review, JSON.stringify(cleared));
  const confirmed = combine(local, { violation: true, category: 'harassment', confidence: 0.8, severity: 'medium', explanation: 'Insulte' });
  assert.ok(confirmed.confidence > 0.9);
  const uncertain = combine({ score: 0.95, category: 'scam' }, { uncertain: true });
  assert.ok(uncertain.confidence < T.act, 'une IA incertaine ne déclenche jamais une sanction ferme');
});

test('décisions graduées et explicables', () => {
  assert.equal(decisionFor('comment', { category: 'none', confidence: 0 }), 'allow');
  assert.equal(decisionFor('comment', { category: 'spam', confidence: T.review * 0.8 }), 'monitor');
  assert.equal(decisionFor('comment', { category: 'spam', confidence: (T.review + T.act) / 2 }), aiEnabled() ? 'hide' : 'monitor');
  assert.equal(decisionFor('comment', { category: 'spam', confidence: 0.99, severity: 'medium' }), 'remove');
  assert.equal(decisionFor('video', { category: 'copyright', confidence: 0.99, severity: 'low' }), 'limit');
  assert.equal(decisionFor('video', { category: 'harassment', confidence: 0.99, severity: 'medium' }), 'hide');
  assert.equal(decisionFor('video', { category: 'violence', confidence: 0.99, severity: 'high' }), 'remove');
  assert.equal(decisionFor('profile', { category: 'impersonation', confidence: 0.99, severity: 'medium' }), 'hide');
  const msg = explain({ category: 'scam', explanation: 'Demande de cryptomonnaie.' }, 'remove');
  assert.match(msg, /escroquerie|arnaque/i);
  assert.match(msg, /cryptomonnaie/);
  assert.equal(explain({ category: 'none', explanation: 'x' }, 'allow'), 'Aucune infraction détectée.');
});
