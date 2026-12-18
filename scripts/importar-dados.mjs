import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { orderAnalysis } from './ordem-individual.mjs';
import { fileURLToPath } from 'node:url';
import { classificarImovel, extrasParaClassificacao, parametrosClassificacao } from '../src/data/classificacao.mjs';
import { amenityLabels } from '../src/data/amenities.mjs';
import { capturedCity, packageData, readJson, refreshProperties, roomUrl } from './banco-imoveis.mjs';
import { discoverTrips, renomearCriterios } from './viagens.mjs';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = new URL('../', import.meta.url);
const trips = discoverTrips(fileURLToPath(root));
const tripId = process.argv[2];
const selected = trips.get(tripId);
if (!selected) throw new Error(`Use npm run dados:atualizar -- <viagem>. Disponíveis: ${[...trips.keys()].join(', ')}.`);
const trip = selected.config;
const sourceFile = pathToFileURL(join(selected.folder, 'coleta.json'));
const linkFile = join(selected.folder, 'links.txt');
const linkLines = existsSync(linkFile) ? readFileSync(linkFile, 'utf8').split(/\r?\n/) : null;
const hasLinks = linkLines && (!existsSync(sourceFile) || linkLines.some((line) => line.trim() && !line.trim().startsWith('#')));
const site = pathToFileURL(`${selected.site}/`);
const reviewOutput = new URL('avaliacoes/', site);
const packagesDirectory = join(selected.folder, 'pacotes');

function writeJson(file, value) {
  const content = JSON.stringify(value, null, 2) + '\n';
  if (existsSync(file) && readFileSync(file, 'utf8') === content) return;
  mkdirSync(new URL('./', file), { recursive: true });
  const temporary = new URL(`${file.href}.${process.pid}.tmp`);
  writeFileSync(temporary, content);
  renameSync(temporary, file);
}

function roomId(text, line) {
  if (/^\d+$/.test(text)) return text;
  try {
    const parsed = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
    const id = /^\/rooms\/(\d+)\/?$/.exec(parsed.pathname)?.[1];
    if (id && /^(www\.)?airbnb\.(com|com\.br)$/i.test(parsed.hostname)) return id;
  } catch {
    // O erro abaixo informa a linha a corrigir.
  }
  throw new Error(`Linha ${line} de ${linkFile}: informe um link direto do Airbnb com /rooms/ID.`);
}

function linkCollection() {
  const settings = trip;
  for (const key of ['checkin', 'checkout']) {
    const value = settings[key];
    if (value != null && (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value)) {
      throw new Error(`Em viagem.json, ${key} deve ser uma data AAAA-MM-DD ou null.`);
    }
  }
  if (settings.checkin && settings.checkout && settings.checkout <= settings.checkin) throw new Error('O checkout deve ocorrer após o check-in.');
  if (settings.hospedes != null && (!Number.isInteger(settings.hospedes) || settings.hospedes < 1)) throw new Error('Informe um número inteiro positivo para hospedes.');
  if (settings.teto_total_brl != null && (!Number.isFinite(settings.teto_total_brl) || settings.teto_total_brl <= 0)) throw new Error('Informe um número positivo para teto_total_brl.');

  const ids = new Set();
  for (const [index, line] of linkLines.entries()) {
    const text = line.trim();
    if (text && !text.startsWith('#')) ids.add(roomId(text, index + 1));
  }
  const existing = existsSync(sourceFile) ? readJson(sourceFile) : { imoveis: [] };
  const byId = new Map(existing.imoveis.map((record) => [record.airbnb_id, record]));
  const { checkin = null, checkout = null, hospedes = null, teto_total_brl = null, local = null } = settings;
  const stay = new URLSearchParams();
  if (checkin) stay.set('check_in', checkin);
  if (checkout) stay.set('check_out', checkout);
  if (hospedes) stay.set('adults', hospedes);

  const records = [...ids].map((id) => {
    const previous = byId.get(id);
    const sameStay = previous && previous.checkin === checkin && previous.checkout === checkout && previous.hospedes_consulta === hospedes;
    const price = sameStay ? previous.preco_total_brl ?? null : null;
    return {
      ...previous,
      airbnb_id: id,
      url: `${roomUrl(id)}${stay.size ? `?${stay}` : ''}`,
      checkin,
      checkout,
      hospedes_consulta: hospedes,
      preco_total_brl: price,
      preco_por_pessoa_brl: price != null && hospedes ? Math.round(price / hospedes * 100) / 100 : null,
      dentro_teto: price != null && teto_total_brl != null ? price <= teto_total_brl : null,
      coletado_em: previous?.coletado_em ?? new Date().toISOString(),
    };
  });
  return { metadados: { local, checkin, checkout, hospedes, teto_total_brl, total_registros_unicos: records.length }, imoveis: records };
}

