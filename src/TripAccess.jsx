import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { makeTrip } from './data/viagens';

const TripAccess = createContext(null);
const endpoint = '/api/grupos';
const profileKey = 'rogeriobnb_profile';

export function TripAccessProvider({ children }) {
  const [group, setGroup] = useState(null);
  const [profile, setProfile] = useState(null);
  const [trips, setTrips] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const refresh = useCallback(async (signal) => {
    const response = await fetch(endpoint, { signal, credentials: 'same-origin' });
    if (response.status === 401) {
      setGroup(null);
      setProfile(null);
      setTrips([]);
      return false;
    }
    if (!response.ok) throw new Error('Não foi possível carregar este grupo.');
    const data = await response.json();
    if (signal?.aborted) return false;
    setGroup(data.group);
    setTrips((data.trips ?? []).map(({ id, definition, data: tripData }) => makeTrip(id, definition, tripData)));
    let saved = null;
    try { saved = JSON.parse(sessionStorage.getItem(profileKey) ?? 'null'); } catch {}
    const selected = saved?.groupId === data.group.id
      ? data.group.profiles?.find(({ id }) => id === saved.profileId) ?? null
      : null;
    setProfile(selected);
    return true;
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    refresh(controller.signal).catch(() => {
      if (!controller.signal.aborted) setError('Falha de conexão. Tente novamente.');
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [refresh]);

  const unlock = useCallback(async (code) => {
    setError('');
    setProfile(null);
    sessionStorage.removeItem(profileKey);
    let response;
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ code }),
      });
    } catch {
      setError('Falha de conexão. Tente novamente.');
      return false;
    }
    if (response.status === 401) {
      setError('Código de grupo inválido.');
      return false;
    }
    if (!response.ok) {
      setError('Não foi possível acessar agora. Confira a configuração do servidor.');
      return false;
    }
    try {
      const opened = await refresh();
      if (!opened) setError('Sessão de grupo não confirmada. Tente novamente.');
      return opened;
    } catch {
      setError('Falha de conexão. Tente novamente.');
      return false;
    }
  }, [refresh]);

  const selectProfile = useCallback((profileId) => {
    const selected = group?.profiles?.find(({ id }) => id === profileId);
    if (!selected) {
      setError('Este perfil não está disponível neste grupo.');
      return false;
    }
    sessionStorage.setItem(profileKey, JSON.stringify({ groupId: group.id, profileId }));
    setProfile(selected);
    setError('');
    return true;
  }, [group]);

  const changeProfile = useCallback(() => {
    sessionStorage.removeItem(profileKey);
    setProfile(null);
  }, []);

  const logout = useCallback(async () => {
    try { await fetch(endpoint, { method: 'DELETE', credentials: 'same-origin' }); } catch {} finally {
      sessionStorage.removeItem(profileKey);
      setGroup(null);
      setProfile(null);
      setTrips([]);
      setError('');
    }
  }, []);

  return <TripAccess.Provider value={{ group, profile, trips, loading, error, unlock, selectProfile, changeProfile, logout, setError }}>{children}</TripAccess.Provider>;
}

export const useTripAccess = () => useContext(TripAccess);
