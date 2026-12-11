import assert from "node:assert/strict";
import test from "node:test";
import { calcularQualidade, classificarImovel, PESOS, validarRequisitosPorFaixa } from "./classificacao.mjs";
import { avaliacaoDaSessao } from "./ajustes-avaliacao.mjs";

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

test("expõe os termos da média com os mesmos pesos usados na classificação", () => {
  const review = avaliacao(8, 2250, {
    localizacao_entorno: { nota: null },
    conservacao_limpeza: { nota: 0 },
    custo_beneficio: { nota: 9 },
  });
  const pesos = { ...PESOS, custo_beneficio: 20 };
  const notas = Object.fromEntries(Object.entries(review.criterios).map(([id, item]) => [id, item.nota]));
  const media = calcularQualidade(notas, pesos);
  const resultado = classificarImovel(review, {}, { pesos, hospedes: 8, tetoTotal: 3000, ajustePreco });
  assert.equal(media.soma, 600);
  assert.equal(media.pesoUtilizado, 85);
  assert.equal(media.termos.localizacao_entorno.produto, null);
  assert.equal(media.termos.conservacao_limpeza.produto, 0);
  assert.equal(media.termos.custo_beneficio, undefined);
  assert.equal(media.cobertura, resultado.cobertura);
  assert.equal(Number(media.nota.toFixed(2)), resultado.pontuacao_qualidade);
});

test("preserva as notas da faixa Ferro", () => {
  const resultado = classificar(4, 2250);

  assert.equal(resultado.rank_base, "ferro");
  assert.equal(resultado.rank_qualitativo, "ferro");
  assert.equal(resultado.rank, "ferro");
  assert.equal(resultado.pontuacao_considerando_preco, 4);
});

test("limita a faixa por localização insuficiente em viagem à praia e recalcula com um ajuste da sessão", () => {
  const review = avaliacao(8, 2250, { localizacao_entorno: { nota: null, confianca: "insuficiente", provisorio: true } });
  const params = { hospedes: 8, tetoTotal: 3000, ajustePreco, limitarLocalizacaoInsuficiente: true };
  const initial = classificarImovel(review, {}, params);
  assert.equal(initial.rank, "bronze");
  assert.equal(initial.rank_qualitativo, "bronze");
  assert.equal(initial.pontuacao_considerando_preco, 8);
  assert.equal(initial.cobertura, .85);
  assert.equal(classificarImovel(review, {}, { ...params, limitarLocalizacaoInsuficiente: false }).rank, "ouro");
  assert.equal(classificarImovel({ ...review, elegibilidade: { status: "inelegivel" } }, {}, params).rank, null);

  const listing = { evaluation: { classification: initial } };
  const session = avaliacaoDaSessao(review, listing, params, {
    localizacao_entorno: { nota: 9, confianca: "alto", observacao: "Acesso a pé conferido." },
    acomodacao_descanso: { nota: 2, confianca: "alto" },
  });
  assert.equal(session.listing.evaluation.classification.rank, "ouro");
  assert.equal(session.listing.evaluation.classification.pontuacao_considerando_preco, 8.15);
  assert.equal(session.listing.evaluation.classification.cobertura, 1);
  assert.equal(session.listing.evaluation.classification.provisorio, false);
  assert.equal(session.listing.evaluation.scores.localizacao_entorno, 9);
  assert.equal(session.review.criterios.localizacao_entorno.ajusteDaSessao, "Acesso a pé conferido.");
  assert.equal(session.review.criterios.acomodacao_descanso.nota, 8);
  assert.equal(review.criterios.localizacao_entorno.nota, null);
});

test("atribui Estrelado à oferta extraordinária que já é Diamante", () => {
  const parametros = { hospedes: 8, tetoTotal: 3000, ajustePreco };
  const requisitos = [{ rotulo: "Piscina", qualquerDe: ["piscina"] }];
  const oferta = avaliacao(9.5, 1500);
  for (const faixa of ["porra e mijo", "colorido"]) {
    const requisitosPorFaixa = { [faixa]: requisitos };
    validarRequisitosPorFaixa({ requisitosPorFaixa }, faixa);

    const configuracao = { ...parametros, requisitosPorFaixa };
    const comPiscina = classificarImovel(oferta, { piscina: true }, configuracao);
    const semConfirmacao = classificarImovel(oferta, {}, configuracao);

    assert.equal(comPiscina.rank, "porra e mijo");
    assert.equal(comPiscina.rank_qualitativo, "diamante");
    assert.equal(comPiscina.pontuacao_considerando_preco, 10);
    assert.equal(comPiscina.oferta_anomala, true);
    assert.equal(semConfirmacao.rank, "diamante");
    assert.equal(semConfirmacao.oferta_anomala, false);
  }

  const comRisco = classificarImovel(oferta, { riscoEssencial: "grave" }, parametros);
  assert.equal(comRisco.oferta_anomala, true);
  assert.equal(comRisco.rank, "ferro");
  assert.equal(classificar(9.5, 1600).rank, "diamante");
});
