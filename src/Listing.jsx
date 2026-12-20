import { useState } from 'react';
import { ArrowLeft, Bath, BedDouble, CalendarDays, ChevronDown, ExternalLink, Heart, House, MapPin, Star, Users } from 'lucide-react';
import { Link, useLocation, useParams } from 'react-router';
import { EmptyPage, PageTitle, Price, SectionTitle, SpecialCaseBadge, TextList } from './components';
import BetaBadge, { PriceBadge } from './BetaBadge';
import { absoluteScoreOf, airbnbLink, brlExact, classificationOf, confidenceLabels, costBenefitOf, eligibilityLabels, number, readableClassificationReason, scoreTier, tierOf } from './data/catalogo';
import { useTrip } from './data/viagens';
import { avaliacaoDaSessao, chaveAjustesDaSessao, lerAjustesDaSessao, precisaRevisao } from './data/ajustes-avaliacao.mjs';
import PropertyPhotos from './PropertyPhotos';
import usePropertyReview from './usePropertyReview';
import { useTripAccess } from './TripAccess';
import useListingInteractions from './useListingInteractions';

function BookingSummary({ listing, summary }) {
  const { dates, nights, metadata } = useTrip();
  const metrics = [
    { icon: CalendarDays, value: dates },
    { icon: Users, value: metadata.hospedes ? `${metadata.hospedes} hóspedes na busca` : null },
    { icon: House, value: listing.bedrooms == null ? null : `${listing.bedrooms} ${listing.bedrooms === 1 ? 'quarto' : 'quartos'}` },
    { icon: BedDouble, value: listing.beds == null ? null : `${listing.beds} ${listing.beds === 1 ? 'cama' : 'camas'}` },
    { icon: Bath, value: listing.bathrooms },
  ];
  return <aside className="surface booking">
    <div className="booking-prices">
      <div>
        <p className="booking-label">Preço total na busca</p>
        <p className="booking-price"><strong>{listing.price == null ? 'A confirmar' : <Price value={listing.price} />}</strong>{listing.price != null && nights && <span> / {nights} {nights === 1 ? 'noite' : 'noites'}</span>}</p>
      </div>
      {listing.perPerson != null && <div className="booking-person"><p className="booking-label">Por pessoa</p><strong>{brlExact(listing.perPerson)}</strong></div>}
    </div>
    <h2 className="mobile-stay-title">Sobre a estadia</h2>
    <div className="booking-facts">{metrics.filter(({ value }) => value != null).map(({ icon: Icon, value }) => <span key={value}><Icon size={17} aria-hidden="true" /> {value}</span>)}</div>
    {listing.airbnbRating != null && <div className="booking-rating"><Star size={17} aria-hidden="true" /> <strong>{number(listing.airbnbRating)}</strong><span>no Airbnb{listing.reviewCount != null ? ` · ${listing.reviewCount} ${listing.reviewCount === 1 ? 'avaliação' : 'avaliações'}` : ''}</span></div>}
    {summary && <details className="booking-opinion">
      <summary><span className="booking-summary">{summary}</span><ChevronDown size={15} aria-hidden="true" /></summary>
    </details>}
    <div className="booking-actions">
      <div className="mobile-booking-price">
        <strong>{listing.price == null ? 'Preço a confirmar' : <Price value={listing.price} />}</strong>
        {listing.perPerson != null && <span>{brlExact(listing.perPerson)} por pessoa</span>}
      </div>
      <a className="button button-primary" href={airbnbLink(listing.id, metadata)} target="_blank" rel="noreferrer">Abrir no Airbnb <ExternalLink size={16} aria-hidden="true" /></a>
      <p className="booking-note">Confira preço e disponibilidade atuais no anúncio.</p>
    </div>
  </aside>;
}

