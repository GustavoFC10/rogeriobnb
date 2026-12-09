import { useEffect, useState } from 'react';
import { ArrowLeft, Bath, BedDouble, CalendarDays, ChevronDown, ExternalLink, House, MapPin, Star, Users } from 'lucide-react';
import { Link, useLocation, useParams } from 'react-router';
import { EmptyPage, PageTitle, Price, SectionTitle, SpecialCaseBadge } from './components';
import { absoluteScoreOf, airbnbLink, brlExact, classificationOf, costBenefitOf, eligibilityLabels, number, qualityTierOf, readableClassificationReason, readableCriterionNames, scoreTier, tierOf } from './data/catalogo';
import { useTrip } from './data/viagens';
import PropertyPhotos from './PropertyPhotos';

const confidence = { baixo: 'Baixa', medio: 'Média', alto: 'Alta', insuficiente: 'Insuficiente' };

function TextList({ title, items, tone }) {
  if (!items?.length) return null;
  return <div className={tone ? `text-list text-list-${tone}` : 'text-list'}><h3>{title}</h3><ul>{items.map((item, index) => <li key={`${index}-${item}`}>{readableCriterionNames(item)}</li>)}</ul></div>;
}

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
    <SectionTitle title="Classificação geral">{classification?.provisorio && <span className="classification-provisional">Provisória</span>}</SectionTitle>
    <div className="classification-facts">
      <div><span>Pontuação considerando preço</span><strong>{Number.isFinite(costBenefit) ? `${number(costBenefit)}/10` : '—'}</strong></div>
      <div><span>Pontuação de qualidade</span><strong>{Number.isFinite(absolute) ? `${number(absolute)}/10` : '—'}</strong></div>
      <div><span>Faixa de qualidade</span><strong>{qualityTierOf(listing)}</strong></div>
      {Number.isFinite(classification?.cobertura) && <div><span>Cobertura ponderada</span><strong>{number(classification.cobertura * 100)}%</strong></div>}
      {status && <div><span>Elegibilidade</span><strong>{status}</strong></div>}
    </div>
    <TextList title="Motivos da classificação" items={classification?.motivos?.map(readableClassificationReason)} />
    <TextList title="Alertas" items={classification?.alertas} tone="negative" />
    {(classification?.pendencias?.length > 0 || eligibility?.motivos?.length > 0 || eligibility?.pendencias?.length > 0) && <details className="detail-disclosure">
      <summary className="button button-outline">Pendências e elegibilidade <ChevronDown size={18} aria-hidden="true" /></summary>
      <TextList title="Pendências da fórmula" items={classification?.pendencias} />
      <TextList title="Motivos de elegibilidade" items={eligibility?.motivos} />
      <TextList title="Confirmações de elegibilidade" items={eligibility?.pendencias} />
    </details>}
  </section>;
}

function CriterionDetails({ review, scores }) {
  const { hasClassification, criteria } = useTrip();
  const [selected, setSelected] = useState(null);
  const criterion = criteria.find(({ id }) => id === selected);
  const entry = review?.criterios?.[selected];
  return <section className="surface detail-panel criterion-panel">
    <SectionTitle title="Notas por critério" />
    <div className="criterion-list">{criteria.map(({ id, label }) => {
      const note = review?.criterios?.[id]?.nota ?? scores?.[id];
      return <button type="button" className={`criterion tier-${scoreTier(note)}`} key={id}
        aria-expanded={selected === id} aria-controls="criterion-reasons"
        onClick={() => setSelected(selected === id ? null : id)}>
        <strong className="criterion-score">{number(note)}{note != null && <small>/10</small>}</strong>
        <span>{label}</span>
        <span className="criterion-meter" aria-hidden="true"><span style={{ width: `${(note ?? 0) * 10}%` }} /></span>
        <ChevronDown size={15} aria-hidden="true" />
      </button>;
    })}</div>
    <div className={`criterion-body tier-${scoreTier(entry?.nota ?? scores?.[selected])}`} id="criterion-reasons" hidden={!criterion}>
      {criterion && <>
        <h3>{criterion.label}</h3>
        <small>{[hasClassification && `Peso ${criterion.weight}%`, entry?.confianca && `Confiança ${confidence[entry.confianca] ?? entry.confianca}`, entry?.provisorio && 'Nota provisória'].filter(Boolean).join(' · ')}</small>
        <p>{entry?.justificativa ?? (review ? 'Sem justificativa para este critério.' : 'Justificativa indisponível.')}</p>
        <TextList title="Pontos positivos" items={entry?.pontos_positivos} tone="positive" />
        <TextList title="Pontos negativos" items={entry?.pontos_negativos} tone="negative" />
        <TextList title="Evidências" items={entry?.evidencias} />
      </>}
    </div>
  </section>;
}

function ListingDetail({ listing, from }) {
  const trip = useTrip();
  const [review, setReview] = useState(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [analysisOpen, setAnalysisOpen] = useState(false);
  useEffect(() => {
    if (!listing.evaluation) return;
    const controller = new AbortController();
    fetch(trip.reviewUrl(listing.id), { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      })
      .then((value) => setReview(value))
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [listing, attempt, trip]);

  const opinion = review?.parecer;
  const visual = review?.analise_visual;
  const location = [listing.city, listing.type].filter(Boolean).join(' · ');
  const fromViewer = new URLSearchParams(from?.split('?')[1]).has('imovel');
  return <>
    <div className="listing-backbar">
      <Link className="text-link back-link" to={from ?? trip.path('/imoveis')} state={from ? { returnToListing: listing.id } : undefined}>
        <ArrowLeft size={17} aria-hidden="true" /> {fromViewer ? 'Voltar à exploração' : 'Voltar aos imóveis'}
      </Link>
    </div>
    <div className="listing-heading">
      <PageTitle title={listing.title} description={location ? <span className="detail-location"><MapPin size={18} aria-hidden="true" />{location}</span> : undefined} />
    </div>
    <div className="detail-grid">
      <PropertyPhotos listing={listing} className="detail-photo" priority />
      {listing.evaluation && <CriterionDetails review={review} scores={listing.evaluation.scores} />}
      <BookingSummary listing={listing} summary={opinion?.resumo ?? listing.evaluation?.summary} />
    </div>
    {listing.specialCases?.length > 0 && <section className="surface detail-panel page-section special-case-panel">
      <SectionTitle title={listing.specialCases.length === 1 ? 'Caso especial' : 'Casos especiais'} />
      {listing.specialCases.map(({ id, reason }) => <div key={id}><SpecialCaseBadge label={trip.specialCaseLabels[id]} /><p>{reason}</p></div>)}
    </section>}
    {review ? <div className="detail-sections">
      {listing.evaluation?.classification && <Classification listing={listing} review={review} />}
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
        <button className="button button-outline" type="button" onClick={() => { setFailed(false); setAttempt(attempt + 1); }}>Tentar novamente</button>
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
