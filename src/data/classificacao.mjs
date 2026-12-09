
export const PESOS = {
  estrutura_conforto: 25,
  lazer_convivencia: 22,
  capacidade_distribuicao: 18,
  localizacao: 12,
  custo_beneficio: 10,
  confiabilidade_anuncio: 8,
  conservacao_estetica: 5,
};

export const RANKS = [
  "vermelho",
  "bronze",
  "prata",
  "ouro",
  "diamante",
  "colorido",
];

export const LIMITES = {
  prata: 6.4,
  ouro: 7.6,
  diamante: 8.8,
  coberturaMinima: 0.7,
};

function mediaPonderada(notas, pesos) {
  let soma = 0;
  let pesoUtilizado = 0;

  const pesoTotal = Object.values(pesos)
    .reduce((a, b) => a + b, 0);

  for (const [criterio, peso] of Object.entries(pesos)) {
    const nota = notas[criterio];

    if (nota == null) continue;

    soma += nota * peso;
    pesoUtilizado += peso;
  }

  return {
    nota: pesoUtilizado > 0
      ? soma / pesoUtilizado
      : null,

    cobertura: pesoUtilizado / pesoTotal,
  };
}

/*
  Caracteristicas complementares opcionais:

  churrasqueira: true | false | null
  wifi: true | false | null
  tv: true | false | null
  estacionamentoDoisCarros: true | false | null
  privacidadeCasal: true | false | null

  riscoEssencial:
    "nenhum" | "relevante" | "grave" | "desconhecido"

  historicoLimitadoSemAlertas:
    true apenas quando a confiabilidade baixa
    decorre da falta de histórico, sem outras
    evidências relevantes de problemas.
*/

function comodidadeNaLista(comodidades, padrao) {
  const presente = comodidades?.disponiveis?.some(({ nome }) => padrao.test(nome)) ?? false;
  const ausente = comodidades?.indisponiveis?.some(({ nome }) => padrao.test(nome)) ?? false;
  return presente === ausente ? null : presente;
}

export function extrasParaClassificacao(extras, amenities, comodidades) {
  const resultado = { ...extras };
  for (const [campo, valor] of Object.entries(amenities ?? {})) {
    if (typeof valor === "boolean") {
      resultado[campo] = typeof resultado[campo] === "boolean" && resultado[campo] !== valor ? null : valor;
    }
  }
  resultado.agua_quente ??= comodidadeNaLista(comodidades, /\bágua quente\b|\bhot water\b/i);
  const vagas = comodidades?.detalhes?.vagas_estacionamento;
  resultado.estacionamento = Number.isInteger(vagas) && vagas > 0
    ? true
    : comodidadeNaLista(comodidades, /\bestacionamento\b|\bparking\b/i);
  if (Number.isInteger(vagas) && vagas >= 2) {
    resultado.estacionamentoDoisCarros = resultado.estacionamentoDoisCarros === false ? null : true;
  }
  return resultado;
}

function estadoRequisito({ qualquerDe }, extras) {
  const valores = qualquerDe.map(campo => Object.hasOwn(extras, campo) ? extras[campo] : null);
  if (valores.includes(true)) return true;
  return valores.every(valor => valor === false) ? false : null;
}

export function validarRequisitosPorFaixa({ requisitosPorFaixa = {}, confirmarRequisitosParaFaixa }, caminho) {
  const faixas = RANKS.slice(1);
  if (!requisitosPorFaixa || typeof requisitosPorFaixa !== "object" || Array.isArray(requisitosPorFaixa)) {
    throw new Error(`requisitosPorFaixa deve ser um objeto em ${caminho}.`);
  }
  for (const [faixa, requisitos] of Object.entries(requisitosPorFaixa)) {
    if (!faixas.includes(faixa) || !Array.isArray(requisitos)) {
      throw new Error(`Faixa inválida ou sem lista de requisitos: ${faixa} em ${caminho}.`);
    }
    for (const requisito of requisitos) {
      if (typeof requisito?.rotulo !== "string" || !requisito.rotulo.trim()
          || !Array.isArray(requisito.qualquerDe) || !requisito.qualquerDe.length
          || requisito.qualquerDe.some(campo => typeof campo !== "string" || !/^[a-zA-Z][a-zA-Z0-9_]*$/.test(campo))
          || (requisito.motivo != null && typeof requisito.motivo !== "string")) {
        throw new Error(`Cada requisito de ${faixa} precisa de rotulo e qualquerDe com campos de comodidades em ${caminho}.`);
      }
    }
  }
  if (confirmarRequisitosParaFaixa != null && !faixas.slice(0, -1).includes(confirmarRequisitosParaFaixa)) {
    throw new Error(`confirmarRequisitosParaFaixa deve indicar uma faixa de bronze a diamante em ${caminho}.`);
  }
}