function Classification({ listing, review }) {
  const classification = classificationOf(listing);
  const costBenefit = costBenefitOf(listing);
  const absolute = absoluteScoreOf(listing);
  const eligibility = review.elegibilidade;
  const status = eligibilityLabels[eligibility?.status] ?? eligibility?.status;
  return <section className={`surface detail-panel classification-panel tier-${tierOf(listing)}`}>
    <SectionTitle title="Avaliação geral">
      <div className="evaluation-badges">
        {listing.evaluation?.provisional ? <BetaBadge /> : classification?.provisorio &&
          <span className="classification-provisional">Provisória</span>}
        <PriceBadge listing={listing} />
      </div>
    </SectionTitle>
    <div className="classification-facts" aria-live="polite">
      <div><span>Nota Final</span><strong>{Number.isFinite(costBenefit) ? `${number(costBenefit)}/10` : '—'}</strong></div>
      <div><span>Qualidade</span><strong>{Number.isFinite(absolute) ? `${number(absolute)}/10` : '—'}</strong></div>
      {Number.isFinite(classification?.cobertura) && <div><span>Cobertura ponderada</span><strong>{number(classification.cobertura * 100)}%</strong></div>}
      {status && <div><span>Elegibilidade</span><strong>{status}</strong></div>}
    </div>
    <TextList title="Fatores da avaliação" items={classification?.motivos?.map(readableClassificationReason)} />
    <TextList title="Alertas" items={classification?.alertas?.map(readableClassificationReason)} tone="negative" />
    {(classification?.pendencias?.length > 0 || eligibility?.motivos?.length > 0 || eligibility?.pendencias?.length > 0) && <details className="detail-disclosure">
      <summary className="button button-outline">Pendências e elegibilidade <ChevronDown size={18} aria-hidden="true" /></summary>
      <TextList title="Pendências da fórmula" items={classification?.pendencias?.map(readableClassificationReason)} />
      <TextList title="Motivos de elegibilidade" items={eligibility?.motivos} />
      <TextList title="Confirmações de elegibilidade" items={eligibility?.pendencias} />
    </details>}
  </section>;
}

function CriterionEdit({ entry, original, onSave, onReset }) {
  const [nota, setNota] = useState(entry.nota ?? '');
  const [nivel, setNivel] = useState(() => entry.confianca === 'insuficiente' && !Object.hasOwn(entry, 'ajusteDaSessao')
    ? 'medio' : entry.confianca);
  const [observacao, setObservacao] = useState(entry.ajusteDaSessao ?? '');
  const [salvo, setSalvo] = useState(false);
  const semNota = nivel === 'insuficiente';
  return <form className="criterion-edit" onSubmit={(event) => {
    event.preventDefault();
    if (nota === '' && !semNota) return;
    onSave({ nota: semNota ? null : Number(nota), confianca: nivel, observacao: observacao.trim() });
    setSalvo(true);
  }}>
    <h4>Ajustar nesta sessão</h4>
    <div className="criterion-edit-fields">
      <label>Nota (0 a 10)<input type="number" min="0" max="10" step="0.5" required={!semNota} disabled={semNota} value={semNota ? '' : nota}
        onChange={(event) => { setNota(event.target.value); setSalvo(false); }} /></label>
      <label>Confiança<select value={nivel} onChange={(event) => { setNivel(event.target.value); setSalvo(false); }}>
        <option value="baixo">Baixa</option><option value="medio">Média</option><option value="alto">Alta</option>
        <option value="insuficiente">Insuficiente (sem nota)</option>
      </select></label>
      <label className="criterion-edit-observation">Evidência ou observação (opcional)
        <input value={observacao} maxLength={500} onChange={(event) => { setObservacao(event.target.value); setSalvo(false); }} />
      </label>
    </div>
    <div className="criterion-edit-actions">
      <button type="submit" className="button button-primary">Salvar ajuste</button>
      {Object.hasOwn(entry, 'ajusteDaSessao') && <button type="button" className="button button-outline" onClick={() => {
        onReset();
        setNota(original.nota ?? '');
        setNivel(original.confianca === 'insuficiente' ? 'medio' : original.confianca);
        setObservacao('');
        setSalvo(false);
      }}>Restaurar parecer</button>}
      <small role="status">{salvo ? 'Ajuste aplicado nesta sessão.' : 'Salvo apenas nesta sessão do navegador.'}</small>
    </div>
  </form>;
}

