import { ArrowDown, ArrowDownWideNarrow, ArrowUp, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { useLocation, useSearchParams } from 'react-router';
import AmenityFilters, { amenitiesFromParams, matchingFilters } from './AmenityFilters';
import { ListingCard, PageTitle } from './components';
import { amenityLabels } from './data/amenities.mjs';
import { classificationOf, criteria, sortByClassification } from './data/catalogo';
import { useTrip } from './data/viagens';

const PAGE_SIZE = 12;
const catalogKeys = ['ordem', 'direcao', 'pagina', 'busca', 'cidade', 'caso-especial', ...Object.keys(amenityLabels)];
const normalize = (text) => text.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{Diacritic}/gu, '');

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

export default function Catalog() {
  const { cities, listings, hasClassification, specialCaseLabels } = useTrip();
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const filters = amenitiesFromParams(params);
  const caseOptions = Object.entries(specialCaseLabels);
  const activeCase = caseOptions.find(([id]) => id === params.get('caso-especial'))?.[0];
  const search = params.get('busca') ?? '';
  const term = normalize(search).trim();
  const city = cities.includes(params.get('cidade')) ? params.get('cidade') : '';
  const available = listings.filter((item) => (!city || item.city === city)
    && (!term || normalize(`${item.title} ${item.city ?? ''} ${item.type ?? ''} ${item.id}`).includes(term)));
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
  const filtered = matchingFilters(available, filters, activeCase).sort(compare);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const requestedPage = Number.parseInt(params.get('pagina'), 10) || 1;
  const page = Math.max(1, Math.min(pages, requestedPage));

  function update(changes, options) {
    const next = new URLSearchParams([...params].filter(([key]) => catalogKeys.includes(key)));
    next.delete('pagina');
    for (const [key, value] of Object.entries(changes)) {
      if (value == null) next.delete(key);
      else next.set(key, value);
    }
    setParams(next, options);
  }

  function applyFilters(selection, caseId) {
    const amenities = Object.fromEntries(Object.keys(amenityLabels).map((id) => [id, selection[id]]));
    update({ ...amenities, 'caso-especial': caseId });
  }

  function gotoPage(next) {
    update({ pagina: next === 1 ? null : next });
    document.getElementById('resultados')?.scrollIntoView({ block: 'start' });
  }

  if (!listings.length) return <PageTitle title="Imóveis" description="Os anúncios desta viagem aparecerão aqui após a importação dos links." />;

  return <>
    <PageTitle title="Imóveis" />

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

    <div className="catalog-toolbar">
      <label className="search-box"><Search size={18} aria-hidden="true" /><input type="search" aria-label="Buscar imóveis" placeholder="Buscar imóveis" value={search} onChange={(event) => update({ busca: event.target.value || null }, { replace: true })} /></label>
      <select aria-label="Cidade" value={city} onChange={(event) => update({ cidade: event.target.value || null })}>
        <option value="">Todas as cidades</option>
        {cities.map((name) => <option key={name}>{name}</option>)}
      </select>
      <AmenityFilters listings={available} filters={filters} caseOptions={caseOptions} activeCase={activeCase} onApply={applyFilters} />
    </div>

    <div className="results-heading" id="resultados">
      <p aria-live="polite"><strong>{filtered.length}</strong> {filtered.length === 1 ? 'imóvel encontrado' : 'imóveis encontrados'}</p>
      <label className="sort-select"><ArrowDownWideNarrow size={17} aria-hidden="true" /><select aria-label="Outras ordenações" value={activeOrder ? '' : order} onChange={(event) => update({ ordem: event.target.value, direcao: null })}>
        <option value="" disabled>Outras ordenações</option>{hasClassification && <option value="classificacao">Classificação geral</option>}<option value="airbnb">Melhor nota Airbnb</option><option value="nome">Título (A–Z)</option>
      </select></label>
    </div>

    {filtered.length ? <div className="listing-grid catalog-feed">{filtered.map((item, index) => <ListingCard key={item.id}
      listing={item} rating={rating} mobileOnly={Math.floor(index / PAGE_SIZE) + 1 !== page}
      from={`${location.pathname}${location.search}`} />)}</div> : <div className="surface empty-state"><Search size={26} aria-hidden="true" /><h2>Nenhum imóvel neste recorte</h2><p>Ajuste a busca, a cidade ou os filtros.</p></div>}
    {pages > 1 && <nav className="pagination catalog-pagination" aria-label="Paginação dos imóveis">
      <button type="button" className="button button-outline" disabled={page <= 1} onClick={() => gotoPage(page - 1)}><ChevronLeft size={17} aria-hidden="true" /> Anterior</button>
      <span>Página {page} de {pages}</span>
      <button type="button" className="button button-outline" disabled={page >= pages} onClick={() => gotoPage(page + 1)}>Próxima <ChevronRight size={17} aria-hidden="true" /></button>
    </nav>}
  </>;
}
