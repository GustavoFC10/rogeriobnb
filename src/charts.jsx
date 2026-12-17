import { useMemo, useState } from 'react';
import { MapPin, Wallet } from 'lucide-react';
import { Link } from 'react-router';
import ChartScopeFilters, { useChartScope } from './ChartScopeFilters';
import { searchMunicipalities, unknownCity, unknownCityLabel } from './data/analise';
import { absoluteScoreOf, brl, classificationOf, costBenefitOf, number, tierOf } from './data/catalogo';
import { RANKS } from './data/classificacao.mjs';
import { useTrip } from './data/viagens';

const percent = (count, total) => total ? count / total * 100 : 0;
const tierLabel = (tier) => tier === 'sem-classificacao' ? 'Sem classificação' : tier[0].toUpperCase() + tier.slice(1);

export function CityChart({ city }) {
  const { path, listings, metadata } = useTrip();
  const counts = new Map(searchMunicipalities(metadata.buscas).map((name) => [name, 0]));
  let unidentified = 0;
  for (const listing of listings) {
    if (listing.city) counts.set(listing.city, (counts.get(listing.city) ?? 0) + 1);
    else unidentified++;
  }
  const rows = [...counts].sort(([cityA, countA], [cityB, countB]) => countB - countA || cityA.localeCompare(cityB, 'pt-BR'));
  const peak = Math.max(1, ...counts.values());
  const filterLink = (name) => `${path('/dados')}?${new URLSearchParams({ cidade: name })}`;
  return <section className="surface chart-panel city-chart" aria-labelledby="city-chart-title">
    <div className="chart-heading">
      <div><h3 id="city-chart-title">Imóveis por cidade</h3><p>Inclui cidades consultadas com zero imóveis identificados.</p></div>
      <span className="chart-icon"><MapPin size={17} aria-hidden="true" /></span>
    </div>
    {rows.length ? <ul className="city-bars" role="list">{rows.map(([name, count]) => {
      const label = <div><span>{name}</span><strong>{number(count)}</strong></div>;
      return <li key={name}>
        {count > 0 ? <Link className="city-row" to={filterLink(name)} aria-current={city === name ? 'true' : undefined}>
          {label}
          <div className="city-track" aria-hidden="true"><span style={{ width: `${percent(count, peak)}%` }} /></div>
        </Link> : <div className="city-row city-row-empty">{label}</div>}
      </li>;
    })}</ul> : <p className="muted">Nenhum município registrado nesta viagem.</p>}
    {unidentified > 0 && <Link className="city-row city-chart-unidentified" to={filterLink(unknownCity)}
      aria-current={city === unknownCity ? 'true' : undefined}>
      <div><span>{unknownCityLabel}</span><strong>{number(unidentified)}</strong></div>
    </Link>}
  </section>;
}

export function BudgetChart({ items }) {
  const { metadata } = useTrip();
  const budget = metadata.teto_total_brl;
  const known = items.filter((item) => Number.isFinite(item.price));
  const within = known.filter((item) => item.price <= budget).length;
  const groups = [
    { label: 'Dentro do orçamento', count: within, tone: 'within' },
    { label: 'Inelegíveis acima do teto', count: known.length - within, tone: 'above' },
    { label: 'Sem preço registrado', count: items.length - known.length, tone: 'unknown' },
  ];
  return <section className="surface chart-panel" aria-labelledby="budget-chart-title">
    <div className="chart-heading">
      <div><h3 id="budget-chart-title">Orçamento da viagem</h3>{budget > 0 && <p>Teto de {brl(budget)} para a estadia.</p>}</div>
      <span className="chart-icon"><Wallet size={17} aria-hidden="true" /></span>
    </div>
    {!(budget > 0) ? <p className="muted">Defina um teto para comparar os preços desta viagem.</p> : items.length ? <>
      <div className="budget-track" aria-hidden="true">{groups.map(({ tone, count }) => count > 0 &&
        <span key={tone} data-tone={tone} style={{ width: `${percent(count, items.length)}%` }} />)}</div>
      <ul className="budget-legend" role="list">{groups.map(({ label, count, tone }) => {
        const share = Number(percent(count, items.length).toFixed(1));
        return <li key={tone} data-tone={tone}>
          <span><i aria-hidden="true" />{label}</span>
          <strong>{number(count)} <small>{count > 0 && share === 0 ? '< 0,1' : number(share)}%</small></strong>
        </li>;
      })}</ul>
    </> : <p className="muted">Nenhum imóvel neste recorte.</p>}
  </section>;
}

