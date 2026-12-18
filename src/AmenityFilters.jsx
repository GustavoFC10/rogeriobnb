import { useRef, useState } from 'react';
import { AirVent, Check, CircleHelp, CookingPot, Fan, Flame, Microwave, Minus, Refrigerator, ShieldAlert, SlidersHorizontal, SquareParking, Tag, Tv, Warehouse, WashingMachine, Waves, Wifi, Wind, X } from 'lucide-react';
import { amenityLabels } from './data/amenities.mjs';
import { isEconomical, isLuxury, savingsThreshold } from './data/catalogo';

const badges = { beta: 'BETA', luxo: 'LUXO', economico: 'ECONOMICO' };
export const filterKeys = [...Object.keys(amenityLabels), ...Object.keys(badges)];

const icons = {
  ar_condicionado: AirVent, wifi: Wifi, piscina: Waves, churrasqueira: Flame, cozinha: CookingPot,
  estacionamento_gratuito: SquareParking, garagem: Warehouse, ventilador: Fan, tv: Tv,
  maquina_lavar: WashingMachine, geladeira: Refrigerator, micro_ondas: Microwave,
  detector_fumaca: ShieldAlert, detector_monoxido_carbono: Wind,
};

const states = {
  sim: { label: 'Oferecido', short: 'Tem', icon: Check },
  nao: { label: 'Não oferecido', short: 'Não tem', icon: Minus },
  'sem-dados': { label: 'Sem confirmação', short: 'Incerto', icon: CircleHelp },
};

function statusOf(listing, id) {
  if (id === 'beta') return listing.evaluation?.provisional ? 'sim' : 'nao';
  if (id === 'luxo') return isLuxury(listing) ? 'sim' : 'nao';
  if (id === 'economico') return isEconomical(listing) ? 'sim' : 'nao';
  const value = listing.amenities?.[id];
  return value === true ? 'sim' : value === false ? 'nao' : 'sem-dados';
}

export function matchingFilters(listings, filters, caseId) {
  const selections = Object.entries(filters);
  return listings.filter((listing) => (!caseId || listing.specialCases?.some(({ id }) => id === caseId))
    && selections.every(([id, state]) => statusOf(listing, id) === state));
}

export function amenitiesFromParams(params) {
  return Object.fromEntries(filterKeys.flatMap((id) => {
    const value = params.get(id);
    if (Object.hasOwn(badges, id) && value === 'sem-dados') return [];
    return Object.hasOwn(states, value) ? [[id, value]] : [];
  }));
}

