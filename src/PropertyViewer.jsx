import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ExternalLink, Heart, House, MapPin, Sparkles, Star, X } from 'lucide-react';
import { Link } from 'react-router';
import { Price } from './components';
import { absoluteScoreOf, airbnbLink, brlExact, costBenefitOf, number, qualityTierOf, scoreTier, tierOf } from './data/catalogo';
import { useTrip } from './data/viagens';
import PropertyPhotos from './PropertyPhotos';
import usePagedMotion from './usePagedMotion';

const shortCriteria = {
  estrutura_conforto: 'Conforto',
  lazer_convivencia: 'Lazer',
  capacidade_distribuicao: 'Capacidade',
  localizacao: 'Localização',
  confiabilidade_anuncio: 'Confiança',
  conservacao_estetica: 'Conservação',
  localizacao_entorno: 'Localização',
  acomodacao_descanso: 'Descanso',
  infraestrutura_praticidade: 'Infraestrutura',
  convivencia_lazer: 'Convivência',
  conservacao_limpeza: 'Conservação',
  confiabilidade_hospedagem: 'Confiança',
};

export default function PropertyViewer({ listings, initialIndex, previewPath, onActive, onClose }) {
  const trip = useTrip();
  const dialog = useRef(null);
  const scroll = useRef(null);
  const closeButton = useRef(null);
  const [liked, setLiked] = useState(() => new Set());

  useLayoutEffect(() => {
    const modal = dialog.current;
    modal.showModal();
    closeButton.current.focus({ preventScroll: true });
    return () => modal.close();
  }, []);

  const { page: active, move, dragHandlers } = usePagedMotion(scroll, { axis: 'y', initial: initialIndex, count: listings.length });
  useEffect(() => { onActive(listings[active].id); }, [active, listings, onActive]);

  function keyboard(event) {
    const movement = { ArrowDown: 1, PageDown: 1, ArrowUp: -1, PageUp: -1 }[event.key];
    if (!movement) return;
    event.preventDefault();
    if (!event.repeat) move(movement);
  }

  function toggleLike(id) {
    setLiked((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return <dialog className="explore-dialog" ref={dialog} aria-labelledby="explore-title" onKeyDown={keyboard}
    onCancel={(event) => { event.preventDefault(); onClose(); }}>
    <header className="explore-toolbar">
      <div className="explore-toolbar-inner">
        <button className="explore-close" type="button" ref={closeButton} onClick={onClose} aria-label="Fechar exploração"><X size={20} aria-hidden="true" /></button>
        <h2 id="explore-title">Explorar imóveis</h2>
        <p className="explore-position" aria-live="polite">{active + 1} de {listings.length}</p>
        <nav className="explore-nav" aria-label="Percorrer imóveis">
          <button type="button" onClick={() => move(-1)} disabled={active === 0} aria-label="Imóvel anterior"><ArrowUp size={15} aria-hidden="true" /> Anterior</button>
          <button type="button" onClick={() => move(1)} disabled={active === listings.length - 1} aria-label="Próximo imóvel">Próximo <ArrowDown size={15} aria-hidden="true" /></button>
        </nav>
      </div>
    </header>
    <div className="explore-scroll" ref={scroll} {...dragHandlers}>
      {listings.map((listing, index) => {
        if (Math.abs(index - active) > 2) return <article key={listing.id} className="explore-page" data-index={index} aria-hidden="true" />;
        const finalScore = costBenefitOf(listing);
        const finalTier = Number.isFinite(finalScore) ? tierOf(listing) : 'sem-classificacao';
        const quality = absoluteScoreOf(listing);
        const scores = listing.evaluation?.scores ?? {};
        const facts = [listing.city, listing.bedrooms != null && `${listing.bedrooms} ${listing.bedrooms === 1 ? 'quarto' : 'quartos'}`,
          listing.beds != null && `${listing.beds} ${listing.beds === 1 ? 'cama' : 'camas'}`, listing.bathrooms].filter(Boolean);
        return <article className="explore-page" key={listing.id} data-index={index} aria-label={listing.title}>
          <div className="explore-property" inert={index !== active}>
            <PropertyPhotos listing={listing} className="explore-photo" priority={index === active} eager={Math.abs(index - active) < 2} />
            <div className="explore-info">
              <div className="explore-main-info">
                {facts.length > 0 && <p className="explore-facts"><MapPin size={14} aria-hidden="true" />{facts.join(' · ')}</p>}
                <h3>{listing.title}</h3>
                {listing.airbnbRating != null && <p className="explore-metrics"><Star size={14} aria-hidden="true" /> {number(listing.airbnbRating)} Airbnb{listing.reviewCount != null ? ` · ${listing.reviewCount} ${listing.reviewCount === 1 ? 'avaliação' : 'avaliações'}` : ''}</p>}
                {listing.evaluation?.summary && <p className="explore-summary">{listing.evaluation.summary}</p>}
                {!listing.evaluation && <p className="explore-summary">Avaliação GPT pendente</p>}
                {listing.evaluation && <ul className="explore-scores" aria-label="Notas da avaliação">
                  <li className={`explore-score-badge explore-final tier-${finalTier}`}>
                    <span>Nota Final</span>
                    <strong>{number(finalScore)}{Number.isFinite(finalScore) && <small>/10</small>}</strong>
                    {finalTier === 'estrelado' && <Sparkles className="explore-final-stars" size={18} aria-hidden="true" />}
                  </li>
                  <li className={`explore-score-badge tier-${Number.isFinite(quality) ? qualityTierOf(listing) : 'sem-classificacao'}`}>
                    <span>Qualidade</span>
                    <strong>{number(quality)}{Number.isFinite(quality) && <small>/10</small>}</strong>
                  </li>
                  {trip.criteria.map(({ id, label }) => <li key={id} className={`explore-criterion tier-${scoreTier(scores[id])}`} title={label}>
                    <strong>{number(scores[id])}</strong><span aria-hidden="true">{shortCriteria[id] ?? label}</span><span className="visually-hidden">{label}</span>
                  </li>)}
                </ul>}
              </div>
              <div className="explore-footer">
                <div className="explore-price"><strong>{listing.price == null ? 'Preço a confirmar' : <Price value={listing.price} />}</strong>
                  {listing.perPerson != null && <span>{brlExact(listing.perPerson)} por pessoa</span>}
                </div>
                <div className="explore-actions">
                  <button type="button" className="explore-icon explore-like" aria-label="Curtir" aria-pressed={liked.has(listing.id)} onClick={() => toggleLike(listing.id)}>
                    <Heart size={20} aria-hidden="true" />
                  </button>
                  <Link className="explore-action" to={trip.path(`/imoveis/${listing.id}`)} state={{ from: previewPath(listing.id) }}><House size={17} aria-hidden="true" /> Detalhes</Link>
                  <a className="explore-action explore-airbnb" href={airbnbLink(listing.id, trip.metadata)} target="_blank" rel="noreferrer">Airbnb <ExternalLink size={15} aria-hidden="true" /></a>
                </div>
              </div>
            </div>
          </div>
        </article>;
      })}
    </div>
  </dialog>;
}
