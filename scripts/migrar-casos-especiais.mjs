import { existsSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { discoverTrips, readJson } from './viagens.mjs';

let updated = 0;
let inaccessible = 0;
for (const trip of discoverTrips().values()) {
  const folders = [
    { path: join(trip.folder, 'avaliacoes'), pattern: /^avaliacao_lote_\d+(?:_\d+)?\.json$/ },
    { path: join(trip.site, 'avaliacoes'), pattern: /^\d+\.json$/ },
  ];
  for (const { path, pattern } of folders) {
    if (!existsSync(path)) continue;
    for (const name of readdirSync(path)) {
      if (!pattern.test(name)) continue;
      const file = join(path, name);
      const temporary = `${file}.${process.pid}.tmp`;
      try {
        const data = readJson(file);
        const reviews = Array.isArray(data.avaliacoes) ? data.avaliacoes : [data];
        const missing = reviews.filter((review) => !Object.hasOwn(review, 'casos_especiais'));
        if (!missing.length) continue;
        for (const review of missing) review.casos_especiais = [];
        writeFileSync(temporary, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' });
        renameSync(temporary, file);
        updated++;
      } catch (error) {
        if (!['EACCES', 'EPERM'].includes(error.code)) throw error;
        if (existsSync(temporary)) rmSync(temporary);
        console.warn(`Sem acesso: ${file}`);
        inaccessible++;
      }
    }
  }
}
console.log(`${updated} arquivos atualizados. ${inaccessible} sem acesso nesta execução.`);
if (inaccessible) process.exitCode = 1;
