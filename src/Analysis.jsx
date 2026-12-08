import { useState } from 'react';
import { ArrowRight, ChartNoAxesColumn, ClipboardCheck, House, Wallet } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { CityChart, Histogram, PriceChart, PriceScoreChart } from './charts';
import { PageTitle, SectionTitle, Stat, TierBadge } from './components';
import { brl, classificationOf, criteria, mean, number, quantile, scoreBuckets, tierOf, tiers } from './data/catalogo';
import { useTrip } from './data/viagens';

export default function Analysis() {
  const { catalogLink, cities, listings, metadata, hasClassification, weights } = useTrip();
  const [params, setParams] = useSearchParams();
  const [selectedCriterion, setSelectedCriterion] = useState(criteria[0].id);
  const city = cities.includes(params.get('cidade')) ? params.get('cidade') : '';
  const query = city ? { cidade: city } : {};
  const items = city ? listings.filter((listing) => listing.city === city) : listings;
  const evaluated = items.filter(({ evaluation }) => evaluation);
  const prices = items.map(({ price }) => price);
  const median = quantile(prices, 0.5);
  const lowerQuartile = quantile(prices, 0.25);
  const upperQuartile = quantile(prices, 0.75);
  const scores = evaluated.map((listing) => classificationOf(listing)?.pontuacao_geral);
  const scored = scores.filter(Number.isFinite);
  const average = mean(scored);
  const coverage = items.length ? Math.round(evaluated.length / items.length * 100) : 0;
  const tierCounts = new Map(tiers.map(({ id }) => [id, items.filter((item) => tierOf(item) === id).length]));
  const provisional = evaluated.filter((listing) => classificationOf(listing)?.provisorio).length;

  if (!listings.length) return <><PageTitle title="Análise de dados" description="Os gráficos desta viagem serão exibidos após a importação dos imóveis." /></>;

  return <>
    <PageTitle title="Análise de dados" description="Compare a distribuição de preços e as notas das hospedagens.">
      {cities.length > 0 && <label className="scope-select"><span>Localidade</span><select value={city} onChange={(event) => setParams(event.target.value ? { cidade: event.target.value } : {})}>
        <option value="">Todas as cidades</option>
        {cities.map((item) => <option key={item}>{item}</option>)}
      </select></label>}
    </PageTitle>

    <div className="stats-grid">
      <Stat icon={House} label="Imóveis no recorte" value={items.length} detail={city || `${cities.length} cidades pesquisadas`} />
      <Stat icon={Wallet} tone="amber" label="Preço mediano" value={brl(median)} detail={median == null ? 'Nenhum preço registrado' : `50% centrais entre ${brl(lowerQuartile)} e ${brl(upperQuartile)}`} />
      <Stat icon={ClipboardCheck} tone="lavender" label="Cobertura GPT" value={`${coverage}%`} detail={`${evaluated.length} de ${items.length} imóveis`} />
      {hasClassification && <Stat icon={ChartNoAxesColumn} tone="blue" label="Pontuação média" value={average == null ? '—' : `${number(average)}/10`} detail={`${scored.length} imóveis com pontuação calculada`} />}
    </div>

    <section className="page-section">
      <SectionTitle title="Preços e localidades" description="Os valores são os totais exibidos na busca para o período pesquisado." />
      <div className="chart-grid overview-charts"><PriceChart items={items} query={query} /><CityChart items={items} /></div>
    </section>

    <section className="page-section">
      <SectionTitle title={hasClassification ? 'Avaliações e classificação' : 'Avaliações GPT'} description="Use o seletor de critério para inspecionar a distribuição das notas GPT." />
      <div className="chart-grid analysis-charts">
        <section className="surface chart-panel">
          <div className="chart-heading chart-heading-wrap"><div><h3>Notas por critério</h3><p>{evaluated.filter(({ evaluation }) => Number.isFinite(evaluation.scores[selectedCriterion])).length} imóveis com nota neste critério</p></div>
            <select aria-label="Critério do gráfico" value={selectedCriterion} onChange={(event) => setSelectedCriterion(event.target.value)}>
              {criteria.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
            </select>
          </div>
          <Histogram buckets={scoreBuckets(evaluated, selectedCriterion)} query={query} label="Distribuição da nota do critério selecionado" />
        </section>
        {hasClassification && <section className="surface chart-panel">
          <div className="chart-heading"><div><h3>Classes da fórmula</h3><p>{provisional} avaliações com pendências</p></div></div>
          <div className="tier-bars">
            {tiers.map(({ id }) => <Link key={id} className={`tier-row tier-${id}`} to={catalogLink({ ...query, classe: id })}>
              <TierBadge tier={id} /><span className="tier-track" aria-hidden="true"><span style={{ width: `${items.length ? tierCounts.get(id) / items.length * 100 : 0}%` }} /></span><strong>{tierCounts.get(id)}</strong>
            </Link>)}
          </div>
        </section>}
      </div>
    </section>

    <section className="page-section chart-grid analysis-charts">
      {hasClassification && <PriceScoreChart items={items} />}
      <section className="surface chart-panel">
        <div className="chart-heading"><div><h3>Médias por critério</h3><p>A base de cálculo varia conforme as notas disponíveis.</p></div></div>
        <table className="criteria-table"><thead><tr><th scope="col">Critério</th>{hasClassification && <th scope="col">Peso</th>}<th scope="col">Imóveis</th><th scope="col">Média</th></tr></thead>
          <tbody>{criteria.map(({ id, label, weight }) => {
            const values = evaluated.map(({ evaluation }) => evaluation.scores[id]).filter(Number.isFinite);
            return <tr key={id}><th scope="row">{label}</th>{hasClassification && <td>{weights[id] ?? weight}%</td>}<td>{values.length}</td><td>{number(mean(values))}</td></tr>;
          })}</tbody>
        </table>
      </section>
    </section>

    <section className="page-section surface methodology">
      <SectionTitle title="Escopo e metodologia" />
      {metadata.cobertura && <p>{metadata.cobertura}</p>}
      <p>{metadata.disponibilidade ?? 'A análise usa os imóveis vinculados a esta viagem.'} {metadata.precos}</p>
      {hasClassification && <p>A classificação pondera os sete critérios e aplica limites de elegibilidade, qualidade e preço. Comodidades e riscos sem dados estruturados aparecem como pendências.</p>}
      <Link className="text-link" to={catalogLink(query)}>Explorar este recorte <ArrowRight size={16} aria-hidden="true" /></Link>
    </section>
  </>;
}
