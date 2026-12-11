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

export function mean(values) {
  const numbers = values.filter(Number.isFinite);
  return numbers.length ? numbers.reduce((sum, value) => sum + value, 0) / numbers.length : null;
}

export function quantile(values, percentile) {
  const ordered = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!ordered.length) return null;
  const index = (ordered.length - 1) * percentile;
  const lower = Math.floor(index);
  return ordered[lower] + (ordered[Math.ceil(index)] - ordered[lower]) * (index - lower);
}

export function priceBuckets(items, budget) {
  const step = Math.max(1, Math.ceil((budget ?? Math.max(0, ...items.map(({ price }) => price ?? 0))) / 500) * 100);
  const boundaries = [0, step, step * 2, step * 3, step * 4, step * 5];
  const labelAmount = (value) => value >= 1000 ? `${number(value / 1000)} mil` : number(value);
  const buckets = boundaries.map((min, index) => {
    const max = boundaries[index + 1];
    const count = items.filter(({ price }) => Number.isFinite(price) && (index === 0 || price > min) && (max == null || price <= max)).length;
    const description = index === 0 ? `Até ${brl(max)}` : `Acima de ${brl(min)}${max == null ? '' : ` até ${brl(max)}`}`;
    const start = min >= 1000 && max >= 1000 ? number(min / 1000) : labelAmount(min);
    const label = index === 0 ? `Até ${labelAmount(max)}` : max == null ? `Acima de ${labelAmount(min)}` : `${start}–${labelAmount(max)}`;
    return { label, count, description };
  });
  return buckets.at(-1).count ? buckets : buckets.slice(0, -1);
}

export function scoreBuckets(scores) {
  return Array.from({ length: 5 }, (_, index) => {
    const min = index * 2;
    const max = min + 2;
    const count = scores.filter(score => Number.isFinite(score) && score >= min && (max === 10 ? score <= max : score < max)).length;
    return { label: `${min}–${max}`, count };
  });
}

export function sortByCostBenefit(left, right) {
  return (costBenefitOf(right) ?? -1) - (costBenefitOf(left) ?? -1)
    || (absoluteScoreOf(right) ?? -1) - (absoluteScoreOf(left) ?? -1)
    || (left.price ?? Infinity) - (right.price ?? Infinity);
}

export function sortByClassification(left, right) {
  return RANKS.indexOf(tierOf(right)) - RANKS.indexOf(tierOf(left))
    || sortByCostBenefit(left, right);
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
