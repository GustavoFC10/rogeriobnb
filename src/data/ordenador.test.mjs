import test from 'node:test';
import assert from 'node:assert/strict';
import { concordance, intervals, lotColor, lotMeans, orderedReviews } from './ordenador.mjs';

test('Preço acima do teto é inelegível apenas na análise e o valor exato continua válido', () => {
  const evaluation = { eligibility: 'elegivel_na_captura', classification: {
    pontuacao_considerando_preco: 8, rank: 'ouro', provisorio: true,
  } };
  const items = new Map([['a', { price: 3600, evaluation }], ['b', { price: 3600.01, evaluation }]]);
  const rows = orderedReviews(['a', 'b'], items, { teto_total_brl: 3600 });
  assert.equal(rows[0].score, 8);
  assert.equal(rows[1].status, 'inelegivel');
  assert.equal(rows[1].score, null);
  assert.equal(rows[1].tier, 'sem-classificacao');
  assert.equal(evaluation.eligibility, 'elegivel_na_captura');
  assert.equal(orderedReviews(['b'], items, {})[0].score, 8);
});

test('Lotes simulados usam blocos de cinco posições fixas e lotes originais preservam a composição', () => {
  const rows = [
    { position: 1, lot: 'lote_15', score: 8 }, { position: 2, lot: 'lote_15', score: null },
    { position: 5, lot: 'lote_02', score: 6 }, { position: 6, lot: 'lote_15', score: 4 },
  ];
  assert.deepEqual(lotMeans(rows).map(r => [r.count, r.position, r.score]), [[2, 3, 7], [1, 6, 4]]);
  assert.deepEqual(lotMeans(rows, true).map(r => [r.count, r.position, r.score]), [[2, 3.5, 6], [1, 5, 6]]);
  assert.equal(lotMeans(rows.slice(1, 2))[0].score, null);
});

test('Elegibilidade soma 20/15/0 sem atribuir notas ou completar lotes parciais', () => {
  const rows = ['elegivel_na_captura', 'potencialmente_elegivel', 'potencialmente_elegivel',
    'inelegivel', 'inelegivel', 'inelegivel'].map((status, i) => ({
    position: i + 1, status, score: i === 0 ? 8 : null,
  }));
  const [mixed, empty] = lotMeans(rows);
  assert.deepEqual([mixed.points, mixed.score, mixed.total, mixed.count], [50, 8, 5, 1]);
  assert.deepEqual([empty.points, empty.score], [0, null]);
  assert.equal(lotMeans(rows.slice(0, 2))[0].points, 35);
  assert.equal(lotMeans(rows.slice(0, 5).map(r => ({ ...r, status: 'elegivel_na_captura' })))[0].points, 100);
  assert.deepEqual([0, 50, 100].map(lotColor), ['rgb(213, 47, 47)', 'rgb(255, 214, 37)', 'rgb(15, 151, 73)']);
});

test('A ordem independe dos lotes e mantém posições sem nota e sem parecer', () => {
  const item = (eligibility, score) => ({ evaluation: { eligibility, classification: { pontuacao_considerando_preco: score } } });
  const data = new Map([
    ['a', item('inelegivel', 9)], ['b', item('potencialmente_elegivel', 0)],
    ['c', item('elegivel_na_captura', null)], ['d', item('elegivel_na_captura', 8.67)],
  ]);
  const rows = orderedReviews(['d', 'a', 'x', 'c', 'b'], data);
  assert.deepEqual(rows.map(r => [r.position, r.score]), [[1, 8.67], [2, null], [4, null], [5, 0]]);
});

test('Concordância ignora empates e conta inversões', () => {
  assert.deepEqual(concordance([8, 7, 8, 6].map(score => ({ score }))), { correct: 4, pairs: 5 });
  assert.deepEqual(concordance([]), { correct: 0, pairs: 0 });
});

test('Intervalos cobrem todas as posições uma única vez', () => {
  assert.deepEqual(intervals(21, 27, 3), [[21, 22], [23, 24], [25, 27]]);
  assert.deepEqual(intervals(753, 753, 10), [[753, 753]]);
});
