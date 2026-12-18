import { useLayoutEffect, useRef } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, Sparkles, X } from 'lucide-react';
import { Link } from 'react-router';
import { TextList } from './components';
import { EvaluationBadges } from './BetaBadge';
import { absoluteScoreOf, classificationOf, confidenceLabels, costBenefitOf, finalScoreTierOf, number, qualityScoreTierOf, readableClassificationReason, scoreTier } from './data/catalogo';
import { calcularQualidade } from './data/classificacao.mjs';
import { useTrip } from './data/viagens';

const signed = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2, signDisplay: 'exceptZero' });

function ScoreValue({ value }) {
  return Number.isFinite(value) ? <>{number(value)}<small>/10</small></> : '—';
}

function ReviewStatus({ failed, retry }) {
  return failed ? <div className="evaluation-status">
    <p role="status">O parecer está temporariamente indisponível.</p>
    <button type="button" className="explore-action" onClick={retry}>Tentar novamente</button>
  </div> : <p className="evaluation-status" role="status">Carregando parecer…</p>;
}

function EvaluationDetails({ title, children }) {
  return <details className="evaluation-disclosure">
    <summary>{title}<ChevronDown size={17} aria-hidden="true" /></summary>
    {children}
  </details>;
}

function CriterionOpinion({ criterion, listing, review, failed, retry, weighted }) {
  const entry = review?.criterios?.[criterion.id];
  const note = entry ? entry.nota : listing.evaluation.scores?.[criterion.id];
  const confidence = confidenceLabels[entry?.confianca];
  const adjusted = entry && Object.hasOwn(entry, 'ajusteDaSessao');
  return <>
    <div className="evaluation-metric">
      <strong>{Number.isFinite(note) ? <ScoreValue value={note} /> : 'Sem nota'}</strong>
      <div className="evaluation-tags">
        {weighted && <span>Peso {number(criterion.weight)}%</span>}
        {confidence && <span>Confiança {confidence.toLowerCase()}</span>}
        {entry?.provisorio && <span>Provisória</span>}
        {adjusted && <span>Ajuste da sessão</span>}
      </div>
    </div>
    {review ? <>
      <section className="evaluation-block">
        <h3>{adjusted ? 'Parecer original' : 'Parecer'}</h3>
        <p>{entry?.justificativa || 'Sem justificativa registrada para este critério.'}</p>
        {adjusted && entry.ajusteDaSessao && <p><strong>Observação da sessão</strong> {entry.ajusteDaSessao}</p>}
        <TextList heading="h4" title="Pontos positivos" items={entry?.pontos_positivos} tone="positive" />
        <TextList heading="h4" title="Pontos negativos" items={entry?.pontos_negativos} tone="negative" />
      </section>
      {entry?.evidencias?.length > 0 && <EvaluationDetails title="Evidências do parecer">
        <ul>{entry.evidencias.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}</ul>
      </EvaluationDetails>}
    </> : <ReviewStatus failed={failed} retry={retry} />}
  </>;
}

function QualityFormula({ listing, criteria, settings, onSelect }) {
  if (!settings) return <p className="evaluation-status">Esta viagem não calcula a nota de Qualidade.</p>;
  const { nota, soma, pesoUtilizado, cobertura, termos } = calcularQualidade(listing.evaluation.scores ?? {}, settings.pesos);
  return <>
    <div className="evaluation-metric">
      <strong><ScoreValue value={absoluteScoreOf(listing)} /></strong>
      {Number.isFinite(cobertura) && <div className="evaluation-tags"><span>{number(cobertura * 100)}% do peso avaliado</span></div>}
    </div>
    <section className="evaluation-block">
      <h3>Como a Qualidade é calculada</h3>
      <p>Multiplicamos cada nota pelo peso do critério e dividimos a soma pelo peso dos critérios com nota.</p>
      {nota != null && <p className="evaluation-calculation">
        <span>{number(soma)} ÷ {number(pesoUtilizado)}</span>
        <strong className="evaluation-calculation-result">≈ {number(nota)}</strong>
      </p>}
      <table className="evaluation-formula">
        <thead><tr><th scope="col">Critério</th><th scope="col">Nota</th><th scope="col">Peso</th><th scope="col">Nota × peso</th></tr></thead>
        <tbody>{criteria.map(({ id, label }) => {
          const term = termos[id];
          return term && <tr key={id} data-skipped={term.nota == null}>
            <th scope="row"><button type="button" onClick={() => onSelect(id)}>{label}<ChevronRight size={13} aria-hidden="true" /></button></th>
            <td className={`tier-${scoreTier(term.nota)}`}>
              {term.nota == null ? '—' : <span className="evaluation-formula-score">{number(term.nota)}</span>}
            </td>
            <td>{number(term.peso)}</td><td>{number(term.produto)}</td>
          </tr>;
        })}</tbody>
      </table>
      {cobertura < 1 && <p className="evaluation-note">Critérios sem nota ficam fora da média e reduzem a cobertura.</p>}
    </section>
  </>;
}

