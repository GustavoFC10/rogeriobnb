import { useMemo, useState } from 'react';
import { ArrowLeft, ChartNoAxesColumn, ListChecks, Target, Users } from 'lucide-react';
import { Link, Navigate, useLocation, useSearchParams } from 'react-router';
import { PageTitle, SectionTitle, Stat } from './components';
import { eligibilityLabels, number, quantile } from './data/catalogo';
import { RANKS } from './data/classificacao.mjs';
import { unknownCity, unknownCityLabel } from './data/analise';
import { concordance, intervals, mean, orderedReviews } from './data/ordenador.mjs';
import { useTrip } from './data/viagens';
import Scores from './OrderScores';
import Simulations from './OrderSimulations';
import { MultiSelectDialog } from './ChartScopeFilters';
import { MapPin } from 'lucide-react';
import './order-analysis.css';

const tiers = [...RANKS].reverse().concat('sem-classificacao');
const label = key => key === 'sem-classificacao' ? 'Sem faixa' : key[0].toUpperCase() + key.slice(1);
const pct = (n, total) => total ? number(Math.round(1000 * n / total) / 10) + '%' : '—';
const within = (rows, a, b) => rows.filter(r => r.position >= a && r.position <= b);
const offset = (x, a, b) => a === b ? 50 : 100 * (x - a) / (b - a);

function TierPositions({ rows, base, start, end }) {
  return <>
    <SectionTitle title="Posição por faixa" description="A cobertura indica quanto de cada faixa está no intervalo. O ponto marca a média, a barra cobre os 50% centrais e a linha vai da primeira à última posição." />
    <div className="oa-tier oa-head"><span>Faixa</span><span>No recorte</span><span>Cobertura</span><span>Média</span><div><span>{start}ª</span><span>{end}ª</span></div></div>
    {tiers.map(t => {
      const positions = rows.filter(r => r.tier === t).map(r => r.position);
      const total = base.filter(r => r.tier === t).length;
      if (!total) return null;
      const average = mean(positions);
      const at = q => offset(quantile(positions, q), start, end);
      const span = (a, b) => ({ left: at(a) + '%', width: at(b) - at(a) + '%' });
      return <div key={t} className={'oa-tier tier-' + t}>
        <strong>{label(t)}</strong><span>{positions.length} · {pct(positions.length, rows.length)}</span>
        <span>{pct(positions.length, total)}</span><b>{average == null ? '—' : number(average) + 'ª'}</b>
        {positions.length > 0 && <div className="oa-box" title={positions[0] + 'ª a ' + positions.at(-1) + 'ª · Mediana ' + number(quantile(positions, .5)) + 'ª'}>
          <i style={span(0, 1)} /><b style={span(.25, .75)} /><em style={{ left: offset(average, start, end) + '%' }} />
        </div>}
      </div>;
    })}
  </>;
}

function Eligibility({ rows, start, end }) {
  const [count, setCount] = useState(5);
  const statuses = Object.entries(eligibilityLabels);
  if (rows.some(r => !Object.hasOwn(eligibilityLabels, r.status))) statuses.push(['unknown', 'Sem informação']);
  const matches = (r, key) => key === 'unknown' ? !Object.hasOwn(eligibilityLabels, r.status) : r.status === key;
  return <>
    <SectionTitle title="Elegibilidade ao longo da fila" description="Cada barra representa 100% dos pareceres no intervalo. Os números seguem a ordem da legenda." />
    <div className="oa-legend">{statuses.map(([key, name], i) => {
      const items = rows.filter(r => matches(r, key));
      return <div key={key}><strong><i className={'oa-status-' + i} />{name}</strong>
        <span>{items.length} · {pct(items.length, rows.length)} · {items.length ? 'posição média ' + number(mean(items.map(r => r.position))) + 'ª' : '—'}</span></div>;
    })}</div>
    <div className="oa-controls">{[3, 5, 10].map(n => <button key={n} aria-pressed={count === n} onClick={() => setCount(n)}>{n} intervalos</button>)}</div>
    {intervals(start, end, count).map(([a, b]) => {
      const items = within(rows, a, b);
      const counts = statuses.map(([key]) => items.filter(r => matches(r, key)).length);
      return <div className="oa-stack" key={a}><span>{a}ª–{b}ª</span>
        <div>{items.length > 0 && counts.map((n, i) => <i key={i} className={'oa-status-' + i} style={{ width: n / items.length * 100 + '%' }} title={statuses[i][1] + ' · ' + pct(n, items.length)} />)}</div>
        <span>{items.length ? counts.join(' / ') : 'Sem dados'}</span>
      </div>;
    })}
  </>;
}

export default function OrderAnalysis() {
  const { metadata, byId, path, id, cities, listings } = useTrip();
  const { search } = useLocation();
  const [params] = useSearchParams();
  const order = metadata.individualOrder ?? [];
  const rows = useMemo(() => orderedReviews(order, byId, metadata), [order, byId, metadata]);
  if (id !== 'carnaval-2027') return <Navigate to={path('/metodologia')} replace />;
  const city = params.get('cidade');
  const local = cities.includes(city) || city === unknownCity ? city : '';
  return <>
    <Link className="text-link method-back" to={{ pathname: path('/metodologia'), search }}><ArrowLeft size={17} /> Voltar à metodologia</Link>
    <PageTitle title="Análise do ordenador v0.1" description="A fila foi reconstruída pela prioridade individual antes do parecer, com desempate por ID. A primeira posição tem a maior prioridade. A sequência dos lotes não interfere." />
    {rows.length ? <Explorer key={id + search} rows={rows} total={order.length} local={local} path={path} catalogSize={listings.length} /> :
      <p>Não há pareceres com prioridade individual disponível nesta viagem.</p>}
    {metadata.orderSimulation && <Simulations data={metadata.orderSimulation} />}
  </>;
}

