import { useMemo } from 'react';
import { ArrowRight, CalendarDays, ChevronRight, ImageOff, MapPin, Users } from 'lucide-react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { PageTitle, Price, SectionTitle } from './components';
import { EvaluationBadges } from './BetaBadge';
import { costBenefitOf, number, sortByDefault, tierOf } from './data/catalogo';
import { useTrip } from './data/viagens';
import PropertyViewer from './PropertyViewer';
import { useTripAccess } from './TripAccess';
import useListingInteractions from './useListingInteractions';
import './discovery.css';

export default function Dashboard() {
  const trip = useTrip();
  const { profile } = useTripAccess();
  const listingInteractions = useListingInteractions(profile);
  const { favoriteProfiles, likeCounts } = listingInteractions;
  const [params] = useSearchParams();
  const { state, pathname } = useLocation();
  const navigate = useNavigate();
  const listings = useMemo(() => [...trip.listings].sort((a, b) => sortByDefault(a, b, favoriteProfiles, likeCounts)),
    [trip.listings, favoriteProfiles, likeCounts]);
  const photoListing = trip.byId.get(trip.heroListingId) ?? listings.find(({ hasPhoto }) => hasPhoto);
  const photo = trip.photo ?? (photoListing?.hasPhoto ? trip.coverUrl(photoListing) : null);
  const previewPath = (id) => `${pathname}?${new URLSearchParams({ imovel: id })}`;
  const initialIndex = listings.findIndex(({ id }) => id === params.get('imovel'));

  function closeViewer() {
    if (state?.exploreFromHome) navigate(-1);
    else navigate(pathname, { replace: true });
  }

  function updateViewerLocation(id) {
    const { pathname: currentPathname, search } = window.location;
    const current = new URLSearchParams(search).get('imovel');
    if (currentPathname === pathname && current && id !== current) {
      navigate(previewPath(id), { replace: true, state, preventScrollReset: true });
    }
  }

  return <div className="trip-home">
    <section className="home-intro" aria-label="Resumo da viagem">
      <div className="home-intro-content">
        <PageTitle title={trip.name} />
        <div className="home-trip-facts">
          {trip.region && <span><MapPin size={15} aria-hidden="true" />{trip.region}</span>}
          {trip.dates && <span><CalendarDays size={15} aria-hidden="true" />{trip.dates}</span>}
          {trip.metadata.hospedes && <span><Users size={15} aria-hidden="true" />{trip.metadata.hospedes} hóspedes</span>}
        </div>
        {trip.description && <p className="home-trip-description">{trip.description}</p>}
      </div>
      {photo && <img className="home-intro-photo" src={photo} alt="" fetchPriority="high" />}
    </section>

    <section className="home-discovery" aria-labelledby="home-list-title">
      <div className="home-list-heading">
        <div><h2 id="home-list-title">Imóveis</h2><p>{listings.length} {listings.length === 1 ? 'opção' : 'opções'}</p></div>
        <Link className="text-link" to={trip.path('/imoveis')}>Ver catálogo <ArrowRight size={16} aria-hidden="true" /></Link>
      </div>
      {listings.length ? <ul className="home-list">
        {listings.map((listing, index) => {
          const score = costBenefitOf(listing);
          return <li key={listing.id}>
            <div id={`imovel-${listing.id}`} className={`home-listing tier-${tierOf(listing)}`}>
              <span className="home-listing-photo">
                {listing.hasPhoto ? <img src={trip.coverUrl(listing)} alt="" loading={index < 3 ? 'eager' : 'lazy'} />
                  : <ImageOff size={21} aria-label="Foto indisponível" />}
              </span>
              <span className="home-listing-body">
                {listing.city && <span className="home-listing-city">{listing.city}</span>}
                <strong><Link className="card-link" to={previewPath(listing.id)} state={{ exploreFromHome: true }}>{listing.title}</Link></strong>
                <span className="home-listing-meta">
                  <span>{listing.price == null ? 'Preço a confirmar' : <Price value={listing.price} />}</span>
                  {Number.isFinite(score) && <span className="home-listing-score" aria-label={`Nota Final ${number(score)} de 10`}>{number(score)}/10</span>}
                  <EvaluationBadges listing={listing} />
                </span>
              </span>
              <ChevronRight className="home-listing-arrow" size={16} aria-hidden="true" />
            </div>
          </li>;
        })}
      </ul> : <div className="surface empty-state"><SectionTitle title="Ainda não há imóveis nesta viagem" /></div>}
    </section>
    {initialIndex >= 0 && <PropertyViewer key={trip.id} listings={listings} initialIndex={initialIndex}
      listingInteractions={listingInteractions} profileId={profile?.id} previewPath={previewPath} onActive={updateViewerLocation} onClose={closeViewer} />}
  </div>;
}