export default function AmenityFilters({ listings, cities, city, filters, caseOptions, activeCase, onApply }) {
  const dialog = useRef(null);
  const content = useRef(null);
  const [draft, setDraft] = useState({});
  const [draftCase, setDraftCase] = useState(undefined);
  const [draftCity, setDraftCity] = useState('');
  const activeCount = Object.keys(filters).length + Number(Boolean(activeCase)) + Number(Boolean(city));
  const listingsInCity = draftCity ? listings.filter((listing) => listing.city === draftCity) : listings;
  const listingsInCase = draftCase ? matchingFilters(listingsInCity, {}, draftCase) : listingsInCity;
  const resultCount = matchingFilters(listingsInCase, draft).length;

  function open() {
    setDraft(filters);
    setDraftCase(activeCase);
    setDraftCity(city);
    dialog.current.showModal();
    content.current.scrollTop = 0;
  }

  function toggle(id, state) {
    setDraft((current) => {
      const next = { ...current };
      if (next[id] === state) delete next[id];
      else next[id] = state;
      return next;
    });
  }

  return <>
    <button type="button" className="button button-outline catalog-filters-open" aria-haspopup="dialog" onClick={open}>
      <SlidersHorizontal size={16} aria-hidden="true" /> Filtros{activeCount > 0 && <span className="amenities-count">{activeCount}</span>}
    </button>

    <dialog ref={dialog} className="amenities-dialog" aria-labelledby="amenities-title" onClick={(event) => { if (event.target === event.currentTarget) dialog.current.close(); }}>
      <div className="amenities-sheet">
        <header className="amenities-sheet-header">
          <h2 id="amenities-title">Filtros</h2>
          <button type="button" className="icon-button" autoFocus aria-label="Fechar filtros" onClick={() => dialog.current.close()}><X size={21} aria-hidden="true" /></button>
        </header>
        <div className="amenities-sheet-content" ref={content}>
          <label className="filter-city">
            <span>Cidade</span>
            <select value={draftCity} onChange={(event) => setDraftCity(event.target.value)}>
              <option value="">Todas as cidades</option>
              {cities.map((name) => <option key={name}>{name}</option>)}
            </select>
          </label>
          {caseOptions.length > 0 && <section className="catalog-cases" aria-labelledby="catalog-cases-title">
            <h3 id="catalog-cases-title"><Tag size={16} aria-hidden="true" /> Casos especiais</h3>
            <div className="catalog-case-options">
              {caseOptions.map(([id, label]) => <button type="button" key={id} aria-pressed={id === draftCase} onClick={() => setDraftCase(id === draftCase ? undefined : id)}>
                {label} <span>{matchingFilters(listingsInCity, draft, id).length}</span>
              </button>)}
            </div>
          </section>}
          <h3 className="amenities-heading">Etiquetas</h3>
          <p className="amenities-help">LUXO exige qualidade a partir do percentil 95, piscina, ar-condicionado e notas de pelo menos 8 em infraestrutura, convivência, acomodação e conservação, com ao menos uma nota 9 ou superior. ECONOMICO indica economia de pelo menos {savingsThreshold * 100}% sobre a referência da viagem, mesmo sem avaliação.</p>
          <div className="badge-filters">
            {Object.entries(badges).map(([id, label]) => {
              const others = { ...draft };
              delete others[id];
              const pool = matchingFilters(listingsInCase, others);
              const count = pool.filter(item => statusOf(item, id) === 'sim').length;
              return <div className="badge-filter" key={id} role="group" aria-label={label}>
                <span className="filter-tag" data-tag={id}>{label}</span>
                <div className="amenity-states">
                  {['sim', 'nao'].map(state => <button type="button" key={state} data-status={state}
                    aria-pressed={draft[id] === state} onClick={() => toggle(id, state)}>
                    {state === 'sim' ? 'Com' : 'Sem'} <strong>{state === 'sim' ? count : pool.length - count}</strong>
                  </button>)}
                </div>
              </div>;
            })}
          </div>
          <h3 className="amenities-heading">Comodidades</h3>
          <p className="amenities-help">“Incerto” indica que o anúncio capturado não confirma a comodidade.</p>
          <div className="amenities-grid">
            {Object.entries(amenityLabels).map(([id, name]) => {
              const Icon = icons[id];
              const counts = { sim: 0, nao: 0, 'sem-dados': 0 };
              for (const listing of listingsInCase) counts[statusOf(listing, id)]++;
              return <div key={id} className="amenity-card" data-active={Boolean(draft[id])}>
                <div className="amenity-card-label"><Icon size={20} aria-hidden="true" /><h4 id={`amenity-${id}`}>{name}</h4></div>
                <div className="amenity-states" role="group" aria-labelledby={`amenity-${id}`}>
                  {Object.entries(states).map(([state, { label, short, icon: StateIcon }]) => <button key={state} type="button" data-status={state} aria-pressed={draft[id] === state} aria-label={`${label}, ${counts[state]} imóveis`} onClick={() => toggle(id, state)}>
                    <span><StateIcon size={13} aria-hidden="true" />{short}</span><strong>{counts[state]}</strong>
                  </button>)}
                </div>
              </div>;
            })}
          </div>
        </div>
        <footer className="amenities-sheet-footer">
          <button type="button" className="button button-outline" disabled={!draftCity && !draftCase && Object.keys(draft).length === 0} onClick={() => { setDraft({}); setDraftCase(undefined); setDraftCity(''); }}>Limpar</button>
          <span className="visually-hidden" role="status">{resultCount} {resultCount === 1 ? 'imóvel encontrado' : 'imóveis encontrados'}</span>
          <button type="button" className="button button-primary" onClick={() => { dialog.current.close(); onApply(draft, draftCase, draftCity); }}>
            {`Ver ${resultCount} ${resultCount === 1 ? 'imóvel' : 'imóveis'}`}
          </button>
        </footer>
      </div>
    </dialog>
  </>;
}
