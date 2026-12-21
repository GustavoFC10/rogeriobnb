import { ArrowLeft, ArrowRight, BedDouble, BookOpen, CalendarDays, ChartNoAxesColumn, ChevronRight, Heart, House, ImageOff, MapPin, Star, Tag, Users, Waves } from 'lucide-react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate, useNavigationType, useParams } from 'react-router';
import { useEffect, useRef } from 'react';
import BetaBadge, { PriceBadge } from './BetaBadge';
import { brl, brlExact, classificationOf, number, readableCriterionNames, scoreTier, tierOf } from './data/catalogo';
import { useTrip } from './data/viagens';
import { useTripAccess } from './TripAccess';
import FavoriteTag from './FavoriteTag';

const navigation = [
  { to: '/', label: 'Visão geral', shortLabel: 'Início', icon: House, mobileOnly: true },
  { to: '/imoveis', label: 'Imóveis', shortLabel: 'Imóveis', icon: House },
  { to: '/dados', label: 'Análise de dados', shortLabel: 'Análise', icon: ChartNoAxesColumn },
  { to: '/metodologia', label: 'Metodologia', shortLabel: 'Método', icon: BookOpen },
];

function Brand({ to, mobile }) {
  return <Link to={to} className={mobile ? 'brand mobile-brand' : 'brand'}>
    <span className="brand-icon"><Waves size={23} aria-hidden="true" /></span>
    <span>Rogério<span className="brand-accent">BNB</span><small>Pesquisa de hospedagens</small></span>
  </Link>;
}

