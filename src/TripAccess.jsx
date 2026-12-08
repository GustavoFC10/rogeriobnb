import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { makeTrip, publicTrips } from './data/viagens';

const TripAccess = createContext(null);
const endpoint = '/api/viagem-privada';
const toTrip = ({ id, definition, data }) => makeTrip(id, definition, data, true);

export function TripAccessProvider({ children }) {
  const [privateTrips, setPrivateTrips] = useState([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const response = await fetch(endpoint, { signal: controller.signal });
        if (response.ok) {
          const { trips } = await response.json();
          if (!controller.signal.aborted) setPrivateTrips((current) => [...new Map([...trips.map(toTrip), ...current].map((trip) => [trip.id, trip])).values()]);
        }
      } catch {
        // A seleção pública também funciona sem a API.
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, []);

  const unlock = useCallback(async (code, signal) => {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
      signal,
    });
    if (response.status === 401) return null;
    if (!response.ok) throw new Error('Falha na busca de viagens.');
    const trip = toTrip(await response.json());
    if (signal?.aborted) return null;
    setPrivateTrips((current) => [...current.filter(({ id }) => id !== trip.id), trip]);
    return trip.id;
  }, []);

  const trips = [...privateTrips, ...publicTrips];
  return <TripAccess.Provider value={{ trips, loading, unlock }}>{children}</TripAccess.Provider>;
}

export const useTripAccess = () => useContext(TripAccess);
