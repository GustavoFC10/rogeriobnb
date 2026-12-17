import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import { number } from './data/catalogo';
import { lotColor, lotMeans } from './data/ordenador.mjs';

export default function OrderScores({ rows, start, end, path }) {
  const [individual, setIndividual] = useState(true);
  const [batches, setBatches] = useState(true);
  const [original, setOriginal] = useState(false);
  const [zoom, setZoom] = useState(null);
  const [selected, setSelected] = useState(null);
  const drag = useRef(null);
  const [a, b] = zoom ?? [start, end];
  const groups = batches ? lotMeans(rows, original).filter(r => r.position >= a && r.position <= b) : [];
  const series = [
    { name: 'individual', values: individual ? rows.filter(r => Number.isFinite(r.score) && r.position >= a && r.position <= b) : [] },
    { name: 'batch', values: groups.filter(r => r.count) },
  ];
  const visible = [...series[0].values, ...groups].sort((l, r) => l.position - r.position);
  const active = visible.find(r => r.id === selected) ?? visible[0];
  const x = pos => a === b ? 50 : 100 * (pos - a) / (b - a);
  const y = score => 100 - score * 10;
  const position = e => {
    const rect = e.currentTarget.getBoundingClientRect();
    return Math.max(a, Math.min(b, a + (b - a) * (e.clientX - rect.left) / rect.width));
  };
  function finish(e) {
    if (!drag.current) return;
    const from = drag.current;
    drag.current = null;
    if (Math.abs(from.clientX - e.clientX) > 10 && b > a) {
      const to = position(e);
      setZoom([Math.floor(Math.min(from.pos, to)), Math.ceil(Math.max(from.pos, to))]);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const distance = r => Math.hypot(rect.width * x(r.position) / 100 + rect.left - e.clientX,
      rect.height * y(r.score) / 100 + rect.top - e.clientY);
    const nearest = visible.reduce((best, r) => r.score !== null && (!best || distance(r) <= distance(best)) ? r : best, null);
    if (nearest) setSelected(nearest.id);
  }
  function scale(factor) {
    const span = Math.min(end - start, Math.max(1, Math.round((b - a) * factor)));
    const center = selected === active?.id ? active.position : (a + b) / 2;
    const left = Math.max(start, Math.min(end - span, Math.round(center - span / 2)));
    setZoom([left, left + span]);
  }
  if (!rows.length) return <p>Sem notas válidas neste recorte.</p>;
  const ticks = Math.min(5, b - a + 1);
  return <>
    <div className="oa-controls oa-series">
      <button aria-pressed={individual} disabled={!batches && individual} onClick={() => setIndividual(!individual)}>● Individuais</button>
      <button aria-pressed={batches} disabled={!individual && batches} onClick={() => setBatches(!batches)}>◆ Lotes</button>
      {batches && <select aria-label="Composição dos lotes" value={original ? 'original' : 'simulado'} onChange={e => setOriginal(e.target.value === 'original')}>
        <option value="simulado">Simulados de 5</option><option value="original">Originais</option>
      </select>}
      <div className="oa-zoom">
        <button aria-label="Diminuir zoom" disabled={a === start && b === end} onClick={() => scale(2)}><Minus size={16} /></button>
        <button aria-label="Aumentar zoom" disabled={b - a <= 1} onClick={() => scale(.5)}><Plus size={16} /></button>
        <button aria-label="Restaurar zoom" onClick={() => setZoom(null)}><RotateCcw size={16} /></button>
      </div>
    </div>
    <p>Selecione um ponto para ver os detalhes. Arraste sobre a área que deseja ampliar ou use + e −.
      {batches && ' A altura do losango mostra a média das notas válidas. A cor indica a elegibilidade do lote no recorte.'}</p>
    {batches && <div className="oa-scale">
      <span>Menor elegibilidade</span>
      <i style={{ background: 'linear-gradient(to right, ' + [0, 50, 100].map(lotColor).join(', ') + ')' }} />
      <span>Maior elegibilidade</span>
    </div>}
    <div className="oa-plot" role="group" aria-label="Nota por posição. Use as setas para explorar os pontos." tabIndex={0}
      onKeyDown={e => {
        if (!active || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
        e.preventDefault();
        const next = visible.indexOf(active) + (e.key === 'ArrowLeft' ? -1 : 1);
        if (visible[next]) setSelected(visible[next].id);
      }}
      onPointerDown={e => {
        if (e.button !== 0) return;
        drag.current = { clientX: e.clientX, pos: position(e) };
        e.currentTarget.setPointerCapture(e.pointerId);
      }} onPointerCancel={() => { drag.current = null; }} onPointerUp={finish}>
      {[0, 2, 4, 6, 8, 10].map(n => <div className="oa-grid" key={n} style={{ top: y(n) + '%' }}><span>{n}</span></div>)}
      {series.map(({ name, values }) => <div key={name} className={'oa-' + name}>
        {values.length > 1 && <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <polyline points={values.map(r => x(r.position) + ',' + y(r.score)).join(' ')} fill="none" stroke="currentColor" strokeWidth={name === 'batch' ? 1 : 1.2} vectorEffect="non-scaling-stroke" />
        </svg>}
        {values.map(r => <i key={r.id} style={{ left: x(r.position) + '%', top: y(r.score) + '%',
          background: r.group ? lotColor(r.points) : undefined }} />)}
      </div>)}
      {active && active.score !== null && <b style={{ left: x(active.position) + '%', top: y(active.score) + '%' }} />}
      <div className="oa-axis">{Array.from({ length: ticks }, (_, i) => {
        const pos = a + Math.round(i * (b - a) / Math.max(1, ticks - 1));
        return <span key={pos} style={{ left: x(pos) + '%' }}>{pos}ª</span>;
      })}</div>
    </div>
    {groups.length > 0 && <div className="oa-lot-strip" aria-label="Elegibilidade dos lotes, inclusive sem nota" role="group">
      {groups.map(r => <button key={r.id} type="button" tabIndex={-1} aria-pressed={active?.id === r.id}
        title={r.title + ' · ' + r.count + ' notas válidas'}
        style={{ background: lotColor(r.points) }} onClick={() => setSelected(r.id)} />)}
    </div>}
    <div className="oa-readout" role="status">{!active ? 'Nenhum ponto visível. Restaure o zoom ou altere a série.' : active.group ?
      <><strong>{active.title} · {active.count ? 'Média ' + number(active.score) : 'Sem nota válida'}</strong>
        <span>{active.count} {active.count === 1 ? 'nota válida' : 'notas válidas'} em {active.total} {active.total === 1 ? 'imóvel' : 'imóveis'} · {active.first === active.last ? active.first + 'ª' : active.first + 'ª–' + active.last + 'ª'} posição</span></> :
      <><strong>{active.position}ª · Nota {number(active.score)}</strong><Link className="text-link" to={path('/imoveis/' + active.id)}>{active.title} ↗</Link></>}
    </div>
  </>;
}
