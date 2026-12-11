import { classificarImovel, extrasParaClassificacao } from './classificacao.mjs';

export const precisaRevisao = (criterio) => ['baixo', 'insuficiente'].includes(criterio?.confianca);

export const chaveAjustesDaSessao = (tripId, listingId) => `rogeriobnb:ajustes:${tripId}/${listingId}`;

export function lerAjustesDaSessao(chave) {
  try {
    return JSON.parse(sessionStorage.getItem(chave)) ?? {};
  } catch {
    return {};
  }
}

export function avaliacaoDaSessao(review, listing, parametros, ajustes) {
  if (!review || !ajustes || typeof ajustes !== 'object') return { review, listing };
  const criterios = { ...review.criterios };
  const scores = { ...listing.evaluation?.scores };
  let alterada = false;
  for (const [id, ajuste] of Object.entries(ajustes)) {
    if (!Object.hasOwn(criterios, id) || !precisaRevisao(criterios[id]) || !ajuste) continue;
    const { nota, confianca, observacao } = ajuste;
    const notaValida = confianca === 'insuficiente' ? nota === null
      : Number.isFinite(nota) && nota >= 0 && nota <= 10 && Number.isInteger(nota * 2);
    if (!notaValida || !['baixo', 'medio', 'alto', 'insuficiente'].includes(confianca)) continue;
    criterios[id] = { ...criterios[id], nota, confianca, provisorio: precisaRevisao(ajuste),
      ajusteDaSessao: typeof observacao === 'string' ? observacao : '' };
    scores[id] = nota;
    alterada = true;
  }
  if (!alterada) return { review, listing };
  const ajustada = { ...review, criterios };
  const extras = { ...extrasParaClassificacao(review.extras, listing.amenities), ...listing.evaluation?.extrasClassificacao };
  return {
    review: ajustada,
    listing: { ...listing, evaluation: { ...listing.evaluation,
      scores,
      classification: parametros ? classificarImovel(ajustada, extras, parametros) : listing.evaluation?.classification,
    } },
  };
}