function CriterionDetails({ review, originalReview, scores, provisional, onEdit }) {
  const { hasClassification, criteria } = useTrip();
  const [selected, setSelected] = useState(null);
  const criterion = criteria.find(({ id }) => id === selected);
  const entry = review?.criterios?.[selected];
  const original = originalReview?.criterios?.[selected];
  return <section className="surface detail-panel criterion-panel">
    <SectionTitle title="Notas por critério">{provisional && <BetaBadge />}</SectionTitle>
    <div className="criterion-list">{criteria.map(({ id, label }) => {
      const item = review?.criterios?.[id];
      const note = item ? item.nota : scores?.[id];
      const adjusted = item && Object.hasOwn(item, 'ajusteDaSessao');
      return <button type="button" className={`criterion tier-${scoreTier(note)}`} key={id}
        aria-expanded={selected === id} aria-controls="criterion-reasons"
        onClick={() => setSelected(selected === id ? null : id)}>
        <strong className="criterion-score">{number(note)}{note != null && <small>/10</small>}</strong>
        <span>{label}</span>
        {(precisaRevisao(item) || adjusted) && <span className="criterion-confidence">{precisaRevisao(item)
          ? `Confiança ${confidenceLabels[item.confianca].toLowerCase()}` : 'Ajuste da sessão'}</span>}
        <span className="criterion-meter" aria-hidden="true"><span style={{ width: `${(note ?? 0) * 10}%` }} /></span>
        <ChevronDown size={15} aria-hidden="true" />
      </button>;
    })}</div>
    <div className={`criterion-body tier-${scoreTier(entry ? entry.nota : scores?.[selected])}`} id="criterion-reasons" hidden={!criterion}>
      {criterion && <>
        <h3>{criterion.label}</h3>
        <small>{[hasClassification && `Peso ${criterion.weight}%`, entry?.confianca && `Confiança ${confidenceLabels[entry.confianca] ?? entry.confianca}`, entry?.provisorio && 'Nota provisória'].filter(Boolean).join(' · ')}</small>
        <p>{entry && Object.hasOwn(entry, 'ajusteDaSessao') && <strong>Parecer original · </strong>}
          {entry?.justificativa ?? (review ? 'Sem justificativa para este critério.' : 'Justificativa indisponível.')}</p>
        <TextList title="Pontos positivos" items={entry?.pontos_positivos} tone="positive" />
        <TextList title="Pontos negativos" items={entry?.pontos_negativos} tone="negative" />
        <TextList title="Evidências" items={entry?.evidencias} />
        {precisaRevisao(original) && <CriterionEdit key={selected} entry={entry} original={original}
          onSave={(ajuste) => onEdit(selected, ajuste)} onReset={() => onEdit(selected, null)} />}
      </>}
    </div>
  </section>;
}

function ListingDetail({ listing, from }) {
  const trip = useTrip();
  const { review, failed, retry } = usePropertyReview(listing.evaluation ? trip.reviewUrl(listing.id) : null);
  return <ListingPresentation listing={listing} from={from} review={review} failed={failed} retry={retry} />;
}

