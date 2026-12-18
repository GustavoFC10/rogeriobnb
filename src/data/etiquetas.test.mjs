import test from 'node:test';
import assert from 'node:assert/strict';
import { isEconomical, isLuxury, tripBadgeLimits } from './catalogo.js';

const settings = { tetoTotal: 3600, ajustePreco: { r0: 0.6 } };
const rated = (score, valid = true) => ({
  amenities: { piscina: true, ar_condicionado: true },
  evaluation: {
    classification: { pontuacao_qualidade: score, qualidade_classificavel: valid },
    scores: { infraestrutura_praticidade: 8, convivencia_lazer: 9, acomodacao_descanso: 8, conservacao_limpeza: 8 },
  },
});

test('ECONOMICO considera o preço da estadia mesmo antes da avaliação', () => {
  const badgeLimits = tripBadgeLimits([], settings);
  assert.equal(badgeLimits.reference, 2160);
  assert.ok(isEconomical({ price: 1620, badgeLimits }));
  for (const price of [1620.01, 2160, null, 0, -1]) assert.ok(!isEconomical({ price, badgeLimits }));
  assert.ok(!isEconomical({ price: 1000, badgeLimits: tripBadgeLimits([], null) }));
  const updated = tripBadgeLimits([], { tetoTotal: 3600, ajustePreco: { r0: 0.7, k: 2 } });
  assert.equal(updated.reference, 2520);
  assert.ok(isEconomical({ price: 1890, badgeLimits: updated }));
  assert.ok(!isEconomical({ price: 1890.01, badgeLimits: updated }));
});

test('LUXO usa P95 da qualidade classificável, mantém empates e admite economia simultânea', () => {
  const items = Array.from({ length: 21 }, (_, i) => rated(8 + i / 100));
  const badgeLimits = tripBadgeLimits([...items, rated(10, false), {}], settings);
  assert.equal(badgeLimits.luxury, 8.19);
  const listing = { ...rated(8.19), price: 1200, badgeLimits };
  assert.ok(isLuxury(listing) && isEconomical(listing));
  assert.ok(isLuxury({ ...listing, price: 3500 }));
  assert.ok(!isLuxury({ ...rated(8.18), badgeLimits }));
  assert.ok(!isLuxury({ ...rated(10, false), badgeLimits }));
  assert.equal(tripBadgeLimits([rated(7.9)], settings).luxury, 7.9);
  assert.equal(tripBadgeLimits([rated(8), rated(8.01)], settings).luxury, 8.01);
});

test('LUXO exige as duas comodidades e um destaque entre as quatro notas físicas', () => {
  const listing = { ...rated(8.4), badgeLimits: { luxury: 8.1 } };
  for (const key of ['piscina', 'ar_condicionado']) {
    for (const value of [undefined, false]) {
      assert.ok(!isLuxury({ ...listing, amenities: { ...listing.amenities, [key]: value } }));
    }
  }
  const scores = listing.evaluation.scores;
  for (const key of Object.keys(scores)) {
    const original = scores[key];
    for (const value of [7.5, undefined, null]) {
      scores[key] = value;
      assert.ok(!isLuxury(listing));
    }
    scores[key] = original;
  }
  Object.assign(scores, { convivencia_lazer: 8.5, localizacao_entorno: 10, confiabilidade_hospedagem: 10 });
  assert.ok(!isLuxury(listing));
  scores.conservacao_limpeza = 9.5;
  assert.ok(isLuxury(listing));
});
