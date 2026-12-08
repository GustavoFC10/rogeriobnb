import { ArrowLeft, ArrowRight, BedDouble, CalendarDays, ChartNoAxesColumn, ChevronRight, House, ImageOff, List, MapPin, Star, Tag, Users, Waves } from 'lucide-react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate, useParams } from 'react-router';
import { useEffect } from 'react';
import { brl, brlExact, classificationOf, number, tierOf, tiers } from './data/catalogo';
import { useTrip } from './data/viagens';
import { useTripAccess } from './TripAccess';

const navigation = [
  { to: '/', label: 'Visão geral', icon: House },
  { to: '/imoveis', label: 'Imóveis', icon: List },
  { to: '/dados', label: 'Análise de dados', icon: ChartNoAxesColumn },
];

export function Layout() {
  const { pathname, state } = useLocation();
  const { tripId, id } = useParams();
  const { trips, loading } = useTripAccess();
  const trip = trips.find(({ id: key }) => key === tripId);
  const navigate = useNavigate();
  const sectionPath = pathname.replace(/^\/viagens\/[^/]+/, '') || '/';
  const section = navigation.find(({ to }) => to === '/' ? sectionPath === '/' : sectionPath.startsWith(to));
  useEffect(() => {
    const card = state?.returnToListing && window.matchMedia('(max-width: 650px)').matches
      ? document.getElementById(`imovel-${state.returnToListing}`) : null;
    if (card) {
      card.scrollIntoView({ block: 'center' });
      return;
    }
    window.scrollTo(0, 0);
  }, [pathname, state?.returnToListing]);

  if (!trip) return loading ? <main className="main"><p role="status">Carregando viagens…</p></main> : <Navigate to="/" replace />;

  function switchTrip(event) {
    const next = trips.find(({ id: key }) => key === event.target.value);
    if (!next) return navigate('/');
    const destination = id && next.byId.has(id) ? `/imoveis/${id}` : section?.to ?? '/';
    navigate(next.path(destination));
  }

  return (
    <div className="layout">
      <a className="skip-link" href="#conteudo">Pular para o conteúdo</a>
      <aside className="sidebar">
        <Link to={trip.path()} className="brand">
          <span className="brand-icon"><Waves size={23} aria-hidden="true" /></span>
          <span>Rogério<span className="brand-accent">BNB</span><small>Pesquisa de hospedagens</small></span>
        </Link>
        <nav className="side-nav" aria-label="Principal">
          <span className="nav-label">Navegação</span>
          {navigation.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={trip.path(to)} end={to === '/'}>
              <Icon size={19} aria-hidden="true" /> {label}<ChevronRight className="nav-arrow" size={15} aria-hidden="true" />
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-trip">
          <span className="trip-icon">{trip.photo ? <img src={trip.photo} alt="" /> : <CalendarDays size={18} aria-hidden="true" />}</span>
          <div><strong>{trip.name}</strong><span>{trip.dates ?? 'Datas a definir'}</span>
            <span>{[trip.nights != null && `${trip.nights} ${trip.nights === 1 ? 'noite' : 'noites'}`, trip.metadata.hospedes && `${trip.metadata.hospedes} hóspedes`].filter(Boolean).join(' · ')}</span>
          </div>
        </div>
      </aside>

      <div className="workspace">
        <header className="topbar">
          <div className="breadcrumb">{trip.region && <><MapPin size={17} aria-hidden="true" /><span>{trip.region}</span><ChevronRight size={14} aria-hidden="true" /></>}<strong>{section?.label ?? 'Página'}</strong></div>
          <div className="topbar-actions">
            {(trip.dates || trip.metadata.hospedes) && <div className="topbar-meta">
              {trip.dates && <span><CalendarDays size={16} aria-hidden="true" />{trip.dates}</span>}
              {trip.metadata.hospedes && <span><Users size={16} aria-hidden="true" />{trip.metadata.hospedes} hóspedes</span>}
            </div>}
            <label className="trip-picker">{trip.photo ? <img src={trip.photo} alt="" /> : <CalendarDays size={17} aria-hidden="true" />}<select aria-label="Escolher viagem" value={trip.id} onChange={switchTrip}>
              <option value="">Todas as viagens</option>
              {trips.map(({ id: key, name }) => <option key={key} value={key}>{name}</option>)}
            </select></label>
          </div>
        </header>
        <main id="conteudo" className="main" tabIndex={-1}><Outlet context={trip} /></main>
      </div>
    </div>
  );
}

export function PageTitle({ title, description, children }) {
  const trip = useTrip();
  useEffect(() => {
    document.title = [title, trip?.name, 'Rogério BNB'].filter(Boolean).join(' · ');
  }, [title, trip]);
  return <div className="page-heading"><div><h1>{title}</h1>{description && <p>{description}</p>}</div>{children}</div>;
}

export function SectionTitle({ title, description, children }) {
  return <div className="section-heading"><div><h2>{title}</h2>{description && <p>{description}</p>}</div>{children}</div>;
}

export function Stat({ icon: Icon, tone = 'green', label, value, detail }) {
  return <div className="stat surface">
    <span className={`stat-icon tone-${tone}`}><Icon size={19} aria-hidden="true" /></span>
    <span className="stat-label">{label}</span>
    <strong className="stat-value">{value}</strong>
    <span className="stat-detail">{detail}</span>
  </div>;
}

export function TierBadge({ tier, provisional = false }) {
  const label = tiers.find(({ id }) => id === tier)?.label;
  return <span className={`tier-badge tier-${tier}`}>{label}{provisional && <span className="tier-provisional" title="Classificação provisória" aria-label="provisório"> · prov.</span>}</span>;
}

export function Price({ value }) {
  return Number.isInteger(value) ? brl(value) : brlExact(value);
}

export function SpecialCaseBadge({ label }) {
  return <span className="special-case-badge"><Tag size={13} aria-hidden="true" />{label}</span>;
}

export function ListingCard({ listing, rating, from, mobileOnly }) {
  const trip = useTrip();
  const tier = tierOf(listing);
  const classification = classificationOf(listing);
  const tierLabel = tiers.find(({ id }) => id === tier)?.label;
  const score = rating?.value(listing);
  const location = [listing.city, listing.type].filter(Boolean).join(' · ');
  return (
    <Link id={from ? `imovel-${listing.id}` : undefined} className={`listing-card tier-${tier}${mobileOnly ? ' listing-mobile-only' : ''}`} to={trip.path(`/imoveis/${listing.id}`)} state={from ? { from } : undefined}>
      <div className="listing-image">
        {listing.hasPhoto ? <img src={trip.coverUrl(listing)} alt="" width="556" height="530" loading="lazy" /> : <div className="missing-photo"><ImageOff size={25} aria-hidden="true" /> Foto indisponível</div>}
      </div>
      <div className="listing-body">
        {location && <div className="listing-location"><MapPin size={14} aria-hidden="true" />{location}</div>}
        <h3>{listing.title}</h3>
        {listing.specialCases?.length > 0 && <div className="listing-special-cases">
          {listing.specialCases.map(({ id }) => <SpecialCaseBadge key={id} label={trip.specialCaseLabels[id]} />)}
        </div>}
        <span className="visually-hidden">{tierLabel}{classification?.provisorio && ' · classificação provisória'}</span>
        {rating && <p className="listing-criterion"><span>{rating.label}</span><strong>{Number.isFinite(score) ? `${number(score)}/10` : 'Sem nota'}</strong></p>}
        {listing.evaluation?.summary && <p className="listing-summary">{listing.evaluation.summary}</p>}
        <div className="listing-features">
          {listing.bedrooms != null && <span><House size={14} aria-hidden="true" />{listing.bedrooms} {listing.bedrooms === 1 ? 'quarto' : 'quartos'}</span>}
          {listing.beds != null && <span><BedDouble size={15} aria-hidden="true" />{listing.beds} {listing.beds === 1 ? 'cama' : 'camas'}</span>}
          {listing.airbnbRating != null && <span><Star size={14} aria-hidden="true" /><span aria-label={`Nota Airbnb ${number(listing.airbnbRating)}`}>{number(listing.airbnbRating)}</span></span>}
        </div>
        <div className="listing-footer">
          <div><strong>{listing.price == null ? 'Preço a confirmar' : <Price value={listing.price} />}</strong>{listing.price != null && trip.nights && <small> / {trip.nights} {trip.nights === 1 ? 'noite' : 'noites'}</small>}</div>
          <div className="card-arrow"><ArrowRight size={17} aria-hidden="true" /></div>
        </div>
      </div>
    </Link>
  );
}

export function EmptyPage({ title, description }) {
  const trip = useTrip();
  return <><PageTitle title={title} description={description} /><Link className="button button-primary" to={trip.path('/imoveis')}><ArrowLeft size={16} aria-hidden="true" /> Voltar aos imóveis</Link></>;
}
