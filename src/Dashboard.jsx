import { useEffect } from 'react';
import { ArrowRight, ChartNoAxesCombined, ClipboardCheck, House, MapPin, Sun, Wallet } from 'lucide-react';
import { Link } from 'react-router';
import { CityChart, PriceChart } from './charts';
import { ListingCard, SectionTitle, Stat } from './components';
import { brl, mean, sortByClassification } from './data/catalogo';
import { useTrip } from './data/viagens';

export default function Dashboard() {
  const trip = useTrip();
  const { listings, cities, metadata } = trip;
  const heroListing = trip.byId.get(trip.heroListingId);
  const photo = trip.photo ?? (heroListing?.hasPhoto ? trip.coverUrl(heroListing) : null);
  const reviewed = listings.filter(({ evaluation }) => evaluation).length;
  const highlights = trip.hasClassification
    ? listings.filter(({ evaluation }) => evaluation?.eligibility === 'elegivel_na_captura').sort(sortByClassification).slice(0, 3)
    : listings.slice(0, 3);
  useEffect(() => {
    document.title = `${trip.name} · Rogério BNB`;
  }, [trip.name]);
  return <>
    <section className={`hero${trip.photo ? ' hero-trip-photo' : ''}`} aria-labelledby="home-title">
      {photo && <img className="hero-photo" src={photo} alt="" fetchPriority="high" />}
      <div className="hero-shade" />
      <div className="hero-content">
        {trip.region && <span className="hero-tag"><Sun size={15} aria-hidden="true" />{trip.region}</span>}
        <h1 id="home-title">{trip.title}</h1>
        <p>{trip.description ?? (listings.length ? 'Compare as hospedagens selecionadas para a viagem.' : 'A seleção de hospedagens está em preparação.')}</p>
        <div className="hero-actions">
          <Link className="button button-lime" to={trip.path('/imoveis')}>{listings.length ? 'Explorar imóveis' : 'Ver catálogo'} <ArrowRight size={17} aria-hidden="true" /></Link>
          {listings.length > 0 && <Link className="button button-ghost" to={trip.path('/dados')}><ChartNoAxesCombined size={17} aria-hidden="true" /> Ver análise</Link>}
        </div>
      </div>
      {heroListing && <Link className="hero-photo-link" to={trip.path(`/imoveis/${heroListing.id}`)} title={heroListing.title}><MapPin size={15} aria-hidden="true" />{heroListing.city}<ArrowRight size={15} aria-hidden="true" /></Link>}
    </section>

    {highlights.length > 0 && <section className="page-section">
      <SectionTitle title={trip.hasClassification ? 'Imóveis em destaque' : 'Imóveis da viagem'} description={trip.hasClassification ? 'Imóveis elegíveis na captura, ordenados pela fórmula do grupo.' : undefined}>
        <Link className="text-link" to={trip.catalogLink(trip.hasClassification ? { ordem: 'classificacao', elegibilidade: 'elegivel_na_captura' } : {})}>Ver mais imóveis <ArrowRight size={16} aria-hidden="true" /></Link>
      </SectionTitle>
      <div className="listing-grid">{highlights.map((listing) => <ListingCard key={listing.id} listing={listing} />)}</div>
    </section>}

    {listings.length > 0 && <section className="page-section">
      <SectionTitle title="Panorama da busca" />
      <div className="stats-grid">
        <Stat icon={House} label="Imóveis selecionados" value={listings.length} detail={`De ${metadata.total_registros_unicos} registros na coleta`} />
        <Stat icon={Wallet} tone="amber" label="Preço médio total" value={brl(mean(listings.map(({ price }) => price)))} detail={metadata.teto_total_brl && `Teto de ${brl(metadata.teto_total_brl)}${trip.nights ? ` para ${trip.nights} noites` : ''}`} />
        <Stat icon={ClipboardCheck} tone="lavender" label="Avaliados pelo GPT" value={reviewed} detail={`${listings.length - reviewed} aguardam avaliação`} />
        <Stat icon={MapPin} tone="blue" label="Cidades identificadas" value={cities.length} detail={trip.region} />
      </div>
    </section>}

    {listings.length > 0 && <section className="page-section">
      <SectionTitle title="Onde estão as opções" description="Selecione uma faixa ou cidade para abrir o catálogo filtrado.">
        <Link className="text-link" to={trip.path('/dados')}>Análise completa <ArrowRight size={16} aria-hidden="true" /></Link>
      </SectionTitle>
      <div className="chart-grid overview-charts"><PriceChart items={listings} /><CityChart items={listings} /></div>
    </section>}

  </>;
}
