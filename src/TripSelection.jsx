import { useEffect, useState } from 'react';
import { ArrowRight, CalendarDays, ClipboardCheck, House, KeyRound, LogOut, MapPin, Waves } from 'lucide-react';
import { Link } from 'react-router';
import { useTripAccess } from './TripAccess';

export default function TripSelection() {
  const { group, profile, trips, loading, error, unlock, selectProfile, changeProfile, logout, setError } = useTripAccess();
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    document.title = group ? `${group.name} · Rogério BNB` : 'Acesso ao grupo · Rogério BNB';
  }, [group]);

  async function submit(event) {
    event.preventDefault();
    if (!code.trim() || submitting) return;
    setSubmitting(true);
    try {
      if (await unlock(code.trim())) setCode('');
    } finally {
      setSubmitting(false);
    }
  }

  return <div className="trip-selection">
    <header className="trip-selection-header">
      <Link className="brand" to="/" aria-label="Rogério BNB — início">
        <span className="brand-icon"><Waves size={23} aria-hidden="true" /></span>
        <span>Rogério<span className="brand-accent">BNB</span><small>Pesquisa de hospedagens</small></span>
      </Link>
      {group && <div className="trip-group-session">
        <span>Grupo <strong>{group.name}</strong>{profile && <> · Perfil <strong>{profile.name}</strong></>}</span>
        {profile && <button type="button" className="trip-logout" onClick={changeProfile}>Trocar perfil</button>}
        <button type="button" className="trip-logout" onClick={logout}><LogOut size={16} aria-hidden="true" /> Sair</button>
      </div>}
    </header>
    <main className={`trip-selection-main${!profile ? ' trip-login-main' : ''}`}>
      <div className="trip-selection-intro">
        <span className="eyebrow">Rogério BNB</span>
        <h1>{loading ? 'Carregando…' : !group ? 'Acesse seu grupo' : !profile ? 'Quem é você?' : 'Escolha uma viagem'}</h1>
        {!loading && !group && <p>Digite o código do grupo para continuar.</p>}
        {!loading && group && !profile && <p>Selecione seu perfil no grupo {group.name}. O perfil não precisa de senha.</p>}
      </div>
      {group?.easterEgg && <figure className="trip-easter-egg"><img src={group.easterEgg} alt={`Imagem surpresa do grupo ${group.name}`} /></figure>}
      {!loading && !group && <form className="trip-search trip-code-form" onSubmit={submit}>
        <label className="search-box"><KeyRound size={18} aria-hidden="true" /><input type="password" aria-label="Código do grupo"
          placeholder="Código do grupo" value={code} maxLength={100} autoComplete="current-password" spellCheck={false}
          onChange={(event) => { setCode(event.target.value); setError(''); }} /></label>
        <button className="trip-code-submit" type="submit" disabled={!code.trim() || submitting}>{submitting ? 'Acessando…' : 'Continuar'} <ArrowRight size={17} aria-hidden="true" /></button>
        {error && <p className="trip-access-error" role="alert">{error}</p>}
      </form>}
      {!loading && group && !profile && <>
        {group.profiles?.length ? <section className="profile-selection" aria-label={`Perfis do grupo ${group.name}`}>
          {group.profiles.map((item) => <button key={item.id} type="button" className="profile-choice" disabled={submitting}
            onClick={() => selectProfile(item.id)}>
            <span className="profile-avatar" aria-hidden="true"><img src={`/perfis/pessoas/${item.id}.jpg`} alt="" onError={(event) => event.currentTarget.remove()} />{item.initials}</span>
            <span>{item.name}</span>
          </button>)}
        </section> : <p className="muted" role="status">Os perfis deste grupo serão adicionados em breve.</p>}
        {error && <p className="trip-access-error profile-error" role="alert">{error}</p>}
      </>}
      {group && profile && <>
        <section className="trip-selection-rail" aria-label={`Viagens do grupo ${group.name}`}>
          {trips.map((trip) => {
            const heroListing = trip.byId.get(trip.heroListingId);
            const photo = trip.photo ?? (heroListing?.hasPhoto ? trip.coverUrl(heroListing) : null);
            const evaluated = trip.listings.filter(({ evaluation }) => evaluation).length;
            return <Link className="trip-choice surface" key={trip.id} to={trip.path()}>
              <div className="trip-choice-image">
                {photo ? <img src={photo} alt="" /> : <CalendarDays size={34} aria-hidden="true" />}
              </div>
              <div className="trip-choice-content">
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
        {trips.length === 0 && <p className="muted" role="status">Ainda não há viagens para este grupo.</p>}
      </>}
    </main>
  </div>;
}
