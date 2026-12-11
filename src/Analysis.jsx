import { useState } from 'react';
import { ArrowRight, ChartNoAxesColumn, ClipboardCheck, House, Wallet } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { CityChart, Histogram, PriceChart, PriceScoreChart } from './charts';
import { PageTitle, SectionTitle, Stat } from './components';
import { brl, classificationOf, costBenefitOf, mean, number, quantile, scoreBuckets, tierOf } from './data/catalogo';
import { RANKS } from './data/classificacao.mjs';
import { useTrip } from './data/viagens';

const analysisTiers = [...RANKS, 'sem-classificacao'];

export default function Analysis() {
  const { catalogLink, cities, listings, metadata, hasClassification, criteria } = useTrip();
  const [params, setParams] = useSearchParams();
  const [selectedCriterion, setSelectedCriterion] = useState(criteria[0].id);
  const city = cities.includes(params.get('cidade')) ? params.get('cidade') : '';
  const items = city ? listings.filter((listing) => listing.city === city) : listings;
  const evaluated = items.filter(({ evaluation }) => evaluation);
  const prices = items.map(({ price }) => price);
  const median = quantile(prices, 0.5);
  const lowerQuartile = quantile(prices, 0.25);
  const upperQuartile = quantile(prices, 0.75);
  const scores = evaluated.map(costBenefitOf);
  const scored = scores.filter(Number.isFinite);
  const criterionScores = evaluated.map(({ evaluation }) => evaluation.scores[selectedCriterion]).filter(Number.isFinite);
  const average = mean(scored);
  const coverage = items.length ? Math.round(evaluated.length / items.length * 100) : 0;
  const provisional = evaluated.filter((listing) => classificationOf(listing)?.provisorio).length;
  const tierCounts = new Map();
  for (const listing of items) {
    const tier = tierOf(listing);
    tierCounts.set(tier, (tierCounts.get(tier) ?? 0) + 1);
  }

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
      {hasClassification && <Stat icon={ChartNoAxesColumn} tone="blue" label="Nota Final média" value={average == null ? '—' : `${number(average)}/10`} detail={`${scored.length} imóveis com nota calculada`} />}
    </div>

    <section className="page-section">
      <SectionTitle title="Preços e localidades" description="Os valores são os totais exibidos na busca para o período pesquisado." />
      <div className="chart-grid overview-charts"><PriceChart items={items} /><CityChart items={items} /></div>
    </section>

    <section className="page-section">
      <SectionTitle title="Notas das avaliações" description="Use o seletor de critério para inspecionar a distribuição das notas GPT." />
      <div className="chart-grid analysis-charts">
        <section className="surface chart-panel">
          <div className="chart-heading chart-heading-wrap"><div><h3>Notas por critério</h3><p>{criterionScores.length} imóveis com nota neste critério</p></div>
            <select aria-label="Critério do gráfico" value={selectedCriterion} onChange={(event) => setSelectedCriterion(event.target.value)}>
              {criteria.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
            </select>
          </div>
          <Histogram buckets={scoreBuckets(criterionScores)} label="Distribuição da nota do critério selecionado" />
        </section>
        {hasClassification && <section className="surface chart-panel">
          <div className="chart-heading"><div><h3>Distribuição por faixa</h3><p>{provisional} avaliações com resultado provisório</p></div></div>
          <ul className="tier-bars" role="list">
            {analysisTiers.map((tier) => {
              const count = tierCounts.get(tier) ?? 0;
              const label = tier === 'sem-classificacao' ? 'Sem classificação' : tier[0].toUpperCase() + tier.slice(1);
              return <li key={tier} className={`tier-row tier-${tier}`}>
                <span className="tier-chart-label"><i aria-hidden="true" />{label}</span>
                <span className="tier-track" aria-hidden="true"><span style={{ width: `${items.length ? count / items.length * 100 : 0}%` }} /></span>
                <strong>{number(count)}</strong>
              </li>;
            })}
          </ul>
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
            return <tr key={id}><th scope="row">{label}</th>{hasClassification && <td>{weight}%</td>}<td>{values.length}</td><td>{number(mean(values))}</td></tr>;
          })}</tbody>
        </table>
      </section>
    </section>

    <section className="page-section surface methodology">
      <SectionTitle title="Escopo e metodologia" />
      {metadata.cobertura && <p>{metadata.cobertura}</p>}
      <p>{metadata.disponibilidade ?? 'A análise usa os imóveis vinculados a esta viagem.'} {metadata.precos}</p>
      {hasClassification && <p>A nota de Qualidade combina as notas por critério. A Nota Final inclui o ajuste de preço definido para a viagem.</p>}
      <Link className="text-link" to={catalogLink()}>Ver imóveis <ArrowRight size={16} aria-hidden="true" /></Link>
    </section>
  </>;
}