function FinalOpinion({ listing, review, failed, retry, tier }) {
  const opinion = review?.parecer;
  const classification = classificationOf(listing);
  const final = costBenefitOf(listing);
  const hasFinal = Number.isFinite(final);
  const priceEffect = classification?.ajuste_preco_aplicado;
  const tone = priceEffect > 0 ? 'positive' : priceEffect < 0 ? 'negative' : 'neutral';
  const experience = opinion?.experiencia_esperada || opinion?.resumo || listing.evaluation.summary;
  const reasons = classification?.motivos?.map(readableClassificationReason);
  const alerts = classification?.alertas?.map(readableClassificationReason);
  const pending = classification?.pendencias?.map(readableClassificationReason);
  return <>
    <div className="evaluation-final-summary">
      <div className="evaluation-final-primary">
        <div className={`explore-final evaluation-final-score tier-${tier}`}>
          <strong>{hasFinal ? <ScoreValue value={final} /> : 'Sem nota'}</strong>
          {tier === 'estrelado' && <Sparkles className="explore-final-stars" size={18} aria-hidden="true" />}
        </div>
        {hasFinal && classification?.provisorio && <div className="evaluation-tags"><span>Provisória</span></div>}
      </div>
      {hasFinal && Number.isFinite(priceEffect) && <dl className="evaluation-value">
        <div>
          <dt>Custo-benefício</dt>
          <dd data-tone={tone}>{signed.format(priceEffect)}</dd>
        </div>
        <div>
          <dt className="visually-hidden">Efeito na nota</dt>
          <dd>{tone === 'positive' ? 'O preço favoreceu a nota.' : tone === 'negative'
            ? 'O preço pesou contra a nota.' : 'O preço não alterou a nota.'}</dd>
        </div>
      </dl>}
    </div>
    <section className="evaluation-block">
      <h3>O que esperar da estadia</h3>
      {experience ? <p>{experience}</p> : review && <p>Sem resumo da estadia.</p>}
      {!review && <ReviewStatus failed={failed} retry={retry} />}
    </section>
    {(opinion?.principais_pontos_positivos?.length > 0 || opinion?.principais_pontos_negativos?.length > 0) &&
      <EvaluationDetails title="Pontos positivos e negativos">
        <TextList heading="h4" title="Pontos positivos" items={opinion.principais_pontos_positivos} tone="positive" />
        <TextList heading="h4" title="Pontos negativos" items={opinion.principais_pontos_negativos} tone="negative" />
      </EvaluationDetails>}
    {(reasons?.length > 0 || alerts?.length > 0 || pending?.length > 0) &&
      <EvaluationDetails title="Motivos, alertas e pendências">
        <TextList heading="h4" title="Fatores da avaliação" items={reasons} />
        <TextList heading="h4" title="Alertas" items={alerts} tone="negative" />
        <TextList heading="h4" title="Pendências da fórmula" items={pending} />
      </EvaluationDetails>}
  </>;
}

export default function ExploreEvaluation({ listing, review, failed, retry, selection, onSelect, onClose, from }) {
  const { criteria, path, parametrosClassificacao: settings } = useTrip();
  const dialog = useRef(null);
  const title = useRef(null);
  const body = useRef(null);
  const index = criteria.findIndex(({ id }) => id === selection);
  const criterion = criteria[index];
  const heading = criterion?.label ?? (selection === 'quality' ? 'Qualidade' : 'Nota Final');
  const tier = criterion ? scoreTier(listing.evaluation.scores?.[criterion.id])
    : selection === 'quality' ? qualityScoreTierOf(listing) : finalScoreTierOf(listing);

  useLayoutEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  useLayoutEffect(() => {
    body.current.scrollTop = 0;
    title.current.focus({ preventScroll: true });
  }, [selection]);

  return <dialog ref={dialog} className={`explore-evaluation tier-${tier}`} aria-labelledby="explore-evaluation-title"
    onCancel={(event) => { event.preventDefault(); onClose(); }}
    onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <header className="evaluation-header">
      <div>
        <div className="evaluation-heading">
          <h2 id="explore-evaluation-title" ref={title} tabIndex={-1}>{heading}</h2>
          <EvaluationBadges listing={listing} />
        </div>
        <p>{listing.title}</p>
      </div>
      <button className="explore-close" type="button" aria-label="Fechar avaliação" onClick={onClose}><X size={22} aria-hidden="true" /></button>
    </header>
    <div className="evaluation-content" key={selection} ref={body} tabIndex={0} role="region" aria-label="Detalhes da nota">
      {criterion ? <CriterionOpinion criterion={criterion} listing={listing} review={review} failed={failed} retry={retry} weighted={Boolean(settings)} />
        : selection === 'quality' ? <QualityFormula listing={listing} criteria={criteria} settings={settings} onSelect={onSelect} />
          : <FinalOpinion listing={listing} review={review} failed={failed} retry={retry} tier={tier} />}
    </div>
    {criterion ? <footer className="evaluation-footer evaluation-steps">
      <button className="explore-action" type="button" aria-label="Critério anterior" disabled={index === 0}
        onClick={() => onSelect(criteria[index - 1].id)}><ChevronLeft size={18} aria-hidden="true" /> Anterior</button>
      {settings && <button className="evaluation-text-button" type="button" aria-label="Ver fórmula da Qualidade" onClick={() => onSelect('quality')}>Fórmula</button>}
      <button className="explore-action" type="button" aria-label="Próximo critério" disabled={index === criteria.length - 1}
        onClick={() => onSelect(criteria[index + 1].id)}>Próximo <ChevronRight size={18} aria-hidden="true" /></button>
    </footer> : selection === 'final' && <footer className="evaluation-footer">
      <Link className="explore-action" to={path(`/imoveis/${listing.id}`)} state={{ from }}>Ver análise completa <ChevronRight size={17} aria-hidden="true" /></Link>
    </footer>}
  </dialog>;
}
