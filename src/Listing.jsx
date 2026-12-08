import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Bath, BedDouble, CalendarDays, ChevronDown, ExternalLink, House, Image, ImageOff, MapPin, Star, Users, X } from 'lucide-react';
import { Link, useLocation, useParams } from 'react-router';
import { EmptyPage, PageTitle, Price, SectionTitle, SpecialCaseBadge, TierBadge } from './components';
import { airbnbLink, brlExact, classificationOf, criteria, eligibilityLabels, number, readableCriterionNames, tierOf } from './data/catalogo';
import { useTrip } from './data/viagens';

const confidence = { baixo: 'Baixa', medio: 'Média', alto: 'Alta', insuficiente: 'Insuficiente' };

function TextList({ title, items, tone }) {
  if (!items?.length) return null;
  return <div className={tone ? `text-list text-list-${tone}` : 'text-list'}><h3>{title}</h3><ul>{items.map((item, index) => <li key={`${index}-${item}`}>{readableCriterionNames(item)}</li>)}</ul></div>;
}

function ListingPhoto({ listing }) {
  const { screenshotUrl, coverUrl } = useTrip();
  const dialog = useRef(null);
  return <div className="detail-photo">
    {listing.hasPhoto ? <img src={coverUrl(listing)} alt={`Foto principal de ${listing.title}`} fetchPriority="high" /> : <div className="missing-photo"><ImageOff size={32} aria-hidden="true" /> Foto indisponível na captura</div>}
    {listing.hasScreenshot && <>
      <button className="button button-outline open-capture" type="button" onClick={() => dialog.current.showModal()}><Image size={17} aria-hidden="true" /> Ver tela inicial</button>
      <dialog className="capture-dialog" ref={dialog} aria-labelledby="capture-title" onClick={(event) => { if (event.target === dialog.current) dialog.current.close(); }}>
        <div className="capture-content">
          <header><h2 id="capture-title">Tela inicial do anúncio</h2><form method="dialog"><button className="icon-button" aria-label="Fechar captura"><X size={21} aria-hidden="true" /></button></form></header>
          <img src={screenshotUrl(listing.id)} alt={`Captura completa do anúncio ${listing.title}`} loading="lazy" />
        </div>
      </dialog>
    </>}
  </div>;
}

function BookingSummary({ listing, review }) {
  const { dates, nights, metadata } = useTrip();
  const metrics = [
    { icon: CalendarDays, value: dates },
    { icon: Users, value: metadata.hospedes ? `${metadata.hospedes} hóspedes na busca` : null },
    { icon: House, value: listing.bedrooms == null ? null : `${listing.bedrooms} ${listing.bedrooms === 1 ? 'quarto' : 'quartos'}` },
    { icon: BedDouble, value: listing.beds == null ? null : `${listing.beds} ${listing.beds === 1 ? 'cama' : 'camas'}` },
    { icon: Bath, value: listing.bathrooms },
  ];
  return <aside className="surface booking">
    <p className="booking-label">Preço total na busca</p>
    <div className="booking-price"><strong>{listing.price == null ? 'A confirmar' : <Price value={listing.price} />}</strong>{listing.price != null && nights && <span> / {nights} {nights === 1 ? 'noite' : 'noites'}</span>}</div>
    {listing.perPerson != null && <p className="booking-person">{brlExact(listing.perPerson)} por pessoa</p>}
    <div className="booking-facts">{metrics.filter(({ value }) => value != null).map(({ icon: Icon, value }) => <span key={value}><Icon size={17} aria-hidden="true" /> {value}</span>)}</div>
    {listing.airbnbRating != null && <div className="booking-rating"><Star size={17} aria-hidden="true" /> <strong>{number(listing.airbnbRating)}</strong><span>no Airbnb{listing.reviewCount != null ? ` · ${listing.reviewCount} ${listing.reviewCount === 1 ? 'avaliação' : 'avaliações'}` : ''}</span></div>}
    {review?.preco_considerado?.total_brl != null && <p className="booking-note">Preço usado na avaliação GPT: {brlExact(review.preco_considerado.total_brl)}{review.preco_considerado.provisorio ? ' (provisório)' : ''}.</p>}
    <a className="button button-primary" href={airbnbLink(listing.id, metadata)} target="_blank" rel="noreferrer">Abrir no Airbnb <ExternalLink size={16} aria-hidden="true" /></a>
    <p className="booking-note">Confira preço e disponibilidade atuais no anúncio.</p>
  </aside>;
}