export function Layout() {
  const { pathname, search, state } = useLocation();
  const { tripId, id } = useParams();
  const { trips, loading, profile } = useTripAccess();
  const trip = trips.find(({ id: key }) => key === tripId);
  const navigate = useNavigate();
  const navigationType = useNavigationType();
  const previousPath = useRef(null);
  const lastOpenedListing = useRef(null);
  const sectionPath = pathname.replace(/^\/viagens\/[^/]+/, '') || '/';
  const section = navigation.find(({ to }) => to === '/' ? sectionPath === '/' : sectionPath.startsWith(to));
  useEffect(() => {
    const pathChanged = previousPath.current !== pathname;
    previousPath.current = pathname;
    if (id) lastOpenedListing.current = state?.from ? { id, from: state.from } : null;
    if (!pathChanged) return;

    const lastOpened = lastOpenedListing.current;
    const historyReturn = navigationType === 'POP' && lastOpened?.from === `${pathname}${search}` ? lastOpened.id : null;
    const returnId = state?.returnToListing ?? historyReturn;
    const card = returnId && window.matchMedia('(max-width: 650px)').matches
      ? document.getElementById(`imovel-${returnId}`) : null;
    if (card) {
      card.scrollIntoView({ block: 'center' });
      return;
    }
    window.scrollTo(0, 0);
  }, [id, navigationType, pathname, search, state?.from, state?.returnToListing]);

  if (!profile) return <Navigate to="/" replace />;
  if (!trip) return loading ? <main className="main"><p role="status">Carregando viagens…</p></main> : <Navigate to="/" replace />;

  function switchTrip(event) {
    const next = trips.find(({ id: key }) => key === event.target.value);
    if (!next) return navigate('/');
    const destination = id && next.byId.has(id) ? `/imoveis/${id}` : section?.to ?? '/';
    navigate(next.path(destination));
  }

  return (
    <div className={id && section?.to === '/imoveis' ? 'layout layout-listing-detail' : 'layout'}>
      <a className="skip-link" href="#conteudo">Pular para o conteúdo</a>
      <aside className="sidebar">
        <Brand to={trip.path()} />
        <nav className="side-nav" aria-label="Principal">
          <span className="nav-label">Navegação</span>
          {navigation.map(({ to, label, shortLabel, icon: Icon, mobileOnly }) => (
            <NavLink key={to} className={mobileOnly ? 'nav-mobile-only' : undefined} to={trip.path(to)} end={to === '/'}>
              <Icon size={19} aria-hidden="true" /><span className="nav-desktop-label">{label}</span><span className="nav-mobile-label">{shortLabel}</span><ChevronRight className="nav-arrow" size={15} aria-hidden="true" />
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
          <Brand to={trip.path()} mobile />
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

export function TextList({ title, items, tone, heading: Heading = 'h3' }) {
  if (!items?.length) return null;
  return <div className={tone ? `text-list text-list-${tone}` : 'text-list'}>
    <Heading>{title}</Heading>
    <ul>{items.map((item, index) => <li key={`${index}-${item}`}>{readableCriterionNames(item)}</li>)}</ul>
  </div>;
}

export function Stat({ icon: Icon, tone = 'green', label, value, detail }) {
  return <div className="stat surface">
    <span className={`stat-icon tone-${tone}`}><Icon size={19} aria-hidden="true" /></span>
    <span className="stat-label">{label}</span>
    <strong className="stat-value">{value}</strong>
    <span className="stat-detail">{detail}</span>
  </div>;
}

export function Price({ value }) {
  return Number.isInteger(value) ? brl(value) : brlExact(value);
}

export function SpecialCaseBadge({ label }) {
  return <span className="special-case-badge"><Tag size={13} aria-hidden="true" />{label}</span>;
}

export function ListingCard({ listing, rating, from, mobileOnly, priority = false, interactions, likeCounts, favoriteProfiles, zeroLikeVisible, profileId, onToggleInteraction }) {
  const trip = useTrip();
  const tier = tierOf(listing);
  const classification = classificationOf(listing);
  const score = rating?.value(listing);
  const perfectCriterion = rating?.isCriterion && scoreTier(score) === 'estrelado';
  const location = [listing.city, listing.type].filter(Boolean).join(' · ');
  return (
    <article id={from ? `imovel-${listing.id}` : undefined} className={`listing-card tier-${tier}${mobileOnly ? ' listing-mobile-only' : ''}`}>
      <div className="listing-image">
        <span className="photo-badges"><PriceBadge listing={listing} /><FavoriteTag profiles={favoriteProfiles?.[String(listing.id)]} profileId={profileId} /></span>
        <span className="photo-actions">
          {((likeCounts?.[String(listing.id)] ?? 0) > 0 || zeroLikeVisible?.[String(listing.id)]) && <button type="button" className="photo-like" aria-pressed={Boolean(interactions?.get(String(listing.id))?.liked)} aria-label={`${interactions?.get(String(listing.id))?.liked ? 'Descurtir' : 'Curtir'}; ${likeCounts?.[String(listing.id)] ?? 0} curtidas`} onClick={() => onToggleInteraction?.(listing.id, 'liked')}><Heart size={17} aria-hidden="true" /><span>{likeCounts?.[String(listing.id)] ?? 0}</span></button>}
          <button type="button" className="photo-favorite" aria-pressed={Boolean(interactions?.get(String(listing.id))?.favorite)} aria-label={interactions?.get(String(listing.id))?.favorite ? 'Remover dos favoritos' : 'Adicionar aos favoritos'} onClick={() => onToggleInteraction?.(listing.id, 'favorite')}><Star size={17} aria-hidden="true" /></button>
        </span>
        {listing.hasPhoto ? <img src={trip.coverUrl(listing)} alt="" width="556" height="530" loading={priority ? 'eager' : 'lazy'} fetchPriority={priority ? 'high' : undefined} /> : <div className="missing-photo"><ImageOff size={25} aria-hidden="true" /> Foto indisponível</div>}
      </div>
      <div className="listing-body">
        {location && <div className="listing-location"><MapPin size={14} aria-hidden="true" />{location}</div>}
        <h3><Link className="card-link" to={trip.path(`/imoveis/${listing.id}`)} state={from ? { from } : undefined}>{listing.title}</Link></h3>
        {!rating && listing.evaluation?.provisional && <BetaBadge />}
        {listing.specialCases?.length > 0 && <div className="listing-special-cases">
          {listing.specialCases.map(({ id }) => <SpecialCaseBadge key={id} label={trip.specialCaseLabels[id]} />)}
        </div>}
        {classification?.provisorio && <span className="visually-hidden">Classificação provisória</span>}
        {rating && <p className="listing-criterion">
          <span>{rating.label}</span>
          <span className="listing-score">
            {listing.evaluation?.provisional && <BetaBadge />}
            <strong className={perfectCriterion ? 'nota-estrelada tier-estrelado' : undefined}>{Number.isFinite(score) ? `${number(score)}/10` : 'Sem nota'}</strong>
          </span>
        </p>}
        {listing.evaluation?.summary && <p className="listing-summary">{listing.evaluation.summary}</p>}
        <div className="listing-features">
          {listing.bedrooms != null && <span><House size={14} aria-hidden="true" />{listing.bedrooms} {listing.bedrooms === 1 ? 'quarto' : 'quartos'}</span>}
          {listing.beds != null && <span><BedDouble size={15} aria-hidden="true" />{listing.beds} {listing.beds === 1 ? 'cama' : 'camas'}</span>}
          {listing.airbnbRating != null && <span><Star size={14} aria-hidden="true" /><span aria-label={`Nota Airbnb ${number(listing.airbnbRating)}`}>{number(listing.airbnbRating)}</span></span>}
        </div>
        <div className="listing-footer">
          <div><strong>{listing.price == null ? 'Preço a confirmar' : <Price value={listing.price} />}</strong>{listing.price != null && trip.nights && <small> / {trip.nights} {trip.nights === 1 ? 'noite' : 'noites'}</small>}</div>
          {from && listing.perPerson != null && <small className="mobile-card-price">{brlExact(listing.perPerson)} por pessoa</small>}
          <div className="card-arrow"><ArrowRight size={17} aria-hidden="true" /></div>
        </div>
      </div>
    </article>
  );
}

export function EmptyPage({ title, description }) {
  const trip = useTrip();
  return <><PageTitle title={title} description={description} /><Link className="button button-primary" to={trip.path('/imoveis')}><ArrowLeft size={16} aria-hidden="true" /> Voltar aos imóveis</Link></>;
}
