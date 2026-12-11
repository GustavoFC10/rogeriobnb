import { useLayoutEffect, useRef } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { Link } from 'react-router';
import { TextList } from './components';
import { absoluteScoreOf, brlExact, classificationOf, confidenceLabels, costBenefitOf, finalScoreTierOf, number, qualityScoreTierOf, readableClassificationReason, scoreTier } from './data/catalogo';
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

function PriceAdjustment({ listing, review, settings, onSelect }) {
  const classification = classificationOf(listing);
  const quality = absoluteScoreOf(listing);
  const final = costBenefitOf(listing);
  const adjustment = classification?.ajuste_preco_aplicado;
  const hasAdjustment = Number.isFinite(adjustment);
  const { k = 0, r0 = 0 } = settings?.ajustePreco ?? {};
  const total = review?.preco_considerado?.total_brl;
  const reference = settings ? settings.tetoTotal * r0 : null;
  const scale = hasAdjustment ? Math.max(1, k * Math.max(r0, 1 - r0), Math.abs(adjustment)) : 1;
  const share = hasAdjustment ? adjustment / scale * 50 : 0;
  const tone = !hasAdjustment || !adjustment ? undefined : adjustment > 0 ? 'positive' : 'negative';
  const sum = quality + adjustment;
  const limited = hasAdjustment && Number.isFinite(quality) && (sum > 10 || sum < 0);
  const rounded = hasAdjustment && Number.isFinite(quality) && Number.isFinite(final) && !limited && Math.abs(sum - final) >= .005;
  const priceEffect = !Number.isFinite(quality) ? 'Uma nota de Qualidade é necessária para calcular a Nota Final.'
    : tone === 'positive' ? 'O preço aumentou a nota.' : tone === 'negative' ? 'O preço reduziu a nota.' : 'O preço não alterou a nota.';

  return <section className="evaluation-block">
    <div className="evaluation-block-title">
      <h3>Ajuste por preço</h3>
      {classification?.provisorio && <div className="evaluation-tags"><span>Provisória</span></div>}
    </div>
    <dl className="evaluation-equation">
      <div className={`tier-${qualityScoreTierOf(listing)}`}><dt>Qualidade</dt><dd className="evaluation-score-ink"><ScoreValue value={quality} /></dd></div>
      <div data-tone={tone}><dt>Ajuste</dt><dd>{hasAdjustment ? signed.format(adjustment) : '—'}</dd></div>
      <div><dt>Nota Final</dt><dd className="evaluation-score-ink"><ScoreValue value={final} /></dd></div>
    </dl>
    {hasAdjustment ? <>
      <div className="evaluation-delta" aria-hidden="true">
        <div className="evaluation-delta-track">
          <span data-tone={tone} style={{ insetInlineStart: `${50 + Math.min(0, share)}%`, width: `${Math.abs(share)}%` }} />
        </div>
        <div className="evaluation-delta-axis"><span>{signed.format(-scale)}</span><span>0</span><span>{signed.format(scale)}</span></div>
      </div>
      <p className="evaluation-note">
        {priceEffect}
        {limited ? ' O resultado foi limitado à escala de 0 a 10.' : rounded ? ' Os valores exibidos foram arredondados.' : ''}
      </p>
    </> : <p className="evaluation-note">{settings ? 'Sem ajuste de preço disponível para esta avaliação.' : 'Esta viagem não calcula ajuste de preço.'}</p>}
    {Number.isFinite(total) && Number.isFinite(reference) && <dl className="evaluation-prices">
      <div><dt>Preço avaliado</dt><dd>{brlExact(total)}</dd></div>
      <div><dt>Preço de ajuste neutro</dt><dd>{brlExact(reference)}</dd></div>
    </dl>}
    {settings && <button type="button" className="evaluation-text-button" onClick={() => onSelect('quality')}>Ver fórmula da Qualidade <ChevronRight size={15} aria-hidden="true" /></button>}
  </section>;
}

function FinalOpinion({ listing, review, settings, failed, retry, onSelect }) {
  const opinion = review?.parecer;
  const classification = classificationOf(listing);
  const experience = opinion?.experiencia_esperada || opinion?.resumo || listing.evaluation.summary;
  const reasons = classification?.motivos?.map(readableClassificationReason);
  const alerts = classification?.alertas?.map(readableClassificationReason);
  const pending = classification?.pendencias?.map(readableClassificationReason);
  return <>
    <PriceAdjustment listing={listing} review={review} settings={settings} onSelect={onSelect} />
    <section className="evaluation-block">
      <h3>Análise detalhada</h3>
      {experience && <p>{experience}</p>}
      {!review && <ReviewStatus failed={failed} retry={retry} />}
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
    </section>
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
        <h2 id="explore-evaluation-title" ref={title} tabIndex={-1}>{heading}</h2>
        <p>{listing.title}</p>
      </div>
      <button className="explore-close" type="button" aria-label="Fechar avaliação" onClick={onClose}><X size={22} aria-hidden="true" /></button>
    </header>
    <div className="evaluation-content" key={selection} ref={body} tabIndex={0} role="region" aria-label="Detalhes da nota">
      {criterion ? <CriterionOpinion criterion={criterion} listing={listing} review={review} failed={failed} retry={retry} weighted={Boolean(settings)} />
        : selection === 'quality' ? <QualityFormula listing={listing} criteria={criteria} settings={settings} onSelect={onSelect} />
          : <FinalOpinion listing={listing} review={review} settings={settings} failed={failed} retry={retry} onSelect={onSelect} />}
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
