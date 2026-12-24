import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ExternalLink, Heart, House, MapPin, Sparkles, Star, X } from 'lucide-react';
import { Link } from 'react-router';
import { Price } from './components';
import { EvaluationBadges } from './BetaBadge';
import { absoluteScoreOf, airbnbLink, brlExact, costBenefitOf, finalScoreTierOf, number, qualityScoreTierOf, scoreTier } from './data/catalogo';
import { avaliacaoDaSessao, chaveAjustesDaSessao, lerAjustesDaSessao } from './data/ajustes-avaliacao.mjs';
import { useTrip } from './data/viagens';
import ExploreEvaluation from './ExploreEvaluation';
import PropertyPhotos from './PropertyPhotos';
import usePagedMotion from './usePagedMotion';
import usePropertyReview from './usePropertyReview';
import FavoriteTag from './FavoriteTag';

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

export default function PropertyViewer({ listings, initialIndex, listingInteractions, profileId, previewPath, onActive, onClose }) {
  const trip = useTrip();
  const dialog = useRef(null);
  const scroll = useRef(null);
  const closeButton = useRef(null);
  const scoreTrigger = useRef(null);
  const { interactions, likeCounts, favoriteProfiles, toggle } = listingInteractions;
  const [selection, setSelection] = useState(null);
  const [previousListings, setPreviousListings] = useState(listings);

  useLayoutEffect(() => {
    const modal = dialog.current;
    modal.showModal();
    closeButton.current.focus({ preventScroll: true });
    return () => modal.close();
  }, []);

  const { page, goTo, move, dragHandlers } = usePagedMotion(scroll, { axis: 'y', initial: initialIndex, count: listings.length });
  const reordered = previousListings !== listings;
  const active = reordered ? Math.max(0, listings.findIndex(({ id }) => id === previousListings[page]?.id)) : page;
  useLayoutEffect(() => {
    if (!reordered) return;
    goTo(active, false);
    setPreviousListings(listings);
  }, [active, goTo, listings, reordered]);
  const activeListing = listings[active];
  const sessionKey = chaveAjustesDaSessao(trip.id, activeListing.id);
  const adjustments = useMemo(() => lerAjustesDaSessao(sessionKey), [sessionKey]);
  const needsReview = activeListing.evaluation && (selection || Object.keys(adjustments).length > 0);
  const { review, failed, retry } = usePropertyReview(needsReview ? trip.reviewUrl(activeListing.id) : null);
  const session = avaliacaoDaSessao(review, activeListing, trip.parametrosClassificacao, adjustments);
  useEffect(() => { onActive(activeListing.id); }, [activeListing, onActive]);

  function openEvaluation(event, view) {
    scoreTrigger.current = event.currentTarget;
    setSelection(view);
  }

  function closeEvaluation() {
    setSelection(null);
    requestAnimationFrame(() => scoreTrigger.current?.focus({ preventScroll: true }));
  }

  function keyboard(event) {
    const movement = { ArrowDown: 1, PageDown: 1, ArrowUp: -1, PageUp: -1 }[event.key];
    if (!movement) return;
    event.preventDefault();
    if (!event.repeat) move(movement);
  }

  return <><dialog className="explore-dialog" ref={dialog} aria-labelledby="explore-title" onKeyDown={keyboard}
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
      {listings.map((item, index) => {
        if (Math.abs(index - active) > 2) return <article key={item.id} className="explore-page" data-index={index} aria-hidden="true" />;
        const listing = index === active ? session.listing : item;
        const finalScore = costBenefitOf(listing);
        const finalTier = finalScoreTierOf(listing);
        const quality = absoluteScoreOf(listing);
        const scores = listing.evaluation?.scores ?? {};
        const facts = [listing.city, listing.bedrooms != null && `${listing.bedrooms} ${listing.bedrooms === 1 ? 'quarto' : 'quartos'}`,
          listing.beds != null && `${listing.beds} ${listing.beds === 1 ? 'cama' : 'camas'}`, listing.bathrooms].filter(Boolean);
        return <article className="explore-page" key={listing.id} data-index={index} aria-label={listing.title}>
          <div className="explore-property" inert={index !== active}>
            <PropertyPhotos listing={listing} className="explore-photo" priority={index === active} eager={Math.abs(index - active) < 2}>
              <span className="photo-badges"><EvaluationBadges listing={listing} /><FavoriteTag profiles={favoriteProfiles[String(listing.id)]} profileId={profileId} /></span>
            </PropertyPhotos>
            <div className="explore-info">
              <div className="explore-main-info">
                {facts.length > 0 && <p className="explore-facts"><MapPin size={14} aria-hidden="true" /><span>{facts.join(' · ')}</span></p>}
                <h3>{listing.title}</h3>
                {listing.airbnbRating != null && <p className="explore-metrics"><Star size={14} aria-hidden="true" /> {number(listing.airbnbRating)} Airbnb{listing.reviewCount != null ? ` · ${listing.reviewCount} ${listing.reviewCount === 1 ? 'avaliação' : 'avaliações'}` : ''}</p>}
                {listing.evaluation?.summary && <p className="explore-summary">{listing.evaluation.summary}</p>}
                {!listing.evaluation && <p className="explore-summary">Avaliação GPT pendente</p>}
                {listing.evaluation && <ul className="explore-scores" aria-label="Notas da avaliação">
                  <li className="explore-score-item explore-score-wide">
                    <button type="button" className={`explore-score-button explore-score-badge explore-final tier-${finalTier}`}
                      aria-haspopup="dialog" data-page-drag onClick={(event) => openEvaluation(event, 'final')}>
                      <span>Nota Final</span>
                      <strong>{number(finalScore)}{Number.isFinite(finalScore) && <small>/10</small>}</strong>
                      {finalTier === 'estrelado' && <Sparkles className="explore-final-stars" size={18} aria-hidden="true" />}
                    </button>
                  </li>
                  <li className="explore-score-item explore-score-wide">
                    <button type="button" className={`explore-score-button explore-score-badge explore-quality tier-${qualityScoreTierOf(listing)}`}
                      aria-haspopup="dialog" data-page-drag onClick={(event) => openEvaluation(event, 'quality')}>
                      <span>Qualidade</span>
                      <strong>{number(quality)}{Number.isFinite(quality) && <small>/10</small>}</strong>
                    </button>
                  </li>
                  {trip.criteria.map(({ id, label }) => <li key={id} className="explore-score-item">
                    <button type="button" className={`explore-score-button explore-criterion tier-${scoreTier(scores[id])}`}
                      aria-haspopup="dialog" aria-label={`${label}, ${Number.isFinite(scores[id]) ? `${number(scores[id])} de 10` : 'sem nota'}`}
                      title={label} data-page-drag onClick={(event) => openEvaluation(event, id)}>
                      <strong>{number(scores[id])}</strong><span>{shortCriteria[id] ?? label}</span>
                    </button>
                  </li>)}
                </ul>}
              </div>
              <div className="explore-footer">
                <div className="explore-price"><strong>{listing.price == null ? 'Preço a confirmar' : <Price value={listing.price} />}</strong>
                  {listing.perPerson != null && <span>{brlExact(listing.perPerson)} por pessoa</span>}
                </div>
                <div className="explore-actions">
                  <button type="button" className="explore-icon explore-like" aria-label={`${interactions.get(String(listing.id))?.liked ? 'Descurtir' : 'Curtir'}; ${likeCounts[String(listing.id)] ?? 0} curtidas`} aria-pressed={Boolean(interactions.get(String(listing.id))?.liked)} onClick={() => toggle(listing.id, 'liked')}>
                    <Heart size={18} aria-hidden="true" /><span>{likeCounts[String(listing.id)] ?? 0}</span>
                  </button>
                  <button type="button" className="explore-icon explore-favorite" aria-label={interactions.get(String(listing.id))?.favorite ? 'Remover dos favoritos' : 'Adicionar aos favoritos'} aria-pressed={Boolean(interactions.get(String(listing.id))?.favorite)} onClick={() => toggle(listing.id, 'favorite')}>
                    <Star size={20} aria-hidden="true" />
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
  </dialog>
    {selection && <ExploreEvaluation listing={session.listing} review={session.review} failed={failed} retry={retry}
      selection={selection} onSelect={setSelection} onClose={closeEvaluation} from={previewPath(activeListing.id)} />}
  </>;
}
