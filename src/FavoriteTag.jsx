import { useState } from 'react';
import { Star } from 'lucide-react';

export default function FavoriteTag({ profiles = [] }) {
  const [open, setOpen] = useState(false);
  if (!profiles.length) return null;
  const names = profiles.map(({ name }) => name).join(', ');
  return <button type="button" className="favorite-tag" aria-label={`Favoritado por: ${names}`} aria-expanded={open}
    onClick={() => setOpen((value) => !value)} onBlur={() => setOpen(false)}>
    <Star size={14} aria-hidden="true" /> Favoritado
    <span className="favorite-popover" aria-hidden="true">
      {profiles.map(({ id, name, initials }) => <span className="favorite-person" key={id}>
        <span className="favorite-person-avatar">{initials}<img src={`/perfis/pessoas/${id}.jpg`} alt="" onError={(event) => event.currentTarget.remove()} /></span>
        <span>{name}</span>
      </span>)}
    </span>
  </button>;
}
