import test from 'node:test';
import assert from 'node:assert/strict';
import { isEconomical, tripBadgeLimits } from './catalogo.js';

const settings = { tetoTotal: 3600, ajustePreco: { r0: 0.6 } };

test('ECONOMICO considera o preço da estadia mesmo antes da avaliação', () => {
  const badgeLimits = tripBadgeLimits(settings);
  assert.equal(badgeLimits.reference, 2160);
  assert.deepEqual(badgeLimits, { reference: 2160 });
  assert.ok(isEconomical({ price: 1620, badgeLimits }));
  for (const price of [1620.01, 2160, null, 0, -1]) assert.ok(!isEconomical({ price, badgeLimits }));
  assert.ok(!isEconomical({ price: 1000, badgeLimits: tripBadgeLimits(null) }));
  const updated = tripBadgeLimits({ tetoTotal: 3600, ajustePreco: { r0: 0.7, k: 2 } });
  assert.equal(updated.reference, 2520);
  assert.ok(isEconomical({ price: 1890, badgeLimits: updated }));
  assert.ok(!isEconomical({ price: 1890.01, badgeLimits: updated }));
});