function Explorer({ rows, total, local, path, catalogSize }) {
  const [range, setRange] = useState([1, total]);
  const [selected, setSelected] = useState([]);
  const [start, end] = range;
  const [cities, setCities] = useState(local ? [local] : []);
  const [statuses, setStatuses] = useState([]);
  const options = [...new Set(rows.map(r => r.city || unknownCity))].sort((a, b) => a.localeCompare(b, 'pt-BR'))
    .map(id => ({ id, label: id === unknownCity ? unknownCityLabel : id }));
  const base = rows.filter(r => (!cities.length || cities.includes(r.city || unknownCity))
    && (!statuses.length || statuses.includes(r.status)));
  const filtered = base.filter(r => !selected.length || selected.includes(r.tier));
  const items = within(filtered, start, end);
  const scored = items.filter(r => r.score !== null);
  const { correct, pairs } = concordance(scored);
  const eligible = items.filter(r => r.status === 'elegivel_na_captura').length;
  const scores = scored.map(r => r.score);
  const benchmark = base.filter(r => r.score !== null).map(r => r.score);
  const reset = () => { setRange([1, total]); setSelected([]); setCities([]); setStatuses([]); };
  return <div className="oa">
    <section className="surface chart-panel">
      <details className="oa-filters">
        <summary>Filtros da análise <span>{start}ª–{end}ª · {[...cities.map(c => c === unknownCity ? unknownCityLabel : c), ...statuses.map(k => eligibilityLabels[k]), ...selected.map(label)].join(' · ') || 'Todas as cidades, elegibilidades e faixas'}</span></summary>
        <p>{number(rows.length)} pareceres em {number(total)} posições · {number(catalogSize)} imóveis no catálogo. Os filtros preservam as posições originais.</p>
        <div className="oa-controls">
          <MultiSelectDialog label="Cidades" allLabel="Todas as cidades" icon={MapPin} options={options} value={cities} onApply={setCities} />
          <strong>Elegibilidade</strong>
          <button aria-pressed={!statuses.length} onClick={() => setStatuses([])}>Qualquer</button>
          {Object.entries(eligibilityLabels).map(([key, name]) => <button key={key} aria-pressed={statuses.includes(key)}
            onClick={() => setStatuses(statuses.includes(key) ? statuses.filter(s => s !== key) : [...statuses, key])}>{name}</button>)}
        </div>
      <div className="oa-controls">
        {['De', 'Até'].map((name, i) => {
          const min = i ? start : 1;
          const max = i ? total : end;
          return <label key={name}>{name}
            <input type="number" min={min} max={max} key={range[i]} defaultValue={range[i]}
              onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
              onBlur={e => {
                const n = Math.min(max, Math.max(min, Math.round(e.target.valueAsNumber || range[i])));
                e.target.value = n;
                setRange(i ? [start, n] : [n, end]);
              }} /></label>;
        })}
        {[10, 25, 50].map(n => {
          const cut = Math.ceil(total * n / 100);
          return <button key={n} aria-pressed={start === 1 && end === cut} onClick={() => setRange([1, cut])}>Top {n}%</button>;
        })}
        <button onClick={() => setRange([Math.floor(total / 2) + 1, total])}>2ª metade</button>
        <button onClick={reset}>Limpar filtros</button>
      </div>
      <div className="oa-controls"><strong>Faixas</strong>
        <button aria-pressed={!selected.length} onClick={() => setSelected([])}>Todas</button>
        {tiers.filter(t => rows.some(r => r.tier === t)).map(t => <button key={t} className={'tier-' + t} aria-pressed={selected.includes(t)}
          onClick={() => setSelected(selected.includes(t) ? selected.filter(k => k !== t) : [...selected, t])}><i />{label(t)}</button>)}
      </div>
      </details>
      <p role="status">{items.length} pareceres · {scored.length} notas válidas · {items.filter(r => r.status === 'inelegivel').length} inelegíveis, incluindo preços acima do teto.</p>
    </section>
    {items.length ? <>
      <div className="stats-grid">
        <Stat icon={ListChecks} label="Pareceres no recorte" value={number(items.length)} detail={pct(items.length, base.length) + ' da base filtrada por cidade e elegibilidade'} />
        <Stat icon={Target} tone="lavender" label="Melhor nota primeiro" value={pct(correct, pairs)} detail={number(pairs) + ' pares sem empate · 50% ao acaso'} />
        <Stat icon={ChartNoAxesColumn} tone="amber" label="Nota média" value={number(mean(scores))} detail={'Mediana ' + number(quantile(scores, .5)) + ' · Média da base filtrada ' + number(mean(benchmark))} />
        <Stat icon={Users} tone="blue" label="Elegíveis na captura" value={pct(eligible, items.length)} detail={eligible + ' de ' + items.length + ' pareceres'} />
      </div>
      <section className="surface chart-panel">
        <SectionTitle title="Nota Final por posição" description="As notas publicadas são mantidas. Inelegíveis e imóveis sem Nota Final ficam fora de todas as métricas de nota." />
        <Scores key={start + '-' + end} rows={items} start={start} end={end} path={path} />
      </section>
      <section className="surface chart-panel"><TierPositions rows={items} base={filtered} start={start} end={end} /></section>
      <section className="surface chart-panel"><Eligibility rows={items} start={start} end={end} /></section>
    </> : <p className="surface chart-panel">Nenhum parecer neste recorte. Amplie o intervalo ou limpe os filtros.</p>}
  </div>;
}
