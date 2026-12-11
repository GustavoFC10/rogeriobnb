
export const PESOS = {
  infraestrutura_praticidade: 25,
  convivencia_lazer: 25,
  acomodacao_descanso: 20,
  localizacao_entorno: 15,
  conservacao_limpeza: 10,
  confiabilidade_hospedagem: 5,
};

export const RANKS = [
  "ferro",
  "bronze",
  "prata",
  "ouro",
  "diamante",
  "porra e mijo",
];

export function normalizarFaixa(faixa) {
  if (faixa === "vermelho") return "ferro";
  if (faixa === "colorido") return "porra e mijo";
  return faixa;
}

export const LIMITES = {
  prata: 6.4,
  ouro: 7.6,
  diamante: 8.8,
  coberturaMinima: 0.8,
};

const notaNumerica = (nota) => Number.isFinite(nota) && nota >= 0 && nota <= 10 ? nota : null;

export function calcularQualidade(notas, pesos = PESOS) {
  let soma = 0;
  let pesoUtilizado = 0;
  let pesoTotal = 0;
  const termos = {};

  for (const [criterio, peso] of Object.entries(pesos)) {
    if (criterio === "custo_beneficio") continue;
    const nota = notaNumerica(notas[criterio]);
    const produto = nota == null ? null : nota * peso;
    termos[criterio] = { nota, peso, produto };
    pesoTotal += peso;
    if (produto == null) continue;
    soma += produto;
    pesoUtilizado += peso;
  }

  return {
    nota: pesoUtilizado > 0 ? soma / pesoUtilizado : null,
    cobertura: pesoUtilizado / pesoTotal,
    soma,
    pesoUtilizado,
    termos,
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

export function validarRequisitosPorFaixa({
  requisitosPorFaixa = {}, confirmarRequisitosParaFaixa, classificador, ajustePreco,
}, caminho) {
  if (classificador) {
    if (!ajustePreco || typeof ajustePreco !== "object" || Array.isArray(ajustePreco)
        || !Number.isFinite(ajustePreco.r0) || ajustePreco.r0 < 0 || ajustePreco.r0 > 1
        || !Number.isFinite(ajustePreco.k) || ajustePreco.k < 0) {
      throw new Error(`ajustePreco deve conter r0 entre 0 e 1 e k não negativo em ${caminho}.`);
    }
  }
  const faixas = RANKS.slice(1);
  if (!requisitosPorFaixa || typeof requisitosPorFaixa !== "object" || Array.isArray(requisitosPorFaixa)) {
    throw new Error(`requisitosPorFaixa deve ser um objeto em ${caminho}.`);
  }
  for (const [faixa, requisitos] of Object.entries(requisitosPorFaixa)) {
    if (!faixas.includes(normalizarFaixa(faixa)) || !Array.isArray(requisitos)) {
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

export function parametrosClassificacao(viagem, { hospedes, teto_total_brl: tetoTotal }) {
  if (!viagem.classificador || !(hospedes > 0 && tetoTotal > 0)) return null;
  return {
    pesos: viagem.pesos, hospedes, tetoTotal, ajustePreco: viagem.ajustePreco,
    requisitosPorFaixa: viagem.requisitosPorFaixa,
    confirmarRequisitosParaFaixa: viagem.confirmarRequisitosParaFaixa,
    nomesCriteriosAnteriores: viagem.nomesCriteriosAnteriores,
    considerarRiscos: viagem.considerarRiscos,
    limitarLocalizacaoInsuficiente: viagem.limitarLocalizacaoInsuficiente,
  };
}

export function classificarImovel(avaliacao, extras = {}, {
  pesos = PESOS, hospedes, tetoTotal, ajustePreco, requisitosPorFaixa = {}, confirmarRequisitosParaFaixa,
  nomesCriteriosAnteriores = {}, considerarRiscos = true, limitarLocalizacaoInsuficiente = false,
}) {
  if (!Number.isFinite(ajustePreco?.r0) || ajustePreco.r0 < 0 || ajustePreco.r0 > 1
      || !Number.isFinite(ajustePreco?.k) || ajustePreco.k < 0) {
    throw new Error("ajustePreco deve conter r0 entre 0 e 1 e k não negativo.");
  }
  if (!Number.isFinite(tetoTotal) || tetoTotal <= 0) {
    throw new Error("tetoTotal deve ser um valor positivo para calcular a pontuação considerando preço.");
  }

  const motivos = [];
  const pendencias = [];
  const alertas = [];
  const notas = {};

  for (const criterio of Object.keys(pesos)) {
    notas[criterio] = notaNumerica(avaliacao.criterios?.[criterio]?.nota);
  }

  const aliasesCriterios = {
    estrutura_conforto: "infraestrutura_praticidade",
    lazer_convivencia: "convivencia_lazer",
    capacidade_distribuicao: "acomodacao_descanso",
    localizacao: "localizacao_entorno",
    confiabilidade_anuncio: "confiabilidade_hospedagem",
    conservacao_estetica: "conservacao_limpeza",
  };
  const nomeCriterio = nome => nomesCriteriosAnteriores[nome]
    ?? (Object.hasOwn(pesos, nome) ? nome : aliasesCriterios[nome] ?? nome);
  const fundamentais = ["estrutura_conforto", "lazer_convivencia", "capacidade_distribuicao"].map(nomeCriterio);
  const confiabilidadeId = nomeCriterio("confiabilidade_anuncio");
  const [estrutura, lazer, capacidade] = fundamentais.map(id => notas[id]);
  const confiabilidade = notas[confiabilidadeId];
  const qualidade = calcularQualidade(notas, pesos);
  const Q = qualidade.nota;
  const preco = avaliacao.preco_considerado ?? {};
  const total =
    typeof preco.total_brl === "number" &&
    Number.isFinite(preco.total_brl) &&
    preco.total_brl > 0
      ? preco.total_brl
      : null;
  const P = total == null || !Number.isFinite(hospedes) || hospedes <= 0
    ? null
    : total / hospedes;
  const tetoIndividual = Number.isFinite(tetoTotal) && Number.isFinite(hospedes) && hospedes > 0
    ? tetoTotal / hospedes
    : null;
  const precoProvisorio =
    preco.provisorio !== false ||
    preco.origem === "coleta_original" ||
    preco.origem === "desconhecido" ||
    total == null;
  const elegibilidade = avaliacao.elegibilidade?.status;
  const excecaoHistorico = extras.historicoLimitadoSemAlertas === true;
  const criteriosFundamentais = [estrutura, lazer, capacidade];
  const coberturaSuficiente = qualidade.cobertura >= LIMITES.coberturaMinima;
  const fundamentaisConhecidos = criteriosFundamentais.every(nota => nota != null);
  const classificavel = Q != null && coberturaSuficiente && fundamentaisConhecidos;
  const rankPorNota = nota => {
    if (!classificavel || nota == null) return null;
    if (nota < 5) return 0;
    if (nota < LIMITES.prata) return 1;
    if (nota < LIMITES.ouro) return 2;
    if (nota < LIMITES.diamante) return 3;
    return 4;
  };
  const rankBase = rankPorNota(Q);
  let rankQualitativo = rankBase;
  let rank = null;
  const motivosRestricao = [];
  const limitarRank = (indice, maximo, motivo) => {
    if (indice != null && indice > maximo) {
        motivosRestricao.push(motivo);
        return maximo;
    }
    return indice;
  };
  const atendeMinimo = (valores, minimo) => valores.every(v => v != null && v >= minimo);

  if (elegibilidade === "inelegivel") {
    motivos.push("Imóvel inelegível para a viagem.");
  }

  const precoAcimaTeto = total != null && total > tetoTotal;
  if (precoAcimaTeto && !precoProvisorio) {
    motivos.push("Preço confirmado acima do orçamento.");
  }
  if (estrutura != null && estrutura <= 4) {
    motivos.push("Estrutura e conforto insuficientes.");
  }
  if (capacidade != null && capacidade < 4.5) {
    motivos.push("Acomodação inadequada para o grupo.");
  }
  if (confiabilidade != null && confiabilidade <= 4 && !excecaoHistorico) {
    motivos.push("Confiabilidade muito baixa.");
  }
  if (considerarRiscos && extras.riscoEssencial === "grave") {
    motivos.push("Risco grave em aspecto essencial.");
  }
  const impedimentoQualidade =
    (estrutura != null && estrutura <= 4) ||
    (capacidade != null && capacidade < 4.5) ||
    (confiabilidade != null && confiabilidade <= 4 && !excecaoHistorico) ||
    (considerarRiscos && extras.riscoEssencial === "grave");
  if (!fundamentaisConhecidos) {
    pendencias.push("Falta avaliação em acomodação, infraestrutura ou convivência.");
  }
  if (!coberturaSuficiente) {
    pendencias.push("Cobertura ponderada inferior a 80%.");
  }

  const precoInvalido = elegibilidade === "inelegivel" || (precoAcimaTeto && !precoProvisorio);
  const ajustePrecoAplicado = total != null && !precoInvalido
    ? ajustePreco.k * (ajustePreco.r0 - total / tetoTotal)
    : null;
  const V = ajustePrecoAplicado == null || Q == null
    ? null
    : Math.max(0, Math.min(10, Q + ajustePrecoAplicado));
  rank = rankPorNota(V);

  if (impedimentoQualidade) {
    rankQualitativo = rankQualitativo == null ? null : 0;
    rank = rank == null ? null : 0;
  }

  const categoriasPrata = [...fundamentais, ...(!excecaoHistorico ? [confiabilidadeId] : [])];
  const falhasPrata = categoriasPrata.filter(criterio => notas[criterio] == null || notas[criterio] < 5.5);
  if (falhasPrata.length) {
    const motivo = `Condições mínimas do Prata não atendidas: ${falhasPrata.join(", ")}.`;
    rankQualitativo = limitarRank(rankQualitativo, 1, motivo);
    rank = limitarRank(rank, 1, motivo);
  }

  const ouroValido =
    atendeMinimo(criteriosFundamentais, 7) &&
    (excecaoHistorico || (confiabilidade != null && confiabilidade >= 6.5));
  if (!ouroValido) {
    rankQualitativo = limitarRank(rankQualitativo, 2, "Não atende aos requisitos de qualidade do Ouro.");
    rank = limitarRank(rank, 2, "Não atende aos requisitos de qualidade do Ouro.");
  }

  const confiancaFundamentalSuficiente = fundamentais.every(criterio =>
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
    confiancaFundamentalSuficiente;
  if (!diamanteValido) {
    rankQualitativo = limitarRank(rankQualitativo, 3, "Não atende às condições de qualidade do Diamante.");
    rank = limitarRank(rank, 3, "Não atende às condições de qualidade do Diamante.");
  }

  const comodidades = { ...extras, estacionamento: extras.estacionamento ?? extras.estacionamento_gratuito };
  const confirmar = RANKS.indexOf(confirmarRequisitosParaFaixa);
  const incertos = [];
  for (const faixa of RANKS.slice(1, -1)) {
    const nivel = RANKS.indexOf(faixa);
    for (const requisito of requisitosPorFaixa[faixa] ?? []) {
      const estado = estadoRequisito(requisito, comodidades);
      const motivo = requisito.motivo ?? `Sem o requisito: ${requisito.rotulo}.`;
      if (estado === false) {
        rankQualitativo = limitarRank(rankQualitativo, nivel - 1, motivo);
        rank = limitarRank(rank, nivel - 1, motivo);
      }
      if (estado == null && nivel <= confirmar) incertos.push(requisito.rotulo);
    }
  }
  if (incertos.length) {
    const faixa = confirmarRequisitosParaFaixa;
    const motivo = `Requisitos do ${faixa[0].toUpperCase()}${faixa.slice(1)} sem confirmação: ${incertos.join(", ")}.`;
    rankQualitativo = limitarRank(rankQualitativo, confirmar - 1, motivo);
    rank = limitarRank(rank, confirmar - 1, motivo);
  }
  if (considerarRiscos && extras.riscoEssencial === "relevante") {
    rankQualitativo = limitarRank(rankQualitativo, 1, "Risco relevante ainda não resolvido.");
    rank = limitarRank(rank, 1, "Risco relevante ainda não resolvido.");
  }
  if (limitarLocalizacaoInsuficiente && avaliacao.criterios?.[nomeCriterio("localizacao")]?.confianca === "insuficiente") {
    const motivo = "A localização precisa de confirmação para a viagem à praia. Faixa máxima Bronze.";
    const bronze = RANKS.indexOf("bronze");
    rankQualitativo = limitarRank(rankQualitativo, bronze, motivo);
    rank = limitarRank(rank, bronze, motivo);
    pendencias.push("Confirmar a localização e o acesso à praia.");
  }

  const requisitosEstrelado = [
    ...(requisitosPorFaixa.estrelado ?? []),
    ...(requisitosPorFaixa.colorido ?? []),
  ];
  const requisitosEstreladoAtendidos = requisitosEstrelado.every(requisito => estadoRequisito(requisito, comodidades) === true);
  const ofertaAnomala = total != null && requisitosEstreladoAtendidos && Q != null
    && ((total <= tetoTotal / 3 && Q >= 9) || (total <= tetoTotal / 2 && Q >= 9.5));
  if (ofertaAnomala) {
    alertas.push("Oferta extraordinária: verificar manualmente preço, taxas, datas e condições.");
    if (rank === RANKS.indexOf("diamante")) rank = RANKS.indexOf("porra e mijo");
  }
  if (precoAcimaTeto && precoProvisorio) {
    alertas.push("Preço preliminar acima do teto da viagem.");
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
  if (!classificavel) {
    pendencias.push("Pontuação não apta à classificação: cobertura inferior a 80% ou notas fundamentais ausentes.");
  }
  if (qualidade.cobertura < 1) {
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
  const arredondar = n => n == null ? null : Number(n.toFixed(2));

  return {
    algoritmo_version: "2.0.0",
    airbnb_id: avaliacao.airbnb_id,
    rank_base: rankBase == null ? null : RANKS[rankBase],
    rank: rank == null ? null : RANKS[rank],
    rank_qualitativo: rankQualitativo == null ? null : RANKS[rankQualitativo],
    pontuacao_geral: arredondar(V),
    pontuacao_considerando_preco: arredondar(V),
    pontuacao_qualidade: arredondar(Q),
    qualidade_sem_preco: arredondar(Q),
    preco_por_pessoa: arredondar(P),
    ajuste_preco_aplicado: arredondar(ajustePrecoAplicado),
    cobertura: qualidade.cobertura,
    cobertura_qualidade: qualidade.cobertura,
    qualidade_classificavel: classificavel,
    oferta_anomala: ofertaAnomala,
    provisorio,
    motivos: [...new Set([...motivos, ...motivosRestricao])],
    pendencias,
    alertas,
  };
}
