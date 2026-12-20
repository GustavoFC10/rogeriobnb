import { Star } from 'lucide-react';

export default function FavoriteTag({ profiles = [] }) {
  if (!profiles.length) return null;
  const names = profiles.map(({ name }) => name).join(', ');
  return <span className="favorite-tag" tabIndex={0} aria-label={`Favoritado por: ${names}`}>
    <Star size={14} aria-hidden="true" /> Favoritado
    <span className="favorite-popover" aria-hidden="true">
      {profiles.map(({ id, name, initials }) => <span className="favorite-person" key={id}>
        <span className="favorite-person-avatar">{initials}<img src={`/perfis/pessoas/${id}.jpg`} alt="" onError={(event) => event.currentTarget.remove()} /></span>
        <span>{name}</span>
      </span>)}
    </span>
  </span>;
}
