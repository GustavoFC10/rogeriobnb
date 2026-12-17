import { useState } from 'react';
import { number } from './data/catalogo';

const percentage = value => value == null ? '—' : number(value) + '%';
const signed = value => value == null ? '—' : (value > 0 ? '+' : '') + number(value);
const tabs = ['Impacto', 'Primeiros 10%', 'Contribuição', 'Contraste'];

export default function Simulations({ data }) {
  const [tab, setTab] = useState(tabs[0]);
  const { count, top, pairs, results, contributions } = data;
  const baseline = results[0];
  const name = row => row === baseline ? 'Fila atual' : /^(Sem |Estrelas )/.test(row.name) ? row.name : 'Sem ' + row.name.toLowerCase();
  const gain = row => row.accuracy == null ? null : baseline.accuracy - row.accuracy;
  const views = {
    Impacto: {
      description: 'Ganho positivo indica quanto o componente ajuda a antecipar a maior Nota Final. O intervalo de 95% usa 4.000 reamostragens por lote. Elegibilidade mede a frequência com que um imóvel não inelegível precede um inelegível.',
      headings: ['Cenário', 'Acerto', 'Ganho (p.p.)', 'Intervalo de 95%', 'Elegibilidade', 'Deslocamento médio'],
      rows: results.map(r => [name(r), percentage(r.accuracy), r === baseline ? '—' : signed(gain(r)),
        r === baseline || r.interval[0] == null ? '—' : r.interval.map(number).join(' a '), percentage(r.eligibility), number(r.shift)]),
    },
    'Primeiros 10%': {
      description: 'As primeiras ' + top + ' posições de cada fila incluem todos os pareceres. A média usa apenas notas válidas.',
      headings: ['Cenário', 'Ouro', 'Prata ou superior', 'Inelegíveis', 'Nota média'],
      rows: results.map(r => [name(r), r.gold, r.silverPlus, r.ineligible, number(r.mean)]),
    },
    Contribuição: {
      description: 'A contribuição de Shapley mede o ganho médio nas 64 combinações dos seis componentes. A referência é 50% e cada empate de prioridade vale meio acerto.',
      headings: ['Componente', 'Acerto isolado', 'Contribuição (p.p.)'],
      rows: contributions.map(r => [r.name, percentage(r.alone), signed(r.gain)]),
    },
    Contraste: {
      description: 'Diagnóstico de infraestrutura nos pareceres brutos, antes dos filtros de elegibilidade. Compara lotes completos com 4.999 permutações em blocos de 20 posições. Os excessos no topo e na base medem a distância aos três imóveis centrais acima da esperada. Os valores-p são exploratórios e não demonstram causalidade.',
      headings: ['Cenário', 'Lotes', 'Amplitude real', 'Excesso de amplitude', 'Excesso no topo', 'Excesso na base', 'Valor-p da amplitude'],
      rows: results.filter(r => r.contrast).map(r => [name(r), r.contrast.lots, number(r.contrast.observed),
        ...r.contrast.difference.map(signed), r.contrast.p[0].toLocaleString('pt-BR', { maximumFractionDigits: 4 })]),
    },
  };
  const view = views[tab];
  return <details className="oa-sim surface chart-panel">
    <summary>Simulações do ordenador <span>Base completa · {number(count)} pareceres</span></summary>
    <p>Resultados da última atualização, sem os filtros acima. A fila de referência usa {number(pairs)} pares de notas diferentes. Cada simulação mantém os pesos restantes e os pareceres publicados.</p>
    <div className="oa-controls">{tabs.map(t => <button key={t} onClick={() => setTab(t)} aria-pressed={t === tab}>{t}</button>)}</div>
    <p>{view.description}</p>
    {view.rows.length ? <div className="oa-table" tabIndex={0}>
      <table aria-label={tab}><thead><tr>{view.headings.map(h => <th scope="col" key={h}>{h}</th>)}</tr></thead>
        <tbody>{view.rows.map(([title, ...cells]) => <tr key={title}><th scope="row">{title}</th>
          {cells.map((v, i) => <td key={i}>{v}</td>)}</tr>)}</tbody></table>
    </div> : <p>Dados insuficientes para esta comparação.</p>}
  </details>;
}
