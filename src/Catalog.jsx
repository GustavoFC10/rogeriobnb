import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowDownWideNarrow, ArrowUp, ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
import { useLocation, useSearchParams } from 'react-router';
import AmenityFilters, { amenitiesFromParams, filterKeys, matchingFilters } from './AmenityFilters';
import { ListingCard, PageTitle } from './components';
import { costBenefitOf, sortByClassification, sortByCostBenefit, sortByDefault } from './data/catalogo';
import { useTrip } from './data/viagens';
import { useTripAccess } from './TripAccess';
import useListingInteractions from './useListingInteractions';

const PAGE_SIZE = 12;
const catalogKeys = ['ordem', 'direcao', 'pagina', 'busca', 'cidade', 'caso-especial', ...filterKeys];
const normalize = (text) => text.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{Diacritic}/gu, '');

const defaultOrder = { id: 'padrao', label: 'Padrão' };
const overallOrder = { id: 'nota-geral', label: 'Nota Final', value: costBenefitOf };
const priceOrder = { id: 'preco', label: 'Preço total', value: (item) => item.price };

const otherSorting = {
  classificacao: sortByClassification,
  airbnb: (a, b) => (b.airbnbRating ?? -1) - (a.airbnbRating ?? -1),
  nome: (a, b) => a.title.localeCompare(b.title, 'pt-BR'),
};
const extraOrders = [
  { id: 'classificacao', label: 'Classificação geral' },
  { id: 'airbnb', label: 'Melhor nota Airbnb' },
  { id: 'nome', label: 'Título (A–Z)' },
];

function compareValues(a, b, ascending) {
  if (!Number.isFinite(a)) return Number.isFinite(b) ? 1 : 0;
  if (!Number.isFinite(b)) return -1;
  return ascending ? a - b : b - a;
}

function MobileSort({ order, ascending, options, otherOptions, onApply }) {
  const dialog = useRef(null);
  const content = useRef(null);
  const [draftOrder, setDraftOrder] = useState(order);
  const [draftAscending, setDraftAscending] = useState(ascending);
  const canChangeDirection = options.some(({ id, value }) => id === draftOrder && value);

  function open() {
    setDraftOrder(order);
    setDraftAscending(ascending);
    dialog.current.showModal();
    content.current.scrollTop = 0;
  }

  function apply(event) {
    event.preventDefault();
    dialog.current.close();
    onApply(draftOrder, canChangeDirection && draftAscending);
  }

  return <>
    <button type="button" className="button button-outline catalog-sort-open" aria-haspopup="dialog" onClick={open}>
      <ArrowDownWideNarrow size={17} aria-hidden="true" /> Ordenar
    </button>
    <dialog ref={dialog} className="amenities-dialog catalog-sort-dialog" aria-labelledby="mobile-sort-title"
      onClick={(event) => { if (event.target === event.currentTarget) dialog.current.close(); }}>
      <form className="amenities-sheet" onSubmit={apply}>
        <header className="amenities-sheet-header">
          <h2 id="mobile-sort-title">Ordenar imóveis</h2>
          <button type="button" className="icon-button" autoFocus aria-label="Fechar ordenação" onClick={() => dialog.current.close()}><X size={21} aria-hidden="true" /></button>
        </header>
        <div className="amenities-sheet-content" ref={content}>
          <fieldset className="mobile-sort-options">
            <legend>Ordenar por</legend>
            {[...options, ...otherOptions].map(({ id, label }) => <label key={id}>
              <input type="radio" name="mobile-order" value={id} checked={draftOrder === id}
                onChange={() => { setDraftOrder(id); setDraftAscending(id === 'preco'); }} />
              {label}
            </label>)}
          </fieldset>
          {canChangeDirection && <fieldset className="mobile-sort-direction">
            <legend>Direção</legend>
            <label><input type="radio" name="mobile-direction" checked={!draftAscending} onChange={() => setDraftAscending(false)} /> Maior primeiro</label>
            <label><input type="radio" name="mobile-direction" checked={draftAscending} onChange={() => setDraftAscending(true)} /> Menor primeiro</label>
          </fieldset>}
        </div>
        <footer className="amenities-sheet-footer">
          <button type="submit" className="button button-primary">Aplicar ordenação</button>
        </footer>
      </form>
    </dialog>
  </>;
}

