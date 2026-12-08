import { useState } from 'react';
import { ArrowDown, ArrowDownWideNarrow, ArrowUp, ChevronDown, ChevronLeft, ChevronRight, Search, SlidersHorizontal, X } from 'lucide-react';
import { useLocation, useSearchParams } from 'react-router';
import { ListingCard, PageTitle } from './components';
import { classificationOf, criteria, eligibilityLabels, number, sortByClassification, tierOf, tiers } from './data/catalogo';
import { useTrip } from './data/viagens';

const PAGE_SIZE = 12;
const fields = [
  { key: 'quartos', label: 'Mínimo de quartos', value: (item) => item.bedrooms },
  { key: 'camas', label: 'Mínimo de camas', value: (item) => item.beds },
  { key: 'nota-airbnb', label: 'Nota mínima no Airbnb', value: (item) => item.airbnbRating, max: 5, step: 0.1 },
];

const normalize = (text) => text.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{Diacritic}/gu, '');
const minimum = (listingValue, filter) => filter == null || filter === '' || (Number.isFinite(listingValue) && listingValue >= Number(filter));
const maximum = (listingValue, filter) => filter == null || filter === '' || (Number.isFinite(listingValue) && listingValue <= Number(filter));
const below = (listingValue, filter) => filter == null || filter === '' || (Number.isFinite(listingValue) && listingValue < Number(filter));

const priceFilters = [
  { key: 'preco-min', label: 'Preço a partir de', matches: minimum },
  { key: 'preco-acima', label: 'Preço acima de', matches: (price, value) => value == null || (Number.isFinite(price) && price > Number(value)) },
  { key: 'preco-max', label: 'Preço até', matches: maximum },
];

function filterListings(listings, params) {
  const search = normalize(params.get('busca') ?? '').trim();
  const city = params.get('cidade');
  const type = params.get('tipo');
  const review = params.get('avaliacao');
  const eligibility = params.get('elegibilidade');
  const tier = params.get('classe');
  const specialCase = params.get('caso-especial');
  return listings.filter((item) => {
    if (search && !normalize(`${item.title} ${item.city ?? ''} ${item.type ?? ''} ${item.id}`).includes(search)) return false;
    if ((city && item.city !== city) || (type && item.type !== type)) return false;
    if (tier && tierOf(item) !== tier) return false;
    if (specialCase && !item.specialCases?.some(({ id }) => id === specialCase)) return false;
    if ((review === 'com' && !item.evaluation) || (review === 'sem' && item.evaluation)) return false;
    if (eligibility && item.evaluation?.eligibility !== eligibility) return false;
    return priceFilters.every(({ key, matches }) => matches(item.price, params.get(key)))
      && fields.every(({ key, value }) => minimum(value(item), params.get(key)))
      && criteria.every(({ id }) => minimum(item.evaluation?.scores[id], params.get(`nota-${id}`)) && below(item.evaluation?.scores[id], params.get(`abaixo-${id}`)));
  });
}

const overallOrder = { id: 'nota-geral', label: 'Nota geral', value: (item) => classificationOf(item)?.pontuacao_geral };
const criterionOrders = [
  { id: 'preco', label: 'Preço total', value: (item) => item.price },
  ...criteria.map(({ id, label }) => ({ id, label, value: (item) => item.evaluation?.scores[id] })),
];

const otherSorting = {
  classificacao: sortByClassification,
  airbnb: (a, b) => (b.airbnbRating ?? -1) - (a.airbnbRating ?? -1),
  nome: (a, b) => a.title.localeCompare(b.title, 'pt-BR'),
};

function compareValues(a, b, ascending) {
  if (!Number.isFinite(a)) return Number.isFinite(b) ? 1 : 0;
  if (!Number.isFinite(b)) return -1;
  return ascending ? a - b : b - a;
}

function orderParams(order, ascending, current) {
  const next = new URLSearchParams(current);
  next.set('ordem', order);
  if (ascending) next.set('direcao', 'asc');
  else next.delete('direcao');
  next.delete('pagina');
  next.delete('preco-exato');
  return next;
}

