import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const root = new URL('../', import.meta.url);
const columns = ['titulo', 'localidade', 'tipo', 'quartos', 'camas', 'banheiros_texto', 'nota', 'numero_avaliacoes'];
const detailKeys = ['anuncio', 'localizacao', 'capacidade', 'comodidades', 'avaliacoes', 'anfitriao', 'regras', 'galeria'];

export const readJson = (file) => JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
export const roomUrl = (id) => `https://www.airbnb.com.br/rooms/${id}`;

export function capturedCity(directory, id) {
  let capture;
  try {
    capture = readJson(join(directory, id, 'captura.json'));
  } catch (error) {
    if (error instanceof SyntaxError || ['ENOENT', 'EACCES', 'EPERM'].includes(error.code)) return null;
    throw error;
  }
  const identifier = Buffer.from(`DemandStayListing:${id}`).toString('base64');
  const cities = new Set();
  for (const page of [capture?.pagina, capture?.galeria?.pagina]) {
    for (const value of page?.json_ld ?? []) {
      let listing;
      try { listing = typeof value === 'string' ? JSON.parse(value) : value; } catch { continue; }
      if (listing?.['@type'] !== 'VacationRental' || ![id, identifier].includes(String(listing.identifier))) continue;
      const city = listing.address?.addressLocality;
      if (typeof city === 'string' && city.trim()) cities.add(city.trim());
    }
  }
  return cities.size === 1 ? cities.values().next().value : null;
}

export function packageData(path) {
  const directory = new URL(`${path}/`, root);
  if (!existsSync(directory)) return new Map();
  const result = new Map();
  const groups = readdirSync(directory, { withFileTypes: true })
    .sort((a, b) => Number(b.name === 'prontos') - Number(a.name === 'prontos'));
  for (const group of groups) {
    if (!group.isDirectory() || !/^(lote_\d+|pendentes_sem_galeria|prontos)$/.test(group.name)) continue;
    const groupPath = new URL(`${group.name}/`, directory);
    for (const { name: id } of readdirSync(groupPath, { withFileTypes: true })) {
      if (!/^\d+$/.test(id)) continue;
      const file = new URL(`${id}/dados.json`, groupPath);
      if (!existsSync(file)) continue;
      const extracted = readJson(file);
      const status = extracted.captura?.status_http;
      if (status != null && (status < 200 || status >= 300)) continue;
      const previous = result.get(id);
      if (!previous || Date.parse(extracted.captura?.capturado_em_utc) > Date.parse(previous.captura?.capturado_em_utc)) result.set(id, extracted);
    }
  }
  return result;
}

function mergeKnown(previous, incoming) {
  if (incoming == null || incoming === '') return previous ?? incoming;
  if (Array.isArray(incoming)) return incoming.length ? incoming : previous ?? incoming;
  if (typeof incoming !== 'object') return incoming;
  const output = { ...previous };
  for (const [key, value] of Object.entries(incoming)) output[key] = mergeKnown(output[key], value);
  return output;
}

function propertyFacts(record, extracted) {
  return {
    titulo: extracted?.titulo || record.titulo || null,
    localidade: extracted?.localizacao?.cidade || record.localidade || null,
    tipo: extracted?.anuncio?.tipo_propriedade || record.tipo || null,
    quartos: extracted?.capacidade?.quartos ?? record.quartos ?? null,
    camas: extracted?.capacidade?.camas_total ?? record.camas ?? null,
    banheiros_texto: extracted?.capacidade?.banheiros_texto || record.banheiros_texto || null,
    nota: extracted?.avaliacoes?.nota_geral ?? record.nota ?? null,
    numero_avaliacoes: extracted?.avaliacoes?.total_anunciado ?? record.numero_avaliacoes ?? null,
  };
}

export function refreshProperties(records, packages) {
  const directory = new URL('banco/', root);
  mkdirSync(directory, { recursive: true });
  const database = new DatabaseSync(fileURLToPath(new URL('imoveis.sqlite', directory)));
  try {
    database.exec('PRAGMA busy_timeout = 10000');
    database.exec(readFileSync(new URL('schema.sql', directory), 'utf8'));
    const find = database.prepare('SELECT * FROM imoveis WHERE airbnb_id = ?');
    const upsert = database.prepare(`
      INSERT INTO imoveis (airbnb_id, url, ${columns.join(', ')}, dados_json, observado_em)
      VALUES (${Array.from({ length: columns.length + 4 }, () => '?').join(', ')})
      ON CONFLICT(airbnb_id) DO UPDATE SET
        ${columns.map((column) => `${column} = excluded.${column}`).join(', ')},
        dados_json = excluded.dados_json, observado_em = excluded.observado_em
    `);
    const properties = new Map();
    database.exec('BEGIN IMMEDIATE');
    try {
      for (const record of records) {
        const id = record.airbnb_id;
        const previous = find.get(id);
        const extracted = packages.get(id);
        const facts = propertyFacts(record, extracted);
        const observedAt = extracted?.captura?.capturado_em_utc
          ?? (Object.values(facts).some((value) => value != null) ? record.coletado_em : null);
        const hasNewerObservation = !previous?.observado_em || (observedAt && Date.parse(observedAt) >= Date.parse(previous.observado_em));
        const upToDate = hasNewerObservation ? mergeKnown(previous, facts) : mergeKnown(facts, previous);
        const previousDetails = JSON.parse(previous?.dados_json ?? '{}');
        const newDetails = Object.fromEntries(detailKeys.flatMap((key) => extracted?.[key] == null ? [] : [[key, extracted[key]]]));
        const details = hasNewerObservation ? mergeKnown(previousDetails, newDetails) : mergeKnown(newDetails, previousDetails);
        const latest = (hasNewerObservation ? observedAt : previous?.observado_em) ?? null;
        const values = columns.map((key) => upToDate[key] ?? null);
        if (!previous || JSON.stringify(details) !== previous.dados_json || latest !== previous.observado_em || columns.some((key) => upToDate[key] !== previous[key])) {
          upsert.run(id, roomUrl(id), ...values, JSON.stringify(details), latest);
        }
        properties.set(id, { ...Object.fromEntries(columns.map((key, index) => [key, values[index]])), observado_em: latest });
      }
      database.exec('COMMIT');
    } catch (error) {
      database.exec('ROLLBACK');
      throw error;
    }
    const count = database.prepare('SELECT COUNT(*) AS total FROM imoveis').get().total;
    const detailed = database.prepare("SELECT COUNT(*) AS total FROM imoveis WHERE dados_json <> '{}'").get().total;
    return { properties, count, detailed };
  } finally {
    database.close();
  }
}
