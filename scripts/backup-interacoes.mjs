import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseEnv } from 'node:util';

let localEnv = {};
try { localEnv = parseEnv(await readFile('.env.local', 'utf8')); } catch {}
const env = { ...localEnv, ...process.env };
const url = env.SUPABASE_URL;
const key = env.SUPABASE_SECRET_KEY;
if (!url || !key) throw new Error('Defina SUPABASE_URL e SUPABASE_SECRET_KEY no ambiente.');

const base = new URL(url);
if (base.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(base.hostname)) {
  throw new Error('SUPABASE_URL precisa usar HTTPS.');
}

const rows = [];
for (let offset = 0; ; offset += 1000) {
  const response = await fetch(new URL('/rest/v1/listing_interactions?select=group_id,person_id,listing_id,liked,favorite,updated_at&order=group_id,person_id,listing_id', base), {
    headers: {
      apikey: key,
      Range: `${offset}-${offset + 999}`,
      'Range-Unit': 'items',
    },
  });
  if (!response.ok) throw new Error(`Falha ao exportar interações do Supabase (${response.status}).`);
  const page = await response.json();
  rows.push(...page);
  if (page.length < 1000) break;
}

const folder = join(process.cwd(), 'banco', 'backups');
await mkdir(folder, { recursive: true });
const stamp = new Date().toISOString().replaceAll(':', '-').replaceAll('.', '-');
const destination = join(folder, `listing-interactions-${stamp}.json`);
await writeFile(destination, `${JSON.stringify({ exportedAt: new Date().toISOString(), rows }, null, 2)}\n`, { flag: 'wx' });
process.stdout.write(`Backup salvo em ${destination} (${rows.length} registros).\n`);
