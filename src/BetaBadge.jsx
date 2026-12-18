import { useEffect, useId, useRef, useState } from 'react';

import { absoluteScoreOf, brlExact, isEconomical, isLuxury, number, qualityTierOf } from './data/catalogo';

export default function BetaBadge() {
  return <Badge label="BETA"><strong>Nota provisória.</strong> O Luna avaliou este imóvel em um fluxo alternativo, menos rigoroso que o das avaliações definitivas.</Badge>;
}

export function PriceBadge({ listing }) {
  const tier = qualityTierOf(listing);
  const reference = listing.badgeLimits?.reference;
  return <>
    {isLuxury(listing) && <Badge label="LUXO" tier={tier}>
      Qualidade de {number(absoluteScoreOf(listing))}/10, com corte em {number(listing.badgeLimits.luxury)}. Tem piscina e ar-condicionado. As notas de infraestrutura, convivência, acomodação e conservação são de pelo menos 8, com uma ou mais de 9 ou acima.
    </Badge>}
    {isEconomical(listing) && <Badge label="ECONOMICO" tier={tier}>
      O grupo economiza {brlExact(reference - listing.price)} ({number(100 * (1 - listing.price / reference))}%) em relação ao valor de referência de {brlExact(reference)} para a estadia.
    </Badge>}
  </>;
}

export function EvaluationBadges({ listing }) {
  return <>{listing.evaluation?.provisional && <BetaBadge />}<PriceBadge listing={listing} /></>;
}

function Badge({ label, tier, children }) {
  const id = useId();
  const tip = useRef(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const close = () => tip.current?.hidePopover();
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [open]);

  function show(event) {
    const box = tip.current;
    if (box.matches(':popover-open')) return;
    box.showPopover();
    const { left, top, bottom, width } = event.currentTarget.getBoundingClientRect();
    const centered = left + (width - box.offsetWidth) / 2;
    box.style.left = Math.max(8, Math.min(centered, document.documentElement.clientWidth - box.offsetWidth - 8)) + 'px';
    box.style.top = (top > box.offsetHeight + 16 ? top - box.offsetHeight - 8 : bottom + 8) + 'px';
  }

  return <>
    <button type="button" className={tier ? `beta-badge price-badge tier-${tier}` : 'beta-badge'} aria-describedby={id}
      onPointerEnter={event => { if (event.pointerType === 'mouse') show(event); }}
      onPointerLeave={event => { if (event.pointerType === 'mouse') tip.current.hidePopover(); }}
      onFocus={event => { if (event.currentTarget.matches(':focus-visible')) show(event); }}
      onBlur={() => tip.current.hidePopover()} onClick={show}>{label}</button>
    <span id={id} ref={tip} className="beta-tooltip" role="tooltip" popover="auto"
      onToggle={event => setOpen(event.newState === 'open')}>
      {children}
    </span>
  </>;
}
