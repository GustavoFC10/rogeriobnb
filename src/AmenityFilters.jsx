import { useRef, useState } from 'react';
import { AirVent, Check, CircleHelp, CookingPot, Fan, Flame, LayoutGrid, Microwave, Minus, Refrigerator, ShieldAlert, SquareParking, Tv, Warehouse, WashingMachine, Waves, Wifi, Wind, X } from 'lucide-react';
import { amenityLabels } from './data/amenities.mjs';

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
  const value = listing.amenities?.[id];
  return value === true ? 'sim' : value === false ? 'nao' : 'sem-dados';
}

export function matchingAmenities(listings, filters) {
  const selections = Object.entries(filters);
  return listings.filter((listing) => selections.every(([id, state]) => statusOf(listing, id) === state));
}

export function amenitiesFromParams(params) {
  return Object.fromEntries(Object.keys(amenityLabels).flatMap((id) => {
    const value = params.get(id);
    return Object.hasOwn(states, value) ? [[id, value]] : [];
  }));
}

export default function AmenityFilters({ listings, filters, onApply }) {
  const dialog = useRef(null);
  const [draft, setDraft] = useState({});
  const selections = Object.entries(filters);
  const resultCount = matchingAmenities(listings, draft).length;

  function open() {
    setDraft(filters);
    dialog.current.showModal();
  }

  function toggle(id, state) {
    setDraft((current) => {
      const next = { ...current };
      if (next[id] === state) delete next[id];
      else next[id] = state;
      return next;
    });
  }

  return <section className="surface amenities-filter" aria-label="Filtrar imóveis por comodidades">
    <div className="amenities-filter-heading">
      <span className="amenities-filter-icon"><LayoutGrid size={21} aria-hidden="true" /></span>
      <div><h2>Comodidades</h2><p>Ar-condicionado, Wi-Fi, piscina e mais</p></div>
      <button type="button" className="button button-primary amenities-open" aria-haspopup="dialog" onClick={open}>
        Escolher comodidades{selections.length > 0 && <span className="amenities-count">{selections.length}</span>}
      </button>
    </div>
    {selections.length > 0 && <div className="amenities-applied" aria-label="Comodidades selecionadas">
      {selections.map(([id, state]) => {
        const Icon = icons[id];
        return <button type="button" key={id} aria-label={`Remover filtro de ${amenityLabels[id]}`} onClick={() => onApply(Object.fromEntries(selections.filter(([key]) => key !== id)))}>
          <Icon size={15} aria-hidden="true" /><span>{amenityLabels[id]} <small>{states[state].label}</small></span><X size={14} aria-hidden="true" />
        </button>;
      })}
    </div>}

    <dialog ref={dialog} className="amenities-dialog" aria-labelledby="amenities-title" onClick={(event) => { if (event.target === event.currentTarget) dialog.current.close(); }}>
      <div className="amenities-sheet">
        <header className="amenities-sheet-header">
          <div><h2 id="amenities-title">Escolher comodidades</h2><p>Combine os itens. Use “Incerto” para ver anúncios sem confirmação da comodidade.</p></div>
          <button type="button" className="icon-button" autoFocus aria-label="Fechar filtros de comodidades" onClick={() => dialog.current.close()}><X size={21} aria-hidden="true" /></button>
        </header>
        <div className="amenities-grid">
          {Object.entries(amenityLabels).map(([id, name]) => {
            const Icon = icons[id];
            const counts = { sim: 0, nao: 0, 'sem-dados': 0 };
            for (const listing of listings) counts[statusOf(listing, id)]++;
            return <div key={id} className="amenity-card" data-active={Boolean(draft[id])}>
              <div className="amenity-card-label"><Icon size={20} aria-hidden="true" /><h3 id={`amenity-${id}`}>{name}</h3></div>
              <div className="amenity-states" role="group" aria-labelledby={`amenity-${id}`}>
                {Object.entries(states).map(([state, { label, short, icon: StateIcon }]) => <button key={state} type="button" data-status={state} aria-pressed={draft[id] === state} aria-label={`${label}, ${counts[state]} imóveis`} onClick={() => toggle(id, state)}>
                  <span><StateIcon size={13} aria-hidden="true" />{short}</span><strong>{counts[state]}</strong>
                </button>)}
              </div>
            </div>;
          })}
        </div>
        <footer className="amenities-sheet-footer">
          <button type="button" className="button button-outline" disabled={Object.keys(draft).length === 0} onClick={() => setDraft({})}>Limpar</button>
          <span className="visually-hidden" role="status">{resultCount} {resultCount === 1 ? 'imóvel encontrado' : 'imóveis encontrados'}</span>
          <button type="button" className="button button-primary" onClick={() => { onApply(draft); dialog.current.close(); }}>
            {`Ver ${resultCount} ${resultCount === 1 ? 'imóvel' : 'imóveis'}`}
          </button>
        </footer>
      </div>
    </dialog>
  </section>;
}