export function RankChart({ initialCity, listings }) {
  const { items, scope, setScope } = useChartScope(listings, initialCity);
  const counts = new Map(RANKS.map((rank) => [rank, 0]));
  let classified = 0;
  let provisional = 0;
  for (const listing of items) {
    const rank = tierOf(listing);
    if (classificationOf(listing)?.provisorio) provisional++;
    if (!counts.has(rank)) continue;
    counts.set(rank, counts.get(rank) + 1);
    classified++;
  }
  return <section className="surface chart-panel" aria-labelledby="rank-chart-title">
    <div className="chart-heading"><div>
      <h3 id="rank-chart-title">Distribuição por faixa</h3>
      <p role="status">{number(classified)} com faixa · {number(items.length - classified)} sem classificação</p>
    </div></div>
    <ChartScopeFilters scope={scope} onChange={setScope} />
    <ul className="tier-bars" role="list">
      {RANKS.map((rank) => {
        const count = counts.get(rank);
        return <li key={rank} className={`tier-row tier-${rank}`}>
          <span className="tier-chart-label"><i aria-hidden="true" />{tierLabel(rank)}</span>
          <span className="tier-track" aria-hidden="true"><span style={{ width: `${percent(count, classified)}%` }} /></span>
          <strong>{number(count)}</strong>
        </li>;
      })}
    </ul>
    {provisional > 0 && <p className="analysis-chart-note">{number(provisional)} avaliações com resultado provisório no recorte.</p>}
  </section>;
}

export function CoverageChart({ items, evaluated, scored, hasClassification }) {
  const publishedCaptures = items.filter(({ hasScreenshot }) => hasScreenshot).length;
  const stages = [
    { label: 'Anúncios no recorte', count: items.length },
    { label: 'Com captura publicada', count: publishedCaptures },
    { label: 'Com parecer', count: evaluated },
    ...(hasClassification ? [{ label: 'Com Nota Final', count: scored }] : []),
  ];
  return <section className="surface chart-panel" aria-labelledby="coverage-chart-title">
    <div className="chart-heading"><div>
      <h3 id="coverage-chart-title">Andamento da pesquisa</h3>
      <p>Cada indicador usa o total de anúncios do recorte como base.</p>
    </div></div>
    <ul className="coverage-bars" role="list">{stages.map(({ label, count }) => <li key={label}>
      <div><span>{label}</span><strong>{number(count)} <small>{number(Math.round(percent(count, items.length)))}%</small></strong></div>
      <div className="city-track" aria-hidden="true"><span style={{ width: `${percent(count, items.length)}%` }} /></div>
    </li>)}</ul>
  </section>;
}

