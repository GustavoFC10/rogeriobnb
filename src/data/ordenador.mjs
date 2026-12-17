import { costBenefitOf, tierOf } from './catalogo.js';

export function analysisStatus(item, metadata = {}) {
  const ceiling = metadata.teto_total_brl;
  const perPerson = item.evaluation?.classification?.preco_por_pessoa;
  if (ceiling > 0 && (item.price > ceiling ||
    (metadata.hospedes > 0 && perPerson > ceiling / metadata.hospedes))) return 'inelegivel';
  return item.evaluation?.eligibility;
}

export function orderedReviews(order, byId, metadata) {
  return order.flatMap((id, index) => {
    const item = byId.get(id);
    if (!item?.evaluation) return [];
    const status = analysisStatus(item, metadata);
    const score = costBenefitOf(item);
    return [{
      id, city: item.city, title: item.title, position: index + 1, status,
      score: status !== 'inelegivel' && Number.isFinite(score) ? score : null,
      lot: item.lot, tier: status === 'inelegivel' ? 'sem-classificacao' : tierOf(item),
    }];
  });
}

export function mean(values) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

export function concordance(scored) {
  let correct = 0;
  let pairs = 0;
  for (let i = 0; i < scored.length; i++) {
    for (let j = i + 1; j < scored.length; j++) {
      if (scored[i].score === scored[j].score) continue;
      pairs++;
      if (scored[i].score > scored[j].score) correct++;
    }
  }
  return { correct, pairs };
}

export function intervals(start, end, count) {
  const size = end - start + 1;
  const n = Math.min(count, size);
  const boundary = i => start + Math.floor(i * size / n);
  return Array.from({ length: n }, (_, i) => [boundary(i), boundary(i + 1) - 1]);
}


const eligibilityPoints = { elegivel_na_captura: 20, potencialmente_elegivel: 15, inelegivel: 0 };

export function lotColor(points) {
  if (points == null) return '#94a3a0';
  const stops = [[213, 47, 47], [255, 214, 37], [15, 151, 73]];
  const index = points < 50 ? 0 : 1;
  const fraction = Math.min(100, points) / 50 - index;
  const rgb = stops[index].map((v, i) => Math.round(v + fraction * (stops[index + 1][i] - v)));
  return 'rgb(' + rgb.join(', ') + ')';
}

export function lotMeans(rows, original = false) {
  const groups = new Map();
  for (const row of rows) {
    const key = original ? row.lot : Math.ceil(row.position / 5);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return Array.from(groups, ([key, values]) => {
    const scored = values.filter(r => Number.isFinite(r.score) && r.status !== 'inelegivel');
    const points = values.map(r => eligibilityPoints[r.status]);
    return {
      id: 'group-' + key, group: true, count: scored.length, total: values.length,
      points: points.every(Number.isFinite) ? points.reduce((a, b) => a + b, 0) : null,
      title: original ? 'Lote original ' + key.replace('lote_', '') : 'Lote simulado ' + key,
      position: mean((scored.length ? scored : values).map(r => r.position)),
      score: mean(scored.map(r => r.score)),
      first: values[0].position, last: values.at(-1).position,
    };
  }).sort((a, b) => a.position - b.position);
}
