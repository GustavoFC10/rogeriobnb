import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseEnv } from 'node:util';
import { accessGroups, discoverTrips, validTripId } from './viagens.mjs';

const [action, id, ...args] = process.argv.slice(2);
const trips = discoverTrips();

function createTrip() {
  const [groupId, ...nameParts] = args;
  const name = nameParts.join(' ').trim();
  const group = accessGroups.find(({ id: key }) => key === groupId);
  if (!validTripId(id) || !group || !name) {
    throw new Error(`Uso: npm run viagem -- nova <id> <${accessGroups.map(({ id: key }) => key).join('|')}> "Nome da viagem"`);
  }
  const folder = join('viagens', group.id, id);
  if (trips.has(id) || existsSync(folder)) throw new Error(`Viagem já existe: ${id}`);
  mkdirSync(folder, { recursive: true });
  const config = { nome: name, local: null, checkin: null, checkout: null, hospedes: null, teto_total_brl: null, metodologia: '1.0.0', classificador: false, requisitosPorFaixa: {}, casosEspeciais: {} };
  writeFileSync(join(folder, 'viagem.json'), JSON.stringify(config, null, 2) + '\n');
  writeFileSync(join(folder, 'links.txt'), '# Cole um link direto de anúncio do Airbnb por linha.\n');
  copyFileSync('scrapper_inicial/prompt-avaliacao-modelo.md', join(folder, 'prompt-avaliacao.md'));
  console.log(`Viagem criada em ${folder}.`);
}

if (action === 'nova') {
  createTrip();
} else if (action === 'validar-prioridade') {
  const python = process.env.ROGERIO_PYTHON || 'python';
  const result = spawnSync(python, ['scrapper_inicial/validar_prioridade.py'], { stdio: 'inherit' });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} else {
  const trip = trips.get(id);
  if (!trip) throw new Error(`Selecione uma viagem pelo ID: ${[...trips.keys()].join(', ')}.`);
  const file = (name) => join(trip.folder, name);
  const python = process.env.ROGERIO_PYTHON || 'python';
  const prepare = ['scrapper_inicial/preparar_lotes_gpt.py', '--entrada', file('coleta.json'), '--capturas', file('capturas'), '--saida', file('pacotes'), '--indice-fotos', file('site/galerias.json')];
  const evaluate = ['scrapper_inicial/scraper_chatgpt_avaliacao.py', '--lotes', file('pacotes'), '--saida', file('avaliacoes'), '--prompt', file('prompt-avaliacao.md'), '--viagem', file('viagem.json')];
  const actions = {
    coletar: [python, 'scrapper_inicial/scraper_busca_airbnb.py', '--viagem', file('viagem.json'), '--config', file('busca.json'), '--saida', file('coleta.json')],
    capturar: [python, 'scrapper_inicial/scraper_airbnb.py', '--entrada', file('coleta.json'), '--saida', file('capturas')],
    preparar: [python, ...prepare],
    organizar: [python, 'scrapper_inicial/organizar_lotes.py', '--pacotes', file('pacotes'), '--avaliacoes', file('avaliacoes'), '--publicados', file('site/avaliacoes'), '--viagem', file('viagem.json')],
    'fotos-individuais': [python, ...prepare, '--somente-fotos'],
    avaliar: [python, ...evaluate, '--executar'],
    'repetir-premium': [python, 'scrapper_inicial/repetir_premium.py', trip.folder],
    'medir-galerias': [python, 'scrapper_inicial/medir_galerias.py', trip.folder],
    planejar: [python, ...evaluate],
    fotos: ['powershell.exe', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'scripts/preparar-fotos.ps1', '-Viagem', id],
    atualizar: [process.execPath, 'scripts/importar-dados.mjs', id],
  };
  if (!Object.hasOwn(actions, action)) throw new Error(`Etapas disponíveis: ${Object.keys(actions).join(', ')}.`);
  const [program, ...parameters] = actions[action];
  const env = { ...process.env };
  const openRouterConfig = new URL('../scrapper_inicial/.env.openrouter.local', import.meta.url);
  if ((['avaliar', 'repetir-premium'].includes(action) || (action === 'medir-galerias' && args.includes('--medir-api'))) && existsSync(openRouterConfig)) {
    const config = parseEnv(readFileSync(openRouterConfig, 'utf8'));
    if (config.OPENROUTER_API_KEY !== undefined) env.OPENROUTER_API_KEY ??= config.OPENROUTER_API_KEY;
  }
  const result = spawnSync(program, [...parameters, ...args], { env, stdio: 'inherit' });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}
