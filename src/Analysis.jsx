import { BookOpen, ChartNoAxesColumn, ClipboardCheck, House, Wallet } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { BudgetChart, CityChart, CoverageChart, PriceScoreChart, RankChart } from './charts';
import { PageTitle, SectionTitle, Stat } from './components';
import { unknownCity, unknownCityLabel } from './data/analise';
import { brl, costBenefitOf, number, quantile } from './data/catalogo';
import { useTrip } from './data/viagens';

export default function Analysis() {
  const { id, path, cities, listings, hasClassification } = useTrip();
  const [params, setParams] = useSearchParams();
  const hasUnknownCity = listings.some((listing) => !listing.city);
  const requestedCity = params.get('cidade');
  const city = cities.includes(requestedCity) || (requestedCity === unknownCity && hasUnknownCity) ? requestedCity : '';
  const items = city ? listings.filter((listing) => city === unknownCity ? !listing.city : listing.city === city) : listings;
  const evaluated = items.filter(({ evaluation }) => evaluation).length;
  const prices = items.map(({ price }) => price);
  const medianPrice = quantile(prices, 0.5);
  const scored = hasClassification ? items.map(costBenefitOf).filter(Number.isFinite) : [];
  const medianScore = quantile(scored, 0.5);
  const coverage = items.length ? Math.round(evaluated / items.length * 100) : 0;
  const location = city === unknownCity ? unknownCityLabel : city;

  return <>
    <PageTitle title="Análise de dados" description="Explore a oferta pesquisada, a cobertura das avaliações e a relação entre preço e qualidade.">
      <div className="analysis-actions">
        {(cities.length > 0 || hasUnknownCity) && <label className="scope-select"><span>Localidade</span>
          <select value={city} onChange={(event) => setParams(event.target.value ? { cidade: event.target.value } : {})}>
            <option value="">Todas as cidades</option>
            {cities.map((name) => <option key={name}>{name}</option>)}
            {hasUnknownCity && <option value={unknownCity}>{unknownCityLabel}</option>}
          </select>
        </label>}
        <Link className="button button-outline" to={{ pathname: path('/dados/metodologia'), search: params.toString() }}>
          <BookOpen size={16} aria-hidden="true" /> Escopo e metodologia
        </Link>
      </div>
    </PageTitle>

    {listings.length ? <>
      <div className="stats-grid">
        <Stat icon={House} label="Imóveis no recorte" value={number(items.length)}
          detail={location || `${number(cities.length)} cidades identificadas`} />
        <Stat icon={Wallet} tone="amber" label="Preço mediano" value={brl(medianPrice)}
          detail={medianPrice == null ? 'Sem preços registrados' : `50% centrais entre ${brl(quantile(prices, .25))} e ${brl(quantile(prices, .75))}`} />
        <Stat icon={ClipboardCheck} tone="lavender" label="Imóveis avaliados" value={number(evaluated)}
          detail={`${coverage}% dos imóveis no recorte`} />
        {hasClassification && <Stat icon={ChartNoAxesColumn} tone="blue" label="Nota Final mediana"
          value={medianScore == null ? '—' : `${number(medianScore)}/10`} detail={`${number(scored.length)} imóveis com Nota Final`} />}
      </div>

      <section className="page-section">
        <SectionTitle title="Panorama da pesquisa" />
        <div className="chart-grid analysis-charts">
          <CityChart city={city} />
          <div className="analysis-chart-stack">
            <BudgetChart items={items} />
            {hasClassification && <RankChart key={`${id}:${city}`} initialCity={city} />}
            <CoverageChart items={items} evaluated={evaluated} scored={scored.length} hasClassification={hasClassification} />
          </div>
        </div>
      </section>

      {hasClassification && <section className="page-section">
        <SectionTitle title="Comparação dos imóveis" />
        <PriceScoreChart key={`${id}:${city}`} initialCity={city} />
      </section>}
    </> : <div className="surface empty-state">
      <SectionTitle title="Ainda não há imóveis nesta viagem" description="Os gráficos serão exibidos após a importação do catálogo." />
    </div>}
  </>;
}