function readQueuedLots() {
  const file = join(packagesDirectory, 'fila-avaliacao.json');
  let queue;
  try {
    queue = readJson(file);
  } catch (error) {
    if (!['ENOENT', 'EACCES', 'EPERM'].includes(error.code)) throw error;
    return null;
  }
  return new Map(Object.entries(queue.lotes)
    .flatMap(([lot, rooms]) => Object.keys(rooms).map((id) => [id, lot])));
}

function readReviews(lots) {
  const directory = pathToFileURL(`${join(selected.folder, 'avaliacoes')}/`);
  const results = new Map();
  const unreadable = [];
  function loadBatches(folder, provisional) {
    if (!existsSync(folder)) return;
    for (const file of readdirSync(folder).sort()) {
      const lot = /^avaliacao_(lote_\d+)(?:_\d+)?\.json$/.exec(file)?.[1];
      const singleId = provisional && /^avaliacao_avulsa_(\d+)\.json$/.exec(file)?.[1];
      if (!lot && !singleId) continue;
      try {
        const batch = readJson(new URL(file, folder));
        if (trip.metodologia && batch.metodologia_version !== trip.metodologia) continue;
        if (singleId && (batch.avaliacoes.length !== 1 || batch.avaliacoes[0].airbnb_id !== singleId)) {
          throw new Error(`Avaliação avulsa divergente em ${file}.`);
        }
        for (const review of batch.avaliacoes) {
          const id = review.airbnb_id;
          if (provisional && results.has(id) && results.get(id).fluxo_avaliacao !== 'provisorio') continue;
          results.set(id, provisional ? { ...review, fluxo_avaliacao: 'provisorio' } : review);
          if (lot) lots.set(id, lot);
        }
      } catch (error) {
        if (!['EACCES', 'EPERM'].includes(error.code)) throw error;
        unreadable.push(provisional ? 'provisorias/' + file : file);
      }
    }
  }

  loadBatches(directory, false);
  // Os lotes locais ficam fora do Git. O catálogo publicado também serve para reconstruir o índice.
  if (unreadable.length && !existsSync(reviewOutput)) throw new Error(`Sem acesso aos lotes: ${unreadable.join(', ')}.`);
  const files = existsSync(reviewOutput) ? readdirSync(reviewOutput) : [];
  let retained = 0;
  for (const file of files) {
    if (!/^\d+\.json$/.test(file)) continue;
    const id = file.slice(0, -5);
    if (results.has(id)) continue;
    const review = readJson(new URL(file, reviewOutput));
    if (trip.metodologia && review.metodologia_version !== trip.metodologia) continue;
    results.set(id, review);
    retained++;
  }
  loadBatches(new URL('provisorias/', directory), true);
  if (unreadable.length) console.warn(`Sem acesso a ${unreadable.length} lotes de ${trip.nome}. ${retained} pareceres foram preservados. Lotes: ${unreadable.join(', ')}.`);
  return results;
}

