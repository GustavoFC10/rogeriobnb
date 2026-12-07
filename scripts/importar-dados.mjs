import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { classificarImovel } from '../src/data/classificacao.mjs';

const root = new URL('../', import.meta.url);
const read = (file) => JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const batchesDir = new URL('avaliacoes_gpt/', root);
const reviewOutput = new URL('public/avaliacoes/', root);
const batches = new Map();
const unreadable = [];

for (const file of readdirSync(batchesDir).sort()) {
  if (!/^avaliacao_lote_\d+\.json$/.test(file)) continue;
  try {
    const batch = read(new URL(file, batchesDir));
    for (const review of batch.avaliacoes) batches.set(review.airbnb_id, review);
  } catch (error) {
    if (!['EACCES', 'EPERM'].includes(error.code)) throw error;
    unreadable.push(file);
  }
}

if (unreadable.length) {
  if (!existsSync(reviewOutput)) throw new Error(`Sem acesso aos lotes: ${unreadable.join(', ')}.`);
  let retained = 0;
  for (const file of readdirSync(reviewOutput)) {
    if (!/^\d+\.json$/.test(file)) continue;
    const id = file.slice(0, -5);
    if (batches.has(id)) continue;
    batches.set(id, read(new URL(file, reviewOutput)));
    retained++;
  }
  console.warn(`Sem acesso a ${unreadable.length} lotes. ${retained} pareceres foram preservados da versão anterior. Lotes: ${unreadable.join(', ')}.`);
}

const source = read(new URL('scrapper_inicial/Airbnb_Parana_Carnaval_2027.json', root));
const reviews = {};
const listings = source.imoveis.map((record) => {
  const id = record.airbnb_id;
  const review = batches.get(id);
  if (review) reviews[id] = review;

  return {
    id,
    title: record.titulo || review?.titulo || `Imóvel ${id}`,
    city: record.localidade,
    type: record.tipo,
    price: record.preco_total_brl,
    perPerson: record.preco_por_pessoa_brl,
    airbnbRating: record.nota,
    reviewCount: record.numero_avaliacoes,
    bedrooms: record.quartos,
    beds: record.camas,
    bathrooms: record.banheiros_texto || null,
    hasPhoto: existsSync(new URL(`public/fotos/${id}.jpg`, root)),
    hasScreenshot: existsSync(new URL(`public/capturas/${id}.jpg`, root)),
    collectedAt: record.coletado_em,
    evaluation: review ? {
      eligibility: review.elegibilidade?.status ?? null,
      scores: Object.fromEntries(Object.entries(review.criterios ?? {}).map(([key, value]) => [key, value?.nota ?? null])),
      classification: classificarImovel(review, review.extras ?? {}),
    } : null,
  };
});

const output = new URL('src/data/', root);
mkdirSync(output, { recursive: true });
mkdirSync(reviewOutput, { recursive: true });
for (const [id, review] of Object.entries(reviews)) {
  if (!/^\d+$/.test(id)) throw new Error(`Identificador de anúncio inválido: ${id}`);
  writeFileSync(new URL(`${id}.json`, reviewOutput), JSON.stringify(review, null, 2) + '\n');
}
for (const file of readdirSync(reviewOutput)) {
  if (/^\d+\.json$/.test(file) && !Object.hasOwn(reviews, file.slice(0, -5))) unlinkSync(new URL(file, reviewOutput));
}
writeFileSync(new URL('imoveis.json', output), JSON.stringify({ metadata: source.metadados, listings }, null, 2) + '\n');
console.log(`${listings.length} imóveis e ${Object.keys(reviews).length} avaliações em ${fileURLToPath(output)}.`);
