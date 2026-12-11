export const unknownCity = 'sem-cidade';
export const unknownCityLabel = 'Sem município identificado';

export function searchMunicipalities(searches = []) {
  const cities = new Set();
  for (const { cidade } of searches) {
    if (typeof cidade !== 'string') continue;
    const parts = cidade.split(',').map((part) => part.trim()).filter(Boolean);
    if (parts.length >= 3 && parts.at(-1).toLowerCase() === 'brasil') cities.add(parts.at(-3));
    else if (parts.length) cities.add(parts.length <= 2 ? parts[0] : parts.join(', '));
  }
  return [...cities].sort((a, b) => a.localeCompare(b, 'pt-BR'));
}
