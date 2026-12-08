import { ArrowDown, ArrowDownWideNarrow, ArrowUp, ChevronLeft, ChevronRight, Search, Tag } from 'lucide-react';
import { useLocation, useSearchParams } from 'react-router';
import AmenityFilters, { amenitiesFromParams, matchingAmenities } from './AmenityFilters';
import { ListingCard, PageTitle } from './components';
import { amenityLabels } from './data/amenities.mjs';
import { classificationOf, criteria, sortByClassification } from './data/catalogo';
import { useTrip } from './data/viagens';

const PAGE_SIZE = 12;
const catalogKeys = ['ordem', 'direcao', 'pagina', 'caso-especial', ...Object.keys(amenityLabels)];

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

function listingsForCase(listings, caseId) {
  return listings.filter((listing) => listing.specialCases?.some(({ id }) => id === caseId));
}

export default function Catalog() {
  const { listings, hasClassification, specialCaseLabels } = useTrip();
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const filters = amenitiesFromParams(params);
  const caseOptions = Object.entries(specialCaseLabels);
  const activeCase = caseOptions.find(([id]) => id === params.get('caso-especial'))?.[0];
  const available = activeCase ? listingsForCase(listings, activeCase) : listings;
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

  const compare = activeOrder
    ? (a, b) => compareValues(activeOrder.value(a), activeOrder.value(b), ascending) || compareValues(a.price, b.price, true)
    : otherSorting[order];
  const filtered = matchingAmenities(available, filters).sort(compare);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const requestedPage = Number.parseInt(params.get('pagina'), 10) || 1;
  const page = Math.max(1, Math.min(pages, requestedPage));
  const visible = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  function update(changes) {
    const next = new URLSearchParams([...params].filter(([key]) => catalogKeys.includes(key)));
    next.delete('pagina');
    for (const [key, value] of Object.entries(changes)) {
      if (value == null) next.delete(key);
      else next.set(key, value);
    }
    setParams(next);
  }

  function applyAmenities(selection) {
    update(Object.fromEntries(Object.keys(amenityLabels).map((id) => [id, selection[id]])));
  }

  function gotoPage(next) {
    update({ pagina: next === 1 ? null : next });
    document.getElementById('resultados')?.scrollIntoView({ block: 'start' });
  }

  if (!listings.length) return <PageTitle title="Imóveis" description="Os anúncios desta viagem aparecerão aqui após a importação dos links." />;

  return <>
    <PageTitle title="Imóveis" />

    <AmenityFilters listings={available} filters={filters} onApply={applyAmenities} />

    {caseOptions.length > 0 && <section className="catalog-cases" aria-labelledby="catalog-cases-title">
      <h2 id="catalog-cases-title"><Tag size={16} aria-hidden="true" /> Casos especiais</h2>
      <div className="catalog-case-options">
        {caseOptions.map(([id, label]) => <button type="button" key={id} aria-pressed={id === activeCase} onClick={() => update({ 'caso-especial': id === activeCase ? null : id })}>
          {label} <span>{matchingAmenities(listingsForCase(listings, id), filters).length}</span>
        </button>)}
      </div>
    </section>}

    <section className="surface catalog-priority" aria-labelledby="catalog-order-title">
      <div className="catalog-order-heading">
        <ArrowDownWideNarrow size={19} aria-hidden="true" /><h2 id="catalog-order-title">Ordenar imóveis</h2><span id="catalog-order-help">Selecione o mesmo critério para inverter a ordem.</span>
      </div>
      <div className="order-options" role="group" aria-labelledby="catalog-order-title" aria-describedby="catalog-order-help">
        {orderOptions.map(({ id, label }) => <button key={id} type="button" aria-pressed={order === id} aria-describedby={order === id ? 'catalog-order-direction' : undefined} onClick={() => update({ ordem: id, direcao: order === id && !ascending ? 'asc' : null })}>
          {label}{order === id && <DirectionIcon size={14} aria-hidden="true" />}
        </button>)}
      </div>
      <span className="visually-hidden" id="catalog-order-direction" role="status">{activeOrder && (ascending ? 'Do menor para o maior' : 'Do maior para o menor')}</span>
    </section>

    <div className="results-heading" id="resultados">
      <p aria-live="polite"><strong>{filtered.length}</strong> {filtered.length === 1 ? 'imóvel encontrado' : 'imóveis encontrados'}</p>
      <label className="sort-select"><ArrowDownWideNarrow size={17} aria-hidden="true" /><select aria-label="Outras ordenações" value={activeOrder ? '' : order} onChange={(event) => update({ ordem: event.target.value, direcao: null })}>
        <option value="" disabled>Outras ordenações</option>{hasClassification && <option value="classificacao">Classificação geral</option>}<option value="airbnb">Melhor nota Airbnb</option><option value="nome">Título (A–Z)</option>
      </select></label>
    </div>

    {visible.length ? <div className="listing-grid">{visible.map((item) => <ListingCard key={item.id} listing={item} rating={rating} from={`${location.pathname}${location.search}`} />)}</div> : <div className="surface empty-state"><Search size={26} aria-hidden="true" /><h2>Nenhum imóvel neste recorte</h2><p>Ajuste as comodidades ou o caso especial para ampliar a busca.</p></div>}
    {pages > 1 && <nav className="pagination" aria-label="Paginação dos imóveis">
      <button type="button" className="button button-outline" disabled={page <= 1} onClick={() => gotoPage(page - 1)}><ChevronLeft size={17} aria-hidden="true" /> Anterior</button>
      <span>Página {page} de {pages}</span>
      <button type="button" className="button button-outline" disabled={page >= pages} onClick={() => gotoPage(page + 1)}>Próxima <ChevronRight size={17} aria-hidden="true" /></button>
    </nav>}
  </>;
}