export default function Catalog() {
  const { cities, listings, hasClassification, specialCaseLabels, criteria } = useTrip();
  const { profile } = useTripAccess();
  const { favoriteProfiles, likeCounts } = useListingInteractions(profile);
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const filters = amenitiesFromParams(params);
  const caseOptions = Object.entries(specialCaseLabels);
  const activeCase = caseOptions.find(([id]) => id === params.get('caso-especial'))?.[0];
  const search = params.get('busca') ?? '';
  const [searchInput, setSearchInput] = useState(search);
  useEffect(() => {
    setSearchInput(new URLSearchParams(window.location.search).get('busca') ?? '');
  }, [search]);
  const term = normalize(search).trim();
  const city = cities.includes(params.get('cidade')) ? params.get('cidade') : '';
  const searchMatches = listings.filter((item) => !term || normalize(`${item.title} ${item.city ?? ''} ${item.type ?? ''} ${item.id}`).includes(term));
  const available = city ? searchMatches.filter((item) => item.city === city) : searchMatches;
  const requestedOrder = params.get('ordem');
  const legacyPrice = requestedOrder === 'barato' || requestedOrder === 'caro';
  const orderId = legacyPrice ? 'preco' : requestedOrder;
  const criterionOrders = criteria.map(({ id, label }) => ({
    id, label, isCriterion: true, value: (item) => item.evaluation?.scores[id],
  }));
  const orderOptions = [defaultOrder, ...(hasClassification ? [overallOrder] : []), priceOrder, ...criterionOrders];
  const otherOptions = hasClassification ? extraOrders : extraOrders.slice(1);
  const order = [...orderOptions, ...otherOptions].some(({ id }) => id === orderId) ? orderId : defaultOrder.id;
  const activeOrder = orderOptions.find(({ id }) => id === order);
  const isDefault = activeOrder === defaultOrder;
  const orderLabel = activeOrder?.label ?? otherOptions.find(({ id }) => id === order)?.label;
  const scoreOrder = isDefault ? (hasClassification ? overallOrder : criterionOrders[0]) : activeOrder;
  const rating = scoreOrder === priceOrder ? undefined : scoreOrder;
  const ascending = activeOrder?.value && (requestedOrder === 'barato' || (requestedOrder !== 'caro' && params.get('direcao') === 'asc'));
  const DirectionIcon = ascending ? ArrowUp : ArrowDown;

  const compare = isDefault
    ? (a, b) => sortByDefault(a, b, favoriteProfiles, likeCounts)
    : activeOrder
      ? (a, b) => compareValues(activeOrder.value(a), activeOrder.value(b), ascending) ||
          (activeOrder === overallOrder ? sortByCostBenefit(a, b) : compareValues(a.price, b.price, true))
      : otherSorting[order];
  const filtered = matchingFilters(available, filters, activeCase).sort(compare);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const requestedPage = Number.parseInt(params.get('pagina'), 10) || 1;
  const page = Math.max(1, Math.min(pages, requestedPage));

  function update(changes, options) {
    const current = new URLSearchParams(window.location.search);
    const next = new URLSearchParams([...current].filter(([key]) => catalogKeys.includes(key)));
    next.delete('pagina');
    for (const [key, value] of Object.entries(changes)) {
      if (value == null) next.delete(key);
      else next.set(key, value);
    }
    setParams(next, options);
  }

  function returnToCatalogTop() {
    if (window.matchMedia('(max-width: 650px)').matches) window.scrollTo(0, 0);
  }

  function applyOrder(id, asc) {
    update({ ordem: id === defaultOrder.id ? null : id, direcao: asc ? 'asc' : null });
  }

  function changeSearch(event) {
    const value = event.target.value;
    setSearchInput(value);
    update({ busca: value || null }, { replace: true });
  }

  function applyFilters(selection, caseId, selectedCity) {
    const amenities = Object.fromEntries(filterKeys.map((id) => [id, selection[id]]));
    update({ ...amenities, 'caso-especial': caseId, cidade: selectedCity || null });
    returnToCatalogTop();
  }

  function gotoPage(next) {
    update({ pagina: next === 1 ? null : next });
    document.getElementById('resultados')?.scrollIntoView({ block: 'start' });
  }

  if (!listings.length) return <PageTitle title="Imóveis" description="Os anúncios desta viagem aparecerão aqui após a importação dos links." />;

  return <div className="catalog-page">
    <PageTitle title="Imóveis" />

    <section className="surface catalog-priority" aria-labelledby="catalog-order-title">
      <div className="catalog-order-heading">
        <ArrowDownWideNarrow size={19} aria-hidden="true" /><h2 id="catalog-order-title">Ordenar imóveis</h2><span id="catalog-order-help">Selecione o mesmo critério para inverter a ordem.</span>
      </div>
      <div className="order-options" role="group" aria-labelledby="catalog-order-title" aria-describedby="catalog-order-help">
        {orderOptions.map(({ id, label, value }) => <button key={id} type="button" aria-pressed={order === id} aria-describedby={order === id && value ? 'catalog-order-direction' : undefined} onClick={() => applyOrder(id, value && order === id && !ascending)}>
          {label}{order === id && value && <DirectionIcon size={14} aria-hidden="true" />}
        </button>)}
      </div>
      <span className="visually-hidden" id="catalog-order-direction" role="status">{activeOrder?.value && (ascending ? 'Do menor para o maior' : 'Do maior para o menor')}</span>
    </section>

    <div className="catalog-toolbar">
      <label className="search-box"><Search size={18} aria-hidden="true" /><input type="search" aria-label="Buscar imóveis" placeholder="Buscar imóveis" value={searchInput} onChange={changeSearch} /></label>
      <select className="catalog-city" aria-label="Cidade" value={city} onChange={(event) => update({ cidade: event.target.value || null })}>
        <option value="">Todas as cidades</option>
        {cities.map((name) => <option key={name}>{name}</option>)}
      </select>
      <MobileSort order={order} ascending={ascending} options={orderOptions} otherOptions={otherOptions} onApply={(id, asc) => {
        applyOrder(id, asc);
        returnToCatalogTop();
      }} />
      <AmenityFilters listings={searchMatches} cities={cities} city={city} filters={filters} caseOptions={caseOptions} activeCase={activeCase} onApply={applyFilters} />
    </div>

    <div className="results-heading" id="resultados">
      <p aria-live="polite"><strong>{filtered.length}</strong> {filtered.length === 1 ? 'imóvel encontrado' : 'imóveis encontrados'}{city && <span className="mobile-result-city"> · {city}</span>}</p>
      <span className="mobile-results-sort">{activeOrder?.value && <DirectionIcon size={13} aria-hidden="true" />}{orderLabel}</span>
      <label className="sort-select"><ArrowDownWideNarrow size={17} aria-hidden="true" /><select aria-label="Outras ordenações" value={activeOrder ? '' : order} onChange={(event) => update({ ordem: event.target.value, direcao: null })}>
        <option value="" disabled>Outras ordenações</option>{otherOptions.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
      </select></label>
    </div>

    {filtered.length ? <div className="listing-grid catalog-feed">{filtered.map((item, index) => <ListingCard key={item.id}
      listing={item} rating={rating} favoriteProfiles={favoriteProfiles} profileId={profile?.id} mobileOnly={Math.floor(index / PAGE_SIZE) + 1 !== page}
      priority={index === 0 || index === (page - 1) * PAGE_SIZE}
      from={`${location.pathname}${location.search}`} />)}</div> : <div className="surface empty-state"><Search size={26} aria-hidden="true" /><h2>Nenhum imóvel neste recorte</h2><p>Ajuste a busca, a cidade ou os filtros.</p></div>}
    {pages > 1 && <nav className="pagination catalog-pagination" aria-label="Paginação dos imóveis">
      <button type="button" className="button button-outline" disabled={page <= 1} onClick={() => gotoPage(page - 1)}><ChevronLeft size={17} aria-hidden="true" /> Anterior</button>
      <span>Página {page} de {pages}</span>
      <button type="button" className="button button-outline" disabled={page >= pages} onClick={() => gotoPage(page + 1)}>Próxima <ChevronRight size={17} aria-hidden="true" /></button>
    </nav>}
  </div>;
}