export function classificarImovel(avaliacao, extras = {}, {
  pesos = PESOS, hospedes, tetoTotal, requisitosPorFaixa = {}, confirmarRequisitosParaFaixa,
  nomesCriteriosAnteriores = {}, considerarRiscos = true,
}) {
  const motivos = [];
  const pendencias = [];
  const alertas = [];

  const notas = {};

  for (const criterio of Object.keys(pesos)) {
    const nota = avaliacao.criterios?.[criterio]?.nota;

    notas[criterio] =
      typeof nota === "number" &&
      Number.isFinite(nota) &&
      nota >= 0 &&
      nota <= 10
        ? nota
        : null;
  }

  const nomeCriterio = nome => nomesCriteriosAnteriores[nome] ?? nome;
  const fundamentais = ["estrutura_conforto", "lazer_convivencia", "capacidade_distribuicao"].map(nomeCriterio);
  const confiabilidadeId = nomeCriterio("confiabilidade_anuncio");
  const [estrutura, lazer, capacidade] = fundamentais.map(id => notas[id]);
  const confiabilidade = notas[confiabilidadeId];
  const temCustoBeneficio = Object.hasOwn(pesos, "custo_beneficio");
  const custoBeneficio = notas.custo_beneficio;

  const criteriosFundamentais = [
    estrutura,
    lazer,
    capacidade,
  ];

  const geral = mediaPonderada(notas, pesos);

  const {
    custo_beneficio: _,
    ...pesosQualidade
  } = pesos;

  const qualidade = mediaPonderada(
    notas,
    pesosQualidade
  );

  const S = geral.nota;
  const Q = qualidade.nota;

  const preco = avaliacao.preco_considerado ?? {};

  const total =
    typeof preco.total_brl === "number" &&
    Number.isFinite(preco.total_brl) &&
    preco.total_brl > 0
      ? preco.total_brl
      : null;

  const P = total == null ? null : total / hospedes;
  const tetoIndividual = tetoTotal / hospedes;

  const precoProvisorio =
    preco.provisorio !== false ||
    preco.origem === "coleta_original" ||
    preco.origem === "desconhecido" ||
    P == null;

  const elegibilidade =
    avaliacao.elegibilidade?.status;

  const excecaoHistorico =
    extras.historicoLimitadoSemAlertas === true;

  // 1. Exigência progressiva conforme o preço.

  const t = P == null
    ? 0
    : Math.max(0, Math.min(1, (P / tetoIndividual - 0.75) / 0.25));

  const minQualidadePrata = 6.5 + 1.5 * t;
  const minQualidadeOuro = 7.6 + 1.4 * t;

  // 2. Impedimentos críticos.

  if (elegibilidade === "inelegivel") {
    motivos.push("Imóvel inelegível para a viagem.");
  }

  if (total != null && total > tetoTotal && !precoProvisorio) {
    motivos.push("Preço confirmado acima do orçamento.");
  }

  if (estrutura != null && estrutura <= 4) {
    motivos.push("Estrutura e conforto insuficientes.");
  }

  if (capacidade != null && capacidade < 4.5) {
    motivos.push("Acomodação inadequada para o grupo.");
  }

  if (
    confiabilidade != null &&
    confiabilidade <= 4 &&
    !excecaoHistorico
  ) {
    motivos.push("Confiabilidade muito baixa.");
  }

  if (considerarRiscos && extras.riscoEssencial === "grave") {
    motivos.push("Risco grave em aspecto essencial.");
  }

  const impedimentoCritico = motivos.length > 0;

  // 3. Rank inicial pela pontuação ponderada.

  let rankBase = null;

  if (
    S != null &&
    geral.cobertura >= LIMITES.coberturaMinima &&
    qualidade.cobertura >= LIMITES.coberturaMinima
  ) {
    if (S < 5) rankBase = 0;
    else if (S < LIMITES.prata) rankBase = 1;
    else if (S < LIMITES.ouro) rankBase = 2;
    else if (S < LIMITES.diamante) rankBase = 3;
    else rankBase = 4;
  }

  let rank = rankBase;

  function limitarRank(maximo, motivo) {
    if (rank != null && rank > maximo) {
      rank = maximo;
      motivos.push(motivo);
    }
  }

  if (impedimentoCritico) rank = 0;

  // 4. Condições mínimas do Prata.

  if (rank != null && rank > 1) {
    const falhasPrata = [];

    const exigidos = temCustoBeneficio ? [...fundamentais, "custo_beneficio"] : fundamentais;
    for (const criterio of exigidos) {
      if (
        notas[criterio] == null ||
        notas[criterio] < 5.5
      ) {
        falhasPrata.push(criterio);
      }
    }

    if (
      !excecaoHistorico &&
      (confiabilidade == null || confiabilidade < 5.5)
    ) {
      falhasPrata.push(confiabilidadeId);
    }

    if (falhasPrata.length) {
      limitarRank(
        1,
        `Condições mínimas do Prata não atendidas: ${
          falhasPrata.join(", ")
        }.`
      );
    }

    if (Q == null || Q < minQualidadePrata) {
      limitarRank(
        1,
        "Qualidade insuficiente para o preço cobrado."
      );
    }
  }

  // 5. Comodidades e necessidades do grupo.

  const comodidades = { ...extras, estacionamento: extras.estacionamento ?? extras.estacionamento_gratuito };
  const confirmar = RANKS.indexOf(confirmarRequisitosParaFaixa);
  const incertos = [];
  for (const faixa of RANKS.slice(1, -1)) {
    const nivel = RANKS.indexOf(faixa);
    for (const requisito of requisitosPorFaixa[faixa] ?? []) {
      const estado = estadoRequisito(requisito, comodidades);
      if (estado === false) limitarRank(nivel - 1, requisito.motivo ?? `Sem o requisito: ${requisito.rotulo}.`);
      if (estado == null && nivel <= confirmar) incertos.push(requisito.rotulo);
    }
  }
  if (incertos.length) {
    const faixa = confirmarRequisitosParaFaixa;
    limitarRank(confirmar - 1, `Requisitos do ${faixa[0].toUpperCase()}${faixa.slice(1)} sem confirmação: ${incertos.join(", ")}.`);
  }

  if (considerarRiscos && extras.riscoEssencial === "relevante") {
    limitarRank(1, "Risco relevante ainda não resolvido.");
  }

  if (P == null) {
    limitarRank(1, "Preço desconhecido.");
  }

  if (total != null && total > tetoTotal && precoProvisorio) {
    limitarRank(1, "Possível preço acima do orçamento.");
  }

  // 6. Condições mínimas do Ouro.

  const atendeMinimo = (valores, minimo) =>
    valores.every(v => v != null && v >= minimo);

  const ouroValido =
    atendeMinimo(criteriosFundamentais, 7) &&
    (
      excecaoHistorico ||
      (confiabilidade != null && confiabilidade >= 6.5)
    ) &&
    (!temCustoBeneficio || (custoBeneficio != null && custoBeneficio >= 7)) &&
    Q != null &&
    Q >= minQualidadeOuro;

  if (!ouroValido) {
    limitarRank(2, "Não atende à exigência do Ouro.");
  }

  // 7. Condições excepcionais do Diamante.

  const confiancaFundamentalSuficiente = [
    ...fundamentais,
    ...(temCustoBeneficio ? ["custo_beneficio"] : []),
  ].every(criterio =>
    ["medio", "alto"].includes(
      avaliacao.criterios?.[criterio]?.confianca
    )
  );

  const diamanteValido =
    ouroValido &&
    atendeMinimo(criteriosFundamentais, 8) &&
    (
      excecaoHistorico ||
      (confiabilidade != null && confiabilidade >= 7)
    ) &&
    (!temCustoBeneficio || custoBeneficio >= 9) &&
    Q >= 8.5 &&
    confiancaFundamentalSuficiente;

  if (!diamanteValido) {
    limitarRank(
      3,
      "Não atende às condições excepcionais do Diamante."
    );
  }

  // 8. Detecção de ofertas extraordinárias.

  const ofertaAnomala =
    rank === 4 &&
    (requisitosPorFaixa.colorido ?? []).every(requisito => estadoRequisito(requisito, comodidades) === true) &&
    P != null &&
    (!temCustoBeneficio || custoBeneficio >= 9.5) &&
    (
      (P <= tetoIndividual / 3 && Q >= 9) ||
      (P <= tetoIndividual / 2 && Q >= 9.5)
    );

  if (ofertaAnomala) {
    alertas.push(
      "Oferta extraordinária: verificar manualmente " +
      "preço, taxas, datas e condições."
    );
  }

  if (excecaoHistorico) {
    pendencias.push("Anúncio com histórico limitado.");
  }

  if (elegibilidade !== "elegivel_na_captura") {
    pendencias.push("Confirmar condições de elegibilidade.");
  }

  if (precoProvisorio) {
    pendencias.push("Confirmar preço da estadia.");
  }

  if (rankBase == null) {
    pendencias.push("Cobertura insuficiente para classificação.");
  }

  if (geral.cobertura < 1) {
    pendencias.push("Existem critérios sem avaliação.");
  }

  const avaliacaoProvisoria = Object.values(
    avaliacao.criterios ?? {}
  ).some(c =>
    c.provisorio === true ||
    c.confianca === "baixo" ||
    c.confianca === "insuficiente"
  );

  const provisorio =
    precoProvisorio ||
    avaliacaoProvisoria ||
    pendencias.length > 0;

  const arredondar = n =>
    n == null ? null : Number(n.toFixed(2));

  return {
    algoritmo_version: "1.0.0",
    airbnb_id: avaliacao.airbnb_id,

    rank_base:
      rankBase == null ? null : RANKS[rankBase],

    rank:
      ofertaAnomala
        ? "colorido"
        : rank == null
          ? null
          : RANKS[rank],

    rank_qualitativo:
      rank == null ? null : RANKS[rank],

    pontuacao_geral: rank == null ? 0 : arredondar(S),
    qualidade_sem_preco: arredondar(Q),

    preco_por_pessoa: arredondar(P),
    qualidade_minima_prata: arredondar(minQualidadePrata),
    qualidade_minima_ouro: arredondar(minQualidadeOuro),

    cobertura: geral.cobertura,
    cobertura_qualidade: qualidade.cobertura,

    oferta_anomala: ofertaAnomala,
    provisorio,
    motivos,
    pendencias,
    alertas,
  };
}