export function PriceScoreChart({ initialCity, listings }) {
  const { path, metadata, coverUrl } = useTrip();
  const [selected, setSelected] = useState(null);
  const budget = metadata.teto_total_brl;
  const plottable = useMemo(() => listings.filter((listing) =>
    Number.isFinite(listing.price) && Number.isFinite(costBenefitOf(listing)) && Number.isFinite(absoluteScoreOf(listing))), [listings]);
  const { items, scope, setScope } = useChartScope(plottable, initialCity);
  const points = useMemo(() => items.map((listing) => ({
    listing, quality: absoluteScoreOf(listing), tier: tierOf(listing),
  })), [items]);
  const presentTiers = new Set(points.map(({ tier }) => tier));
  // Reduz o diâmetro conforme a densidade sem perder os pontos em recortes grandes.
  const pointSize = 4 + 12 / (1 + Math.sqrt(points.length / 10));
  const maxPrice = Math.max(budget ?? 1, 1, ...points.map(({ listing }) => listing.price));
  const active = points.find(({ listing }) => listing.id === selected);
  return <section className="surface chart-panel scatter-panel" aria-labelledby="price-quality-title">
    <div className="chart-heading"><div>
      <h3 id="price-quality-title">Preço e Qualidade</h3>
      <p role="status">{number(points.length)} {points.length === 1 ? 'imóvel' : 'imóveis'} com preço da busca e nota de Qualidade.</p>
    </div></div>
    <ChartScopeFilters scope={scope} onChange={(next) => { setScope(next); setSelected(null); }} />
    {points.length === 0 ? <p className="muted">Nenhum imóvel com os dois dados neste recorte.</p> : <>
      <div className="scatter-wrap">
        <div className="scatter-y" aria-hidden="true">{[10, 8, 6, 4, 2, 0].map((value) => <span key={value}>{value}</span>)}</div>
        <div className="scatter-grid" role="group" aria-label="Qualidade de 0 a 10 por preço total da estadia"
          onMouseLeave={() => setSelected(null)} style={{ '--point-size': `${pointSize}px` }}>
          {budget > 0 && <span className="scatter-budget" aria-hidden="true" style={{ left: `${percent(budget, maxPrice)}%` }} />}
          {points.map(({ listing, quality, tier }) => {
            const detail = `${listing.title}, ${brl(listing.price)}, qualidade ${number(quality)} de 10, ${tierLabel(tier)}`;
            return <Link key={listing.id} className={`scatter-point tier-${tier}`} to={path(`/imoveis/${listing.id}`)}
              aria-label={detail} onMouseLeave={() => setSelected(null)} onMouseEnter={() => setSelected(listing.id)} onFocus={() => setSelected(listing.id)}
              onBlur={() => setSelected(null)} style={{ left: `${percent(listing.price, maxPrice)}%`, bottom: `${quality * 10}%` }} />;
          })}
          {active && <div className="scatter-preview" aria-hidden="true" style={{
            [active.listing.price <= maxPrice / 2 ? 'left' : 'right']:
              'calc(' + percent(Math.min(active.listing.price, maxPrice - active.listing.price), maxPrice) + '% + 12px)',
            top: (100 - active.quality * 10) + '%',
            transform: 'translateY(-' + (100 - active.quality * 10) + '%)',
          }}>
            {active.listing.hasPhoto && <img key={active.listing.id} src={coverUrl(active.listing)} alt=""
              onError={event => { event.currentTarget.hidden = true; }} />}
            <strong>{active.listing.title}</strong>
            <span>{brl(active.listing.price)} · {number(active.quality)}/10</span>
          </div>}
        </div>
        <div className="scatter-x" aria-hidden="true">{[0, .5, 1].map((value) => <span key={value}>{brl(value * maxPrice)}</span>)}</div>
      </div>
      <ul className="scatter-legend" aria-label="Faixas dos imóveis" role="list">
        {[...RANKS, 'sem-classificacao'].filter((tier) => presentTiers.has(tier)).map((tier) =>
          <li key={tier} className={`tier-chart-label tier-${tier}`}><i aria-hidden="true" />{tierLabel(tier)}</li>)}
      </ul>
      <p className="scatter-caption">{active ? `${active.listing.title} · ${brl(active.listing.price)} · ${number(active.quality)}/10 · ${tierLabel(active.tier)}`
        : budget > 0 ? `A linha tracejada marca o teto de ${brl(budget)}. Passe o mouse para ver a foto ou clique para abrir o imóvel.` : 'Cada ponto abre o imóvel correspondente.'}</p>
    </>}
  </section>;
}
