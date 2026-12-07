import { useState } from 'react';
import { ArrowDownWideNarrow, ChevronDown, ChevronLeft, ChevronRight, ListFilter, Search, SlidersHorizontal, X } from 'lucide-react';
import { useLocation, useSearchParams } from 'react-router';
import { ListingCard, PageTitle, TierBadge } from './components';
import { cities, criteria, eligibilityLabels, listings, number, sortByClassification, tierOf, tiers, types } from './data/catalogo';

const PAGE_SIZE = 12;
const fields = [
  { key: 'preco-min', label: 'Preço mínimo (R$)', value: (item) => item.price },
  { key: 'preco-max', label: 'Preço máximo (R$)', value: (item) => item.price, upper: true },
  { key: 'quartos', label: 'Mínimo de quartos', value: (item) => item.bedrooms },
  { key: 'camas', label: 'Mínimo de camas', value: (item) => item.beds },
  { key: 'nota-airbnb', label: 'Nota mínima no Airbnb', value: (item) => item.airbnbRating, max: 5, step: 0.1 },
];

const normalize = (text) => text.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{Diacritic}/gu, '');
const minimum = (listingValue, filter) => filter == null || filter === '' || (Number.isFinite(listingValue) && listingValue >= Number(filter));
const maximum = (listingValue, filter) => filter == null || filter === '' || (Number.isFinite(listingValue) && listingValue <= Number(filter));
const below = (listingValue, filter) => filter == null || filter === '' || (Number.isFinite(listingValue) && listingValue < Number(filter));

function filterListings(params) {
  const search = normalize(params.get('busca') ?? '').trim();
  const city = params.get('cidade');
  const type = params.get('tipo');
  const review = params.get('avaliacao');
  const eligibility = params.get('elegibilidade');
  return listings.filter((item) => {
    if (search && !normalize(`${item.title} ${item.city ?? ''} ${item.type ?? ''} ${item.id}`).includes(search)) return false;
    if ((city && item.city !== city) || (type && item.type !== type)) return false;
    if ((review === 'com' && !item.evaluation) || (review === 'sem' && item.evaluation)) return false;
    if (eligibility && item.evaluation?.eligibility !== eligibility) return false;
    if (params.has('preco-acima') && !(Number.isFinite(item.price) && item.price > Number(params.get('preco-acima')))) return false;
    return fields.every(({ key, value, upper }) => (upper ? maximum : minimum)(value(item), params.get(key)))
      && criteria.every(({ id }) => minimum(item.evaluation?.scores[id], params.get(`nota-${id}`)) && below(item.evaluation?.scores[id], params.get(`abaixo-${id}`)));
  });
}

const sorting = {
  classificacao: sortByClassification,
  barato: (a, b) => (a.price ?? Infinity) - (b.price ?? Infinity),
  caro: (a, b) => (b.price ?? -1) - (a.price ?? -1),
  airbnb: (a, b) => (b.airbnbRating ?? -1) - (a.airbnbRating ?? -1),
  nome: (a, b) => a.title.localeCompare(b.title, 'pt-BR'),
};