function confirmedPrice(record, booking, metadata) {
  if (booking?.parametros_confirmados_na_pagina !== true || !Number.isFinite(booking.preco_total_brl)) return null;
  if (booking.checkin !== (record.checkin ?? metadata.checkin)
      || booking.checkout !== (record.checkout ?? metadata.checkout)
      || booking.hospedes_consulta !== (record.hospedes_consulta ?? metadata.hospedes)) return null;
  return booking.preco_total_brl;
}

function specialCasesOf(review) {
  const labels = trip.casosEspeciais ?? {};
  const entries = Array.isArray(review?.casos_especiais) ? review.casos_especiais : [];
  const valid = entries.filter((entry) => entry && typeof entry.id === 'string' && Object.hasOwn(labels, entry.id) && typeof entry.justificativa === 'string' && entry.justificativa.trim());
  return [...new Map(valid.map(({ id, justificativa }) => [id, { id, reason: justificativa.trim() }])).values()];
}

const source = hasLinks ? linkCollection() : readJson(sourceFile);
for (const { airbnb_id: id } of source.imoveis) {
  if (typeof id !== 'string' || !/^\d+$/.test(id)) throw new Error(`Identificador de anúncio inválido: ${id}`);
}
const captures = join(selected.folder, 'capturas');
const hasCaptures = existsSync(captures);
if (hasCaptures) {
  const python = process.env.ROGERIO_PYTHON || 'python';
  const galleries = spawnSync(python, [
    fileURLToPath(new URL('../scrapper_inicial/preparar_lotes_gpt.py', import.meta.url)),
    '--capturas', captures, '--entrada', fileURLToPath(sourceFile), '--saida', packagesDirectory,
    '--indice-fotos', join(selected.site, 'galerias.json'), '--somente-fotos', '--completar-indice',
  ], { stdio: 'inherit' });
  if (galleries.error) throw galleries.error;
  if (galleries.status !== 0) throw new Error(`A atualização do índice de galerias falhou para ${trip.nome}.`);
}
if (process.platform === 'win32' && hasCaptures) {
  const photos = spawnSync('powershell.exe', [
    '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', fileURLToPath(new URL('preparar-fotos.ps1', import.meta.url)),
    '-Viagem', tripId, '-Incremental',
  ], { stdio: 'inherit' });
  if (photos.error) throw photos.error;
  if (photos.status !== 0) throw new Error(`A geração de fotos falhou para ${trip.nome}.`);
}
const queuedLots = readQueuedLots();
const lots = queuedLots ?? new Map();
const batches = readReviews(lots);
const packages = packageData(relative(fileURLToPath(root), packagesDirectory).replaceAll('\\', '/'));
const { properties, count, detailed } = refreshProperties(source.imoveis, packages);
if (hasLinks) writeJson(sourceFile, source);

