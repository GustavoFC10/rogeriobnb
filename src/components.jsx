import { ArrowLeft, ArrowRight, BedDouble, CalendarDays, ChartNoAxesColumn, ChevronRight, House, ImageOff, List, MapPin, Star, Users, Waves } from 'lucide-react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { useEffect } from 'react';
import { brl, brlExact, classificationOf, coverOf, metadata, number, tierOf, tiers, tripDates, tripNights, tripYear } from './data/catalogo';

const navigation = [
  { to: '/', label: 'Visão geral', icon: House },
  { to: '/imoveis', label: 'Imóveis', icon: List },
  { to: '/dados', label: 'Análise de dados', icon: ChartNoAxesColumn },
];

export function Layout() {
  const { pathname } = useLocation();
  const section = navigation.find(({ to }) => to === '/' ? pathname === '/' : pathname.startsWith(to));
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <div className="layout">
      <a className="skip-link" href="#conteudo">Pular para o conteúdo</a>
      <aside className="sidebar">
        <Link to="/" className="brand">
          <span className="brand-icon"><Waves size={23} aria-hidden="true" /></span>
          <span>Rogério<span className="brand-accent">BNB</span><small>Pesquisa de hospedagens</small></span>
        </Link>
        <nav className="side-nav" aria-label="Principal">
          <span className="nav-label">Navegação</span>
          {navigation.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} end={to === '/'}>
              <Icon size={19} aria-hidden="true" /> {label}<ChevronRight className="nav-arrow" size={15} aria-hidden="true" />
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-trip">
          <span className="trip-icon"><CalendarDays size={18} aria-hidden="true" /></span>
          <div><strong>Carnaval {tripYear}</strong><span>{tripDates}</span><span>{tripNights} noites · {metadata.hospedes} hóspedes</span></div>
        </div>
      </aside>

      <div className="workspace">
        <header className="topbar">
          <div className="breadcrumb"><MapPin size={17} aria-hidden="true" /><span>Litoral do Paraná</span><ChevronRight size={14} aria-hidden="true" /><strong>{section?.label ?? 'Página'}</strong></div>
          <div className="topbar-meta"><span><CalendarDays size={16} aria-hidden="true" />{tripDates}</span><span><Users size={16} aria-hidden="true" />{metadata.hospedes} hóspedes</span></div>
        </header>
        <main id="conteudo" className="main" tabIndex={-1}><Outlet /></main>
      </div>
    </div>
  );
}

export function PageTitle({ title, description, children }) {
  useEffect(() => {
    document.title = `${title} · Rogério BNB`;
  }, [title]);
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

export function ListingCard({ listing, criterion, from }) {
  const tier = tierOf(listing);
  const classification = classificationOf(listing);
  const tierLabel = tiers.find(({ id }) => id === tier)?.label;
  const score = listing.evaluation?.scores[criterion?.id];
  return (
    <Link className={`listing-card tier-${tier}`} to={`/imoveis/${listing.id}`} state={from ? { from } : undefined}>
      <div className="listing-image">
        {listing.hasPhoto ? <img src={coverOf(listing)} alt="" width="556" height="530" loading="lazy" /> : <div className="missing-photo"><ImageOff size={25} aria-hidden="true" /> Foto indisponível</div>}
      </div>
      <div className="listing-body">
        <div className="listing-location"><MapPin size={14} aria-hidden="true" />{listing.city} · {listing.type}</div>
        <h3>{listing.title}</h3>
        <span className="visually-hidden">{tierLabel}{classification?.provisorio && ' · classificação provisória'}</span>
        {criterion && <p className="listing-criterion"><span>{criterion.label}</span><strong>{Number.isFinite(score) ? `${number(score)}/10` : 'Sem nota'}</strong></p>}
        <div className="listing-features">
          {listing.bedrooms != null && <span><House size={14} aria-hidden="true" />{listing.bedrooms} {listing.bedrooms === 1 ? 'quarto' : 'quartos'}</span>}
          {listing.beds != null && <span><BedDouble size={15} aria-hidden="true" />{listing.beds} {listing.beds === 1 ? 'cama' : 'camas'}</span>}
          {listing.airbnbRating != null && <span><Star size={14} aria-hidden="true" /><span aria-label={`Nota Airbnb ${number(listing.airbnbRating)}`}>{number(listing.airbnbRating)}</span></span>}
        </div>
        <div className="listing-footer">
          <div><strong><Price value={listing.price} /></strong><small> / {tripNights} noites</small></div>
          <div className="card-arrow"><ArrowRight size={17} aria-hidden="true" /></div>
        </div>
      </div>
    </Link>
  );
}

export function EmptyPage({ title, description }) {
  return <><PageTitle title={title} description={description} /><Link className="button button-primary" to="/imoveis"><ArrowLeft size={16} aria-hidden="true" /> Voltar aos imóveis</Link></>;
}
