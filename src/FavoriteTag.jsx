import { useRef, useState } from 'react';
import { Star } from 'lucide-react';

export default function FavoriteTag({ profiles = [], profileId }) {
  const [open, setOpen] = useState(false);
  const popover = useRef(null);
  const hideTimer = useRef(null);
  if (!profiles.length) return null;
  const names = profiles.map(({ name }) => name).join(', ');
  const ownFavorite = profiles.some(({ id }) => id === profileId);

  function show() {
    clearTimeout(hideTimer.current);
    const element = popover.current;
    if (!element.matches(':popover-open')) element.showPopover();
    setOpen(true);
    const trigger = element.previousElementSibling;
    const { left, bottom, top, width } = trigger.getBoundingClientRect();
    const centered = left + (width - element.offsetWidth) / 2;
    element.style.left = `${Math.max(8, Math.min(centered, document.documentElement.clientWidth - element.offsetWidth - 8))}px`;
    element.style.top = `${top > element.offsetHeight + 16 ? top - element.offsetHeight - 8 : bottom + 8}px`;
  }

  function hide() {
    clearTimeout(hideTimer.current);
    if (popover.current?.matches(':popover-open')) popover.current.hidePopover();
    setOpen(false);
  }

  function scheduleHide() {
    clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(hide, 160);
  }

  function toggle() {
    if (open) hide();
    else show();
  }

  return <>
    <button type="button" className={`favorite-tag ${ownFavorite ? 'favorite-tag-own' : 'favorite-tag-other'}`}
      aria-label={`Favoritado por: ${names}`} aria-expanded={open}
      onClick={toggle}
      onPointerEnter={(event) => { if (event.pointerType === 'mouse') show(); }}
      onPointerLeave={(event) => { if (event.pointerType === 'mouse') scheduleHide(); }}
      onFocus={(event) => { if (event.currentTarget.matches(':focus-visible')) show(); }}
      onBlur={scheduleHide}>
      <Star size={13} aria-hidden="true" /> FAVORITADO{ownFavorite && <Star className="favorite-own-star" size={13} fill="currentColor" aria-hidden="true" />}
    </button>
    <span className="favorite-popover" ref={popover} popover="manual" aria-hidden="true"
      onPointerEnter={() => clearTimeout(hideTimer.current)} onPointerLeave={scheduleHide}>
      {profiles.map(({ id, name, initials }) => <span className="favorite-person" key={id}>
        <span className="favorite-person-avatar">{initials}<img src={`/perfis/pessoas/${id}.jpg`} alt="" onError={(event) => event.currentTarget.remove()} /></span>
        <span>{name}</span>
      </span>)}
    </span>
  </>;
}
