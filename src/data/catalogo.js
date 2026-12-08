import { PESOS, RANKS } from './classificacao.mjs';

const labels = {
  estrutura_conforto: 'Estrutura e conforto',
  lazer_convivencia: 'Lazer e convivência',
  capacidade_distribuicao: 'Capacidade e distribuição',
  localizacao: 'Localização',
  custo_beneficio: 'Custo-benefício',
  confiabilidade_anuncio: 'Confiabilidade do anúncio',
  conservacao_estetica: 'Conservação e estética',
};

export const criteria = Object.entries(PESOS).map(([id, weight]) => ({ id, label: labels[id], weight }));

export const tiers = [
  { id: 'vermelho', label: 'Vermelho' },
  { id: 'bronze', label: 'Bronze' },
  { id: 'prata', label: 'Prata' },
  { id: 'ouro', label: 'Ouro' },
  { id: 'diamante', label: 'Diamante' },
  { id: 'colorido', label: 'Colorido' },
  { id: 'sem-classificacao', label: 'Sem classificação' },
];

export const eligibilityLabels = {
  elegivel_na_captura: 'Elegível na captura',
  potencialmente_elegivel: 'Potencialmente elegível',
  inelegivel: 'Inelegível',
};

export const classificationOf = (listing) => listing.evaluation?.classification;
export const tierOf = (listing) => classificationOf(listing)?.rank ?? 'sem-classificacao';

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
    const query = { ...(index === 0 ? {} : { 'preco-acima': min }), ...(max == null ? {} : { 'preco-max': max }) };
    const description = index === 0 ? `Até ${brl(max)}` : `Acima de ${brl(min)}${max == null ? '' : ` até ${brl(max)}`}`;
    const start = min >= 1000 && max >= 1000 ? number(min / 1000) : labelAmount(min);
    const label = index === 0 ? `Até ${labelAmount(max)}` : max == null ? `Acima de ${labelAmount(min)}` : `${start}–${labelAmount(max)}`;
    return { label, count, query, description };
  });
  return buckets.at(-1).count ? buckets : buckets.slice(0, -1);
}

export function scoreBuckets(items, criterion) {
  return Array.from({ length: 5 }, (_, index) => {
    const min = index * 2;
    const max = min + 2;
    const count = items.filter(({ evaluation }) => {
      const score = evaluation?.scores[criterion];
      return Number.isFinite(score) && score >= min && (max === 10 ? score <= max : score < max);
    }).length;
    const query = { [`nota-${criterion}`]: min, ...(max === 10 ? {} : { [`abaixo-${criterion}`]: max }) };
    return { label: `${min}–${max}`, count, query };
  });
}

export function sortByClassification(left, right) {
  const a = classificationOf(left);
  const b = classificationOf(right);
  return RANKS.indexOf(b?.rank) - RANKS.indexOf(a?.rank)
    || (b?.pontuacao_geral ?? -1) - (a?.pontuacao_geral ?? -1)
    || (left.price ?? Infinity) - (right.price ?? Infinity);
}

export function readableCriterionNames(text) {
  return criteria.reduce((message, { id, label }) => message.replaceAll(id, label.toLocaleLowerCase('pt-BR')), text);
}
