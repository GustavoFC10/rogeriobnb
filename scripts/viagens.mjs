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

export const accessGroups = [
  { id: 'rogeriozona', name: 'Rogeriozona', folders: ['rogeriozona'], easterEggFile: 'easter-egg.jpg' },
  { id: 'familia', name: 'Família', env: 'CODIGO_GRUPO_FAMILIA', folders: ['familia'], easterEggFile: 'easter-egg.jpg' },
  { id: 'amigos-do-joao', name: 'Amigos do João', env: 'CODIGO_GRUPO_AMIGOS_DO_JOAO', folders: ['amigos-do-joao'], easterEggFile: 'easter-egg.jpg' },
  { id: 'mateus', name: 'Mateus', env: 'CODIGO_GRUPO_MATEUS', folders: ['mateus'], easterEggFile: 'aniversario-mateus/site/revelacao.jpg' },
];

const groupForFolder = (folder) => accessGroups.find(({ folders }) => folders.includes(folder));

export function discoverTrips(root = process.cwd(), folders = accessGroups.flatMap(({ folders: names }) => names)) {
  const trips = new Map();
  for (const folderName of folders) {
    const group = groupForFolder(folderName);
    if (!group) continue;
    const base = join(root, 'viagens', folderName);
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
      trips.set(entry.name, { id: entry.name, folder, config, groupId: group.id, groupName: group.name, site: join(folder, 'site') });
    }
  }
  return trips;
}

export function tripPayload(trip) {
  const { nome, local, classificador, pesos, imovelDeCapa, tituloDestaque, descricao, casosEspeciais } = trip.config;
  const foto = existsSync(join(trip.site, 'capa.jpg'))
    ? `/api/grupos?viagem=${trip.id}&arquivo=capa`
    : undefined;
  const catalog = join(trip.site, 'catalogo.json');
  const data = existsSync(catalog) ? readJson(catalog) : {
    metadata: { local, checkin: trip.config.checkin, checkout: trip.config.checkout, hospedes: trip.config.hospedes, teto_total_brl: trip.config.teto_total_brl },
    listings: [],
  };
  return {
    id: trip.id,
    groupId: trip.groupId,
    definition: { nome, local, classificador, pesos, imovelDeCapa, tituloDestaque, descricao, casosEspeciais, foto,
      parametrosClassificacao: parametrosClassificacao(trip.config, data.metadata) },
    data,
  };
}