export default function Catalog() {
  const { cities, listings, types, hasClassification, specialCaseLabels } = useTrip();
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const activeTier = tiers.find(({ id }) => id === params.get('classe'));
  const caseOptions = Object.entries(specialCaseLabels);
  const activeCase = caseOptions.find(([id]) => id === params.get('caso-especial'));
  const requestedOrder = params.get('ordem');
  const legacyPrice = requestedOrder === 'barato' || requestedOrder === 'caro';
  const orderId = legacyPrice ? 'preco' : requestedOrder;
  const defaultOrder = hasClassification ? overallOrder.id : criteria[0].id;
  const orderOptions = hasClassification ? [overallOrder, ...criterionOrders] : criterionOrders;
  const order = orderOptions.some(({ id }) => id === orderId) || Object.hasOwn(otherSorting, orderId) ? orderId : defaultOrder;
  const activeOrder = orderOptions.find(({ id }) => id === order);
  const rating = order === 'preco' ? undefined : activeOrder;
  const ascending = requestedOrder === 'barato' || (requestedOrder !== 'caro' && params.get('direcao') === 'asc');
  const DirectionIcon = ascending ? ArrowUp : ArrowDown;
  const [filtersOpen, setFiltersOpen] = useState(false);
  const activeFilters = [...params].filter(([key]) => !['ordem', 'direcao', 'pagina', 'busca', 'cidade', 'preco-exato'].includes(key));
  const activePriceFilters = priceFilters.filter(({ key }) => params.has(key));
  const scoreBounds = criteria.filter(({ id }) => params.has(`abaixo-${id}`));
  const compare = activeOrder
    ? (a, b) => compareValues(activeOrder.value(a), activeOrder.value(b), ascending) || compareValues(a.price, b.price, true)
    : otherSorting[order];
  const filtered = filterListings(listings, params).sort(compare);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const requestedPage = Number.parseInt(params.get('pagina'), 10) || 1;
  const page = Math.max(1, Math.min(pages, requestedPage));
  const visible = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const hasFilters = params.has('busca') || params.has('cidade') || activeFilters.length > 0;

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

  if (!listings.length) return <><PageTitle title="Imóveis" description="Os anúncios desta viagem aparecerão aqui após a importação dos links." /></>;

  return <>
    <PageTitle title="Imóveis" />

    <section className="surface catalog-priority" aria-labelledby="catalog-order-title">
      <div className="catalog-order-heading">
        <ArrowDownWideNarrow size={19} aria-hidden="true" /><h2 id="catalog-order-title">Ordenar imóveis</h2><span id="catalog-order-help">Selecione o mesmo critério para inverter a ordem.</span>
      </div>
      <div className="order-options" role="group" aria-labelledby="catalog-order-title" aria-describedby="catalog-order-help">
        {orderOptions.map(({ id, label }) => <button key={id} type="button" aria-pressed={order === id} aria-describedby={order === id ? 'catalog-order-direction' : undefined} onClick={() => setParams(orderParams(id, order === id && !ascending, params))}>
          {label}{order === id && <DirectionIcon size={14} aria-hidden="true" />}
        </button>)}
      </div>
      <span className="visually-hidden" id="catalog-order-direction" role="status">{activeOrder && (ascending ? 'Do menor para o maior' : 'Do maior para o menor')}</span>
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
        {hasClassification && select('classe', 'Classificação geral', 'Todas as classes', tiers.map(({ id, label }) => [id, label]))}
        {caseOptions.length > 0 && select('caso-especial', 'Caso especial', 'Todos os imóveis', caseOptions)}
      </div>
      <details className="subjective-filters" open={criteria.some(({ id }) => params.has(`nota-${id}`) || params.has(`abaixo-${id}`)) || undefined}>
        <summary><span>Notas mínimas por critério GPT <small>Escala de 0 a 10</small></span><ChevronDown size={18} aria-hidden="true" /></summary>
        <div className="filter-grid">
          {criteria.map(({ id, label }) => <label key={id}><span>{label}</span><input type="number" min="0" max="10" step="0.1" value={params.get(`nota-${id}`) ?? ''} placeholder="Qualquer" onChange={(event) => update(`nota-${id}`, event.target.value, { replace: true })} /></label>)}
        </div>
      </details>
    </section>}

    {(activeTier || activeCase || activePriceFilters.length > 0 || scoreBounds.length > 0) && <div className="chart-filters" aria-label="Filtros aplicados">
      {activeTier && <button type="button" onClick={() => update('classe', '')}>{activeTier.label} <X size={15} aria-label="Remover classe" /></button>}
      {activeCase && <button type="button" onClick={() => update('caso-especial', '')}>{activeCase[1]} <X size={15} aria-label="Remover caso especial" /></button>}
      {activePriceFilters.map(({ key, label }) => <button key={key} type="button" onClick={() => update(key, '')}>{label} R$ {number(Number(params.get(key)))} <X size={15} aria-label="Remover limite" /></button>)}
      {scoreBounds.map(({ id, label }) => <button key={id} type="button" onClick={() => update(`abaixo-${id}`, '')}>{label} abaixo de {number(Number(params.get(`abaixo-${id}`)))} <X size={15} aria-label="Remover limite" /></button>)}
    </div>}

    <div className="results-heading" id="resultados">
      <p aria-live="polite"><strong>{filtered.length}</strong> {filtered.length === 1 ? 'imóvel encontrado' : 'imóveis encontrados'}{hasFilters && <button className="clear-filters" type="button" onClick={() => setParams(orderParams(order, !!activeOrder && ascending))}>Limpar filtros</button>}</p>
      <label className="sort-select"><ArrowDownWideNarrow size={17} aria-hidden="true" /><select aria-label="Outras ordenações" value={activeOrder ? '' : order} onChange={(event) => setParams(orderParams(event.target.value, false, params))}>
        <option value="" disabled>Outras ordenações</option>{hasClassification && <option value="classificacao">Classificação geral</option>}<option value="airbnb">Melhor nota Airbnb</option><option value="nome">Título (A–Z)</option>
      </select></label>
    </div>

    {visible.length ? <div className="listing-grid">{visible.map((item) => <ListingCard key={item.id} listing={item} rating={rating} from={`${location.pathname}${location.search}`} />)}</div> : <div className="surface empty-state"><Search size={26} aria-hidden="true" /><h2>Nenhum imóvel neste recorte</h2><p>Ajuste os filtros para ampliar a busca.</p></div>}
    {pages > 1 && <nav className="pagination" aria-label="Paginação dos imóveis">
      <button type="button" className="button button-outline" disabled={page <= 1} onClick={() => gotoPage(page - 1)}><ChevronLeft size={17} aria-hidden="true" /> Anterior</button>
      <span>Página {page} de {pages}</span>
      <button type="button" className="button button-outline" disabled={page >= pages} onClick={() => gotoPage(page + 1)}>Próxima <ChevronRight size={17} aria-hidden="true" /></button>
    </nav>}
  </>;
}
