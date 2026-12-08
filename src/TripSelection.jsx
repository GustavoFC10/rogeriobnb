import { useEffect, useRef, useState } from 'react';
import { ArrowRight, CalendarDays, ClipboardCheck, House, LockKeyhole, MapPin, Waves } from 'lucide-react';
import { Link } from 'react-router';
import { useTripAccess } from './TripAccess';

export default function TripSelection() {
  const { trips, unlock } = useTripAccess();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [revealed, setRevealed] = useState(null);
  const revealedCard = useRef(null);

  async function submit(event) {
    event.preventDefault();
    if (!code.trim() || pending) return;
    setError('');
    setPending(true);
    try {
      setRevealed(await unlock(code));
      setCode('');
    } catch (failure) {
      setError(failure.message);
    } finally {
      setPending(false);
    }
  }

  useEffect(() => {
    document.title = 'Escolha uma viagem · Rogério BNB';
  }, []);

  useEffect(() => {
    if (!revealed) return;
    const card = revealedCard.current;
    card?.focus({ preventScroll: true });
    card?.scrollIntoView({ block: 'nearest' });
  }, [revealed]);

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
        <p>As hospedagens e avaliações ficam organizadas por viagem. Selecione qual pesquisa deseja consultar.</p>
      </div>
      <section className="trip-selection-grid" aria-label="Viagens disponíveis">
        {trips.map((trip) => {
          const heroListing = trip.byId.get(trip.heroListingId);
          const photo = trip.photo ?? (heroListing?.hasPhoto ? trip.coverUrl(heroListing) : null);
          const evaluated = trip.listings.filter(({ evaluation }) => evaluation).length;
          const justUnlocked = revealed === trip.id;
          return <Link ref={justUnlocked ? revealedCard : undefined} className={`trip-choice surface${justUnlocked ? ' trip-choice-unlocked' : ''}`} key={trip.id} to={trip.path()}>
            <div className="trip-choice-image">
              {photo ? <img src={photo} alt="" /> : <CalendarDays size={34} aria-hidden="true" />}
              {justUnlocked && <span className="trip-unlocked-label">Viagem desbloqueada</span>}
            </div>
            <div className="trip-choice-content">
              <span className="trip-choice-region"><MapPin size={15} aria-hidden="true" />{trip.region ?? 'Destino a definir'}</span>
              <h2>{trip.name}</h2>
              <div className="trip-choice-meta">
                <span><CalendarDays size={15} aria-hidden="true" />{trip.dates ?? 'Datas a definir'}</span>
                <span><House size={15} aria-hidden="true" />{trip.listings.length} imóveis</span>
              </div>
              <p className="trip-choice-progress"><ClipboardCheck size={15} aria-hidden="true" />{evaluated} de {trip.listings.length} com avaliação GPT</p>
              <span className="trip-choice-link">Abrir viagem <ArrowRight size={17} aria-hidden="true" /></span>
            </div>
          </Link>;
        })}
      </section>
      <details className="trip-access">
        <summary><LockKeyhole size={15} aria-hidden="true" /> Tenho um código</summary>
        <form onSubmit={submit}>
          <label htmlFor="trip-code">Código da viagem</label>
          <div className="trip-access-controls">
            <input id="trip-code" type="password" value={code} maxLength={100} autoComplete="off" onChange={(event) => setCode(event.target.value)} required />
            <button className="button button-primary" type="submit" disabled={pending}>{pending ? 'Verificando…' : 'Acessar'}</button>
          </div>
          {error && <p role="alert">{error}</p>}
        </form>
      </details>
      <span className="visually-hidden" role="status">{revealed && 'Viagem desbloqueada e disponível na seleção.'}</span>
    </main>
  </div>;
}
