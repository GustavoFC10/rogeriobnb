import { LIMITES, normalizarFaixa, PESOS, RANKS } from './classificacao.mjs';

const labels = {
  estrutura_conforto: 'Estrutura e conforto',
  lazer_convivencia: 'Lazer e convivência',
  capacidade_distribuicao: 'Capacidade e distribuição',
  localizacao: 'Localização',
  custo_beneficio: 'Custo-benefício',
  confiabilidade_anuncio: 'Confiabilidade do anúncio',
  conservacao_estetica: 'Conservação e estética',
  localizacao_entorno: 'Localização e entorno',
  acomodacao_descanso: 'Acomodação e descanso',
  infraestrutura_praticidade: 'Infraestrutura e praticidade',
  convivencia_lazer: 'Convivência e lazer',
  conservacao_limpeza: 'Conservação e limpeza',
  confiabilidade_hospedagem: 'Confiabilidade da hospedagem',
};

export function criteriaByWeight(weights = {}) {
  const entries = Object.entries(Object.keys(weights).length ? weights : PESOS)
    .filter(([id]) => id !== 'custo_beneficio');
  const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
  return entries.map(([id, weight]) => ({
    id,
    label: labels[id] ?? id,
    weight: total ? Math.round(weight / total * 10000) / 100 : 0,
  })).sort((a, b) => b.weight - a.weight);
}

export function scoreTier(note) {
  if (!Number.isFinite(note)) return 'sem-classificacao';
  if (note < 5) return 'ferro';
  if (note < 7) return 'bronze';
  if (note < 8) return 'prata';
  if (note < 9) return 'ouro';
  return note < 10 ? 'diamante' : 'estrelado';
}

export const eligibilityLabels = {
  elegivel_na_captura: 'Elegível na captura',
  potencialmente_elegivel: 'Potencialmente elegível',
  inelegivel: 'Inelegível',
};

export const confidenceLabels = {
  baixo: 'Baixa', medio: 'Média', alto: 'Alta', insuficiente: 'Insuficiente',
};

export function classificationOf(listing) {
  const classification = listing.evaluation?.classification;
  return classification && (
    Object.hasOwn(classification, 'pontuacao_considerando_preco')
    || Object.hasOwn(classification, 'custo_beneficio_calculado')
  ) ? classification : null;
}

export const costBenefitOf = (listing) => {
  const classification = classificationOf(listing);
  return classification?.pontuacao_considerando_preco ?? classification?.custo_beneficio_calculado ?? null;
};
export const tierOf = (listing) => normalizarFaixa(classificationOf(listing)?.rank) ?? 'sem-classificacao';
export const qualityTierOf = (listing) => normalizarFaixa(classificationOf(listing)?.rank_qualitativo) ?? 'sem-classificacao';

export function absoluteScoreOf(listing) {
  const classification = listing.evaluation?.classification;
  if (Number.isFinite(classification?.pontuacao_qualidade)) return classification.pontuacao_qualidade;
  if (classification && Object.hasOwn(classification, 'pontuacao_absoluta')) return classification.pontuacao_absoluta;
  if (!Number.isFinite(classification?.qualidade_sem_preco)) return null;
  return classification.cobertura_qualidade >= LIMITES.coberturaMinima ? classification.qualidade_sem_preco : 0;
}

export const finalScoreTierOf = (listing) => Number.isFinite(costBenefitOf(listing)) ? tierOf(listing) : 'sem-classificacao';
export const qualityScoreTierOf = (listing) => Number.isFinite(absoluteScoreOf(listing)) ? qualityTierOf(listing) : 'sem-classificacao';

const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const preciseMoney = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const numeric = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });

export const brl = (value) => value == null ? '—' : money.format(value);
export const brlExact = (value) => value == null ? '—' : preciseMoney.format(value);
export const number = (value) => value == null ? '—' : numeric.format(value);
export function airbnbLink(id, metadata) {
  const query = new URLSearchParams();
  if (metadata.hospedes) query.set('adults', metadata.hospedes);
  if (metadata.checkin) query.set('check_in', metadata.checkin);
  if (metadata.checkout) query.set('check_out', metadata.checkout);
  return `https://www.airbnb.com.br/rooms/${id}${query.size ? `?${query}` : ''}`;
}

export function quantile(values, percentile) {
  const ordered = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!ordered.length) return null;
  const index = (ordered.length - 1) * percentile;
  const lower = Math.floor(index);
  return ordered[lower] + (ordered[Math.ceil(index)] - ordered[lower]) * (index - lower);
}

export const savingsThreshold = 0.25;

// Uma única referência para toda a viagem, independente dos filtros e da paginação.
export function tripBadgeLimits(settings) {
  const reference = settings?.tetoTotal * settings?.ajustePreco?.r0;
  return {
    reference: Number.isFinite(reference) && reference > 0 ? Math.round(reference * 100) / 100 : null,
  };
}

export function isEconomical({ price, badgeLimits }) {
  const reference = badgeLimits?.reference;
  return Number.isFinite(reference) && Number.isFinite(price) && price > 0
    && Math.round(price * 100) <= Math.round(reference * 100) * (1 - savingsThreshold);
}

function compareFinalScores(left, right) {
  return (costBenefitOf(right) ?? -1) - (costBenefitOf(left) ?? -1);
}

export function sortByCostBenefit(left, right) {
  return compareFinalScores(left, right)
    || (absoluteScoreOf(right) ?? -1) - (absoluteScoreOf(left) ?? -1)
    || (left.price ?? Infinity) - (right.price ?? Infinity);
}

function compareRanks(left, right) {
  return RANKS.indexOf(tierOf(right)) - RANKS.indexOf(tierOf(left));
}

export function sortByClassification(left, right) {
  return compareRanks(left, right) || sortByCostBenefit(left, right);
}

export function sortByDefault(left, right, favoriteProfiles, likeCounts) {
  return (favoriteProfiles[right.id]?.length ?? 0) - (favoriteProfiles[left.id]?.length ?? 0)
    || compareRanks(left, right)
    || (likeCounts[right.id] ?? 0) - (likeCounts[left.id] ?? 0)
    || compareFinalScores(left, right);
}

export function readableCriterionNames(text) {
  return text.replace(/\b[a-z]+(?:_[a-z]+)*\b/g, id => Object.hasOwn(labels, id) ? labels[id].toLocaleLowerCase('pt-BR') : id);
}

export function readableClassificationReason(text) {
  return readableCriterionNames(text)
    .replace(/^Condições mínimas do Prata não atendidas:/, 'Notas mínimas abaixo do exigido em:')
    .replace(/^Requisitos do (?:Bronze|Prata|Ouro|Diamante|Estrelado) sem confirmação:/, 'Requisitos da viagem sem confirmação:')
    .replace('Não atende aos requisitos de qualidade do Ouro.', 'Infraestrutura, convivência, acomodação ou confiabilidade abaixo dos mínimos exigidos.')
    .replace('Não atende às condições de qualidade do Diamante.', 'Os critérios fundamentais ou a confiabilidade têm nota ou confiança abaixo do exigido.')
    .replace('Não atende à exigência do Ouro.', 'As notas por critério ou a qualidade pelo preço ficaram abaixo dos mínimos exigidos.')
    .replace('Não atende às condições excepcionais do Diamante.', 'As notas ou o nível de confiança ficaram abaixo dos mínimos exigidos.')
    .replace(' Faixa máxima Bronze.', '')
    .replace('Pontuação não apta à classificação: cobertura inferior a 80% ou notas fundamentais ausentes.', 'Cobertura inferior a 80% ou falta de notas em critérios fundamentais.');
}
