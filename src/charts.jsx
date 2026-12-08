import { useState } from 'react';
import { BarChart3, MapPin } from 'lucide-react';
import { Link } from 'react-router';
import { brl, classificationOf, mean, number, priceBuckets } from './data/catalogo';
import { useTrip } from './data/viagens';

export function Histogram({ buckets, query = {}, label }) {
  const { catalogLink } = useTrip();
  const peak = Math.max(1, ...buckets.map(({ count }) => count));
  const step = Math.ceil(peak / 4);
  const ceiling = step * 4;
  return <div className="histogram" aria-label={label}>
    <div className="histogram-axis" aria-hidden="true">{[4, 3, 2, 1, 0].map((tick) => <span key={tick}>{tick * step}</span>)}</div>
    <div className="histogram-grid" style={{ '--columns': buckets.length }}>
      {buckets.map(({ label: name, description, count, query: bucketQuery }) => {
        const descriptionText = `${description ?? name}: ${count} ${count === 1 ? 'imóvel' : 'imóveis'}`;
        return <Link className="histogram-column" key={name} to={catalogLink({ ...query, ...bucketQuery })} aria-label={descriptionText} title={descriptionText}>
          <span className="histogram-bar-area">
            <span className="histogram-bar" style={{ '--ratio': `${count / ceiling * 100}%` }}>
              <span className="histogram-count">{count}</span>
            </span>
          </span>
          <span className="histogram-label">{name}</span>
        </Link>;
      })}
    </div>
  </div>;
}

export function PriceChart({ items, query }) {
  const { metadata } = useTrip();
  return <section className="surface chart-panel">
    <div className="chart-heading">
      <div><h3>Distribuição de preços</h3><p>Imóveis por faixa de valor total em reais</p></div>
      <span className="chart-icon"><BarChart3 size={17} aria-hidden="true" /></span>
    </div>
    {items.some(({ price }) => Number.isFinite(price))
      ? <Histogram buckets={priceBuckets(items, metadata.teto_total_brl)} query={query} label="Distribuição de preços da busca" />
      : <p className="muted">Nenhum preço registrado neste recorte.</p>}
  </section>;
}

export function CityChart({ items }) {
  const { catalogLink, cities } = useTrip();
  const [metric, setMetric] = useState('count');
  const stats = cities.map((city) => {
    const matches = items.filter((item) => item.city === city);
    return { city, count: matches.length, average: mean(matches.map(({ price }) => price)) };
  }).filter(({ count }) => count > 0);
  const peak = Math.max(1, ...stats.map((row) => row[metric] ?? 0));
  return <section className="surface chart-panel">
    <div className="chart-heading">
      <div><h3>Imóveis por cidade</h3><p>Compare volume e preço médio da busca</p></div>
      <span className="chart-icon"><MapPin size={17} aria-hidden="true" /></span>
    </div>
    {stats.length ? <><div className="segmented" role="group" aria-label="Métrica por cidade">
      <button type="button" aria-pressed={metric === 'count'} onClick={() => setMetric('count')}>Quantidade</button>
      <button type="button" aria-pressed={metric === 'average'} onClick={() => setMetric('average')}>Preço médio</button>
    </div>
    <div className="city-bars">
      {stats.map(({ city, count, average }) => <Link to={catalogLink({ cidade: city })} className="city-row" key={city}>
        <div><span>{city}</span><strong>{metric === 'count' ? count : brl(average)}</strong></div>
        <div className="city-track" aria-hidden="true"><span style={{ width: `${(metric === 'count' ? count : average ?? 0) / peak * 100}%` }} /></div>
      </Link>)}
    </div></> : <p className="muted">Nenhuma cidade identificada neste recorte.</p>}
  </section>;
}

export function PriceScoreChart({ items }) {
  const trip = useTrip();
  const [selected, setSelected] = useState(null);
  const points = items.filter((listing) => Number.isFinite(listing.price) && Number.isFinite(classificationOf(listing)?.pontuacao_geral));
  const maxPrice = Math.max(trip.metadata.teto_total_brl ?? 1, ...points.map(({ price }) => price));
  const active = points.find(({ id }) => id === selected);
  return <section className="surface chart-panel scatter-panel">
    <div className="chart-heading"><div><h3>Preço e pontuação geral</h3><p>{points.length} imóveis com preço da busca e pontuação da fórmula</p></div></div>
    {points.length === 0 ? <p className="muted">Nenhum imóvel com preço e pontuação neste recorte.</p> : <>
      <div className="scatter-wrap">
        <div className="scatter-y" aria-hidden="true">{[10, 8, 6, 4, 2, 0].map((value) => <span key={value}>{value}</span>)}</div>
        <div className="scatter-grid" aria-label="Pontuação geral por preço" onMouseLeave={() => setSelected(null)}>
          {points.map((listing) => {
            const score = classificationOf(listing).pontuacao_geral;
            const detail = `${listing.title}, ${brl(listing.price)}, nota ${number(score)} de 10`;
            return <Link
              key={listing.id}
              className="scatter-point"
              to={trip.path(`/imoveis/${listing.id}`)}
              title={detail}
              aria-label={detail}
              onMouseEnter={() => setSelected(listing.id)}
              onFocus={() => setSelected(listing.id)}
              onBlur={() => setSelected(null)}
              style={{ left: `${listing.price / maxPrice * 100}%`, bottom: `${score * 10}%` }}
            />;
          })}
        </div>
        <div className="scatter-x" aria-hidden="true">{[0, 1, 2, 3, 4].map((value) => <span key={value}>{brl(value * maxPrice / 4)}</span>)}</div>
      </div>
      <p className="scatter-caption">{active ? `${active.title} · ${brl(active.price)} · ${number(classificationOf(active).pontuacao_geral)}/10` : 'Passe o cursor ou use Tab para inspecionar um ponto. Selecione-o para abrir o imóvel.'}</p>
    </>}
  </section>;
}
