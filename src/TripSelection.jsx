import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, CalendarDays, ClipboardCheck, House, MapPin, Search, Waves } from 'lucide-react';
import { Link } from 'react-router';
import { useTripAccess } from './TripAccess';

const normalize = (value) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR');

function TripPhotoReveal({ photo, exiting, onExit, onDone }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const timeout = window.setTimeout(onDone, 2500);
    return () => window.clearTimeout(timeout);
  }, [onDone]);

  const phase = exiting ? ' is-exiting' : ready ? ' is-ready' : '';
  return <div className={`trip-photo-overlay${phase}`} aria-hidden="true" onAnimationEnd={exiting ? onDone : onExit}>
    <img src={photo} alt="" onLoad={() => setReady(true)} onError={onDone} />
  </div>;
}

export default function TripSelection() {
  const { trips, unlock } = useTripAccess();
  const [search, setSearch] = useState('');
  const [revealed, setRevealed] = useState(null);
  const [revealPhase, setRevealPhase] = useState(null);
  const revealedCard = useRef(null);
  const finishReveal = useCallback(() => setRevealPhase(null), []);
  const startExit = () => setRevealPhase('exit');
  const term = normalize(search.trim());
  const revealedPhoto = revealPhase && (revealed === 'aniversario-mateus'
    ? '/api/viagem-privada?viagem=aniversario-mateus&arquivo=revelacao'
    : trips.find(({ id }) => id === revealed)?.photo);
  const pendingCard = revealedPhoto && revealPhase === 'enter' ? revealed : null;
  const visibleTrips = trips.filter(({ id, name, region }) => id !== pendingCard && normalize(`${name} ${region ?? ''}`).includes(term));

  useEffect(() => {
    if (!search.trim()) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const id = await unlock(search, controller.signal);
        if (!id || controller.signal.aborted) return;
        setRevealed(id);
        setRevealPhase(window.matchMedia('(prefers-reduced-motion: reduce)').matches ? null : 'enter');
        setSearch('');
      } catch {
        // A busca pública continua disponível.
      }
    }, 300);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [search, unlock]);

  useEffect(() => {
    document.title = 'Escolha uma viagem · Rogério BNB';
  }, []);

  useEffect(() => {
    if (!revealed || pendingCard) return;
    const card = revealedCard.current;
    card?.focus({ preventScroll: true });
    card?.scrollIntoView({ block: 'nearest', inline: 'start' });
  }, [revealed, pendingCard]);

  return <div className="trip-selection">
    <header className="trip-selection-header">
      <Link className="brand" to="/" aria-label="Rogério BNB — escolher viagem">
        <span className="brand-icon"><Waves size={23} aria-hidden="true" /></span>
        <span>Rogério<span className="brand-accent">BNB</span><small>Pesquisa de hospedagens</small></span>
      </Link>
    </header>
    <main className="trip-selection-main">
      <div className="trip-selection-intro">
        <span className="eyebrow">Rogério BNB</span>
        <h1>Escolha uma viagem</h1>
      </div>
      <form className="trip-search" role="search" onSubmit={(event) => event.preventDefault()}>
        <label className="search-box"><Search size={18} aria-hidden="true" /><input type="search" aria-label="Buscar viagens"
          placeholder="Buscar viagens" value={search} maxLength={100} autoComplete="off" spellCheck={false}
          onChange={(event) => setSearch(event.target.value)} /></label>
      </form>
      <section className="trip-selection-rail" aria-label="Viagens disponíveis">
        {visibleTrips.map((trip) => {
          const heroListing = trip.byId.get(trip.heroListingId);
          const photo = trip.photo ?? (heroListing?.hasPhoto ? trip.coverUrl(heroListing) : null);
          const evaluated = trip.listings.filter(({ evaluation }) => evaluation).length;
          const justUnlocked = revealed === trip.id;
          return <Link ref={justUnlocked ? revealedCard : undefined} className={`trip-choice surface${justUnlocked ? ' trip-choice-unlocked' : ''}`} key={trip.id} to={trip.path()}>
            <div className="trip-choice-image">
              {photo ? <img src={photo} alt="" /> : <CalendarDays size={34} aria-hidden="true" />}
            </div>
            <div className="trip-choice-content">
              {justUnlocked && <span className="trip-unlocked-label">Viagem desbloqueada</span>}
              {trip.region && <span className="trip-choice-region"><MapPin size={15} aria-hidden="true" />{trip.region}</span>}
              <h2>{trip.name}</h2>
              {trip.listings.length ? <>
                <div className="trip-choice-meta">
                  <span><CalendarDays size={15} aria-hidden="true" />{trip.dates ?? 'Datas a definir'}</span>
                  <span><House size={15} aria-hidden="true" />{trip.listings.length} imóveis</span>
                </div>
                <p className="trip-choice-progress"><ClipboardCheck size={15} aria-hidden="true" />{evaluated} de {trip.listings.length} com avaliação GPT</p>
              </> : <p className="trip-choice-progress">Em planejamento</p>}
              <span className="trip-choice-link">Abrir viagem <ArrowRight size={17} aria-hidden="true" /></span>
            </div>
          </Link>;
        })}
      </section>
      {visibleTrips.length === 0 && <p className="muted" role="status">Nenhuma viagem encontrada.</p>}
      <span className="visually-hidden" role="status">{revealed && !pendingCard && 'Viagem desbloqueada e disponível na seleção.'}</span>
    </main>
    {revealedPhoto && <TripPhotoReveal key={revealed} photo={revealedPhoto} exiting={revealPhase === 'exit'} onExit={startExit} onDone={finishReveal} />}
  </div>;
}
