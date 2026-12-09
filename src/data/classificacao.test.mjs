import assert from "node:assert/strict";
import test from "node:test";
import { classificarImovel, PESOS } from "./classificacao.mjs";

const ajustePreco = { r0: 0.75, k: 2 };
const criterioIds = Object.keys(PESOS);

function avaliacao(nota, total, overrides = {}) {
  const criterios = Object.fromEntries(criterioIds.map(id => [id, {
    nota,
    confianca: "medio",
  }]));
  return {
    criterios: { ...criterios, ...overrides },
    elegibilidade: { status: "elegivel_na_captura" },
    preco_considerado: total == null
      ? {}
      : { total_brl: total, provisorio: false },
  };
}

function classificar(nota, total, overrides) {
  return classificarImovel(avaliacao(nota, total, overrides), {}, {
    pesos: PESOS,
    hospedes: 8,
    tetoTotal: 3000,
    ajustePreco,
  });
}

test("aplica o ajuste de preço configurado e mantém as notas separadas", () => {
  const caro = classificar(8.5, 3000);
  const neutro = classificar(8, 2250);
  const economico = classificar(7.5, 1500);

  assert.equal(caro.pontuacao_qualidade, 8.5);
  assert.equal(caro.pontuacao_considerando_preco, 8);
  assert.equal(neutro.pontuacao_considerando_preco, 8);
  assert.equal(economico.pontuacao_considerando_preco, 8);
});

test("preserva a classificação de qualidade quando preço é desconhecido ou excede o teto", () => {
  const semPreco = classificar(8, null);
  const acimaDoTeto = classificar(8, 3100);

  assert.equal(semPreco.pontuacao_qualidade, 8);
  assert.equal(semPreco.pontuacao_considerando_preco, null);
  assert.equal(semPreco.rank_qualitativo, "ouro");
  assert.equal(acimaDoTeto.pontuacao_qualidade, 8);
  assert.equal(acimaDoTeto.pontuacao_considerando_preco, null);
  assert.equal(acimaDoTeto.rank_qualitativo, "ouro");
});

test("não atribui faixa sem cobertura mínima ou nota em critério fundamental", () => {
  const notasIncompletas = {
    localizacao_entorno: { nota: null, confianca: "insuficiente" },
    conservacao_limpeza: { nota: null, confianca: "insuficiente" },
  };
  const semCobertura = classificar(8, 2250, notasIncompletas);
  const semFundamental = classificar(8, 2250, {
    infraestrutura_praticidade: { nota: null, confianca: "insuficiente" },
  });

  assert.equal(semCobertura.qualidade_classificavel, false);
  assert.equal(semCobertura.rank_qualitativo, null);
  assert.equal(semFundamental.qualidade_classificavel, false);
  assert.equal(semFundamental.rank_qualitativo, null);
});