export default function Catalog() {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const activeTier = params.get('classe') ?? '';
  const requestedOrder = params.get('ordem');
  const order = Object.hasOwn(sorting, requestedOrder) ? requestedOrder : 'classificacao';
  const [filtersOpen, setFiltersOpen] = useState(false);
  const activeFilters = [...params].filter(([key]) => !['ordem', 'pagina', 'busca', 'classe'].includes(key));
  const matched = filterListings(params);
  const counts = new Map(tiers.map(({ id }) => [id, matched.filter((item) => tierOf(item) === id).length]));
  const filtered = (activeTier ? matched.filter((item) => tierOf(item) === activeTier) : matched).sort(sorting[order]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const requestedPage = Number.parseInt(params.get('pagina'), 10) || 1;
  const page = Math.max(1, Math.min(pages, requestedPage));
  const visible = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const hasFilters = params.has('busca') || !!activeTier || activeFilters.length > 0;

  function update(key, value, options) {
    const next = new URLSearchParams(params);
    if (value === '') next.delete(key);
    else next.set(key, value);
    if (key !== 'pagina') next.delete('pagina');
    setParams(next, options);
  }

  function select(key, label, allLabel, options) {
    return <label><span>{label}</span><select value={params.get(key) ?? ''} onChange={(event) => update(key, event.target.value)}>
      <option value="">{allLabel}</option>
      {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
    </select></label>;
  }

  function gotoPage(next) {
    update('pagina', next === 1 ? '' : String(next));
    document.getElementById('resultados')?.scrollIntoView({ block: 'start' });
  }

  return <>
    <PageTitle title="Imóveis" description="Compare os anúncios da viagem por classificação, preço, localização e notas do GPT." />

    <section className="surface catalog-tiers" aria-labelledby="filter-title">
      <div className="catalog-filter-title"><ListFilter size={19} aria-hidden="true" /><h2 id="filter-title">Classificação geral</h2></div>
      <div className="tier-options" role="group" aria-label="Classe do imóvel">
        <button className="tier-option" type="button" onClick={() => update('classe', '')} aria-pressed={!activeTier}>Todos <span>{matched.length}</span></button>
        {tiers.map(({ id }) => <button key={id} className="tier-option" type="button" aria-pressed={activeTier === id} onClick={() => update('classe', id)}><TierBadge tier={id} /><span>{counts.get(id)}</span></button>)}
      </div>
    </section>

    <div className="catalog-toolbar">
      <label className="search-box"><Search size={18} aria-hidden="true" /><input type="search" aria-label="Buscar imóveis" placeholder="Buscar por título, cidade ou ID" value={params.get('busca') ?? ''} onChange={(event) => update('busca', event.target.value, { replace: true })} /></label>
      {select('cidade', 'Cidade', 'Todas as cidades', cities.map((city) => [city, city]))}
      <button type="button" className="button button-outline filters-toggle" aria-controls="filtros-detalhados" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(!filtersOpen)}>
        <SlidersHorizontal size={17} aria-hidden="true" /> Filtros {activeFilters.length > 0 && <span className="filter-count">{activeFilters.length}</span>}
      </button>
    </div>

    {filtersOpen && <section className="surface filter-panel" id="filtros-detalhados">
      <h2>Características do imóvel</h2>
      <div className="filter-grid">
        {select('tipo', 'Tipo de imóvel', 'Todos os tipos', types.map((type) => [type, type]))}
        {fields.map(({ key, label, max, step }) => <label key={key}><span>{label}</span><input type="number" min="0" max={max} step={step ?? 1} value={params.get(key) ?? ''} placeholder="Qualquer" onChange={(event) => update(key, event.target.value, { replace: true })} /></label>)}
        {select('avaliacao', 'Avaliação GPT', 'Com ou sem avaliação', [['com', 'Com avaliação'], ['sem', 'Sem avaliação']])}
        {select('elegibilidade', 'Elegibilidade', 'Todos os status', Object.entries(eligibilityLabels))}
      </div>
      <details className="subjective-filters" open={criteria.some(({ id }) => params.has(`nota-${id}`) || params.has(`abaixo-${id}`)) || undefined}>
        <summary><span>Notas mínimas por critério GPT <small>Escala de 0 a 10</small></span><ChevronDown size={18} aria-hidden="true" /></summary>
        <div className="filter-grid">
          {criteria.map(({ id, label }) => <label key={id}><span>{label}</span><input type="number" min="0" max="10" step="0.1" value={params.get(`nota-${id}`) ?? ''} placeholder="Qualquer" onChange={(event) => update(`nota-${id}`, event.target.value, { replace: true })} /></label>)}
        </div>
      </details>
    </section>}

    {(params.has('preco-acima') || criteria.some(({ id }) => params.has(`abaixo-${id}`))) && <div className="chart-filters" aria-label="Limites de faixa">
      {params.has('preco-acima') && <button type="button" onClick={() => update('preco-acima', '')}>Preço acima de R$ {number(Number(params.get('preco-acima')))} <X size={15} aria-label="Remover limite" /></button>}
      {criteria.filter(({ id }) => params.has(`abaixo-${id}`)).map(({ id, label }) => <button key={id} type="button" onClick={() => update(`abaixo-${id}`, '')}>{label} abaixo de {number(Number(params.get(`abaixo-${id}`)))} <X size={15} aria-label="Remover limite" /></button>)}
    </div>}

    <div className="results-heading" id="resultados">
      <p aria-live="polite"><strong>{filtered.length}</strong> {filtered.length === 1 ? 'imóvel encontrado' : 'imóveis encontrados'}{hasFilters && <button className="clear-filters" type="button" onClick={() => setParams(order === 'classificacao' ? {} : { ordem: order })}>Limpar filtros</button>}</p>
      <label className="sort-select"><ArrowDownWideNarrow size={17} aria-hidden="true" /><select aria-label="Ordenar imóveis" value={order} onChange={(event) => update('ordem', event.target.value)}>
        <option value="classificacao">Melhor classificação</option><option value="barato">Menor preço</option><option value="caro">Maior preço</option><option value="airbnb">Melhor nota Airbnb</option><option value="nome">Título (A–Z)</option>
      </select></label>
    </div>

    {visible.length ? <div className="listing-grid">{visible.map((item) => <ListingCard key={item.id} listing={item} from={`${location.pathname}${location.search}`} />)}</div> : <div className="surface empty-state"><Search size={26} aria-hidden="true" /><h2>Nenhum imóvel neste recorte</h2><p>Ajuste os filtros para ampliar a busca.</p></div>}
    {pages > 1 && <nav className="pagination" aria-label="Paginação dos imóveis">
      <button type="button" className="button button-outline" disabled={page <= 1} onClick={() => gotoPage(page - 1)}><ChevronLeft size={17} aria-hidden="true" /> Anterior</button>
      <span>Página {page} de {pages}</span>
      <button type="button" className="button button-outline" disabled={page >= pages} onClick={() => gotoPage(page + 1)}>Próxima <ChevronRight size={17} aria-hidden="true" /></button>
    </nav>}
  </>;
}
