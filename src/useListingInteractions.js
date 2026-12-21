import { useCallback, useEffect, useState } from 'react';

export default function useListingInteractions(profile) {
  const [interactions, setInteractions] = useState(new Map());
  const [likeCounts, setLikeCounts] = useState({});
  const [favoriteProfiles, setFavoriteProfiles] = useState({});
  const [zeroLikeVisible, setZeroLikeVisible] = useState({});

  const load = useCallback(async (signal) => {
    if (!profile?.id) {
      setInteractions(new Map());
      setLikeCounts({});
      setFavoriteProfiles({});
      setZeroLikeVisible({});
      return;
    }
    const params = new URLSearchParams({ pessoa: profile.id });
    const response = await fetch(`/api/interacoes?${params}`, { signal, credentials: 'same-origin' });
    if (!response.ok) throw new Error('Não foi possível carregar as interações.');
    const data = await response.json();
    if (signal?.aborted) return;
    setInteractions(new Map(data.interactions.map(({ listing_id, liked, favorite }) => [String(listing_id), { liked, favorite }])));
    setLikeCounts(data.likeCounts ?? {});
    setFavoriteProfiles(data.favoriteProfiles ?? {});
    setZeroLikeVisible({});
  }, [profile?.id]);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).catch(() => {});
    return () => controller.abort();
  }, [load]);

  const toggle = useCallback(async (listingId, key) => {
    const id = String(listingId);
    const previous = interactions.get(id) ?? { liked: false, favorite: false };
    const next = { ...previous, [key]: !previous[key] };
    setInteractions((current) => {
      const updated = new Map(current);
      if (key === 'favorite' && next.favorite) {
        for (const [otherId, value] of updated) updated.set(otherId, { ...value, favorite: false });
      }
      updated.set(id, next);
      return updated;
    });
    if (key === 'liked') {
      const beforeCount = likeCounts[id] ?? 0;
      const afterCount = Math.max(0, beforeCount + (next.liked ? 1 : -1));
      setLikeCounts((current) => ({ ...current, [id]: afterCount }));
      setZeroLikeVisible((current) => ({ ...current, [id]: beforeCount === 1 && !next.liked }));
    }

    try {
      const response = await fetch('/api/interacoes', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ listingId: id, personId: profile?.id ?? '', ...next }),
      });
      if (!response.ok) throw new Error('Não foi possível salvar a interação.');
      if (key === 'favorite') await load();
    } catch {
      await load().catch(() => {});
    }
  }, [interactions, likeCounts, load, profile?.id]);

  return { interactions, likeCounts, favoriteProfiles, zeroLikeVisible, toggle };
}