function Classification({ listing, review }) {
  const classification = classificationOf(listing);
  const eligibility = review.elegibilidade;
  const status = eligibilityLabels[eligibility?.status] ?? eligibility?.status;
  return <section className="surface detail-panel">
    <SectionTitle title="Classificação geral"><TierBadge tier={tierOf(listing)} provisional={classification.provisorio} /></SectionTitle>
    <div className="classification-facts">
      <div><span>Pontuação ponderada</span><strong>{classification.pontuacao_geral == null ? '—' : `${number(classification.pontuacao_geral)}/10`}</strong></div>
      <div><span>Qualidade sem preço</span><strong>{classification.qualidade_sem_preco == null ? '—' : `${number(classification.qualidade_sem_preco)}/10`}</strong></div>
      <div><span>Cobertura ponderada</span><strong>{number(classification.cobertura * 100)}%</strong></div>
      {status && <div><span>Elegibilidade</span><strong>{status}</strong></div>}
    </div>
    <TextList title="Motivos da classificação" items={classification.motivos} />
    <TextList title="Alertas" items={classification.alertas} tone="negative" />
    <details className="detail-disclosure">
      <summary>Pendências e elegibilidade <ChevronDown size={18} aria-hidden="true" /></summary>
      <TextList title="Pendências da fórmula" items={classification.pendencias} />
      <TextList title="Motivos de elegibilidade" items={eligibility?.motivos} />
      <TextList title="Confirmações de elegibilidade" items={eligibility?.pendencias} />
    </details>
  </section>;
}

function CriterionDetails({ review }) {
  const { hasClassification, weights } = useTrip();
  return <section className="surface detail-panel">
    <SectionTitle title="Notas por critério" description="Selecione um critério para ver a justificativa e as evidências." />
    <div className="criterion-list">{criteria.map(({ id, label, weight }) => {
      const entry = review.criterios?.[id];
      return <details className="criterion" key={id}>
        <summary>
          <div><strong>{label}</strong><small>{[hasClassification && `Peso ${weights[id] ?? weight}%`, entry?.confianca && `Confiança ${confidence[entry.confianca]?.toLowerCase() ?? entry.confianca}`, entry?.provisorio && 'Nota provisória'].filter(Boolean).join(' · ')}</small></div>
          <span className="criterion-meter" aria-hidden="true"><span style={{ width: `${(entry?.nota ?? 0) * 10}%` }} /></span>
          <span className="criterion-score">{number(entry?.nota)}<small>{entry?.nota != null ? '/10' : ''}</small></span>
          <ChevronDown size={17} aria-hidden="true" />
        </summary>
        <div className="criterion-body">
          <p>{entry?.justificativa ?? 'Sem avaliação para este critério.'}</p>
          <TextList title="Pontos positivos" items={entry?.pontos_positivos} tone="positive" />
          <TextList title="Pontos negativos" items={entry?.pontos_negativos} tone="negative" />
          <TextList title="Evidências" items={entry?.evidencias} />
        </div>
      </details>;
    })}</div>
  </section>;
}

function ListingDetail({ listing, from }) {
  const trip = useTrip();
  const [review, setReview] = useState(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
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
  return <>
    <Link className="text-link back-link" to={from ?? trip.path('/imoveis')}><ArrowLeft size={17} aria-hidden="true" /> Voltar aos imóveis</Link>
    <PageTitle title={listing.title} description={location ? <span className="detail-location"><MapPin size={18} aria-hidden="true" />{location}</span> : undefined} />
    <div className="detail-grid"><ListingPhoto listing={listing} /><BookingSummary listing={listing} review={review} /></div>
    {listing.specialCases?.length > 0 && <section className="surface detail-panel page-section special-case-panel">
      <SectionTitle title={listing.specialCases.length === 1 ? 'Caso especial' : 'Casos especiais'} />
      {listing.specialCases.map(({ id, reason }) => <div key={id}><SpecialCaseBadge label={trip.specialCaseLabels[id]} /><p>{reason}</p></div>)}
    </section>}
    {review ? <div className="detail-sections">
      {classificationOf(listing) && <Classification listing={listing} review={review} />}
      {opinion && <section className="surface detail-panel">
        <SectionTitle title="Parecer do GPT" />
        <p className="opinion-summary">{opinion.resumo}</p>
        {opinion.experiencia_esperada && <p>{opinion.experiencia_esperada}</p>}
        <div className="opinion-grid">
          <TextList title="Pontos positivos" items={opinion.principais_pontos_positivos} tone="positive" />
          <TextList title="Pontos negativos" items={opinion.principais_pontos_negativos} tone="negative" />
        </div>
        <details className="detail-disclosure">
          <summary>Diferenciais, riscos e pendências <ChevronDown size={18} aria-hidden="true" /></summary>
          <TextList title="Diferenciais" items={opinion.diferenciais} />
          <TextList title="Riscos" items={opinion.riscos} tone="negative" />
          <TextList title="Divergências" items={opinion.divergencias} />
          <TextList title="Pendências" items={opinion.pendencias} />
        </details>
      </section>}
      <CriterionDetails review={review} />
      {visual && <section className="surface detail-panel"><SectionTitle title="Análise visual" /><TextList title="Ambientes identificados" items={visual.ambientes_identificados} /><TextList title="Observações" items={visual.observacoes} /><TextList title="Limitações" items={visual.limitacoes} /></section>}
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