const output = new URL('catalogo.json', site);
const previousCatalog = existsSync(output) ? readJson(output) : null;
const previousListings = previousCatalog?.listings ?? [];
const previousById = new Map(previousListings.map((listing) => [listing.id, listing]));
const reviews = new Map();
const { hospedes } = source.metadados;
const classificationSettings = parametrosClassificacao(trip, source.metadados);
const listings = source.imoveis.map((record) => {
  const id = record.airbnb_id;
  const property = properties.get(id);
  const parecer = batches.get(id);
  const review = parecer && trip.nomesCriteriosAnteriores
    ? { ...parecer, criterios: renomearCriterios(parecer.criterios, trip.nomesCriteriosAnteriores) }
    : parecer;
  const capturedPrice = confirmedPrice(record, packages.get(id)?.reserva, source.metadados);
  const comodidades = packages.get(id)?.comodidades;
  const previous = previousById.get(id);
  const lot = lots.get(id) ?? (review || !queuedLots ? previous?.lot : undefined);
  const reportedAmenities = comodidades?.destaques_normalizados ?? previous?.amenities;
  const amenities = Object.fromEntries(Object.keys(amenityLabels)
    .filter((key) => typeof reportedAmenities?.[key] === 'boolean')
    .map((key) => [key, reportedAmenities[key]]));
  const price = record.preco_total_brl ?? capturedPrice;
  const hasTripPhoto = existsSync(new URL(`fotos/${id}.jpg`, site));
  const guests = record.hospedes_consulta ?? hospedes;
  const perPerson = record.preco_por_pessoa_brl ?? (price != null && guests ? Math.round(price / guests * 100) / 100 : null);
  const baseExtras = extrasParaClassificacao(review?.extras, amenities);
  const extras = comodidades
    ? extrasParaClassificacao(review?.extras, reportedAmenities, comodidades)
    : { ...baseExtras, ...previous?.evaluation?.extrasClassificacao };
  const extraInputs = Object.fromEntries(Object.entries(extras).filter(([key, value]) => baseExtras[key] !== value));
  if (review) reviews.set(id, { ...review, casos_especiais: review.casos_especiais ?? [] });
  return {
    id,
    title: record.titulo || property.titulo || review?.titulo || `Imóvel ${id}`,
    city: record.localidade || record.municipio || property.localidade || previous?.city || (hasCaptures ? capturedCity(captures, id) : null),
    ...(lot ? { lot } : {}),
    type: record.tipo || property.tipo || null,
    price,
    perPerson,
    airbnbRating: record.nota ?? property.nota ?? null,
    reviewCount: record.numero_avaliacoes ?? property.numero_avaliacoes ?? null,
    bedrooms: record.quartos ?? property.quartos ?? null,
    beds: record.camas ?? property.camas ?? null,
    bathrooms: record.banheiros_texto || property.banheiros_texto || null,
    hasPhoto: hasTripPhoto || existsSync(new URL(`public/fotos/${id}.jpg`, root)),
    ...(hasTripPhoto ? { hasTripPhoto } : {}),
    hasScreenshot: existsSync(new URL(`capturas/${id}.jpg`, site)),
    ...(Object.keys(amenities).length ? { amenities } : {}),
    specialCases: specialCasesOf(review),
    collectedAt: record.coletado_em ?? null,
    evaluation: review ? {
      ...(review.fluxo_avaliacao === 'provisorio' ? { provisional: true } : {}),
      eligibility: review.elegibilidade?.status ?? null,
      summary: review.parecer?.resumo ?? null,
      scores: Object.fromEntries(Object.entries(review.criterios ?? {})
        .filter(([key]) => key !== 'custo_beneficio')
        .map(([key, value]) => [key, value?.nota ?? null])),
      ...(Object.keys(extraInputs).length ? { extrasClassificacao: extraInputs } : {}),
      classification: classificationSettings ? classificarImovel(review, extras, classificationSettings) : null,
    } : null,
  };
});

const metadata = { ...source.metadados };
if (tripId === 'carnaval-2027') {
  if (packages.size) Object.assign(metadata, orderAnalysis(selected.folder, listings, metadata));
  else metadata.individualOrder = previousCatalog?.metadata.individualOrder;
}
mkdirSync(reviewOutput, { recursive: true });
for (const [id, review] of reviews) writeJson(new URL(`${id}.json`, reviewOutput), trip.metodologia ? { ...review, metodologia_version: trip.metodologia } : review);
for (const file of readdirSync(reviewOutput)) {
  if (/^\d+\.json$/.test(file) && !reviews.has(file.slice(0, -5))) unlinkSync(new URL(file, reviewOutput));
}
writeJson(output, { metadata, listings });
console.log(`${trip.nome}: ${listings.length} imóveis e ${reviews.size} avaliações em ${fileURLToPath(output)}.`);
console.log(`Banco compartilhado: ${count} imóveis, ${detailed} com dados estruturados.`);
