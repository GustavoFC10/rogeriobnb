import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parametrosClassificacao, validarRequisitosPorFaixa } from '../src/data/classificacao.mjs';

export const validTripId = (id) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id ?? '');
export const readJson = (file) => JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));

export function renomearCriterios(criterios = {}, nomes = {}) {
  const resultado = { ...criterios };
  for (const [anterior, atual] of Object.entries(nomes)) {
    if (!Object.hasOwn(resultado, anterior) || anterior === atual) continue;
    if (!Object.hasOwn(resultado, atual)) resultado[atual] = resultado[anterior];
    delete resultado[anterior];
  }
  return resultado;
}

export function discoverTrips(root = process.cwd(), groups = ['publicas', 'privadas']) {
  const trips = new Map();
  for (const group of groups) {
    const base = join(root, 'viagens', group);
    if (!existsSync(base)) continue;
    for (const entry of readdirSync(base, { withFileTypes: true })) {
      if (!entry.isDirectory() || !validTripId(entry.name)) continue;
      const folder = join(base, entry.name);
      const configPath = join(folder, 'viagem.json');
      if (!existsSync(configPath)) continue;
      if (trips.has(entry.name)) throw new Error(`Identificador de viagem duplicado: ${entry.name}.`);
      const config = readJson(configPath);
      if (typeof config.nome !== 'string' || !config.nome.trim()) throw new Error(`Informe o nome em ${configPath}.`);
      validarRequisitosPorFaixa(config, configPath);
      trips.set(entry.name, { id: entry.name, folder, config, isPrivate: group === 'privadas', site: join(folder, 'site') });
    }
  }
  return trips;
}

export function tripPayload(trip) {
  const { nome, local, classificador, pesos, imovelDeCapa, tituloDestaque, descricao, casosEspeciais } = trip.config;
  const prefix = `/arquivos/viagens/${trip.id}`;
  const foto = existsSync(join(trip.site, 'capa.jpg'))
    ? trip.isPrivate ? `/api/viagem-privada?viagem=${trip.id}&arquivo=capa` : `${prefix}/capa.jpg`
    : undefined;
  const catalog = join(trip.site, 'catalogo.json');
  const data = existsSync(catalog) ? readJson(catalog) : {
    metadata: { local, checkin: trip.config.checkin, checkout: trip.config.checkout, hospedes: trip.config.hospedes, teto_total_brl: trip.config.teto_total_brl },
    listings: [],
  };
  return {
    id: trip.id,
    definition: { nome, local, classificador, pesos, imovelDeCapa, tituloDestaque, descricao, casosEspeciais, foto,
      parametrosClassificacao: parametrosClassificacao(trip.config, data.metadata) },
    data,
  };
}