export function ListingPresentation({ listing, from, review, failed, retry }) {
  const trip = useTrip();
  const { profile } = useTripAccess();
  const { interactions, likeCounts, favoriteNames, toggle } = useListingInteractions(profile);
  const [analysisOpen, setAnalysisOpen] = useState(false);
  const sessionKey = chaveAjustesDaSessao(trip.id, listing.id);
  const [ajustes, setAjustes] = useState(() => lerAjustesDaSessao(sessionKey));

  function editCriterion(id, ajuste) {
    const next = { ...ajustes };
    if (ajuste) next[id] = ajuste;
    else delete next[id];
    setAjustes(next);
    try {
      if (Object.keys(next).length) sessionStorage.setItem(sessionKey, JSON.stringify(next));
      else sessionStorage.removeItem(sessionKey);
    } catch { /* O ajuste continua disponível enquanto a página estiver aberta. */ }
  }

  const session = avaliacaoDaSessao(review, listing, trip.parametrosClassificacao, ajustes);

  const opinion = review?.parecer;
  const visual = review?.analise_visual;
  const location = [listing.city, listing.type].filter(Boolean).join(' · ');
  const fromViewer = new URLSearchParams(from?.split('?')[1]).has('imovel');
  const interaction = interactions.get(String(listing.id)) ?? { liked: false, favorite: false };
  const listingFavoriteNames = favoriteNames[String(listing.id)] ?? [];
  return <>
    <div className="listing-backbar">
      <Link className="text-link back-link" to={from ?? trip.path('/imoveis')} state={from ? { returnToListing: listing.id } : undefined}>
        <ArrowLeft size={17} aria-hidden="true" /> {fromViewer ? 'Voltar à exploração' : 'Voltar aos imóveis'}
      </Link>
    </div>
    <div className="listing-heading">
      <PageTitle title={listing.title} description={location ? <span className="detail-location"><MapPin size={18} aria-hidden="true" />{location}</span> : undefined} />
    </div>
    <div className="listing-social-actions">
      {listingFavoriteNames.length > 0 && <span className="favorite-tag" title={`Favoritado por: ${listingFavoriteNames.join(', ')}`} aria-label={`Favoritado por: ${listingFavoriteNames.join(', ')}`}><Star size={14} aria-hidden="true" /> Favoritado</span>}
      <button type="button" className="listing-social-button listing-like" aria-pressed={interaction.liked}
        aria-label={`${interaction.liked ? 'Descurtir' : 'Curtir'}; ${likeCounts[String(listing.id)] ?? 0} curtidas`} onClick={() => toggle(listing.id, 'liked')}>
        <Heart size={18} aria-hidden="true" /><span>{likeCounts[String(listing.id)] ?? 0}</span>
      </button>
      <button type="button" className="listing-social-button listing-favorite" aria-pressed={interaction.favorite}
        aria-label={interaction.favorite ? 'Remover dos favoritos' : 'Adicionar aos favoritos'} onClick={() => toggle(listing.id, 'favorite')}>
        <Star size={18} aria-hidden="true" /><span>{interaction.favorite ? 'Favoritado por você' : 'Favoritar'}</span>
      </button>
    </div>
    <div className="detail-grid">
      <PropertyPhotos listing={listing} className="detail-photo" priority expandable />
      {listing.evaluation && <CriterionDetails review={session.review} originalReview={review}
        scores={listing.evaluation.scores} provisional={listing.evaluation.provisional} onEdit={editCriterion} />}
      <BookingSummary listing={listing} summary={opinion?.resumo ?? listing.evaluation?.summary} />
    </div>
    {listing.specialCases?.length > 0 && <section className="surface detail-panel page-section special-case-panel">
      <SectionTitle title={listing.specialCases.length === 1 ? 'Caso especial' : 'Casos especiais'} />
      {listing.specialCases.map(({ id, reason }) => <div key={id}><SpecialCaseBadge label={trip.specialCaseLabels[id]} /><p>{reason}</p></div>)}
    </section>}
    {review ? <div className="detail-sections">
      {session.listing.evaluation?.classification && <Classification listing={session.listing} review={session.review} />}
      {(opinion || visual) && <section className="surface detail-panel listing-analysis" data-expanded={analysisOpen}>
        <SectionTitle title="Análise detalhada" />
        <h2 className="mobile-analysis-heading"><button type="button" aria-expanded={analysisOpen} aria-controls="listing-analysis-content" onClick={() => setAnalysisOpen(!analysisOpen)}>
          Análise detalhada <ChevronDown size={18} aria-hidden="true" />
        </button></h2>
        <div id="listing-analysis-content">
        {opinion?.experiencia_esperada && <p>{opinion?.experiencia_esperada}</p>}
        <div className="opinion-grid">
          <TextList title="Pontos positivos" items={opinion?.principais_pontos_positivos} tone="positive" />
          <TextList title="Pontos negativos" items={opinion?.principais_pontos_negativos} tone="negative" />
        </div>
        {opinion && <details className="detail-disclosure">
          <summary>Diferenciais, riscos e pendências <ChevronDown size={18} aria-hidden="true" /></summary>
          <TextList title="Diferenciais" items={opinion?.diferenciais} />
          <TextList title="Riscos" items={opinion?.riscos} tone="negative" />
          <TextList title="Divergências" items={opinion?.divergencias} />
          <TextList title="Pendências" items={opinion?.pendencias} />
        </details>}
        <TextList title="Ambientes identificados" items={visual?.ambientes_identificados} />
        <TextList title="Observações visuais" items={visual?.observacoes} />
        <TextList title="Limitações" items={visual?.limitacoes} />
        </div>
      </section>}
    </div> : <section className="surface detail-panel page-section">
      {!listing.evaluation ? <SectionTitle title="Avaliação GPT pendente" description="O parecer aparecerá quando o lote deste imóvel for importado para esta viagem." /> : failed ? <>
        <SectionTitle title="Avaliação temporariamente indisponível" />
        <button className="button button-outline" type="button" onClick={retry}>Tentar novamente</button>
      </> : <p role="status">Carregando avaliação GPT…</p>}
    </section>}
  </>;
}

export default function Listing() {
  const trip = useTrip();
  const { id } = useParams();
  const { state } = useLocation();
  const listing = trip.byId.get(id);
  return listing ? <ListingDetail key={`${trip.id}/${id}`} listing={listing} from={state?.from} /> : <EmptyPage title="Imóvel não encontrado" description="Este identificador não consta na pesquisa atual." />;
}
