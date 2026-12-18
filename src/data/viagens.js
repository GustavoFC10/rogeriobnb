import { useOutletContext } from 'react-router';
import { criteriaByWeight, tripBadgeLimits } from './catalogo';
const shortDate = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', timeZone: 'UTC' });
const monthAndYear = new Intl.DateTimeFormat('pt-BR', { month: 'short', year: 'numeric', timeZone: 'UTC' });

function datesLabel(checkin, checkout) {
  if (!checkin || !checkout) return null;
  const start = new Date(checkin);
  const end = new Date(checkout);
  const month = ({ value, type }) => type === 'month' ? value.replace('.', '') : value;
  const endMonth = monthAndYear.formatToParts(end).filter(({ type }) => type !== 'literal').map(month).join(' ');
  const sameMonth = checkin.slice(0, 7) === checkout.slice(0, 7);
  const startLabel = sameMonth ? checkin.slice(-2) : shortDate.formatToParts(start).filter(({ type }) => type !== 'literal').map(month).join(' ');
  return `${startLabel}–${checkout.slice(-2)} ${endMonth}`;
}

function uniqueLabels(listings, key) {
  return [...new Set(listings.map((listing) => listing[key]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

export function makeTrip(id, definition, { metadata, listings }, isPrivate = false) {
  const badgeLimits = tripBadgeLimits(listings, definition.parametrosClassificacao);
  listings = listings.map(item => ({ ...item, badgeLimits }));
  const path = (section = '/') => section === '/' ? `/viagens/${id}` : `/viagens/${id}${section}`;
  const assetPath = (section, listingId, extension) => isPrivate
    ? `/api/viagem-privada?viagem=${id}&arquivo=${section}/${listingId}`
    : `/arquivos/viagens/${id}/${section}/${listingId}.${extension}`;
  return {
    id,
    name: definition.nome,
    title: definition.tituloDestaque ?? definition.nome,
    description: definition.descricao,
    region: metadata.local ?? definition.local ?? null,
    photo: definition.foto,
    heroListingId: definition.imovelDeCapa,
    hasClassification: Boolean(definition.classificador),
    parametrosClassificacao: definition.parametrosClassificacao,
    criteria: criteriaByWeight(definition.pesos),
    specialCaseLabels: definition.casosEspeciais ?? {},
    metadata,
    listings,
    cities: uniqueLabels(listings, 'city'),
    types: uniqueLabels(listings, 'type'),
    byId: new Map(listings.map((listing) => [listing.id, listing])),
    dates: datesLabel(metadata.checkin, metadata.checkout),
    nights: metadata.checkin && metadata.checkout ? Math.round((Date.parse(metadata.checkout) - Date.parse(metadata.checkin)) / 86400000) : null,
    path,
    catalogLink(params = {}) {
      const query = new URLSearchParams(params);
      return `${path('/imoveis')}${query.size ? `?${query}` : ''}`;
    },
    reviewUrl: (listingId) => assetPath('avaliacoes', listingId, 'json'),
    galleriesUrl: isPrivate ? `/api/viagem-privada?viagem=${id}&arquivo=galerias` : `/arquivos/viagens/${id}/galerias.json`,
    screenshotUrl: (listingId) => assetPath('capturas', listingId, 'jpg'),
    coverUrl: (listing) => listing.hasTripPhoto ? assetPath('fotos', listing.id, 'jpg') : `/fotos/${listing.id}.jpg`,
  };
}

export const publicTrips = __VIAGENS_PUBLICAS__.map(({ id, definition, data }) => makeTrip(id, definition, data));
export const useTrip = () => useOutletContext();
