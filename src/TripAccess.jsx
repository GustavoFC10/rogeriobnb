import { createContext, useContext, useEffect, useState } from 'react';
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

  async function unlock(code) {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
    });
    if (response.status === 401) throw new Error('Código incorreto.');
    if (!response.ok) throw new Error('Não foi possível liberar o acesso. Tente novamente.');
    const trip = toTrip(await response.json());
    setPrivateTrips((current) => [...current.filter(({ id }) => id !== trip.id), trip]);
    return trip.id;
  }

  const trips = [...publicTrips, ...privateTrips];
  return <TripAccess.Provider value={{ trips, loading, unlock }}>{children}</TripAccess.Provider>;
}

export const useTripAccess = () => useContext(TripAccess);
