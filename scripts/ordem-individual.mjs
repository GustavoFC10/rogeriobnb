import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { orderedReviews } from '../src/data/ordenador.mjs';

export function orderAnalysis(folder, listings, metadata) {
  const script = fileURLToPath(new URL('../scrapper_inicial/ordem_individual.py', import.meta.url));
  const byId = new Map(listings.map(item => [item.id, item]));
  const input = Object.fromEntries(listings.map(item => [item.id, null]));
  for (const { id, status, score, lot, tier } of orderedReviews([...byId.keys()], byId, metadata)) {
    input[id] = { id, status, score, lot, tier, scores: byId.get(id).evaluation.scores ?? {} };
  }
  return JSON.parse(execFileSync(process.env.ROGERIO_PYTHON || 'python', [script, folder], {
    encoding: 'utf8', input: JSON.stringify(input),
    env: { ...process.env, OPENBLAS_NUM_THREADS: '1' },
  }));
}

// Atualização isolada, preservando integralmente os pareceres e notas publicados.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const folder = fileURLToPath(new URL('../viagens/rogeriozona/carnaval-2027/', import.meta.url));
  const file = join(folder, 'site', 'catalogo.json');
  const data = JSON.parse(readFileSync(file, 'utf8'));
  const analysis = orderAnalysis(folder, data.listings, data.metadata);
  if (!analysis.individualOrder.length) throw new Error('Não há pacotes para simular a fila.');
  Object.assign(data.metadata, analysis);
  const temp = file + '.' + process.pid + '.tmp';
  writeFileSync(temp, JSON.stringify(data, null, 2) + '\n');
  renameSync(temp, file);
  console.log(analysis.individualOrder.length, 'posições e', analysis.orderSimulation?.results.length ?? 0, 'cenários.');
}
