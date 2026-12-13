import { useId, useMemo, useRef, useState } from 'react';
import { ChevronDown, Layers, MapPin, Search, X } from 'lucide-react';
import { unknownCity, unknownCityLabel } from './data/analise';
import { number } from './data/catalogo';
import { useTrip } from './data/viagens';

const unknownLot = 'sem-lote';
const normalize = (text) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR');

export function useChartScope(listings, initialCity) {
  const [scope, setScope] = useState({ cities: initialCity ? [initialCity] : [], lots: [] });
  const { cities, lots } = scope;
  const items = useMemo(() => {
    const selectedCities = new Set(cities);
    const selectedLots = new Set(lots);
    return listings.filter((listing) =>
      (!selectedCities.size || selectedCities.has(listing.city || unknownCity)) &&
      (!selectedLots.size || selectedLots.has(listing.lot || unknownLot)));
  }, [listings, cities, lots]);
  const lotIds = useMemo(() => new Set(listings.map((listing) => listing.lot || unknownLot)), [listings]);
  return { items, scope, setScope, lotIds };
}

function MultiSelectDialog({ label, allLabel, icon: Icon, options, value, onApply }) {
  const id = useId();
  const dialog = useRef(null);
  const list = useRef(null);
  const [draft, setDraft] = useState(() => new Set(value));
  const [query, setQuery] = useState('');
  const category = label.toLocaleLowerCase('pt-BR');
  const searchLabel = `Buscar ${category}`;
  const term = normalize(query).trim();
  const visible = term ? options.filter(({ id, label }) => normalize(label).includes(term) || normalize(id).includes(term)) : options;

  function open() {
    setDraft(new Set(value));
    setQuery('');
    dialog.current.showModal();
    list.current.scrollTop = 0;
  }

  function toggle(id) {
    setDraft((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  function apply() {
    dialog.current.close();
    onApply(draft.size === options.length ? [] : [...draft]);
  }

  return <>
    <button type="button" className="button button-outline chart-filter-trigger" aria-haspopup="dialog" aria-controls={id} onClick={open}>
      <Icon size={16} aria-hidden="true" /> {label}
      {value.length > 0 && <span className="amenities-count">{number(value.length)}</span>}
      <ChevronDown size={14} aria-hidden="true" />
    </button>
    <dialog id={id} ref={dialog} className="amenities-dialog chart-filter-dialog" aria-labelledby={`${id}-title`}
      onClick={(event) => { if (event.target === event.currentTarget) dialog.current.close(); }}>
      <div className="amenities-sheet">
        <header className="amenities-sheet-header">
          <h2 id={`${id}-title`}>Selecionar {category}</h2>
          <button type="button" className="icon-button" autoFocus aria-label="Fechar" onClick={() => dialog.current.close()}>
            <X size={21} aria-hidden="true" />
          </button>
        </header>
        <div className="amenities-sheet-content chart-filter-content">
          <label className="search-box">
            <Search size={16} aria-hidden="true" />
            <span className="visually-hidden">{searchLabel}</span>
            <input type="search" value={query} placeholder={searchLabel}
              onChange={(event) => { setQuery(event.target.value); list.current.scrollTop = 0; }} />
          </label>
          <div className="chart-filter-toolbar">
            <p role="status">{draft.size ? `${number(draft.size)} ${draft.size === 1 ? 'seleção' : 'seleções'}` : allLabel}</p>
            <button type="button" className="button button-outline" disabled={visible.every(({ id }) => draft.has(id))}
              onClick={() => setDraft((current) => new Set([...current, ...visible.map(({ id }) => id)]))}>
              {term ? 'Selecionar resultados' : 'Selecionar tudo'}
            </button>
          </div>
          <div ref={list} className="chart-filter-options" role="group" aria-label={label}>
            {visible.length > 0 ? visible.map(({ id, label }) => <label key={id}>
              <input type="checkbox" checked={draft.has(id)} onChange={() => toggle(id)} />
              <span>{label}</span>
            </label>) : <p className="muted" role="status">{term ? 'Nenhum resultado para esta busca.' : 'Nenhuma opção disponível.'}</p>}
          </div>
        </div>
        <footer className="amenities-sheet-footer">
          <button type="button" className="button button-outline" disabled={!draft.size} onClick={() => setDraft(new Set())}>
            Limpar seleção
          </button>
          <button type="button" className="button button-primary" onClick={apply}>Aplicar</button>
        </footer>
      </div>
    </dialog>
  </>;
}

export default function ChartScopeFilters({ scope, onChange, lotIds }) {
  const { listings, cities } = useTrip();
  const cityOptions = useMemo(() => {
    const options = cities.map((city) => ({ id: city, label: city }));
    if (listings.some((listing) => !listing.city)) options.push({ id: unknownCity, label: unknownCityLabel });
    return options;
  }, [cities, listings]);
  const lotOptions = useMemo(() => {
    const options = [...lotIds].filter((lot) => lot !== unknownLot)
      .sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }))
      .map((lot) => ({ id: lot, label: `Lote ${lot.slice('lote_'.length)}` }));
    if (lotIds.has(unknownLot)) options.push({ id: unknownLot, label: 'Sem lote identificado' });
    return options;
  }, [lotIds]);

  return <div className="chart-filters">
    <MultiSelectDialog label="Cidades" allLabel="Todas as cidades" icon={MapPin} options={cityOptions} value={scope.cities}
      onApply={(cities) => onChange({ ...scope, cities })} />
    <MultiSelectDialog label="Lotes" allLabel="Todos os lotes" icon={Layers} options={lotOptions} value={scope.lots}
      onApply={(lots) => onChange({ ...scope, lots })} />
  </div>;
}
