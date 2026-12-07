import { useEffect } from 'react';
import { ArrowRight, ChartNoAxesCombined, ClipboardCheck, House, MapPin, Sun, Wallet } from 'lucide-react';
import { Link } from 'react-router';
import { CityChart, PriceChart } from './charts';
import { ListingCard, SectionTitle, Stat } from './components';
import { brl, byId, catalogLink, cities, coverOf, listings, mean, metadata, sortByClassification, tripNights, tripYear } from './data/catalogo';

const heroListing = byId.get('1833720877221401295');
const reviewed = listings.filter(({ evaluation }) => evaluation).length;
const highlights = listings.filter(({ evaluation }) => evaluation?.eligibility === 'elegivel_na_captura').sort(sortByClassification).slice(0, 3);

export default function Dashboard() {
  useEffect(() => {
    document.title = 'Rogério BNB · Carnaval no litoral do Paraná';
  }, []);
  return <>
    <section className="hero" aria-labelledby="home-title">
      {heroListing && <img className="hero-photo" src={coverOf(heroListing)} alt="" fetchPriority="high" />}
      <div className="hero-shade" />
      <div className="hero-content">
        <span className="hero-tag"><Sun size={15} aria-hidden="true" />Carnaval {tripYear}</span>
        <h1 id="home-title">Seu Carnaval<br /><em>no litoral.</em></h1>
        <p>Compare as hospedagens pesquisadas em Guaratuba, Matinhos e Pontal do Paraná para a viagem do grupo.</p>
        <div className="hero-actions">
          <Link className="button button-lime" to="/imoveis">Explorar imóveis <ArrowRight size={17} aria-hidden="true" /></Link>
          <Link className="button button-ghost" to="/dados"><ChartNoAxesCombined size={17} aria-hidden="true" /> Ver análise</Link>
        </div>
      </div>
      {heroListing && <Link className="hero-photo-link" to={`/imoveis/${heroListing.id}`} title={heroListing.title}><MapPin size={15} aria-hidden="true" />{heroListing.city}<ArrowRight size={15} aria-hidden="true" /></Link>}
    </section>

    {highlights.length > 0 && <section className="page-section">
      <SectionTitle title="Imóveis em destaque" description="Imóveis elegíveis na captura, ordenados pela fórmula do grupo.">
        <Link className="text-link" to={catalogLink({ ordem: 'classificacao', elegibilidade: 'elegivel_na_captura' })}>Ver mais imóveis <ArrowRight size={16} aria-hidden="true" /></Link>
      </SectionTitle>
      <div className="listing-grid">{highlights.map((listing) => <ListingCard key={listing.id} listing={listing} />)}</div>
    </section>}

    <section className="page-section">
      <SectionTitle title="Panorama da busca" description="Acomodações para o período e orçamento pesquisados." />
      <div className="stats-grid">
        <Stat icon={House} label="Imóveis selecionados" value={listings.length} detail={`De ${metadata.total_registros_unicos} registros na coleta`} />
        <Stat icon={Wallet} tone="amber" label="Preço médio total" value={brl(mean(listings.map(({ price }) => price)))} detail={`Teto de ${brl(metadata.teto_total_brl)} para ${tripNights} noites`} />
        <Stat icon={ClipboardCheck} tone="lavender" label="Avaliados pelo GPT" value={reviewed} detail={`${listings.length - reviewed} aguardam avaliação`} />
        <Stat icon={MapPin} tone="blue" label="Cidades na seleção" value={cities.length} detail="Litoral do Paraná" />
      </div>
    </section>

    <section className="page-section">
      <SectionTitle title="Onde estão as opções" description="Selecione uma faixa ou cidade para abrir o catálogo filtrado.">
        <Link className="text-link" to="/dados">Análise completa <ArrowRight size={16} aria-hidden="true" /></Link>
      </SectionTitle>
      <div className="chart-grid overview-charts"><PriceChart items={listings} /><CityChart items={listings} /></div>
    </section>

  </>;
}
